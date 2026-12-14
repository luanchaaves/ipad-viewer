/**
 * NEXUS Interactive Stream Deck Grid Component
 * Renders touch-optimized macros for workstation control, media, scenes, and homelab actions.
 */
export class StreamDeckGrid {
  constructor(containerElement, onActionTrigger) {
    this.container = containerElement;
    this.onActionTrigger = onActionTrigger;
    this.audioCtx = null;
    this.actions = [
      { id: 'mute', title: 'Mute Audio', icon: '🔇', key: 'action.media.mute', params: {}, color: 'amber' },
      { id: 'vol_up', title: 'Volume Up', icon: '🔊', key: 'action.media.volume', params: { level: 80 }, color: 'cyan' },
      { id: 'vol_down', title: 'Volume Down', icon: '🔉', key: 'action.media.volume', params: { level: 30 }, color: 'cyan' },
      { id: 'obs_rec', title: 'OBS Record', icon: '🔴', key: 'action.obs.record', params: { toggle: true }, color: 'red' },
      { id: 'obs_stream', title: 'OBS Stream', icon: '📡', key: 'action.obs.stream', params: { toggle: true }, color: 'purple' },
      { id: 'scene_cam', title: 'Scene: Cam', icon: '🎥', key: 'action.obs.scene', params: { sceneName: 'FaceCam Only' }, color: 'green' },
      { id: 'scene_desk', title: 'Scene: Desk', icon: '🖥️', key: 'action.obs.scene', params: { sceneName: 'Main Desktop' }, color: 'green' },
      { id: 'launch_game', title: 'Game Mode', icon: '🎮', key: 'action.app.launch', params: { application: 'Steam' }, color: 'purple' },
      { id: 'night_mode', title: 'Night Protocol', icon: '🌙', key: 'action.homelab.nightmode', params: { enabled: true }, color: 'amber' },
      { id: 'ack_incidents', title: 'Ack P1 Alerts', icon: '🛡️', key: 'action.incident.ack_all', params: {}, color: 'red' },
      { id: 'lock_workstation', title: 'Lock PC', icon: '🔒', key: 'action.system.lock', params: {}, color: 'amber' },
      { id: 'reload_kiosk', title: 'Reload Kiosk', icon: '🔄', key: 'action.kiosk.reload', params: {}, color: 'cyan' }
    ];
  }

  playBeep() {
    try {
      if (!this.audioCtx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (AudioContext) this.audioCtx = new AudioContext();
      }
      if (this.audioCtx && this.audioCtx.state === 'running') {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, this.audioCtx.currentTime);
        gain.gain.setValueAtTime(0.05, this.audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.08);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start();
        osc.stop(this.audioCtx.currentTime + 0.08);
      }
    } catch {
      // Audio not permitted or locked by user gesture
    }
  }

  render() {
    this.container.innerHTML = `
      <div class="deck-grid-container">
        ${this.actions.map(action => `
          <button class="deck-tile" data-action-key="${action.key}" data-id="${action.id}" style="border-bottom: 3px solid var(--${action.color});">
            <span class="deck-tile-icon" style="font-size: 26px;">${action.icon}</span>
            <span class="deck-tile-title">${action.title}</span>
            <span class="deck-tile-status">READY</span>
          </button>
        `).join('')}
      </div>
    `;

    // Attach touch & click handlers
    const tiles = this.container.querySelectorAll('.deck-tile');
    tiles.forEach(tile => {
      const handleTrigger = (e) => {
        e.preventDefault();
        const actionId = tile.dataset.id;
        const action = this.actions.find(a => a.id === actionId);
        if (!action) return;

        // Visual feedback
        tile.classList.add('deck-triggered');
        const statusEl = tile.querySelector('.deck-tile-status');
        if (statusEl) statusEl.textContent = 'EXEC...';
        this.playBeep();

        setTimeout(() => {
          tile.classList.remove('deck-triggered');
          if (statusEl) statusEl.textContent = 'OK';
          setTimeout(() => { if (statusEl) statusEl.textContent = 'READY'; }, 1500);
        }, 300);

        if (this.onActionTrigger) {
          this.onActionTrigger(action.key, action.params);
        }
      };

      tile.addEventListener('touchstart', handleTrigger, { passive: false });
      tile.addEventListener('click', handleTrigger);
    });
  }
}
