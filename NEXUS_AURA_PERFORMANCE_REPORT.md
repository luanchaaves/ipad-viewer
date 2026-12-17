# NEXUS AURA — Performance & iPadOS 16 Engineering Report

## 1. Hardware Alvo & Budgets
- **Dispositivo Principal:** iPad 5ª Geração (`Apple A9`, `2 GB RAM`, `iPadOS 16`, Safari/WebKit, `1024×768` landscape / `768×1024` portrait).
- **Dependências Frontend Adotadas:** exclusivamente `echarts@5.6.0` (Apache-2.0, local `/vendor/echarts/echarts.min.js`, gzip ~330 KB) + 6 arquivos WOFF2 locais (~100 KB totais). Zero frameworks pesados, zero WebGL contínuo, zero bibliotecas duplicadas de animação.

## 2. Perfis de Performance Implementados
- **`HIGH`:** `devicePixelRatio` até `2.0`, transições completas (`280–340 ms`), blur moderado em dock/sheet.
- **`BALANCED` (Padrão iPad):** `devicePixelRatio` limitado a `1.5`, animações GPU-aceleradas (`transform`/`opacity`), atualização incremental ECharts sem redraw.
- **`ECO`:** `backdrop-filter: none`, animações ECharts desativadas, transições curtas (`120 ms`).

## 3. Medições Automatizadas Reais (Chrome Headless CDP)
- **Viewport `1024×768` (Landscape iPad):** `overflowX = false`, todas as 3 fileiras da Executive Overview encaixam acima do dock flutuante sem scroll vertical obrigatório.
- **Viewport `768×1024` (Portrait iPad):** `overflowX = false`, grid colapsa limpo em 12/6 colunas com alvos touch `≥ 40–44px`.
- **Viewport `1920×1080` (Desktop):** `overflowX = false`, `max-width: 1440px` centralizado.
- **Soak de Navegação (24 trocas consecutivas entre 12 módulos):**
  - Instâncias ECharts antes das trocas: `2`
  - Instâncias ECharts após 24 trocas: `2` (**0 instâncias vazadas**, `ResizeObserver` 100% descartados)
  - Erros JavaScript no console: **`0`**
- **Nota de Homologação Física:** testes automatizados em Chromium/WebKit não substituem a homologação presencial no Safari 16 do iPad físico (pendente de instalação no aparelho).
