# NEXUS COMMAND CENTER — GUIA DEFINITIVO DE DEPLOYMENT (DEPLOYMENT RUNBOOK)

**Plataforma:** NEXUS Personal Command Center  
**Destino de Produção:** Mini PC Proxmox Dedicado (Host 3 / `nexus-core`) / Docker Compose  
**Versão:** 1.0.0-foundation  

---

## 1. Arquitetura de Implantação

O NEXUS opera em containerização Docker com orquestração via Docker Compose, utilizando PostgreSQL 16 como banco relacional permanente e armazenamento persistente isolado para logs e backups.

```
+-------------------------------------------------------------+
|              HOST DEDICADO: pve-03 / nexus-core             |
|                                                             |
|  +-------------------------------------------------------+  |
|  |             Docker Compose Stack                      |  |
|  |                                                       |  |
|  |  +-----------------------+   +---------------------+  |  |
|  |  |   nexus-core-api      |   |   nexus-postgres    |  |  |
|  |  |   Node.js 20 ESM      |-->|   PostgreSQL 16     |  |  |
|  |  |   Ports: 3000 / 443   |   |   Volume: pgdata    |  |  |
|  |  |   Healthcheck: 10s    |   |   Port: 5432        |  |  |
|  |  +-----------------------+   +---------------------+  |  |
|  |              |                          |             |  |
|  |              v                          v             |  |
|  |  +-----------------------+   +---------------------+  |  |
|  |  | Volume: nexus-storage |   | Backup Cron Daily   |  |  |
|  |  +-----------------------+   +---------------------+  |  |
|  +-------------------------------------------------------+  |
+-------------------------------------------------------------+
```

---

## 2. Requisitos de Hardware e Dimensionamento (Host 3)

- **CPU:** 4 núcleos (Intel Core i5 SFF ou equivalente).
- **RAM:** 8 GB DDR4 (Mínimo recomendado: 4 GB para Docker + Postgres).
- **Armazenamento:** 256 GB NVMe SSD em ZFS/ext4.
- **Rede:** Interface Gigabit Ethernet cabeada na VLAN dedicada de gerenciamento.
- **Consumo de Recursos Estimado:**
  - Core API + PWA: ~180 MB RAM, 1-3% CPU em repouso.
  - PostgreSQL 16: ~120 MB RAM, < 1% CPU em repouso.

---

## 3. Variáveis de Ambiente de Produção (`.env.production.local`)

As variáveis devem ser configuradas localmente no host e **nunca commitadas no Git**:

```bash
# Modo Operacional
NODE_ENV=production
NEXUS_MODE=PRODUCTION
PORT=3000

# Autenticação Administrativa
NEXUS_ADMIN_USERNAME=nexus-admin
NEXUS_ADMIN_PASSWORD=<SENHA_ADMIN_ALTA_ENTROPIA>
NEXUS_KIOSK_PIN=<PIN_QUIOSQUE_4_DIGITOS>
NEXUS_PAIRING_CODE=<CODIGO_PAREAMENTO_SEGURO>

# Persistência PostgreSQL
DATABASE_URL=postgresql://nexus_user:<SENHA_POSTGRES>@localhost:5432/nexus_db?sslmode=disable

# Proxmox Hypervisors
PROXMOX_NODE_V1_URL=https://<PROXMOX_V1_HOST>:8006
PROXMOX_NODE_V1_TOKEN=nexus-monitor@pve!nexus-token=<TOKEN_SECRET>
PROXMOX_NODE_V1_FINGERPRINT=<SHA256_FINGERPRINT_DO_CERTIFICADO>

PROXMOX_NODE_01_URL=https://<PROXMOX_01_HOST>:8006
PROXMOX_NODE_01_TOKEN=nexus-monitor@pve!nexus-token=<TOKEN_SECRET>
PROXMOX_NODE_01_FINGERPRINT=<SHA256_FINGERPRINT_DO_CERTIFICADO>

# UniFi Controller
UNIFI_URL=https://<UNIFI_CONTROLLER_HOST>:8443
UNIFI_USERNAME=nexus-monitor
UNIFI_PASSWORD=<SENHA_VIEW_ONLY>
UNIFI_FINGERPRINT=<SHA256_FINGERPRINT_DO_CERTIFICADO>
```

---

## 4. Inicialização e Comandos Operacionais

### 4.1 Iniciar a Stack de Produção
```bash
docker compose up -d --build
```

### 4.2 Verificar Saúde dos Containers
```bash
docker compose ps
curl -fsS http://127.0.0.1:3000/api/v1/health
```

### 4.3 Backup Automatizado do Banco de Dados
O script executa um dump SQL consistente com transações:
```bash
node scripts/backup-database.js
```

### 4.4 Restauração de Backup
```bash
node scripts/restore-database.js backups/nexus-backup-YYYYMMDD.sql
```

---

## 5. Instruções de Pareamento do iPad 5ª Geração

1. No iPad, abra o Safari e navegue até `https://<NEXUS_HOST>:3000`.
2. Toque no ícone de compartilhamento e selecione **"Adicionar à Tela de Início"** (PWA).
3. Abra o app NEXUS pela Tela de Início.
4. Digite o PIN do quiosque para autenticar a sessão local.
5. Em **Ajustes > Acessibilidade > Acesso Guiado**, ative o modo Kiosk para fixar a tela 24/7 sem descanso de tela ou saídas acidentais.

---

## 6. Procedimento de Rollback

Caso uma atualização introduza regressão:
```bash
git checkout <COMMIT_ANTERIOR_ESTAVEL>
docker compose down
docker compose up -d --build
```
Os dados em volumes montados (`pgdata` e `data/`) são preservados intactos durante o processo.
