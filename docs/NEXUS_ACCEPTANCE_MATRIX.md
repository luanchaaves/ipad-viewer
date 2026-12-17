# NEXUS COMMAND CENTER — MATRIZ DE ACEITE E CRITÉRIOS DE ENTREGA (ACCEPTANCE MATRIX)

**Documento:** Matriz de Rastreabilidade e Critérios de Aceite  
**Proprietário:** Luan Chaves Bispo  
**Versão:** 1.0.0-foundation  

---

## 1. Matriz de Módulos e Status de Certificação

| Módulo | Critérios de Aceite | Arquivo de Teste Principal | Status |
|---|---|---|---|
| **Gaming Center** | Telemetria PresentMon 2.6.1 real, CSV parsing sem cache antigo, frametime dinâmico, detecção de jogos, hotspot real ou null, zero fallbacks fictícios. | `tests/unit/agents.test.js`, `tests/integration/api.test.js` | `VALIDATED` |
| **Windows Agent** | Pareamento seguro sem expor chaves na listagem, isolamento de ciclo de coleta, término limpo de subprocessos, sem portas abertas ou comandos remotos. | `tests/unit/agents.test.js`, `tests/integration/production_regression.test.js` | `VALIDATED` |
| **Proxmox Hypervisors** | Suporte dual-node (v1 e pve01), dynamic node discovery via `/nodes`, token com `privsep=1` e ACL `PVEAuditor`, pre-flight TLS pinning. | `tests/unit/infra_reborn.test.js`, `tests/integration/production_regression.test.js` | `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED` |
| **UniFi SDN Controller** | Autenticação local, sessão e cookies protegidos, pre-flight TLS pinning, métricas reais de clientes, WAN e PoE sem fallbacks sintéticos. | `tests/unit/infra_reborn.test.js`, `tests/integration/production_regression.test.js` | `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED` |
| **Applications Center** | Health checks HTTP/TCP para RoboLed (Cotação, Contrato, Mkt), AutoDetail ERP (Bruno Wash), GrowthOS e luanchaves.com.br; fontes rotuladas. | `tests/integration/api.test.js` | `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED` |
| **DevOps Command** | Integração GitHub Actions, status de workflows, histórico de commits/PRs com rate limiting e tratamento de token ausente. | `tests/integration/api.test.js` | `VALIDATED` |
| **Observability & Incidents** | Deduplicação de alertas, supressão de flapping, cálculo de MTTR/MTBF, timeline histórica e circuit breaker em probes com timeout. | `tests/unit/engines.test.js`, `tests/integration/api.test.js` | `VALIDATED` |
| **Security Center (SOC)** | RBAC (`ADMIN`, `OPERATOR`, `VIEWER`), revogação de tokens, rate limiting anti brute-force, auditoria de acessos e monitor de certificados. | `tests/unit/security.test.js`, `tests/unit/auth-negative.test.js` | `VALIDATED` |
| **AI & Automations** | Supervisão de agentes, agendador de tarefas cron, histórico de automações, auditoria de execuções. | `tests/unit/engines.test.js`, `tests/integration/api.test.js` | `VALIDATED` |
| **Streaming & Stream Deck** | OBS WebSocket v5 integration, status de cenas e gravação, Stream Deck com ações allowlisted e auditoria; read-only em homologação. | `tests/integration/production_regression.test.js` | `VALIDATED` |
| **BI & Personal Command** | Agregação de indicadores de produtividade, metas e métricas de negócios; sem invasão de dados pessoais desnecessários. | `tests/integration/api.test.js` | `VALIDATED` |
| **Studio & Settings** | Edição dinâmica de endpoints, segredos protegidos nunca expostos integralmente no frontend, persistência de configurações. | `tests/integration/api.test.js` | `VALIDATED` |
| **Persistência PostgreSQL** | Schema DDL relacional, transações atômicas, migrations versionadas, dumps de backup e restauração SQL compatíveis com Postgres 16. | `tests/unit/persistence.test.js` | `VALIDATED` |
| **Segurança Global & TLS** | Zero bytes HTTP transmitidos em mismatch de TLS fingerprint, proteção contra injection, rate limits e scanner de segredos 100% limpo. | `tests/unit/infra_reborn.test.js`, `scripts/security-scan.js` | `VALIDATED` |
| **PWA iPadOS 16 WebKit** | Layout 1024x768 / 768x1024, touch targets >= 44px, zero memory leak em 500 ciclos DOM, modo quiosque com PIN. | `tests/soak/memory-soak.test.js` | `VALIDATED` |
| **Deployment Definitivo** | Docker Compose de produção com health checks, volumes persistentes, script de provisionamento de credenciais read-only. | `infrastructure/deployment/*`, `docker-compose.yml` | `VALIDATED` |

---

## 2. Critérios de Aceite por Estado Operacional

1. **Classificação `VALIDATED`**:
   - Funcionalidade totalmente implementada no backend e no frontend Signature.
   - Suíte de testes automatizados executando e passando 100% verde na CI do GitHub Actions.
   - Zero fallbacks simulados ou números arbitrários.

2. **Classificação `IMPLEMENTED_NOT_PHYSICALLY_VALIDATED`**:
   - Conectores autenticados implementados com TLS Pinning e isolamento de segredos.
   - Testes com mocks e testes de socket pré-flight aprovados.
   - Homologação final pendente de acesso de rede direto ao host físico ou hardware dedicado.

3. **Classificação `BLOCKED`**:
   - Dependência exclusiva de chegada de hardware físico (e.g., fonte de alimentação do Mini PC 3) ou credencial restrita indisponível.
