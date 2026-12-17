# NEXUS AURA — ULTIMATE PERSONAL COMMAND CENTER · FINAL DELIVERY

## 1. Diagnóstico P0 — Bloqueios Espontâneos do Windows (Causa Raiz Comprovada)

### Evidências Coletadas
1. **Produção (`nexus_audit_logs` PostgreSQL 16):** zero execuções de `action.workstation.lock` registradas na história operacional (todas as tentativas anteriores foram negadas por `ACTION_BLOCKED_READ_ONLY`).
2. **Host PC-LUAN:** apenas 1 instância de `agents/windows/src/runner.js` em execução (sem agentes duplicados e sem tarefas agendadas NEXUS no Agendador de Tarefas do Windows).
3. **Causa Raiz Exata Identificada:** a suíte local `tests/integration/production_regression.test.js` (antiga linha 898) instanciava `WindowsAgent` sem `dryRun` e chamava `securedAgent.executeAction('action.workstation.lock')`, que executava literalmente `rundll32.exe user32.dll,LockWorkStation` no desktop Windows 11 do proprietário toda vez que `node scripts/run-all-tests.js` rodava localmente. Da mesma forma, linhas adjacentes disparavam `SendKeys` reais de áudio/mídia e escrita de registro para Modo Foco.

### Correções Permanentes Aplicadas
- **Isolamento Estrito de Testes (`dryRun`):** `WindowsAgent` agora ativa `dryRun: true` automaticamente em `NODE_ENV=test`, `NEXUS_TEST_MODE=true` ou `NODE_TEST_CONTEXT`, proibindo qualquer chamada a `rundll32`, `SendKeys`, `Start-Process`, registro do Windows ou atalhos NVIDIA durante testes automatizados.
- **Suspensão Preventiva do Bloqueio Remoto (`allowLockAction: false`):** `action.workstation.lock` está suspensa por padrão tanto no Core API (retornando `HTTP 423 LOCK_ACTION_SUSPENDED_P0` para ADMIN e `HTTP 403` para KIOSK) quanto no Windows Agent (`LOCK_ACTION_SUSPENDED_P0`), exigindo opt-in explícito (`NEXUS_ALLOW_LOCK_ACTION=true`) + confirmação explícita (`confirmed: true`) apenas quando o proprietário desejar homologar fisicamente.
- **Envelope de Comando Hardened:** `commandId` único, TTL com descarte de comandos expirados (`COMMAND_EXPIRED`), cache LRU de idempotência/anti-replay (`REPLAY_IGNORED`), auditoria completa de origem e **Kill-Switch de emergência** (`POST /api/v1/control/kill-switch`).

---

## 2. Matriz de Funcionalidades & Capacidades Reais por Integração

| Módulo / Integração | Estado | Origem Real | Capacidades Entregues | Limitações Oficiais Documentadas |
|---|---|---|---|---|
| **Control Agent (PC-LUAN)** | **LIVE_AGENT** | Outbound HTTPS (sem portas abertas) | Canal de comandos outbound via heartbeat + ACK, Trusted iPad Kiosk (allowlist não destrutiva), Kill-Switch, TTL, anti-replay | Sem shell genérico, sem PowerShell arbitrário, bloqueio remoto suspenso (P0) |
| **Windows Core Audio** | **LIVE_AGENT** | COM `IAudioEndpointVolume` + `IMMDeviceEnumerator` | Volume master real (slider 0–100%), mute áudio, mute microfone, leitura real de dispositivo de saída e entrada | Controle individual por app requer extensão futura `IAudioSessionManager2` |
| **Now Playing (Mídia)** | **LIVE_AGENT** | WinRT `GlobalSystemMediaTransportControlsSessionManager` (GSMTC) | Descoberta de sessões reais (Spotify, YouTube Chrome/Edge, etc.), capa/thumbnail, progresso, play/pause/prev/next/shuffle/repeat respeitando capabilities | Comandos dependem do que cada player anuncia via GSMTC |
| **Stream Deck Touch** | **LIVE_AGENT** | PostgreSQL (`nexus_settings`) + Allowlist Local | Páginas customizáveis, 8 apps locais detectados no PC-LUAN + protocolos/HTTPS autorizados, reordenação, feedback real, estado offline | Sem argumentos arbitrários enviados pelo navegador |
| **NVIDIA Capture Center** | **LIVE_AGENT** | Registro `NVSPCAPS` + `Videos\NVIDIA` (metadados) | Detecção real de NVIDIA App & Overlay, leitura dinâmica dos 6 atalhos reais (`Alt+F9`, `Alt+F10`, `Alt+F1`, `Alt+Z`, etc.), listagem local de metadados de clipes, fallback OBS opcional | Sem API oficial de estado contínuo de gravação; diferencia `HOTKEY_DISPATCHED` vs confirmação de arquivo |
| **Discord Command Center** | **LOCAL_ONLY / OFFICIAL API** | Core Audio + Discord Bot API v10 (opcional) | Abertura do Discord, mute de microfone via Core Audio, cadastro oficial no Integration Studio | Sem self-bots, extração de token ou gravação de chamadas; canais/participantes de voz exigem aprovação oficial Discord RPC/OAuth2 |
| **Gaming Dynamic Theme** | **LIVE_AGENT** | PresentMon 2.6.1 + `nvidia-smi` + PostgreSQL | Catálogo com Steam App IDs (CS2, Cyberpunk 2077, FH5, etc.), paleta dinâmica, cronômetro de sessão, histórico real em `nexus_gaming_sessions` | FPS exibido exclusivamente com PresentMon ativo (N/D em standby) |
| **Network Intelligence (UniFi)** | **LIVE_API** | UniFi Controller `10.6.101` (View Only + TLS Pinning) | Overview corrigido (`UniFi conectado · WAN ms`, zero `Aguardando API`), dashboards individuais **USG-3P**, **US-16-150W (matriz interativa 18 portas: 16 RJ45 PoE+ + 2 SFP)**, **AP-01 (modelo reconciliado `U7LR` = `UniFi AP AC LR`)**, 6 VLANs reais de `/rest/networkconf`, topologia dinâmica por MAC/porta, séries em PostgreSQL | Somente leitura (alteração de portas/VLAN/PoE bloqueada) |
| **GitHub DevOps (`ALL`)** | **LIVE_API** | GitHub REST API (Fine-Grained PAT Read-Only preservado) | Descoberta automática paginada `ALL` (39 repos: 32 públicos + 7 privados + futuros), cache TTL + rate limit, separação Produção/Dev/Dependabot, alertas de falha, separação honesta entre métricas de CI e DORA (`N/D` sem fonte de deployments) | DORA requer fonte dedicada de releases/deployments e incidentes |
| **AI Integration Studio & AI Office** | **READY_FOR_EVENTS** | Integration Studio (`AI_PROVIDER`) + `POST /api/v1/ai/events` | Cadastro de Claude Code, Antigravity, OpenAI Codex, ChatGPT e agentes customizados; escritório virtual animado em SVG/CSS leve para iPad A9; inspetor de agente + timeline deduplicada | Exibe apenas eventos reais recebidos (metadados apenas; zero agentes fictícios; zero leitura de conversas privadas) |
| **Application Intelligence** | **LIVE_PROBE + PostgreSQL** | `HealthCheckScheduler` + TLS Probe + `nexus_time_series` | Dashboard individual por aplicação (`15m/1h/24h/7d/30d`), latência p50/p95/p99, taxa sucesso HTTP, heatmap de disponibilidade, validade real do certificado TLS, pipelines GitHub associadas, aviso explícito de host compartilhado e HTTP ≠ negócio | Histórico cresce conforme retenção real em PostgreSQL |
| **Personal Workspace (Kanban)** | **LIVE_API** | PostgreSQL 16 (`nexus_kanban_boards`, `nexus_kanban_cards`) | Boards múltiplos, 5 colunas (`Backlog`, `A fazer`, `Em andamento`, `Aguardando`, `Concluído`), drag-and-drop desktop + botões acessíveis touch (`←`/`→`), prioridade, vencimento, etiquetas, checklist/subtarefas, busca, filtros, calendário e anotações persistidas | Protegido por RBAC e Privacy Mask |

---

## 3. Segurança, Persistência e Performance

- **PostgreSQL 16 v1.4.0:** 17 tabelas operacionais (adicionadas `nexus_kanban_boards`, `nexus_kanban_cards`, `nexus_ai_events`, `nexus_control_commands`, `nexus_gaming_sessions`) com migrações idempotentes e backup pré-alteração em `/opt/nexus/backups/pre-ultimate/`.
- **Segurança Preservada:** segredos AES-256-GCM write-only, TLS estrito (Private Root CA + binary DER CRL), `CA_KEY_ISOLATED_FROM_NGINX=TRUE`, SSRF guard com bloqueio de loopback/metadata/DNS-rebinding, RBAC (`ADMIN`/`OPERATOR`/`KIOSK`/`VIEWER`), CSRF origin guard e Security Scan limpo (130 arquivos, zero vazamentos).
- **Performance iPad 5ª Geração (Apple A9, 2 GB RAM, iPadOS 16):** SVG/CSS leves no AI Office (zero WebGL/3D), `updateInPlace()` preservado, cache PWA versionado (`nexus-aura-v10`), zero overflow horizontal comprovado em `1024×768`, `768×1024`, `1920×1080` e `2560×1440`, zero erros de console/página.

---

## 4. Dependências Externas / Intervenções Humanas Inevitáveis

1. **Backup Externo Restic Off-Host:** permanece pendente até o proprietário informar um destino autorizado (SFTP/S3/B2/Rclone) no Integration Studio.
2. **Discord Voz/Participantes em Tempo Real:** requer criação de aplicação/aprovação oficial Discord OAuth2/RPC (modo local + Core Audio mic mute já operacional).
3. **Hooks de AI Providers Locais:** cadastrar os provedores desejados na aba *AI Providers* do Integration Studio e apontar hooks locais autorizados para `POST /api/v1/ai/events` com `X-AI-Provider-Key`.
4. **Homologação Contínua de 168h no iPad Físico:** permanece pendente de execução física no iPad de 5ª geração (não simulada).
5. **Reabilitação Opcional do Bloqueio Remoto (P0):** mantida suspensa por segurança; só habilitar (`NEXUS_ALLOW_LOCK_ACTION=true`) após teste físico explícito conduzido pelo proprietário.
