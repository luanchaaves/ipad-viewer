# NEXUS COMMAND CENTER — ARQUITETURA DE SISTEMA (ARCHITECTURE)

**Plataforma:** NEXUS Personal Command Center  
**Arquiteto Responsável:** Software Architecture Agent & Autonomous Command  
**Versão:** 1.0.0-foundation  

---

## 1. Visão Geral da Arquitetura

O NEXUS adota uma arquitetura em **Monorepo Modular** desacoplada, separando a camada de apresentação (PWA otimizada para iPadOS 16 WebKit), a camada de Core API / Event Streaming (Node.js ESM), o motor de persistência (PostgreSQL 16 com fallback atômico de desenvolvimento), motores de domínio isolados e adaptadores de integração com pre-flight TLS pinning.

```
[ iPad 5th Gen (iPadOS 16 WebKit) ]
            |  HTTPS / SSE / WSS (Port 3000/443)
            v
+-------------------------------------------------------------------+
|                           APPS LAYER                              |
|  +-------------------------+      +----------------------------+  |
|  |    apps/web-pwa         |      |    apps/core-api           |  |
|  | - iPad-First Signature  |      | - REST Endpoints           |  |
|  | - 1024x768 4:3 CSS Grid |      | - SSE Real-time Stream     |  |
|  | - Zero Memory Leak DOM  |      | - RBAC & Auth Engine       |  |
|  | - Touch Targets >= 44px |      | - Rate Limiter & Security  |  |
|  +-------------------------+      +--------------+-------------+  |
+--------------------------------------------------|----------------+
                                                   v
+-------------------------------------------------------------------+
|                         PACKAGES LAYER                            |
|  +-------------------+  +--------------------+  +---------------+ |
|  | packages/database |  | packages/security  |  | incident-eng. | |
|  | - Postgres 16 DDL |  | - AES-256-GCM      |  | - Deduplic.   | |
|  | - Atomic JSON Eng |  | - Pre-flight TLS   |  | - Flapping    | |
|  | - SQL Dumps/Tx    |  | - Pinning Check    |  | - Timeline    | |
|  +-------------------+  +--------------------+  +---------------+ |
|  +-------------------+  +--------------------+  +---------------+ |
|  | gaming-engine     |  | automation-engine  |  | observability | |
|  | - Frametime/Pacing|  | - Cron Scheduler   |  | - Health Probe| |
|  | - Percentiles Low |  | - Task Runner      |  | - Latency Hist| |
|  +-------------------+  +--------------------+  +---------------+ |
+--------------------------------------------------|----------------+
                                                   v
+-------------------------------------------------------------------+
|                      INTEGRATIONS LAYER                           |
|  +-----------------+ +-----------------+ +---------------------+  |
|  | proxmox adapter | |  unifi adapter  | |   github adapter    |  |
|  | - /nodes dynamic| | - Login session | | - Repo/CI workflows |  |
|  | - privsep=1 ACL | | - Port metrics  | | - Token rate limits |  |
|  +-----------------+ +-----------------+ +---------------------+  |
|  +-----------------+ +-----------------+ +---------------------+  |
|  |  business apps  | |   obs adapter   | |    windows agent    |  |
|  | - RoboLed probe | | - WebSocket v5  | | - PresentMon 2.6.1  |  |
|  | - Bruno Wash    | | - Scene/Record  | | - ETW safe sessions |  |
|  +-----------------+ +-----------------+ +---------------------+  |
+-------------------------------------------------------------------+
```

---

## 2. Camada de Apresentação (web-pwa)

1. **Diretrizes de Layout iPadOS 16:**
   - Resolução base: `1024x768` (landscape) e `768x1024` (portrait).
   - Touch Targets: mínimo de `44px x 44px` em todos os botões e áreas interativas.
   - Zero horizontal overflow (`overflow-x: hidden`).
   - Cores: Dark Palette Signature (`--bg: #0a0c10`, `--card: #12151c`, `--cyan: #00e5ff`, `--green: #00e676`, `--amber: #ffd600`, `--red: #ff1744`).
2. **Ciclo de Vida do DOM e Memória:**
   - Gráficos renderizados via HTML5 Canvas puro com descarte seguro de buffers para evitar vazamentos de memória no WebKit antigo.
   - Atualizações contínuas via Server-Sent Events (SSE) sem necessidade de recarregar a página (`window.location.reload()` proibido em loop).
   - Cache offline resiliente via Service Worker (`sw.js`).

---

## 3. Camada de Comunicação e Streaming (core-api)

1. **Protocolo Unificado:**
   - Endpoints REST `/api/v1/*` para consultas e comandos.
   - Endpoint SSE `/api/v1/stream` para transmissão contínua de telemetria a cada 1000ms.
2. **Segurança e Autenticação:**
   - JWT com algoritmo HMAC-SHA256 ou tokens de sessão opacos armazenados em banco.
   - PIN de quiosque (`1337` / `kioskPin`) para acesso rápido local no iPad.
   - RBAC com três níveis de permissão: `ADMIN`, `OPERATOR`, `VIEWER`.
   - Rate limiting com limite de requisições por janela temporal para prevenção de brute-force.

---

## 4. Camada de Integrações com Pre-Flight TLS Pinning

1. **Mecanismo de Segurança Pre-Flight:**
   - O Node.js padrão em `https.request` dispara callbacks após o envio de cabeçalhos HTTP.
   - Os adaptadores NEXUS (`proxmox` e `unifi`) sobrescrevem `createConnection` utilizando `tls.connect`.
   - No evento `secureConnect`, a impressão digital SHA-256 do certificado do peer (`socket.getPeerCertificate().fingerprint256`) é inspecionada contra o hash confiável configurado.
   - Se houver divergência, o socket é **destruído imediatamente** (`socket.destroy(err)`), garantindo que **zero bytes HTTP** de credenciais ou cookies sejam transmitidos a servidores não confiáveis.

---

## 5. Camada de Persistência (PostgreSQL 16 & Fallback JSON)

1. **PostgreSQL como Fonte da Verdade em Produção:**
   - Tabelas principais: `nexus_users`, `nexus_sessions`, `nexus_devices`, `nexus_dashboards`, `nexus_incidents`, `nexus_time_series`, `nexus_audit_logs`, `nexus_settings`.
   - Transações atômicas com `BEGIN` e `COMMIT`.
   - Migrações versionadas.
2. **Fallback Atômico de Desenvolvimento:**
   - Armazenamento em arquivo JSON atômico com escrita temporária e `renameSync` para evitar corrupção em caso de encerramento abrupto.
