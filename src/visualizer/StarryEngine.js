import * as THREE from 'three';
import { favouredPatterns, hashString, makeRng, pickShape } from './constellations.js';

export const EFFECTS = ['Starry', 'Fisheye', 'Kinetic', 'Halo', 'Terminal', 'Karaoke', 'Scroll', 'Poster', 'Zoom'];

export const BACKGROUNDS = [
  { id: 'black', label: 'Black', isLight: false },
  { id: 'white', label: 'White', isLight: true },
  { id: 'cosmos', label: 'Cosmos', isLight: false },
  { id: 'album', label: 'Album Art', isLight: false },
];

export const ALIGNS = [
  { id: 'auto', label: 'Auto' },
  { id: 'center', label: 'Center' },
  { id: 'spread', label: 'Spread' },
  { id: 'wave', label: 'Wave' },
];

export const FONTS = [
  { id: 'auto', label: 'Auto', family: '"Segoe UI Variable Display", "Segoe UI", "Nirmala UI", system-ui, sans-serif' },
  { id: 'sans', label: 'Sans', family: '"Segoe UI Variable Display", "Segoe UI", "Nirmala UI", system-ui, sans-serif' },
  { id: 'bold', label: 'Bold', family: '"Bahnschrift", "Segoe UI Black", "Nirmala UI", sans-serif' },
  { id: 'serif', label: 'Serif', family: 'Georgia, Cambria, "Times New Roman", "Nirmala UI", serif' },
  { id: 'mono', label: 'Mono', family: '"Cascadia Code", Consolas, "Nirmala UI", monospace' },
  { id: 'retro', label: 'Retro', family: '"Consolas", "Lucida Console", "Courier New", "Nirmala UI", monospace' },
  { id: 'rounded', label: 'Clean', family: '"Trebuchet MS", "Segoe UI", "Nirmala UI", sans-serif' },
];

export const COLORS = [
  { id: 'auto', label: 'Auto', hex: '#8bb4ff' },
  { id: 'starlit', label: 'Starlit', hex: '#8bb4ff' },
  { id: 'white', label: 'White', hex: '#f4f8ff' },
  { id: 'gold', label: 'Gold', hex: '#ffd48a' },
  { id: 'rose', label: 'Rose', hex: '#ff9ec7' },
  { id: 'mint', label: 'Mint', hex: '#7cf2c9' },
  { id: 'green', label: 'Terminal', hex: '#4dff91' },
  { id: 'ink', label: 'Ink', hex: '#141926' },
];

// Zoom entry moves: where words start (x/y in fractions of half the screen, s = start scale,
// r = rotation) and where the previous line gets pushed to when this one comes in.
const ZOOM_FROM = {
  left: { x: -1, y: 0, s: 0.9, r: -6 },
  right: { x: 1, y: 0, s: 0.9, r: 6 },
  top: { x: 0, y: -1, s: 1.1, r: 0 },
  bottom: { x: 0, y: 1, s: 1.1, r: 0 },
  bottomL: { x: -0.8, y: 0.7, s: 0.85, r: -10 },
  topR: { x: 0.8, y: -0.7, s: 0.85, r: 10 },
  tiltL: { x: -0.45, y: 0.15, s: 0.4, r: -18, z: 1 },
  tiltR: { x: 0.45, y: -0.15, s: 0.4, r: 18, z: 1 },
  depth: { x: 0, y: 0, s: 0.2, r: 0, z: 1 },
  slam: { x: 0, y: 0, s: 3.2, r: 0, z: 1 },
};
const ZOOM_EXIT = {
  left: { x: 1, y: 0, s: 0.9, r: 4 },
  right: { x: -1, y: 0, s: 0.9, r: -4 },
  top: { x: 0, y: 1, s: 0.9, r: 0 },
  bottom: { x: 0, y: -1, s: 0.9, r: 0 },
  bottomL: { x: 0.8, y: -0.7, s: 0.85, r: 8 },
  topR: { x: -0.8, y: 0.7, s: 0.85, r: -8 },
  tiltL: { x: 0.5, y: -0.2, s: 1.8, r: 10 },
  tiltR: { x: -0.5, y: 0.2, s: 1.8, r: -10 },
  depth: { x: 0, y: 0, s: 3, r: 0 },
  slam: { x: 0, y: 0, s: 0.3, r: 0 },
};

export const STARRY_SHAPES = [
  { id: 'mix', label: 'Mix' },
  { id: 'real', label: 'Real' },
  { id: 'random', label: 'Random' },
  { id: 'patterns', label: 'Shapes' },
];

export const SCRIPTS = [
  { id: 'roman', label: 'Hinglish' },
  { id: 'native', label: 'Native' },
];

export const BLOOMS = [
  { id: 'off', label: 'Off', blur: 0 },
  { id: 'subtle', label: 'Subtle', blur: 8 },
  { id: 'soft', label: 'Soft', blur: 16 },
];

export const STAR_LEVELS = [
  { id: 'off', label: 'Off', count: 0 },
  { id: 'subtle', label: 'Subtle', count: 380 },
  { id: 'dense', label: 'Dense', count: 1000 },
];

const STAR_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uTravel;
  uniform float uBass;
  uniform float uPixelRatio;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    p.z = mod(p.z + uTravel + 90.0, 100.0) - 90.0;
    float twinkle = 0.62 + 0.38 * sin(uTime * 1.6 + aPhase);
    float depthFade = smoothstep(-90.0, -55.0, p.z) * smoothstep(10.0, 2.0, p.z);
    vAlpha = twinkle * depthFade * (0.55 + uBass * 0.45);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = aSize * (1.0 + uBass * 0.4) * clamp(90.0 / max(4.0, -mv.z), 0.6, 8.0) * uPixelRatio;
    gl_Position = projectionMatrix * mv;
  }
`;

const STAR_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    float d = length(p) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 9.0);
    gl_FragColor = vec4(uColor, core * vAlpha);
  }
`;

const FISHEYE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FISHEYE_FRAG = /* glsl */ `
  uniform sampler2D uTexture;
  uniform float uFisheye;
  uniform float uZoom;
  uniform float uChromatic;
  uniform float uBass;
  uniform float uAspect;
  varying vec2 vUv;

  vec2 barrel(vec2 uv, float k, float zoomAmt) {
    vec2 c = uv - 0.5;
    vec2 ac = vec2(c.x * uAspect, c.y);
    float r2 = dot(ac, ac);
    float scale = (1.0 - zoomAmt) / (1.0 + k * r2);
    return c * scale + 0.5;
  }

  void main() {
    float k = uFisheye * (1.0 + uBass * 0.22);
    float z = uZoom + uBass * 0.025;
    float ch = uChromatic * (0.5 + uBass * 0.6);

    vec2 uvR = barrel(vUv, k - ch * 7.0, z);
    vec2 uvG = barrel(vUv, k, z);
    vec2 uvB = barrel(vUv, k + ch * 7.0, z);

    float inBounds =
      step(0.0, uvG.x) * step(uvG.x, 1.0) *
      step(0.0, uvG.y) * step(uvG.y, 1.0);

    vec4 rS = texture2D(uTexture, clamp(uvR, 0.0, 1.0));
    vec4 gS = texture2D(uTexture, clamp(uvG, 0.0, 1.0));
    vec4 bS = texture2D(uTexture, clamp(uvB, 0.0, 1.0));

    float a = gS.a * inBounds;
    if (a < 0.005) discard;
    gl_FragColor = vec4(rS.r, gS.g, bS.b, a);
  }
`;

const CODE_SNIPPETS = [
  'wasapi::loopback_read(&mut pcm_frame, 2048);',
  'fft::hann_window(&pcm_frame) -> spectrum[0..1024];',
  'smtc::session.GetTimelineProperties() => synced;',
  'constellation::link(node[i - 1], node[i], alpha);',
  'shader::uniform("u_bass", energy.bass.clamp(0.0, 1.0));',
  'lrclib::resolve_cue(track_id, pos_sec + offset);',
  'crt::scanline_pass(scan_alpha = 0.08);',
  'particle_field::integrate(dt, vel_z * beat_boost);',
];

// Largest on-screen size of a Starry word; words are only ever scaled down from this.
const STARRY_BASE_PX = 38;

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbaStr(rgb, a) {
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

function seededFloat(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function easeOutQuint(t) {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 5);
}

function easeInCubic(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * c;
}

function easeOutCubic(t) {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function setTextIfChanged(el, value) {
  if (el._v !== value) {
    el._v = value;
    el.textContent = value;
  }
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
  return el;
}

export class StarryEngine {
  constructor(glCanvas, fxSvg, lyricStage, edgeGlowEl) {
    this.glCanvas = glCanvas;
    this.fxSvg = fxSvg;
    this.stage = lyricStage;
    this.edgeGlowEl = edgeGlowEl;

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));

    this.effect = 'Starry';
    this.background = 'black';
    this.align = 'auto';
    this.fontPreset = FONTS[0];
    this.autoFontId = 'sans';
    this.colorPreset = COLORS[0];
    this.autoAccentHex = '#8bb4ff';
    this.bloom = BLOOMS[1];
    this.starLevel = STAR_LEVELS[1];
    this.edgePulse = true;
    this.lockView = false;
    this.starryShapes = 'mix';

    this.albumImg = null;
    this.albumDataUrl = '';
    this.starTravel = 0;

    // Starry DOM/SVG state
    this.lastCueIndex = -99;
    this.constellations = [];
    this.songSeed = 0;
    this.songPatterns = favouredPatterns(0);
    this.lastPattern = '';
    this.reticle = { x: 0.5, y: 0.5, initialized: false };
    this.reticleGroup = null;

    // Mode DOM caches to avoid rebuilding DOM needlessly
    this.activeDomMode = '';
    this.lastKineticCue = -99;
    this.kineticNodes = [];
    this.lastHaloKey = '';
    this.lastTermCue = -99;
    this.terminalLines = [];
    this.lastTermTick = 0;

    // Fisheye state
    this.smoothLineIndex = -1;
    this.fishDrawKey = '';

    // Halo: disc position is cached; reading layout every frame forced a synchronous reflow.
    this.haloRect = null;
    this.haloLyricKey = '';

    // Karaoke / Scroll / Poster state
    this.lastKaraokeCue = -99;
    this.karaokeNodes = [];
    this.scrollCues = null;
    this.scrollNodes = [];
    this.scrollFocus = -99;
    this.scrollTarget = 0;
    this.scrollY = null;
    this.scrollLayoutDirty = false;
    this.lastPosterCue = -99;
    this.posterNodes = [];
    this.lastZoomCue = -99;
    this.zoomCur = null;
    this.zoomOld = [];
    this.zoomRefit = false;

    // Animation pace relative to 120 BPM: >1 for slower songs (gentler), <1 for faster (snappier).
    this.tempoScale = 1;

    this._initWebGL();
    this.resize(this.width, this.height);
  }

  _initWebGL() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.glCanvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(this.dpr);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, this.width / this.height, 0.1, 200);
    this.camera.position.set(0, 0, 18);

    const maxStars = 1000;
    const pos = new Float32Array(maxStars * 3);
    const sizes = new Float32Array(maxStars);
    const phases = new Float32Array(maxStars);
    for (let i = 0; i < maxStars; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 110;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 68;
      pos[i * 3 + 2] = -90 + Math.random() * 100;
      sizes[i] = 1.0 + Math.random() * 1.8;
      phases[i] = Math.random() * Math.PI * 2;
    }

    this.starGeom = new THREE.BufferGeometry();
    this.starGeom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starGeom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.starGeom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    this.starGeom.setDrawRange(0, this.starLevel.count);

    this.starUniforms = {
      uTime: { value: 0 },
      uTravel: { value: 0 },
      uBass: { value: 0 },
      uPixelRatio: { value: this.dpr },
      uColor: { value: new THREE.Color('#c8ddff') },
    };

    const starMat = new THREE.ShaderMaterial({
      uniforms: this.starUniforms,
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.starPoints = new THREE.Points(this.starGeom, starMat);
    this.scene.add(this.starPoints);

    // Fisheye lyric plane. Sized to the real window * DPR on first use (see _ensureFishCanvas)
    // instead of a fixed 1440x810, which was upscaled and blurry on large / high-DPI screens.
    this.fishCanvas = document.createElement('canvas');
    this.fishCanvas.width = 2;
    this.fishCanvas.height = 2;
    this.fishCtx = this.fishCanvas.getContext('2d');
    this.fishTexture = new THREE.CanvasTexture(this.fishCanvas);
    this.fishTexture.minFilter = THREE.LinearFilter;
    this.fishTexture.magFilter = THREE.LinearFilter;
    this.fishTexture.generateMipmaps = false;

    this.fishUniforms = {
      uTexture: { value: this.fishTexture },
      uFisheye: { value: 0.34 },
      uZoom: { value: 0.08 },
      uChromatic: { value: 0.004 },
      uBass: { value: 0 },
      uAspect: { value: this.width / this.height },
    };
    const fishMat = new THREE.ShaderMaterial({
      uniforms: this.fishUniforms,
      vertexShader: FISHEYE_VERT,
      fragmentShader: FISHEYE_FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.fishMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fishMat);
    this.fishMesh.position.set(0, 0, 2);
    this.fishMesh.visible = false;
    this.scene.add(this.fishMesh);
  }

  resize(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));

    this.fxSvg.setAttribute('viewBox', `0 0 ${this.width} ${this.height}`);

    const aspect = this.width / this.height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height);

    const dist = this.camera.position.z - this.fishMesh.position.z;
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const ph = 2 * Math.tan(vFov / 2) * dist;
    this.fishMesh.scale.set(ph * aspect, ph, 1);
    this.fishUniforms.uAspect.value = aspect;
    this.starUniforms.uPixelRatio.value = this.dpr;
    this.haloRect = null;
    this.fishDrawKey = '';
    this.scrollLayoutDirty = true; // line wrapping changes with width
    this.zoomRefit = true;
  }

  _ensureFishCanvas() {
    // Cap the long side at 3840 so a texture upload stays reasonable on huge displays.
    const scale = Math.min(this.dpr, 3840 / this.width);
    const w = Math.max(2, Math.round(this.width * scale));
    const h = Math.max(2, Math.round(this.height * scale));
    if (this.fishCanvas.width !== w || this.fishCanvas.height !== h) {
      this.fishCanvas.width = w;
      this.fishCanvas.height = h;
      this.fishTexture.dispose(); // reallocate the GPU texture at the new size
      this.fishDrawKey = '';
    }
  }

  // Cache lives on the element, so a freshly mounted element always gets its first write.
  _setStyle(el, key, prop, value) {
    const cache = el._sc || (el._sc = {});
    if (cache[key] !== value) {
      cache[key] = value;
      if (prop.startsWith('--')) el.style.setProperty(prop, value);
      else el.style[prop] = value;
    }
  }

  applyConfig(cfg) {
    if (!cfg) return;
    const prevEffect = this.effect;
    const prevAlign = this.align;
    const prevScript = this.lyricScript;
    this.lyricScript = cfg.lyricScript || 'roman';
    const prevShapes = this.starryShapes;
    this.starryShapes = cfg.starryShapes || 'mix';
    this.effect = EFFECTS.includes(cfg.effect) ? cfg.effect : 'Starry';
    this.fishMesh.visible = this.effect === 'Fisheye';
    this.background = cfg.background || 'black';
    this.align = cfg.align || 'auto';
    this.fontPreset = FONTS.find((f) => f.id === cfg.font) || FONTS[0];
    this.colorPreset = COLORS.find((c) => c.id === cfg.color) || COLORS[0];
    this.bloom = BLOOMS.find((b) => b.id === cfg.bloom) || BLOOMS[1];
    this.starLevel = STAR_LEVELS.find((s) => s.id === cfg.stars) || STAR_LEVELS[1];
    this.starGeom.setDrawRange(0, this.starLevel.count);
    this.edgePulse = Boolean(cfg.edgePulse);
    this.lockView = Boolean(cfg.lockView);
    this.haloRect = null;
    this.fishDrawKey = '';
    this.scrollLayoutDirty = true; // a font change re-wraps lines
    this.zoomRefit = true;

    // The controls bar writes the preset's hex to --accent; for Auto it should be the colour
    // picked from the album art instead.
    if (this.colorPreset.id === 'auto') {
      document.documentElement.style.setProperty('--accent', this.autoAccentHex);
    }

    if (
      prevEffect !== this.effect ||
      prevAlign !== this.align ||
      prevScript !== this.lyricScript ||
      prevShapes !== this.starryShapes
    ) {
      this._clearLayers();
    }
  }

  _clearLayers() {
    this.stage.innerHTML = '';
    this.fxSvg.innerHTML = '';
    this.constellations = [];
    this.lastCueIndex = -99;
    this.reticleGroup = null;
    this.reticle.initialized = false;
    this.activeDomMode = '';
    this.lastKineticCue = -99;
    this.lastHaloKey = '';
    this.lastTermCue = -99;
    this.haloRect = null;
    this.haloLyricKey = '';
    this.lastKaraokeCue = -99;
    this.scrollCues = null;
    this.lastPosterCue = -99;
    this.lastZoomCue = -99;
    this.zoomCur = null;
    this.zoomOld = [];
  }

  resetLyricsMotion(trackTitle = '', trackArtist = '') {
    this.smoothLineIndex = -1;
    this.songSeed = hashString(`${trackTitle}::${trackArtist}`);
    this.songPatterns = favouredPatterns(this.songSeed);
    this.lastPattern = '';
    this._clearLayers();
    this._pickAutoFontForTrack(trackTitle, trackArtist);
  }

  _pickAutoFontForTrack(title, artist) {
    const combo = `${title} ${artist}`.toLowerCase();
    if (/(piano|acoustic|symphony|orchestra|lullaby|ballad|melancholy|lana|adele|billie|frank ocean)/.test(combo)) {
      this.autoFontId = 'serif';
    } else if (/(synth|cyber|remix|phonk|bass|trap|travis|playboi|kanye|daft|electronic|gesaffelstein)/.test(combo)) {
      this.autoFontId = 'bold';
    } else if (/(lofi|chill|code|bit|retro|arcade)/.test(combo)) {
      this.autoFontId = 'mono';
    } else {
      this.autoFontId = 'sans';
    }
  }

  _getEffectiveFont() {
    if (this.fontPreset.id === 'auto') {
      return FONTS.find((f) => f.id === this.autoFontId) || FONTS[1];
    }
    return this.fontPreset;
  }

  setAlbumImage(imgElement, dataUrl = '') {
    this.albumImg = imgElement && imgElement.naturalWidth ? imgElement : null;
    this.albumDataUrl = dataUrl || (this.albumImg ? this.albumImg.src : '');
    if (!this.albumImg) {
      this.autoAccentHex = '#8bb4ff';
      return;
    }
    try {
      const c = document.createElement('canvas');
      c.width = 12;
      c.height = 12;
      const ctx = c.getContext('2d');
      ctx.drawImage(this.albumImg, 0, 0, 12, 12);
      const data = ctx.getImageData(0, 0, 12, 12).data;
      let bestSat = -1;
      let bestRgb = [139, 180, 255];
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const l = (max + min) / 510;
        const sat = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
        if (l > 0.2 && l < 0.86 && sat > bestSat) {
          bestSat = sat;
          bestRgb = [Math.min(255, r + 48), Math.min(255, g + 48), Math.min(255, b + 48)];
        }
      }
      this.autoAccentHex = `#${bestRgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      if (this.colorPreset.id === 'auto') {
        document.documentElement.style.setProperty('--accent', this.autoAccentHex);
      }
    } catch {}
  }

  _getActivePalette() {
    const isLight = this.background === 'white';
    let accentHex = this.colorPreset.id === 'auto' ? this.autoAccentHex : this.colorPreset.hex;

    if (isLight && (accentHex.toLowerCase() === '#f4f8ff' || accentHex.toLowerCase() === '#ffffff')) {
      accentHex = '#2563eb';
    }
    if (!isLight && accentHex.toLowerCase() === '#141926') {
      accentHex = '#8bb4ff';
    }

    const accentRgb = hexToRgb(accentHex);
    const primaryTextHex = isLight ? '#121726' : accentHex;
    const primaryRgb = hexToRgb(primaryTextHex);
    const secondaryRgb = isLight ? { r: 64, g: 76, b: 102 } : { r: 210, g: 222, b: 248 };

    return { isLight, accentHex, accentRgb, primaryTextHex, primaryRgb, secondaryRgb };
  }

  update(dt, elapsed, audio, lyricState) {
    const palette = this._getActivePalette();
    const font = this._getEffectiveFont();

    const beat = lyricState.beatPeriod || 0.5;
    // Lines that follow each other quickly (rap, fast verses) get proportionally quicker
    // entrances and exits, so the animation never eats into the next line's time.
    const gap = lyricState.lineGap > 0 ? lyricState.lineGap : 4;
    const pace = Math.max(0.35, Math.min(1, gap / 2.8));
    this.tempoScale = Math.max(0.7, Math.min(1.5, beat / 0.5)) * pace;
    this.beatPeriod = beat;
    // CSS transitions use this too; rounded so it only changes when the tempo really does.
    this._setStyle(this.stage, 'beat', '--beat', `${(Math.round(beat * pace * 20) / 20).toFixed(2)}s`);

    // Update GPU background stars / Fisheye shader
    const renderGL = this.starLevel.count > 0 || this.effect === 'Fisheye';
    if (renderGL) {
      this.starTravel += dt * (1.8 + audio.bass * 5.0 + audio.beat * 3.5);
      this.starUniforms.uTime.value = elapsed;
      this.starUniforms.uTravel.value = this.starTravel;
      this.starUniforms.uBass.value = audio.bass;
      this.starUniforms.uColor.value.set(palette.isLight ? '#4f6491' : palette.accentHex);

      if (this.effect === 'Fisheye') {
        this.fishUniforms.uBass.value = audio.bass;
        this._renderFisheyeTexture(dt, audio, lyricState, palette, font);
      }
      this.renderer.render(this.scene, this.camera);
    } else {
      this.renderer.clear();
    }

    // CSS Edge Glow
    // Color changes repaint the whole inset shadow, so only write it when it changes;
    // opacity alone is cheap (compositor-only).
    if (this.edgePulse) {
      const edgeOp = 0.25 + audio.bass * 0.55 + audio.beat * 0.2;
      this._setStyle(this.edgeGlowEl, 'edgeColor', '--edge-color', palette.accentHex);
      this._setStyle(this.edgeGlowEl, 'edgeOp', '--edge-opacity', Math.min(1, edgeOp).toFixed(2));
    } else {
      this._setStyle(this.edgeGlowEl, 'edgeOp', '--edge-opacity', '0');
    }

    this._setStyle(this.stage, 'stageFont', 'fontFamily', font.family);
    this._setStyle(this.stage, 'stageColor', 'color', palette.primaryTextHex);

    switch (this.effect) {
      case 'Starry':
        this._updateStarryDom(dt, elapsed, audio, lyricState, palette);
        break;
      case 'Fisheye':
        if (this.activeDomMode !== 'Fisheye') {
          this.stage.innerHTML = '';
          this.fxSvg.innerHTML = '';
          this.activeDomMode = 'Fisheye';
        }
        break;
      case 'Kinetic':
        this._updateKineticDom(elapsed, audio, lyricState, palette);
        break;
      case 'Halo':
        this._updateHaloDom(elapsed, audio, lyricState, palette);
        break;
      case 'Terminal':
        this._updateTerminalDom(elapsed, audio, lyricState, palette);
        break;
      case 'Karaoke':
        this._updateKaraokeDom(audio, lyricState, palette);
        break;
      case 'Scroll':
        this._updateScrollDom(dt, lyricState, palette);
        break;
      case 'Poster':
        this._updatePosterDom(audio, lyricState, palette);
        break;
      case 'Zoom':
        this._updateZoomDom(elapsed, audio, lyricState, palette);
        break;
      default:
        break;
    }
  }

  _buildConstellationLayout(cueIndex, text, audio) {
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length === 0) return null;
    const n = words.length;
    const W = this.width;
    const H = this.height;

    const shape = pickShape({
      n,
      songSeed: this.songSeed,
      cueIndex,
      energy: audio.rms * 0.6 + audio.bass * 0.4,
      align: this.align,
      lastPattern: this.lastPattern,
      favoured: this.songPatterns,
      shapes: this.starryShapes,
    });
    const { name, points, aspect, offsetSeed, figure } = shape;
    this.lastPattern = name;

    // Rough label widths at the size unfocused words are shown (~24px font).
    const labelW = words.map((w) => w.length * 13 + 26);
    const labelH = 34;

    // Box sized to the text, placed with a seeded offset so lines don't all sit dead centre.
    const rng = makeRng(Math.floor((offsetSeed ?? 0.5) * 1e9));
    let halfW;
    let halfH;
    if (figure) {
      // Constellations keep their real proportions and get more sky.
      const maxH = H * (this.lockView ? 0.17 : 0.27);
      halfW = Math.min(W * 0.34, maxH / Math.max(0.35, figure.ratio));
      halfW = Math.max(halfW, Math.min(W * 0.34, labelW.reduce((a, b) => a + b, 0) * 0.3));
      halfH = Math.min(maxH, halfW * figure.ratio);
    } else {
      halfW = Math.min(W * 0.4, Math.max(W * 0.12, labelW.reduce((a, b) => a + b, 0) * 0.42));
      halfH = Math.min(H * (this.lockView ? 0.14 : 0.2), H * 0.13 * aspect + n * 4);
    }
    const minY = H * (this.lockView ? 0.46 : 0.12);
    const maxY = H * (this.lockView ? 0.84 : 0.8);
    const cx = W * 0.5 + (rng() - 0.5) * Math.max(0, W - halfW * 2 - 160) * 0.5;
    const cyBase = this.lockView ? H * 0.64 : H * 0.46;
    const cy = cyBase + (rng() - 0.5) * H * (figure ? 0.06 : 0.12);

    const pts = points.map(([x, y]) => ({ x: cx + x * halfW, y: cy + y * halfH }));

    // Push stars apart until no two word labels (drawn under each star) overlap.
    for (let iter = 0; iter < 60; iter++) {
      let moved = false;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const ox = (labelW[i] + labelW[j]) / 2 - Math.abs(pts[i].x - pts[j].x);
          const oy = labelH - Math.abs(pts[i].y - pts[j].y);
          if (ox > 0 && oy > 0) {
            moved = true;
            // Separate along the axis that needs the smaller move.
            if (ox < oy * 1.5) {
              const d = (ox / 2 + 1) * (pts[i].x <= pts[j].x ? -1 : 1);
              pts[i].x += d;
              pts[j].x -= d;
            } else {
              const d = (oy / 2 + 1) * (pts[i].y <= pts[j].y ? -1 : 1);
              pts[i].y += d;
              pts[j].y -= d;
            }
          }
        }
      }
      for (let i = 0; i < n; i++) {
        pts[i].x = Math.max(labelW[i] / 2 + 24, Math.min(W - labelW[i] / 2 - 24, pts[i].x));
        pts[i].y = Math.max(minY, Math.min(maxY, pts[i].y));
      }
      if (!moved) break;
    }

    const nodes = pts.map((p, i) => ({ word: words[i], nx: p.x / W, ny: p.y / H }));

    // Figure: the stars without words, and the stick-figure edges in one index space where
    // 0..n-1 are the word stars and n.. are the wordless ones.
    let extras = [];
    let edges = null;
    let order = null;
    let title = '';
    if (figure) {
      const starToIdx = new Map(figure.wordStar.map((s, i) => [s, i]));
      figure.stars.forEach(([x, y], s) => {
        if (starToIdx.has(s)) return;
        starToIdx.set(s, n + extras.length);
        extras.push({
          nx: Math.max(0.02, Math.min(0.98, (cx + x * halfW) / W)),
          ny: Math.max(0.04, Math.min(0.96, (cy + y * halfH) / H)),
        });
      });
      edges = figure.edges.map(([a, b]) => [starToIdx.get(a), starToIdx.get(b)]);
      order = [];
      starToIdx.forEach((idx, s) => {
        order[idx] = figure.order[s];
      });
      title = figure.title;
    }

    const all = [...nodes, ...extras];
    const ccx = all.reduce((a, p) => a + p.nx, 0) / all.length;
    const ccy = all.reduce((a, p) => a + p.ny, 0) / all.length;
    const bottom = Math.max(...all.map((p) => p.ny));

    return {
      cueIndex,
      nodes,
      extras,
      edges,
      order,
      title,
      // Below the lowest star's word label, which grows to ~45px when it's the focused word.
      titleNy: Math.min(0.95, bottom + 82 / H),
      pattern: name,
      center: { nx: ccx, ny: ccy },
      // Slow drift so the sky never sits completely still.
      drift: { x: (rng() - 0.5) * 14, y: (rng() - 0.5) * 8 },
      age: 0,
      opacity: 1.0,
      appear: 0.0,
      isCurrent: true,
      wordFocusSmooth: 0.0,
      domGroup: null,
      svgGroup: null,
      lines: [],
      stars: [],
      extraStars: [],
      wordEls: [],
      titleEl: null,
    };
  }

  _mountStarryLayer(c) {
    // SVG group for crisp lines & star vertices
    const svgG = svgEl('g');
    const lines = [];
    const lineCount = c.edges ? c.edges.length : c.nodes.length - 1;
    for (let i = 0; i < lineCount; i++) {
      const line = svgEl('line', { 'stroke-linecap': 'round' });
      svgG.appendChild(line);
      lines.push(line);
    }
    const extraStars = c.extras.map(() => {
      const poly = svgEl('polygon');
      svgG.appendChild(poly);
      return poly;
    });

    const stars = c.nodes.map(() => {
      const poly = svgEl('polygon');
      svgG.appendChild(poly);
      return poly;
    });
    if (this.reticleGroup && this.reticleGroup.parentNode === this.fxSvg) {
      this.fxSvg.insertBefore(svgG, this.reticleGroup);
    } else {
      this.fxSvg.appendChild(svgG);
    }

    // DOM group for DirectWrite razor-sharp words
    const domG = document.createElement('div');
    domG.style.position = 'absolute';
    domG.style.inset = '0';

    const wordEls = c.nodes.map((n) => {
      const span = document.createElement('span');
      span.className = 'starry-word';
      span.textContent = n.word;
      span.style.fontSize = `${STARRY_BASE_PX}px`;
      span._st = {};
      domG.appendChild(span);
      return span;
    });
    if (c.title) {
      const t = document.createElement('span');
      t.className = 'starry-title';
      t.textContent = c.title;
      domG.appendChild(t);
      c.titleEl = t;
    }
    this.stage.appendChild(domG);

    c.extraStars = extraStars;
    c.svgGroup = svgG;
    c.domGroup = domG;
    c.lines = lines;
    c.stars = stars;
    c.wordEls = wordEls;
  }

  _ensureReticle() {
    if (this.reticleGroup && this.fxSvg.contains(this.reticleGroup)) return;
    const g = svgEl('g');
    const ring = svgEl('circle', { cx: 0, cy: 0, r: 15, fill: 'none', 'stroke-width': '1.35' });
    const t1 = svgEl('line', { x1: -19, y1: 0, x2: -11, y2: 0, 'stroke-width': '1.35' });
    const t2 = svgEl('line', { x1: 11, y1: 0, x2: 19, y2: 0, 'stroke-width': '1.35' });
    const t3 = svgEl('line', { x1: 0, y1: -19, x2: 0, y2: -11, 'stroke-width': '1.35' });
    const t4 = svgEl('line', { x1: 0, y1: 11, x2: 0, y2: 19, 'stroke-width': '1.35' });
    g.append(ring, t1, t2, t3, t4);
    this.fxSvg.appendChild(g);
    this.reticleGroup = g;
  }

  _updateStarryDom(dt, elapsed, audio, lyricState, palette) {
    if (this.activeDomMode !== 'Starry') {
      this._clearLayers();
      this.activeDomMode = 'Starry';
    }

    const { cues, activeIndex, activeWord = 0, trackTitle, trackArtist, status } = lyricState;
    if (!cues || cues.length === 0 || activeIndex < 0) {
      this.fxSvg.innerHTML = '';
      this.reticleGroup = null;
      this.constellations = [];
      this.lastCueIndex = -99;
      this._renderEmptyDom(trackTitle, trackArtist, status, palette);
      return;
    }

    // Clear empty message if transitioning into active lyrics
    const emptyEl = this.stage.querySelector('.empty-stage');
    if (emptyEl) emptyEl.remove();

    const hasCurrent = this.constellations.some((c) => c.isCurrent);
    if (activeIndex !== this.lastCueIndex || (!hasCurrent && !cues[activeIndex]?.isInstrumental)) {
      this.lastCueIndex = activeIndex;
      for (const prev of this.constellations) {
        prev.isCurrent = false;
      }
      const cue = cues[activeIndex];
      if (cue && !cue.isInstrumental) {
        const built = this._buildConstellationLayout(activeIndex, cue.text, audio);
        if (built) {
          this._mountStarryLayer(built);
          this.constellations.push(built);
          while (this.constellations.length > 3) {
            const old = this.constellations.shift();
            old.svgGroup?.remove();
            old.domGroup?.remove();
          }
        }
      }
    }

    // Smooth fade out for older constellations
    for (let i = this.constellations.length - 1; i >= 0; i--) {
      const c = this.constellations[i];
      if (!c.isCurrent) {
        // ~0.6 s fade at 120 BPM, scaled with the song's tempo
        c.opacity -= (dt * 1.6) / this.tempoScale;
        if (c.opacity <= 0.01) {
          c.svgGroup?.remove();
          c.domGroup?.remove();
          this.constellations.splice(i, 1);
        }
      }
    }

    if (this.constellations.length === 0) return;

    this._ensureReticle();
    const glowPx = this.bloom.id === 'off' ? 0 : this.bloom.id === 'subtle' ? 8 : 16;

    for (const c of this.constellations) {
      const isCurrent = c.isCurrent;
      // Ease new lines in rather than popping them on.
      c.appear = Math.min(1, c.appear + (dt * 6) / this.tempoScale);
      const layerAlpha = c.opacity * easeOutCubic(c.appear) * (isCurrent ? 1.0 : 0.32);

      // Gentle drift plus a slight bass "breath" around the constellation's centre.
      c.age += dt;
      const ccx = c.center.nx * this.width + c.drift.x * c.age;
      const ccy = c.center.ny * this.height + c.drift.y * c.age;
      const breathe = 1 + audio.bass * 0.025;
      const place = (n) => ({
        x: Math.round(ccx + (n.nx * this.width - c.center.nx * this.width) * breathe),
        y: Math.round(ccy + (n.ny * this.height - c.center.ny * this.height) * breathe),
      });
      const pts = c.nodes.map(place);
      const allPts = c.extras.length ? pts.concat(c.extras.map(place)) : pts;

      // Jump to the word being sung (snapped to the music's attacks in main.js) with a quick
      // ease, rather than gliding at a constant speed through the line.
      const targetFocus = isCurrent ? Math.max(0, Math.min(pts.length - 1, activeWord)) : pts.length - 1;
      c.wordFocusSmooth += (targetFocus - c.wordFocusSmooth) * (1 - Math.exp(-dt * 16));

      // Current word fully shown, the next one faintly previewed.
      const revealSpan = isCurrent ? Math.min(pts.length, c.wordFocusSmooth + 0.55) : pts.length;

      // 1. Update SVG constellation lines (star-to-star). Figures draw their own stick-figure
      // edges, each growing from the star revealed first toward the other.
      c.lines.forEach((line, idx) => {
        let p0;
        let p1;
        let segProgress;
        if (c.edges) {
          let [a, b] = c.edges[idx];
          if (c.order[a] > c.order[b]) [a, b] = [b, a];
          p0 = allPts[a];
          p1 = allPts[b];
          const lo = c.order[a];
          const hi = c.order[b];
          segProgress = isCurrent
            ? Math.max(0, Math.min(1, (revealSpan - lo - 0.1) / Math.max(0.3, hi - lo + 0.25)))
            : 1;
        } else {
          p0 = pts[idx];
          p1 = pts[idx + 1];
          segProgress = isCurrent ? Math.max(0, Math.min(1, revealSpan - (idx + 0.35))) : 1;
        }
        if (segProgress <= 0.01) {
          line.setAttribute('opacity', '0');
          return;
        }
        const x2 = p0.x + (p1.x - p0.x) * segProgress;
        const y2 = p0.y + (p1.y - p0.y) * segProgress;
        line.setAttribute('x1', p0.x);
        line.setAttribute('y1', p0.y);
        line.setAttribute('x2', x2.toFixed(1));
        line.setAttribute('y2', y2.toFixed(1));
        line.setAttribute('stroke', rgbaStr(palette.accentRgb, (isCurrent ? 0.52 + audio.mid * 0.22 : 0.35) * layerAlpha));
        line.setAttribute('stroke-width', isCurrent ? '1.3' : '0.9');
        line.setAttribute('opacity', '1');
      });

      // 2. Reticle position gliding along star centers
      if (isCurrent && pts.length > 0) {
        const fIdx = Math.max(0, Math.min(pts.length - 1, c.wordFocusSmooth));
        const i0 = Math.floor(fIdx);
        const i1 = Math.min(pts.length - 1, i0 + 1);
        const frac = fIdx - i0;
        const tx = pts[i0].x + (pts[i1].x - pts[i0].x) * frac;
        const ty = pts[i0].y + (pts[i1].y - pts[i0].y) * frac;

        if (!this.reticle.initialized) {
          this.reticle.x = tx;
          this.reticle.y = ty;
          this.reticle.initialized = true;
        } else {
          const k = 1 - Math.exp(-dt * 24);
          this.reticle.x += (tx - this.reticle.x) * k;
          this.reticle.y += (ty - this.reticle.y) * k;
        }

        const scaleR = 1 + audio.bass * 0.24;
        this.reticleGroup.setAttribute(
          'transform',
          `translate(${this.reticle.x.toFixed(1)}, ${this.reticle.y.toFixed(1)}) scale(${scaleR.toFixed(3)})`
        );
        this.reticleGroup.setAttribute('stroke', rgbaStr(palette.accentRgb, 0.78));
      }

      // Wordless stars of a figure: small, appear as the words around them are sung.
      c.extraStars.forEach((starEl, j) => {
        const p = allPts[pts.length + j];
        const vis = isCurrent ? easeOutCubic(revealSpan - c.order[pts.length + j] + 0.6) : 1;
        if (vis <= 0.02) {
          starEl.setAttribute('opacity', '0');
          return;
        }
        const s = 2.8 * vis;
        const inner = s * 0.28;
        starEl.setAttribute(
          'points',
          `${p.x},${p.y - s} ${p.x + inner},${p.y - inner} ${p.x + s},${p.y} ${p.x + inner},${p.y + inner} ` +
            `${p.x},${p.y + s} ${p.x - inner},${p.y + inner} ${p.x - s},${p.y} ${p.x - inner},${p.y - inner}`
        );
        starEl.setAttribute('fill', rgbaStr(palette.accentRgb, 0.55 * layerAlpha * vis));
        starEl.setAttribute('opacity', '1');
      });

      // Constellation name, faint, under the figure.
      if (c.titleEl) {
        const st = c.titleEl._st || (c.titleEl._st = {});
        const tf = `translate(${Math.round(ccx)}px, ${Math.round(c.titleNy * this.height + c.drift.y * c.age)}px) translateX(-50%)`;
        if (st.tf !== tf) c.titleEl.style.transform = st.tf = tf;
        const op = (0.5 * layerAlpha * easeOutCubic(c.age * 1.5)).toFixed(3);
        if (st.op !== op) c.titleEl.style.opacity = st.op = op;
        const color = rgbaStr(palette.accentRgb, 1);
        if (st.color !== color) c.titleEl.style.color = st.color = color;
      }

      // 3. Update star vertices & DirectWrite crisp DOM word elements
      pts.forEach((pt, idx) => {
        const vis = isCurrent ? (idx === 0 ? 1 : easeOutCubic(revealSpan - idx + 0.6)) : 1.0;
        const starEl = c.stars[idx];
        const wordEl = c.wordEls[idx];

        if (vis <= 0.02) {
          starEl.setAttribute('opacity', '0');
          wordEl.style.opacity = '0';
          return;
        }

        const distFocus = isCurrent ? Math.abs(idx - c.wordFocusSmooth) : 9;
        const focusWeight = isCurrent ? Math.max(0, 1 - distFocus * 0.85) : 0;
        const isPast = isCurrent && idx < Math.floor(c.wordFocusSmooth + 0.15);

        const s = (3.8 + focusWeight * (3.6 + audio.bass * 2.2 + (audio.onset || 0) * 3.2)) * vis;
        const inner = s * 0.24;
        const pointsStr = [
          `${pt.x},${pt.y - s}`,
          `${pt.x + inner},${pt.y - inner}`,
          `${pt.x + s},${pt.y}`,
          `${pt.x + inner},${pt.y + inner}`,
          `${pt.x},${pt.y + s}`,
          `${pt.x - inner},${pt.y + inner}`,
          `${pt.x - s},${pt.y}`,
          `${pt.x - inner},${pt.y - inner}`,
        ].join(' ');
        starEl.setAttribute('points', pointsStr);
        starEl.setAttribute('fill', rgbaStr(palette.accentRgb, (0.48 + focusWeight * 0.5) * layerAlpha * vis));
        starEl.setAttribute('opacity', '1');

        const labelY = Math.round(pt.y + 18 + focusWeight * 4);
        // Text is laid out at STARRY_BASE_PX (the largest size it ever reaches) and only scaled
        // down, so it's never a bitmap stretched up. Weight stays fixed: switching 500<->700
        // every frame re-laid-out the text and made words visibly jump in width.
        const sizePx = 21 + focusWeight * (14.3 + audio.bass * 2.0);
        const scale = sizePx / STARRY_BASE_PX;
        const lit = focusWeight > 0.4;
        const st = wordEl._st;
        const color = lit ? palette.primaryTextHex : rgbaStr(palette.secondaryRgb, 0.9);
        if (st.color !== color) wordEl.style.color = st.color = color;
        const shadow = lit && glowPx > 0 ? `0 0 ${glowPx}px ${rgbaStr(palette.accentRgb, 0.4)}` : 'none';
        if (st.shadow !== shadow) wordEl.style.textShadow = st.shadow = shadow;
        const op = ((isPast ? 0.72 : 0.44 + focusWeight * 0.54) * layerAlpha * vis).toFixed(3);
        if (st.op !== op) wordEl.style.opacity = st.op = op;
        const tf = `translate(${pt.x}px, ${labelY}px) translateX(-50%) scale(${scale.toFixed(3)})`;
        if (st.tf !== tf) wordEl.style.transform = st.tf = tf;
      });
    }

  }

  _renderEmptyDom(trackTitle, trackArtist, status, palette) {
    let box = this.stage.querySelector('.empty-stage');
    if (!box) {
      this.stage.innerHTML = `
        <div class="empty-stage">
          <div class="empty-star">✦</div>
          <div class="empty-title"></div>
          <div class="empty-sub"></div>
        </div>
      `;
      box = this.stage.querySelector('.empty-stage');
    }
    const star = box.querySelector('.empty-star');
    const titleEl = box.querySelector('.empty-title');
    const subEl = box.querySelector('.empty-sub');

    star.style.color = palette.accentHex;
    titleEl.textContent = trackTitle || 'STARLIT';
    titleEl.style.color = palette.primaryTextHex;
    subEl.style.color = rgbaStr(palette.secondaryRgb, 0.75);
    const statusText = {
      searching: '• Finding lyrics…',
      instrumental: '• Instrumental',
      not_found: '• No lyrics found',
      error: '• Lyrics unavailable (offline?)',
    }[status] || '';
    subEl.textContent = trackTitle
      ? `${trackArtist || ''} ${statusText}`.trim()
      : 'Play a song in any music app to begin';
  }

  _updateKineticDom(elapsed, audio, lyricState, palette) {
    const { cues, activeIndex, lineProgress, trackTitle, trackArtist, status } = lyricState;
    if (this.activeDomMode !== 'Kinetic') {
      this.fxSvg.innerHTML = '';
      this.stage.innerHTML = `<div class="kinetic-wrap"><div class="kinetic-line"></div><div class="kinetic-next"></div></div>`;
      this.activeDomMode = 'Kinetic';
      this.lastKineticCue = -99;
    }

    if (!cues || cues.length === 0 || activeIndex < 0) {
      this._renderEmptyDom(trackTitle, trackArtist, status, palette);
      return;
    }

    const wrap = this.stage.querySelector('.kinetic-wrap');
    if (!wrap) {
      this.activeDomMode = '';
      return;
    }
    this._setStyle(wrap, 'kinPad', 'paddingTop', this.lockView ? '24vh' : '0');

    if (activeIndex !== this.lastKineticCue) {
      this.lastKineticCue = activeIndex;
      const lineEl = wrap.querySelector('.kinetic-line');
      const nextEl = wrap.querySelector('.kinetic-next');
      const words = cues[activeIndex].text.split(/\s+/).filter(Boolean);
      lineEl.innerHTML = '';
      this.kineticNodes = words.map((w) => {
        const s = document.createElement('span');
        s.className = 'kinetic-word';
        s.textContent = w;
        s.style.fontSize = 'clamp(28px, 4.2vw, 62px)';
        s.style.fontWeight = '700';
        lineEl.appendChild(s);
        return s;
      });
      nextEl.textContent = activeIndex + 1 < cues.length ? cues[activeIndex + 1].text : '';
      nextEl.style.color = rgbaStr(palette.secondaryRgb, 0.55);
    }

    const activePos = lyricState.activeWord ?? lineProgress * this.kineticNodes.length;
    const glowPx = this.bloom.id === 'off' ? 0 : this.bloom.id === 'subtle' ? 8 : 16;

    this.kineticNodes.forEach((node, idx) => {
      const dist = Math.abs(idx - activePos);
      const focus = Math.max(0, 1 - dist * 0.8);
      const driftY = Math.sin(elapsed * 2.4 + idx * 0.9) * (2.5 + audio.mid * 5);
      const scale = 1.0 + focus * (0.14 + audio.bass * 0.08);
      const isLit = idx <= activePos + 0.3;

      const st = node._st || (node._st = {});
      const color = isLit ? palette.primaryTextHex : rgbaStr(palette.secondaryRgb, 0.36);
      if (st.color !== color) node.style.color = st.color = color;
      const op = isLit ? '1' : '0.45';
      if (st.op !== op) node.style.opacity = st.op = op;
      const shadow = focus > 0.4 && glowPx > 0 ? `0 0 ${glowPx}px ${rgbaStr(palette.accentRgb, 0.5)}` : 'none';
      if (st.shadow !== shadow) node.style.textShadow = st.shadow = shadow;
      node.style.transform = `translate(0, ${driftY.toFixed(1)}px) scale(${scale.toFixed(3)})`;
    });
  }

  _updateHaloDom(elapsed, audio, lyricState, palette) {
    const { cues, activeIndex, trackTitle, trackArtist } = lyricState;
    if (this.activeDomMode !== 'Halo') {
      this.fxSvg.innerHTML = '';
      this.stage.innerHTML = `
        <div class="halo-wrap">
          <div class="halo-disc"><img id="halo-img" alt="" /><span id="halo-fallback">✦</span></div>
          <div class="halo-lyric"></div>
          <div class="halo-next"></div>
        </div>
      `;
      this.activeDomMode = 'Halo';
      this.lastHaloKey = '';
      this.haloLyricKey = '';
      this.haloRect = null;
    }

    const wrap = this.stage.querySelector('.halo-wrap');
    if (!wrap) return;
    this._setStyle(wrap, 'haloPad', 'paddingTop', this.lockView ? '20vh' : '0');

    const imgEl = wrap.querySelector('#halo-img');
    const fbEl = wrap.querySelector('#halo-fallback');
    const artKey = `${this.albumDataUrl ? this.albumDataUrl.length + this.albumDataUrl.slice(-32) : ''}|${palette.accentHex}`;
    if (artKey !== this.lastHaloKey) {
      this.lastHaloKey = artKey;
      if (this.albumDataUrl) {
        imgEl.src = this.albumDataUrl;
        imgEl.style.display = 'block';
        fbEl.style.display = 'none';
      } else {
        imgEl.removeAttribute('src');
        imgEl.style.display = 'none';
        fbEl.style.display = 'block';
        fbEl.style.color = palette.accentHex;
        fbEl.style.fontSize = '36px';
      }
    }

    // Lyric text is written before measuring: a different line length can move the disc.
    const lyricEl = wrap.querySelector('.halo-lyric');
    const nextEl = wrap.querySelector('.halo-next');
    const hasLyrics = cues && cues.length > 0 && activeIndex >= 0;
    const lyricText = hasLyrics ? cues[activeIndex].text : trackTitle || 'Starlit';
    const nextText = hasLyrics
      ? activeIndex + 1 < cues.length ? cues[activeIndex + 1].text : ''
      : trackArtist || 'Play a song in any music app';
    const lyricKey = `${lyricText}\u0000${nextText}\u0000${palette.primaryTextHex}`;
    if (lyricKey !== this.haloLyricKey) {
      this.haloLyricKey = lyricKey;
      lyricEl.textContent = lyricText;
      lyricEl.style.color = palette.primaryTextHex;
      nextEl.textContent = nextText;
      nextEl.style.color = rgbaStr(palette.secondaryRgb, 0.6);
      this.haloRect = null;
    }

    if (!this.haloRect) {
      // One layout read per lyric change / resize, instead of one forced reflow per frame.
      const r = wrap.querySelector('.halo-disc').getBoundingClientRect();
      this.haloRect = { cx: r.left + r.width * 0.5, cy: r.top + r.height * 0.5, r0: r.width * 0.5 + 10 };
    }
    const { cx, cy, r0 } = this.haloRect;

    // Draw crisp SVG 64-bar radial spectrum around disc
    if (this.fxSvg.childElementCount !== 64) {
      this.fxSvg.innerHTML = '';
      for (let i = 0; i < 64; i++) {
        this.fxSvg.appendChild(svgEl('line', { 'stroke-width': '2', 'stroke-linecap': 'round' }));
      }
    }
    const ticks = this.fxSvg.children;
    for (let i = 0; i < 64; i++) {
      const ang = (i / 64) * Math.PI * 2 + elapsed * 0.25;
      const wave =
        0.35 * audio.bass * (0.5 + 0.5 * Math.sin(i * 0.4 + elapsed * 4.0)) +
        0.35 * audio.mid * (0.5 + 0.5 * Math.cos(i * 0.7 - elapsed * 3.0)) +
        0.3 * audio.treble * (0.5 + 0.5 * Math.sin(i * 1.3 + elapsed * 6.0));
      const r1 = r0 + 6 + wave * 38;
      const line = ticks[i];
      line.setAttribute('x1', (cx + Math.cos(ang) * r0).toFixed(1));
      line.setAttribute('y1', (cy + Math.sin(ang) * r0).toFixed(1));
      line.setAttribute('x2', (cx + Math.cos(ang) * r1).toFixed(1));
      line.setAttribute('y2', (cy + Math.sin(ang) * r1).toFixed(1));
      line.setAttribute('stroke', rgbaStr(palette.accentRgb, 0.35 + wave * 0.65));
    }

  }

  _updateTerminalDom(elapsed, audio, lyricState, palette) {
    const { cues, activeIndex, lineProgress, trackTitle, trackArtist } = lyricState;
    if (this.activeDomMode !== 'Terminal') {
      this.fxSvg.innerHTML = '';
      this.stage.innerHTML = `
        <div class="terminal-wrap">
          <div class="terminal-header"></div>
          <div class="terminal-lyrics">
            <div class="terminal-prev"></div>
            <div class="terminal-active"></div>
            <div class="terminal-next"></div>
          </div>
          <div class="terminal-code"></div>
          <div class="terminal-scanlines"></div>
        </div>
      `;
      this.activeDomMode = 'Terminal';
    }

    const wrap = this.stage.querySelector('.terminal-wrap');
    if (!wrap) return;
    this._setStyle(wrap, 'termPad', 'paddingTop', this.lockView ? '24vh' : '7vh');

    const termHex = this.colorPreset.id === 'starlit' ? '#4dff91' : palette.primaryTextHex;
    this._setStyle(wrap, 'termColor', 'color', termHex);

    const barW = 16;
    const filled = Math.round(audio.rms * barW);
    const vu = `[${'|'.repeat(filled)}${'.'.repeat(barW - filled)}]`;
    setTextIfChanged(
      wrap.querySelector('.terminal-header'),
      `STARLIT_OS // ${trackTitle ? `${trackTitle.toUpperCase()} - ${trackArtist.toUpperCase()}` : 'IDLE_STREAM'}   AUDIO ${vu}`
    );

    const prevEl = wrap.querySelector('.terminal-prev');
    const actEl = wrap.querySelector('.terminal-active');
    const nextEl = wrap.querySelector('.terminal-next');

    if (cues && cues.length > 0 && activeIndex >= 0) {
      setTextIfChanged(prevEl, activeIndex > 0 ? `  ${cues[activeIndex - 1].text}` : '');
      const activeText = cues[activeIndex].text;
      const charCount = Math.max(1, Math.min(activeText.length, Math.ceil(activeText.length * Math.min(1, lineProgress * 1.45 + 0.15))));
      const cursor = Math.floor(elapsed * 3.2) % 2 === 0 ? '█' : ' ';
      setTextIfChanged(actEl, `> ${activeText.slice(0, charCount)}${cursor}`);
      setTextIfChanged(nextEl, activeIndex + 1 < cues.length ? `  // next: ${cues[activeIndex + 1].text}` : '');
    } else {
      setTextIfChanged(prevEl, '');
      const cursor = Math.floor(elapsed * 2.5) % 2 === 0 ? '█' : ' ';
      setTextIfChanged(actEl, `> AWAITING_LYRIC_STREAM${cursor}`);
      setTextIfChanged(nextEl, '');
    }

    const tickInterval = Math.max(0.08, 0.34 - audio.rms * 0.24);
    if (elapsed - this.lastTermTick > tickInterval) {
      this.lastTermTick = elapsed;
      const snippet = CODE_SNIPPETS[Math.floor(seededFloat(elapsed * 19.3) * CODE_SNIPPETS.length)];
      const addr = `0x${Math.floor(seededFloat(elapsed * 37.1) * 0xffff)
        .toString(16)
        .padStart(4, '0')
        .toUpperCase()}`;
      this.terminalLines.push(
        `${addr}  ${snippet.padEnd(46, ' ')} [B:${audio.bass.toFixed(2)} M:${audio.mid.toFixed(2)} T:${audio.treble.toFixed(2)}]`
      );
      if (this.terminalLines.length > 14) this.terminalLines.shift();

      const codeEl = wrap.querySelector('.terminal-code');
      codeEl.innerHTML = this.terminalLines
        .map((l, idx) => {
          const op = (0.2 + ((idx + 1) / this.terminalLines.length) * 0.65).toFixed(2);
          return `<div style="opacity:${op}">${l}</div>`;
        })
        .join('');
    }
  }

  /** Karaoke: one big line that fills with colour word by word, previous/next lines dimmed. */
  _updateKaraokeDom(audio, lyricState, palette) {
    const { cues, activeIndex, activeWord = 0, lineProgress, trackTitle, trackArtist, status } = lyricState;
    if (this.activeDomMode !== 'Karaoke') {
      this.fxSvg.innerHTML = '';
      this.stage.innerHTML = `
        <div class="karaoke-wrap">
          <div class="karaoke-prev"></div>
          <div class="karaoke-line"></div>
          <div class="karaoke-next"></div>
        </div>`;
      this.activeDomMode = 'Karaoke';
      this.lastKaraokeCue = -99;
    }

    if (!cues || cues.length === 0 || activeIndex < 0) {
      this._renderEmptyDom(trackTitle, trackArtist, status, palette);
      return;
    }
    const wrap = this.stage.querySelector('.karaoke-wrap');
    if (!wrap) {
      this.activeDomMode = ''; // the empty screen replaced it; rebuild next frame
      return;
    }

    this._setStyle(wrap, 'karPad', 'paddingTop', this.lockView ? '26vh' : '0');
    this._setStyle(wrap, 'karLit', '--kar-lit', palette.primaryTextHex);
    this._setStyle(wrap, 'karDim', '--kar-dim', rgbaStr(palette.secondaryRgb, palette.isLight ? 0.3 : 0.28));
    this._setStyle(wrap, 'karSide', '--kar-side', rgbaStr(palette.secondaryRgb, 0.42));
    const glowPx = this.bloom.id === 'off' ? 0 : this.bloom.id === 'subtle' ? 6 : 14;
    this._setStyle(
      wrap,
      'karGlow',
      '--kar-glow',
      glowPx > 0 ? `drop-shadow(0 0 ${glowPx}px ${rgbaStr(palette.accentRgb, 0.45)})` : 'none'
    );

    if (activeIndex !== this.lastKaraokeCue) {
      this.lastKaraokeCue = activeIndex;
      const cue = cues[activeIndex];
      const lineEl = wrap.querySelector('.karaoke-line');
      lineEl.textContent = '';
      const words = cue.words?.length ? cue.words.map((w) => w.text) : cue.text.split(/\s+/).filter(Boolean);
      this.karaokeNodes = words.map((w) => {
        const span = document.createElement('span');
        span.className = 'karaoke-word';
        span.textContent = w;
        lineEl.appendChild(span);
        return span;
      });
      setTextIfChanged(wrap.querySelector('.karaoke-prev'), activeIndex > 0 ? cues[activeIndex - 1].text : '');
      setTextIfChanged(
        wrap.querySelector('.karaoke-next'),
        activeIndex + 1 < cues.length ? cues[activeIndex + 1].text : ''
      );
    }

    const n = this.karaokeNodes.length;
    const pos = Math.max(0, Math.min(n - 1, activeWord));
    // How far through the current word we are (lineProgress spans the whole line).
    const frac = Math.min(1, Math.max(0, lineProgress * n - pos));
    this.karaokeNodes.forEach((node, i) => {
      // A word moved ahead onto an attack (pos > 0) shows a sliver so it reads as started.
      const cur = pos > 0 ? Math.max(0.1, frac) : frac;
      const fill = i < pos ? 100 : i === pos ? Math.round(cur * 100) : 0;
      this._setStyle(node, 'fill', '--fill', `${fill}%`);
      const lift = i === pos ? `translateY(${(-2 - audio.bass * 4).toFixed(1)}px)` : 'none';
      this._setStyle(node, 'lift', 'transform', lift);
    });
  }

  /** Scroll: the whole lyric sheet, gliding so the current line sits in the middle. */
  _updateScrollDom(dt, lyricState, palette) {
    const { cues, activeIndex, trackTitle, trackArtist, status } = lyricState;
    if (this.activeDomMode !== 'Scroll') {
      this.fxSvg.innerHTML = '';
      this.stage.innerHTML = '<div class="scroll-wrap"><div class="scroll-list"></div></div>';
      this.activeDomMode = 'Scroll';
      this.scrollCues = null;
    }

    if (!cues || cues.length === 0) {
      this._renderEmptyDom(trackTitle, trackArtist, status, palette);
      return;
    }
    const wrap = this.stage.querySelector('.scroll-wrap');
    if (!wrap) {
      this.activeDomMode = '';
      return;
    }
    const list = wrap.querySelector('.scroll-list');

    this._setStyle(wrap, 'scrLit', '--scroll-lit', palette.primaryTextHex);
    this._setStyle(wrap, 'scrDim', '--scroll-dim', rgbaStr(palette.secondaryRgb, 0.9));
    const glowPx = this.bloom.id === 'off' ? 0 : this.bloom.id === 'subtle' ? 8 : 16;
    this._setStyle(
      wrap,
      'scrGlow',
      '--scroll-glow',
      glowPx > 0 ? `0 0 ${glowPx}px ${rgbaStr(palette.accentRgb, 0.4)}` : 'none'
    );

    if (this.scrollCues !== cues) {
      this.scrollCues = cues;
      this.scrollFocus = -99;
      this.scrollY = null;
      list.textContent = '';
      this.scrollNodes = cues.map((c) => {
        const div = document.createElement('div');
        div.className = 'scroll-line';
        div.textContent = c.text;
        list.appendChild(div);
        return div;
      });
    }

    // Before the first line, show the sheet from the top with nothing highlighted.
    const focus = Math.max(0, activeIndex);
    if (focus !== this.scrollFocus || this.scrollLayoutDirty) {
      this.scrollFocus = focus;
      this.scrollLayoutDirty = false;
      this.scrollNodes.forEach((node, i) => {
        const d = i - focus;
        node.classList.toggle('active', i === activeIndex);
        this._setStyle(node, 'dist', '--dist', String(Math.min(4, Math.abs(d))));
      });
      const el = this.scrollNodes[focus];
      // One layout read per line change, not per frame.
      this.scrollTarget = el.offsetTop + el.offsetHeight / 2;
    }

    const anchor = this.height * (this.lockView ? 0.64 : 0.48);
    if (this.scrollY === null) this.scrollY = this.scrollTarget;
    this.scrollY += (this.scrollTarget - this.scrollY) * (1 - Math.exp((-dt * 9) / this.tempoScale));
    this._setStyle(list, 'tf', 'transform', `translate3d(0, ${(anchor - this.scrollY).toFixed(1)}px, 0)`);
  }

  /** Poster: words pop in one by one in mixed sizes and weights, like a type poster. */
  _updatePosterDom(audio, lyricState, palette) {
    const { cues, activeIndex, activeWord = 0, trackTitle, trackArtist, status } = lyricState;
    if (this.activeDomMode !== 'Poster') {
      this.fxSvg.innerHTML = '';
      this.stage.innerHTML = '<div class="poster-wrap"><div class="poster-line"></div></div>';
      this.activeDomMode = 'Poster';
      this.lastPosterCue = -99;
    }

    if (!cues || cues.length === 0 || activeIndex < 0) {
      this._renderEmptyDom(trackTitle, trackArtist, status, palette);
      return;
    }
    const wrap = this.stage.querySelector('.poster-wrap');
    if (!wrap) {
      this.activeDomMode = '';
      return;
    }
    const line = wrap.querySelector('.poster-line');

    this._setStyle(wrap, 'posPad', 'paddingTop', this.lockView ? '24vh' : '0');
    this._setStyle(wrap, 'posText', '--poster-text', palette.primaryTextHex);
    this._setStyle(wrap, 'posHero', '--poster-hero', palette.isLight ? palette.accentHex : '#ffffff');
    this._setStyle(wrap, 'posSoft', '--poster-soft', rgbaStr(palette.secondaryRgb, 0.75));

    if (activeIndex !== this.lastPosterCue) {
      this.lastPosterCue = activeIndex;
      const cue = cues[activeIndex];
      const words = cue.words?.length ? cue.words.map((w) => w.text) : cue.text.split(/\s+/).filter(Boolean);
      // Seeded per line, so the same line always gets the same look.
      const rng = makeRng(hashString(cue.text) ^ this.songSeed);
      const heroIdx = words.length > 1 ? Math.floor(rng() * words.length) : 0;
      line.textContent = '';
      this.posterNodes = words.map((w, i) => {
        const span = document.createElement('span');
        span.className = 'poster-word';
        span.textContent = w;
        const letters = w.replace(/[^\p{L}\p{N}]/gu, '').length;
        const r = rng();
        let size = r < 0.45 ? 0.8 : r < 0.8 ? 1.1 : 1.5;
        if (i === heroIdx) size = letters <= 7 ? 1.9 : 1.4;
        if (letters > 9) size = Math.min(size, 1.1);
        span.style.setProperty('--s', String(size));
        span.style.setProperty('--rot', `${rng() < 0.3 ? ((rng() - 0.5) * 7).toFixed(1) : 0}deg`);
        span.style.fontWeight = i === heroIdx || rng() < 0.4 ? '900' : '300';
        if (i === heroIdx || rng() < 0.25) span.style.textTransform = 'uppercase';
        if (i === heroIdx) span.classList.add('hero');
        else if (size < 1) span.classList.add('soft');
        line.appendChild(span);
        return span;
      });
    }

    this.posterNodes.forEach((node, i) => {
      const on = i <= activeWord;
      if (node._on !== on) {
        node._on = on;
        node.classList.toggle('on', on);
      }
    });
    this._setStyle(line, 'pulse', 'transform', `scale(${(1 + audio.bass * 0.025).toFixed(3)})`);
  }

  /**
   * Zoom: each line flies in, word by word, from a side picked by the beat (left/right swap
   * on alternate beats, big hits slam in from the front, quiet parts drift out of the
   * distance), floats with the rhythm, then gets pushed out the way the next line came in.
   */
  _updateZoomDom(elapsed, audio, lyricState, palette) {
    const { cues, activeIndex, activeWord = 0, trackTitle, trackArtist, status } = lyricState;
    if (this.activeDomMode !== 'Zoom') {
      this.fxSvg.innerHTML = '';
      this.stage.innerHTML = '<div class="zoom-wrap"></div>';
      this.activeDomMode = 'Zoom';
      this.zoomCur = null;
      this.zoomOld = [];
      this.lastZoomCue = -99;
      this.zoomBeats = 0;
      this.zoomBeatHigh = false;
      this.zoomLastKind = '';
    }

    // Count beats (rising edges) so the entry side can follow the beat.
    if (audio.beat > 0.45 && !this.zoomBeatHigh) {
      this.zoomBeatHigh = true;
      this.zoomBeats++;
    } else if (audio.beat < 0.25) {
      this.zoomBeatHigh = false;
    }

    if (!cues || cues.length === 0 || activeIndex < 0) {
      this._renderEmptyDom(trackTitle, trackArtist, status, palette);
      return;
    }
    const wrap = this.stage.querySelector('.zoom-wrap');
    if (!wrap) {
      this.activeDomMode = '';
      return;
    }

    this._setStyle(wrap, 'zLit', '--zoom-lit', palette.primaryTextHex);
    this._setStyle(wrap, 'zHot', '--zoom-hot', palette.isLight ? palette.accentHex : '#ffffff');
    this._setStyle(wrap, 'zDim', '--zoom-dim', rgbaStr(palette.secondaryRgb, palette.isLight ? 0.34 : 0.3));
    const glowPx = this.bloom.id === 'off' ? 0 : this.bloom.id === 'subtle' ? 14 : 26;
    this._setStyle(
      wrap,
      'zGlow',
      '--zoom-glow',
      glowPx > 0 ? `0 0 ${glowPx}px ${rgbaStr(palette.accentRgb, 0.6)}` : 'none'
    );
    this._setStyle(wrap, 'zPad', 'paddingTop', this.lockView ? '40vh' : '0');

    const W = this.width;
    const H = this.height;
    const beat = this.beatPeriod || 0.5;

    if (activeIndex !== this.lastZoomCue) {
      this.lastZoomCue = activeIndex;
      const kind = this._pickZoomEntry(audio, activeIndex);
      if (this.zoomCur) {
        this.zoomCur.diedAt = elapsed;
        this.zoomCur.exit = ZOOM_EXIT[kind];
        this.zoomOld.push(this.zoomCur);
      }
      const cue = cues[activeIndex];
      const words = cue.words?.length ? cue.words.map((w) => w.text) : cue.text.split(/\s+/).filter(Boolean);
      const el = document.createElement('div');
      el.className = 'zoom-line';
      const spans = words.map((w, i) => {
        if (i > 0) el.appendChild(document.createTextNode(' '));
        const span = document.createElement('span');
        span.className = 'zoom-word';
        span.textContent = w;
        el.appendChild(span);
        return span;
      });
      wrap.appendChild(el);
      const rng = makeRng(this.songSeed ^ Math.imul(activeIndex + 3, 374761393));
      this.zoomCur = {
        el,
        spans,
        kind,
        born: elapsed,
        lit: -1,
        // Each word starts a little differently so they don't move as one rigid block.
        jitter: spans.map(() => [rng() - 0.5, rng() - 0.5]),
        // Rest slightly off-centre, toward where the line came from.
        rest: { x: (ZOOM_FROM[kind].x || 0) * W * 0.04, y: (ZOOM_FROM[kind].y || 0) * H * 0.03 },
        phase: rng() * Math.PI * 2,
      };
      this._fitZoomLine(el);
    } else if (this.zoomRefit && this.zoomCur) {
      this._fitZoomLine(this.zoomCur.el);
    }
    this.zoomRefit = false;

    // Current line: words arrive one after another, then the line floats with the rhythm.
    const cur = this.zoomCur;
    const age = elapsed - cur.born;
    const from = ZOOM_FROM[cur.kind];
    const dur = 0.62 * this.tempoScale;
    const n = cur.spans.length;
    const stagger = Math.min(0.07, (beat * 0.5) / Math.max(1, n));
    const reverse = from.x > 0 || (from.x === 0 && from.y > 0); // first word in is the one nearest the edge
    cur.spans.forEach((span, i) => {
      const order = reverse ? n - 1 - i : i;
      const t = Math.max(0, Math.min(1, (age - order * stagger) / dur));
      const e = easeOutQuint(t);
      const k = 1 - e;
      if (k < 0.001) {
        this._setStyle(span, 'tf', 'transform', 'none');
        this._setStyle(span, 'op', 'opacity', '1');
        return;
      }
      const [jx, jy] = cur.jitter[i];
      const dx = (from.x * W * 0.55 + jx * W * 0.06 * Math.abs(from.y || from.z || 0)) * k;
      const dy = (from.y * H * 0.55 + jy * H * 0.08 * Math.abs(from.x || from.z || 0)) * k;
      const sc = 1 + (from.s - 1) * k;
      const rot = (from.r + jx * 14 * (from.z ? 1 : 0)) * k;
      this._setStyle(
        span,
        'tf',
        'transform',
        `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${sc.toFixed(3)}) rotate(${rot.toFixed(2)}deg)`
      );
      this._setStyle(span, 'op', 'opacity', Math.min(1, e * 1.8).toFixed(3));
    });

    // Whole line: motion blur while words are flying, then a slow float synced to the beat.
    const inT = Math.min(1, age / (dur + n * stagger));
    const blur = (1 - easeOutCubic(inT)) * 6;
    this._setStyle(cur.el, 'blur', 'filter', blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : 'none');
    const settle = easeOutCubic(inT);
    const sway = (elapsed * Math.PI * 2) / (beat * 8) + cur.phase;
    const fx = cur.rest.x * settle + Math.sin(sway) * W * 0.008;
    const fy = cur.rest.y * settle + Math.cos(sway * 0.5) * H * 0.01;
    const creep = 1 + Math.min(age, 10) * 0.006 + audio.bass * 0.02;
    this._setStyle(
      cur.el,
      'tf',
      'transform',
      `translate(${fx.toFixed(1)}px, ${fy.toFixed(1)}px) scale(${creep.toFixed(4)}) rotate(${(Math.sin(sway * 0.5) * 0.6).toFixed(2)}deg)`
    );

    const lit = Math.max(0, Math.min(cur.spans.length - 1, activeWord));
    if (lit !== cur.lit) {
      cur.lit = lit;
      cur.spans.forEach((s, i) => {
        s.classList.toggle('past', i < lit);
        s.classList.toggle('now', i === lit);
      });
    }

    // Old lines get pushed out the way the new line is going, with blur, and fade.
    for (let i = this.zoomOld.length - 1; i >= 0; i--) {
      const old = this.zoomOld[i];
      const t = (elapsed - old.diedAt) / (0.55 * this.tempoScale);
      if (t >= 1) {
        old.el.remove();
        this.zoomOld.splice(i, 1);
        continue;
      }
      const e = easeInCubic(t);
      const ex = old.exit;
      // Continue from wherever the line was floating when it died.
      if (old.exitBase === undefined) old.exitBase = old.el._sc?.tf || '';
      const base = old.exitBase;
      old.el.style.transform =
        `${base} translate(${(ex.x * W * 0.6 * e).toFixed(1)}px, ${(ex.y * H * 0.6 * e).toFixed(1)}px) ` +
        `scale(${(1 + (ex.s - 1) * e).toFixed(4)}) rotate(${(ex.r * e).toFixed(2)}deg)`;
      old.el.style.opacity = (1 - easeOutCubic(t)).toFixed(3);
      old.el.style.filter = `blur(${(e * 10).toFixed(2)}px)`;
    }
  }

  /** Pick how the next line enters, from the beat count, how hard the music is hitting, and the song. */
  _pickZoomEntry(audio, cueIndex) {
    const rng = makeRng(this.songSeed ^ Math.imul(cueIndex + 11, 668265263));
    const hit = Math.max(audio.beat, audio.onset || 0) * 0.5 + audio.bass * 0.35 + audio.rms * 0.3;
    let options;
    if (hit > 0.62) options = ['slam', 'top', 'bottom', 'slam'];
    else if (hit < 0.22) options = ['depth', 'tiltL', 'tiltR', 'depth'];
    else options = this.zoomBeats % 2 === 0 ? ['left', 'bottomL', 'tiltL'] : ['right', 'topR', 'tiltR'];
    let kind = options[Math.floor(rng() * options.length)];
    if (kind === this.zoomLastKind) kind = options[(options.indexOf(kind) + 1) % options.length];
    if (kind === this.zoomLastKind) kind = this.zoomBeats % 2 ? 'left' : 'right';
    this.zoomLastKind = kind;
    return kind;
  }

  /** Largest font size at which the line still fits (wrapped) inside the screen. */
  _fitZoomLine(el) {
    const maxH = this.height * (this.lockView ? 0.3 : 0.42);
    let lo = 16;
    let hi = Math.max(lo + 1, Math.min(this.height * 0.13, this.width * 0.075));
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      el.style.fontSize = `${mid}px`;
      const fits = el.scrollWidth <= el.clientWidth + 1 && el.offsetHeight <= maxH;
      if (fits) lo = mid;
      else hi = mid;
    }
    el.style.fontSize = `${Math.floor(lo)}px`;
  }

  _renderFisheyeTexture(dt, audio, lyricState, palette, font) {
    const { cues, activeIndex, trackTitle, trackArtist } = lyricState;
    const targetIdx = !cues || cues.length === 0 ? -1 : Math.max(0, activeIndex);

    if (targetIdx >= 0) {
      if (this.smoothLineIndex < 0) this.smoothLineIndex = targetIdx;
      else {
        const diff = targetIdx - this.smoothLineIndex;
        this.smoothLineIndex =
          Math.abs(diff) > 6 || Math.abs(diff) < 0.0005
            ? targetIdx
            : this.smoothLineIndex + diff * (1 - Math.exp((-dt * 14) / this.tempoScale));
      }
    } else {
      this.smoothLineIndex = -1;
    }

    this._ensureFishCanvas();
    const ctx = this.fishCtx;
    const W = this.fishCanvas.width;
    const H = this.fishCanvas.height;
    // Layout was authored for an 810px-tall canvas; scale it to the real resolution.
    const u = H / 810;

    // Re-drawing and re-uploading a full-screen texture is the expensive part, so only do it
    // when what's drawn actually changed (mostly while lines scroll). Bass reactivity is
    // handled in the shader, not here.
    const drawKey = [
      targetIdx, this.smoothLineIndex.toFixed(3), activeIndex, cues?.length || 0, trackTitle, trackArtist,
      palette.primaryTextHex, palette.accentHex, font.family, this.bloom.id, this.lockView, W, H,
    ].join('|');
    if (drawKey === this.fishDrawKey) return;
    this.fishDrawKey = drawKey;

    const cx = W * 0.5;
    const cy = H * (this.lockView ? 0.6 : 0.5);
    ctx.clearRect(0, 0, W, H);

    if (!cues || cues.length === 0 || targetIdx < 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${48 * u}px ${font.family}`;
      ctx.fillStyle = palette.primaryTextHex;
      ctx.fillText(trackTitle || 'STARLIT  ✦  FISHEYE LYRICS', cx, cy - 20 * u, W * 0.78);
      ctx.font = `400 ${24 * u}px ${font.family}`;
      ctx.fillStyle = rgbaStr(palette.secondaryRgb, 0.72);
      ctx.fillText(trackArtist || 'Play a song in any music app', cx, cy + 32 * u, W * 0.74);
      ctx.restore();
      this.fishTexture.needsUpdate = true;
      return;
    }

    const centerIdx = Math.round(this.smoothLineIndex);
    const startIdx = Math.max(0, centerIdx - 3);
    const endIdx = Math.min(cues.length - 1, centerIdx + 3);
    const blur = (this.bloom.id === 'off' ? 0 : this.bloom.id === 'subtle' ? 4 : 9) * u;

    for (let i = startIdx; i <= endIdx; i++) {
      const cue = cues[i];
      const offset = i - this.smoothLineIndex;
      const absOff = Math.abs(offset);
      const isActive = i === targetIdx && activeIndex >= 0;

      const yPos = cy + (offset * 102 + Math.sign(offset) * Math.pow(absOff, 1.25) * 14) * u;
      const depthScale = Math.max(0.5, 1.0 - absOff * 0.16);
      const scale = depthScale * (isActive ? 1.08 : 1.0);
      const alpha = isActive ? 0.98 : Math.max(0.08, Math.exp(-absOff * 0.72) * 0.65);

      // Set the font at its final pixel size instead of ctx.scale(), so glyphs are rasterized
      // sharp at that size rather than drawn small and stretched.
      const sizePx = (isActive ? 48 : 36) * scale * u;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${isActive ? 700 : 500} ${sizePx.toFixed(1)}px ${font.family}`;

      if (isActive && blur > 0) {
        ctx.shadowColor = rgbaStr(palette.accentRgb, 0.45);
        ctx.shadowBlur = blur;
      }

      ctx.fillStyle = isActive
        ? rgbaStr(palette.primaryRgb, alpha)
        : rgbaStr(palette.secondaryRgb, alpha);
      ctx.fillText(cue.text, cx, yPos, W * 0.76);
      ctx.restore();
    }

    this.fishTexture.needsUpdate = true;
  }
}
