# NEXUS COMMAND CENTER — GUIA DEFINITIVO DE DEPLOYMENT (PVE-03 -> VM NEXUS-CORE)

**Alvo:** Servidor dedicado Proxmox VE 9.3.1 (`pve-03`, Debian Trixie, i5-10500T, 16 GB RAM, SSD 240 GB)  
**VM Dedicada:** VMID `100` (`nexus-core`, Ubuntu Server 24.04 LTS, OVMF/q35, 4 vCPU host, 8192 MB RAM sem ballooning, 80 GiB `local-lvm` SSD+Discard)  
**Branch / Stack:** `feature/nexus-foundation` — Docker Compose (`core-api`, `web-pwa` HTTPS Nginx, `postgres:16-alpine`, `pg-backup`)

---

## 1. Sequência Automatizada de Provisionamento

Todos os scripts em `infrastructure/proxmox/` são idempotentes, parametrizados por variáveis de ambiente e livres de credenciais/IPs fixos no Git.

### Etapa A — Preparação do Host `pve-03` (Fase 02)
Executar como `root` no `pve-03`:
```bash
bash infrastructure/proxmox/01-prepare-pve03.sh
```
Executa: baseline completo de hardware/SMART/LVM-Thin, configuração de repositórios deb822 Proxmox 9 No-Subscription (desabilitando Enterprise/Ceph), atualização de pacotes + `intel-microcode`, NTP (`chrony`), provisionamento do usuário/token read-only `nexus-monitor@pve!nexus-token` (`privsep=1` + `PVEAuditor` em `/` para usuário e token) e extração do fingerprint TLS SHA-256 autoritativo.

### Etapa B — Criação da VM `nexus-core` (Fase 03)
Executar como `root` no `pve-03`:
```bash
VM_IP="<IP_ESTATICO_V_LAB>" \
VM_GW="<GATEWAY_V_LAB>" \
VM_DNS="<DNS_FUNCIONAL>" \
SSH_PUBKEY_FILE="/root/.ssh/id_ed25519.pub" \
bash infrastructure/proxmox/02-create-vm-nexus-core.sh
```
Verifica disponibilidade do IP via `arping` + ICMP, baixa e valida o checksum `SHA256SUMS` oficial da Ubuntu 24.04 Cloud Image, cria a VMID 100 com OVMF/q35/VirtIO-SCSI-Single/SSD/Discard/QEMU Guest Agent/`onboot=1` e inicia via cloud-init.

### Etapa C — Preparação do Ubuntu 24.04 & Deploy da Stack (Fases 04 e 05)
Executar na VM `nexus-core`:
```bash
NEXUS_IP="<IP_ESTATICO_V_LAB>" \
NEXUS_DNS="nexus.home.arpa" \
REPO_BRANCH="feature/nexus-foundation" \
sudo -E bash infrastructure/proxmox/03-prepare-ubuntu-nexus.sh
```
Instala Docker Engine oficial, configura UFW (somente SSH 22 e reverse proxy 80/443), cria `/opt/nexus/{app,config/certs,data,backups,logs}`, gera Private Root CA + certificado TLS (SAN IP + DNS, 365 dias <= 397d Apple Safari), gera segredos de alta entropia em `/opt/nexus/config/.env` (`chmod 600`) e sobe os 4 containers.

---

## 2. Homologação de Backup/Restore Isolado e Soak 168h (Fases 06, 16 e 24)

1. **Testar restauração isolada sem tocar no banco de produção:**
   ```bash
   sudo bash /opt/nexus/app/infrastructure/proxmox/verify-pg-restore.sh /opt/nexus/backups/latest.dump
   ```
2. **Ativar coleta independente do teste de estabilidade 168h (cron a cada 5 min):**
   ```bash
   echo "*/5 * * * * root /opt/nexus/app/infrastructure/proxmox/soak-168h-monitor.sh" | sudo tee /etc/cron.d/nexus-soak-168h
   ```

---

## 3. Instalação no iPad (iPadOS 16 — Guided Access 24/7)

1. No Safari do iPad (VLAN `V_WIFI`), acesse `http://<IP_NEXUS>/ca/nexus-root-ca.crt` e permita o download do perfil da CA Privada NEXUS.
2. Em **Ajustes > Perfil Baixado**, instale o perfil **NEXUS Private Root CA**.
3. Em **Ajustes > Geral > Sobre > Ajustes de Confiança de Certificados**, ative a confiança total para **NEXUS Private Root CA**.
4. Abra `https://<IP_NEXUS>` no Safari, confirme o cadeado HTTPS válido e toque em **Compartilhar > Adicionar à Tela de Início**.
5. Abra a PWA pela Tela de Início, autentique com o `NEXUS_KIOSK_PIN` configurado em `/opt/nexus/config/.env` e ative o **Acesso Guiado (Guided Access)** em **Ajustes > Acessibilidade**.
6. Se houver bloqueio de rede entre `V_WIFI` e `V_LAB`, autorize exclusivamente o fluxo TCP da sub-rede `V_WIFI` para `<IP_NEXUS>:443` (e `:80` apenas para download inicial do perfil CA).

---

## 7. Política de Ciclo de Vida, Rotação e Revogação da CA Privada

- **Root CA Privada (`ca.crt` / `ca.key`)**: RSA 4096 bits, `CA:TRUE, pathlen:0`, `KeyUsage: Certificate Sign, CRL Sign`, validade de 10 anos, chave privada restrita (`chmod 600`) exclusivamente em `/opt/nexus/config/certs/ca.key` (nunca versionada).
- **Certificado Folha do Servidor (`server.crt` / `server.key`)**: RSA 2048 bits, validade máxima de **365 dias** (dentro do limite de 397 dias do Apple Safari/iPadOS 16), SAN explícito (`IP` + `DNS`), `EKU: TLS Web Server Authentication` e `crlDistributionPoints` apontando para `/ca/nexus-root-ca.crl`.
- **Lista de Revogação (CRL)**: publicada pelo Nginx em `/ca/nexus-root-ca.crl` em formato **binário DER** (`application/pkix-crl`, compatível com Windows Schannel/CryptoAPI e Safari/iPadOS 16), mantendo `/opt/nexus/config/certs/ca.crl.pem` separado para validações internas OpenSSL. Validade de 30 dias com renovação automática semanal via `infrastructure/proxmox/rotate-or-revoke-ca.sh refresh-crl`.
- **Rotação Preventiva (anual ou antes do vencimento)**: executar `NEXUS_IP=<IP_NEXUS> bash infrastructure/proxmox/rotate-or-revoke-ca.sh rotate-server` e recarregar exclusivamente o Nginx após `nginx -t` (`docker exec nexus-web-pwa nginx -t && docker exec nexus-web-pwa nginx -s reload`). O novo certificado é emitido, validado (cadeia, SAN, CDP, chave e CRL DER) e instalado atomicamente antes de qualquer revogação do certificado anterior (use `--revoke-old` somente após validar o substituto na porta 443).
- **Revogação por Comprometimento**:
  - Comprometimento do certificado folha (`server.key`): executar `rotate-server` (revoga o folha anterior na CRL e emite novo par de chaves).
  - Comprometimento da Root CA (`ca.key`): remover o perfil `NEXUS Private Root CA` em todos os clientes (iPadOS `Ajustes → Geral → VPN e Gerenciamento de Dispositivos`, Windows Agent `NODE_EXTRA_CA_CERTS`), gerar nova Root CA limpa com `generate-private-ca.sh` e redistribuir o novo perfil.

