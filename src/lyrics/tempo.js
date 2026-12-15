// Estimates a song's tempo from the beats the audio analysis reports, so lyric changes and
// animations can follow each song's own pace instead of fixed timings.
//
// Beat detection is bass-based and noisy (missed or extra beats), so this keeps the recent
// gaps between beats, folds them into one octave (0.33-1.0 s, i.e. 60-180 BPM: a gap of
// half or two beats still counts), and follows their median slowly.

const MIN_PERIOD = 0.33;
const MAX_PERIOD = 1.0;
const DEFAULT_PERIOD = 0.5; // 120 BPM until the song tells us otherwise

export class TempoTracker {
  constructor() {
    this.period = DEFAULT_PERIOD;
    this.confidence = 0;
    this.lastBeat = -1;
    this.gaps = [];
  }

  /** New track: forget the beat history but keep the last tempo as a starting guess. */
  reset() {
    this.lastBeat = -1;
    this.gaps = [];
    this.confidence = 0;
  }

  /** Call with the time (seconds) of each detected beat. */
  beat(t) {
    if (this.lastBeat >= 0) {
      let gap = t - this.lastBeat;
      if (gap > 2.0) {
        // A break or a quiet passage, not a beat gap.
        this.lastBeat = t;
        return;
      }
      while (gap < MIN_PERIOD) gap *= 2;
      while (gap > MAX_PERIOD) gap /= 2;
      this.gaps.push(gap);
      if (this.gaps.length > 24) this.gaps.shift();

      if (this.gaps.length >= 4) {
        const sorted = [...this.gaps].sort((a, b) => a - b);
        const median = sorted[sorted.length >> 1];
        this.period += (median - this.period) * 0.25;
        const steady = this.gaps.filter((g) => Math.abs(g - median) < median * 0.08).length;
        this.confidence = steady / this.gaps.length;
      }
    }
    this.lastBeat = t;
  }

  get bpm() {
    return 60 / this.period;
  }
}
