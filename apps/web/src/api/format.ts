/** Sizes, times and statuses as the panel writes them. */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function durationText(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

export const clockText = (at: number) => clock.format(at);

/** The time today, the day with it before that. */
export function whenText(at: number): string {
  return new Date(at).toDateString() === new Date().toDateString() ? clockText(at) : `${day.format(at)}, ${clockText(at)}`;
}

/** The colour of a status, as text on nothing. */
export function statusTone(status: number | null): string {
  if (status === null || status >= 500) return "text-chip-red-foreground";
  if (status >= 400) return "text-chip-orange-foreground";
  return status >= 300 ? "text-chip-blue-foreground" : "text-chip-green-foreground";
}

const METHOD_TONES: Readonly<Record<string, string>> = {
  GET: "text-chip-green-foreground",
  POST: "text-chip-orange-foreground",
  PUT: "text-chip-blue-foreground",
  PATCH: "text-chip-violet-foreground",
  DELETE: "text-chip-red-foreground",
};

export const methodTone = (method: string) => METHOD_TONES[method.toUpperCase()] ?? "text-muted-foreground";

const TYPE_LABELS: Readonly<Record<string, string>> = { graphql: "GQL", websocket: "WS", socketio: "SIO", udp: "UDP", grpc: "gRPC" };

/** What stands before a request's name: its method, or its type where that says more. */
export function methodLabel(type: string, method: string): string {
  const known = TYPE_LABELS[type];
  if (known) return known;
  const upper = method.toUpperCase();
  return upper === "DELETE" ? "DEL" : upper === "OPTIONS" ? "OPT" : upper;
}
