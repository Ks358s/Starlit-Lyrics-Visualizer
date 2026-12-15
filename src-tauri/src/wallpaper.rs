use tauri::WebviewWindow;

#[cfg(target_os = "windows")]
mod win_wp {
    use std::sync::Mutex;
    use tauri::WebviewWindow;
    use windows::core::w;
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromWindow, ScreenToClient, MONITORINFO, MONITOR_DEFAULTTOPRIMARY,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowExW, FindWindowW, GetSystemMetrics, GetWindowLongPtrW,
        GetWindowRect, SendMessageTimeoutW, SetParent, SetWindowLongPtrW, SetWindowPos,
        GWL_EXSTYLE, GWL_STYLE, HWND_BOTTOM, HWND_NOTOPMOST, SMTO_NORMAL, SM_CXSCREEN,
        SM_CYSCREEN, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOZORDER, SWP_SHOWWINDOW, WS_BORDER,
        WS_CAPTION, WS_CHILD, WS_CLIPCHILDREN, WS_CLIPSIBLINGS, WS_DLGFRAME, WS_EX_APPWINDOW,
        WS_EX_CLIENTEDGE, WS_EX_DLGMODALFRAME, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
        WS_EX_TRANSPARENT, WS_EX_WINDOWEDGE, WS_POPUP, WS_SIZEBOX, WS_THICKFRAME, WS_VISIBLE,
    };

    #[derive(Clone)]
    struct SavedWindowState {
        style: isize,
        ex_style: isize,
        rect: RECT,
    }

    static SAVED_STATE: Mutex<Option<SavedWindowState>> = Mutex::new(None);

    unsafe extern "system" fn enum_find_shell_view(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let out_ptr = lparam.0 as *mut HWND;
        if FindWindowExW(hwnd, HWND::default(), w!("SHELLDLL_DefView"), None)
            .is_ok_and(|h| !h.0.is_null())
        {
            *out_ptr = hwnd;
            return BOOL(0);
        }
        BOOL(1)
    }

    unsafe fn monitor_rect_in_parent(hwnd: HWND, parent: HWND) -> (i32, i32, i32, i32) {
        let hmon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTOPRIMARY);
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        let (left, top, width, height) = if GetMonitorInfoW(hmon, &mut mi).as_bool() {
            (
                mi.rcMonitor.left,
                mi.rcMonitor.top,
                (mi.rcMonitor.right - mi.rcMonitor.left).max(1),
                (mi.rcMonitor.bottom - mi.rcMonitor.top).max(1),
            )
        } else {
            (0, 0, GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN))
        };

        if !parent.0.is_null() {
            let mut pt = POINT { x: left, y: top };
            let _ = ScreenToClient(parent, &mut pt);
            (pt.x, pt.y, width, height)
        } else {
            (left, top, width, height)
        }
    }

    pub fn set_wallpaper_mode(win: &WebviewWindow, enable: bool) -> Result<bool, String> {
        let raw_hwnd = win.hwnd().map_err(|e| e.to_string())?;
        let hwnd = HWND(raw_hwnd.0);

        unsafe {
            if enable {
                let _ = win.unmaximize();
                let _ = win.set_fullscreen(false);
                let _ = win.set_always_on_top(false);

                {
                    let mut guard = SAVED_STATE.lock().map_err(|e| e.to_string())?;
                    if guard.is_none() {
                        let mut rect = RECT::default();
                        let _ = GetWindowRect(hwnd, &mut rect);
                        let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
                        let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                        *guard = Some(SavedWindowState {
                            style,
                            ex_style,
                            rect,
                        });
                    }
                }

                // Do NOT call win.set_decorations(false) here because Tauri queues async SetWindowPos
                // that re-clamps frame size after we position the child window. Strip frame flags directly.
                let progman = FindWindowW(w!("Progman"), None).unwrap_or_default();
                let mut result: usize = 0;
                if !progman.0.is_null() {
                    let _ = SendMessageTimeoutW(
                        progman,
                        0x052C,
                        WPARAM(0x0D),
                        LPARAM(0x1),
                        SMTO_NORMAL,
                        1000,
                        Some(&mut result),
                    );
                }

                let mut icons_host = HWND::default();
                let _ = EnumWindows(
                    Some(enum_find_shell_view),
                    LPARAM(&mut icons_host as *mut HWND as isize),
                );

                let classic_workerw = if !icons_host.0.is_null() && icons_host != progman {
                    FindWindowExW(HWND::default(), icons_host, w!("WorkerW"), None)
                        .unwrap_or_default()
                } else {
                    HWND::default()
                };

                let progman_shell_view = if !progman.0.is_null() {
                    FindWindowExW(progman, HWND::default(), w!("SHELLDLL_DefView"), None)
                        .unwrap_or_default()
                } else {
                    HWND::default()
                };

                let cur_style = GetWindowLongPtrW(hwnd, GWL_STYLE);
                let stripped_style = cur_style
                    & !((WS_CAPTION.0
                        | WS_THICKFRAME.0
                        | WS_BORDER.0
                        | WS_DLGFRAME.0
                        | WS_SIZEBOX.0
                        | WS_POPUP.0) as isize);

                let cur_ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                let clean_ex = (cur_ex
                    & !((WS_EX_APPWINDOW.0
                        | WS_EX_WINDOWEDGE.0
                        | WS_EX_CLIENTEDGE.0
                        | WS_EX_DLGMODALFRAME.0) as isize))
                    | (WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0 | WS_EX_TRANSPARENT.0) as isize;

                if !classic_workerw.0.is_null() {
                    let (x, y, w, h) = monitor_rect_in_parent(hwnd, classic_workerw);
                    SetWindowLongPtrW(
                        hwnd,
                        GWL_STYLE,
                        stripped_style | ((WS_CHILD.0 | WS_VISIBLE.0 | WS_CLIPCHILDREN.0 | WS_CLIPSIBLINGS.0) as isize),
                    );
                    SetWindowLongPtrW(hwnd, GWL_EXSTYLE, clean_ex);
                    let _ = SetParent(hwnd, classic_workerw);
                    // Over-bleed by 2px so DWM non-client frame rounding never reveals desktop edges
                    let _ = SetWindowPos(
                        hwnd,
                        HWND::default(),
                        x - 1,
                        y - 1,
                        w + 2,
                        h + 2,
                        SWP_NOACTIVATE | SWP_NOZORDER | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
                    );
                } else if !progman.0.is_null() && !progman_shell_view.0.is_null() {
                    let (x, y, w, h) = monitor_rect_in_parent(hwnd, progman);
                    SetWindowLongPtrW(
                        hwnd,
                        GWL_STYLE,
                        stripped_style | ((WS_CHILD.0 | WS_VISIBLE.0 | WS_CLIPCHILDREN.0 | WS_CLIPSIBLINGS.0) as isize),
                    );
                    SetWindowLongPtrW(hwnd, GWL_EXSTYLE, clean_ex);
                    let _ = SetParent(hwnd, progman);
                    let _ = SetWindowPos(
                        hwnd,
                        progman_shell_view,
                        x - 1,
                        y - 1,
                        w + 2,
                        h + 2,
                        SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
                    );
                } else {
                    let (x, y, w, h) = monitor_rect_in_parent(hwnd, HWND::default());
                    SetWindowLongPtrW(
                        hwnd,
                        GWL_STYLE,
                        stripped_style | ((WS_POPUP.0 | WS_VISIBLE.0) as isize),
                    );
                    SetWindowLongPtrW(hwnd, GWL_EXSTYLE, clean_ex);
                    let _ = SetWindowPos(
                        hwnd,
                        HWND_BOTTOM,
                        x - 1,
                        y - 1,
                        w + 2,
                        h + 2,
                        SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
                    );
                }

                Ok(true)
            } else {
                let _ = SetParent(hwnd, HWND::default());
                let saved = SAVED_STATE
                    .lock()
                    .map_err(|e| e.to_string())?
                    .take();

                if let Some(s) = saved {
                    SetWindowLongPtrW(hwnd, GWL_STYLE, s.style & !(WS_CHILD.0 as isize));
                    SetWindowLongPtrW(hwnd, GWL_EXSTYLE, s.ex_style);
                    let w = (s.rect.right - s.rect.left).max(960);
                    let h = (s.rect.bottom - s.rect.top).max(600);
                    let _ = SetWindowPos(
                        hwnd,
                        HWND_NOTOPMOST,
                        s.rect.left,
                        s.rect.top,
                        w,
                        h,
                        SWP_FRAMECHANGED | SWP_SHOWWINDOW,
                    );
                }

                let _ = win.set_decorations(true);
                let _ = win.show();
                let _ = win.set_focus();
                Ok(false)
            }
        }
    }
}

pub fn apply_wallpaper_mode(win: &WebviewWindow, enable: bool) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        win_wp::set_wallpaper_mode(win, enable)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (win, enable);
        Ok(false)
    }
}
