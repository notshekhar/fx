package main

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"tailscale.com/net/netns"
	"tailscale.com/tailcfg"
	"tailscale.com/tstest/integration"
	"tailscale.com/tstest/integration/testcontrol"
	"tailscale.com/types/logger"
)

const testPort = 47733

// startControl runs Tailscale's own test coordination server on this machine.
func startControl(t *testing.T, sameUser bool) string {
	t.Helper()
	netns.SetEnabled(false)
	t.Cleanup(func() { netns.SetEnabled(true) })
	control := &testcontrol.Server{
		DERPMap:          integration.RunDERPAndSTUN(t, logger.Discard, "127.0.0.1"),
		DNSConfig:        &tailcfg.DNSConfig{Proxied: true},
		MagicDNSDomain:   "tail-scale.ts.net",
		Logf:             logger.Discard,
		AllNodesSameUser: sameUser,
	}
	control.HTTPTestServer = httptest.NewUnstartedServer(control)
	control.HTTPTestServer.Start()
	t.Cleanup(control.HTTPTestServer.Close)
	return control.HTTPTestServer.URL
}

func startNode(t *testing.T, control, name string) (*node, nodeState) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	n := newNode(nodeOptions{Dir: t.TempDir(), Hostname: name, Port: testPort, ControlURL: control, Secret: name + "-secret"})
	t.Cleanup(func() { cancel(); n.Close() })
	states := make(chan nodeState, 32)
	if err := n.Start(ctx, func(s nodeState) { states <- s }); err != nil {
		t.Fatal(err)
	}
	deadline := time.After(30 * time.Second)
	for {
		select {
		case state := <-states:
			if state.State == stateRunning {
				return n, state
			}
		case <-deadline:
			t.Fatalf("%s never joined", name)
		}
	}
}

// orenServer stands in for oren's machine server and says what reached it.
func orenServer(t *testing.T) string {
	address, _ := closableOrenServer(t)
	return address
}

func closableOrenServer(t *testing.T) (string, func()) {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, r.URL.Path+" "+r.Header.Get(secretHeader)+" "+r.Header.Get("Authorization"))
	}))
	t.Cleanup(server.Close)
	return strings.TrimPrefix(server.URL, "http://"), server.Close
}

func get(t *testing.T, proxy, secret, path string) (int, string) {
	t.Helper()
	req, _ := http.NewRequest("GET", "http://"+proxy+path, nil)
	req.Header.Set(secretHeader, secret)
	req.Header.Set("Authorization", "Bearer token")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	return res.StatusCode, string(body)
}

func waitForPeer(t *testing.T, n *node) peer {
	t.Helper()
	for range 100 {
		if peers, err := n.Peers(context.Background()); err == nil && len(peers) == 1 {
			return peers[0]
		}
		time.Sleep(100 * time.Millisecond)
	}
	t.Fatal("the other machine never appeared")
	return peer{}
}

func TestOwnMachineReachesOren(t *testing.T) {
	control := startControl(t, true)
	studio, _ := startNode(t, control, "studio")
	laptop, laptopState := startNode(t, control, "laptop")
	path := "/peer/" + waitForPeer(t, laptop).Host + "/oren/machine"

	if code, _ := get(t, laptopState.Proxy, "laptop-secret", path); code != http.StatusBadGateway {
		t.Fatalf("a machine that is not sharing answered %d", code)
	}
	first, closeFirst := closableOrenServer(t)
	if err := studio.Share(first); err != nil {
		t.Fatal(err)
	}
	// The other end's own secret arrives, never the one this end was called with.
	if code, body := get(t, laptopState.Proxy, "laptop-secret", path); code != 200 || body != "/oren/machine studio-secret Bearer token" {
		t.Fatalf("got %d %q", code, body)
	}
	if code, _ := get(t, laptopState.Proxy, "wrong", path); code != http.StatusForbidden {
		t.Fatalf("a program without the secret got %d", code)
	}
	// oren's server came back on another port.
	if err := studio.Share(orenServer(t)); err != nil {
		t.Fatal(err)
	}
	closeFirst()
	if code, _ := get(t, laptopState.Proxy, "laptop-secret", path); code != 200 {
		t.Fatalf("sharing again kept the old port: %d", code)
	}
	if err := studio.Unshare(); err != nil {
		t.Fatal(err)
	}
	if code, _ := get(t, laptopState.Proxy, "laptop-secret", path); code != http.StatusBadGateway {
		t.Fatalf("still reachable after sharing was turned off: %d", code)
	}
}

func TestSomebodyElsesMachineIsRefused(t *testing.T) {
	control := startControl(t, false)
	studio, studioState := startNode(t, control, "studio")
	laptop, laptopState := startNode(t, control, "laptop")
	if err := studio.Share(orenServer(t)); err != nil {
		t.Fatal(err)
	}
	if peers, err := laptop.Peers(context.Background()); err != nil || len(peers) != 0 {
		t.Fatalf("listed somebody else's machine: %v %v", peers, err)
	}
	code := 0
	for range 50 {
		if code, _ = get(t, laptopState.Proxy, "laptop-secret", "/peer/"+studioState.Name+"/oren/machine"); code != http.StatusBadGateway {
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	if code != http.StatusForbidden {
		t.Fatalf("somebody else's machine got %d", code)
	}
}

func TestShareRefusesOtherAddresses(t *testing.T) {
	n := newNode(nodeOptions{Dir: t.TempDir(), Port: testPort})
	for _, target := range []string{"192.168.0.1:80", "example.com:80", "nonsense"} {
		if n.Share(target) == nil {
			t.Errorf("shared %q", target)
		}
	}
}

func TestCloseDoesNotKeepTheKeysBusy(t *testing.T) {
	n, _ := startNode(t, startControl(t, true), "laptop")
	began := time.Now()
	n.Close()
	if took := time.Since(began); took > 2*closeTimeout {
		t.Fatalf("closing took %s", took)
	}
}
