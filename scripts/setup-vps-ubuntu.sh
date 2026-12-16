#!/usr/bin/env bash
set -Eeuo pipefail

readonly DB_NAME="kp_db"
readonly DB_USER="kp_app"
readonly DB_HOST="127.0.0.1"
readonly CREDENTIALS_FILE="/root/kp-vps-credentials.env"

log() {
  printf '[setup-vps] %s\n' "$1"
}

fail() {
  printf '[setup-vps] ERROR: %s\n' "$1" >&2
  exit 1
}

if [[ "${EUID}" -ne 0 ]]; then
  fail "Jalankan dengan sudo: sudo bash scripts/setup-vps-ubuntu.sh"
fi

if [[ ! -r /etc/os-release ]]; then
  fail "Tidak dapat mendeteksi OS melalui /etc/os-release."
fi

# shellcheck disable=SC1091
source /etc/os-release
if [[ "${ID:-}" != "ubuntu" || "${VERSION_ID:-}" != "22.04" ]]; then
  fail "Script ini hanya mendukung Ubuntu 22.04."
fi

log "Memasang paket dasar dan MySQL Server."
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git gnupg mysql-server openssl

log "Menambahkan repository NodeSource untuk Node.js 24."
install -d -m 0755 /etc/apt/keyrings
curl --fail --location --silent --show-error \
  https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
  | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
chmod 0644 /etc/apt/keyrings/nodesource.gpg

node_arch="$(dpkg --print-architecture)"
printf 'deb [arch=%s signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main\n' \
  "$node_arch" > /etc/apt/sources.list.d/nodesource.list

log "Menambahkan repository resmi Caddy."
curl --fail --location --silent --show-error \
  https://dl.cloudsmith.io/public/caddy/stable/gpg.key \
  | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl --fail --location --silent --show-error \
  https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt \
  -o /etc/apt/sources.list.d/caddy-stable.list
chmod 0644 \
  /usr/share/keyrings/caddy-stable-archive-keyring.gpg \
  /etc/apt/sources.list.d/caddy-stable.list

log "Memasang Node.js 24, PM2, dan Caddy."
apt-get update
apt-get install -y nodejs caddy
npm install --global pm2

log "Mengaktifkan MySQL dan membatasi koneksi database ke VPS."
install -d -m 0755 /etc/mysql/mysql.conf.d
cat > /etc/mysql/mysql.conf.d/99-local-only.cnf <<'EOF'
[mysqld]
bind-address = 127.0.0.1
EOF
systemctl enable --now mysql
systemctl restart mysql

mysql_bind_address="$(
  mysql --protocol=socket --batch --skip-column-names -uroot \
    -e "SELECT @@GLOBAL.bind_address;"
)"
if [[ "$mysql_bind_address" != "$DB_HOST" ]]; then
  fail "MySQL tidak bind ke $DB_HOST (terdeteksi: $mysql_bind_address)."
fi

existing_user_count="$(
  mysql --protocol=socket --batch --skip-column-names -uroot \
    -e "SELECT COUNT(*) FROM mysql.user WHERE user='${DB_USER}' AND host='${DB_HOST}';"
)"

if [[ -e "$CREDENTIALS_FILE" ]]; then
  if [[ ! -f "$CREDENTIALS_FILE" || -L "$CREDENTIALS_FILE" ]]; then
    fail "$CREDENTIALS_FILE harus berupa file biasa, bukan symlink."
  fi
  chmod 0600 "$CREDENTIALS_FILE"
  db_password="$(
    sed -n 's/^DATABASE_PASSWORD=//p' "$CREDENTIALS_FILE"
  )"
  if [[ ! "$db_password" =~ ^[a-f0-9]{32}$ ]]; then
    fail "$CREDENTIALS_FILE tidak berisi password yang dikenali; periksa manual."
  fi
elif [[ "$existing_user_count" -gt 0 ]]; then
  fail "User MySQL $DB_USER sudah ada tetapi file kredensial tidak ada. Tidak mengubah password."
else
  db_password="$(openssl rand -hex 16)"
  umask 077
  printf 'DATABASE_HOST=%s\nDATABASE_PORT=3306\nDATABASE_USER=%s\nDATABASE_PASSWORD=%s\nDATABASE_NAME=%s\n' \
    "$DB_HOST" "$DB_USER" "$db_password" "$DB_NAME" > "$CREDENTIALS_FILE"
  chmod 0600 "$CREDENTIALS_FILE"
fi

log "Menyiapkan database dan user aplikasi terbatas."
mysql --protocol=socket -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'${DB_HOST}'
  IDENTIFIED BY '${db_password}';
ALTER USER '${DB_USER}'@'${DB_HOST}'
  IDENTIFIED BY '${db_password}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'${DB_HOST}';
FLUSH PRIVILEGES;
SQL

log "Mengaktifkan Caddy."
systemctl enable --now caddy

node_version="$(node --version)"
if [[ "$node_version" != v24.* ]]; then
  fail "Versi Node.js yang terpasang bukan 24.x: $node_version"
fi

log "Instalasi selesai."
printf 'Node.js: %s\n' "$node_version"
printf 'npm: %s\n' "$(npm --version)"
printf 'Git: %s\n' "$(git --version)"
printf 'PM2 package:\n'
npm list --global pm2 --depth=0
printf 'Caddy: %s\n' "$(caddy version | head -n 1)"
printf 'Database: %s pada %s:3306\n' "$DB_NAME" "$DB_HOST"
printf 'Kredensial database tersimpan dengan permission 0600 di %s\n' "$CREDENTIALS_FILE"
printf 'Salin nilainya secara aman ke environment aplikasi. Jangan commit file tersebut.\n'
