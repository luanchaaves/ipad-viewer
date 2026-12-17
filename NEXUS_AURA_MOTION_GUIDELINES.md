# NEXUS AURA — Motion Design & Interaction Guidelines

## 1. Filosofia de Movimento
Movimento no NEXUS AURA comunica hierarquia espacial, confirma toque imediato no iPad e acompanha atualizações reais sem nunca distrair ou sobrecarregar o chip Apple A9.

## 2. Temporização & Curvas
| Categoria | Duração | Curva | Propriedades |
|---|---|---|---|
| **Microinterações & Toque** | `110–150 ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | `transform: scale(0.94–0.985)` |
| **Estados & Controles** | `150–200 ms` | `ease` | `background-color`, `border-color`, `color` |
| **Troca de Módulos** | `280 ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | `opacity: 0→1`, `translateY(10px→0)` |
| **Indicador Deslizante do Dock** | `280 ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | `transform: translateX()`, `width` |
| **Slide-Over Detail Sheet** | `340 ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | `transform: translateX(100%→0)` |
| **Ambient Display Mode** | `320 ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | `opacity: 0→1` |

## 3. Regras de Eficiência Gráfica (iPadOS 16 WebKit)
- **Zero reconstrução em heartbeat:** `AuraChartManager.mount()` reutiliza instâncias ECharts existentes via `setOption(..., { notMerge: false })` e `Gaming.updateInPlace()` atualiza gauges e séries a cada 4s sem recriar o DOM ou reiniciar animações de entrada.
- **Limpeza determinística:** `charts.disposeAll()` desconecta todos os `ResizeObserver` e chama `.dispose()` a cada troca de tela.
- **Acessibilidade:** `@media (prefers-reduced-motion: reduce)` zera animações e transições automaticamente; perfil `ECO` desativa `backdrop-filter` e reduz durações para `120–160 ms`.
- **Pausa automática:** atualizações de gráficos e rotação do Modo Ambiente pausam quando `document.hidden === true` ou quando o usuário toca na tela.
