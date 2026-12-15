use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LrcLibResponse {
    track_name: Option<String>,
    artist_name: Option<String>,
    duration: Option<f64>,
    instrumental: Option<bool>,
    plain_lyrics: Option<String>,
    synced_lyrics: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsResult {
    pub status: String,
    pub synced_lyrics: Option<String>,
    pub plain_lyrics: Option<String>,
    pub instrumental: bool,
    pub track_name: Option<String>,
    pub artist_name: Option<String>,
}

/// Search results whose length differs from the playing track by more than this are ignored.
const MAX_DURATION_DIFF_SEC: f64 = 8.0;

fn build_result(item: LrcLibResponse) -> LyricsResult {
    let instrumental = item.instrumental.unwrap_or(false);
    let status = if item.synced_lyrics.as_deref().is_some_and(|s| !s.trim().is_empty()) {
        "synced"
    } else if instrumental {
        "instrumental"
    } else if item.plain_lyrics.as_deref().is_some_and(|s| !s.trim().is_empty()) {
        "plain"
    } else {
        "not_found"
    };

    LyricsResult {
        status: status.to_string(),
        synced_lyrics: item.synced_lyrics,
        plain_lyrics: item.plain_lyrics,
        instrumental,
        track_name: item.track_name,
        artist_name: item.artist_name,
    }
}

#[tauri::command]
pub async fn fetch_lyrics(
    title: String,
    artist: String,
    album: String,
    duration: i64,
    clean_title: String,
    clean_artist: String,
) -> Result<LyricsResult, String> {
    let client = reqwest::Client::builder()
        .user_agent("Starlit/1.0")
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .map_err(|e| e.to_string())?;

    // 1. Exact lookup via /api/get
    let mut get_params = vec![
        ("track_name", title.as_str()),
        ("artist_name", artist.as_str()),
    ];
    let dur_str = duration.to_string();
    if duration > 0 {
        get_params.push(("duration", dur_str.as_str()));
    }
    if !album.is_empty() {
        get_params.push(("album_name", album.as_str()));
    }

    if let Ok(resp) = client
        .get("https://lrclib.net/api/get")
        .query(&get_params)
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(item) = resp.json::<LrcLibResponse>().await {
                let res = build_result(item);
                if res.status == "synced" || res.instrumental {
                    return Ok(res);
                }
            }
        }
    }

    // 2. Fallback to cleaned title/artist via /api/get
    if clean_title != title || clean_artist != artist {
        let mut clean_params = vec![
            ("track_name", clean_title.as_str()),
            ("artist_name", clean_artist.as_str()),
        ];
        if duration > 0 {
            clean_params.push(("duration", dur_str.as_str()));
        }
        if let Ok(resp) = client
            .get("https://lrclib.net/api/get")
            .query(&clean_params)
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(item) = resp.json::<LrcLibResponse>().await {
                    let res = build_result(item);
                    if res.status == "synced" || res.instrumental {
                        return Ok(res);
                    }
                }
            }
        }
    }

    // 3. Broad search via /api/search preferring synced results closest in duration
    let search_q = format!("{} {}", clean_title, clean_artist);
    if let Ok(resp) = client
        .get("https://lrclib.net/api/search")
        .query(&[("q", search_q.as_str())])
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(items) = resp.json::<Vec<LrcLibResponse>>().await {
                // Search is fuzzy: without this a different song (or a much longer live/extended
                // cut) could win, and its lyrics would scroll out of sync with what's playing.
                let items: Vec<LrcLibResponse> = items
                    .into_iter()
                    .filter(|i| match (duration > 0, i.duration) {
                        (true, Some(d)) => (d - duration as f64).abs() <= MAX_DURATION_DIFF_SEC,
                        _ => true,
                    })
                    .collect();
                let best_synced = items
                    .iter()
                    .filter(|i| i.synced_lyrics.as_deref().is_some_and(|s| !s.trim().is_empty()))
                    .min_by(|a, b| {
                        let da = if duration > 0 {
                            (a.duration.unwrap_or(duration as f64) - duration as f64).abs()
                        } else {
                            0.0
                        };
                        let db = if duration > 0 {
                            (b.duration.unwrap_or(duration as f64) - duration as f64).abs()
                        } else {
                            0.0
                        };
                        da.partial_cmp(&db).unwrap_or(std::cmp::Ordering::Equal)
                    });

                if let Some(synced) = best_synced {
                    return Ok(LyricsResult {
                        status: "synced".to_string(),
                        synced_lyrics: synced.synced_lyrics.clone(),
                        plain_lyrics: synced.plain_lyrics.clone(),
                        instrumental: synced.instrumental.unwrap_or(false),
                        track_name: synced.track_name.clone(),
                        artist_name: synced.artist_name.clone(),
                    });
                }
                if let Some(first) = items.into_iter().next() {
                    return Ok(build_result(first));
                }
            }
        }
    }

    Ok(LyricsResult {
        status: "not_found".to_string(),
        synced_lyrics: None,
        plain_lyrics: None,
        instrumental: false,
        track_name: None,
        artist_name: None,
    })
}
