import './styles.css';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { StarryEngine } from './visualizer/StarryEngine.js';
import { ControlsBar } from './ui/ControlsBar.js';
import { mountCustomizerPanel } from './ui/CustomizerPanel.js';
import {
  cueProgress,
  fetchTrackLyrics,
  spreadPlainLyrics,
  wordIndexAt,
  SYNC_LEAD,
} from './lyrics/lrcClient.js';
import { isTauri, demoLyrics, startDemo } from './demo.js';
import { TempoTracker } from './lyrics/tempo.js';
import { LineTracker } from './lyrics/lineTiming.js';
import { isIndicScript, romanizeCues } from './lyrics/transliterate.js';

const getLyrics = isTauri ? fetchTrackLyrics : demoLyrics;

const params = new URLSearchParams(window.location.search);
if (params.get('view') === 'customizer') {
  mountCustomizerPanel();
} else {
  startVisualizer();
}

function startVisualizer() {
  const appEl = document.getElementById('app');
  const glCanvas = document.getElementById('gl-canvas');
  const fxSvg = document.getElementById('fx-svg');
  const lyricStage = document.getElementById('lyric-stage');
  const edgeGlowEl = document.getElementById('edge-glow');
  const engine = new StarryEngine(glCanvas, fxSvg, lyricStage, edgeGlowEl);

  const lockDayEl = document.getElementById('lock-day');
  const lockDateEl = document.getElementById('lock-date');
  const lockTimeEl = document.getElementById('lock-time');

  const updateLockClock = () => {
    const d = new Date();
    const days = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
    const months = [
      'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
      'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
    ];
    lockDayEl.textContent = days[d.getDay()];
    lockDateEl.textContent = `${d.getDate()} ${months[d.getMonth()]}, ${d.getFullYear()}`;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    lockTimeEl.textContent = `${hh}:${mm}`;
  };
  updateLockClock();
  setInterval(updateLockClock, 5000);

  const targetAudio = { bass: 0, mid: 0, treble: 0, rms: 0, beat: 0, onset: 0 };
  const smoothAudio = { bass: 0, mid: 0, treble: 0, rms: 0, beat: 0, onset: 0 };
  let lastOnsetAt = -1e9;

  let currentMedia = null;
  let lastPlayingState = false;

  // Playback clock. It advances smoothly between the 4 Hz media updates and corrects drift
  // by running slightly fast or slow instead of jumping, so it never steps backwards (which
  // made lyric lines flip back and forth). Only a real seek or a big drift snaps it.
  const clock = { pos: 0, rate: 1, at: performance.now(), playing: false, duration: 0 };
  function tickClock(now) {
    if (clock.playing) {
      clock.pos += ((now - clock.at) / 1000) * clock.rate;
      if (clock.duration > 0) clock.pos = Math.min(clock.duration, clock.pos);
    }
    clock.at = now;
  }
  function snapClock(pos, now) {
    clock.pos = Math.max(0, pos);
    clock.rate = 1;
    clock.at = now;
  }

  // Which word is lit. Advances when the timing says so, but if the music has an attack
  // (onset/beat) just before that, it advances on the attack instead, so words land on the
  // syllable rather than on an evenly spaced guess.
  const wordTrack = { cue: -1, word: 0 };

  // Which line is shown: early by a fraction of a beat, snapped onto attacks (see lineTiming.js).
  const lineTrack = new LineTracker();
  const tempo = new TempoTracker();
  let currentTrackKey = '';
  let fetchedWithDuration = false;
  let lyricOffset = 0;
  let lyricScript = 'roman';
  let lyricsData = { status: 'idle', synced: [], plain: [], instrumental: false };
  let albumArtId = 0;

  const controls = new ControlsBar({
    onConfigUpdate: (cfg) => {
      engine.applyConfig(cfg);
      lyricOffset = Number(cfg.lyricOffset || 0);
      lyricScript = cfg.lyricScript || 'roman';
    },
    onAlbumArtLoaded: (img, dataUrl) => engine.setAlbumImage(img, dataUrl),
  });

  const syncSize = () => {
    const w = appEl.clientWidth || window.innerWidth;
    const h = appEl.clientHeight || window.innerHeight;
    engine.resize(w, h);
  };
  new ResizeObserver(syncSize).observe(appEl);
  window.addEventListener('resize', syncSize);

  function getLivePlaybackPos() {
    if (!currentMedia || !currentMedia.title) return 0;
    return Math.max(0, clock.pos);
  }

  function onSpectrum(payload) {
    if (!payload) return;
    targetAudio.bass = payload.bass ?? 0;
    targetAudio.mid = payload.mid ?? 0;
    targetAudio.treble = payload.treble ?? 0;
    targetAudio.rms = payload.rms ?? 0;
    if (payload.beat > targetAudio.beat) {
      targetAudio.beat = payload.beat;
    }
    if (payload.beat > 0) tempo.beat(performance.now() / 1000);
    if (payload.onset > 0 || payload.beat > 0) {
      lastOnsetAt = performance.now();
      targetAudio.onset = Math.max(targetAudio.onset, payload.onset || payload.beat);
    }
  }

  async function onMediaUpdate(media) {
    const now = performance.now();
    currentMedia = media;

    // Album art comes separately, and only when it changes, to keep this event tiny.
    const artId = media?.thumbnailId || 0;
    if (artId !== albumArtId) {
      albumArtId = artId;
      if (artId === 0) {
        controls.setAlbumArt('');
      } else {
        invoke('get_album_art')
          .then((url) => {
            if (albumArtId === artId) controls.setAlbumArt(url || '');
          })
          .catch(() => {});
      }
    }

    if (!media || !media.title) {
      if (currentTrackKey !== '') {
        currentTrackKey = '';
        fetchedWithDuration = false;
        snapClock(0, now);
        clock.playing = false;
        lastPlayingState = false;
        lyricsData = { status: 'idle', synced: [], plain: [], instrumental: false };
        controls.setLyricsStatus('idle');
      }
      controls.updateMedia(null, 0);
      return;
    }

    const baseKey = `${media.title}::${media.artist}`;
    const reportedPos = media.position || 0;
    const reportedDur = Math.round(media.duration || 0);
    const isPlaying = Boolean(media.isPlaying);

    if (baseKey !== currentTrackKey) {
      currentTrackKey = baseKey;
      fetchedWithDuration = reportedDur > 0;
      snapClock(reportedPos, now);
      clock.playing = isPlaying;
      clock.duration = media.duration || 0;
      lastPlayingState = isPlaying;
      wordTrack.cue = -1;
      lineTrack.reset();
      tempo.reset();
      engine.resetLyricsMotion(media.title, media.artist);
      lyricsData = { status: 'searching', synced: [], plain: [], instrumental: false };
      controls.setLyricsStatus('searching');

      const fetched = await getLyrics(media.title, media.artist, media.album, media.duration);
      if (baseKey === currentTrackKey) {
        lyricsData = fetched;
        controls.setLyricsStatus(fetched.status);
      }
    } else {
      if (!fetchedWithDuration && reportedDur > 0) {
        fetchedWithDuration = true;
        const refined = await getLyrics(media.title, media.artist, media.album, media.duration);
        if (baseKey === currentTrackKey && refined.synced.length > 0) {
          lyricsData = refined;
          controls.setLyricsStatus(refined.status);
        }
      }

      tickClock(now);
      clock.duration = media.duration || 0;
      const drift = reportedPos - clock.pos;
      if (isPlaying !== lastPlayingState || !isPlaying || Math.abs(drift) > 1.0) {
        // Play/pause, a seek, or the clock is badly off: jump to the reported position.
        snapClock(reportedPos, now);
        clock.playing = isPlaying;
        lastPlayingState = isPlaying;
        if (Math.abs(drift) > 1.0) {
          wordTrack.cue = -1;
          lineTrack.reset();
        }
      } else {
        // Small drift: catch up over ~1-2 s by changing speed by at most 8%.
        clock.rate = 1 + Math.max(-0.08, Math.min(0.08, drift * 0.6));
      }
    }
  }

  if (isTauri) {
    listen('audio-spectrum', (e) => onSpectrum(e.payload)).catch((err) =>
      console.warn('audio-spectrum listener failed:', err)
    );
    listen('media-update', (e) => onMediaUpdate(e.payload)).catch((err) =>
      console.warn('media-update listener failed:', err)
    );
  } else {
    startDemo({ onMedia: onMediaUpdate, onSpectrum });
  }

  // Unsynced lyrics get evenly spread timings (recomputed only when lyrics/duration change).
  const plainTimed = { src: null, dur: 0, cues: [] };
  function lyricCues() {
    if (lyricsData.synced.length > 0) return inChosenScript(lyricsData.synced);
    if (lyricsData.plain.length === 0 || !(clock.duration > 0)) return [];
    if (plainTimed.src !== lyricsData.plain || plainTimed.dur !== clock.duration) {
      plainTimed.src = lyricsData.plain;
      plainTimed.dur = clock.duration;
      plainTimed.cues = spreadPlainLyrics(lyricsData.plain, clock.duration);
    }
    return inChosenScript(plainTimed.cues);
  }

  // Hindi/Punjabi lyrics in Devanagari/Gurmukhi get a Hinglish copy (made once per lyrics),
  // shown unless the user picked "Native". Lyrics in other languages pass through unchanged.
  const romanCache = new WeakMap();
  function inChosenScript(cues) {
    if (lyricScript === 'native' || cues.length === 0) return cues;
    let roman = romanCache.get(cues);
    if (!roman) {
      roman = isIndicScript(cues.map((c) => c.text).join(' ')) ? romanizeCues(cues) : cues;
      romanCache.set(cues, roman);
    }
    return roman;
  }

  let lastFrame = performance.now();
  const startTime = lastFrame;

  function animate(now) {
    requestAnimationFrame(animate);

    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    const elapsed = (now - startTime) / 1000;

    tickClock(now);
    const livePos = getLivePlaybackPos();

    const attack = 1 - Math.exp(-dt * 26);
    const release = 1 - Math.exp(-dt * 10);
    smoothAudio.bass += (targetAudio.bass - smoothAudio.bass) * (targetAudio.bass > smoothAudio.bass ? attack : release);
    smoothAudio.mid += (targetAudio.mid - smoothAudio.mid) * (targetAudio.mid > smoothAudio.mid ? attack : release);
    smoothAudio.treble +=
      (targetAudio.treble - smoothAudio.treble) * (targetAudio.treble > smoothAudio.treble ? attack : release);
    smoothAudio.rms += (targetAudio.rms - smoothAudio.rms) * (targetAudio.rms > smoothAudio.rms ? attack : release);
    smoothAudio.beat += (targetAudio.beat - smoothAudio.beat) * (1 - Math.exp(-dt * 18));
    targetAudio.beat *= Math.exp(-dt * 12);
    smoothAudio.onset = Math.max(targetAudio.onset, smoothAudio.onset * Math.exp(-dt * 9));
    targetAudio.onset = 0;

    const cues = lyricCues();
    const lyricPos = livePos + lyricOffset;
    const activeIndex = lineTrack.pick(cues, lyricPos, tempo.period, (now - lastOnsetAt) / 1000);
    const { progress: lineProgress, wordIndex } =
      activeIndex >= 0 ? cueProgress(cues[activeIndex], lyricPos) : { progress: 0, wordIndex: -1 };

    let activeWord = 0;
    if (activeIndex >= 0) {
      const words = cues[activeIndex].words || [];
      if (wordTrack.cue !== activeIndex) {
        wordTrack.cue = activeIndex;
        wordTrack.word = Math.max(0, wordIndex);
      } else if (words.length > 0) {
        const onsetRecent = now - lastOnsetAt < 70;
        // Exact word timings (enhanced LRC) are trusted as-is; estimates may move early
        // onto an attack up to 220 ms before the guessed boundary.
        const lookahead = cues[activeIndex].wordTimed ? 0 : 0.22;
        const ahead = wordIndexAt(words, lyricPos + SYNC_LEAD + lookahead);
        if (wordIndex > wordTrack.word) wordTrack.word = wordIndex;
        else if (onsetRecent && ahead > wordTrack.word) wordTrack.word += 1;
      }
      activeWord = wordTrack.word;
    }

    controls.updateMedia(currentMedia, livePos);
    controls.updateAudioMeters(smoothAudio);

    engine.update(dt, elapsed, smoothAudio, {
      cues,
      activeIndex,
      lineProgress,
      activeWord,
      trackTitle: currentMedia?.title || '',
      trackArtist: currentMedia?.artist || '',
      status: lyricsData.status,
      isPlaying: Boolean(currentMedia?.isPlaying),
      beatPeriod: tempo.period,
      // Time until the next line: fast verses get quicker animations so they keep up.
      lineGap:
        activeIndex >= 0 && activeIndex + 1 < cues.length
          ? cues[activeIndex + 1].time - cues[activeIndex].time
          : 4,
    });
  }

  requestAnimationFrame(animate);
}
