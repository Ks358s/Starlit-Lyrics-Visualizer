import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { ALIGNS, BLOOMS, SCRIPTS, STAR_LEVELS, STARRY_SHAPES } from '../visualizer/StarryEngine.js';
import pkg from '../../package.json';

const TABS = [
  ['display', 'Display'],
  ['lyrics', 'Lyrics'],
  ['app', 'App'],
  ['about', 'About'],
];

/**
 * The Settings window inside the main view: everything that doesn't need to sit on the
 * control bar. It only renders and reports changes; ControlsBar owns the config.
 */
export class SettingsPanel {
  constructor({ onChange, onReset, onOpenChange }) {
    this.root = document.getElementById('settings-panel');
    this.onChange = onChange;
    this.onReset = onReset;
    this.onOpenChange = onOpenChange;
    this.tab = 'display';
    this.config = {};
    this.version = pkg.version;

    getVersion()
      .then((v) => {
        this.version = v;
        if (this.isOpen) this.render();
      })
      .catch(() => {}); // browser preview: keep package.json's version

    // Start with Windows: null until known; stays null in the browser preview.
    this.autostart = null;
    invoke('get_autostart')
      .then((on) => {
        this.autostart = on;
        if (this.isOpen) this.render();
      })
      .catch(() => {});
    listen('autostart-changed', (e) => {
      this.autostart = e.payload;
      if (this.isOpen) this.render();
    }).catch(() => {});

    this.root.addEventListener('click', (e) => this._onClick(e));
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  open() {
    this.root.classList.remove('hidden');
    this.render();
    this.onOpenChange?.(true);
  }

  close() {
    if (!this.isOpen) return;
    this.root.classList.add('hidden');
    this.onOpenChange?.(false);
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  update(config) {
    this.config = config;
    if (this.isOpen) this.render();
  }

  _onClick(e) {
    if (e.target === this.root) {
      this.close(); // clicked the dimmed backdrop
      return;
    }
    const el = e.target.closest('[data-tab],[data-key],[data-action],[data-offset],[data-autostart]');
    if (!el) return;
    const d = el.dataset;
    if (d.tab) {
      this.tab = d.tab;
      this.render();
    } else if (d.key) {
      const val = d.bool !== undefined ? d.bool === 'true' : d.val;
      this.onChange({ [d.key]: val });
    } else if (d.offset) {
      const cur = Number(this.config.lyricOffset || 0);
      const next = d.offset === 'reset' ? 0 : Math.round((cur + Number(d.offset)) * 100) / 100;
      this.onChange({ lyricOffset: next });
    } else if (d.autostart !== undefined) {
      invoke('set_autostart', { enabled: d.autostart === 'true' })
        .then((on) => {
          this.autostart = on;
          this.render();
        })
        .catch((err) => console.warn('autostart:', err));
    } else if (d.action === 'close') {
      this.close();
    } else if (d.action === 'reset') {
      this.onReset();
    }
  }

  render() {
    const c = this.config;
    const pills = (key, items) =>
      items
        .map(
          (it) =>
            `<button class="cust-pill ${c[key] === it.id ? 'active' : ''}" data-key="${key}" data-val="${it.id}">${it.label}</button>`
        )
        .join('');
    const onOff = (key) =>
      [true, false]
        .map(
          (v) =>
            `<button class="cust-pill ${Boolean(c[key]) === v ? 'active' : ''}" data-key="${key}" data-bool="${v}">${v ? 'On' : 'Off'}</button>`
        )
        .join('');
    const section = (label, body, hint = '') => `
      <div class="cust-section">
        <div class="cust-label">${label}</div>
        <div class="cust-pills">${body}</div>
        ${hint ? `<div class="settings-hint">${hint}</div>` : ''}
      </div>`;

    let body = '';
    if (this.tab === 'display') {
      body =
        section(
          'Constellation shapes',
          pills('starryShapes', STARRY_SHAPES),
          'Starry effect: real constellations (Orion, Big Dipper…), random new ones, geometric shapes, or a mix.'
        ) +
        section(
          'Constellation alignment',
          pills('align', ALIGNS),
          'Used by the geometric shapes in the Starry effect.'
        ) +
        section('Glow', pills('bloom', BLOOMS)) +
        section('Background stars', pills('stars', STAR_LEVELS)) +
        section('Edge pulse', onOff('edgePulse'), 'A soft glow around the window edges on the beat.');
    } else if (this.tab === 'lyrics') {
      const off = Number(c.lyricOffset || 0);
      const offText = `${off > 0 ? '+' : ''}${off.toFixed(2).replace(/\.00$/, '.0')}s`;
      body =
        section(
          'Hindi / Punjabi lyrics',
          pills('lyricScript', SCRIPTS),
          'Hinglish shows lyrics written in Devanagari or Gurmukhi in Roman letters.'
        ) +
        section(
          'Sync offset',
          `<button class="cust-pill" data-offset="-0.25">−0.25s</button>
           <span class="settings-value">${offText}</span>
           <button class="cust-pill" data-offset="0.25">+0.25s</button>
           <button class="cust-pill" data-offset="reset">Reset</button>`,
          'Use + if lyrics show up late, − if they show up early.'
        );
    } else if (this.tab === 'app') {
      const startBody =
        this.autostart === null
          ? '<span class="settings-value">Only in the desktop app</span>'
          : [true, false]
              .map(
                (v) =>
                  `<button class="cust-pill ${this.autostart === v ? 'active' : ''}" data-autostart="${v}">${v ? 'On' : 'Off'}</button>`
              )
              .join('');
      body =
        section(
          'Start with Windows',
          startBody,
          'Starlit opens quietly in the system tray when you sign in. Click the tray icon to show it.'
        ) +
        section(
          'Closing the window',
          '<span class="settings-value">Keeps Starlit in the tray</span>',
          'The ✕ button hides the window. To exit completely, right-click the tray icon and choose Quit.'
        );
    } else {
      body = `
        <div class="settings-about">
          <div class="settings-app">✦ Starlit</div>
          <div class="settings-version">Version ${escapeHtml(this.version)}</div>
          <p>Synced lyrics and audio-reactive visuals for whatever is playing on Windows.</p>
          <p>Lyrics from <strong>LRCLIB</strong> (lrclib.net), a free community lyrics database.</p>
        </div>
        ${section(
          'Keyboard',
          `<div class="settings-keys">
             <span><kbd>F11</kbd> Full screen</span>
             <span><kbd>Esc</kbd> Close settings / leave full screen</span>
             <span><kbd>S</kbd> Open settings</span>
           </div>`
        )}
        ${section(
          'Reset',
          '<button class="cust-pill settings-danger" data-action="reset">Reset all settings</button>',
          'Puts every display and lyrics option back to its default.'
        )}`;
    }

    this.root.innerHTML = `
      <div class="settings-card liquid-glass" role="dialog" aria-label="Settings">
        <div class="settings-head">
          <div class="settings-title">Settings</div>
          <button class="cust-close" data-action="close" title="Close (Esc)">✕</button>
        </div>
        <div class="settings-tabs">
          ${TABS.map(
            ([id, label]) =>
              `<button class="settings-tab ${this.tab === id ? 'active' : ''}" data-tab="${id}">${label}</button>`
          ).join('')}
        </div>
        <div class="settings-body">${body}</div>
      </div>`;
  }
}

function escapeHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
