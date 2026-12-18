#!/usr/bin/env bash
# fx installer — the desktop app for Claude Code, Codex and any ACP agent.
#   curl -fsSL https://raw.githubusercontent.com/notshekhar/fx/main/install.sh | bash
#
# Layout after install:
#   macOS   /Applications/fx.app              (or ~/Applications if not writable)
#   Linux   $FX_DESKTOP_HOME/                 (default: ~/.local/share/fx)
#           $FX_BIN_DIR/fx-desktop            → launcher symlink
#           ~/.local/share/applications/fx.desktop
#
# Flags (curl | bash -s -- <flags>) — each maps to the env knob next to it:
#   -v, --version <vX.Y.Z>   pin a specific tag     (FX_VERSION)
#       --uninstall          remove the app         (FX_UNINSTALL=1)
#   -h, --help
#
# Extra env knobs:
#   FX_REPO_SLUG        notshekhar/fx
#   FX_DESKTOP_HOME     ~/.local/share/fx     (linux install dir)
#   FX_BIN_DIR          ~/.local/bin          (linux launcher dir)

set -euo pipefail

REPO_SLUG="${FX_REPO_SLUG:-notshekhar/fx}"
UNINSTALL="${FX_UNINSTALL:-0}"
PIN_VERSION="${FX_VERSION:-}"
DESKTOP_HOME="${FX_DESKTOP_HOME:-$HOME/.local/share/fx}"
BIN_DIR="${FX_BIN_DIR:-$HOME/.local/bin}"
# Not `fx`: the fx-debugger CLI installs a command by that name.
LAUNCHER="fx-desktop"

while [ $# -gt 0 ]; do
  case "$1" in
    -v|--version) PIN_VERSION="${2:-}"; shift 2 ;;
    --uninstall)  UNINSTALL=1; shift ;;
    -h|--help)    sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) printf 'unknown flag: %s\n' "$1" >&2; exit 1 ;;
  esac
done

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  BOLD=$'\033[1m'; DIM=$'\033[2m'; RED=$'\033[31m'; RESET=$'\033[0m'
else
  BOLD=""; DIM=""; RED=""; RESET=""
fi
bold() { printf '%s%s%s\n' "$BOLD" "$*" "$RESET"; }
dim()  { printf '%s%s%s\n' "$DIM" "$*" "$RESET"; }
err()  { printf '%s%s%s\n' "$RED" "$*" "$RESET" >&2; }

need() { command -v "$1" >/dev/null 2>&1 || { err "missing required tool: $1"; exit 1; }; }
need curl

# One of GitHub's release CDN addresses can be unreachable from a given
# network; without a connect timeout curl waits the OS's full 75s on it.
CONNECT_TIMEOUT=10
fetch() { curl --connect-timeout "$CONNECT_TIMEOUT" "$@"; }

# ── Download progress bar ─────────────────────────────────────────────────
# Ported from loop's installers — keep in sync. Downloads in the background
# and draws a ■■■･･･ 42% bar from how big the file has grown; polling a file
# size costs nothing per frame. The total comes from the download's own
# response headers (curl -D), not a second request.

PROGRESS_COLOR='\033[38;5;75m'
PROGRESS_NC='\033[0m'

file_size() {
  stat -f%z "$1" 2>/dev/null || stat -c%s "$1" 2>/dev/null || echo ""
}

header_length() {
  tr -d '\r' < "$1" 2>/dev/null \
    | awk 'tolower($1) == "content-length:" {n=$2} END{if (n+0 > 0) print n}'
}

print_progress() {
  local bytes="$1" length="$2"
  local width=50

  if [ "${length:-0}" -le 0 ]; then
    printf "\r${PROGRESS_COLOR}  %s MB${PROGRESS_NC}" "$(( bytes / 1048576 ))" >&4
    return 0
  fi

  local percent=$(( bytes * 100 / length ))
  [ "$percent" -gt 100 ] && percent=100
  local on=$(( percent * width / 100 ))
  local off=$(( width - on ))

  local filled=$(printf "%*s" "$on" "")
  filled=${filled// /■}
  local empty=$(printf "%*s" "$off" "")
  empty=${empty// /･}

  printf "\r${PROGRESS_COLOR}%s%s %3d%%${PROGRESS_NC}" "$filled" "$empty" "$percent" >&4
}

download_with_progress() {
  local url="$1" output="$2"

  if [ -t 2 ]; then
    exec 4>&2
  else
    exec 4>/dev/null
  fi

  local headers="${output}.headers" donefile="${output}.done"
  printf "\033[?25l" >&4
  trap "trap - RETURN; rm -f \"$donefile\" \"$headers\"; printf '\033[?25h' >&4; exec 4>&-" RETURN

  # The exit status lands in a file rather than being polled for: a finished
  # background child is a zombie until waited on, and `kill -0` still succeeds.
  rm -f "$donefile" "$headers"
  { fetch -f -s -L -D "$headers" -o "$output" "$url"; echo "$?" > "$donefile"; } &

  local bytes length=""
  while [ ! -s "$donefile" ]; do
    bytes="$(file_size "$output")"
    if [ -n "$bytes" ]; then
      [ -z "$length" ] && length="$(header_length "$headers")"
      print_progress "$bytes" "${length:-0}"
    fi
    sleep 0.1
  done

  wait
  local ret
  ret="$(cat "$donefile" 2>/dev/null || echo 1)"
  if [ "$ret" -eq 0 ]; then
    bytes="$(file_size "$output")"
    [ -n "$bytes" ] && print_progress "$bytes" "${length:-$bytes}"
  fi
  echo "" >&4
  return $ret
}

# ── Detect target ─────────────────────────────────────────────────────────
detect_target() {
  local uname_s uname_m os arch
  uname_s="$(uname -s)"
  uname_m="$(uname -m)"
  case "$uname_s" in
    Darwin) os="darwin" ;;
    Linux)  os="linux" ;;
    *) err "fx ships for macOS and Linux only (this is $uname_s)"; exit 1 ;;
  esac
  case "$uname_m" in
    x86_64|amd64)  arch="x64" ;;
    arm64|aarch64) arch="arm64" ;;
    *) err "unsupported arch: $uname_m"; exit 1 ;;
  esac
  # A shell under Rosetta reports x86_64 on Apple Silicon — install the native
  # build rather than the emulated one.
  if [ "$os" = "darwin" ] && [ "$arch" = "x64" ]; then
    if [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = "1" ]; then
      arch="arm64"
    fi
  fi
  printf "%s-%s" "$os" "$arch"
}

# The releases/latest redirect rather than the API: it isn't subject to the
# anonymous rate limit (60 req/h/IP) that bites CI and shared networks.
resolve_latest_tag() {
  local final tag
  final="$(fetch -fsSLI -o /dev/null -w '%{url_effective}' \
    "https://github.com/${REPO_SLUG}/releases/latest" 2>/dev/null || true)"
  tag="${final##*/}"
  case "$tag" in v[0-9]*) printf "%s" "$tag"; return 0 ;; esac
  fetch -fsSL "https://api.github.com/repos/${REPO_SLUG}/releases/latest" 2>/dev/null \
    | sed -n 's/.*"tag_name" *: *"\([^"]*\)".*/\1/p' | head -1
}

TARGET="$(detect_target)"
OS="${TARGET%-*}"

# ── Uninstall ─────────────────────────────────────────────────────────────
uninstall() {
  if [ "$OS" = "darwin" ]; then
    for dir in "/Applications/fx.app" "$HOME/Applications/fx.app"; do
      [ -d "$dir" ] || continue
      rm -rf "$dir" 2>/dev/null || sudo rm -rf "$dir"
      dim "  removed $dir"
    done
  else
    rm -rf "$DESKTOP_HOME"
    rm -f "$BIN_DIR/$LAUNCHER" \
          "$HOME/.local/share/applications/fx.desktop" \
          "$HOME/.local/share/icons/hicolor/512x512/apps/fx.png"
    dim "  removed $DESKTOP_HOME and its launcher"
  fi
  bold "✓ fx uninstalled"
  dim "  Your chats and agents in ~/.fx were left alone."
}

if [ "$UNINSTALL" = "1" ]; then
  uninstall
  exit 0
fi

# ── Resolve version + asset ───────────────────────────────────────────────
TAG="$PIN_VERSION"
[ -n "$TAG" ] || TAG="$(resolve_latest_tag)"
[ -n "$TAG" ] || { err "could not resolve the latest release of $REPO_SLUG"; exit 1; }
case "$TAG" in v*) ;; *) TAG="v$TAG" ;; esac

if [ "$OS" = "darwin" ]; then
  ASSET="fx-${TARGET}.zip"
  need unzip
else
  ASSET="fx-${TARGET}.tar.gz"
  need tar
fi
URL="https://github.com/${REPO_SLUG}/releases/download/${TAG}/${ASSET}"

bold "fx ${TAG}"
dim "  target: ${TARGET}"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

dim "  downloading ${ASSET}"
if ! { [ -t 2 ] && download_with_progress "$URL" "$TMP/$ASSET"; }; then
  if ! fetch -fL --progress-bar -o "$TMP/$ASSET" "$URL"; then
    err "download failed: $URL"
    err "No build for ${TARGET} in ${TAG}?"
    exit 1
  fi
fi

# A truncated download is the likely failure, and would otherwise install an
# app that breaks much later, somewhere unrelated to the download.
verify_sha256() {
  local want have sum_cmd
  want="$(fetch -fsSL "${URL}.sha256" 2>/dev/null | awk '{print $1}' | head -1)"
  if [ -z "$want" ]; then
    dim "  (no published checksum for ${ASSET} — skipping verification)"
    return 0
  fi
  if command -v sha256sum >/dev/null 2>&1; then
    sum_cmd="sha256sum"
  elif command -v shasum >/dev/null 2>&1; then
    sum_cmd="shasum -a 256"
  else
    dim "  (no sha256 tool available — skipping verification)"
    return 0
  fi
  have="$($sum_cmd "$TMP/$ASSET" | awk '{print $1}')"
  if [ "$have" != "$want" ]; then
    err "checksum mismatch for ${ASSET}"
    err "  expected $want"
    err "  got      $have"
    exit 1
  fi
  dim "  checksum ok"
}
verify_sha256

# ── Install ───────────────────────────────────────────────────────────────
install_macos() {
  unzip -q "$TMP/$ASSET" -d "$TMP/x"
  local app="$TMP/x/fx.app" dest="/Applications"
  [ -d "$app" ] || { err "archive did not contain fx.app"; exit 1; }

  # /Applications needs admin on a managed Mac; ~/Applications always works
  # and Spotlight indexes it just the same.
  if [ ! -w "$dest" ] && ! { command -v sudo >/dev/null 2>&1 && sudo -n true 2>/dev/null; }; then
    dest="$HOME/Applications"
    mkdir -p "$dest"
    dim "  /Applications not writable — installing to ~/Applications"
  fi

  if [ -d "$dest/fx.app" ]; then
    rm -rf "$dest/fx.app" 2>/dev/null || sudo rm -rf "$dest/fx.app"
  fi
  cp -R "$app" "$dest/" 2>/dev/null || sudo cp -R "$app" "$dest/"

  # The build is not notarized, so Gatekeeper quarantines it and refuses to
  # launch it as "damaged". Clearing the attribute makes it launchable.
  xattr -dr com.apple.quarantine "$dest/fx.app" 2>/dev/null \
    || sudo xattr -dr com.apple.quarantine "$dest/fx.app" 2>/dev/null || true

  bold "✓ Installed $dest/fx.app"
  dim "  open it from Spotlight, or: open -a fx"
}

install_linux() {
  rm -rf "$DESKTOP_HOME"
  mkdir -p "$DESKTOP_HOME"
  tar -xzf "$TMP/$ASSET" -C "$DESKTOP_HOME"
  chmod +x "$DESKTOP_HOME/fx" 2>/dev/null || true
  printf '%s\n' "${TAG#v}" > "$DESKTOP_HOME/.fx-version"

  # chrome-sandbox must be setuid root, or Electron aborts on start.
  if [ -f "$DESKTOP_HOME/chrome-sandbox" ] && command -v sudo >/dev/null 2>&1; then
    sudo chown root:root "$DESKTOP_HOME/chrome-sandbox" 2>/dev/null || true
    sudo chmod 4755 "$DESKTOP_HOME/chrome-sandbox" 2>/dev/null || true
  fi

  mkdir -p "$BIN_DIR"
  ln -sf "$DESKTOP_HOME/fx" "$BIN_DIR/$LAUNCHER"

  # A .desktop entry is what puts it in the application menu.
  mkdir -p "$HOME/.local/share/applications" \
           "$HOME/.local/share/icons/hicolor/512x512/apps"
  local icon="$DESKTOP_HOME/resources/app/dist/icon.png"
  [ -f "$icon" ] && cp -f "$icon" "$HOME/.local/share/icons/hicolor/512x512/apps/fx.png"
  cat > "$HOME/.local/share/applications/fx.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=fx
Comment=Claude Code, Codex and any ACP agent
Exec=$DESKTOP_HOME/fx %U
Icon=fx
Terminal=false
Categories=Development;Utility;
StartupWMClass=fx
EOF
  command -v update-desktop-database >/dev/null 2>&1 \
    && update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true

  bold "✓ Installed $DESKTOP_HOME"
  dim "  launch it from your application menu, or: $LAUNCHER"
  case ":$PATH:" in
    *":$BIN_DIR:"*) ;;
    *) dim "  ($BIN_DIR is not on PATH — add it to use the $LAUNCHER command)" ;;
  esac
}

if [ "$OS" = "darwin" ]; then install_macos; else install_linux; fi

# The agents' adapters run on the user's own Node, so without one no agent starts.
if ! command -v node >/dev/null 2>&1; then
  dim "  note: no \`node\` on PATH — fx's agents run on Node, so install it (https://nodejs.org)"
fi
