# NEXUS COMMAND CENTER — MATRIZ DE ACEITE DEFINITIVA (OPERAÇÃO NEXUS INFINITY)

**Versão:** 1.3.0-infinity  
**Data:** 2026-12-16T23:45:00-03:00  
**Taxonomia Obrigatória:** `VALIDATED` | `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED` | `BLOCKED` | `NOT_IMPLEMENTED`

> [!IMPORTANT]
> Testes unitários e de integração automatizados em CI comprovam integridade de código, transações SQL, segurança e contratos, mas **não substituem homologação física** em servidor dedicado, equipamentos de rede reais ou teste contínuo de 168 horas no iPad em Guided Access.

| Módulo / Entregável | Fonte de Telemetria | Status | Critério / Evidência / Bloqueio Objetivo |
|---|---|---|---|
| **PostgreSQL 16 Transacional (12 tabelas + índices)** | `LIVE_API` | `VALIDATED` | `commitMutation` com `BEGIN/COMMIT/ROLLBACK` antes da resposta HTTP; zero JSON operacional/ressurreição em `PRODUCTION`; restore isolado validado em CI. |
| **Core API + Readiness (`/api/v1/ready`) + Security** | `LIVE_API` | `VALIDATED` | Fail-fast sem `DATABASE_URL`/`JWT_SECRET`/`NEXUS_ENCRYPTION_KEY`; RBAC; SSRF guard; rejeição de HTTP inseguro; scanner 104 arquivos com 0 vazamentos. |
| **Config Studio & Secret Vault (`/api/v1/integrations`)** | `LIVE_API` | `VALIDATED` | Persistência em `nexus_integrations`, segredos criptografados em AES-256-GCM, mascaramento total em respostas GET/POST e teste de conectividade com SSRF guard. |
| **Gaming Center & Windows Agent (PC-LUAN)** | `LIVE_AGENT` | `VALIDATED` | Homologação física prévia com PresentMon 2.6.1 e CS2 preservada; migração do `NEXUS_URL` aguarda deploy da VM `nexus-core`. |
| **Applications Center (8 sistemas empresariais)** | `LIVE_PROBE` | `VALIDATED` | Probing empírico ao vivo validou 6 `PUBLISHED` (incluindo `roboledpartner.com.br` HTTP 200 e `brunowash` HTTP 530 real) e 2 `DEVELOPMENT` (`growthos`, `gestao`). |
| **Observability, SOC, AI, BI, Personal** | `LIVE_API` / `HISTORICAL` / `UNAVAILABLE` | `VALIDATED` | Postura SOC dinâmica; achados históricos rotulados; BI/Personal sem métricas sintéticas em produção; AI em `STANDBY`; ações remotas fail-closed em modo read-only. |
| **DevOps Command Center (GitHub)** | `LIVE_API` / `UNAVAILABLE` | `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED` | Multi-repo real (8 repositórios), cache 60s, rate-limit guard e DORA calculado apenas com amostra >= 5 runs. Pendente de `GITHUB_TOKEN` read-only em produção. |
| **Docker Compose, HTTPS Reverse Proxy & `pg-backup`** | `LIVE_API` | `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED` | Stack completa pronta (apenas portas 80/443 publicadas, CA privada iPadOS 16, backup consistente + verificação). Aguarda execução na VM `nexus-core`. |
| **Host Proxmox `pve-03` & VM `nexus-core`** | `UNAVAILABLE` | `BLOCKED` | Host alcançável na LAN (22/8006) e scripts idempotentes prontos em `infrastructure/proxmox/`; bloqueado por ausência de credencial/chave SSH `root` autorizada localmente. |
| **Proxmox Multi-Node (`v1`, `pve01`, `pve-03`)** | `LIVE_PROBE` / `UNAVAILABLE` | `BLOCKED` | Conectores 3-node + TLS pinning pré-voo prontos; `pve-03` e `v1` alcançáveis na porta 8006 (`pve01` offline no probe); bloqueado por `PROXMOX_TOKEN_SECRET` ausente no ambiente local. |
| **UniFi Network Operations (`USG-3P`, `US-16-150W`, `AC LR`)** | `LIVE_PROBE` / `UNAVAILABLE` | `BLOCKED` | Controlador alcançável na porta 8443 com fingerprint extraído; modelo `AC LR` corrigido; bloqueado por `UNIFI_PASSWORD` ausente no ambiente local. |
| **OBS Studio WebSocket** | `UNAVAILABLE` | `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED` | Cliente WebSocket v5 fail-closed (503 se desconectado); depende do OBS ativo na workstation. |
| **PWA iPadOS 16 & Teste Contínuo 168h** | `UNAVAILABLE` | `BLOCKED` | Shell PWA, Service Worker, perfil CA e `soak-168h-monitor.sh` prontos. Estado formal: `PENDING_PHYSICAL_IPAD_DEPLOYMENT` (aguarda deploy na VM e instalação física no iPad). |
