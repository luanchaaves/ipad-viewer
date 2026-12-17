# NEXUS COMMAND CENTER — PLANO MESTRE DEFINITIVO (MASTER PLAN)

**Plataforma:** NEXUS Personal Command Center  
**Proprietário:** Luan Chaves Bispo  
**Repositório Oficial:** `https://github.com/luanchaaves/ipad-viewer`  
**Branch:** `feature/nexus-foundation`  
**Dispositivo de Exibição:** Apple iPad 5ª Geração (2017), iPadOS 16 (24/7)  
**Hospedagem:** 3º Mini PC Proxmox Dedicado (pve-03 / nexus-core) + PostgreSQL 16  
**Status do Plano:** APROVADO PARA EXECUÇÃO AUTÔNOMA  

---

## 1. Visão Executiva e Arquitetura Central

O NEXUS Command Center é a plataforma unificada de observabilidade, telemetria de workstation/gaming, supervisão de infraestrutura, redes, sistemas de negócios e automações do ecossistema de Luan Chaves.

O sistema atua como o **Hub Central de Comando**, operando 24/7 em display dedicado iPad com visual Signature (automotivo/aeroespacial escuro, alto contraste, sem sobrecarga de animações e seguro contra memory leaks no WebKit).

```
                      +-----------------------------+
                      |         PROXMOX VE          |
                      |   (v1, pve01, pve-03)       |
                      +--------------+--------------+
                                     |
+--------------------+        +------+------+        +--------------------+
|   UNIFI SDN / NOC  |<------>|    NEXUS    |<------>|   GITHUB DEVOPS    |
| (USG-3P, US-16, AP)|        |   COMMAND   |        | (Repos, CI/CD, PRs)|
+--------------------+        |   CENTER    |        +--------------------+
                              |  (Postgres  |
+--------------------+        |  + Core API)|        +--------------------+
|  GAMING CENTER     |<------>+------+------+<------>|  BUSINESS APPS     |
| (PC-LUAN Win11)    |               |               | (RoboLed, Bruno,OS)|
+--------------------+        +------+------+        +--------------------+
                              |             |
                      +-------+-----+ +-----+-------+
                      |   SOC /     | |   AI &      |
                      | OBSERVABILITY | AUTOMATIONS |
                      +-------------+ +-------------+
                                     |
                      +--------------+--------------+
                      |     iPad Signature 24/7     |
                      |  (iPadOS 16 WebKit Retina)  |
                      +-----------------------------+
```

---

## 2. Mapa das 18 Fases de Execução

| Fase | Título | Objetivo Central | Status |
|---|---|---|---|
| **01** | **Auditoria e Consolidação** | Auditoria de código, remoção de código morto, alinhamento de rotas e matriz de aceite. | EM ANDAMENTO |
| **02** | **Integridade Global da Telemetria** | Eliminar fallbacks arbitrários, implementar taxonomia 6-tier e renderização N/D. | PLANEJADO |
| **03** | **Gaming e Workstation** | PresentMon 2.6.1 real, métricas de frametime/percentis, isolamento ETW, read-only. | HOMOLOGADO / REFINAMENTO |
| **04** | **Infrastructure Center** | Proxmox v1 e pve01 autenticados, dynamic node discovery, pre-flight TLS pinning. | PREPARADO / VALIDADO |
| **05** | **Network Operations Center** | UniFi Controller, USG-3P, US-16-150W, PoE, clientes, latência WAN, topologia dinâmica. | IMPLEMENTADO / INTEGRADO |
| **06** | **Applications & Business Systems** | Health checks de RoboLed, AutoDetail/Bruno Wash, GrowthOS, luanchaves.com.br. | IMPLEMENTADO / EXPANSÃO |
| **07** | **DevOps Command Center** | GitHub API integration, status de pipelines, runs, commits, PRs com rate limiting. | IMPLEMENTADO / ENRIQUECIDO |
| **08** | **Observabilidade e Incidentes** | Incident Engine, deduplicação, flapping suppression, MTTR/MTBF, timeline. | IMPLEMENTADO / OTIMIZADO |
| **09** | **Security Operations Center** | RBAC, auditoria de acessos, certificados TLS, integridade de backups e sessões. | IMPLEMENTADO / AUDITADO |
| **10** | **AI & Automation Center** | Supervisão de agentes, automações agendadas, filas, auditoria e assistente contextual. | IMPLEMENTADO / ENRIQUECIDO |
| **11** | **Streaming e Stream Deck** | OBS WebSocket v5, status de gravação/live, cenas, Stream Deck virtual seguro. | IMPLEMENTADO / READ-ONLY |
| **12** | **BI e Personal Command** | Indicadores agregados de produtividade, compromissos, metas e métricas de negócios. | IMPLEMENTADO / INTEGRADO |
| **13** | **Dashboard Studio & Settings** | Central de configurações dinâmicas, edição de endpoints, segredos mascarados. | IMPLEMENTADO / PERSISTENTE |
| **14** | **PostgreSQL e Persistência Real** | Repositories SQL nativos, migrations, integridade referencial, backup e restore. | EXPANDIDO / HOMOLOGADO |
| **15** | **Segurança Global e DevSecOps** | Pre-flight TLS pinning, rate limiting, sanitização de inputs, proteção CSRF/XSS. | AUDITADO / VALIDADO |
| **16** | **NEXUS Signature e iPadOS 16** | Compatibilidade WebKit, PWA, touch targets 44px, mitigação de memory leaks. | AUDITADO / VERIFICADO |
| **17** | **Deployment Definitivo** | Docker Compose para mini PC dedicado (Host 3), systemd, rotação de logs. | PREPARADO / CONFIGURADO |
| **18** | **Homologação Global e Bateria de Testes**| Suíte completa (Unit, Integration, Soak, Security, Regression) com 100% verde na CI. | ARBITRADO / VERIFICADO |

---

## 3. Critérios de Aceite Globais (Quality Gates)

1. **Zero Fake Metrics:** Nenhuma tela, widget ou API do NEXUS em modo operacional poderá exibir dados numéricos inventados. Ausência de sensor resulta em `null` / `N/D`.
2. **Pre-Flight TLS Pinning:** Todo conector HTTPS deve validar a impressão digital SHA-256 do certificado antes de transmitir dados, destruindo o socket no evento `secureConnect` em caso de divergência.
3. **Privilege Separation:** Credenciais utilizam mínimo privilégio (PVEAuditor no Proxmox, View Only no UniFi, Read-Only no Windows Agent).
4. **Resiliência WebKit:** Zero memory leaks em longas sessões de visualização no iPad de 5ª geração.
5. **PostgreSQL 16:** Banco de dados relacional com integridade referencial e transações para armazenamento definitivo.
6. **Segurança de Código:** Zero vazamento de IPs de produção ou segredos no Git (`scripts/security-scan.js` 100% limpo).
7. **CI Verde:** Todos os commits publicados na branch `feature/nexus-foundation` devem passar no pipeline do GitHub Actions sem regressões.
