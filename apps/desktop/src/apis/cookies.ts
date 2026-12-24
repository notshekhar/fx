/** Cookies a collection's servers set, so a login request carries over to the next one. Kept until oren quits. */

interface Cookie {
  readonly name: string;
  readonly value: string;
  readonly domain: string;
  /** Without a `Domain`, only the very host that set it gets it back. */
  readonly hostOnly: boolean;
  readonly path: string;
  readonly secure: boolean;
  readonly expiresAt: number;
}

function matchesDomain(host: string, { domain, hostOnly }: Cookie): boolean {
  return host === domain || (!hostOnly && host.endsWith(`.${domain}`));
}

function matchesPath(path: string, cookiePath: string): boolean {
  return path === cookiePath || path.startsWith(cookiePath.endsWith("/") ? cookiePath : `${cookiePath}/`);
}

function parse(line: string, url: URL, now: number): Cookie | null {
  const [pair = "", ...parts] = line.split(";");
  const equals = pair.indexOf("=");
  if (equals < 1) return null;
  const attributes = new Map(parts.map((part) => {
    const [key = "", ...value] = part.split("=");
    return [key.trim().toLowerCase(), value.join("=").trim()] as const;
  }));
  const domain = attributes.get("domain")?.replace(/^\./, "").toLowerCase();
  // A site can't set a cookie for another, nor for a whole top-level domain.
  if (domain && (!domain.includes(".") || !(url.hostname === domain || url.hostname.endsWith(`.${domain}`)))) return null;
  const maxAge = Number(attributes.get("max-age") ?? NaN);
  const expires = Date.parse(attributes.get("expires") ?? "");
  const path = attributes.get("path");
  return {
    name: pair.slice(0, equals).trim(),
    value: pair.slice(equals + 1).trim(),
    domain: domain ?? url.hostname,
    hostOnly: !domain,
    path: path?.startsWith("/") ? path : url.pathname.replace(/\/[^/]*$/, "") || "/",
    secure: attributes.has("secure"),
    expiresAt: Number.isNaN(maxAge) ? (Number.isNaN(expires) ? Infinity : expires) : now + maxAge * 1000,
  };
}

export class CookieJar {
  #cookies: Cookie[] = [];

  store(url: URL, lines: readonly string[], now = Date.now()): void {
    for (const line of lines) {
      const cookie = parse(line, url, now);
      if (!cookie) continue;
      this.#cookies = this.#cookies.filter(({ name, domain, path }) => name !== cookie.name || domain !== cookie.domain || path !== cookie.path);
      if (cookie.expiresAt > now) this.#cookies.push(cookie);
    }
  }

  /** The `Cookie` header for a request, or null. */
  headerFor(url: URL, now = Date.now()): string | null {
    const sent = this.#cookies.filter(
      (cookie) =>
        cookie.expiresAt > now && matchesDomain(url.hostname, cookie) && matchesPath(url.pathname, cookie.path) && (!cookie.secure || url.protocol === "https:"),
    );
    return sent.length === 0 ? null : sent.toSorted((a, b) => b.path.length - a.path.length).map(({ name, value }) => `${name}=${value}`).join("; ");
  }
}
