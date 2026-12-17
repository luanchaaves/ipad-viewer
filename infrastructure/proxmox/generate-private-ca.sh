#!/usr/bin/env bash
# ==============================================================================
# NEXUS INFINITY — Private Root CA, Leaf Cert (iPadOS 16) & CRL Generator
# Generates / maintains:
#   - ca.crt / ca.key     (Private Root CA, RSA 4096, 10 years, install on iPad)
#   - server.crt / .key   (Leaf TLS cert, 365 days <= Apple 397-day limit, SAN IP+DNS)
#   - ca.crl              (X.509 Certificate Revocation List, 30-day nextUpdate)
# Usage:
#   NEXUS_IP="<vm-ip>" NEXUS_DNS="nexus.home.arpa" CERTS_DIR="/opt/nexus/config/certs" \
#   bash generate-private-ca.sh
#   (Set CRL_ONLY=1 to initialize CA DB & generate ca.crl without regenerating certs)
# ==============================================================================
set -euo pipefail

NEXUS_IP="${NEXUS_IP:?NEXUS_IP must be provided}"
NEXUS_DNS="${NEXUS_DNS:-nexus.home.arpa}"
CERTS_DIR="${CERTS_DIR:-/opt/nexus/config/certs}"
CRL_ONLY="${CRL_ONLY:-0}"

mkdir -p "${CERTS_DIR}/newcerts"
umask 077

# Ensure OpenSSL CA database exists for CRL & revocation lifecycle
touch "${CERTS_DIR}/index.txt"
[ -f "${CERTS_DIR}/serial" ] || echo "1000" > "${CERTS_DIR}/serial"
[ -f "${CERTS_DIR}/crlnumber" ] || echo "1000" > "${CERTS_DIR}/crlnumber"

cat > "${CERTS_DIR}/ca.cnf" <<EOF
[ca]
default_ca = nexus_ca

[nexus_ca]
dir = ${CERTS_DIR}
database = \$dir/index.txt
new_certs_dir = \$dir/newcerts
certificate = \$dir/ca.crt
serial = \$dir/serial
crlnumber = \$dir/crlnumber
private_key = \$dir/ca.key
default_days = 365
default_crl_days = 30
default_md = sha256
policy = policy_any
copy_extensions = copy

[policy_any]
countryName = optional
organizationName = optional
commonName = supplied
EOF

if [ ! -f "${CERTS_DIR}/ca.key" ] || [ ! -f "${CERTS_DIR}/ca.crt" ]; then
  echo "[1/4] Generating NEXUS Private Root CA (RSA 4096)..."
  openssl genrsa -out "${CERTS_DIR}/ca.key" 4096
  openssl req -x509 -new -nodes -key "${CERTS_DIR}/ca.key" -sha256 -days 3650 \
    -out "${CERTS_DIR}/ca.crt" \
    -subj "/C=BR/O=NEXUS Command Center/CN=NEXUS Private Root CA" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign"
fi

if [ "${CRL_ONLY}" != "1" ]; then
  echo "[2/4] Generating Server Leaf Certificate (SAN IP:${NEXUS_IP}, DNS:${NEXUS_DNS}, 365d)..."
  cat > "${CERTS_DIR}/server-ext.cnf" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
crlDistributionPoints=URI:http://${NEXUS_IP}/ca/nexus-root-ca.crl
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

  openssl ca -batch -config "${CERTS_DIR}/ca.cnf" \
    -in "${CERTS_DIR}/server.csr" \
    -out "${CERTS_DIR}/server.crt" \
    -days 365 -notext -extfile "${CERTS_DIR}/server-ext.cnf"

  rm -f "${CERTS_DIR}/server.csr" "${CERTS_DIR}/server-ext.cnf"
fi

echo "[3/4] Generating X.509 Certificate Revocation List (ca.crl, 30d)..."
openssl ca -config "${CERTS_DIR}/ca.cnf" -gencrl -out "${CERTS_DIR}/ca.crl"

# Restrict private keys, allow Nginx container read access to public certs & CRL
chmod 600 "${CERTS_DIR}/ca.key"
chmod 640 "${CERTS_DIR}/server.key" 2>/dev/null || true
chmod 644 "${CERTS_DIR}/ca.crt" "${CERTS_DIR}/server.crt" "${CERTS_DIR}/ca.crl"

echo "[4/4] Certificate & CRL Verification:"
openssl verify -CAfile "${CERTS_DIR}/ca.crt" -crl_check -CRLfile "${CERTS_DIR}/ca.crl" "${CERTS_DIR}/server.crt"
openssl x509 -in "${CERTS_DIR}/server.crt" -noout -subject -dates -ext subjectAltName
openssl crl -in "${CERTS_DIR}/ca.crl" -noout -lastupdate -nextupdate
echo "[DONE] CA: http://${NEXUS_IP}/ca/nexus-root-ca.crt | CRL: http://${NEXUS_IP}/ca/nexus-root-ca.crl"
