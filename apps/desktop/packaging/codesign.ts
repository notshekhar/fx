/**
 * Signs the macOS bundle with oren's own certificate.
 *
 * macOS remembers each permission a person grants (folders, notifications…)
 * against the app's designated requirement. An ad-hoc signature's requirement
 * is its cdhash — the exact bytes of one build — so every update was a new app
 * to macOS and every permission was asked for again. Signed with a fixed
 * certificate, the requirement is `identifier "dev.notshekhar.oren" and
 * certificate leaf = H"…"`, which every later build signed with the same key
 * meets, so a permission granted once survives updates.
 *
 * The certificate is self-signed: no Apple Developer account is involved, and
 * Gatekeeper treats the app as it always has (not notarized).
 *
 * The whole bundle is signed, not just the executable the packager signs:
 * macOS won't let an app it cannot identify ask to send notifications.
 * Extended attributes go first: codesign refuses a bundle carrying them
 * ("resource fork, Finder information, or similar detritus").
 */
import { $ } from "bun";

export interface SigningIdentity {
  /** The certificate's SHA-1 fingerprint, or its name. */
  readonly identity: string;
  /** The keychain holding it, when it isn't on the default search list (CI). */
  readonly keychain: string | null;
}

/** `OREN_CODESIGN_IDENTITY` (and `OREN_CODESIGN_KEYCHAIN`), or null for an ad-hoc build. */
export function signingIdentityFromEnv(env: NodeJS.ProcessEnv): SigningIdentity | null {
  const identity = env["OREN_CODESIGN_IDENTITY"]?.trim();
  if (!identity) return null;
  return { identity, keychain: env["OREN_CODESIGN_KEYCHAIN"]?.trim() || null };
}

export async function signBundle(bundle: string, signing: SigningIdentity | null): Promise<void> {
  await $`xattr -cr ${bundle}`;
  if (signing) {
    const keychain = signing.keychain ? ["--keychain", signing.keychain] : [];
    await $`codesign --force --deep --timestamp=none --sign ${signing.identity} ${keychain} ${bundle}`.quiet();
  } else {
    console.warn("⚠ no OREN_CODESIGN_IDENTITY: signing ad-hoc, so macOS will ask for permissions again after this build");
    await $`codesign --force --deep --sign - ${bundle}`.quiet();
  }
  await $`codesign --verify --deep --strict ${bundle}`.quiet();
  // The requirement macOS will hold permissions against; it should name the certificate, not a cdhash.
  const requirement = await $`codesign -d -r- ${bundle}`.quiet().text();
  console.log(`  signed: ${requirement.trim()}`);
}
