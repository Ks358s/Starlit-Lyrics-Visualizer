// Constellation layouts for Starry mode.
//
// Each pattern places n points (in lyric order) inside a unit box, x and y in [-1, 1].
// Every song gets its own favoured subset of patterns (seeded from title + artist), and each
// line picks from that subset by seed, word count and the music's energy. So songs look
// different from each other and consecutive lines don't repeat the same shape.

/** Deterministic PRNG (mulberry32). */
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const lin = (n) => (i) => (n === 1 ? 0 : -1 + (2 * i) / (n - 1));

// mood: 'calm' | 'drive' | 'any'. min: fewest words the shape reads well with.
// aspect: box height relative to the default.
const PATTERNS = {
  arc: {
    min: 3, mood: 'calm', aspect: 1,
    gen(n, rng) {
      const x = lin(n);
      const up = rng() < 0.5 ? 1 : -1;
      return Array.from({ length: n }, (_, i) => [x(i), up * (0.75 - 1.5 * x(i) ** 2) * 0.8]);
    },
  },
  rise: {
    min: 2, mood: 'any', aspect: 0.9,
    gen(n, rng) {
      const x = lin(n);
      return Array.from({ length: n }, (_, i) => [x(i), -x(i) * 0.8 + (rng() - 0.5) * 0.25]);
    },
  },
  zigzag: {
    min: 4, mood: 'drive', aspect: 0.8,
    gen(n) {
      const x = lin(n);
      return Array.from({ length: n }, (_, i) => [x(i), i % 2 ? 0.6 : -0.6]);
    },
  },
  wave: {
    min: 4, mood: 'calm', aspect: 0.9,
    gen(n, rng) {
      const x = lin(n);
      const cycles = rng() < 0.5 ? 1 : 1.5;
      const ph = rng() * Math.PI * 2;
      return Array.from({ length: n }, (_, i) => [x(i), Math.sin(((x(i) + 1) / 2) * cycles * Math.PI * 2 + ph) * 0.7]);
    },
  },
  ring: {
    min: 4, mood: 'calm', aspect: 1.6,
    gen(n, rng) {
      const a0 = rng() * Math.PI * 2;
      const sweep = Math.PI * (1.2 + Math.min(0.6, n * 0.06));
      return Array.from({ length: n }, (_, i) => {
        const a = a0 + (sweep * i) / (n - 1);
        return [Math.cos(a), Math.sin(a)];
      });
    },
  },
  spiral: {
    min: 5, mood: 'calm', aspect: 1.6,
    gen(n, rng) {
      const a0 = rng() * Math.PI * 2;
      const dir = rng() < 0.5 ? 1 : -1;
      return Array.from({ length: n }, (_, i) => {
        const t = i / (n - 1);
        const r = 0.2 + 0.8 * t;
        const a = a0 + dir * t * Math.PI * 2.1;
        return [Math.cos(a) * r, Math.sin(a) * r];
      });
    },
  },
  chevron: {
    min: 3, mood: 'drive', aspect: 1,
    gen(n, rng) {
      const x = lin(n);
      const up = rng() < 0.5 ? 1 : -1;
      return Array.from({ length: n }, (_, i) => [x(i), up * (Math.abs(x(i)) * 1.4 - 0.7)]);
    },
  },
  stairs: {
    min: 4, mood: 'drive', aspect: 1,
    gen(n) {
      const x = lin(n);
      const steps = Math.ceil(n / 2);
      return Array.from({ length: n }, (_, i) => [x(i), 0.8 - (1.6 * Math.floor(i / 2)) / Math.max(1, steps - 1)]);
    },
  },
  scurve: {
    min: 4, mood: 'calm', aspect: 1.5,
    gen(n) {
      return Array.from({ length: n }, (_, i) => {
        const t = i / (n - 1);
        return [Math.sin(t * Math.PI * 2) * 0.85, -0.9 + 1.8 * t];
      });
    },
  },
  bolt: {
    min: 4, mood: 'drive', aspect: 1.2,
    gen(n) {
      const x = lin(n);
      return Array.from({ length: n }, (_, i) => [x(i) * 0.9 + (i % 2 ? 0.25 : -0.25), -0.9 + (1.8 * i) / (n - 1)]);
    },
  },
  dipper: {
    min: 5, mood: 'any', aspect: 1.2,
    gen(n) {
      // A handle that curves into a four-star bowl, like the Big Dipper.
      const handle = n - 4;
      const pts = [];
      for (let i = 0; i < handle; i++) {
        const t = handle === 1 ? 1 : i / (handle - 1);
        pts.push([-1 + t * 0.95, -0.55 + Math.sin(t * Math.PI * 0.5) * 0.6]);
      }
      pts.push([0.1, 0.15], [0.95, 0.3], [0.85, -0.6], [0.15, -0.5]);
      return pts;
    },
  },
  tworow: {
    min: 6, mood: 'any', aspect: 1,
    gen(n) {
      const top = Math.ceil(n / 2);
      const bottom = n - top;
      const xt = lin(top);
      const xb = lin(Math.max(1, bottom));
      return Array.from({ length: n }, (_, i) =>
        i < top ? [xt(i) * 0.9 - 0.08, -0.55] : [xb(i - top) * 0.9 + 0.08, 0.55]
      );
    },
  },
  scatter: {
    min: 3, mood: 'drive', aspect: 1.3,
    gen(n, rng) {
      // Random points kept apart, then joined nearest-neighbour from the left, like a real
      // constellation.
      const pts = [];
      for (let tries = 0; pts.length < n && tries < 400; tries++) {
        const p = [rng() * 2 - 1, rng() * 2 - 1];
        const minD = tries < 300 ? 0.9 / Math.sqrt(n) + 0.25 : 0;
        if (pts.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > minD)) pts.push(p);
      }
      const ordered = [pts.reduce((a, b) => (b[0] < a[0] ? b : a))];
      const rest = pts.filter((p) => p !== ordered[0]);
      while (rest.length) {
        const last = ordered[ordered.length - 1];
        let bi = 0;
        for (let i = 1; i < rest.length; i++) {
          if (Math.hypot(rest[i][0] - last[0], rest[i][1] - last[1]) < Math.hypot(rest[bi][0] - last[0], rest[bi][1] - last[1])) bi = i;
        }
        ordered.push(rest.splice(bi, 1)[0]);
      }
      return ordered;
    },
  },
};

const ALIGN_SETS = {
  center: ['arc', 'rise', 'chevron', 'ring', 'scatter'],
  spread: ['zigzag', 'bolt', 'stairs', 'scatter', 'tworow', 'rise'],
  wave: ['wave', 'scurve', 'arc', 'spiral'],
};

const ALL = Object.keys(PATTERNS);

/** Each song favours 5 of the patterns, so songs have their own look. */
export function favouredPatterns(songSeed) {
  const rng = makeRng(songSeed ^ 0x9e3779b9);
  const shuffled = [...ALL];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, 5);
}

/**
 * Pick a pattern for one line and return its points (unit box) and box aspect.
 * align: the user's Align setting; 'auto' uses the song's favoured set.
 */
export function pickPattern({ n, songSeed, cueIndex, energy, align, lastPattern, favoured }) {
  const rng = makeRng(songSeed ^ Math.imul(cueIndex + 1, 2654435761));
  if (n === 1) return { name: 'single', points: [[0, 0]], aspect: 1 };

  const pool = align !== 'auto' && ALIGN_SETS[align] ? ALIGN_SETS[align] : favoured;
  let candidates = pool.filter((p) => PATTERNS[p].min <= n && p !== lastPattern);
  if (candidates.length === 0) candidates = ALL.filter((p) => PATTERNS[p].min <= n && p !== lastPattern);
  if (candidates.length === 0) candidates = ['rise'];

  const mood = energy > 0.55 ? 'drive' : energy < 0.3 ? 'calm' : 'any';
  const weights = candidates.map((p) => (mood !== 'any' && PATTERNS[p].mood === mood ? 2.5 : 1));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  let name = candidates[candidates.length - 1];
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      name = candidates[i];
      break;
    }
  }

  const pat = PATTERNS[name];
  let points = pat.gen(n, rng);

  // Random flip + small rotation so the same shape still varies line to line. Shapes that
  // read left to right are flipped vertically (a sideways flip would reverse the words);
  // free-form shapes can flip either way.
  const flip = rng() < 0.5 ? -1 : 1;
  const freeForm = ['ring', 'spiral', 'scatter', 'scurve', 'dipper', 'bolt'].includes(name);
  const angle = (rng() - 0.5) * 0.6; // about ±17°
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  points = points.map(([x, y]) => {
    const fx = freeForm ? x * flip : x;
    const fy = freeForm ? y : y * flip;
    return [fx * c - fy * s, fx * s + fy * c];
  });
  return { name, points, aspect: pat.aspect, offsetSeed: rng() };
}

// ---------------------------------------------------------------------------------------------
// Real constellations. Star positions are approximate sky positions (x right, y down) in any
// units; `edges` is the traditional stick figure, `path` the order words are placed along it
// (neighbouring words sit on neighbouring stars, so the reticle doesn't jump across the sky).
const REAL = [
  {
    name: 'Orion',
    stars: [[0, -0.95], [-0.45, -0.7], [0.35, -0.6], [-0.2, 0.05], [0, 0], [0.2, -0.06], [-0.35, 0.75], [0.45, 0.7]],
    edges: [[0, 1], [0, 2], [1, 3], [2, 5], [3, 4], [4, 5], [3, 6], [5, 7]],
    path: [1, 0, 2, 5, 4, 3, 6, 7],
  },
  {
    name: 'Big Dipper',
    stars: [[-1, -0.2], [-0.62, -0.05], [-0.3, 0], [0, 0.05], [0.05, 0.45], [0.6, 0.5], [0.65, 0.05]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]],
    path: [0, 1, 2, 3, 4, 5, 6],
  },
  {
    name: 'Little Dipper',
    stars: [[-1, -0.4], [-0.55, -0.2], [-0.2, 0], [0.15, 0.15], [0.35, 0.6], [0.85, 0.55], [0.65, 0.1]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]],
    path: [0, 1, 2, 3, 4, 5, 6],
  },
  {
    name: 'Cassiopeia',
    stars: [[-1, -0.3], [-0.5, 0.4], [0, -0.1], [0.5, 0.45], [1, -0.4]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4]],
    path: [0, 1, 2, 3, 4],
  },
  {
    name: 'Cygnus',
    stars: [[0, -0.9], [0, -0.15], [0, 0.4], [0, 0.95], [0.6, -0.4], [0.95, -0.6], [-0.6, 0.05], [-0.95, 0.3]],
    edges: [[0, 1], [1, 2], [2, 3], [1, 4], [4, 5], [1, 6], [6, 7]],
    path: [7, 6, 1, 0, 4, 5, 2, 3],
  },
  {
    name: 'Leo',
    stars: [[0.95, -0.2], [1, -0.45], [0.8, -0.6], [0.6, -0.3], [0.55, 0.05], [0.6, 0.4], [-0.35, 0.25], [-1, 0.1], [-0.35, -0.25]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 3], [6, 8]],
    path: [7, 8, 6, 5, 4, 3, 2, 1, 0],
  },
  {
    name: 'Scorpius',
    stars: [
      [0.95, -0.9], [0.95, -0.3], [1, -0.6], [0.7, -0.55], [0.5, -0.4], [0.35, -0.25], [0.25, 0.1],
      [0.2, 0.4], [0.1, 0.65], [-0.1, 0.85], [-0.45, 0.9], [-0.75, 0.75], [-0.8, 0.5], [-0.6, 0.4],
    ],
    edges: [[0, 2], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12], [12, 13]],
    path: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  },
  {
    name: 'Lyra',
    stars: [[-0.35, -0.8], [-0.05, -0.95], [0.05, -0.45], [0.4, -0.35], [0.45, 0.4], [0.1, 0.3]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 2]],
    path: [0, 1, 2, 3, 4, 5],
  },
  {
    name: 'Crux',
    stars: [[0, -1], [0.55, -0.25], [0.25, 0.35], [0.05, 1], [-0.6, -0.05]],
    edges: [[0, 3], [4, 1]],
    path: [4, 0, 1, 2, 3],
  },
  {
    name: 'Gemini',
    stars: [[-0.25, -1], [-0.35, -0.45], [-0.4, 0.05], [-0.45, 0.5], [-0.6, 0.65], [0.25, -0.9], [0.2, -0.2], [0.15, 0.3], [0.1, 0.85]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [0, 5]],
    path: [4, 3, 2, 1, 0, 5, 6, 7, 8],
  },
  {
    name: 'Pegasus',
    stars: [[-1, -0.65], [-0.6, -0.5], [-0.15, -0.35], [0.45, -0.35], [0.45, 0.3], [-0.15, 0.3], [0.75, 0.35], [1, 0.6]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 2], [4, 6], [6, 7]],
    path: [0, 1, 2, 5, 4, 3, 6, 7],
  },
];

/** Scale a figure into [-1, 1] on its longer side, centred; returns points and height/width. */
function normalizeFigure(stars) {
  const xs = stars.map((p) => p[0]);
  const ys = stars.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const w = Math.max(1e-3, maxX - minX);
  const h = Math.max(1e-3, maxY - minY);
  const s = 2 / Math.max(w, h);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return { pts: stars.map(([x, y]) => [(x - cx) * s, (y - cy) * s]), ratio: h / w };
}

/**
 * Put n words on a figure: the words go on stars spread evenly along its path; the other
 * stars stay as unlabeled stars. Each star gets `order` (in word units) for its reveal timing.
 */
function placeWords(fig, n) {
  const count = fig.path.length;
  const wordStar = Array.from({ length: n }, (_, i) =>
    fig.path[n === 1 ? 0 : Math.round((i * (count - 1)) / (n - 1))]
  );
  const order = new Array(fig.stars.length).fill(0);
  fig.path.forEach((s, k) => {
    order[s] = count === 1 ? 0 : (k * (n - 1)) / (count - 1);
  });
  wordStar.forEach((s, i) => {
    order[s] = i;
  });
  return { wordStar, order };
}

const SYLLABLES = ['vel', 'ar', 'ia', 'sol', 'en', 'ris', 'tha', 'lu', 'mor', 'cae', 'dra', 'nox', 'ori', 'sa', 'ven', 'ly', 'qua', 'zel'];
const ENDINGS = ['a', 'is', 'on', 'ae', 'us', 'ix', 'ara', 'el'];

/** A made-up star name like "Velaris" for random constellations. */
function inventName(rng) {
  const parts = 1 + Math.floor(rng() * 2);
  let s = '';
  for (let i = 0; i < parts; i++) s += SYLLABLES[Math.floor(rng() * SYLLABLES.length)];
  s += ENDINGS[Math.floor(rng() * ENDINGS.length)];
  return s[0].toUpperCase() + s.slice(1);
}

/**
 * A random constellation: stars kept apart, joined by a minimum spanning tree (that's what
 * makes real stick figures look branchy rather than like a single line), sometimes closed
 * into one loop. Words follow a depth-first walk of the tree, so neighbours stay close.
 */
function randomFigure(n, rng) {
  const extra = Math.floor(rng() * 3); // a few wordless stars, like a real sky
  const total = Math.max(3, n + extra);
  const stars = [];
  for (let tries = 0; stars.length < total && tries < 600; tries++) {
    const p = [rng() * 2 - 1, (rng() * 2 - 1) * 0.8];
    const minD = tries < 450 ? 1.1 / Math.sqrt(total) + 0.12 : 0;
    if (stars.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > minD)) stars.push(p);
  }
  const m = stars.length;
  const d = (a, b) => Math.hypot(stars[a][0] - stars[b][0], stars[a][1] - stars[b][1]);

  // Prim's MST
  const inTree = new Array(m).fill(false);
  const edges = [];
  inTree[0] = true;
  for (let k = 1; k < m; k++) {
    let best = null;
    for (let a = 0; a < m; a++) {
      if (!inTree[a]) continue;
      for (let b = 0; b < m; b++) {
        if (inTree[b]) continue;
        if (!best || d(a, b) < best[2]) best = [a, b, d(a, b)];
      }
    }
    inTree[best[1]] = true;
    edges.push([best[0], best[1]]);
  }
  // Sometimes close one short loop (Leo, Lyra and the Dippers all have one).
  if (m >= 5 && rng() < 0.5) {
    let best = null;
    for (let a = 0; a < m; a++) {
      for (let b = a + 2; b < m; b++) {
        if (edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) continue;
        if (!best || d(a, b) < best[2]) best = [a, b, d(a, b)];
      }
    }
    if (best && best[2] < 0.9) edges.push([best[0], best[1]]);
  }

  // Depth-first walk from the leftmost star, nearest branch first.
  const adj = Array.from({ length: m }, () => []);
  edges.forEach(([a, b]) => {
    adj[a].push(b);
    adj[b].push(a);
  });
  const start = stars.reduce((bi, p, i) => (p[0] < stars[bi][0] ? i : bi), 0);
  const path = [];
  const seen = new Array(m).fill(false);
  const walk = (v) => {
    seen[v] = true;
    path.push(v);
    adj[v]
      .filter((u) => !seen[u])
      .sort((a, b) => d(v, a) - d(v, b))
      .forEach((u) => {
        if (!seen[u]) walk(u);
      });
  };
  walk(start);
  return { name: inventName(rng), stars, edges, path };
}

/** Rotate (and maybe mirror) every star of a figure. */
function turnFigure(pts, angle, mirror) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return pts.map(([x, y]) => {
    const fx = mirror ? -x : x;
    return [fx * c - y * s, fx * s + y * c];
  });
}

function buildFigure(fig, n, rng, { real }) {
  // Real constellations keep their orientation so they stay recognisable (tiny tilt only).
  const angle = real ? (rng() - 0.5) * 0.25 : rng() * Math.PI * 2;
  const turned = turnFigure(fig.stars, angle, !real && rng() < 0.5);
  const { pts, ratio } = normalizeFigure(turned);
  const { wordStar, order } = placeWords(fig, n);
  return {
    name: real ? fig.name : 'random',
    points: wordStar.map((s) => pts[s]),
    aspect: 1,
    offsetSeed: rng(),
    figure: {
      title: fig.name,
      real,
      ratio,
      stars: pts,
      edges: fig.edges,
      wordStar,
      order,
    },
  };
}

/** Real constellations that can hold n words, preferring ones with about as many stars. */
function realCandidates(n, lastPattern) {
  const fits = REAL.filter((c) => c.path.length >= n && c.name !== lastPattern);
  const close = fits.filter((c) => c.path.length - n <= 5);
  return close.length ? close : fits;
}

/**
 * Pick a shape for one line.
 * shapes: 'mix' (real + random + patterns), 'real', 'random' or 'patterns'.
 */
export function pickShape({ n, songSeed, cueIndex, energy, align, lastPattern, favoured, shapes = 'mix' }) {
  const rng = makeRng(songSeed ^ Math.imul(cueIndex + 7, 2246822519));
  if (n === 1) return { name: 'single', points: [[0, 0]], aspect: 1 };

  let kind = shapes;
  if (kind === 'mix') {
    const r = rng();
    kind = r < 0.45 ? 'real' : r < 0.75 ? 'random' : 'patterns';
  }
  if (kind === 'real') {
    const cands = realCandidates(n, lastPattern);
    if (cands.length) return buildFigure(cands[Math.floor(rng() * cands.length)], n, rng, { real: true });
    kind = 'random'; // line too long for any real constellation
  }
  if (kind === 'random') return buildFigure(randomFigure(n, rng), n, rng, { real: false });
  return pickPattern({ n, songSeed, cueIndex, energy, align, lastPattern, favoured });
}
