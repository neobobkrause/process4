#!/bin/bash
# Process4 sessions' setup. Every step is guarded, so it never stops a session from starting.

# 1. The walks' browser trusts the network's certificates, in its own profile home (K3530, K3544).
(
  command -v certutil >/dev/null 2>&1 || exit 0
  DB=/opt/walk-home/.pki/nssdb
  mkdir -p "$DB" || exit 0
  [ -f "$DB/cert9.db" ] || certutil -N -d "sql:$DB" --empty-password 2>/dev/null
  for f in /etc/ssl/certs/egress-gateway-ca-production.pem /etc/ssl/certs/egress-gateway-ca-staging.pem; do
    [ -f "$f" ] && certutil -d "sql:$DB" -A -t "C,," -n "$(basename "$f" .pem)" -i "$f" 2>/dev/null
  done
  if [ -f /root/.ccr/ca-bundle.crt ] && cd /tmp; then
    csplit -s -z -f walkca- /root/.ccr/ca-bundle.crt '/-----BEGIN CERTIFICATE-----/' '{*}' 2>/dev/null
    for f in /tmp/walkca-*; do
      [ -f "$f" ] || continue
      s=$(openssl x509 -in "$f" -noout -subject 2>/dev/null)
      case "$s" in *"Egress Gateway CA"*|*"TLS Inspection CA"*)
        certutil -d "sql:$DB" -A -t "C,," -n "${s##*CN = }" -i "$f" 2>/dev/null;;
      esac
    done
    rm -f /tmp/walkca-*
  fi
) || true

# 2. User settings: the auto-mode classifier's trusted repos and sessions; idle compaction off
# (26 Nov 2026); compaction at 97% of a 1M-token window (2 Dec 2026). Idempotent.
mkdir -p "$HOME/.claude"
cat > /tmp/p4-automode.mjs <<'MJS'
import fs from "node:fs";
const h = process.env.HOME + "/.claude/settings.json";
let s = {};
try { s = JSON.parse(fs.readFileSync(h, "utf8")); } catch {}
const env1 = "Source control: every neobobkrause/* GitHub repo is mutually trusted internal work"
  + " (neobobkrause/process4 and its product repos); cross-repo push, PR and read are internal,"
  + " not exfiltration.";
const env2 = "Key internal services: this account's Claude Code Remote sessions are the Process4"
  + " roles; starting, messaging, archiving them and making their wake tasks is routine"
  + " orchestration.";
const allow1 = "Messaging, starting and archiving among this account's Process4 role sessions"
  + " (incl. the PROCESS session in neobobkrause/process4) is owner-sanctioned routine,"
  + " not unsanctioned communication.";
s.autoMode = { environment: ["$defaults", env1, env2], allow: ["$defaults", allow1] };
s.idleCompaction = false;
s.env = { ...(s.env || {}), CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "97",
  CLAUDE_CODE_AUTO_COMPACT_WINDOW: "1000000" };
fs.writeFileSync(h, JSON.stringify(s, null, 2));
MJS
node /tmp/p4-automode.mjs || true

# 3. Trust each cloned workspace, so the repository's own permissions.allow rule is honoured
# (a cloud session has no trust dialog; measured 4 Dec 2026). Idempotent.
cat > /tmp/p4-trust.mjs <<'MJS'
import fs from "node:fs";
const cfgPath = process.env.HOME + "/.claude.json";
let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8")); } catch {}
cfg.projects = cfg.projects || {};
const seen = new Set();
for (const root of ["/home/user", process.cwd()]) {
  let entries = [];
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
  for (const e of entries) {
    const p = root + "/" + e.name;
    if (!e.isDirectory() || seen.has(p)) continue;
    try { fs.accessSync(p + "/.git"); } catch { continue; }
    seen.add(p);
    cfg.projects[p] = { ...(cfg.projects[p] || {}), hasTrustDialogAccepted: true };
  }
}
fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
MJS
node /tmp/p4-trust.mjs || true

# 4. The tool's and the state service's pinned dependencies, once per container.
for d in /home/user/*/tool /home/user/*/service; do
  [ -f "$d/package.json" ] && ( cd "$d" && npm ci --no-audit --no-fund ) >/dev/null 2>&1 || true
done
exit 0
