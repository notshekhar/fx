// Command oren-tailnet puts oren on the user's Tailscale network without the
// Tailscale app: Tailscale's own library (tsnet), in a process oren starts.
//
// It speaks JSON lines with oren's main process: requests on stdin, answers and
// state changes on stdout. It ends when stdin closes, so it cannot outlive oren.
package main

import (
	"bufio"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"sync"

	"tailscale.com/envknob"
)

// The secret oren and this process share, so no other program on the machine
// can use the loopback ports either of them opens.
const secretEnv = "OREN_TAILNET_SECRET"

type request struct {
	ID     int    `json:"id"`
	Method string `json:"method"`
	// share: the loopback address oren's machine server listens on.
	Target string `json:"target"`
}

type answer struct {
	ID     int    `json:"id"`
	Result any    `json:"result,omitempty"`
	Error  string `json:"error,omitempty"`
}

// stateChange is a line oren did not ask for.
type stateChange struct {
	Type  string    `json:"type"`
	State nodeState `json:"state"`
}

// lineWriter writes one JSON value per line; answers and state changes come
// from different goroutines.
type lineWriter struct {
	mu  sync.Mutex
	out *json.Encoder
}

func (w *lineWriter) write(value any) {
	w.mu.Lock()
	defer w.mu.Unlock()
	_ = w.out.Encode(value)
}

func main() {
	dir := flag.String("dir", "", "where this node's keys are kept")
	hostname := flag.String("hostname", "oren", "this machine's name on the tailnet")
	port := flag.Int("port", 0, "the tailnet port oren machines listen on")
	control := flag.String("control", "", "another coordination server (tests)")
	flag.Parse()
	secret := os.Getenv(secretEnv)
	if *dir == "" || *port == 0 || secret == "" {
		fmt.Fprintf(os.Stderr, "oren-tailnet: -dir, -port and %s are required\n", secretEnv)
		os.Exit(2)
	}
	// Tailscale uploads its library's logs by default; oren sends nobody anything.
	envknob.SetNoLogsNoSupport()

	out := &lineWriter{out: json.NewEncoder(os.Stdout)}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	node := newNode(nodeOptions{Dir: *dir, Hostname: *hostname, Port: *port, ControlURL: *control, Secret: secret})
	defer node.Close()
	if err := node.Start(ctx, func(state nodeState) { out.write(stateChange{Type: "state", State: state}) }); err != nil {
		out.write(stateChange{Type: "state", State: nodeState{State: stateFailed, Error: err.Error()}})
		return
	}
	serveRequests(ctx, node, out)
}

// serveRequests answers oren until it goes away.
func serveRequests(ctx context.Context, node *node, out *lineWriter) {
	lines := bufio.NewScanner(os.Stdin)
	for lines.Scan() {
		var req request
		if err := json.Unmarshal(lines.Bytes(), &req); err != nil {
			continue
		}
		go func() {
			result, err := handle(ctx, node, req)
			if err != nil {
				out.write(answer{ID: req.ID, Error: err.Error()})
				return
			}
			out.write(answer{ID: req.ID, Result: result})
		}()
	}
}

func handle(ctx context.Context, node *node, req request) (any, error) {
	switch req.Method {
	case "peers":
		return node.Peers(ctx)
	case "share":
		return true, node.Share(req.Target)
	case "unshare":
		return true, node.Unshare()
	case "logout":
		return true, node.Logout(ctx)
	default:
		return nil, fmt.Errorf("unknown method %q", req.Method)
	}
}
