#!/usr/bin/env bash
# ==============================================================================
# NEXUS INFINITY — Private Root CA, Leaf Cert (iPadOS 16 / Windows Schannel) & DER CRL
# Generates / maintains:
#   - ca.crt / ca.key     (Private Root CA, RSA 4096, 10 years — NEVER regenerated if present)
#   - server.crt / .key   (Leaf TLS cert, 365d <= Apple 397d limit, SAN IP+DNS, EKU, KU, AKI, HTTP CDP)
#   - ca.crl              (Binary DER X.509 CRL served by Nginx at /ca/nexus-root-ca.crl)
#   - ca.crl.pem          (PEM X.509 CRL for internal OpenSSL verification)
# Usage:
#   NEXUS_IP="<vm-ip>" NEXUS_DNS="nexus.home.arpa" CERTS_DIR="/opt/nexus/config/certs" \
#   bash generate-private-ca.sh
#   (Set CRL_ONLY=1 to refresh DER+PEM CRL without issuing a new leaf certificate)
# ==============================================================================
set -euo pipefail

NEXUS_IP="${NEXUS_IP:?NEXUS_IP must be provided}"
NEXUS_DNS="${NEXUS_DNS:-nexus.home.arpa}"
CERTS_DIR="${CERTS_DIR:-/opt/nexus/config/certs}"
PUBLIC_CERTS_DIR="${PUBLIC_CERTS_DIR:-}"
CRL_ONLY="${CRL_ONLY:-0}"
CDP_URL="http://${NEXUS_IP}/ca/nexus-root-ca.crl"

mkdir -p "${CERTS_DIR}/newcerts"
umask 077

cleanup_staging() {
  rm -f \
    "${CERTS_DIR}/server.new.key" \
    "${CERTS_DIR}/server.new.csr" \
    "${CERTS_DIR}/server.new.crt" \
    "${CERTS_DIR}/server-ext.cnf" \
    "${CERTS_DIR}/ca.new.crl.pem" \
    "${CERTS_DIR}/ca.new.crl"
}
trap cleanup_staging EXIT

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
unique_subject = no
copy_extensions = none
crl_extensions = crl_ext

[policy_any]
countryName = optional
organizationName = optional
commonName = supplied

[crl_ext]
authorityKeyIdentifier = keyid:always
EOF

EXISTING_CA_SHA1=""
if [ -f "${CERTS_DIR}/ca.key" ] && [ -f "${CERTS_DIR}/ca.crt" ]; then
  EXISTING_CA_SHA1="$(openssl x509 -in "${CERTS_DIR}/ca.crt" -noout -fingerprint -sha1 | cut -d= -f2)"
  echo "[1/5] Preserving existing NEXUS Private Root CA (SHA1=${EXISTING_CA_SHA1})"
elif [ -f "${CERTS_DIR}/ca.key" ] || [ -f "${CERTS_DIR}/ca.crt" ]; then
  echo "[FATAL] Partial Root CA files detected in ${CERTS_DIR} (ca.crt or ca.key missing). Refusing silent Root CA regeneration!" >&2
  exit 1
else
  echo "[1/5] Generating NEXUS Private Root CA (RSA 4096)..."
  openssl genrsa -out "${CERTS_DIR}/ca.key" 4096
  openssl req -x509 -new -nodes -key "${CERTS_DIR}/ca.key" -sha256 -days 3650 \
    -out "${CERTS_DIR}/ca.crt" \
    -subj "/C=BR/O=NEXUS Command Center/CN=NEXUS Private Root CA" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -addext "subjectKeyIdentifier=hash"
  EXISTING_CA_SHA1="$(openssl x509 -in "${CERTS_DIR}/ca.crt" -noout -fingerprint -sha1 | cut -d= -f2)"
fi

if [ "${CRL_ONLY}" != "1" ]; then
  echo "[2/5] Staging new Server Leaf Certificate (SAN IP:${NEXUS_IP}, DNS:${NEXUS_DNS}, CDP:${CDP_URL}, 365d)..."
  cat > "${CERTS_DIR}/server-ext.cnf" <<EOF
basicConstraints=critical,CA:FALSE
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid:always,issuer
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
crlDistributionPoints=URI:${CDP_URL}
subjectAltName=@alt_names

[alt_names]
DNS.1=${NEXUS_DNS}
DNS.2=nexus-core.local
IP.1=${NEXUS_IP}
EOF

  openssl genrsa -out "${CERTS_DIR}/server.new.key" 2048
  openssl req -new -key "${CERTS_DIR}/server.new.key" \
    -out "${CERTS_DIR}/server.new.csr" \
    -subj "/C=BR/O=NEXUS Command Center/CN=${NEXUS_DNS}"

  openssl ca -batch -config "${CERTS_DIR}/ca.cnf" \
    -in "${CERTS_DIR}/server.new.csr" \
    -out "${CERTS_DIR}/server.new.crt" \
    -days 365 -notext -extfile "${CERTS_DIR}/server-ext.cnf"
fi

echo "[3/5] Staging X.509 CRL (PEM internal + binary DER public, 30d)..."
openssl ca -batch -config "${CERTS_DIR}/ca.cnf" -gencrl -out "${CERTS_DIR}/ca.new.crl.pem"
openssl crl -in "${CERTS_DIR}/ca.new.crl.pem" -outform DER -out "${CERTS_DIR}/ca.new.crl"

echo "[4/5] Validating staged PKI artifacts before atomic swap..."
CURRENT_CA_SHA1="$(openssl x509 -in "${CERTS_DIR}/ca.crt" -noout -fingerprint -sha1 | cut -d= -f2)"
if [ "${CURRENT_CA_SHA1}" != "${EXISTING_CA_SHA1}" ]; then
  echo "[FATAL] Root CA fingerprint changed! Aborting." >&2
  exit 1
fi

# Verify binary DER CRL (must parse as DER and NOT contain PEM header)
openssl crl -inform DER -in "${CERTS_DIR}/ca.new.crl" -CAfile "${CERTS_DIR}/ca.crt" -noout
if grep -q "BEGIN X509 CRL" "${CERTS_DIR}/ca.new.crl" 2>/dev/null; then
  echo "[FATAL] Staged ca.new.crl is PEM instead of binary DER!" >&2
  exit 1
fi

if [ "${CRL_ONLY}" != "1" ]; then
  # Verify key matches certificate
  CERT_PUB="$(openssl x509 -in "${CERTS_DIR}/server.new.crt" -noout -pubkey)"
  KEY_PUB="$(openssl pkey -in "${CERTS_DIR}/server.new.key" -pubout)"
  if [ "${CERT_PUB}" != "${KEY_PUB}" ]; then
    echo "[FATAL] Public key mismatch between server.new.key and server.new.crt!" >&2
    exit 1
  fi

  # Verify chain + CRL check
  openssl verify -CAfile "${CERTS_DIR}/ca.crt" -crl_check -CRLfile "${CERTS_DIR}/ca.new.crl.pem" "${CERTS_DIR}/server.new.crt"

  # Verify required extensions (SAN IP+DNS, KU, EKU, AKI, CDP)
  CERT_EXT="$(openssl x509 -in "${CERTS_DIR}/server.new.crt" -noout -text)"
  echo "${CERT_EXT}" | grep -Fq "IP Address:${NEXUS_IP}"
  echo "${CERT_EXT}" | grep -Fq "DNS:${NEXUS_DNS}"
  echo "${CERT_EXT}" | grep -Fq "DNS:nexus-core.local"
  echo "${CERT_EXT}" | grep -Fq "TLS Web Server Authentication"
  echo "${CERT_EXT}" | grep -Fq "Digital Signature"
  echo "${CERT_EXT}" | grep -Fq "Key Encipherment"
  echo "${CERT_EXT}" | grep -Fq "X509v3 Authority Key Identifier"
  echo "${CERT_EXT}" | grep -Fq "URI:${CDP_URL}"

  # Atomic swap of leaf key + cert
  chmod 640 "${CERTS_DIR}/server.new.key"
  chmod 644 "${CERTS_DIR}/server.new.crt"
  mv -f "${CERTS_DIR}/server.new.key" "${CERTS_DIR}/server.key"
  mv -f "${CERTS_DIR}/server.new.crt" "${CERTS_DIR}/server.crt"
fi

# Atomic swap of CRL (PEM internal + DER public)
chmod 644 "${CERTS_DIR}/ca.new.crl.pem" "${CERTS_DIR}/ca.new.crl"
mv -f "${CERTS_DIR}/ca.new.crl.pem" "${CERTS_DIR}/ca.crl.pem"
mv -f "${CERTS_DIR}/ca.new.crl" "${CERTS_DIR}/ca.crl"

# Enforce strict private key permissions
chmod 600 "${CERTS_DIR}/ca.key"
chmod 640 "${CERTS_DIR}/server.key" 2>/dev/null || true
chmod 644 "${CERTS_DIR}/ca.crt" "${CERTS_DIR}/server.crt" "${CERTS_DIR}/ca.crl" "${CERTS_DIR}/ca.crl.pem"

# Optionally sync ONLY Nginx-required public/leaf files (NEVER ca.key!) to isolated mount directory
if [ -n "${PUBLIC_CERTS_DIR}" ]; then
  mkdir -p "${PUBLIC_CERTS_DIR}"
  chmod 755 "${PUBLIC_CERTS_DIR}"
  cp -f "${CERTS_DIR}/ca.crt" "${PUBLIC_CERTS_DIR}/ca.crt"
  cp -f "${CERTS_DIR}/ca.crl" "${PUBLIC_CERTS_DIR}/ca.crl"
  cp -f "${CERTS_DIR}/server.crt" "${PUBLIC_CERTS_DIR}/server.crt"
  cp -f "${CERTS_DIR}/server.key" "${PUBLIC_CERTS_DIR}/server.key"
  rm -f "${PUBLIC_CERTS_DIR}/ca.key" "${PUBLIC_CERTS_DIR}/ca.cnf" "${PUBLIC_CERTS_DIR}/index.txt"
  chmod 644 "${PUBLIC_CERTS_DIR}/ca.crt" "${PUBLIC_CERTS_DIR}/ca.crl" "${PUBLIC_CERTS_DIR}/server.crt"
  chmod 640 "${PUBLIC_CERTS_DIR}/server.key"
fi

echo "[5/5] Active PKI Summary:"
echo "CA_SHA1=${CURRENT_CA_SHA1}"
openssl x509 -in "${CERTS_DIR}/server.crt" -noout -serial -subject -dates -ext subjectAltName,keyUsage,extendedKeyUsage,authorityKeyIdentifier,crlDistributionPoints
openssl crl -inform DER -in "${CERTS_DIR}/ca.crl" -noout -lastupdate -nextupdate
echo "[DONE] CA: http://${NEXUS_IP}/ca/nexus-root-ca.crt | DER CRL: ${CDP_URL}"
