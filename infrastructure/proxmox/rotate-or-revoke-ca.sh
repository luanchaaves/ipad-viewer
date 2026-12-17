#!/usr/bin/env bash
# ==============================================================================
# NEXUS INFINITY — Private CA Certificate Rotation & Revocation Tool
# Usage:
#   # Rotate server leaf cert (revokes old leaf cert, publishes new CRL, issues new leaf)
#   NEXUS_IP="<vm-ip>" bash rotate-or-revoke-ca.sh rotate-server
#   # Revoke a specific certificate file and refresh ca.crl
#   bash rotate-or-revoke-ca.sh revoke /opt/nexus/config/certs/old-server.crt
#   # Refresh CRL (run monthly via cron to keep nextUpdate valid)
#   bash rotate-or-revoke-ca.sh refresh-crl
# ==============================================================================
set -euo pipefail

ACTION="${1:-}"
CERTS_DIR="${CERTS_DIR:-/opt/nexus/config/certs}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

case "${ACTION}" in
  refresh-crl)
    openssl ca -config "${CERTS_DIR}/ca.cnf" -gencrl -out "${CERTS_DIR}/ca.crl"
    chmod 644 "${CERTS_DIR}/ca.crl"
    openssl crl -in "${CERTS_DIR}/ca.crl" -noout -lastupdate -nextupdate
    echo "[OK] CRL refreshed at ${CERTS_DIR}/ca.crl"
    ;;
  revoke)
    TARGET_CERT="${2:?Provide certificate path to revoke}"
    openssl ca -config "${CERTS_DIR}/ca.cnf" -revoke "${TARGET_CERT}" -crl_reason keyCompromise
    openssl ca -config "${CERTS_DIR}/ca.cnf" -gencrl -out "${CERTS_DIR}/ca.crl"
    chmod 644 "${CERTS_DIR}/ca.crl"
    echo "[OK] Revoked ${TARGET_CERT} and published updated CRL."
    ;;
  rotate-server)
    NEXUS_IP="${NEXUS_IP:?NEXUS_IP must be provided}"
    if [ -f "${CERTS_DIR}/server.crt" ]; then
      BACKUP="${CERTS_DIR}/server.$(date +%Y%m%d%H%M%S).revoked.crt"
      cp "${CERTS_DIR}/server.crt" "${BACKUP}"
      openssl ca -config "${CERTS_DIR}/ca.cnf" -revoke "${BACKUP}" -crl_reason superseded || true
    fi
    NEXUS_IP="${NEXUS_IP}" CERTS_DIR="${CERTS_DIR}" bash "${SCRIPT_DIR}/generate-private-ca.sh"
    echo "[OK] Server certificate rotated and CRL updated. Reload Nginx to apply."
    ;;
  *)
    echo "Usage: $0 {refresh-crl|revoke <cert.pem>|rotate-server}"
    exit 1
    ;;
esac
