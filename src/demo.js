// Browser preview mode. When the page runs outside the Tauri app (e.g. `npm run dev` opened in a
// normal browser), there's no media session or audio loopback, so this feeds a fake track,
// sample lyrics and a synthetic 120 BPM beat. Handy for trying effects and styling quickly.
import { parseLrc } from './lyrics/lrcClient.js';

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const DEMO_DURATION = 56;

const DEMO_LRC = `
[00:01.00]Starlit demo mode
[00:04.00]Lights are drawing lines across the night
[00:08.00]Every word becomes a little star
[00:12.00]Follow the glow from left to right
[00:16.00]Counting the beats wherever you are
[00:20.00]
[00:23.00]Open the app with music playing
[00:27.00]And watch your own songs light the sky
[00:31.00]Switch the effect to try new styles
[00:35.00]Karaoke Scroll and Poster too
[00:39.00]Press F11 for full screen
[00:43.00]Lyrics come from LRCLIB
[00:47.00]Thanks for trying Starlit
[00:52.00]
`;

// Open with ?demo=hindi to try Hinglish transliteration (simple original sample lines).
const DEMO_LRC_HINDI = `
[00:01.00]स्टारलिट डेमो
[00:04.00]रात की रोशनी में तारे चमकते हैं
[00:08.00]हर शब्द एक छोटा सा तारा बनता है
[00:12.00]दिल की धड़कन संगीत के साथ चलती है
[00:16.00]ਸੋਹਣੀ ਰਾਤ ਤੇ ਤਾਰੇ ਨੱਚਦੇ ਨੇ
[00:20.00]
[00:23.00]अपना गाना चलाओ और आसमान देखो
[00:27.00]ज़िंदगी की हर धुन में रंग है
[00:31.00]ਗੱਲ ਸੁਣ ਯਾਰ ਮੇਰੇ
[00:35.00]हम साथ गाएँगे
[00:39.00]मोहब्बत की बातें तारों के नीचे
[00:43.00]गाने के बोल LRCLIB से आते हैं
[00:47.00]स्टारलिट आज़माने के लिए शुक्रिया
[00:52.00]
`;

const DEMO_TRACK = new URLSearchParams(window.location.search).get('demo') === 'hindi'
  ? { title: 'Starlit Demo (Hindi)', lrc: DEMO_LRC_HINDI }
  : { title: 'Starlit Demo', lrc: DEMO_LRC };

export function demoLyrics() {
  return Promise.resolve({
    status: 'synced',
    synced: parseLrc(DEMO_TRACK.lrc),
    plain: [],
    instrumental: false,
  });
}

export function startDemo({ onMedia, onSpectrum }) {
  const t0 = performance.now();

  setInterval(() => {
    const pos = ((performance.now() - t0) / 1000) % DEMO_DURATION;
    onMedia({
      title: DEMO_TRACK.title,
      artist: 'Starlit',
      album: 'Browser Preview',
      sourceApp: 'Demo',
      isAppleMusic: false,
      isPlaying: true,
      position: pos,
      duration: DEMO_DURATION,
      thumbnailId: 0,
    });
  }, 250);

  let lastBeat = -1;
  setInterval(() => {
    const t = (performance.now() - t0) / 1000;
    const beatIdx = Math.floor(t * 2);
    const pulse = Math.exp(-((t * 2) % 1) * 6);
    const isBeat = beatIdx !== lastBeat;
    lastBeat = beatIdx;
    onSpectrum({
      bass: 0.2 + 0.6 * pulse,
      mid: 0.4 + 0.2 * Math.sin(t * 3),
      treble: 0.3 + 0.2 * Math.sin(t * 7),
      rms: 0.35 + 0.3 * pulse,
      beat: isBeat ? 0.8 : 0,
      onset: isBeat ? 0.6 : 0,
    });
  }, 33);
}
