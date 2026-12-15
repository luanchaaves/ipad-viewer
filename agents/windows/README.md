# NEXUS — Windows Workstation & Gaming Telemetry Agent

Agente de observabilidade local para Windows 10/11 x64, operando em modo **Read-Only Outbound Telemetry**.

---

## 1. Arquitetura & Diretrizes de Segurança

- **Cliente estritamente de saída:** O agente conecta-se ao NEXUS Core via HTTP POST (`/api/v1/devices/heartbeat`).
- **Zero portas abertas:** Não executa servidor HTTP de escuta local; nenhuma porta é vinculada e nenhuma exceção de firewall é necessária.
- **Fail-Closed:** Envio de telemetria suspenso imediatamente caso o agente não esteja autenticado (`apiKey` ausente ou inválida).
- **Sem fallbacks simulados:** Sensores inacessíveis ou componentes inativos retornam `null` estrito (sem estimativa de hotspot e sem dados fictícios).
- **PresentMon em tempo real:** Descarta leituras e esvazia cache caso o arquivo CSV não seja atualizado ativamente nos últimos 5 segundos.

---

## 2. Inicialização Individual do Agente

### A. Auditoria Pontual de Sensores (Sem envio de rede)
Inspeciona todos os sensores físicos da máquina (CPU, GPU, RAM, VRAM, temperaturas, processos) e exibe o payload JSON formatado:
```powershell
pnpm agent:windows --test
# Ou: node agents/windows/src/runner.js --test
```

### B. Pareamento com o NEXUS
Gera a chave de dispositivo autorizada (`nxkey_...`) junto ao servidor NEXUS e armazena com segurança no arquivo local `.agent-key` (ignorado pelo Git):
```powershell
$env:NEXUS_PAIRING_CODE = "nexus-pair-2026"
pnpm agent:windows --pair
# Ou: node agents/windows/src/runner.js --pair
```

### C. Execução Contínua de Telemetria
Inicia o ciclo sequencial de coleta e despacho de telemetria (padrão a cada 3 segundos):
```powershell
pnpm agent:windows
# Ou: node agents/windows/src/runner.js
```

### D. Variáveis de Ambiente Suportadas
| Variável | Padrão | Descrição |
|---|---|---|
| `NEXUS_URL` | `http://localhost:3000` | URL base da Core API do NEXUS |
| `NEXUS_DEVICE_ID` | `pc-gamer-win11` | Identificador único da estação no cluster |
| `NEXUS_DEVICE_KEY` | *(lido de `.agent-key`)* | Chave de autenticação pré-pareada |
| `NEXUS_PAIRING_CODE` | *(nenhum)* | Código pré-compartilhado para pareamento inicial |
| `NEXUS_HEARTBEAT_INTERVAL` | `3000` | Intervalo em milissegundos entre coletas (mínimo 1000ms) |

---

## 3. Encerramento Individual do Agente

### Modo Interativo
No terminal onde o agente está rodando, envie o sinal de interrupção padrão:
```
Ctrl + C
```
O agente intercepta os sinais `SIGINT` e `SIGTERM`, cancela o temporizador ativo e encerra os manipuladores de socket sem deixar processos órfãos.

### Modo Segundo Plano (PowerShell)
Caso o agente tenha sido iniciado em segundo plano ou como serviço:
```powershell
# Encerramento específico do processo runner
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like "*runner.js*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }

# Ou interrupção geral do Node local (se aplicável)
Stop-Process -Name node -ErrorAction SilentlyContinue
```
