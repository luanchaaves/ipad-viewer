#!/usr/bin/env bash
# ==============================================================================
# NEXUS INFINITY — Private CA Certificate Rotation & Binary DER CRL Tool
# Maintains:
#   - ca.crl      (Binary DER format published via HTTP/HTTPS for Schannel/Safari)
#   - ca.crl.pem  (PEM format kept for internal OpenSSL verification)
# Usage:
#   # Refresh CRL (run weekly via cron to keep nextUpdate valid in binary DER)
#   CERTS_DIR="/opt/nexus/config/certs" bash rotate-or-revoke-ca.sh refresh-crl
#   # Revoke a specific certificate file and republish binary DER + PEM CRL
#   CERTS_DIR="/opt/nexus/config/certs" bash rotate-or-revoke-ca.sh revoke /path/to/old.crt
#   # Rotate server leaf cert safely (validates & installs replacement BEFORE any revocation)
#   NEXUS_IP="<vm-ip>" CERTS_DIR="/opt/nexus/config/certs" bash rotate-or-revoke-ca.sh rotate-server [--revoke-old]
# ==============================================================================
set -euo pipefail

ACTION="${1:-}"
CERTS_DIR="${CERTS_DIR:-/opt/nexus/config/certs}"
PUBLIC_CERTS_DIR="${PUBLIC_CERTS_DIR:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

sync_public_certs() {
  if [ -n "${PUBLIC_CERTS_DIR}" ]; then
    mkdir -p "${PUBLIC_CERTS_DIR}"
    chmod 755 "${PUBLIC_CERTS_DIR}"
    cp -f "${CERTS_DIR}/ca.crt" "${PUBLIC_CERTS_DIR}/ca.crt"
    cp -f "${CERTS_DIR}/ca.crl" "${PUBLIC_CERTS_DIR}/ca.crl"
    [ -f "${CERTS_DIR}/server.crt" ] && cp -f "${CERTS_DIR}/server.crt" "${PUBLIC_CERTS_DIR}/server.crt"
    [ -f "${CERTS_DIR}/server.key" ] && cp -f "${CERTS_DIR}/server.key" "${PUBLIC_CERTS_DIR}/server.key"
    rm -f "${PUBLIC_CERTS_DIR}/ca.key" "${PUBLIC_CERTS_DIR}/ca.cnf" "${PUBLIC_CERTS_DIR}/index.txt"
    chmod 644 "${PUBLIC_CERTS_DIR}/ca.crt" "${PUBLIC_CERTS_DIR}/ca.crl" "${PUBLIC_CERTS_DIR}/server.crt" 2>/dev/null || true
    chmod 640 "${PUBLIC_CERTS_DIR}/server.key" 2>/dev/null || true
  fi
}

publish_der_crl() {
  local tmp_pem="${CERTS_DIR}/ca.new.crl.pem"
  local tmp_der="${CERTS_DIR}/ca.new.crl"
  trap 'rm -f "${tmp_pem}" "${tmp_der}"' RETURN

  openssl ca -batch -config "${CERTS_DIR}/ca.cnf" -gencrl -out "${tmp_pem}"
  openssl crl -in "${tmp_pem}" -outform DER -out "${tmp_der}"

  # Verify binary DER signature & format before atomic swap
  openssl crl -inform DER -in "${tmp_der}" -CAfile "${CERTS_DIR}/ca.crt" -noout
  if grep -q "BEGIN X509 CRL" "${tmp_der}" 2>/dev/null; then
    echo "[FATAL] Generated CRL is PEM instead of binary DER!" >&2
    return 1
  fi

  chmod 644 "${tmp_pem}" "${tmp_der}"
  mv -f "${tmp_pem}" "${CERTS_DIR}/ca.crl.pem"
  mv -f "${tmp_der}" "${CERTS_DIR}/ca.crl"
  sync_public_certs
  trap - RETURN
}

case "${ACTION}" in
  refresh-crl)
    publish_der_crl
    openssl crl -inform DER -in "${CERTS_DIR}/ca.crl" -noout -lastupdate -nextupdate
    echo "[OK] Binary DER CRL refreshed at ${CERTS_DIR}/ca.crl (PEM at ${CERTS_DIR}/ca.crl.pem)"
    ;;
  revoke)
    TARGET_CERT="${2:?Provide certificate path to revoke}"
    openssl ca -batch -config "${CERTS_DIR}/ca.cnf" -revoke "${TARGET_CERT}" -crl_reason superseded
    publish_der_crl
    openssl crl -inform DER -in "${CERTS_DIR}/ca.crl" -noout -lastupdate -nextupdate
    echo "[OK] Revoked ${TARGET_CERT} and published updated binary DER CRL."
    ;;
  rotate-server)
    NEXUS_IP="${NEXUS_IP:?NEXUS_IP must be provided}"
    REVOKE_OLD="${2:-}"
    PREV_BACKUP=""
    if [ -f "${CERTS_DIR}/server.crt" ]; then
      PREV_BACKUP="${CERTS_DIR}/server.$(date +%Y%m%d%H%M%S).prev.crt"
      cp "${CERTS_DIR}/server.crt" "${PREV_BACKUP}"
      chmod 600 "${PREV_BACKUP}"
    fi

    # 1. Issue, validate, and atomically install the replacement leaf cert + DER CRL FIRST
    NEXUS_IP="${NEXUS_IP}" CERTS_DIR="${CERTS_DIR}" bash "${SCRIPT_DIR}/generate-private-ca.sh"

    # 2. Only revoke the previous cert if explicitly requested AFTER replacement succeeded
    if [ "${REVOKE_OLD}" = "--revoke-old" ] && [ -n "${PREV_BACKUP}" ]; then
      openssl ca -batch -config "${CERTS_DIR}/ca.cnf" -revoke "${PREV_BACKUP}" -crl_reason superseded || true
      publish_der_crl
      echo "[OK] Previous certificate revoked after replacement validation."
    fi
    echo "[OK] Server certificate rotated safely with binary DER CRL. Validate with nginx -t and reload Nginx."
    ;;
  *)
    echo "Usage: $0 {refresh-crl|revoke <cert.pem>|rotate-server [--revoke-old]}"
    exit 1
    ;;
esac
