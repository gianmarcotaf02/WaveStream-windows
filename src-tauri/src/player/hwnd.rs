use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::ptr::{null, null_mut};
use std::sync::{Mutex, Once};

use serde::{Deserialize, Serialize};
use thiserror::Error;
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows_sys::Win32::Graphics::Gdi::{ClientToScreen, GetStockObject, BLACK_BRUSH, HBRUSH};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, GetClientRect, IsIconic, IsWindow,
    PostMessageW, RegisterClassExW, SetWindowPos, ShowWindow, CS_HREDRAW, CS_OWNDC, CS_VREDRAW,
    HTTRANSPARENT, SWP_NOACTIVATE, SWP_SHOWWINDOW, SW_HIDE, SW_SHOWNOACTIVATE, WM_APP,
    WM_NCHITTEST, WNDCLASSEXW, WS_CLIPSIBLINGS, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_POPUP,
    WS_VISIBLE,
};

static REGISTER_CLASS: Once = Once::new();
static TRACKED_HWNDS: Mutex<Vec<TrackedVideoHwnd>> = Mutex::new(Vec::new());
const CLASS_NAME: &str = "WaveStreamVideoChildHwnd";
const WM_APP_DESTROY: u32 = WM_APP + 1;

#[derive(Clone, Copy)]
struct TrackedVideoHwnd {
    hwnd: isize,
    parent: isize,
    layout: Option<VideoLayoutMode>,
    rect: VideoRect,
    visible: bool,
}

fn parent_client_screen_bounds(parent: HWND) -> Option<(i32, i32, i32, i32)> {
    if parent.is_null() {
        return None;
    }
    unsafe {
        if IsWindow(parent) == 0 {
            return None;
        }
        let mut rc = RECT {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        };
        if GetClientRect(parent, &mut rc) == 0 {
            return None;
        }
        let mut pt = POINT { x: 0, y: 0 };
        if ClientToScreen(parent, &mut pt) == 0 {
            return None;
        }
        Some((pt.x, pt.y, (rc.right - rc.left).max(1), (rc.bottom - rc.top).max(1)))
    }
}

#[derive(Debug, Error)]
pub enum HwndError {
    #[error("Failed to create child HWND")]
    CreateFailed,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum VideoLayoutMode {
    Fullscreen,
    LiveMiniPanel,
    Multiscreen { slot: u8, total_slots: u8 },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VideoRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

impl VideoLayoutMode {
    pub fn compute_rect(self, parent_width: i32, parent_height: i32) -> VideoRect {
        let w = parent_width.max(1);
        let h = parent_height.max(1);
        match self {
            VideoLayoutMode::Fullscreen => VideoRect {
                x: 0,
                y: 0,
                width: w,
                height: h,
            },
            VideoLayoutMode::LiveMiniPanel => {
                // 42% right-side mini panel preview
                let panel_w = ((w as f32) * 0.42).round() as i32;
                let panel_h = ((h as f32) * 0.42).round() as i32;
                let margin = 24;
                VideoRect {
                    x: (w - panel_w - margin).max(0),
                    y: margin,
                    width: panel_w.max(1),
                    height: panel_h.max(1),
                }
            }
            VideoLayoutMode::Multiscreen { slot, total_slots } => {
                match total_slots {
                    0 | 1 => VideoRect {
                        x: 0,
                        y: 0,
                        width: w,
                        height: h,
                    },
                    2 => {
                        let half_w = w / 2;
                        let x = if slot == 0 { 0 } else { half_w };
                        let slot_w = if slot == 0 { half_w } else { w - half_w };
                        VideoRect {
                            x,
                            y: 0,
                            width: slot_w.max(1),
                            height: h,
                        }
                    }
                    _ => {
                        // 3 slots: 1 main left (60%) + 2 stacked right (40%)
                        let main_w = (w * 3) / 5;
                        let side_w = w - main_w;
                        let half_h = h / 2;
                        match slot {
                            0 => VideoRect {
                                x: 0,
                                y: 0,
                                width: main_w.max(1),
                                height: h,
                            },
                            1 => VideoRect {
                                x: main_w,
                                y: 0,
                                width: side_w.max(1),
                                height: half_h.max(1),
                            },
                            _ => VideoRect {
                                x: main_w,
                                y: half_h,
                                width: side_w.max(1),
                                height: (h - half_h).max(1),
                            },
                        }
                    }
                }
            }
        }
    }
}

pub struct ChildVideoHwnd {
    hwnd: HWND,
    parent: isize,
}

unsafe impl Send for ChildVideoHwnd {}
unsafe impl Sync for ChildVideoHwnd {}

impl ChildVideoHwnd {
    pub fn create(
        parent: isize,
        rect: VideoRect,
        layout: Option<VideoLayoutMode>,
    ) -> Result<Self, HwndError> {
        let class_wide = to_wide(CLASS_NAME);
        REGISTER_CLASS.call_once(|| unsafe {
            let wc = WNDCLASSEXW {
                cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
                style: CS_HREDRAW | CS_VREDRAW | CS_OWNDC,
                lpfnWndProc: Some(wnd_proc),
                cbClsExtra: 0,
                cbWndExtra: 0,
                hInstance: null_mut(),
                hIcon: null_mut(),
                hCursor: null_mut(),
                hbrBackground: GetStockObject(BLACK_BRUSH) as HBRUSH,
                lpszMenuName: null(),
                lpszClassName: class_wide.as_ptr(),
                hIconSm: null_mut(),
            };
            RegisterClassExW(&wc);
        });

        let (ox, oy, _, _) =
            parent_client_screen_bounds(parent as HWND).unwrap_or((0, 0, rect.width, rect.height));
        let title_wide = to_wide("WaveStreamVideo");
        // Opaque top-level borderless popup positioned directly behind the transparent WebView2 window
        // so DWM does not clip/hide hardware-accelerated video inside a WS_CHILD.
        let hwnd = unsafe {
            CreateWindowExW(
                WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
                class_wide.as_ptr(),
                title_wide.as_ptr(),
                WS_POPUP | WS_VISIBLE | WS_CLIPSIBLINGS,
                ox + rect.x,
                oy + rect.y,
                rect.width.max(1),
                rect.height.max(1),
                null_mut(),
                null_mut(),
                null_mut(),
                null(),
            )
        };

        if hwnd.is_null() {
            return Err(HwndError::CreateFailed);
        }

        if let Ok(mut list) = TRACKED_HWNDS.lock() {
            list.push(TrackedVideoHwnd {
                hwnd: hwnd as isize,
                parent,
                layout,
                rect,
                visible: true,
            });
        }

        Self::set_bounds_raw(hwnd as isize, parent, rect, layout);
        Ok(Self { hwnd, parent })
    }

    pub fn as_isize(&self) -> isize {
        self.hwnd as isize
    }

    pub fn set_bounds_raw(
        raw_hwnd: isize,
        parent_hwnd: isize,
        rect: VideoRect,
        layout: Option<VideoLayoutMode>,
    ) {
        if raw_hwnd == 0 {
            return;
        }
        if let Ok(mut list) = TRACKED_HWNDS.lock() {
            if let Some(entry) = list.iter_mut().find(|e| e.hwnd == raw_hwnd) {
                entry.rect = rect;
                entry.layout = layout;
                if parent_hwnd != 0 {
                    entry.parent = parent_hwnd;
                }
            }
        }
        let hwnd = raw_hwnd as HWND;
        let parent = parent_hwnd as HWND;
        unsafe {
            if IsWindow(hwnd) == 0 {
                return;
            }
            if !parent.is_null() && IsIconic(parent) != 0 {
                ShowWindow(hwnd, SW_HIDE);
                return;
            }
            let (ox, oy, _, _) = parent_client_screen_bounds(parent)
                .unwrap_or((0, 0, rect.width.max(1), rect.height.max(1)));
            let insert_after = if !parent.is_null() && IsWindow(parent) != 0 {
                parent
            } else {
                null_mut()
            };
            SetWindowPos(
                hwnd,
                insert_after,
                ox + rect.x,
                oy + rect.y,
                rect.width.max(1),
                rect.height.max(1),
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
    }

    pub fn set_visible_raw(raw_hwnd: isize, visible: bool) {
        if raw_hwnd == 0 {
            return;
        }
        if let Ok(mut list) = TRACKED_HWNDS.lock() {
            if let Some(entry) = list.iter_mut().find(|e| e.hwnd == raw_hwnd) {
                entry.visible = visible;
            }
        }
        let hwnd = raw_hwnd as HWND;
        unsafe {
            if IsWindow(hwnd) == 0 {
                return;
            }
            ShowWindow(hwnd, if visible { SW_SHOWNOACTIVATE } else { SW_HIDE });
        }
    }

    pub fn set_bounds(&self, rect: VideoRect) {
        Self::set_bounds_raw(self.hwnd as isize, self.parent, rect, None);
    }

    pub fn apply_layout(&self, mode: VideoLayoutMode, parent_width: i32, parent_height: i32) {
        let rect = mode.compute_rect(parent_width, parent_height);
        Self::set_bounds_raw(self.hwnd as isize, self.parent, rect, Some(mode));
    }

    pub fn set_visible(&self, visible: bool) {
        Self::set_visible_raw(self.hwnd as isize, visible);
    }
}

pub fn sync_to_parent(parent_hwnd: isize) {
    let parent = parent_hwnd as HWND;
    let iconic = unsafe { !parent.is_null() && IsIconic(parent) != 0 };
    let bounds = parent_client_screen_bounds(parent);

    let snapshot: Vec<TrackedVideoHwnd> = match TRACKED_HWNDS.lock() {
        Ok(list) => list
            .iter()
            .copied()
            .filter(|e| e.parent == parent_hwnd)
            .collect(),
        Err(_) => return,
    };

    for entry in snapshot {
        let hwnd = entry.hwnd as HWND;
        unsafe {
            if IsWindow(hwnd) == 0 {
                continue;
            }
            if iconic || !entry.visible {
                ShowWindow(hwnd, SW_HIDE);
                continue;
            }
            let Some((ox, oy, cw, ch)) = bounds else {
                continue;
            };
            let r = entry
                .layout
                .map(|m| m.compute_rect(cw, ch))
                .unwrap_or(entry.rect);
            SetWindowPos(
                hwnd,
                parent,
                ox + r.x,
                oy + r.y,
                r.width.max(1),
                r.height.max(1),
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
    }
}

pub fn hide_all_for_parent(parent_hwnd: isize) {
    let snapshot: Vec<isize> = match TRACKED_HWNDS.lock() {
        Ok(list) => list
            .iter()
            .filter(|e| e.parent == parent_hwnd)
            .map(|e| e.hwnd)
            .collect(),
        Err(_) => return,
    };
    for raw in snapshot {
        let hwnd = raw as HWND;
        unsafe {
            if IsWindow(hwnd) != 0 {
                ShowWindow(hwnd, SW_HIDE);
            }
        }
    }
}

impl Drop for ChildVideoHwnd {
    fn drop(&mut self) {
        if !self.hwnd.is_null() {
            let raw = self.hwnd as isize;
            if let Ok(mut list) = TRACKED_HWNDS.lock() {
                list.retain(|e| e.hwnd != raw);
            }
            unsafe {
                if IsWindow(self.hwnd) != 0 {
                    // DestroyWindow must run on the owning UI thread; post WM_APP_DESTROY so Drop never deadlocks cross-thread.
                    PostMessageW(self.hwnd, WM_APP_DESTROY, 0, 0);
                }
            }
            self.hwnd = null_mut();
        }
    }
}

unsafe extern "system" fn wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_NCHITTEST => HTTRANSPARENT as LRESULT,
        WM_APP_DESTROY => {
            DestroyWindow(hwnd);
            0
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

fn to_wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_layout_rects() {
        let mini = VideoLayoutMode::LiveMiniPanel.compute_rect(1920, 1080);
        assert_eq!(mini.width, 806);
        assert_eq!(mini.height, 454);

        let m2 = VideoLayoutMode::Multiscreen { slot: 1, total_slots: 2 }.compute_rect(1920, 1080);
        assert_eq!(m2.x, 960);
        assert_eq!(m2.width, 960);

        let m3 = VideoLayoutMode::Multiscreen { slot: 2, total_slots: 3 }.compute_rect(1920, 1080);
        assert_eq!(m3.x, 1152);
        assert_eq!(m3.y, 540);
    }
}
