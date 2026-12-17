# NEXUS COMMAND CENTER — MATRIZ DE ACEITE E CRITÉRIOS DE ENTREGA (ACCEPTANCE MATRIX)

**Documento:** Matriz de Rastreabilidade e Critérios de Aceite Definitivo  
**Proprietário:** Luan Chaves Bispo  
**Versão:** 1.1.0-final-gate  
**Data:** 2026-12-16T22:25:00-03:00  

> [!IMPORTANT]
> **Esclarecimento de Engenharia:** A execução com 100% de sucesso das suítes de testes automatizados (unitários, integração, regressão e soak) certifica a integridade lógica, a conformidade de protocolos, o isolamento de segurança e o comportamento fail-fast da aplicação. Contudo, testes automatizados **não equivalem à homologação física de hardware**. O teste contínuo de 168 horas (7 dias) em regime 24/7 está formalmente classificado como `PENDING_PHYSICAL_IPAD_DEPLOYMENT`, dependente da instalação física do iPad em Acesso Guiado (Guided Access) no quiosque.

---

## 1. Matriz de Módulos e Status de Certificação

| Módulo / Componente | Critérios de Aceite | Arquivo de Teste Principal | Status de Aceite |
|---|---|---|---|
| **Gaming Center** | Telemetria PresentMon 2.6.1 real, CSV parsing sem cache antigo, frametime dinâmico, detecção de jogos, hotspot real ou null, zero fallbacks fictícios. Homologado fisicamente no PC-LUAN com CS2. | `tests/unit/agents.test.js`, `tests/integration/api.test.js` | `VALIDATED_PHYSICAL` |
| **Windows Agent** | Pareamento seguro sem expor chaves na listagem, isolamento de ciclo de coleta, término limpo de subprocessos, sem portas abertas ou comandos remotos. Fail-closed em chaves inválidas. | `tests/unit/agents.test.js`, `tests/integration/production_regression.test.js` | `VALIDATED_PHYSICAL` |
| **Proxmox Hypervisors** | Suporte dual-node (v1 e pve01), dynamic node discovery via `/nodes`, token com `privsep=1` e ACL `PVEAuditor`, pre-flight TLS pinning (socket destruído antes de headers). | `tests/unit/infra_reborn.test.js`, `tests/integration/production_regression.test.js` | `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED` |
| **Proxmox pve-03 (Host 3)** | Nó futuro planejado para hospedar o NEXUS Core em produção permanente. | `infrastructure/deployment/docker-compose.prod.yml` | `BLOCKED_ON_HARDWARE_PSU` |
| **UniFi SDN Controller** | Autenticação local view-only, sessão e cookies protegidos, pre-flight TLS pinning, métricas reais de clientes, WAN e PoE sem fallbacks sintéticos. | `tests/unit/infra_reborn.test.js`, `tests/integration/production_regression.test.js` | `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED` |
| **Applications Center** | Health checks HTTP/TCP com categorização explícita de ciclo de vida: 5 `PUBLISHED` (RoboLed Cotação, Contrato, Marketing, Bruno Wash ERP, Portal Luan Chaves) e 3 `DEVELOPMENT` (GrowthOS, RoboLed Gestão, RoboLed Partner). Sem mascaramento de falhas. | `tests/integration/production_regression.test.js` | `VALIDATED_AUTOMATED` |
| **DevOps Command** | Integração GitHub Actions, status de workflows, histórico de commits/PRs com rate limiting e tratamento fail-closed de token ausente. | `tests/integration/api.test.js` | `VALIDATED_AUTOMATED` |
| **Observability & Incidents** | Deduplicação de alertas, supressão de flapping, cálculo de MTTR/MTBF, timeline histórica e circuit breaker em probes com timeout. | `tests/unit/engines.test.js`, `tests/integration/api.test.js` | `VALIDATED_AUTOMATED` |
| **Security Center (SOC)** | RBAC (`ADMIN`, `OPERATOR`, `VIEWER`, `KIOSK`), revogação de tokens, rate limiting anti brute-force, cálculo dinâmico de findings baseado em relatório real, rotulado `HISTORICAL`. | `tests/unit/security.test.js`, `tests/integration/production_regression.test.js` | `VALIDATED_AUTOMATED` |
| **AI & Automations** | Supervisão de agentes em STANDBY (zero agentes sinteticamente ativos), agendador de tarefas cron, histórico de automações, auditoria de execuções. | `tests/unit/engines.test.js`, `tests/integration/api.test.js` | `VALIDATED_AUTOMATED` |
| **Streaming & Stream Deck** | OBS WebSocket v5 integration, status de cenas e gravação, Stream Deck com ações allowlisted e auditoria; fail-closed e erro explícito 503 quando não configurado. | `tests/integration/production_regression.test.js` | `VALIDATED_AUTOMATED` |
| **BI & Personal Command** | Agregação de indicadores de produtividade, metas e métricas de negócios; mascaramento rigoroso de faturamento quando acessado via KIOSK. | `tests/integration/api.test.js` | `VALIDATED_AUTOMATED` |
| **Studio & Settings** | Edição dinâmica de endpoints, segredos protegidos nunca expostos integralmente no frontend, persistência relacional de configurações. | `tests/integration/api.test.js` | `VALIDATED_AUTOMATED` |
| **Persistência PostgreSQL 16** | Fonte da verdade operacional em PRODUCTION. Schema DDL relacional (10 tabelas), sincronização SQL imediata em todas as mutações, fail-fast fatal se banco indisponível, restauração comprovada pós-recriação de container. | `tests/unit/persistence.test.js`, `tests/integration/production_regression.test.js` | `VALIDATED_AUTOMATED` |
| **Segurança Global & TLS** | Zero bytes HTTP transmitidos em mismatch de TLS fingerprint, proteção contra injection, rate limits e scanner de segredos 100% limpo (zero private IPs / segredos). | `tests/unit/infra_reborn.test.js`, `scripts/security-scan.js` | `VALIDATED_AUTOMATED` |
| **PWA iPadOS 16 WebKit** | Layout 1024x768 / 768x1024, touch targets >= 44px, zero memory leak em 500 ciclos DOM, modo quiosque com PIN, dock flutuante. | `tests/soak/memory-soak.test.js` | `VALIDATED_AUTOMATED` |
| **Deployment & Network** | Docker Compose (`HOST=0.0.0.0`), PWA manifest, Guided Access LAN reachability para iPad, script de provisionamento de credenciais. | `docker-compose.yml`, `infrastructure/docker/Dockerfile.api` | `VALIDATED_AUTOMATED` |
| **Teste de Estabilidade 168h** | Teste de carga contínua 24/7 por 7 dias com iPad físico em Guided Access. | Manual / Operacional no Quiosque | `PENDING_PHYSICAL_IPAD_DEPLOYMENT` |

---

## 2. Taxonomia de Estados de Homologação

1. **`VALIDATED_PHYSICAL`**:
   - Funcionalidade homologada fisicamente com hardware real em execução (ex: PC-LUAN com PresentMon 2.6.1 e CS2).
2. **`VALIDATED_AUTOMATED`**:
   - Funcionalidade totalmente implementada e validada por suítes automatizadas na CI (100% verde) com simulação de falhas, invariantes de segurança e persistência SQL.
3. **`IMPLEMENTED_NOT_PHYSICALLY_VALIDATED`**:
   - Conectores implementados com autenticação e pre-flight TLS pinning. Homologação física direta depende de conectividade na sub-rede de gerência ou credencial administrativa local.
4. **`BLOCKED_ON_HARDWARE_PSU`**:
   - Dependência física externa de fornecimento da fonte de alimentação do Mini PC 3 (pve-03 / nexus-core).
5. **`PENDING_PHYSICAL_IPAD_DEPLOYMENT`**:
   - O teste de estabilidade de 168 horas será executado no momento da instalação física do iPad no suporte permanente com alimentação contínua.
