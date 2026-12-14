use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::ptr::{null, null_mut};
use std::sync::Once;

use serde::{Deserialize, Serialize};
use thiserror::Error;
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::Graphics::Gdi::{GetStockObject, BLACK_BRUSH, HBRUSH};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, RegisterClassExW, SetWindowPos, ShowWindow,
    CS_HREDRAW, CS_OWNDC, CS_VREDRAW, HWND_BOTTOM, SWP_NOACTIVATE, SWP_SHOWWINDOW, SW_HIDE,
    SW_SHOWNOACTIVATE, WNDCLASSEXW, WS_CHILD, WS_CLIPSIBLINGS, WS_VISIBLE,
};

static REGISTER_CLASS: Once = Once::new();
const CLASS_NAME: &str = "WaveStreamVideoChildHwnd";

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
}

unsafe impl Send for ChildVideoHwnd {}
unsafe impl Sync for ChildVideoHwnd {}

impl ChildVideoHwnd {
    pub fn create(parent: isize, rect: VideoRect) -> Result<Self, HwndError> {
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

        let title_wide = to_wide("WaveStreamVideo");
        let hwnd = unsafe {
            CreateWindowExW(
                0,
                class_wide.as_ptr(),
                title_wide.as_ptr(),
                WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS,
                rect.x,
                rect.y,
                rect.width.max(1),
                rect.height.max(1),
                parent as HWND,
                null_mut(),
                null_mut(),
                null(),
            )
        };

        if hwnd.is_null() {
            return Err(HwndError::CreateFailed);
        }

        let instance = Self { hwnd };
        instance.set_bounds(rect);
        Ok(instance)
    }

    pub fn as_isize(&self) -> isize {
        self.hwnd as isize
    }

    pub fn set_bounds(&self, rect: VideoRect) {
        if self.hwnd.is_null() {
            return;
        }
        unsafe {
            SetWindowPos(
                self.hwnd,
                HWND_BOTTOM,
                rect.x,
                rect.y,
                rect.width.max(1),
                rect.height.max(1),
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
    }

    pub fn apply_layout(&self, mode: VideoLayoutMode, parent_width: i32, parent_height: i32) {
        let rect = mode.compute_rect(parent_width, parent_height);
        self.set_bounds(rect);
    }

    pub fn set_visible(&self, visible: bool) {
        if self.hwnd.is_null() {
            return;
        }
        unsafe {
            ShowWindow(self.hwnd, if visible { SW_SHOWNOACTIVATE } else { SW_HIDE });
        }
    }
}

impl Drop for ChildVideoHwnd {
    fn drop(&mut self) {
        if !self.hwnd.is_null() {
            unsafe {
                DestroyWindow(self.hwnd);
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
    DefWindowProcW(hwnd, msg, wparam, lparam)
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
