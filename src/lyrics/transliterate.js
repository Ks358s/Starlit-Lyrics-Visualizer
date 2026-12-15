// Offline transliteration of Hindi (Devanagari) and Punjabi (Gurmukhi) lyrics into everyday
// Hinglish spelling, the way people type it: "मैं तेरा दिल" -> "main tera dil".
//
// It's rule-based, not a dictionary: consonants carry an inherent "a" that Hindi/Punjabi drop
// at the end of a word and in the middle of many words (dil, karna, samajhna), so that "a" is
// removed with the usual schwa-deletion heuristic. A few very common words that people
// spell irregularly (hum, hai, nahi...) come from a small exception list.

const DEVANAGARI = {
  cons: {
    क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n',
    च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
    ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
    त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
    प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
    य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h',
    ळ: 'l',
  },
  // Consonant + nukta (U+093C): Urdu/Persian sounds.
  nukta: { k: 'q', kh: 'kh', g: 'gh', j: 'z', ph: 'f', d: 'r', dh: 'rh', y: 'y' },
  vowels: {
    अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ri',
    ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e',
  },
  signs: {
    'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri',
    'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e',
  },
  virama: '्',
  nuktaMark: '़',
  nasal: { 'ं': 'n', 'ँ': 'n' },
  visarga: 'ः',
  addak: null,
  carriers: {},
};

const GURMUKHI = {
  cons: {
    ਕ: 'k', ਖ: 'kh', ਗ: 'g', ਘ: 'gh', ਙ: 'n',
    ਚ: 'ch', ਛ: 'chh', ਜ: 'j', ਝ: 'jh', ਞ: 'n',
    ਟ: 't', ਠ: 'th', ਡ: 'd', ਢ: 'dh', ਣ: 'n',
    ਤ: 't', ਥ: 'th', ਦ: 'd', ਧ: 'dh', ਨ: 'n',
    ਪ: 'p', ਫ: 'ph', ਬ: 'b', ਭ: 'bh', ਮ: 'm',
    ਯ: 'y', ਰ: 'r', ਲ: 'l', ਵ: 'v', ੜ: 'r', ਸ: 's', ਹ: 'h',
  },
  // ਸ਼ ਖ਼ ਗ਼ ਜ਼ ਫ਼ ਲ਼ decompose to consonant + nukta (U+0A3C).
  nukta: { s: 'sh', kh: 'kh', g: 'gh', j: 'z', ph: 'f', l: 'l' },
  vowels: {
    ਅ: 'a', ਆ: 'aa', ਇ: 'i', ਈ: 'ee', ਉ: 'u', ਊ: 'oo',
    ਏ: 'e', ਐ: 'ai', ਓ: 'o', ਔ: 'au',
  },
  signs: {
    'ਾ': 'aa', 'ਿ': 'i', 'ੀ': 'ee', 'ੁ': 'u', 'ੂ': 'oo',
    'ੇ': 'e', 'ੈ': 'ai', 'ੋ': 'o', 'ੌ': 'au',
  },
  virama: '੍',
  nuktaMark: '਼',
  nasal: { 'ਂ': 'n', 'ੰ': 'n' },
  visarga: 'ਃ',
  addak: 'ੱ', // doubles the next consonant: ਪੱਗ -> pagg
  // ੳ and ੲ only carry a vowel sign (ਉ ਇ etc. are usually precomposed, but not always).
  carriers: { ੳ: 'u', ੲ: 'i' },
};

// Common words with a spelling that rules can't guess.
const EXCEPTIONS = {
  है: 'hai', हैं: 'hain', मैं: 'main', में: 'mein', नहीं: 'nahi', हम: 'hum', हमें: 'humein',
  यह: 'yeh', वह: 'woh', वो: 'woh', ये: 'ye', और: 'aur', क्या: 'kya', क्यों: 'kyun',
  लिए: 'liye', दिए: 'diye', किए: 'kiye', गए: 'gaye', नए: 'naye', हुए: 'huye',
  कुछ: 'kuch', सब: 'sab', तो: 'to', जो: 'jo', हो: 'ho', था: 'tha', थी: 'thi', कभी: 'kabhi',
  ਮੈਂ: 'main', ਹੈ: 'hai', ਹੈਂ: 'hain', ਨਹੀਂ: 'nahi', ਤੂੰ: 'tu', ਮੇਰਾ: 'mera', ਤੇਰਾ: 'tera',
  ਤੇ: 'te', ਦੇ: 'de', ਦਾ: 'da', ਦੀ: 'di', ਨੂੰ: 'nu', ਵਿੱਚ: 'vich', ਕੀ: 'ki', ਜੋ: 'jo',
};

function scriptOf(ch) {
  const c = ch.codePointAt(0);
  if (c >= 0x0900 && c <= 0x097f) return DEVANAGARI;
  if (c >= 0x0a00 && c <= 0x0a7f) return GURMUKHI;
  return null;
}

/** True when most letters in the text are Devanagari or Gurmukhi. */
export function isIndicScript(text) {
  let indic = 0;
  let letters = 0;
  for (const ch of text) {
    if (/\p{L}|\p{M}/u.test(ch)) {
      letters++;
      if (scriptOf(ch)) indic++;
    }
  }
  return letters > 0 && indic / letters > 0.3;
}

/** Break one word into syllable units: { c: consonant cluster, v: vowel, inherent, nasal }. */
function units(word, S) {
  const out = [];
  let cluster = '';
  let double = false;
  let conj = false; // the cluster is a conjunct of two+ consonants (via virama)
  let gem = false; // the consonant is doubled (Gurmukhi addak)
  const closeCluster = (v, inherent) => {
    out.push({ c: cluster, v, inherent, nasal: '', conj, gem });
    cluster = '';
    conj = false;
    gem = false;
  };
  const chars = [...word];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (S.cons[ch]) {
      // A consonant after a cluster that never got a vowel or virama: the previous one
      // had its inherent "a".
      if (cluster) closeCluster('a', true);
      let r = S.cons[ch];
      if (chars[i + 1] === S.nuktaMark) {
        r = S.nukta[r] || r;
        i++;
      }
      if (double) {
        // Doubled consonant (addak). Digraphs stay single: ਨੱਚਣਾ -> nachna, not nacchna.
        if (r.length === 1) r = r + r;
        gem = true;
        double = false;
      }
      cluster = r;
      // Virama joins this consonant to the next one in the same cluster.
      if (chars[i + 1] === S.virama) {
        i++;
        const nxt = chars[i + 1];
        if (nxt && S.cons[nxt]) {
          let r2 = S.cons[nxt];
          i++;
          if (chars[i + 1] === S.nuktaMark) {
            r2 = S.nukta[r2] || r2;
            i++;
          }
          cluster += r2;
          conj = true;
          // Clusters can be longer (स्त्र): keep folding.
          while (chars[i + 1] === S.virama && chars[i + 2] && S.cons[chars[i + 2]]) {
            cluster += S.cons[chars[i + 2]];
            i += 2;
          }
          if (chars[i + 1] === S.virama) {
            i++;
            closeCluster('', false);
          }
        } else {
          closeCluster('', false);
        }
      }
    } else if (S.signs[ch]) {
      if (cluster) closeCluster(S.signs[ch], false);
      else out.push({ c: '', v: S.signs[ch], inherent: false, nasal: '' });
    } else if (S.carriers && S.carriers[ch] !== undefined) {
      if (cluster) closeCluster('a', true);
      const sign = chars[i + 1] && S.signs[chars[i + 1]];
      if (sign) i++;
      out.push({ c: '', v: sign || S.carriers[ch], inherent: false, nasal: '' });
    } else if (S.vowels[ch]) {
      if (cluster) closeCluster('a', true);
      out.push({ c: '', v: S.vowels[ch], inherent: false, nasal: '' });
    } else if (S.nasal[ch]) {
      if (cluster) closeCluster('a', true);
      if (out.length) out[out.length - 1].nasal = S.nasal[ch];
    } else if (ch === S.visarga) {
      if (cluster) closeCluster('a', true);
      if (out.length) out[out.length - 1].nasal += 'h';
    } else if (S.addak && ch === S.addak) {
      if (cluster) closeCluster('a', true);
      double = true;
    } else {
      // Danda, digits, punctuation, Latin letters mixed in: pass through.
      if (cluster) closeCluster('a', true);
      out.push({ c: '', v: '', inherent: false, nasal: '', raw: ch === '।' || ch === '॥' ? '' : ch });
    }
  }
  if (cluster) closeCluster('a', true);
  return out;
}

/** Drop the inherent "a" where Hindi/Punjabi don't pronounce it. */
function deleteSchwas(u) {
  const hasVowel = (x) => x && x.raw === undefined && x.v !== '';
  // Trailing punctuation ("दिल,") doesn't count as part of the word.
  let last = u.length - 1;
  while (last >= 0 && u[last].raw !== undefined) last--;
  // Word-final consonant: "dil", not "dila". (A lone consonant word like "न" keeps it.)
  if (last > 0 && u[last].inherent && !u[last].nasal) u[last].v = '';
  // Medial: V C(a) C V -> drop it, scanning right to left so each decision sees the next one.
  // Kept when that would pile up three consonants: before a conjunct (mohabbat), or after a
  // syllable that already ends in a consonant or nasal (zindagi).
  for (let i = last - 1; i > 0; i--) {
    const x = u[i];
    if (!x.inherent || x.nasal || x.conj) continue;
    const prev = u[i - 1];
    const next = u[i + 1];
    if (!hasVowel(prev) || prev.nasal) continue;
    if (next.c && hasVowel(next) && !next.conj && !next.gem) x.v = '';
  }
}

function render(u) {
  let s = '';
  u.forEach((x, i) => {
    if (x.raw !== undefined) {
      s += x.raw;
      return;
    }
    let v = x.v;
    const isLast = i === u.length - 1 || u.slice(i + 1).every((y) => y.raw !== undefined);
    // Casual spelling: long vowels at the end of a word are written short (tera, ji, tu).
    if (isLast && !x.nasal) {
      if (v === 'aa') v = 'a';
      else if (v === 'ee') v = 'i';
      else if (v === 'oo') v = 'u';
    }
    // "ai"/"au" plus nasal at the end read better without doubling (hain, main).
    s += x.c + v + x.nasal;
  });
  return s;
}

function romanizeWord(word) {
  const clean = word.normalize('NFC');
  const ex = EXCEPTIONS[clean.replace(/[।॥,.!?'"]/g, '')];
  if (ex) return clean.replace(/[^।॥,.!?'"]+/, ex).replace(/[।॥]/g, '');
  let S = null;
  for (const ch of clean) {
    S = scriptOf(ch);
    if (S) break;
  }
  if (!S) return word;
  const u = units(clean.normalize('NFD'), S);
  deleteSchwas(u);
  return render(u);
}

/** Transliterate a line of Hindi/Punjabi text to Hinglish; other text is left as it is. */
export function romanize(text) {
  return text
    .split(/(\s+)/)
    .map((part) => (/\s/.test(part) || !part ? part : romanizeWord(part)))
    .join('');
}

/**
 * Hinglish copy of parsed lyric cues. Word timings are kept: each word maps to one word,
 * since transliteration never splits or merges words.
 */
export function romanizeCues(cues) {
  return cues.map((cue) => ({
    ...cue,
    text: cue.isInstrumental ? cue.text : romanize(cue.text),
    words: (cue.words || []).map((w) => ({ ...w, text: romanize(w.text) })),
  }));
}
