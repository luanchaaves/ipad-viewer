# NEXUS AURA — Design System Specification (Signature Edition)

## 1. Direção Artística
**NEXUS AURA — Ambient Intelligence Display** é uma linguagem visual autoral projetada especificamente para operação contínua 24/7 em um **iPad 5ª Geração (iPadOS 16, 1024×768 paisagem / 768×1024 retrato)** sobre a mesa do proprietário, legível a 60–100 cm de distância.

A versão definitiva consolida o melhor dos três estudos visuais comparados em `1024×768`:
- **Conceito A (Aura Glass):** anéis concêntricos estilo Apple Fitness, atmosfera Obsidian calma, relógio protagonista único e dock flutuante iPadOS.
- **Conceito B (Aura Spectrum):** visualização de dados multicolorida expressiva (`Iris`, `Glacier`, `Orchid`, `Jade`, `Amber`) com gradientes seletivos.
- **Conceito C (Aura Studio):** grid editorial assimétrico (7+5 / 12 colunas), hierarquia tipográfica limpa e contraste refinado sem excesso de bordas ou badges.

---

## 2. Skills Oficiais & Referências Consultadas (Auditoria de Origem)

| Repositório | Licença | Commit Inspecionado | Uso Efetivo |
|---|---|---|---|
| `anthropics/skills` (`skills/frontend-design/SKILL.md`) | Proprietária / Repo Oficial | `c82f95bc9d46` | Direção artística autoral, rejeição de estética genérica de IA, contraste e intenção visual |
| `nextlevelbuilder/ui-ux-pro-max-skill` | `MIT` | `b8120d26abb9` | Hierarquia de dashboards, espaçamento touch ≥44px, contraste e acessibilidade |
| `pbakaus/impeccable` | `Apache-2.0` | `c4e8ace6101d` | Crítica estética, eliminação de padrões repetitivos, refinamento tipográfico |
| `grafana/skills` | `Apache-2.0` | `8fb72a527961` | Organização de séries temporais, unidades consistentes e thresholds semânticos |
| `apache/echarts` (`echarts@5.6.0`) | `Apache-2.0` | `51b1f214ab52` | Biblioteca modular local para gráficos interativos, anéis concêntricos e gauges radiais |

---

## 3. Paleta Semântica Oficial

| Token CSS | Hex | Uso Semântico |
|---|---|---|
| `--aura-obsidian` | `#090C16` | Canvas primário profundo (alto conforto visual 24/7) |
| `--aura-midnight` | `#151B2D` | Camada intermediária e base de controles |
| `--aura-surface-1 / 2 / 3` | `#111626 / #171E33 / #1E2742` | Elevação progressiva de cards, folhas e popovers |
| `--aura-iris` | `#8075F5` | Acento primário, séries de memória e anel de saúde global |
| `--aura-glacier` | `#43C9EF` | Telemetria de computação (CPU/Hypervisors) e destaque ativo |
| `--aura-orchid` | `#E87FC2` | Instrumentação térmica/GPU no Cockpit Gamer |
| `--aura-jade` | `#45D4A4` | Estado saudável verificado (`LIVE_API`, `LIVE_AGENT`, `HEALTHY`) |
| `--aura-amber` | `#F4B86A` | Atenção, `LIVE_PROBE` ou integração parcialmente configurada |
| `--aura-crimson` | `#F85A79` | Reservado exclusivamente para incidentes, falhas e ações destrutivas |
| `--aura-pearl` | `#F4F6FF` | Tipografia primária e métricas protagonistas |

---

## 4. Tipografia & Iconografia (100% Local Self-Hosted)
- **Família Principal:** `Plus Jakarta Sans` (pesos `400`, `500`, `600`, `700` — `@fontsource/plus-jakarta-sans@5.2.5`, licença `SIL OFL 1.1`), servida localmente em `/vendor/fonts/` com `font-variant-numeric: tabular-nums`.
- **Família Técnica:** `JetBrains Mono` (pesos `400`, `600` — `@fontsource/jetbrains-mono@5.2.5`, licença `SIL OFL 1.1`), reservada para códigos HTTP, latências e identificadores.
- **Iconografia:** biblioteca SVG unificada (`apps/web-pwa/src/js/aura/icons.js`, traço `1.75px`, pontas arredondadas) — **zero emojis** na interface.
