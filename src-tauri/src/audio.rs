use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{Sample, SampleFormat, SupportedStreamConfig};
use rustfft::{num_complex::Complex, FftPlanner};
use serde::Serialize;
use std::collections::VecDeque;
use std::sync::{
    atomic::{AtomicBool, AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const FFT_SIZE: usize = 2048;
/// Analysis/emit rate. A fixed-deadline loop keeps the cadence even instead of drifting
/// with `sleep` jitter.
const FRAME_INTERVAL: Duration = Duration::from_micros(16_667);
/// If the loopback device stops delivering samples (Windows does this when nothing is
/// playing) for this long, treat it as silence instead of re-analyzing stale samples.
const STALL_TIMEOUT: Duration = Duration::from_millis(120);

/// Total samples pushed by the audio callback; lets the analysis thread tell fresh audio
/// from a stalled stream.
static SAMPLES_PUSHED: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SpectrumPayload {
    pub bass: f32,
    pub mid: f32,
    pub treble: f32,
    pub rms: f32,
    pub beat: f32,
    /// Spectral-flux onset (note/syllable/hit attack) strength, 0 when none this frame.
    /// The frontend snaps lyric word changes to these so words land on the music.
    pub onset: f32,
}

fn push_mono_samples<T: Sample>(
    data: &[T],
    channels: usize,
    ring: &Arc<Mutex<VecDeque<f32>>>,
) where
    f32: cpal::FromSample<T>,
{
    if data.is_empty() || channels == 0 {
        return;
    }

    if let Ok(mut buf) = ring.try_lock() {
        for frame in data.chunks(channels) {
            let mut sum = 0.0_f32;
            for &s in frame {
                sum += f32::from_sample(s);
            }
            let mono = sum / (frame.len() as f32);
            if buf.len() >= FFT_SIZE * 2 {
                buf.pop_front();
            }
            buf.push_back(mono);
        }
        SAMPLES_PUSHED.fetch_add((data.len() / channels) as u64, Ordering::Relaxed);
    }
}

fn build_loopback_stream(
    ring: Arc<Mutex<VecDeque<f32>>>,
    stream_broken: Arc<AtomicBool>,
) -> Option<(cpal::Stream, u32, String)> {
    let host = cpal::default_host();
    let device = host.default_output_device()?;
    let device_name = device.name().unwrap_or_else(|_| "Default Output".to_string());
    let conf: SupportedStreamConfig = device.default_output_config().ok()?;
    let sample_format = conf.sample_format();
    let config: cpal::StreamConfig = conf.into();
    let channels = config.channels as usize;
    let sample_rate = config.sample_rate.0;

    let broken_flag = stream_broken.clone();
    let err_fn = move |_err| {
        broken_flag.store(true, Ordering::Relaxed);
    };

    let stream = match sample_format {
        SampleFormat::F32 => device.build_input_stream(
            &config,
            move |data: &[f32], _| push_mono_samples(data, channels, &ring),
            err_fn,
            None,
        ),
        SampleFormat::I16 => device.build_input_stream(
            &config,
            move |data: &[i16], _| push_mono_samples(data, channels, &ring),
            err_fn,
            None,
        ),
        SampleFormat::U16 => device.build_input_stream(
            &config,
            move |data: &[u16], _| push_mono_samples(data, channels, &ring),
            err_fn,
            None,
        ),
        _ => return None,
    }
    .ok()?;

    if stream.play().is_err() {
        return None;
    }

    Some((stream, sample_rate, device_name))
}

pub fn spawn_audio_loopback(app: AppHandle) {
    std::thread::spawn(move || {
        let ring = Arc::new(Mutex::new(VecDeque::with_capacity(FFT_SIZE * 2)));
        let stream_broken = Arc::new(AtomicBool::new(false));

        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(FFT_SIZE);

        let hann: Vec<f32> = (0..FFT_SIZE)
            .map(|i| {
                0.5 * (1.0 - (2.0 * std::f32::consts::PI * i as f32 / (FFT_SIZE - 1) as f32).cos())
            })
            .collect();

        let mut active_stream = build_loopback_stream(ring.clone(), stream_broken.clone());
        let mut last_device_check = Instant::now();
        let mut avg_bass = 0.05_f32;
        let mut last_beat = Instant::now();
        let mut agc_peak = 0.25_f32;

        let mut next_frame = Instant::now();
        let mut last_pushed = 0_u64;
        let mut last_fresh = Instant::now();
        let mut sent_silence = false;
        let mut fft_buf: Vec<Complex<f32>> = vec![Complex::new(0.0, 0.0); FFT_SIZE];
        let mut prev_mag: Vec<f32> = vec![0.0; FFT_SIZE / 2];
        let mut flux_mean = 0.0_f32;
        let mut flux_var = 0.0_f32;
        let mut last_onset = Instant::now();

        // Emit an all-zero frame once, rather than every tick, when there's nothing to show.
        let emit_silence = |app: &AppHandle, sent: &mut bool| {
            if !*sent {
                let _ = app.emit("audio-spectrum", SpectrumPayload::default());
                *sent = true;
            }
        };

        loop {
            next_frame += FRAME_INTERVAL;
            let now = Instant::now();
            if next_frame > now {
                std::thread::sleep(next_frame - now);
            } else if now - next_frame > FRAME_INTERVAL * 4 {
                // Fell far behind (e.g. system sleep); resync instead of bursting.
                next_frame = now;
            }

            // Recover or detect output device changes every 2.5 seconds
            if active_stream.is_none()
                || stream_broken.load(Ordering::Relaxed)
                || last_device_check.elapsed() > Duration::from_secs(2)
            {
                last_device_check = Instant::now();
                let should_rebuild = if stream_broken.swap(false, Ordering::Relaxed)
                    || active_stream.is_none()
                {
                    true
                } else if let Some((_, _, ref cur_name)) = active_stream {
                    cpal::default_host()
                        .default_output_device()
                        .and_then(|d| d.name().ok())
                        .map(|n| &n != cur_name)
                        .unwrap_or(false)
                } else {
                    false
                };

                if should_rebuild {
                    drop(active_stream.take());
                    active_stream = build_loopback_stream(ring.clone(), stream_broken.clone());
                }
            }

            let sample_rate = active_stream.as_ref().map(|(_, sr, _)| *sr).unwrap_or(48_000);

            let pushed = SAMPLES_PUSHED.load(Ordering::Relaxed);
            if pushed != last_pushed {
                last_pushed = pushed;
                last_fresh = Instant::now();
            } else if last_fresh.elapsed() > STALL_TIMEOUT {
                emit_silence(&app, &mut sent_silence);
                continue;
            }

            let mut rms_acc = 0.0_f32;
            {
                let mut guard = match ring.lock() {
                    Ok(g) => g,
                    Err(_) => continue,
                };
                if guard.len() < FFT_SIZE {
                    // Still filling after a (re)start; keep showing the last frame.
                    continue;
                }
                // Keep only the newest window so the callback's buffer stays small.
                if guard.len() > FFT_SIZE {
                    let excess = guard.len() - FFT_SIZE;
                    guard.drain(0..excess);
                }
                for (i, (&s, slot)) in guard.iter().zip(fft_buf.iter_mut()).enumerate() {
                    rms_acc += s * s;
                    *slot = Complex::new(s * hann[i], 0.0);
                }
            }

            let raw_rms = (rms_acc / FFT_SIZE as f32).sqrt();
            if raw_rms < 0.0002 {
                emit_silence(&app, &mut sent_silence);
                continue;
            }
            sent_silence = false;

            fft.process(&mut fft_buf);

            let hz_per_bin = (sample_rate as f32) / (FFT_SIZE as f32);
            let half = FFT_SIZE / 2;

            let band_energy = |low_hz: f32, high_hz: f32| -> f32 {
                let b0 = ((low_hz / hz_per_bin).floor() as usize).clamp(1, half - 1);
                let b1 = ((high_hz / hz_per_bin).ceil() as usize).clamp(b0 + 1, half);
                let mut sum = 0.0_f32;
                for c in &fft_buf[b0..b1] {
                    sum += c.norm() / (FFT_SIZE as f32);
                }
                sum / ((b1 - b0) as f32).sqrt()
            };

            let raw_bass = band_energy(24.0, 240.0) * 3.4;
            let raw_mid = band_energy(240.0, 2400.0) * 4.8;
            let raw_treble = band_energy(2400.0, 14000.0) * 6.5;

            let frame_peak = raw_bass.max(raw_mid).max(raw_treble).max(0.05);
            agc_peak = (agc_peak * 0.992).max(frame_peak * 0.85).max(0.08);

            let bass = ((raw_bass / agc_peak) * 1.1).tanh().clamp(0.0, 1.0);
            let mid = ((raw_mid / agc_peak) * 1.1).tanh().clamp(0.0, 1.0);
            let treble = ((raw_treble / agc_peak) * 1.1).tanh().clamp(0.0, 1.0);
            let rms = (raw_rms * 4.5).tanh().clamp(0.0, 1.0);

            avg_bass = avg_bass * 0.92 + bass * 0.08;
            let beat = if bass > avg_bass * 1.32
                && bass > 0.24
                && last_beat.elapsed() > Duration::from_millis(180)
            {
                last_beat = Instant::now();
                ((bass - avg_bass) * 2.2).clamp(0.35, 1.0)
            } else {
                0.0
            };

            // Onsets: positive change in log-magnitude across the vocal/instrument range
            // (150 Hz-5 kHz), compared against an adaptive mean + 1.5 std threshold.
            let f0 = ((150.0 / hz_per_bin) as usize).max(1);
            let f1 = ((5000.0 / hz_per_bin) as usize).clamp(f0 + 1, half);
            let mut flux = 0.0_f32;
            for k in f0..f1 {
                let m = (1.0 + 100.0 * fft_buf[k].norm() / FFT_SIZE as f32).ln();
                let d = m - prev_mag[k];
                if d > 0.0 {
                    flux += d;
                }
                prev_mag[k] = m;
            }
            flux /= (f1 - f0) as f32;
            let threshold = flux_mean + 1.5 * flux_var.sqrt();
            let onset = if flux > threshold
                && flux > 1e-4
                && last_onset.elapsed() > Duration::from_millis(90)
            {
                last_onset = Instant::now();
                ((flux - threshold) / (threshold + 1e-6)).clamp(0.2, 1.0)
            } else {
                0.0
            };
            let dev = flux - flux_mean;
            flux_mean += dev * 0.05;
            flux_var = flux_var * 0.95 + dev * dev * 0.05;

            let _ = app.emit(
                "audio-spectrum",
                SpectrumPayload {
                    bass,
                    mid,
                    treble,
                    rms,
                    beat,
                    onset,
                },
            );
        }
    });
}
