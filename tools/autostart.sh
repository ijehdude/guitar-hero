#!/usr/bin/env bash
# Keeps the library host running on this Mac: starts it now, at every login, and again if it stops.
#
#   npm run host:install      install, or repair after moving this folder
#   npm run host:uninstall    remove
#
# For an address that never changes (pair once, for good), give it the first time:
#   PUBLIC_URL=https://your-machine.example.ts.net npm run host:install
# After that it is remembered.
set -euo pipefail

LABEL="com.fretstorm.host"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/fretstorm-host.log"
REPO="$(cd "$(dirname "$0")/.." && pwd)"

xml() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }

case "${1:-}" in
  install)
    NODE="$(command -v node || true)"
    [ -n "$NODE" ] || { echo "Node was not found. Install it first."; exit 1; }
    if [ -z "${PUBLIC_URL:-}" ] && [ -f "$PLIST" ]; then
      PUBLIC_URL="$(/usr/libexec/PlistBuddy -c 'Print :EnvironmentVariables:PUBLIC_URL' "$PLIST" 2>/dev/null || true)"
    fi
    mkdir -p "$(dirname "$PLIST")" "$(dirname "$LOG")"
    launchctl unload "$PLIST" 2>/dev/null || true
    cat > "$PLIST" <<END
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$(xml "$NODE")</string>
    <string>$(xml "$REPO/tools/library-host.mjs")</string>
  </array>
  <key>WorkingDirectory</key><string>$(xml "$REPO")</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    <key>PUBLIC_URL</key><string>$(xml "${PUBLIC_URL:-}")</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>20</integer>
  <key>StandardOutPath</key><string>$(xml "$LOG")</string>
  <key>StandardErrorPath</key><string>$(xml "$LOG")</string>
</dict>
</plist>
END
    launchctl load "$PLIST"
    echo "Installed. The host runs from $REPO and writes to $LOG"
    [ -n "${PUBLIC_URL:-}" ] && echo "Permanent address: $PUBLIC_URL"
    echo "To pair a phone: npm run host:pair"
    ;;
  uninstall)
    launchctl unload "$PLIST" 2>/dev/null || true
    rm -f "$PLIST"
    echo "Removed. The host no longer starts by itself."
    ;;
  *)
    echo "usage: tools/autostart.sh install | uninstall"
    exit 1
    ;;
esac
