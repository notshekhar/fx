import { describe, expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";

import { encodeOAuthScope, OAuthScopeEncodingError } from "./oauthScope.ts";

const isOAuthScopeEncodingError = Schema.is(OAuthScopeEncodingError);

describe("OAuth scopes", () => {
  it("encodes and restricts requested scopes to the allowed capability set", () => {
    expect(encodeOAuthScope(["orchestration:read", "access:write"])).toBe(
      "orchestration:read access:write",
    );
  });

  it("reports invalid encoding input structurally", () => {
    expect.assertions(5);

    try {
      encodeOAuthScope(["access:read", "invalid scope", "access:read"]);
    } catch (error) {
      expect(error).toBeInstanceOf(OAuthScopeEncodingError);
      if (!isOAuthScopeEncodingError(error)) return;

      expect(error.scopes).toEqual(["access:read", "invalid scope", "access:read"]);
      expect(error.invalidScopes).toEqual(["invalid scope"]);
      expect(error.duplicateScopes).toEqual(["access:read"]);
      expect(error.message).toBe(
        "OAuth scopes must be non-empty, syntactically valid, and unique.",
      );
    }
  });
});
