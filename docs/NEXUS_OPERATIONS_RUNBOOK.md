# NEXUS COMMAND CENTER — RUNBOOK OPERACIONAL (OPERATIONS RUNBOOK)

**Plataforma:** NEXUS Personal Command Center  
**Operador:** Luan Chaves Bispo & Autonomous SRE Command  
**Versão:** 1.0.0-foundation  

---

## 1. Monitoramento e Saúde do Sistema

### 1.1 Health Check Principal
A saúde global é consultada via endpoint HTTP:
```bash
curl -fsS http://127.0.0.1:3000/api/v1/health | jq .
```
- **`status: "UP"`**: Core API operacional, event loop saudável.
- **`mode`**: `PRODUCTION` ou `DEMO`.
- **`database`**: Informa estado da conexão PostgreSQL e do armazenamento atômico.

### 1.2 Métricas de Sub-sistemas
O endpoint consolidado de visão geral:
```bash
curl -fsS -H "Authorization: Bearer <TOKEN>" http://127.0.0.1:3000/api/v1/overview
```

---

## 2. Resolução de Incidentes e Troubleshooting

### 2.1 Falha de Pre-Flight TLS Pinning (Certificado Renovado)
**Sintoma:** Conectores Proxmox ou UniFi relatam erro de conexão ou socket destruído com log de fingerprint mismatch.  
**Causa:** Renovação de certificado SSL/TLS no Proxmox VE ou UniFi Controller alterou a impressão digital SHA-256.  
**Procedimento de Correção:**
1. Conecte ao host Proxmox ou UniFi via console administrativo confiável.
2. Obtenha a nova impressão digital:
   ```bash
   openssl s_client -connect <HOST>:8006 < /dev/null 2>/dev/null | openssl x509 -fingerprint -sha256 -noout
   ```
3. Atualize a variável correspondente no arquivo `.env.production.local` (`PROXMOX_NODE_V1_FINGERPRINT`, `UNIFI_FINGERPRINT`).
4. Reinicie o serviço Core API.

### 2.2 Re-pareamento do Windows Gaming Agent
**Sintoma:** Status do PC Gamer aparece como `OFFLINE` no Gaming Center.  
**Procedimento:**
1. Verifique se o agente do Windows está em execução no PC-LUAN:
   ```powershell
   Get-Process -Name node -ErrorAction SilentlyContinue
   ```
2. Inicie o agente em modo leitura:
   ```powershell
   cd "C:\caminho\para\ipad-viewer\agents\windows"
   npm start
   ```
3. O agente enviará batimentos cardíacos (heartbeats) autenticados para a API do NEXUS a cada 1000ms.

### 2.3 Rotação de Credenciais e Tokens
Para revogar sessões ativas e exigir novo login em todos os quiosques:
```bash
# Via API Administrativa
curl -X POST http://127.0.0.1:3000/api/v1/auth/revoke-all \
  -H "Authorization: Bearer <ADMIN_TOKEN>"
```

---

## 3. Manutenção Periódica

1. **Expurgo de Time-Series e Logs:**
   O `NexusDatabase` possui rotina de retenção automática que descarta amostras de alta granularidade após 7 dias, mantendo consolidações de tendências.
2. **Rotina Diária de Backup:**
   Configurada via cron no host para salvar dumps SQL versionados no diretório `backups/`.
