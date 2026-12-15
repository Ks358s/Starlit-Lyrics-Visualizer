use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

/// Latest album art as a data URL. Kept out of `media-update` so the large base64 string
/// isn't re-serialized and re-parsed several times a second; the frontend fetches it via
/// `get_album_art` only when `thumbnail_id` changes.
static ALBUM_ART: Mutex<Option<String>> = Mutex::new(None);

#[tauri::command]
pub fn get_album_art() -> Option<String> {
    ALBUM_ART.lock().ok().and_then(|g| g.clone())
}

#[derive(Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MediaPayload {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub source_app: String,
    pub is_apple_music: bool,
    pub is_playing: bool,
    pub position: f64,
    pub duration: f64,
    /// Changes whenever the album art changes; 0 means no art.
    pub thumbnail_id: u64,
}

#[cfg(target_os = "windows")]
mod win_impl {
    use super::{MediaPayload, ALBUM_ART};
    use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
    use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as MediaSession,
        GlobalSystemMediaTransportControlsSessionManager as MediaSessionManager,
        GlobalSystemMediaTransportControlsSessionMediaProperties as MediaProperties,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus,
    };
    use windows::Storage::Streams::DataReader;
    use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};

    pub fn init_winrt() {
        unsafe {
            let _ = RoInitialize(RO_INIT_MULTITHREADED);
        }
    }

    struct CachedThumb {
        key: String,
        track_started: Instant,
        prev_data_url: Option<String>,
        data_url: Option<String>,
        last_attempt: Instant,
        settled: bool,
        id: u64,
    }

    fn detect_mime(bytes: &[u8], fallback: &str) -> String {
        if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
            "image/png".to_string()
        } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
            "image/jpeg".to_string()
        } else if bytes.starts_with(b"GIF8") {
            "image/gif".to_string()
        } else if bytes.starts_with(b"BM") {
            "image/bmp".to_string()
        } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
            "image/webp".to_string()
        } else if fallback.starts_with("image/") {
            fallback.to_string()
        } else {
            "image/jpeg".to_string()
        }
    }

    fn read_thumbnail(props: &MediaProperties) -> Option<String> {
        let thumb_ref = props.Thumbnail().ok()?;
        let stream = thumb_ref.OpenReadAsync().ok()?.get().ok()?;
        let content_type = stream
            .ContentType()
            .map(|c| c.to_string_lossy())
            .unwrap_or_default();

        let input = stream.GetInputStreamAt(0).ok()?;
        let reader = DataReader::CreateDataReader(&input).ok()?;

        let mut bytes: Vec<u8> = Vec::new();
        let reported_size = stream.Size().unwrap_or(0);

        if reported_size > 0 && reported_size <= 8 * 1024 * 1024 {
            let loaded = reader.LoadAsync(reported_size as u32).ok()?.get().ok()?;
            if loaded > 0 {
                bytes.resize(loaded as usize, 0);
                reader.ReadBytes(&mut bytes).ok()?;
            }
        } else {
            let chunk: u32 = 65536;
            while bytes.len() < 8 * 1024 * 1024 {
                let loaded = reader.LoadAsync(chunk).ok()?.get().ok()?;
                if loaded == 0 {
                    break;
                }
                let mut part = vec![0u8; loaded as usize];
                reader.ReadBytes(&mut part).ok()?;
                bytes.extend_from_slice(&part);
                if loaded < chunk {
                    break;
                }
            }
        }

        if bytes.is_empty() {
            return None;
        }

        let mime = detect_mime(&bytes, &content_type);
        Some(format!("data:{};base64,{}", mime, BASE64.encode(&bytes)))
    }

    pub struct MediaPoller {
        manager: Option<MediaSessionManager>,
        cached_thumb: CachedThumb,
    }

    impl MediaPoller {
        pub fn new() -> Self {
            Self {
                manager: None,
                cached_thumb: CachedThumb {
                    key: String::new(),
                    track_started: Instant::now(),
                    prev_data_url: None,
                    data_url: None,
                    last_attempt: Instant::now() - Duration::from_secs(10),
                    settled: false,
                    id: 0,
                },
            }
        }

        fn ensure_manager(&mut self) -> Option<&MediaSessionManager> {
            if self.manager.is_none() {
                if let Ok(op) = MediaSessionManager::RequestAsync() {
                    if let Ok(mgr) = op.get() {
                        self.manager = Some(mgr);
                    }
                }
            }
            self.manager.as_ref()
        }

        fn is_session_playing(session: &MediaSession) -> bool {
            session
                .GetPlaybackInfo()
                .and_then(|info| info.PlaybackStatus())
                .map(|status| status == PlaybackStatus::Playing)
                .unwrap_or(false)
        }

        fn pick_session(manager: &MediaSessionManager) -> Option<(MediaSession, String, bool)> {
            let mut fallback_apple: Option<(MediaSession, String)> = None;
            let mut fallback_playing: Option<(MediaSession, String)> = None;

            if let Ok(sessions) = manager.GetSessions() {
                if let Ok(count) = sessions.Size() {
                    for i in 0..count {
                        if let Ok(session) = sessions.GetAt(i) {
                            let app_id = session
                                .SourceAppUserModelId()
                                .map(|s| s.to_string_lossy())
                                .unwrap_or_default();
                            let lower = app_id.to_lowercase();
                            let is_apple = lower.contains("applemusic") || lower.contains("apple");
                            let playing = Self::is_session_playing(&session);

                            if is_apple && playing {
                                return Some((session, app_id, true));
                            }
                            if is_apple && fallback_apple.is_none() {
                                fallback_apple = Some((session, app_id));
                            } else if playing && fallback_playing.is_none() {
                                fallback_playing = Some((session, app_id));
                            }
                        }
                    }
                }
            }

            if let Some((s, id)) = fallback_playing {
                return Some((s, id, false));
            }
            if let Some((s, id)) = fallback_apple {
                return Some((s, id, true));
            }

            if let Ok(current) = manager.GetCurrentSession() {
                let app_id = current
                    .SourceAppUserModelId()
                    .map(|s| s.to_string_lossy())
                    .unwrap_or_default();
                let lower = app_id.to_lowercase();
                let is_apple = lower.contains("applemusic") || lower.contains("apple");
                return Some((current, app_id, is_apple));
            }

            None
        }

        pub fn poll(&mut self) -> MediaPayload {
            let Some(manager) = self.ensure_manager() else {
                return MediaPayload::default();
            };

            let Some((session, source_app, is_apple_music)) = Self::pick_session(manager) else {
                return MediaPayload::default();
            };

            let is_playing = Self::is_session_playing(&session);

            let (mut position, duration) = if let Ok(tl) = session.GetTimelineProperties() {
                let pos_ticks = tl.Position().map(|t| t.Duration).unwrap_or(0);
                let end_ticks = tl.EndTime().map(|t| t.Duration).unwrap_or(0);
                let last_updated = tl.LastUpdatedTime().map(|d| d.UniversalTime).unwrap_or(0);

                let mut pos_sec = (pos_ticks.max(0) as f64) / 10_000_000.0;
                let dur_sec = (end_ticks.max(0) as f64) / 10_000_000.0;

                if is_playing && last_updated > 0 {
                    if let Ok(now_unix) = SystemTime::now().duration_since(UNIX_EPOCH) {
                        let now_filetime =
                            (now_unix.as_nanos() / 100) as i64 + 116_444_736_000_000_000_i64;
                        let delta_sec = ((now_filetime - last_updated) as f64) / 10_000_000.0;
                        if (-2.0..600.0).contains(&delta_sec) {
                            pos_sec += delta_sec.max(0.0);
                        }
                    }
                }
                if dur_sec > 0.0 {
                    pos_sec = pos_sec.min(dur_sec);
                }
                (pos_sec, dur_sec)
            } else {
                (0.0, 0.0)
            };

            if position < 0.0 {
                position = 0.0;
            }

            let Ok(props_op) = session.TryGetMediaPropertiesAsync() else {
                return MediaPayload::default();
            };
            let Ok(props) = props_op.get() else {
                return MediaPayload::default();
            };

            let title = props
                .Title()
                .map(|s| s.to_string_lossy().trim().to_string())
                .unwrap_or_default();
            let artist = props
                .Artist()
                .map(|s| s.to_string_lossy().trim().to_string())
                .unwrap_or_default();
            let album = props
                .AlbumTitle()
                .map(|s| s.to_string_lossy().trim().to_string())
                .unwrap_or_default();

            let thumb_key = format!("{}::{}::{}", title, artist, album);
            if thumb_key != self.cached_thumb.key {
                self.cached_thumb.prev_data_url = self.cached_thumb.data_url.clone();
                self.set_art(None);
                self.cached_thumb.key = thumb_key;
                self.cached_thumb.track_started = Instant::now();
                self.cached_thumb.last_attempt = Instant::now() - Duration::from_secs(10);
                self.cached_thumb.settled = false;
            }

            // Apple Music often keeps the previous song's thumbnail in SMTC for ~400-1200ms after
            // updating Title/Artist. Keep polling until we get fresh bytes or 4s elapse.
            if !title.is_empty()
                && !self.cached_thumb.settled
                && self.cached_thumb.last_attempt.elapsed() >= Duration::from_millis(400)
            {
                self.cached_thumb.last_attempt = Instant::now();
                if let Some(url) = read_thumbnail(&props) {
                    let is_stale_prev = self
                        .cached_thumb
                        .prev_data_url
                        .as_deref()
                        .is_some_and(|prev| prev == url.as_str());

                    if !is_stale_prev
                        || self.cached_thumb.track_started.elapsed() >= Duration::from_secs(3)
                    {
                        // Fresh art, or the same album cover across consecutive songs
                        self.set_art(Some(url));
                        self.cached_thumb.settled = true;
                    }
                } else if self.cached_thumb.track_started.elapsed() >= Duration::from_secs(6) {
                    self.cached_thumb.settled = true;
                }
            }

            MediaPayload {
                title,
                artist,
                album,
                source_app,
                is_apple_music,
                is_playing,
                position,
                duration,
                thumbnail_id: if self.cached_thumb.data_url.is_some() {
                    self.cached_thumb.id
                } else {
                    0
                },
            }
        }

        fn set_art(&mut self, url: Option<String>) {
            if url.is_some() {
                self.cached_thumb.id = self.cached_thumb.id.wrapping_add(1).max(1);
            }
            if let Ok(mut g) = ALBUM_ART.lock() {
                *g = url.clone();
            }
            self.cached_thumb.data_url = url;
        }
    }
}

pub fn spawn_media_poller(app: AppHandle) {
    std::thread::spawn(move || {
        #[cfg(target_os = "windows")]
        {
            win_impl::init_winrt();
            let mut poller = win_impl::MediaPoller::new();
            loop {
                let payload = poller.poll();
                let _ = app.emit("media-update", &payload);
                // The frontend extrapolates playback position between updates, so 4 Hz is plenty.
                std::thread::sleep(Duration::from_millis(250));
            }
        }

        #[cfg(not(target_os = "windows"))]
        {
            loop {
                let _ = app.emit("media-update", &MediaPayload::default());
                std::thread::sleep(Duration::from_secs(2));
            }
        }
    });
}
