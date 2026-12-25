package main

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"tailscale.com/client/local"
	"tailscale.com/ipn"
	"tailscale.com/ipn/ipnstate"
	"tailscale.com/tailcfg"
	"tailscale.com/tsnet"
)

const (
	stateStarting   = "starting"
	stateNeedsLogin = "needs-login"
	stateRunning    = "running"
	stateFailed     = "failed"
)

const closeTimeout = time.Second

// nodeState is what oren shows about its place on the tailnet.
type nodeState struct {
	State string `json:"state"`
	// Where to sign in, while State is needs-login.
	AuthURL string `json:"authUrl,omitempty"`
	// This node's tailnet name, and the account it is signed in to.
	Name    string `json:"name,omitempty"`
	Account string `json:"account,omitempty"`
	// The loopback address that reaches other nodes (proxy.go).
	Proxy string `json:"proxy,omitempty"`
	Error string `json:"error,omitempty"`
}

// peer is another device of the same person.
type peer struct {
	Name   string `json:"name"`
	Host   string `json:"host"`
	OS     string `json:"os"`
	Online bool   `json:"online"`
}

type nodeOptions struct {
	Dir        string
	Hostname   string
	Port       int
	ControlURL string
	Secret     string
}

type node struct {
	opts     nodeOptions
	server   *tsnet.Server
	client   *local.Client
	outbound net.Listener

	mu     sync.Mutex
	shared net.Listener
}

func newNode(opts nodeOptions) *node {
	quiet := func(string, ...any) {}
	return &node{opts: opts, server: &tsnet.Server{
		Dir:        opts.Dir,
		Hostname:   opts.Hostname,
		ControlURL: opts.ControlURL,
		Logf:       quiet,
		UserLogf:   quiet,
	}}
}

// Start joins the tailnet and reports every change of state from then on.
func (n *node) Start(ctx context.Context, report func(nodeState)) error {
	if err := os.MkdirAll(n.opts.Dir, 0o700); err != nil {
		return err
	}
	if err := n.server.Start(); err != nil {
		return err
	}
	client, err := n.server.LocalClient()
	if err != nil {
		return err
	}
	n.client = client
	if n.outbound, err = net.Listen("tcp", "127.0.0.1:0"); err != nil {
		return err
	}
	go func() { _ = http.Serve(n.outbound, n.outboundProxy()) }()
	watcher, err := client.WatchIPNBus(ctx, ipn.NotifyInitialState)
	if err != nil {
		return err
	}
	go n.watch(ctx, watcher, report)
	return nil
}

func (n *node) watch(ctx context.Context, watcher *local.IPNBusWatcher, report func(nodeState)) {
	defer watcher.Close()
	for {
		notice, err := watcher.Next()
		if err != nil {
			if ctx.Err() == nil {
				report(nodeState{State: stateFailed, Error: err.Error()})
			}
			return
		}
		if notice.State == nil && notice.BrowseToURL == nil && notice.LoginFinished == nil {
			continue
		}
		status, err := n.client.StatusWithoutPeers(ctx)
		if err != nil {
			continue
		}
		report(n.describe(status))
	}
}

func (n *node) describe(status *ipnstate.Status) nodeState {
	state := nodeState{State: stateStarting}
	switch status.BackendState {
	case ipn.NeedsLogin.String(), ipn.NeedsMachineAuth.String():
		state.State, state.AuthURL = stateNeedsLogin, status.AuthURL
	case ipn.Running.String():
		state.State, state.Proxy = stateRunning, n.outbound.Addr().String()
		state.Name = strings.TrimSuffix(status.Self.DNSName, ".")
		if user, ok := status.User[status.Self.UserID]; ok {
			state.Account = user.LoginName
		}
	}
	return state
}

// Peers lists the person's own other devices. Ones shared by somebody else,
// and tagged ones (which belong to nobody), can never pair, so are left out.
func (n *node) Peers(ctx context.Context) ([]peer, error) {
	status, err := n.client.Status(ctx)
	if err != nil {
		return nil, err
	}
	peers := []peer{}
	for _, device := range status.Peer {
		if device.UserID != status.Self.UserID || device.IsTagged() {
			continue
		}
		host := strings.TrimSuffix(device.DNSName, ".")
		if host == "" && len(device.TailscaleIPs) > 0 {
			host = device.TailscaleIPs[0].String()
		}
		peers = append(peers, peer{Name: device.HostName, Host: host, OS: device.OS, Online: device.Online})
	}
	return peers, nil
}

// Share starts accepting this person's other devices and hands them to oren's
// machine server at target.
func (n *node) Share(target string) error {
	host, _, err := net.SplitHostPort(target)
	if err != nil || !net.ParseIP(host).IsLoopback() {
		return fmt.Errorf("share target %q is not a loopback address", target)
	}
	n.mu.Lock()
	defer n.mu.Unlock()
	// oren's server has a new port each time it starts, which it does whenever
	// this node leaves the tailnet and comes back.
	if n.shared != nil {
		_ = n.shared.Close()
		n.shared = nil
	}
	inner, err := n.server.Listen("tcp", fmt.Sprintf(":%d", n.opts.Port))
	if err != nil {
		return err
	}
	listener := newCutListener(inner)
	n.shared = listener
	go func() { _ = http.Serve(listener, n.inboundProxy(target)) }()
	return nil
}

func (n *node) Unshare() error {
	n.mu.Lock()
	defer n.mu.Unlock()
	if n.shared == nil {
		return nil
	}
	err := n.shared.Close()
	n.shared = nil
	return err
}

func (n *node) Logout(ctx context.Context) error {
	return errors.Join(n.Unshare(), n.client.Logout(ctx))
}

// Close leaves the tailnet. Tailscale can spend five seconds tidying up, and
// one started again meanwhile would run on the same keys; they are already on
// disk, so what isn't done in closeTimeout is left to the end of the process.
func (n *node) Close() {
	if n.outbound != nil {
		_ = n.outbound.Close()
	}
	closed := make(chan struct{})
	go func() {
		_ = n.server.Close()
		close(closed)
	}()
	select {
	case <-closed:
	case <-time.After(closeTimeout):
	}
}

// ownedBy says whether a caller is the same person on a device of their own.
func ownedBy(self tailcfg.UserID, caller *tailcfg.Node) bool {
	return caller != nil && !caller.IsTagged() && caller.User == self
}
