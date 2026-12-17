# NEXUS COMMAND CENTER — OPERAÇÃO NEXUS ABSOLUTE (ENTREGA FINAL)

**Data:** 2026-12-17  
**Branch Autorizada:** `feature/nexus-foundation`  
**Classificação Geral:** `OPERATIONAL` (Implantado, autenticado, seguro e homologado em produção na VM dedicada `nexus-core`; pendentes apenas credenciais externas de terceiros/hosts sem SSH autorizado, destino off-host de backup e instalação física no iPad + soak de 168h).

---

## 1. Resumo Executivo & Arquitetura Final

O **NEXUS Command Center (Signature Experience)** está implantado em produção na VM dedicada `nexus-core` (Ubuntu 24.04 LTS, VMID 100, 4 vCPUs `host`, 8 GB RAM, 80 GiB `local-lvm` SSD+Discard, `onboot=1`) sobre o hypervisor dedicado `pve-03` (Proxmox VE 9.3.1 / Debian Trixie).

- **Stack em Produção (4 containers Docker Compose saudáveis, ~91 MiB RAM totais):**
  - `nexus-web-pwa` (`nginx:1.27-alpine`, `5.5 MiB`): único entrypoint publicado (`80/443`), TLS 1.2/1.3 com CA Privada iPadOS 16/Windows Schannel, CRL binária DER em `/ca/nexus-root-ca.crl`, **sem acesso à chave privada `ca.key`** (mount isolado `/opt/nexus/config/certs-public:ro`).
  - `nexus-core-api` (`node:22-alpine`, `19.4 MiB`): rede interna Docker apenas, PostgreSQL 16 como única fonte de verdade (`ZERO JSON fallback`), autenticação via cookie `HttpOnly; SameSite=Strict; Secure`, CSRF Origin check, RBAC, SSE com encerramento imediato em logout/revogação/expiração.
  - `nexus-postgres` (`postgres:16-alpine`, `60.6 MiB`): 12 tabelas + 7 índices, zero exposição externa, `role_root_error_count=0`.
  - `nexus-pg-backup` (`postgres:16-alpine`, `5.7 MiB`): `pg_dump` custom verificado a cada 6h, retenção 7d, proteção ≥15% SSD livre.

---

## 2. Inventário Real & Estado dos Servidores

| Ativo | Papel | Estado Real | Fonte | Métricas / Workloads Comprovados |
|---|---|---|---|---|
| **Proxmox `v1`** (alias `pve-v1`) | Hypervisor Produção (PVE 8.4.0) | `ONLINE` / `AUTHENTICATED` | `LIVE_API` | CPU `1.5%`, RAM `7.11 / 15.03 GB`, Swap `0 MB`, 2 pools storage, VM `101` (`roboledpartner.com.br`) + LXC `103` (`ubuntu`/UniFi) |
| **Proxmox `pve-03`** | Hypervisor Dedicado NEXUS (PVE 9.3.1) | `ONLINE` / `AUTHENTICATED` | `LIVE_API` | Token rotacionado (`nexus-token-v2`, antigo revogado); CPU `0.6%`, RAM `3.90 / 15.37 GB`, Swap `0 MB`, 2 pools storage, VM `100` (`nexus-core`) |
| **Proxmox `pve01`** (alias `pve-01`) | Hypervisor Homelab | `ONLINE` / `UNCONFIGURED` | `LIVE_PROBE` | Fingerprint TLS real configurado; pendente apenas de `PROXMOX_NODE_01_TOKEN_SECRET` (SSH não autorizado) |
| **UniFi Controller** (`10.6.101`) | Controlador SDN (LXC 103) | `ONLINE` / `UNCONFIGURED` | `LIVE_PROBE` | Fingerprint TLS real configurado; pendente apenas de `UNIFI_PASSWORD` (View Only `nexus-monitor`) |
| **PC-LUAN (`pc-gamer-win11`)** | Workstation Windows 11 | `ONLINE` / `PAIRED` | `LIVE_AGENT` | RTX 4060 (`35°C`), Ryzen 7 5700X (`28%`), HTTPS estrito (`NODE_EXTRA_CA_CERTS`), Scheduled Task `NEXUS-Windows-Agent` no logon |

---

## 3. Matriz das Integrações

| Integração | Classificação | Fonte | Evidência / Pendência |
|---|---|---|---|
| **Proxmox `v1` (`pve-v1`)** | `VALIDATED_LIVE` | `LIVE_API` | Descoberta autenticada `GET /nodes` → `v1` corrigiu HTTP 500; CPU, RAM, swap, storage, VM 101 e LXC 103 reais no painel. |
| **Proxmox `pve-03`** | `VALIDATED_LIVE` | `LIVE_API` | Token exposto rotacionado (`nexus-token-v2`, `privsep=1`, `PVEAuditor`) e antigo revogado; VM 100 e métricas reais no painel. |
| **Proxmox `pve01` (`pve-01`)** | `BLOCKED_EXTERNAL_DEPENDENCY` | `LIVE_PROBE` | Porta 8006 online + fingerprint real; bloqueado por ausência de SSH autorizado e `PROXMOX_NODE_01_TOKEN_SECRET`. |
| **UniFi SDN Controller** | `BLOCKED_EXTERNAL_DEPENDENCY` | `LIVE_PROBE` | Controller `10.6.101` online + fingerprint real; bloqueado por ausência de `UNIFI_PASSWORD` (View Only) e SSH na LXC 103. |
| **Applications Center (8 apps)** | `VALIDATED_LIVE` | `LIVE_PROBE` | 6 `PUBLISHED` `HEALTHY` (HTTP 200 + `tlsExpiryDays` reais: 75–79d) e 2 `DEVELOPMENT` (`GrowthOS`, `RoboLed Gestão`) sem alertas P1 falsos. |
| **Windows Agent (`pc-gamer-win11`)** | `VALIDATED_LIVE` | `LIVE_AGENT` | HTTPS estrito com CA Privada, RTX 4060 + Ryzen 7 5700X ao vivo, auto-start via Scheduled Task `NEXUS-Windows-Agent`, modo read-only. |
| **GitHub DevOps Center** | `BLOCKED_EXTERNAL_DEPENDENCY` | `UNAVAILABLE` | Conector multi-repo pronto; bloqueado pela criação de PAT fine-grained read-only (`GITHUB_TOKEN`). |
| **OBS Studio WebSocket** | `NOT_APPLICABLE` | `UNAVAILABLE` | OBS não instalado no PC-LUAN; painel reporta `UNAVAILABLE` sem sucesso fictício. |
| **iPad 5ª Geração (iPadOS 16)** | `CONFIGURED_PENDING_PHYSICAL_VALIDATION` | `PWA / HTTPS` | Layout `1024×768` e `768×1024` sem overflow, CA + CRL DER prontos, cron `soak-168h` ativo; requer instalação física no aparelho. |
| **Backup Off-Host Criptografado** | `BLOCKED_EXTERNAL_DEPENDENCY` | `RESTIC_READY` | Script `infrastructure/proxmox/restic-offhost-backup.sh` pronto; requer definição de destino NAS/S3 autorizado. |

---

## 4. Matriz dos 16 Módulos (Auditoria E2E em Chrome Real)

| Módulo | Endpoint(s) | Estado Produção | Integridade da Telemetria |
|---|---|---|---|
| **01. Executive Overview** | `/overview`, `/infrastructure`, `/applications`, `/network`, `/ai`, `/incidents`, `/security` | `VALIDATED_LIVE` | Score honesto `90%` (deduzindo `pve-01` e UniFi sem API), `v1 (API)`, `pve-03 (API)`, `pve-01 (PROBE)`, `6/8` apps, `0/0` IA `STANDBY`, Propostas A/B/C bloqueadas em produção. |
| **02. Infrastructure Center** | `/infrastructure` | `VALIDATED_LIVE` | 3 hosts dinâmicos (`LIVE_API: 2`, `LIVE_PROBE: 1`), workloads reais de `v1` e `pve-03`, inventário vazio sem fallback histórico. |
| **03. NOC & Network** | `/network` | `VALIDATED_LIVE` | Exibe `LIVE_PROBE` + `N/D` para métricas dependentes de API UniFi (zero números inventados). |
| **04. DevOps Command** | `/devops` | `VALIDATED_LIVE` | Exibe `UNAVAILABLE` e `N/D` para DORA até `GITHUB_TOKEN` ser configurado. |
| **05. AI Command** | `/ai` | `VALIDATED_LIVE` | `STANDBY` (`0/0` agentes); zero agentes fictícios em produção. |
| **06. Applications** | `/applications` | `VALIDATED_LIVE` | 6 `PUBLISHED` `HEALTHY` (HTTP 200 + latência + expiração TLS) e 2 `DEVELOPMENT`. |
| **07. BI** | `/bi` | `VALIDATED_LIVE` | Privacy Mask ativo; `UNAVAILABLE` / `N/D` sem dados financeiros fictícios. |
| **08. SOC** | `/security` | `VALIDATED_LIVE` | Postura real, sessões PostgreSQL, dispositivos pareados e trilha de auditoria real (RBAC ADMIN). |
| **09. Gaming Cockpit** | `/gaming` | `VALIDATED_LIVE` | Telemetria real RTX 4060 / Ryzen 7 5700X, sessão ociosa sem FPS simulado. |
| **10. Workstation** | `/devices`, `/gaming` | `VALIDATED_LIVE` | `pc-gamer-win11` `ONLINE`, ações remotas bloqueadas em read-only. |
| **11. Streaming** | `/streaming` | `VALIDATED_LIVE` | `UNAVAILABLE` / `N/D` (OBS não instalado), ações remotas bloqueadas. |
| **12. Stream Deck** | `/actions/execute` | `VALIDATED_LIVE` | Modo read-only explícito (`403` em execução remota). |
| **13. Automation** | `/automations` | `VALIDATED_LIVE` | Regras reais do PostgreSQL (sem rotinas/execuções fabricadas). |
| **14. Incidents** | `/incidents` | `VALIDATED_LIVE` | Deduplicação por `source`, apps `DEVELOPMENT` não geram P1, `SLA: N/D` e `MTTR: N/D` sem histórico resolvido. |
| **15. Personal** | local scratchpad | `VALIDATED_LIVE` | Sensores ambientais e agenda exibem `UNAVAILABLE` / `N/D` (zero 22.4°C simulado). |
| **16. Studio & Configurações** | `/dashboards`, `/settings`, `/integrations`, `/ready`, `/auth/refresh` | `VALIDATED_LIVE` | PostgreSQL 16 persistente, RBAC bloqueia `KIOSK` (`403`), rotação de sessão e status real dos conectores. |

---

## 5. Segurança, PKI, Backups & Performance

- **TLS / PKI (Windows Schannel & iPadOS 16):**
  - Root CA preservada (`SHA-1: 27:74:27:EF:D3:72:F4:74:25:63:11:28:A9:69:AB:46:16:3F:46:C3`).
  - Leaf cert serial `1000` com SAN IP+DNS, `serverAuth`, `Key Usage`, `AKI` e `CDP` HTTP + CRL binária **DER** (`application/pkix-crl`) renovada semanalmente via `/etc/cron.d/nexus-ca-crl`.
  - **`ca.key` 100% isolada do container Nginx** (`/etc/nginx/certs` recebe apenas `ca.crt`, `ca.crl`, `server.crt`, `server.key`) e falha segura em caso de ausência parcial de arquivos da CA.
  - Validação real no Windows: `certutil -user -verify -urlfetch` (`dwErrorStatus=0`, revogação aprovada, `exit 0`) e `curl.exe` Schannel sem `-k`/`--ssl-no-revoke` (`HTTP 200`, `SSL_VERIFY=0`).
- **Autenticação, Sessões, SSE & RBAC:**
  - Login Admin + PIN KIOSK 6 dígitos via cookies `HttpOnly; SameSite=Strict; Secure`; zero tokens em URLs/logs/localStorage (`68` requisições E2E, `0` vazamentos, `0` erros JS).
  - Conexões SSE abertas recebem `event: session_revoked` e encerram imediatamente em `POST /api/v1/auth/logout`, `POST /api/v1/auth/refresh` ou expiração.
  - Proteção CSRF (`Origin` mismatch → HTTP `403`) e RBAC (`KIOSK` bloqueado em `/settings` e `/integrations` → HTTP `403`).
- **Backup & Disaster Recovery:**
  - `nexus-pg-backup` gera dumps verificados a cada 6h (RPO ≤ 6h, retenção 7 dias, 73 GB / 95% SSD livre).
  - Restauração isolada comprovada em banco temporário `nexus_dr_verify`: **12/12 tabelas íntegras, RTO observado: 1 segundo**.
  - Script off-host criptografado pronto em `infrastructure/proxmox/restic-offhost-backup.sh`.
- **Testes Automatizados:** **10/10 suítes aprovadas** (incluindo regressão Proxmox HTTP 500 `pve-v1→v1`, `pve-01→pve01`, `pve-03→pve-03`; regressão PKI/DER CRL/isolamento `ca.key`/falha parcial CA; SSE revocation, CSRF e RBAC) + `security-scan.js` limpo.

---

## 6. Acessos Temporários & Procedimento de Recuperação

- **Revogados / Limpos:** token exposto `nexus-monitor@pve!nexus-token` revogado no `pve-03`; backups antigos `.env.bak.*` contendo o token antigo removidos; scripts temporários em `/tmp/` removidos.
- **Preservados:** tokens read-only permanentes (`v1` e `pve-03` `nexus-token-v2`) e chave SSH administrativa do proprietário (`id_ed25519_nexus_deploy`) em `nexusadmin@nexus-core` e `root@pve-03` para inserção das credenciais externas pendentes e manutenção futura (pode ser removida de `root@pve-03` após configurar `pve-01`/UniFi/Restic, mantendo o acesso via console Proxmox ou conta administrativa alternativa).
- **Recuperação Rápida (DR):**
  1. Restaurar dump PostgreSQL: `docker exec -i nexus-postgres pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner < /opt/nexus/backups/latest.dump`
  2. Restaurar PKI (se necessário): copiar backup restrito de `/opt/nexus/backups/pki-backup-*` para `/opt/nexus/config/certs`, sincronizar `/opt/nexus/config/certs-public` via `rotate-or-revoke-ca.sh refresh-crl` e executar `docker exec nexus-web-pwa nginx -t && docker exec nexus-web-pwa nginx -s reload`.

---

## 7. Dependências Humanas Inevitáveis (Consolidadas)

1. **3 Credenciais Read-Only Externas:** adicionar em `/opt/nexus/config/.env` na VM `nexus-core` (sem alterar nada já funcional) e rodar `cd /opt/nexus/app && sudo docker compose --env-file /opt/nexus/config/.env up -d core-api`:
   - `PROXMOX_NODE_01_TOKEN_SECRET` (token `nexus-monitor@pve!nexus-token` com `privsep=1` + `PVEAuditor` no `pve01`)
   - `UNIFI_PASSWORD` (usuário local View Only `nexus-monitor` no UniFi Controller)
   - `GITHUB_TOKEN` (PAT fine-grained read-only para repositórios autorizados)
2. **Instalação Física no iPadOS 16 & Soak 168h:** abrir `http://<IP_NEXUS>/ca/nexus-root-ca.crt` no Safari do iPad, instalar o perfil, ativar confiança total em Ajustes → Geral → Sobre → Confiar no Certificado, adicionar `https://<IP_NEXUS>` à Tela de Início, autenticar com o PIN KIOSK de 6 dígitos e ativar Acesso Guiado (se a VLAN `V_WIFI` bloquear `V_LAB`, liberar somente TCP `V_WIFI → <IP_NEXUS>:443` e `:80` inicial).
3. **Destino Off-Host de Backups:** preencher `/opt/nexus/config/restic.env` + `/opt/nexus/config/restic.password` com o NAS/S3 escolhido e agendar `infrastructure/proxmox/restic-offhost-backup.sh` no cron.
