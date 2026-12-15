import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  ALIGNS,
  BACKGROUNDS,
  BLOOMS,
  COLORS,
  EFFECTS,
  FONTS,
  SCRIPTS,
  STAR_LEVELS,
  STARRY_SHAPES,
} from '../visualizer/StarryEngine.js';

export async function mountCustomizerPanel() {
  document.getElementById('app').classList.add('hidden');
  const root = document.getElementById('customizer-root');
  root.classList.remove('hidden');

  let config = {
    effect: 'Starry',
    background: 'black',
    align: 'auto',
    font: 'auto',
    color: 'auto',
    bloom: 'subtle',
    stars: 'subtle',
    edgePulse: true,
    lockView: false,
    lyricOffset: 0,
    lyricScript: 'roman',
    starryShapes: 'mix',
  };
  let wallpaperMode = false;
  let trackText = 'Waiting for music...';

  async function push(patch) {
    config = { ...config, ...patch };
    render();
    try {
      await invoke('update_visual_config', { config });
    } catch {}
  }

  function render() {
    const off = Number(config.lyricOffset || 0);
    const sign = off > 0 ? '+' : '';
    root.innerHTML = `
      <div class="cust-header" id="cust-drag-bar">
        <div>
          <div class="cust-title">Starlit — Liquid Glass Studio</div>
          <div class="cust-sub">${escapeHtml(trackText)}</div>
        </div>
        <button class="cust-close" id="cust-close-btn" title="Hide Customizer">✕</button>
      </div>

      <div class="cust-section">
        <div class="cust-label">Visual Effect</div>
        <div class="cust-pills">
          ${EFFECTS.map(
            (e) =>
              `<button class="cust-pill ${config.effect === e ? 'active' : ''}" data-key="effect" data-val="${e}">${e}</button>`
          ).join('')}
        </div>
      </div>

      <div class="cust-section">
        <div class="cust-label">Background & Alignment</div>
        <div class="cust-pills">
          ${BACKGROUNDS.map(
            (b) =>
              `<button class="cust-pill ${config.background === b.id ? 'active' : ''}" data-key="background" data-val="${b.id}">${b.label}</button>`
          ).join('')}
          ${ALIGNS.map(
            (a) =>
              `<button class="cust-pill ${config.align === a.id ? 'active' : ''}" data-key="align" data-val="${a.id}">Align: ${a.label}</button>`
          ).join('')}
        </div>
      </div>

      <div class="cust-section">
        <div class="cust-label">Font</div>
        <div class="cust-pills">
          ${FONTS.map(
            (f) =>
              `<button class="cust-pill ${config.font === f.id ? 'active' : ''}" data-key="font" data-val="${f.id}">${f.label}</button>`
          ).join('')}
        </div>
      </div>

      <div class="cust-section">
        <div class="cust-label">Constellation Shapes</div>
        <div class="cust-pills">
          ${STARRY_SHAPES.map(
            (s) =>
              `<button class="cust-pill ${config.starryShapes === s.id ? 'active' : ''}" data-key="starryShapes" data-val="${s.id}">${s.label}</button>`
          ).join('')}
        </div>
      </div>

      <div class="cust-section">
        <div class="cust-label">Hindi / Punjabi Lyrics</div>
        <div class="cust-pills">
          ${SCRIPTS.map(
            (s) =>
              `<button class="cust-pill ${config.lyricScript === s.id ? 'active' : ''}" data-key="lyricScript" data-val="${s.id}">${s.label}</button>`
          ).join('')}
        </div>
      </div>

      <div class="cust-section">
        <div class="cust-label">Color</div>
        <div class="cust-pills">
          ${COLORS.map(
            (c) =>
              `<button class="cust-pill ${config.color === c.id ? 'active' : ''}" data-key="color" data-val="${c.id}"><span class="swatch" style="background:${c.hex}"></span>${c.label}</button>`
          ).join('')}
        </div>
      </div>

      <div class="cust-section">
        <div class="cust-label">Atmosphere & Standby</div>
        <div class="cust-pills">
          ${BLOOMS.map(
            (b) =>
              `<button class="cust-pill ${config.bloom === b.id ? 'active' : ''}" data-key="bloom" data-val="${b.id}">Glow: ${b.label}</button>`
          ).join('')}
          ${STAR_LEVELS.map(
            (s) =>
              `<button class="cust-pill ${config.stars === s.id ? 'active' : ''}" data-key="stars" data-val="${s.id}">Stars: ${s.label}</button>`
          ).join('')}
          <button class="cust-pill ${config.edgePulse ? 'active' : ''}" id="cust-edge">Edge: ${config.edgePulse ? 'On' : 'Off'}</button>
          <button class="cust-pill ${config.lockView ? 'active' : ''}" id="cust-lock">Lock Clock: ${config.lockView ? 'On' : 'Off'}</button>
        </div>
      </div>

      <div class="cust-section">
        <div class="cust-label">Lyrics Sync Offset (${sign}${off.toFixed(2).replace(/\.00$/, '.0')}s)</div>
        <div class="cust-pills">
          <button class="cust-pill" id="cust-off-minus">−0.25s</button>
          <button class="cust-pill" id="cust-off-reset">Reset 0.0s</button>
          <button class="cust-pill" id="cust-off-plus">+0.25s</button>
        </div>
      </div>

      <div class="cust-footer">
        <button class="cust-pill ${wallpaperMode ? 'active' : ''}" id="cust-wp-toggle">
          ${wallpaperMode ? 'Exit Wallpaper Mode' : 'Enable Wallpaper Mode'}
        </button>
      </div>
    `;

    root.querySelector('#cust-drag-bar')?.addEventListener('mousedown', (e) => {
      if (e.target.closest('#cust-close-btn')) return;
      getCurrentWindow().startDragging().catch(() => {});
    });

    root.querySelector('#cust-close-btn')?.addEventListener('click', () => {
      invoke('hide_customizer').catch(() => {});
    });

    root.querySelectorAll('[data-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        push({ [btn.dataset.key]: btn.dataset.val });
      });
    });

    root.querySelector('#cust-edge')?.addEventListener('click', () => {
      push({ edgePulse: !config.edgePulse });
    });

    root.querySelector('#cust-lock')?.addEventListener('click', () => {
      push({ lockView: !config.lockView });
    });

    root.querySelector('#cust-off-minus')?.addEventListener('click', () => {
      push({ lyricOffset: Math.round(((config.lyricOffset || 0) - 0.25) * 100) / 100 });
    });

    root.querySelector('#cust-off-reset')?.addEventListener('click', () => {
      push({ lyricOffset: 0 });
    });

    root.querySelector('#cust-off-plus')?.addEventListener('click', () => {
      push({ lyricOffset: Math.round(((config.lyricOffset || 0) + 0.25) * 100) / 100 });
    });

    root.querySelector('#cust-wp-toggle')?.addEventListener('click', async () => {
      try {
        wallpaperMode = Boolean(await invoke('toggle_wallpaper_mode'));
        render();
      } catch {}
    });
  }

  try {
    const initial = await invoke('get_visual_config');
    if (initial) config = initial;
    const winState = await invoke('get_window_state');
    if (winState) wallpaperMode = Boolean(winState.wallpaperMode);
  } catch {}

  render();

  listen('visual-config-changed', (e) => {
    if (e.payload) {
      config = e.payload;
      render();
    }
  }).catch(() => {});

  listen('wallpaper-mode-changed', (e) => {
    wallpaperMode = Boolean(e.payload);
    render();
  }).catch(() => {});

  listen('media-update', (e) => {
    const m = e.payload;
    trackText = m && m.title ? `${m.title} — ${m.artist}` : 'Waiting for music...';
    const subEl = root.querySelector('.cust-sub');
    if (subEl) subEl.textContent = trackText;
  }).catch(() => {});
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
