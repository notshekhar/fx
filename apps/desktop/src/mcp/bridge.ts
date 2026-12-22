/**
 * oren's MCP server as an agent sees it: a stdio process. It only carries lines
 * between its stdin/stdout and the socket oren's main process listens on; every
 * tool runs in main (mcp/host.ts).
 *
 * The first line it sends is the thread's token, which tells main which
 * thread's agent is on the other end. Runs as plain Node (oren's own executable
 * with ELECTRON_RUN_AS_NODE), so it imports nothing but Node.
 */
import { connect } from "node:net";

const socketPath = process.env["OREN_MCP_SOCKET"];
const token = process.env["OREN_MCP_TOKEN"];
if (!socketPath || !token) {
  process.stderr.write("oren mcp bridge: OREN_MCP_SOCKET and OREN_MCP_TOKEN are required\n");
  process.exit(2);
}

const socket = connect(socketPath);
socket.on("connect", () => {
  socket.write(`${JSON.stringify({ token })}\n`);
  process.stdin.pipe(socket);
  socket.pipe(process.stdout);
});
socket.on("error", (error) => {
  process.stderr.write(`oren mcp bridge: ${error.message}\n`);
  process.exit(1);
});
socket.on("close", () => process.exit(0));
process.stdin.on("end", () => socket.end());
