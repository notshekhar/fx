package main

import (
	"crypto/subtle"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strconv"
	"strings"
)

// secretHeader carries the shared secret on loopback, both ways. It is
// dropped before anything leaves for the tailnet or comes in from it.
const secretHeader = "X-Oren-Tailnet-Secret"

// outboundPrefix is where oren reaches another machine: /peer/<host>/<path>.
const outboundPrefix = "/peer/"

// inboundProxy hands a caller from the tailnet to oren, once Tailscale says the
// caller is the same person. oren still asks it for its pairing token.
func (n *node) inboundProxy(target string) http.Handler {
	proxy := &httputil.ReverseProxy{Rewrite: func(r *httputil.ProxyRequest) {
		r.SetURL(&url.URL{Scheme: "http", Host: target})
		r.Out.Header.Set(secretHeader, n.opts.Secret)
	}}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !n.callerIsOwner(r) {
			http.Error(w, "not your machine", http.StatusForbidden)
			return
		}
		proxy.ServeHTTP(w, r)
	})
}

func (n *node) callerIsOwner(r *http.Request) bool {
	caller, err := n.client.WhoIs(r.Context(), r.RemoteAddr)
	if err != nil {
		return false
	}
	status, err := n.client.StatusWithoutPeers(r.Context())
	if err != nil || status.Self == nil {
		return false
	}
	return ownedBy(status.Self.UserID, caller.Node)
}

// outboundProxy carries oren's requests to other machines' oren port, and to no
// other port: a leaked secret must not open the rest of the tailnet.
func (n *node) outboundProxy() http.Handler {
	proxy := &httputil.ReverseProxy{
		Transport: &http.Transport{DialContext: n.server.Dial},
		Rewrite: func(r *httputil.ProxyRequest) {
			host, path, _ := strings.Cut(strings.TrimPrefix(r.In.URL.Path, outboundPrefix), "/")
			r.Out.URL.Scheme = "http"
			r.Out.URL.Host = net.JoinHostPort(host, strconv.Itoa(n.opts.Port))
			r.Out.URL.Path, r.Out.URL.RawPath = "/"+path, ""
			r.Out.Host = r.Out.URL.Host
			r.Out.Header.Del(secretHeader)
		},
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		given := r.Header.Get(secretHeader)
		if subtle.ConstantTimeCompare([]byte(given), []byte(n.opts.Secret)) != 1 {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		if !strings.HasPrefix(r.URL.Path, outboundPrefix) {
			http.NotFound(w, r)
			return
		}
		proxy.ServeHTTP(w, r)
	})
}
