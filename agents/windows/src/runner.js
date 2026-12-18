import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WindowsAgent } from './index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KEY_FILE = path.resolve(__dirname, '../.agent-key');

const args = process.argv.slice(2);
const isTestOnly = args.includes('--test') || args.includes('-t');
const isPairOnly = args.includes('--pair');
const nexusUrl = process.env.NEXUS_URL || 'http://localhost:3000';
const deviceId = process.env.NEXUS_DEVICE_ID || 'pc-gamer-win11';
const intervalMs = Math.max(1000, parseInt(process.env.NEXUS_HEARTBEAT_INTERVAL || '3000', 10));

// Carregar chave de autenticação pré-existente se disponível (sem credenciais padrão)
let apiKey = process.env.NEXUS_DEVICE_KEY || null;
if (!apiKey && fs.existsSync(KEY_FILE)) {
  try {
    const raw = fs.readFileSync(KEY_FILE, 'utf8').trim();
    if (raw && !raw.includes('agent-token')) {
      apiKey = raw;
    }
  } catch {}
}

const controlEnabled = process.env.NEXUS_CONTROL_ENABLED === 'true';
const allowLockAction = process.env.NEXUS_ALLOW_LOCK_ACTION === 'true'; // P0 default: false (preventively suspended)

const agent = new WindowsAgent({
  nexusUrl,
  deviceId,
  apiKey,
  controlEnabled,
  allowLockAction,
  dryRun: false
});

async function run() {
  // 1. Modo de auditoria pontual de sensores reais (read-only)
  if (isTestOnly) {
    console.log('===============================================================');
    console.log('  NEXUS — AUDITORIA DE SENSORES REAIS (READ-ONLY)');
    console.log('===============================================================');
    const metrics = agent.getSystemMetrics();
    console.log(JSON.stringify(metrics, null, 2));
    return;
  }

  // 2. Pareamento com o Core se ainda não pareado (sem imprimir chaves ou usar senhas default)
  if (!agent.apiKey) {
    const pairingCode = process.env.NEXUS_PAIRING_CODE;
    if (!pairingCode) {
      console.error('[Windows Agent] Envio suspenso: NEXUS_DEVICE_KEY ou NEXUS_PAIRING_CODE não configurados. Dispositivo não autenticado.');
      process.exitCode = 1;
      return;
    }

    console.log(`[Windows Agent] Dispositivo não pareado com NEXUS (${nexusUrl}). Solicitando pareamento seguro...`);
    const pairResult = await agent.pair({
      nexusUrl,
      pairingCode
    });

    if (pairResult.success) {
      console.log('[Windows Agent] Pareamento realizado com sucesso! Chave armazenada com segurança.');
      try {
        fs.writeFileSync(KEY_FILE, pairResult.apiKey, 'utf8');
      } catch {}
    } else {
      console.error(`[Windows Agent] Falha ao parear: ${pairResult.error || 'Código inválido ou não autorizado'}`);
      console.error('[Windows Agent] Envio de telemetria suspenso: agente não autenticado.');
      process.exitCode = 1;
      return;
    }
  }

  // Interromper imediatamente o envio se o agente não estiver autenticado
  if (!agent.apiKey) {
    console.error('[Windows Agent] Envio de telemetria suspenso: chave de autenticação ausente.');
    process.exitCode = 1;
    return;
  }

  if (isPairOnly) {
    console.log('[Windows Agent] Pareamento concluído com sucesso.');
    return;
  }

  // 3. Execução contínua da telemetria de leitura
  console.log(`===============================================================`);
  console.log(`  NEXUS — WINDOWS WORKSTATION AGENT (TELEMETRIA + CONTROLE)    `);
  console.log(`===============================================================`);
  console.log(`[Modo]           Cliente de saída HTTPS (Sem portas abertas, sem firewall)`);
  console.log(`[Controle PC]    ${controlEnabled ? 'AUTORIZADO (Outbound HTTPS · Allowlist estrita)' : 'DESABILITADO (Telemetria passiva read-only)'}`);
  console.log(`[Bloqueio P0]    ${allowLockAction ? 'OPT-IN (Exige confirmação explícita)' : 'SUSPENSO PREVENTIVAMENTE (P0)'}`);
  console.log(`[NEXUS URL]      ${nexusUrl}`);
  console.log(`[Device ID]      ${deviceId}`);
  console.log(`[Intervalo]      ${intervalMs}ms`);
  console.log(`[GPU Detectada]  ${agent.discoverGpu()}`);
  console.log(`[CPU Detectada]  ${agent.getSystemMetrics().cpuModel.trim()}`);
  console.log(`===============================================================`);
  console.log(`Pressione Ctrl+C para interromper o agente a qualquer momento.\n`);

  let running = true;
  let timer = null;
  let isCollecting = false;

  const shutdown = () => {
    if (!running) return;
    running = false;
    if (timer) clearTimeout(timer);
    console.log('\n[Windows Agent] Interrompendo coleta de telemetria com segurança...');
    try {
      if (agent && typeof agent.stopCommandChannel === 'function') {
        agent.stopCommandChannel();
      }
      if (agent && typeof agent.stopPresentMon === 'function') {
        agent.stopPresentMon();
      }
    } catch {}
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Start decoupled outbound HTTPS long-poll command channel + persistent local Core Audio helper
  if (controlEnabled && typeof agent.startCommandChannel === 'function') {
    agent.startCommandChannel();
    console.log('[Canal Rápido]   Outbound HTTPS Long-Poll + Core Audio Daemon persistente ATIVO');
  }

  // Ciclo sequencial com proteção estrita contra sobreposição e duplicação
  async function cycle() {
    if (!running) return;
    if (isCollecting) {
      console.warn('[Windows Agent] Ciclo anterior ainda em execução; pulando ciclo sobreposto.');
      return;
    }

    isCollecting = true;
    try {
      await doHeartbeat();
    } finally {
      isCollecting = false;
      if (running) {
        timer = setTimeout(cycle, intervalMs);
      }
    }
  }

  async function doHeartbeat() {
    try {
      // Recarregar chave do disco caso tenha sido rotacionada ou re-pareada
      if (fs.existsSync(KEY_FILE)) {
        try {
          const keyOnFile = fs.readFileSync(KEY_FILE, 'utf8').trim();
          if (keyOnFile && !keyOnFile.includes('agent-token') && keyOnFile !== agent.apiKey) {
            agent.apiKey = keyOnFile;
          }
        } catch {}
      }

      // Single metric collection per cycle (avoids duplicate nvidia-smi / PowerShell overhead)
      const sent = await agent.sendHeartbeat();
      const metrics = agent.lastCollectedMetrics || {};
      const time = new Date().toLocaleTimeString('pt-BR');
      const gameStr = metrics.activeGame ? `Jogo: ${metrics.activeGame}` : 'Jogo: Nenhum';
      const gpuStr = metrics.gpuModel ? `GPU: ${metrics.gpuUsagePct ?? 'N/A'}% (${metrics.gpuTempC ?? 'N/A'}°C)` : 'GPU: N/A';
      const pmState = metrics.telemetryState || 'NO_GAME';
      const fpsStr = metrics.gamingTelemetry?.fpsCurrent != null
        ? `FPS: ${metrics.gamingTelemetry.fpsCurrent} (${pmState})`
        : `PresentMon: ${pmState}`;
      const statusStr = sent ? 'TELEMETRIA ENVIADA [OK]' : 'FALHA DE COMUNICAÇÃO [RETRY]';

      console.log(`[${time}] ${statusStr} | CPU: ${metrics.cpuUsagePct ?? 'N/A'}% | RAM: ${metrics.ramUsagePct ?? 'N/A'}% | ${gpuStr} | ${gameStr} | ${fpsStr}`);
    } catch (err) {
      console.error(`[Windows Agent] Erro no ciclo de envio:`, err.message);
    }
  }

  // Iniciar primeiro ciclo
  await cycle();
}

run().catch(err => {
  console.error('Fatal agent error:', err);
  process.exit(1);
});
