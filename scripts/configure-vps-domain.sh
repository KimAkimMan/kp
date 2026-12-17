#!/usr/bin/env bash
set -Eeuo pipefail

readonly DOMAIN="sipantaukng.dpdns.org"
readonly CADDYFILE="/etc/caddy/Caddyfile"
readonly SITES_DIR="/etc/caddy/sites.d"
readonly SITE_FILE="${SITES_DIR}/kp.caddy"
readonly IMPORT_LINE="import ${SITES_DIR}/*.caddy"

fail() {
  printf '[configure-vps-domain] ERROR: %s\n' "$1" >&2
  exit 1
}

if [[ "${EUID}" -ne 0 ]]; then
  fail "Jalankan dengan sudo: sudo bash scripts/configure-vps-domain.sh"
fi

if ! command -v caddy >/dev/null 2>&1 || [[ ! -f "$CADDYFILE" ]]; then
  fail "Caddy belum terpasang atau $CADDYFILE tidak ditemukan."
fi

install -d -m 0755 "$SITES_DIR"

site_tmp="$(mktemp)"
backup_tmp=""
created_site=0
trap 'rm -f "$site_tmp"; if [[ -n "$backup_tmp" ]]; then rm -f "$backup_tmp"; fi' EXIT

cat > "$site_tmp" <<EOF
${DOMAIN} {
    reverse_proxy 127.0.0.1:3000
}
EOF
caddy fmt --overwrite "$site_tmp"

if [[ -e "$SITE_FILE" ]]; then
  if [[ ! -f "$SITE_FILE" || -L "$SITE_FILE" ]] || ! cmp -s "$site_tmp" "$SITE_FILE"; then
    fail "$SITE_FILE sudah ada dengan isi berbeda; periksa manual sebelum mengganti."
  fi
else
  install -m 0644 "$site_tmp" "$SITE_FILE"
  created_site=1
fi

if ! grep -Fqx "$IMPORT_LINE" "$CADDYFILE"; then
  backup_tmp="$(mktemp)"
  cp -a "$CADDYFILE" "$backup_tmp"
  printf '\n%s\n' "$IMPORT_LINE" >> "$CADDYFILE"
fi

if ! caddy validate --config "$CADDYFILE" --adapter caddyfile; then
  if [[ -n "$backup_tmp" ]]; then
    cp -a "$backup_tmp" "$CADDYFILE"
  fi
  if [[ "$created_site" -eq 1 ]]; then
    rm -f "$SITE_FILE"
  fi
  fail "Validasi konfigurasi gagal; perubahan yang dibuat sudah dibatalkan."
fi

if ! systemctl reload caddy; then
  if [[ -n "$backup_tmp" ]]; then
    cp -a "$backup_tmp" "$CADDYFILE"
  fi
  if [[ "$created_site" -eq 1 ]]; then
    rm -f "$SITE_FILE"
  fi
  fail "Caddy gagal memuat konfigurasi; perubahan yang dibuat sudah dibatalkan."
fi

printf 'Caddy dikonfigurasi untuk https://%s -> 127.0.0.1:3000\n' "$DOMAIN"
