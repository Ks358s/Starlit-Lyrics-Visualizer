import { invoke } from '@tauri-apps/api/core';

const lyricsCache = new Map();

/**
 * Clean Apple Music metadata suffixes for improved LRCLIB matching.
 */
function cleanTitle(rawTitle = '') {
  return rawTitle
    .replace(/\s*\((?:feat\.|ft\.|with|Explicit|Deluxe|Remastered|Live|Radio Edit|Acoustic)[^)]*\)/gi, '')
    .replace(/\s*\[(?:Explicit|Deluxe|Remastered|Bonus Track)[^\]]*\]/gi, '')
    .replace(/\s*-\s*(?:Single|EP|Remastered.*|Live.*)$/gi, '')
    .trim();
}

function cleanArtist(rawArtist = '') {
  // Apple Music sometimes formats "Artist — Album" or "Artist1, Artist2"
  const primary = rawArtist.split(/\s*[—–]\s*/)[0];
  return primary.split(/\s*(?:,|&|feat\.|ft\.)\s*/i)[0].trim();
}

function parseTimeTag(min, sec, fracRaw = '0') {
  const frac =
    fracRaw.length === 3
      ? parseInt(fracRaw, 10) / 1000
      : fracRaw.length === 2
        ? parseInt(fracRaw, 10) / 100
        : parseInt(fracRaw, 10) / 10;
  return parseInt(min, 10) * 60 + parseInt(sec, 10) + frac;
}

const WORD_TAG = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;

/**
 * Parse LRC formatted string into sorted [{ time, text, words }] cues.
 * Supports enhanced (word-level) LRC: "[00:12.00] <00:12.00> Hello <00:12.40> world".
 * Each cue gets `words: [{ text, start }]` — exact when the LRC has word tags, otherwise
 * estimated by syllables (see timeWords).
 */
export function parseLrc(lrcText) {
  if (!lrcText || typeof lrcText !== 'string') return [];

  const lines = lrcText.split(/\r?\n/);
  const cues = [];
  const timeTagRegex = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const rawLine of lines) {
    const matches = [...rawLine.matchAll(timeTagRegex)];
    if (matches.length === 0) continue;

    const body = rawLine.replace(timeTagRegex, '');
    const exactWords = parseWordTags(body);
    const text = body.replace(WORD_TAG, ' ').replace(/\s+/g, ' ').trim();
    for (const match of matches) {
      cues.push({
        time: parseTimeTag(match[1], match[2], match[3]),
        text: text || '⋯',
        isInstrumental: text.length === 0,
        exactWords: matches.length === 1 ? exactWords : null,
      });
    }
  }

  cues.sort((a, b) => a.time - b.time);

  // Merge duplicate timestamps if needed, filter consecutive empty gaps gracefully
  const deduped = [];
  for (const cue of cues) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(prev.time - cue.time) < 0.02 && prev.isInstrumental) {
      deduped[deduped.length - 1] = cue;
    } else {
      deduped.push(cue);
    }
  }

  const rate = singingRate(deduped);
  for (let i = 0; i < deduped.length; i++) {
    const cue = deduped[i];
    const next = deduped[i + 1];
    cue.words = cue.exactWords || timeWords(cue, next ? next.time : cue.time + 4.5, rate);
    cue.wordTimed = Boolean(cue.exactWords);
    delete cue.exactWords;
  }
  return deduped;
}

/** Word timings from enhanced-LRC <mm:ss.xx> tags, or null if the line has none. */
function parseWordTags(body) {
  const tags = [...body.matchAll(WORD_TAG)];
  if (tags.length < 2) return null;
  const words = [];
  for (let i = 0; i < tags.length; i++) {
    const t = parseTimeTag(tags[i][1], tags[i][2], tags[i][3]);
    const from = tags[i].index + tags[i][0].length;
    const to = i + 1 < tags.length ? tags[i + 1].index : body.length;
    const parts = body.slice(from, to).trim().split(/\s+/).filter(Boolean);
    const nextT = i + 1 < tags.length ? parseTimeTag(tags[i + 1][1], tags[i + 1][2], tags[i + 1][3]) : t + 0.4;
    parts.forEach((p, j) => words.push({ text: p, start: t + ((nextT - t) * j) / parts.length }));
  }
  return words.length ? words : null;
}

const INDIC_BASE = /[\u0905-\u0914\u0915-\u0939\u0958-\u095F\u0A05-\u0A14\u0A15-\u0A39\u0A59-\u0A5E]/;
const INDIC_VIRAMA = /[\u094D\u0A4D]/;
const INDIC_NUKTA = /[\u093C\u0A3C]/;
const INDIC_VOWEL = /[\u0905-\u0914\u0A05-\u0A14]/;
// Vowel signs (matras), plus anusvara/candrabindu which follow a vowel-less consonant too.
const INDIC_SIGN = /[\u093E-\u094C\u0962\u0963\u0A3E-\u0A4C\u0901\u0902\u0A01\u0A02\u0A70]/;

/** Rough syllable count; Devanagari/Gurmukhi by akshara, CJK/other scripts per character. */
function syllables(word) {
  const chars = [...word];
  if (chars.some((c) => INDIC_BASE.test(c))) {
    // One syllable per consonant or vowel letter, except a consonant killed by a virama
    // (the first half of a cluster like प्र). A consonant with no vowel sign carries the
    // inherent "a", which is often silent when sung (शिकवा = shik-va), so it counts less.
    let n = 0;
    chars.forEach((c, i) => {
      if (!INDIC_BASE.test(c)) return;
      let j = i + 1;
      while (INDIC_NUKTA.test(chars[j] || '')) j++;
      const next = chars[j] || '';
      if (INDIC_VIRAMA.test(next)) return;
      n += INDIC_SIGN.test(next) || INDIC_VOWEL.test(c) ? 1 : 0.6;
    });
    return Math.max(1, Math.round(n));
  }
  const latin = word.toLowerCase().replace(/[^a-z\u00e0-\u00ff]/g, '');
  if (!latin) return Math.max(1, Math.min(4, [...word.replace(/[\s\p{P}]/gu, '')].length));
  let n = (latin.match(/[aeiouy\u00e0-\u00ff]+/g) || []).length;
  if (latin.length > 3 && latin.endsWith('e') && !/[aeiouy]le$/.test(latin)) n -= 1;
  return Math.max(1, n);
}

/**
 * Estimate when each word is sung. Singing runs roughly 3.5-4.5 syllables/sec, so the line's
 * vocal span comes from its syllable count (capped by the gap to the next line, so a long
 * instrumental tail doesn't stretch the words), and each word gets time by its syllables.
 */
function timeWords(cue, nextTime, rate = 4) {
  const parts = cue.text.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return [];
  const gap = Math.max(0.4, nextTime - cue.time);
  const weights = parts.map((w) => 0.35 + syllables(w));
  const totalSyl = weights.reduce((a, b) => a + b, 0) - 0.35 * parts.length;
  const span = Math.min(gap * 0.92, Math.max(gap * 0.5, totalSyl / rate + 0.15));
  const totalW = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  return parts.map((text, i) => {
    const start = cue.time + (span * acc) / totalW;
    acc += weights[i];
    return { text, start };
  });
}

/**
 * How fast this song is sung, in syllables per second. Rap and fast Hindi/Punjabi songs run
 * 6-9, ballads about 4. Taken from the busiest lines (75th percentile of syllables over the
 * time until the next line), since those are the ones that are sung almost back to back.
 */
export function singingRate(cues) {
  const rates = [];
  for (let i = 0; i + 1 < cues.length; i++) {
    const c = cues[i];
    if (c.isInstrumental) continue;
    const gap = cues[i + 1].time - c.time;
    if (gap < 0.4 || gap > 8) continue;
    const syl = c.text.split(/\s+/).filter(Boolean).reduce((a, w) => a + syllables(w), 0);
    rates.push(syl / gap);
  }
  if (rates.length < 4) return 4;
  rates.sort((a, b) => a - b);
  const busy = rates[Math.floor(rates.length * 0.75)];
  return Math.max(4, Math.min(9, busy / 0.85));
}

/**
 * Parse plain unsynced lyrics into fallback lines.
 */
export function parsePlainLyrics(plainText) {
  if (!plainText) return [];
  return plainText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((text, idx) => ({
      time: idx * 4,
      text,
      isInstrumental: false,
      words: [],
    }));
}

/**
 * Give unsynced lyrics rough timings by spreading the lines evenly over the song, so they can
 * still be shown instead of leaving the screen empty. The badge already says "Unsynced".
 */
export function spreadPlainLyrics(plain, durationSec) {
  if (!plain || plain.length === 0 || !(durationSec > 0)) return [];
  const start = durationSec * 0.06;
  const step = (durationSec * 0.9) / plain.length;
  const cues = plain.map((p, i) => ({
    time: start + i * step,
    text: p.text,
    isInstrumental: false,
    approximate: true,
  }));
  for (let i = 0; i < cues.length; i++) {
    const next = cues[i + 1];
    cues[i].words = timeWords(cues[i], next ? next.time : cues[i].time + step);
    cues[i].wordTimed = false;
  }
  return cues;
}

/**
 * Fetch synced lyrics from LRCLIB via Tauri backend command (avoids CORS issues).
 */
export async function fetchTrackLyrics(title, artist, album = '', durationSec = 0) {
  if (!title || !artist) {
    return { status: 'empty', synced: [], plain: [], instrumental: false };
  }

  const key = `${title.toLowerCase()}::${artist.toLowerCase()}::${Math.round(durationSec)}`;
  if (lyricsCache.has(key)) {
    return lyricsCache.get(key);
  }

  try {
    const result = await invoke('fetch_lyrics', {
      title,
      artist,
      album: album || '',
      duration: Math.round(durationSec || 0),
      cleanTitle: cleanTitle(title),
      cleanArtist: cleanArtist(artist),
    });

    const parsed = {
      status: result.status, // 'synced' | 'plain' | 'instrumental' | 'not_found' | 'error'
      synced: result.syncedLyrics ? parseLrc(result.syncedLyrics) : [],
      plain: result.plainLyrics ? parsePlainLyrics(result.plainLyrics) : [],
      instrumental: Boolean(result.instrumental),
      trackName: result.trackName || title,
      artistName: result.artistName || artist,
    };

    if (parsed.synced.length > 0) {
      parsed.status = 'synced';
    } else if (parsed.instrumental) {
      parsed.status = 'instrumental';
    } else if (parsed.plain.length > 0) {
      parsed.status = 'plain';
    } else {
      parsed.status = 'not_found';
    }

    lyricsCache.set(key, parsed);
    return parsed;
  } catch (err) {
    console.warn('LRCLIB fetch error:', err);
    return { status: 'error', synced: [], plain: [], instrumental: false };
  }
}

/** Natural audio-buffer lead so lyrics land on the vocal rather than trailing it. */
export const SYNC_LEAD = 0.34;

/**
 * Find the active lyric cue and word at a playback position.
 * Returns { index, progress (0..1 through the sung part of the line), wordIndex }.
 */
export function findActiveCue(cues, positionSec) {
  if (!cues || cues.length === 0) {
    return { index: -1, progress: 0, wordIndex: -1 };
  }

  const syncPos = positionSec + SYNC_LEAD;
  if (syncPos < cues[0].time) {
    return { index: -1, progress: 0, wordIndex: -1 };
  }

  let lo = 0;
  let hi = cues.length - 1;
  let active = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].time <= syncPos) {
      active = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return { index: active, ...cueProgress(cues[active], positionSec) };
}

/**
 * Word and progress within one cue at a playback position. Works for a line shown a little
 * before its timestamp too: progress is then 0 and the first word is current.
 */
export function cueProgress(cue, positionSec) {
  const syncPos = positionSec + SYNC_LEAD;
  const words = cue?.words || [];
  const wordIndex = wordIndexAt(words, syncPos);
  let progress = 1;
  if (words.length > 0) {
    const w = words[wordIndex];
    const wNext = wordIndex + 1 < words.length ? words[wordIndex + 1].start : w.start + 0.35;
    const frac = Math.min(1, Math.max(0, (syncPos - w.start) / Math.max(0.05, wNext - w.start)));
    progress = Math.min(1, (wordIndex + frac) / words.length);
  }
  return { progress, wordIndex };
}

/** Index of the word being sung at time t (0 before the first word starts). */
export function wordIndexAt(words, t) {
  let idx = -1;
  for (let i = 0; i < words.length; i++) {
    if (words[i].start <= t) idx = i;
    else break;
  }
  return Math.max(0, idx);
}
