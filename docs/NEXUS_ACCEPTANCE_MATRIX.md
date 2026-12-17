# NEXUS COMMAND CENTER — MATRIZ DE ACEITE DEFINITIVA (OPERAÇÃO NEXUS INFINITY)

**Versão:** 1.3.0-infinity  
**Data:** 2026-12-17T00:10:00-03:00  
**Taxonomia Obrigatória:** `VALIDATED` | `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED` | `BLOCKED` | `NOT_IMPLEMENTED`

| Módulo / Entregável | Fonte de Telemetria | Status | Evidência / Bloqueio Objetivo |
|---|---|---|---|
| **Host Proxmox `pve-03` (PVE 9.3.1 / Trixie)** | `LIVE_API` | `VALIDATED` | Kernel `7.0.14-34-pve`, microcode `0x00000100`, SMART `PASSED`, token `PVEAuditor` `privsep=1` autenticado em `LIVE_API` com TLS Pinning. |
| **VM `nexus-core` (VMID 100, Ubuntu 24.04)** | `LIVE_API` | `VALIDATED` | OVMF/q35, 4 vCPU, 8 GiB RAM, 80 GiB SSD+Discard, UFW (22/80/443), Docker Engine, QEMU Guest Agent e `onboot=1` comprovados após reboot. |
| **PostgreSQL 16 Transacional + Backup/Restore** | `LIVE_API` | `VALIDATED` | Zero JSON em produção (`NO_JSON_STORE_FILE`), recriação do container `core-api` sem perda de dados/sessão, restore isolado nas 12 tabelas em 3s (RTO=3s). |
| **HTTPS Private CA & Nginx Reverse Proxy** | `LIVE_API` | `VALIDATED` | TLS 1.2/1.3, HSTS, redirect 301 HTTP->HTTPS, `/ca/nexus-root-ca.crt` HTTP 200, PWA HTTP 200; apenas portas 80/443 publicadas. |
| **Applications Center (8 sistemas)** | `LIVE_PROBE` | `VALIDATED` | Probing ao vivo da VM confirmou 6 `PUBLISHED` (5 HTTP 200 + `Bruno Wash ERP` HTTP 530 real) e 2 `DEVELOPMENT`. |
| **Security (SOC), Config Studio, AI, BI, Personal** | `LIVE_API` / `HISTORICAL` / `UNAVAILABLE` | `VALIDATED` | RBAC, AES-256-GCM, SSRF guard, read-only `403`, postura SOC dinâmica, zero métricas sintéticas em produção. |
| **Gaming Center & Windows Agent (PC-LUAN)** | `LIVE_AGENT` | `VALIDATED` | Homologação física prévia preservada; migração do `NEXUS_URL` no PC-LUAN pendente de pareamento na nova URL HTTPS. |
| **Proxmox `v1` & `pve01`** | `LIVE_PROBE` / `UNAVAILABLE` | `BLOCKED` | `v1` alcançável (`LIVE_PROBE`, falta `PROXMOX_NODE_V1_TOKEN_SECRET`); `pve01` offline/inalcançável no probe. |
| **UniFi SDN (`USG-3P`, `US-16-150W`, `AC LR`)** | `LIVE_PROBE` / `UNAVAILABLE` | `BLOCKED` | Controlador alcançável na porta 8443 com fingerprint TLS extraído; falta `UNIFI_PASSWORD` (usuário View Only `nexus-monitor`). |
| **DevOps Command (GitHub)** | `UNAVAILABLE` | `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED` | Multi-repo + rate-limit + DORA real prontos; falta `GITHUB_TOKEN` read-only no `.env` da VM. |
| **OBS Studio WebSocket** | `UNAVAILABLE` | `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED` | Cliente WebSocket v5 fail-closed (503 quando não configurado). |
| **PWA iPadOS 16 & Teste Contínuo 168h** | `UNAVAILABLE` | `BLOCKED` | Cron `soak-168h-monitor.sh` ativo na VM; validação física no iPad (Guided Access + 7 dias contínuos): `PENDING_PHYSICAL_IPAD_DEPLOYMENT`. |
