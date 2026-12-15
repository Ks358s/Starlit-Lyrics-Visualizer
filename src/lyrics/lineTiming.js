import { findActiveCue, SYNC_LEAD } from './lrcClient.js';

/**
 * Picks which lyric line to show. It switches a little before the line's timestamp (scaled
 * to the song's tempo) so the new line is already on screen when the singer starts it, and
 * if the music has a beat/attack just before that it switches on the attack, so line changes
 * land on the rhythm instead of at an arbitrary moment.
 */
export class LineTracker {
  constructor() {
    this.index = -1;
  }

  reset() {
    this.index = -1;
  }

  /**
   * @param cues        parsed lyric cues
   * @param lyricPos    playback position in seconds (offset already applied)
   * @param period      beat period in seconds (from TempoTracker)
   * @param attackAgo   seconds since the last beat/onset
   */
  pick(cues, lyricPos, period, attackAgo) {
    if (!cues || cues.length === 0) {
      this.index = -1;
      return -1;
    }
    // Show the line ~0.3 beat early (0.1-0.24 s) so its entrance animation finishes on the vocal.
    const lead = Math.min(0.24, Math.max(0.1, period * 0.3));
    // May come up to ~half a beat earlier still, but only onto a beat or attack.
    const snap = Math.min(0.22, period * 0.45);

    const byTime = findActiveCue(cues, lyricPos + lead).index;
    let idx = this.index;
    if (byTime > idx) {
      idx = byTime;
    } else if (idx >= cues.length || (idx >= 0 && lyricPos + SYNC_LEAD + lead + snap + 0.05 < cues[idx].time)) {
      idx = byTime; // seeked backwards, or the lyrics changed
    } else {
      const soon = findActiveCue(cues, lyricPos + lead + snap).index;
      if (soon === idx + 1 && attackAgo < 0.05) idx = soon;
    }
    this.index = idx;
    return idx;
  }
}
