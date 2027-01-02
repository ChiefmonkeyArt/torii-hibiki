#!/usr/bin/env bash
# install.sh — owner-run installer for Hibiki (web app + feed service) on a
# server that runs Caddy (ADR-0007).
#
#   sudo ./install.sh hibiki.example.com npub1...     first install
#   sudo ./install.sh                                 update (settings are kept)
#
# Lays the release under /apps/hibiki/releases/<ts> (web/, service/, VERSION),
# installs the service's pinned dependencies without running package scripts,
# writes /etc/hibiki/hibiki.env (secret kept across updates), the hibiki-feed
# systemd unit (unprivileged user, loopback only, memory-capped) and one Caddy
# site file. The whole Caddy setup is validated before anything goes live.
# Then it compacts the event store with the service stopped (ADR-0003), flips
# /apps/hibiki/current, health-checks the service and reloads Caddy, rolling
# everything back on failure. Keeps the current release plus one spare. It
# touches nothing outside /apps/hibiki, /etc/hibiki, /var/lib/hibiki, its units
# and its site file.
#
# It also runs a coordinator for private groups (ADR-0022), unless HIBIKI_CORDN
# already names another one or is "off". It opens no port. Its key is in
# /etc/hibiki/cordn.env, its data and seven nightly copies in /var/lib/hibiki-cordn.
# A locked copy also goes to public storage servers each night. A new server with
# the saved cordn.env in place gets the newest one back (ADR-0023).
set -euo pipefail
umask 022

APP="hibiki"
APP_ROOT="/apps/${APP}"
RELEASES="${APP_ROOT}/releases"
CURRENT_LINK="${APP_ROOT}/current"
CADDYFILE="/etc/caddy/Caddyfile"
SITE_FILE="/etc/caddy/sites/${APP}.caddy"
ENV_DIR="/etc/hibiki"
ENV_FILE="${ENV_DIR}/hibiki.env"
DATA_DIR="/var/lib/hibiki"
SVC_USER="hibiki"
UNIT="hibiki-feed"
UNIT_FILE="/etc/systemd/system/${UNIT}.service"
PORT=8795
KEEP_RELEASES=2
# Private groups (ADR-0022): the Cordn coordinator, in its own locked-down unit.
CORDN_VERSION="v0.6.3"
CORDN_SHA_x86_64="f9569bba49bb56e9a58fcbcc42b811ed1b5336b1120c18c6dad93b80be217296"
CORDN_SHA_aarch64="c719270f63b836c5aaa61ab1c3574e37db770296430bb928a7a9b09da8036175"
CORDN_RELAYS="wss://relay.contextvm.org,wss://nos.lol" # as in service/src/config.ts
CORDN_UNIT="hibiki-cordn"
CORDN_ENV="${ENV_DIR}/cordn.env"
# Used only when the server has no Node 22.13+; never replaces the system's Node.
NODE_VERSION="v22.24.0"
NODE_SHA_x64="041b90ba23e6cdf953295aa9eb437e4eba1e161eb492d52b63c1860ae428a463"
NODE_SHA_arm64="c43161714546e5d65752727747aa2cec49248b03429bc26d406a8c1b097cee85"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

log() { printf '==> %s\n' "$*"; }
die() { printf 'xx  %s\n' "$*" >&2; exit 1; }
envval() { [[ -f "$2" ]] && sed -n "s/^$1=//p" "$2" | tail -n1 | tr -d "\"' \r" || true; }

[[ $EUID -eq 0 ]] || die "run with sudo"

# ---- preflight -------------------------------------------------------------
for f in VERSION web/icon.svg web/icon-180.png web/welcome.webp web/index.html web/napplet.html web/napplet.js web/shell.js web/rank.js web/podpay.js web/wallet.js web/nwc.js web/cordn.js web/marmot.js web/signer.js web/qr.mjs \
         service/package.json service/package-lock.json service/src/server.ts service/src/eventdb.ts service/src/schema.ts service/src/compact.ts service/src/links.ts service/src/signerhop.ts service/src/cordn.ts service/src/marmot.ts service/src/keep.ts service/src/groupcopy.ts service/src/imgworker.ts service/src/emoji.ts service/src/podcasts.ts service/src/news.ts service/src/story.ts service/src/qr.ts service/src/newslist.ts service/src/emoji.json; do
  [[ -f "$SRC/$f" && ! -L "$SRC/$f" ]] || die "missing or symlinked $f"
done
for f in "$SRC"/web/stickers/*.webp; do [[ -f "$f" && ! -L "$f" ]] || die "missing or symlinked sticker ${f#$SRC/}"; done
for f in "$SRC"/web/sec-*.js; do [[ -f "$f" && ! -L "$f" ]] || die "missing or symlinked napplet part ${f#$SRC/}"; done
VERSION="$(head -c 32 "$SRC/VERSION" | tr -d '[:space:]')"
[[ "$VERSION" =~ ^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$ ]] || die "invalid VERSION '$VERSION'"
grep -q "v${VERSION}" "$SRC/web/index.html" || die "web/index.html does not show v${VERSION}"
if command -v git >/dev/null 2>&1 && git -C "$SRC" rev-parse --git-dir >/dev/null 2>&1; then
  git -C "$SRC" tag --points-at HEAD 2>/dev/null | grep -qFx "v${VERSION}" \
    || log "warning: HEAD is not tag v${VERSION}; run 'git checkout v${VERSION}' for a tagged install"
fi

node_ok() { [[ -x "$1/node" && -x "$1/npm" && ! "$(readlink -f "$1/node")" =~ ^/(home|root)/ ]] \
  && "$1/node" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a<22||(a===22&&b<13)?1:0)'; }
command -v curl >/dev/null 2>&1 || die "curl is required"
command -v openssl >/dev/null 2>&1 || die "openssl is required"

command -v caddy >/dev/null 2>&1 && [[ -f "$CADDYFILE" ]] && systemctl is-active --quiet caddy \
  || die "Caddy is not running from ${CADDYFILE}; Hibiki needs it (ADR-0007)"
# Validate as Caddy's own user: as root it would create log files Caddy cannot write.
CADDY_USER="$(systemctl show -p User --value caddy)"
caddy_run() { runuser -u "${CADDY_USER:-root}" -- env HOME=/var/lib/caddy caddy "$@" --config "$CADDYFILE" --adapter caddyfile; }
caddy_run validate >/dev/null 2>&1 || die "Caddy's current setup does not validate; fix that first (nothing was changed)"

(( $(df -Pm / | awk 'NR==2{print $4}') >= 2048 )) || die "less than 2 GB of free disk"
if ! systemctl is-active --quiet "$UNIT"; then
  (( $(awk '/^MemAvailable/{print int($2/1024)}' /proc/meminfo) >= 500 )) || die "less than 500 MB of free memory"
  [[ -z "$(ss -Hltn "sport = :${PORT}")" ]] || die "port ${PORT} is already in use"
fi

# ---- settings: address, owner, secret (saved values are kept) ---------------
ORIGIN="$(envval HIBIKI_ORIGIN "$ENV_FILE")"
DOMAIN="${1:-${ORIGIN#https://}}"
[[ "$DOMAIN" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || die "address missing: sudo ./install.sh hibiki.example.com npub1..."
ORIGIN="https://${DOMAIN}"
OWNER="${2:-$(envval HIBIKI_OWNER "$ENV_FILE")}"
[[ "$OWNER" =~ ^(npub1[02-9ac-hj-np-z]{58}|[0-9a-f]{64})$ ]] || die "owner npub missing: sudo ./install.sh ${DOMAIN} npub1..."
SECRET="$(envval HIBIKI_SECRET "$ENV_FILE")"
[[ "$SECRET" =~ ^[0-9a-f]{64,}$ ]] || SECRET="$(openssl rand -hex 32)"

# ---- Node: the server's own if new enough, else a private copy ---------------
NODE_BIN="$(dirname "$(command -v node || echo /usr/bin/node)")"
if ! node_ok "$NODE_BIN"; then
  NODE_BIN="${APP_ROOT}/node-${NODE_VERSION}/bin"
  if ! node_ok "$NODE_BIN"; then
    case "$(uname -m)" in x86_64) A=x64 ;; aarch64) A=arm64 ;; *) die "Hibiki needs Node 22.13 or newer" ;; esac
    SHA="NODE_SHA_$A"; TMP="$(mktemp -d)"
    log "downloading Node ${NODE_VERSION} for Hibiki only (the server's own Node is left alone)"
    curl -fsSL --proto '=https' -o "$TMP/node.tar.gz" "https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-${A}.tar.gz" \
      && echo "${!SHA}  $TMP/node.tar.gz" | sha256sum -c --quiet || { rm -rf "$TMP"; die "Node download failed its check"; }
    install -d -m 0755 "${NODE_BIN%/bin}.new"
    tar -xzf "$TMP/node.tar.gz" -C "${NODE_BIN%/bin}.new" --strip-components=1 --no-same-owner; rm -rf "$TMP"
    rm -rf "${NODE_BIN%/bin}"; mv "${NODE_BIN%/bin}.new" "${NODE_BIN%/bin}"
    node_ok "$NODE_BIN" || die "Node ${NODE_VERSION} does not run on this server"
  fi
fi
NODE="$NODE_BIN/node"; NPM="$NODE_BIN/npm"; export PATH="$NODE_BIN:$PATH"

# ---- release -----------------------------------------------------------------
RELEASE_DIR="${RELEASES}/$(date -u +%Y%m%d-%H%M%S)"
install -d -m 0755 "$RELEASES" "$RELEASE_DIR" "$RELEASE_DIR/web/fonts" "$RELEASE_DIR/web/stickers" "$RELEASE_DIR/service/src"
install -m 0644 "$SRC/VERSION" "$RELEASE_DIR/VERSION"
install -m 0644 "$SRC"/web/*.html "$SRC"/web/*.js "$SRC"/web/*.mjs "$SRC"/web/*.css "$SRC"/web/icon.svg "$SRC"/web/icon-180.png "$SRC"/web/welcome.webp "$RELEASE_DIR/web/"
# Comment lines stay in the source; browsers do not need to download them (ADR-0010).
sed -i '/^ *\/\/ /d' "$RELEASE_DIR"/web/{napplet,rank,shell,signer,wallet,podpay,sec-*}.js
install -m 0644 "$SRC"/web/fonts/* "$RELEASE_DIR/web/fonts/"
install -m 0644 "$SRC"/web/stickers/*.webp "$RELEASE_DIR/web/stickers/"
install -m 0644 "$SRC"/service/package.json "$SRC"/service/package-lock.json "$RELEASE_DIR/service/"
install -m 0644 "$SRC"/service/src/*.ts "$SRC/service/src/emoji.json" "$SRC/service/src/shows.json" "$SRC/service/src/blogs.tsv.gz" "$RELEASE_DIR/service/src/"
log "installing service dependencies (pinned, no package scripts)"
# The service runs as one file holding only the code it uses (ADR-0013); the
# picture worker and the store clean-up are built beside it (ADR-0015). The
# bundler comes from the same pinned lock file and is removed again. npm keeps
# the type checker, as nostr-tools may use it, so it is removed by name (ADR-0015).
( cd "$RELEASE_DIR/service" && "$NPM" ci --ignore-scripts --no-audit --no-fund --loglevel=error \
  && "$NPM" run --silent build && "$NPM" prune --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error \
  && rm -rf node_modules/typescript node_modules/.bin/ts* ) \
  || { rm -rf "$RELEASE_DIR"; die "npm ci or the build failed"; }
# Image re-encoding: sharp's prebuilt binaries need an x86-64-v2 (or arm64) CPU.
# On older or emulated CPUs, use the distro's libvips CLI instead (built for any
# x86-64); without either, the service serves originals with metadata stripped.
if ( cd "$RELEASE_DIR/service" && "$NODE" -e "import('sharp').then(m=>m.default({create:{width:2,height:2,channels:3,background:'#000'}}).webp().toBuffer()).catch(()=>process.exit(1))" ) >/dev/null 2>&1; then
  IMG="sharp"
elif [[ -x /usr/bin/vips ]]; then
  IMG="vips"
elif command -v apt-get >/dev/null 2>&1; then
  log "this CPU cannot run sharp's prebuilt binaries; installing libvips-tools for image resizing"
  if DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends libvips-tools >/dev/null 2>&1 && [[ -x /usr/bin/vips ]]; then IMG="vips"
  else IMG="copy"; log "warning: libvips-tools did not install; images will be served unresized with metadata stripped"; fi
else
  IMG="copy"; log "warning: no sharp or libvips; images will be served unresized with metadata stripped"
fi
log "image backend: ${IMG}"
chown -R root:root "$RELEASE_DIR"; chmod -R a+rX,go-w "$RELEASE_DIR"
log "release ${RELEASE_DIR} (v${VERSION})"

# ---- user, data, env, unit ---------------------------------------------------
id -u "$SVC_USER" >/dev/null 2>&1 || useradd --system --home-dir "$DATA_DIR" --no-create-home --shell /usr/sbin/nologin "$SVC_USER"
install -d -m 0700 -o "$SVC_USER" -g "$SVC_USER" "$DATA_DIR"
install -d -m 0750 -o root -g "$SVC_USER" "$ENV_DIR"
# ---- private groups coordinator (ADR-0022) -----------------------------------
# Never stops a Hibiki install: if it does not start, private groups stay off.
# systemd reads the key as root and gives the unit a user of its own.
cordn_setup() {
  local m sha bin="${APP_ROOT}/cordn-${CORDN_VERSION}" unit="/etc/systemd/system/${CORDN_UNIT}" tmp old=""
  m="$(uname -m)"; sha="CORDN_SHA_$m"
  [[ -n "${!sha:-}" ]] || { log "no coordinator build for $m"; return 1; }
  if [[ ! -x "$bin/cordn-server" ]]; then
    log "downloading the private groups coordinator ${CORDN_VERSION}"
    tmp="$(mktemp -d)"
    curl -fsSL --proto '=https' --max-time 180 -o "$tmp/c.tar.gz" "https://github.com/Cordn-msg/cordn-rs/releases/download/${CORDN_VERSION}/cordn-server-${m}-unknown-linux-gnu.tar.gz" \
      && echo "${!sha}  $tmp/c.tar.gz" | sha256sum -c --quiet && tar -xzf "$tmp/c.tar.gz" -C "$tmp" --no-same-owner cordn-server \
      && install -d -m 0755 "$bin" && install -m 0755 "$tmp/cordn-server" "$bin/cordn-server" || { rm -rf "$tmp"; return 1; }
    rm -rf "$tmp"
  fi
  install -m 0644 "$RELEASE_DIR/service/dist/groupcopy.mjs" "$bin/backup.mjs" || return 1
  local had=""; [[ -f "$CORDN_ENV" ]] && had=1
  # Keeps the saved key for ever; makes one only when there is no file at all.
  CORDN_PUB="$("$NODE" -e '
    const fs=require("fs"),e=require("crypto").createECDH("secp256k1"),[f,relays]=process.argv.slice(1);let k;
    if(fs.existsSync(f)){k=/^CORDN_SERVER_PRIVATE_KEY=([0-9a-f]{64})$/m.exec(fs.readFileSync(f,"utf8"))[1];e.setPrivateKey(k,"hex")}
    else{e.generateKeys();k=e.getPrivateKey("hex").padStart(64,"0")}
    const pub=e.getPublicKey("hex","compressed").slice(2);
    fs.writeFileSync(f+".new","# Private groups coordinator. Keep a copy of this file in a password manager.\n# PUBLIC="+pub+"\nCORDN_SERVER_PRIVATE_KEY="+k+"\nCORDN_RELAY_URLS="+relays+"\n",{mode:0o600,flush:true});
    fs.renameSync(f+".new",f);console.log(pub)' "$CORDN_ENV" "$1" 2>/dev/null)" && [[ "$CORDN_PUB" =~ ^[0-9a-f]{64}$ ]] || { log "could not read ${CORDN_ENV}"; return 1; }
  local locks="DynamicUser=yes
User=${CORDN_UNIT}
StateDirectory=${CORDN_UNIT}
StateDirectoryMode=0700
WorkingDirectory=/var/lib/${CORDN_UNIT}
UMask=0077
TasksMax=64
PrivateDevices=yes
ProtectHome=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
RestrictNamespaces=yes
RestrictRealtime=yes
LockPersonality=yes
CapabilityBoundingSet=
SystemCallArchitectures=native"
  if [[ -f "$unit.service" ]]; then old="$(mktemp)"; cp -p "$unit.service" "$old"; fi
  cat > "$unit.service" <<UNITEOF
# Private groups coordinator for Hibiki. Written by install.sh; do not edit.
[Unit]
Description=Hibiki private groups coordinator (stores locked messages, holds no chat keys)
After=network-online.target
Wants=network-online.target

[Service]
EnvironmentFile=${CORDN_ENV}
Environment=CORDN_STORAGE_BACKEND=sqlite CORDN_SQLITE_PATH=cordn.sqlite CORDN_ANNOUNCED=false
ExecStart=${bin}/cordn-server
Restart=always
RestartSec=5
MemoryMax=64M
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
${locks}

[Install]
WantedBy=multi-user.target
UNITEOF
  cat > "$unit-backup.service" <<UNITEOF
# Nightly copies of the coordinator's database, here and locked elsewhere (ADR-0023). Written by install.sh; do not edit.
[Unit]
Description=Hibiki private groups nightly copy

[Service]
Type=oneshot
EnvironmentFile=${CORDN_ENV}
ExecStart=${NODE} --disable-warning=ExperimentalWarning ${bin}/backup.mjs
ExecStartPost=-+/usr/bin/cp -P --preserve=mode --remove-destination /var/lib/${CORDN_UNIT}/status.json /var/lib/hibiki-groups-copy.json
TimeoutStartSec=600
MemoryMax=256M
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
${locks}
UNITEOF
  cat > "$unit-backup.timer" <<UNITEOF
[Unit]
Description=Hibiki private groups nightly copy

[Timer]
OnCalendar=*-*-* 03:30:00
Persistent=true

[Install]
WantedBy=timers.target
UNITEOF
  systemctl daemon-reload
  # A saved key but no database is a new server: its chats come back first, or it does not start.
  if [[ -n "$had" && ! -s "/var/lib/${CORDN_UNIT}/cordn.sqlite" ]] && ! systemctl start "${CORDN_UNIT}-backup"; then
    journalctl -u "${CORDN_UNIT}-backup" -n 8 --no-pager || true
    log "the saved key has no database here and its copy could not be fetched, so the coordinator stays off. Run this again to retry"
    rm -f "$old"; return 1
  fi
  systemctl enable "$CORDN_UNIT" >/dev/null 2>&1; systemctl restart "$CORDN_UNIT" || true
  sleep 4 # a bad start shows at once, as a stop or a restart
  if systemctl is-active --quiet "$CORDN_UNIT" && [[ "$(systemctl show -p NRestarts --value "$CORDN_UNIT")" == 0 && -s "/var/lib/${CORDN_UNIT}/cordn.sqlite" ]] \
     && systemctl start "${CORDN_UNIT}-backup" && systemctl enable --now "${CORDN_UNIT}-backup.timer" >/dev/null 2>&1; then
    for tmp in "$APP_ROOT"/cordn-v*; do [[ "$tmp" == "$bin" ]] || rm -rf -- "$tmp"; done
    rm -f "$old"; return 0
  fi
  journalctl -u "$CORDN_UNIT" -u "${CORDN_UNIT}-backup" -n 15 --no-pager || true
  if [[ -n "$old" ]]; then install -m 0644 "$old" "$unit.service"; rm -f "$old"; systemctl daemon-reload; systemctl restart "$CORDN_UNIT" || true; return 1; fi
  systemctl disable --now "$CORDN_UNIT" "${CORDN_UNIT}-backup.timer" >/dev/null 2>&1 || true
  rm -f "$unit.service" "$unit-backup.service" "$unit-backup.timer"; systemctl daemon-reload
  return 1
}
HIBIKI_CORDN="${HIBIKI_CORDN-$(envval HIBIKI_CORDN "$ENV_FILE")}"
HIBIKI_CORDN_RELAYS="${HIBIKI_CORDN_RELAYS-$(envval HIBIKI_CORDN_RELAYS "$ENV_FILE")}"
if [[ -z "$HIBIKI_CORDN" || "$HIBIKI_CORDN" == "$(envval '# PUBLIC' "$CORDN_ENV")" ]]; then
  if cordn_setup "${HIBIKI_CORDN_RELAYS:-$CORDN_RELAYS}"; then HIBIKI_CORDN="$CORDN_PUB"; log "private groups coordinator ${CORDN_VERSION} is running"
  else log "warning: the private groups coordinator did not start; Hibiki carries on without a new one"; fi
else systemctl disable --now "$CORDN_UNIT" "${CORDN_UNIT}-backup.timer" >/dev/null 2>&1 || true; fi # off, or another one: data is kept

ENV_NEW="$(mktemp)"
cat > "$ENV_NEW" <<ENV
# ${ENV_FILE} — written by install.sh. Owner and secret are kept across updates.
HIBIKI_OWNER=${OWNER}
HIBIKI_SECRET=${SECRET}
HIBIKI_PORT=${PORT}
HIBIKI_DATA=${DATA_DIR}
HIBIKI_ORIGIN=${ORIGIN}
HIBIKI_PRIMARY_RELAY=${HIBIKI_PRIMARY_RELAY-$(envval HIBIKI_PRIMARY_RELAY "$ENV_FILE")}
HIBIKI_SIGNER_RELAYS=${HIBIKI_SIGNER_RELAYS-$(envval HIBIKI_SIGNER_RELAYS "$ENV_FILE")}
HIBIKI_CORDN=${HIBIKI_CORDN}
HIBIKI_CORDN_RELAYS=${HIBIKI_CORDN_RELAYS}
ENV
ENV_BACKUP=""
if [[ -f "$ENV_FILE" ]]; then ENV_BACKUP="$(mktemp)"; cp -p "$ENV_FILE" "$ENV_BACKUP"; fi
install -m 0640 -o root -g "$SVC_USER" "$ENV_NEW" "$ENV_FILE"; rm -f "$ENV_NEW"

UNIT_BACKUP=""
if [[ -f "$UNIT_FILE" ]]; then UNIT_BACKUP="$(mktemp)"; cp -p "$UNIT_FILE" "$UNIT_BACKUP"; fi
cat > "$UNIT_FILE" <<UNITEOF
# ${UNIT_FILE} — Hibiki feed service. Written by install.sh; do not edit.
[Unit]
Description=Hibiki feed service (reads your circle, ranks public features, proxies media)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${SVC_USER}
Group=${SVC_USER}
EnvironmentFile=${ENV_FILE}
WorkingDirectory=${CURRENT_LINK}/service
ExecStart=${NODE} --disable-warning=ExperimentalWarning --optimize-for-size --max-semi-space-size=1 --max-old-space-size=96 dist/server.mjs
Restart=on-failure
RestartSec=5
MemoryMax=320M
Environment=MALLOC_ARENA_MAX=2 MALLOC_MMAP_THRESHOLD_=131072 MALLOC_TRIM_THRESHOLD_=131072
TasksMax=64
NoNewPrivileges=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectSystem=strict
ProtectHome=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
CapabilityBoundingSet=
SystemCallArchitectures=native
UMask=0077
ReadWritePaths=${DATA_DIR}

[Install]
WantedBy=multi-user.target
UNITEOF
chmod 0644 "$UNIT_FILE"
systemctl daemon-reload

# ---- Caddy site --------------------------------------------------------------
# Header values mirror tools/headers.mjs (tests check they match).
install -d -m 0755 "$(dirname "$SITE_FILE")"
SITE_BACKUP=""
if [[ -f "$SITE_FILE" ]]; then SITE_BACKUP="$(mktemp)"; cp -p "$SITE_FILE" "$SITE_BACKUP"; fi
cat > "$SITE_FILE" <<CADDY
# ${SITE_FILE} — Hibiki. Written by install.sh; do not edit.
${DOMAIN} {
	redir / /${APP}/
	redir /${APP} /${APP}/

	@service path /${APP}/api/* /${APP}/img/* /${APP}/media/*
	handle @service {
		request_body {
			max_size 128KB
		}
		reverse_proxy 127.0.0.1:${PORT} {
			header_up X-Real-IP {remote_host}
			flush_interval -1
		}
	}

	handle_path /${APP}/* {
		root * ${CURRENT_LINK}/web
		encode gzip
		header {
			x-content-type-options "nosniff"
			referrer-policy "no-referrer"
			permissions-policy "geolocation=(), microphone=(), camera=()"
		}
		@page not path /fonts/*
		header @page cache-control "no-cache"
		@shell path / /index.html
		header @shell {
			content-security-policy "SHELL_CSP_VALUE"
			x-frame-options "SAMEORIGIN"
		}
		header /napplet.html content-security-policy "NAPPLET_CSP_VALUE"
		header /fonts/* {
			access-control-allow-origin "*"
			cache-control "public, max-age=2592000"
		}
		file_server
	}

	handle {
		respond 404
	}
}
CADDY
SHELL_CSP="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
NAPPLET_CSP="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; font-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; sandbox allow-scripts"
sed -i -e "s|SHELL_CSP_VALUE|${SHELL_CSP}|" -e "s|NAPPLET_CSP_VALUE|${NAPPLET_CSP}|" "$SITE_FILE"

# Caddy only needs a reload when its site file changed. A reload waits for open
# connections and can hang, so an ordinary update leaves Caddy alone.
SITE_CHANGED=1
if [[ -n "$SITE_BACKUP" ]] && cmp -s "$SITE_BACKUP" "$SITE_FILE"; then SITE_CHANGED=""; fi

PREV_RELEASE="$(readlink -f "$CURRENT_LINK" 2>/dev/null || true)"
rollback() {
  log "rolling back: $1"
  if [[ -n "$SITE_BACKUP" ]]; then install -m 0644 "$SITE_BACKUP" "$SITE_FILE"; else rm -f "$SITE_FILE"; fi
  if [[ -n "$ENV_BACKUP" ]]; then cp -p "$ENV_BACKUP" "$ENV_FILE"; else rm -f "$ENV_FILE"; fi
  if [[ -n "$UNIT_BACKUP" ]]; then install -m 0644 "$UNIT_BACKUP" "$UNIT_FILE"; else systemctl disable --now "$UNIT" >/dev/null 2>&1 || true; rm -f "$UNIT_FILE"; fi
  systemctl daemon-reload
  if [[ -n "$PREV_RELEASE" && -d "$PREV_RELEASE" ]]; then
    ln -sfn "$PREV_RELEASE" "${CURRENT_LINK}.new" && mv -Tf "${CURRENT_LINK}.new" "$CURRENT_LINK"
    [[ -z "$UNIT_BACKUP" ]] || systemctl restart "$UNIT" || true
  else rm -f "$CURRENT_LINK"; fi
  rm -rf "$RELEASE_DIR"
  [[ -z "$SITE_CHANGED" ]] || systemctl reload caddy || true
  rm -f "$SITE_BACKUP" "$UNIT_BACKUP" "$ENV_BACKUP"
  die "$1; everything was put back as it was"
}

caddy_run validate >/dev/null 2>&1 || { caddy_run validate 2>&1 | tail -n 5 || true; rollback "Caddy rejected the site file"; }
caddy_run adapt 2>/dev/null | grep -cF "\"${DOMAIN}\"" >/dev/null \
  || rollback "${CADDYFILE} does not load ${SITE_FILE}; add this line to it: import sites/*.caddy"

# ---- compact the event store (ADR-0003) ---------------------------------------
# Removes replaced versions of replaceable/addressable events left by v0.2.7 and
# earlier (no backup: the store is a relay cache). Needs the service
# stopped; a no-op once clean. A failure is logged and the deploy carries on.
if [[ -f "${DATA_DIR}/events.db" ]]; then
  systemctl stop "$UNIT" 2>/dev/null || true
  log "compacting event store"
  if ! runuser -u "$SVC_USER" -- env SQLITE_TMPDIR="$DATA_DIR" timeout 1200 "$NODE" --disable-warning=ExperimentalWarning \
       "$RELEASE_DIR/service/dist/compact.mjs" "${DATA_DIR}/events.db" 2>&1 | sed 's/^/==> /'; then
    log "warning: event store compaction failed; continuing with the store as it is"
  fi
fi

# ---- flip, start, health-check -----------------------------------------------
ln -sfn "$RELEASE_DIR" "${CURRENT_LINK}.new" && mv -Tf "${CURRENT_LINK}.new" "$CURRENT_LINK"
systemctl enable "$UNIT" >/dev/null 2>&1
systemctl restart "$UNIT" || true
HEALTH=""
for _ in $(seq 1 20); do
  HEALTH="$(curl -fsS --max-time 2 "http://127.0.0.1:${PORT}/${APP}/api/health" 2>/dev/null || true)"
  [[ "$HEALTH" == *"\"version\":\"${VERSION}\""* ]] && break
  HEALTH=""; sleep 1
done
if [[ -z "$HEALTH" ]]; then journalctl -u "$UNIT" -n 30 --no-pager || true; rollback "${UNIT} did not report v${VERSION}"; fi
if [[ -n "$SITE_CHANGED" ]]; then systemctl reload caddy || rollback "Caddy did not reload"; else log "Caddy settings unchanged, no reload needed"; fi
rm -f "$SITE_BACKUP" "$UNIT_BACKUP" "$ENV_BACKUP"

CUR="$(readlink -f "$CURRENT_LINK")"
find "$RELEASES" -mindepth 1 -maxdepth 1 -type d -name '[0-9]*-[0-9]*' -printf '%f\n' | sort -r \
  | tail -n +$((KEEP_RELEASES + 1)) | while IFS= read -r d; do
      [[ "$RELEASES/$d" == "$CUR" ]] || rm -rf -- "${RELEASES:?}/$d"
    done
for d in "$APP_ROOT"/node-v*; do [[ ! -d "$d" || "$d/bin" == "$NODE_BIN" ]] || rm -rf -- "$d"; done

# A new address can take a minute to get its certificate, so this only reports.
log "checking ${ORIGIN}/${APP}/ (a first install waits for its certificate)"
LIVE=""
for _ in $(seq 1 30); do
  LIVE="$(curl -fsS --max-time 5 "${ORIGIN}/${APP}/api/health" 2>/dev/null || true)"
  [[ "$LIVE" == *"\"version\":\"${VERSION}\""* ]] && break
  LIVE=""; sleep 2
done
[[ -n "$LIVE" ]] || log "warning: running, but ${ORIGIN} does not answer yet; check its DNS record and 'journalctl -u caddy -n 30'"
log "done: Hibiki v${VERSION} at ${ORIGIN}/${APP}/ (owner ${OWNER:0:12}…, images via ${IMG})"
