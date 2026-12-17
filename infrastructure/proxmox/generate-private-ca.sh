#!/usr/bin/env bash
# ==============================================================================
# NEXUS INFINITY — Private Root CA & iPadOS 16 Safari-Compliant TLS Certs
# Generates:
#   - ca.crt / ca.key     (Private Root CA, RSA 4096, 10 years, install on iPad)
#   - server.crt / .key   (Leaf TLS cert, 365 days <= Apple 397-day limit, SAN IP+DNS)
# Usage:
#   NEXUS_IP="<vm-ip>" NEXUS_DNS="nexus.home.arpa" CERTS_DIR="/opt/nexus/config/certs" \
#   bash generate-private-ca.sh
# ==============================================================================
set -euo pipefail

NEXUS_IP="${NEXUS_IP:?NEXUS_IP must be provided}"
NEXUS_DNS="${NEXUS_DNS:-nexus.home.arpa}"
CERTS_DIR="${CERTS_DIR:-/opt/nexus/config/certs}"

mkdir -p "${CERTS_DIR}"
umask 077

if [ ! -f "${CERTS_DIR}/ca.key" ] || [ ! -f "${CERTS_DIR}/ca.crt" ]; then
  echo "[1/3] Generating NEXUS Private Root CA (RSA 4096)..."
  openssl genrsa -out "${CERTS_DIR}/ca.key" 4096
  openssl req -x509 -new -nodes -key "${CERTS_DIR}/ca.key" -sha256 -days 3650 \
    -out "${CERTS_DIR}/ca.crt" \
    -subj "/C=BR/O=NEXUS Command Center/CN=NEXUS Private Root CA" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign"
fi

echo "[2/3] Generating Server Leaf Certificate (SAN IP:${NEXUS_IP}, DNS:${NEXUS_DNS}, 365d)..."
cat > "${CERTS_DIR}/server-ext.cnf" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=@alt_names

[alt_names]
DNS.1=${NEXUS_DNS}
DNS.2=nexus-core.local
IP.1=${NEXUS_IP}
EOF

openssl genrsa -out "${CERTS_DIR}/server.key" 2048
openssl req -new -key "${CERTS_DIR}/server.key" \
  -out "${CERTS_DIR}/server.csr" \
  -subj "/C=BR/O=NEXUS Command Center/CN=${NEXUS_DNS}"

openssl x509 -req -in "${CERTS_DIR}/server.csr" \
  -CA "${CERTS_DIR}/ca.crt" -CAkey "${CERTS_DIR}/ca.key" -CAcreateserial \
  -out "${CERTS_DIR}/server.crt" -days 365 -sha256 \
  -extfile "${CERTS_DIR}/server-ext.cnf"

rm -f "${CERTS_DIR}/server.csr" "${CERTS_DIR}/server-ext.cnf"

# Restrict private keys, allow Nginx container read access to certs
chmod 600 "${CERTS_DIR}/ca.key"
chmod 640 "${CERTS_DIR}/server.key"
chmod 644 "${CERTS_DIR}/ca.crt" "${CERTS_DIR}/server.crt"

echo "[3/3] Certificate Verification:"
openssl verify -CAfile "${CERTS_DIR}/ca.crt" "${CERTS_DIR}/server.crt"
openssl x509 -in "${CERTS_DIR}/server.crt" -noout -subject -dates -ext subjectAltName
echo "[DONE] Install http://${NEXUS_IP}/ca/nexus-root-ca.crt on iPadOS 16 -> Settings -> Profile Downloaded -> About -> Certificate Trust Settings."
