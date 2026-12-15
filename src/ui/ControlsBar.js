import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { BACKGROUNDS, COLORS, EFFECTS, FONTS } from '../visualizer/StarryEngine.js';
import { SettingsPanel } from './SettingsPanel.js';

const DEFAULT_CONFIG = {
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

export class ControlsBar {
  constructor({ onConfigUpdate, onAlbumArtLoaded }) {
    this.onConfigUpdate = onConfigUpdate;
    this.onAlbumArtLoaded = onAlbumArtLoaded;

    this.config = { ...DEFAULT_CONFIG };

    this.alwaysOnTop = false;
    this.fullscreen = false;
    this.wallpaperMode = false;
    this.hideTimer = null;
    this.lastAlbumArt = '';
    this._metaKey = null;
    this._pctKey = -1;

    this.appEl = document.getElementById('app');
    this.bgAlbumImg = document.getElementById('bg-album-img');
    this.lockOverlay = document.getElementById('lock-overlay');
    this.lockArt = document.getElementById('lock-art');
    this.lockTitle = document.getElementById('lock-title');
    this.lockArtist = document.getElementById('lock-artist');

    this.sourceDot = document.getElementById('source-dot');
    this.sourceLabel = document.getElementById('source-label');
    this.albumArt = document.getElementById('album-art');
    this.trackTitle = document.getElementById('track-title');
    this.trackArtist = document.getElementById('track-artist');
    this.timeCurrent = document.getElementById('time-current');
    this.timeDuration = document.getElementById('time-duration');
    this.progressFill = document.getElementById('progress-fill');
    this.lyricsBadge = document.getElementById('lyrics-badge');
    this.offsetDisplay = document.getElementById('offset-display');

    this.meterBass = document.getElementById('meter-bass');
    this.meterMid = document.getElementById('meter-mid');
    this.meterTreble = document.getElementById('meter-treble');

    this.btnEffect = document.getElementById('btn-effect');
    this.valEffect = document.getElementById('val-effect');
    this.btnBg = document.getElementById('btn-bg');
    this.valBg = document.getElementById('val-bg');
    this.btnFont = document.getElementById('btn-font');
    this.valFont = document.getElementById('val-font');
    this.btnColor = document.getElementById('btn-color');
    this.valColor = document.getElementById('val-color');
    this.colorSwatch = document.getElementById('color-swatch');
    this.btnSettings = document.getElementById('btn-settings');
    this.settings = new SettingsPanel({
      onChange: (patch) => this._pushConfig(patch),
      onReset: () => this._pushConfig({ ...DEFAULT_CONFIG }),
      onOpenChange: (open) => {
        this.btnSettings.classList.toggle('active', open);
        this._pokeHud();
      },
    });

    this.btnLock = document.getElementById('btn-lock');
    this.btnWallpaper = document.getElementById('btn-wallpaper');
    this.btnAot = document.getElementById('btn-aot');
    this.btnFullscreen = document.getElementById('btn-fullscreen');
    this.btnOffsetMinus = document.getElementById('btn-offset-minus');
    this.btnOffsetPlus = document.getElementById('btn-offset-plus');

    this._bindEvents();
    this._setupAutoHide();
    this._syncInitialState();
  }

  async _syncInitialState() {
    // Settings live in the Rust process only while the app runs; restore the last-used ones
    // from localStorage and push them back so the tray and customizer agree.
    const saved = loadSavedConfig();
    this._restored = true;
    try {
      const cfg = await invoke('get_visual_config');
      if (saved) await this._pushConfig({ ...cfg, ...saved });
      else if (cfg) this.applyExternalConfig(cfg);
    } catch {
      if (saved) this.applyExternalConfig(saved);
    }
    try {
      const state = await invoke('get_window_state');
      if (state) {
        this.setAlwaysOnTop(Boolean(state.alwaysOnTop));
        this.setFullscreen(Boolean(state.fullscreen));
        this.setWallpaperMode(Boolean(state.wallpaperMode));
      }
    } catch {}
  }

  async _pushConfig(patch) {
    this.config = { ...this.config, ...patch };
    this.applyExternalConfig(this.config);
    try {
      await invoke('update_visual_config', { config: this.config });
    } catch {}
  }

  applyExternalConfig(cfg) {
    this.config = { ...this.config, ...cfg };
    this.appEl.setAttribute('data-bg', this.config.background);

    this.valEffect.textContent = this.config.effect;
    this.valBg.textContent = BACKGROUNDS.find((b) => b.id === this.config.background)?.label || 'Black';
    this.valFont.textContent = FONTS.find((f) => f.id === this.config.font)?.label || 'Auto';

    const col = COLORS.find((c) => c.id === this.config.color) || COLORS[0];
    this.valColor.textContent = col.label;
    this.colorSwatch.style.background = col.hex;
    document.documentElement.style.setProperty('--accent', col.hex);

    this.settings.update(this.config);

    const lockActive = Boolean(this.config.lockView);
    this.btnLock.classList.toggle('active', lockActive);
    this.lockOverlay.classList.toggle('hidden', !lockActive);

    const off = Number(this.config.lyricOffset || 0);
    const sign = off > 0 ? '+' : '';
    this.offsetDisplay.textContent = `${sign}${off.toFixed(2).replace(/\.00$/, '.0')}s`;

    this.onConfigUpdate?.(this.config);
    if (this._restored) saveConfig(this.config);
  }

  _bindEvents() {
    this.btnEffect.addEventListener('click', () => {
      const idx = (EFFECTS.indexOf(this.config.effect) + 1) % EFFECTS.length;
      this._pushConfig({ effect: EFFECTS[idx] });
    });

    this.btnBg.addEventListener('click', () => {
      const curIdx = BACKGROUNDS.findIndex((b) => b.id === this.config.background);
      const next = BACKGROUNDS[(curIdx + 1) % BACKGROUNDS.length];
      this._pushConfig({ background: next.id });
    });


    this.btnFont.addEventListener('click', () => {
      const curIdx = FONTS.findIndex((f) => f.id === this.config.font);
      const next = FONTS[(curIdx + 1) % FONTS.length];
      this._pushConfig({ font: next.id });
    });

    this.btnColor.addEventListener('click', () => {
      const curIdx = COLORS.findIndex((c) => c.id === this.config.color);
      const next = COLORS[(curIdx + 1) % COLORS.length];
      this._pushConfig({ color: next.id });
    });

    this.btnSettings.addEventListener('click', () => this.settings.toggle());

    this.btnLock.addEventListener('click', () => {
      this._pushConfig({ lockView: !this.config.lockView });
    });

    this.btnWallpaper.addEventListener('click', async () => {
      try {
        const next = await invoke('toggle_wallpaper_mode');
        this.setWallpaperMode(Boolean(next));
        if (next) {
          await invoke('open_customizer');
        }
      } catch (err) {
        console.warn('toggle_wallpaper_mode error:', err);
      }
    });

    this.btnAot.addEventListener('click', async () => {
      try {
        const next = await invoke('toggle_always_on_top');
        this.setAlwaysOnTop(Boolean(next));
      } catch {}
    });

    this.btnFullscreen.addEventListener('click', async () => {
      try {
        const next = await invoke('toggle_fullscreen');
        this.setFullscreen(Boolean(next));
      } catch {}
    });

    this.btnOffsetMinus.addEventListener('click', () => {
      const next = Math.round(((this.config.lyricOffset || 0) - 0.25) * 100) / 100;
      this._pushConfig({ lyricOffset: next });
    });

    this.btnOffsetPlus.addEventListener('click', () => {
      const next = Math.round(((this.config.lyricOffset || 0) + 0.25) * 100) / 100;
      this._pushConfig({ lyricOffset: next });
    });

    window.addEventListener('keydown', async (e) => {
      this._pokeHud();
      if (e.repeat) return; // holding F11 would toggle fullscreen on and off repeatedly
      if (e.key === 'F11') {
        e.preventDefault();
        try {
          const next = await invoke('toggle_fullscreen');
          this.setFullscreen(Boolean(next));
        } catch {}
      } else if (e.key === 'Escape' && this.settings.isOpen) {
        this.settings.close();
      } else if ((e.key === 's' || e.key === 'S') && !e.ctrlKey && !e.altKey && !e.metaKey && !this.wallpaperMode) {
        this.settings.toggle();
      } else if (e.key === 'Escape' && this.fullscreen) {
        try {
          const next = await invoke('toggle_fullscreen');
          this.setFullscreen(Boolean(next));
        } catch {}
      }
    });

    listen('visual-config-changed', (e) => this.applyExternalConfig(e.payload)).catch(() => {});
    listen('always-on-top-changed', (e) => this.setAlwaysOnTop(Boolean(e.payload))).catch(() => {});
    listen('wallpaper-mode-changed', (e) => this.setWallpaperMode(Boolean(e.payload))).catch(() => {});
  }

  _setupAutoHide() {
    const poke = () => this._pokeHud();
    window.addEventListener('mousemove', poke, { passive: true });
    window.addEventListener('mousedown', poke, { passive: true });
    window.addEventListener('touchstart', poke, { passive: true });
    this._pokeHud();
  }

  _pokeHud() {
    if (this.wallpaperMode) return;
    this.appEl.classList.remove('hud-hidden');
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      const bar = document.getElementById('control-bar');
      // Keep the controls (and the cursor) while hovering the bar or using settings.
      if ((bar && bar.matches(':hover')) || this.settings.isOpen) {
        this._pokeHud();
        return;
      }
      this.appEl.classList.add('hud-hidden');
    }, 3000);
  }

  setWallpaperMode(active) {
    this.wallpaperMode = active;
    this.btnWallpaper.classList.toggle('active', active);
    this.appEl.classList.toggle('wallpaper-active', active);
    if (active) {
      this.settings.close();
      this.setAlwaysOnTop(false);
    } else {
      this._pokeHud();
    }
  }

  setAlwaysOnTop(active) {
    this.alwaysOnTop = active;
    this.btnAot.classList.toggle('active', active);
  }

  setFullscreen(active) {
    this.fullscreen = active;
    this.btnFullscreen.classList.toggle('active', active);
  }

  setLyricsStatus(status) {
    const map = {
      synced: ['Synced LRC', false],
      plain: ['Unsynced', true],
      instrumental: ['Instrumental', false],
      searching: ['Searching…', false],
      not_found: ['No Lyrics', true],
      error: ['Offline', true],
      idle: ['Idle', false],
    };
    const [label, isWarn] = map[status] || ['Idle', false];
    this.lyricsBadge.textContent = label;
    this.lyricsBadge.classList.toggle('warn', isWarn);
  }

  // Writes to the DOM only when a value actually changes. updateMedia runs every frame, and
  // re-assigning identical text/styles still invalidates style and layout in WebView2.
  _setText(el, value) {
    if (el._v !== value) {
      el._v = value;
      el.textContent = value;
    }
  }

  updateMedia(media, livePosition) {
    const hasTrack = Boolean(media && media.title);

    if (!hasTrack) {
      if (this._metaKey !== '') {
        this._metaKey = '';
        this.sourceDot.className = 'dot';
        this._setText(this.sourceLabel, 'Waiting for music');
        this._setText(this.trackTitle, 'No Track Playing');
        this._setText(this.trackArtist, 'Play a song in any music app');
        this._setText(this.lockTitle, 'No Track Playing');
        this._setText(this.lockArtist, '');
        this.setAlbumArt('');
      }
      this._setProgress(0, 0, 0);
      return;
    }

    const metaKey = [media.title, media.artist, media.album, media.isPlaying, media.isAppleMusic, media.sourceApp].join('\u0000');
    if (metaKey !== this._metaKey) {
      this._metaKey = metaKey;
      this.sourceDot.className = `dot ${media.isPlaying ? 'playing' : 'paused'}`;
      const appLabel = media.isAppleMusic ? 'Apple Music' : friendlyAppName(media.sourceApp);
      this._setText(this.sourceLabel, `${appLabel} • ${media.isPlaying ? 'Playing' : 'Paused'}`);
      this._setText(this.trackTitle, media.title);
      this._setText(this.trackArtist, media.album ? `${media.artist} — ${media.album}` : media.artist);
      this._setText(this.lockTitle, media.title);
      this._setText(this.lockArtist, media.artist);
    }

    const duration = Math.max(0, media.duration || 0);
    const pos = Math.min(duration || livePosition, Math.max(0, livePosition));
    this._setProgress(pos, duration, duration > 0 ? Math.min(1, pos / duration) : 0);
  }

  _setProgress(pos, duration, frac) {
    // transform is compositor-only; animating width forced a layout every frame.
    const pctKey = Math.round(frac * 2000);
    if (pctKey !== this._pctKey) {
      this._pctKey = pctKey;
      this.progressFill.style.transform = `translateX(${((frac - 1) * 100).toFixed(2)}%)`;
    }
    this._setText(this.timeCurrent, formatTime(pos));
    this._setText(this.timeDuration, formatTime(duration));
  }

  /** Called only when the album art changes (see main.js / get_album_art). */
  setAlbumArt(dataUrl) {
    if (dataUrl === this.lastAlbumArt) return;
    this.lastAlbumArt = dataUrl;

    if (!dataUrl) {
      this.albumArt.classList.remove('visible');
      this.lockArt.classList.remove('visible');
      this.bgAlbumImg.classList.remove('has-art');
      this.bgAlbumImg.removeAttribute('src');
      this.onAlbumArtLoaded?.(null, '');
      return;
    }

    this.lockArt.src = dataUrl;
    this.lockArt.classList.add('visible');
    this.albumArt.onload = () => {
      if (this.lastAlbumArt !== dataUrl) return;
      this.albumArt.classList.add('visible');
      this.onAlbumArtLoaded?.(this.albumArt, dataUrl);
      // Blur once into a tiny bitmap instead of running a full-screen CSS blur filter.
      const blurred = makeBlurredBackdrop(this.albumArt);
      if (blurred) {
        this.bgAlbumImg.src = blurred;
        this.bgAlbumImg.classList.add('has-art');
      }
    };
    this.albumArt.src = dataUrl;
  }

  updateAudioMeters(audio) {
    this.meterBass.style.transform = `scaleY(${(0.14 + Math.min(1, audio.bass) * 0.86).toFixed(3)})`;
    this.meterMid.style.transform = `scaleY(${(0.14 + Math.min(1, audio.mid) * 0.86).toFixed(3)})`;
    this.meterTreble.style.transform = `scaleY(${(0.14 + Math.min(1, audio.treble) * 0.86).toFixed(3)})`;
  }
}

/** "Spotify.exe" / "AppleInc.AppleMusicWin_xyz!App" style ids -> a readable name. */
function friendlyAppName(id = '') {
  const lower = id.toLowerCase();
  const known = [
    ['spotify', 'Spotify'],
    ['msedge', 'Edge'],
    ['chrome', 'Chrome'],
    ['firefox', 'Firefox'],
    ['tidal', 'TIDAL'],
    ['deezer', 'Deezer'],
    ['zunemusic', 'Media Player'],
    ['vlc', 'VLC'],
  ];
  for (const [needle, name] of known) if (lower.includes(needle)) return name;
  const base = id.split('!')[0].replace(/\.exe$/i, '').split('_')[0];
  return base.split('.').pop() || 'System Media';
}

const CONFIG_KEY = 'starlit.config.v1';
const CONFIG_TYPES = {
  effect: 'string',
  background: 'string',
  align: 'string',
  font: 'string',
  color: 'string',
  bloom: 'string',
  stars: 'string',
  edgePulse: 'boolean',
  lockView: 'boolean',
  lyricOffset: 'number',
  lyricScript: 'string',
  starryShapes: 'string',
};

/** Saved settings, keeping only known keys of the right type (Rust rejects anything else). */
function loadSavedConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return null;
    const out = {};
    for (const [k, t] of Object.entries(CONFIG_TYPES)) {
      if (typeof raw[k] === t && (t !== 'number' || Number.isFinite(raw[k]))) out[k] = raw[k];
    }
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

function saveConfig(cfg) {
  try {
    const out = {};
    for (const k of Object.keys(CONFIG_TYPES)) out[k] = cfg[k];
    localStorage.setItem(CONFIG_KEY, JSON.stringify(out));
  } catch {}
}

function makeBlurredBackdrop(img) {
  try {
    const size = 96;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.filter = 'blur(5px) saturate(1.24) brightness(0.76)';
    // Overdraw past the edges so the blur doesn't pull in transparent borders.
    ctx.drawImage(img, -12, -12, size + 24, size + 24);
    return c.toDataURL('image/jpeg', 0.9);
  } catch {
    return '';
  }
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}
