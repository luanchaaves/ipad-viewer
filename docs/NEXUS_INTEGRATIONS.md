# NEXUS COMMAND CENTER — ESPECIFICAÇÕES DE INTEGRAÇÃO (INTEGRATIONS)

**Documento:** Catálogo e Especificações Técnicas de Integrações  
**Proprietário:** Luan Chaves Bispo  
**Versão:** 1.0.0-foundation  

---

## 1. Visão Geral das Integrações

O NEXUS possui 15 conectores modulares integrados à camada de adaptadores (`integrations/*`), projetados para operação de leitura com mínimo privilégio, validação de certificados TLS via SHA-256 pre-flight e isolamento contra falhas externas.

---

## 2. Catálogo Detalhado de Conectores

### 2.1 Proxmox VE Hypervisors (`integrations/proxmox`)
- **Hosts:** `v1` (Commercial Hypervisor) e `pve01` (Homelab / ERP Hypervisor).
- **Protocolo:** REST API HTTPS na porta 8006.
- **Autenticação:** API Token `nexus-monitor@pve!nexus-token` com Privilege Separation (`privsep=1`).
- **Funções de Segurança:**
  - ACL: Role `PVEAuditor` aplicada na raiz `/` diretamente ao token.
  - Pre-flight TLS Pinning: Socket inspeciona a impressão digital SHA-256 do certificado antes de transmitir cabeçalhos HTTP.
  - Dynamic Node Discovery: Consulta `/nodes` caso o alias configurado não coincida com o hostname do host.
- **Métricas:** CPU, RAM, Storage ZFS/LVM, uptime, status de VMs (QEMU) e Containers (LXC), snapshots e backups.

### 2.2 UniFi SDN Controller (`integrations/unifi`)
- **Controlador:** UniFi Network Controller na porta 8443.
- **Protocolo:** HTTPS com sessão baseada em cookies (`unifises`).
- **Autenticação:** Usuário local dedicado `nexus-monitor` com permissão estrita **View Only**.
- **Funções de Segurança:**
  - Pre-flight TLS Pinning com validação de fingerprint SHA-256 no evento `secureConnect`.
  - Renovação automática de sessão após timeout.
- **Métricas:** Status e latência do gateway USG-3P, switch US-16-150W, consumo de energia PoE por porta, clientes conectados, throughput WAN/LAN e topologia de rede.

### 2.3 Windows Gaming Agent (`agents/windows`)
- **Host:** PC-LUAN (Windows 11 Workstation / Gaming).
- **Mecanismo:** Agente local autônomo com sensor PresentMon 2.6.1 nativo.
- **Métricas:** FPS instantâneo, FPS médio, 1% Low, 0.1% Low, frametime em milissegundos com renderização gráfica dinâmica, uso de CPU (Ryzen 7 5700X), GPU (RTX 4060), VRAM, RAM e temperatura de hotspot real (ou `null` caso indisponível).
- **Segurança:** Operação estritamente read-only. Sem portas abertas no firewall e sem comandos remotos executáveis.

### 2.4 GitHub DevOps Command (`integrations/github`)
- **API:** GitHub REST API v3.
- **Autenticação:** Personal Access Token / Fine-Grained Token com escopo de leitura (`repo:read`, `actions:read`).
- **Métricas:** Repositórios monitorados, status dos últimos workflows do GitHub Actions, branches, commits e tempo de execução de CI/CD.
- **Resiliência:** Rate limiting com cache interno para evitar esgotamento de quota de requisições da API do GitHub.

### 2.5 Business Applications (`integrations/business-systems`)
- **Sistemas Monitorados:**
  - **RoboLed Partner:** Gestão, Contratos, Cotação, Catálogo e Marketing.
  - **AutoDetail ERP / Bruno Wash:** Frontend, API, banco PostgreSQL e workers.
  - **GrowthOS:** API, workers de fila e status operacional.
  - **Portfólio Profissional:** `luanchaves.com.br` (disponibilidade, latência, certificados TLS e DNS).
- **Mecanismo:** Probes sintéticos periódicos com classificação `LIVE_PROBE` ou `LIVE_API`, registrando latência, status HTTP e disponibilidade histórica.

### 2.6 OBS Studio Streaming (`integrations/obs`)
- **Protocolo:** OBS WebSocket v5 via JSON-RPC.
- **Autenticação:** Autenticação baseada em hash SHA-256 com salt do servidor OBS.
- **Métricas:** Status de gravação, status de live streaming, cena ativa, taxa de bits e tempo decorrido.
- **Segurança:** Ações remotas desabilitadas por padrão durante homologação read-only.

### 2.7 Incident & Alerting Engine (`packages/incident-engine`)
- **Função:** Correlação e deduplicação de eventos, detecção de flapping, cálculo de MTTR e MTBF, geração automática de incidentes P1-P4 com timelines históricas.
