package main

import (
	"net"
	"sync"
)

// cutListener closes every connection it accepted when it closes, so turning
// sharing off also ends the machines already connected. http.Server.Close
// would leave the WebSockets, which it no longer tracks once upgraded.
type cutListener struct {
	net.Listener
	mu     sync.Mutex
	closed bool
	open   map[net.Conn]struct{}
}

func newCutListener(inner net.Listener) *cutListener {
	return &cutListener{Listener: inner, open: map[net.Conn]struct{}{}}
}

func (l *cutListener) Accept() (net.Conn, error) {
	conn, err := l.Listener.Accept()
	if err != nil {
		return nil, err
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.closed {
		_ = conn.Close()
		return nil, net.ErrClosed
	}
	tracked := &trackedConn{Conn: conn, listener: l}
	l.open[tracked] = struct{}{}
	return tracked, nil
}

func (l *cutListener) Close() error {
	l.mu.Lock()
	l.closed = true
	open := l.open
	l.open = map[net.Conn]struct{}{}
	l.mu.Unlock()
	err := l.Listener.Close()
	for conn := range open {
		_ = conn.(*trackedConn).Conn.Close()
	}
	return err
}

type trackedConn struct {
	net.Conn
	listener *cutListener
}

func (c *trackedConn) Close() error {
	c.listener.mu.Lock()
	delete(c.listener.open, c)
	c.listener.mu.Unlock()
	return c.Conn.Close()
}
