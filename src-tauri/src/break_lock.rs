use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

use crate::settings::data_root_dir;
use crate::sidecar;
use crate::store::{atomic_write_json, meta_dir, FILE_LOCK};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SavedWindowState {
    pub was_fullscreen: bool,
    pub was_maximized: bool,
}

#[derive(Default)]
pub struct BreakLockState(pub Mutex<Option<SavedWindowState>>);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BreakLockConfig {
    #[serde(default = "default_reminder_mins")]
    pub break_reminder_mins: u32,
    #[serde(default = "default_duration_mins")]
    pub break_duration_mins: u32,
    #[serde(default = "default_true")]
    pub break_lock_enabled: bool,
    #[serde(default = "default_true")]
    pub break_strict_mode: bool,
    #[serde(default = "default_unlock_mode")]
    pub strict_unlock_mode: String, // "hold" | "math" | "none"
    #[serde(default = "default_hold_secs")]
    pub strict_hold_seconds: u32,
    #[serde(default = "default_true")]
    pub strict_block_esc: bool,
    #[serde(default)]
    pub strict_allow_snooze: bool,
    #[serde(default = "default_max_snooze_per_day")]
    pub max_snooze_per_day: u32,
    #[serde(default = "default_snooze_mins")]
    pub snooze_minutes: u32,
    #[serde(default = "default_pre_warn_secs")]
    pub pre_warn_seconds: u32,
    #[serde(default = "default_true")]
    pub sound_enabled: bool,
    #[serde(default)]
    pub auto_exit_on_finish: bool,
    #[serde(default)]
    pub custom_break_message: String,
    #[serde(default = "default_true")]
    pub work_schedule_enabled: bool,
    #[serde(default = "default_work_start")]
    pub work_start_time: String,
    #[serde(default = "default_work_end")]
    pub work_end_time: String,
    #[serde(default = "default_true")]
    pub lunch_break_enabled: bool,
    #[serde(default = "default_lunch_start")]
    pub lunch_start_time: String,
    #[serde(default = "default_lunch_end")]
    pub lunch_end_time: String,
    #[serde(default = "default_work_days")]
    pub work_days: Vec<u8>, // ISO weekdays 1=Mon .. 7=Sun
}

fn default_true() -> bool {
    true
}
fn default_reminder_mins() -> u32 {
    45
}
fn default_duration_mins() -> u32 {
    5
}
fn default_unlock_mode() -> String {
    "hold".to_string()
}
fn default_hold_secs() -> u32 {
    3
}
fn default_max_snooze_per_day() -> u32 {
    2
}
fn default_snooze_mins() -> u32 {
    5
}
fn default_pre_warn_secs() -> u32 {
    60
}
fn default_work_start() -> String {
    "09:00".to_string()
}
fn default_work_end() -> String {
    "17:30".to_string()
}
fn default_lunch_start() -> String {
    "12:00".to_string()
}
fn default_lunch_end() -> String {
    "13:30".to_string()
}
fn default_work_days() -> Vec<u8> {
    vec![1, 2, 3, 4, 5]
}

impl Default for BreakLockConfig {
    fn default() -> Self {
        Self {
            break_reminder_mins: default_reminder_mins(),
            break_duration_mins: default_duration_mins(),
            break_lock_enabled: true,
            break_strict_mode: true,
            strict_unlock_mode: default_unlock_mode(),
            strict_hold_seconds: default_hold_secs(),
            strict_block_esc: true,
            strict_allow_snooze: false,
            max_snooze_per_day: default_max_snooze_per_day(),
            snooze_minutes: default_snooze_mins(),
            pre_warn_seconds: default_pre_warn_secs(),
            sound_enabled: true,
            auto_exit_on_finish: false,
            custom_break_message: String::new(),
            work_schedule_enabled: true,
            work_start_time: default_work_start(),
            work_end_time: default_work_end(),
            lunch_break_enabled: true,
            lunch_start_time: default_lunch_start(),
            lunch_end_time: default_lunch_end(),
            work_days: default_work_days(),
        }
    }
}

fn is_valid_hhmm(raw: &str) -> bool {
    let trimmed = raw.trim();
    let Some((h, m)) = trimmed.split_once(':') else {
        return false;
    };
    let Ok(hh) = h.parse::<u32>() else {
        return false;
    };
    let Ok(mm) = m.parse::<u32>() else {
        return false;
    };
    trimmed.len() == 5 && hh <= 23 && mm <= 59
}

pub fn normalize_break_lock_config(cfg: &mut BreakLockConfig) {
    cfg.break_reminder_mins = cfg.break_reminder_mins.min(240);
    cfg.break_duration_mins = cfg.break_duration_mins.clamp(1, 30);
    cfg.strict_unlock_mode = match cfg.strict_unlock_mode.trim() {
        "math" => "math".to_string(),
        "none" => "none".to_string(),
        _ => "hold".to_string(),
    };
    cfg.strict_hold_seconds = cfg.strict_hold_seconds.clamp(1, 30);
    cfg.max_snooze_per_day = cfg.max_snooze_per_day.min(20);
    cfg.snooze_minutes = cfg.snooze_minutes.clamp(1, 60);
    cfg.pre_warn_seconds = cfg.pre_warn_seconds.min(300);
    cfg.custom_break_message = cfg
        .custom_break_message
        .trim()
        .chars()
        .take(200)
        .collect();
    if !is_valid_hhmm(&cfg.work_start_time) {
        cfg.work_start_time = default_work_start();
    } else {
        cfg.work_start_time = cfg.work_start_time.trim().to_string();
    }
    if !is_valid_hhmm(&cfg.work_end_time) {
        cfg.work_end_time = default_work_end();
    } else {
        cfg.work_end_time = cfg.work_end_time.trim().to_string();
    }
    if !is_valid_hhmm(&cfg.lunch_start_time) {
        cfg.lunch_start_time = default_lunch_start();
    } else {
        cfg.lunch_start_time = cfg.lunch_start_time.trim().to_string();
    }
    if !is_valid_hhmm(&cfg.lunch_end_time) {
        cfg.lunch_end_time = default_lunch_end();
    } else {
        cfg.lunch_end_time = cfg.lunch_end_time.trim().to_string();
    }
    let mut days: Vec<u8> = cfg
        .work_days
        .iter()
        .copied()
        .filter(|d| (1..=7).contains(d))
        .collect();
    days.sort_unstable();
    days.dedup();
    if days.is_empty() {
        days = default_work_days();
    }
    cfg.work_days = days;
}

fn break_lock_config_path(root: &Path) -> PathBuf {
    meta_dir(root).join("break_lock.json")
}

pub fn load_break_lock_config_from_root(root: &Path) -> Result<Option<BreakLockConfig>, String> {
    let path = break_lock_config_path(root);
    let _guard = FILE_LOCK.lock().map_err(|e| format!("文件锁异常: {e}"))?;
    if !path.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("读取定时休息配置失败: {e}"))?;
    let mut cfg: BreakLockConfig =
        serde_json::from_str(&raw).map_err(|e| format!("解析定时休息配置失败: {e}"))?;
    normalize_break_lock_config(&mut cfg);
    Ok(Some(cfg))
}

pub fn save_break_lock_config_to_root(
    root: &Path,
    cfg: &BreakLockConfig,
) -> Result<BreakLockConfig, String> {
    let mut normalized = cfg.clone();
    normalize_break_lock_config(&mut normalized);
    atomic_write_json(&break_lock_config_path(root), &normalized)?;
    Ok(normalized)
}

#[tauri::command]
pub fn get_break_lock_config(app: AppHandle) -> Result<Option<BreakLockConfig>, String> {
    let root = data_root_dir(&app)?;
    load_break_lock_config_from_root(&root)
}

#[tauri::command]
pub fn save_break_lock_config(
    app: AppHandle,
    config: BreakLockConfig,
) -> Result<BreakLockConfig, String> {
    let root = data_root_dir(&app)?;
    save_break_lock_config_to_root(&root, &config)
}

#[cfg(target_os = "windows")]
mod win32 {
    #[link(name = "user32")]
    unsafe extern "system" {
        pub fn LockWorkStation() -> i32;
    }
}

#[tauri::command]
pub fn enter_break_lock_window(
    app: AppHandle,
    state: tauri::State<'_, BreakLockState>,
) -> Result<(), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "未找到主窗口".to_string())?;

    {
        let mut guard = state
            .0
            .lock()
            .map_err(|_| "休息锁屏状态锁异常".to_string())?;
        if guard.is_none() {
            let was_fullscreen = win.is_fullscreen().unwrap_or(false);
            let was_maximized = win.is_maximized().unwrap_or(false);
            *guard = Some(SavedWindowState {
                was_fullscreen,
                was_maximized,
            });
        }
    }

    let _ = win.unminimize();
    let _ = win.show();
    let _ = win.set_always_on_top(true);
    let _ = win.set_fullscreen(true);
    let _ = win.set_focus();

    sidecar::emit_app_log(&app, "🛑 [定时休息锁屏] 已弹出全屏强制休息界面");
    Ok(())
}

#[tauri::command]
pub fn exit_break_lock_window(
    app: AppHandle,
    state: tauri::State<'_, BreakLockState>,
) -> Result<(), String> {
    let saved = {
        let mut guard = state
            .0
            .lock()
            .map_err(|_| "休息锁屏状态锁异常".to_string())?;
        guard.take()
    };

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(false);
        let was_fullscreen = saved.map(|s| s.was_fullscreen).unwrap_or(false);
        let was_maximized = saved.map(|s| s.was_maximized).unwrap_or(false);
        let _ = win.set_fullscreen(was_fullscreen);
        if was_maximized {
            let _ = win.maximize();
        }
    }

    sidecar::emit_app_log(&app, "✅ [定时休息锁屏] 已解除全屏休息界面");
    Ok(())
}

#[tauri::command]
pub fn lock_windows_workstation() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let ok = unsafe { win32::LockWorkStation() };
        if ok != 0 {
            Ok(())
        } else {
            Err("调用 Windows 系统锁屏失败".to_string())
        }
    }
    #[cfg(target_os = "macos")]
    {
        let status = std::process::Command::new("pmset")
            .arg("displaysleepnow")
            .status()
            .map_err(|e| format!("调用 macOS 息屏锁屏命令失败: {e}"))?;
        if status.success() {
            Ok(())
        } else {
            Err(format!("macOS 锁屏命令返回非零状态: {status}"))
        }
    }
    #[cfg(target_os = "linux")]
    {
        let candidates: &[(&str, &[&str])] = &[
            ("loginctl", &["lock-session"]),
            ("xdg-screensaver", &["lock"]),
            ("gnome-screensaver-command", &["-l"]),
            ("dm-tool", &["lock"]),
        ];
        for (bin, args) in candidates {
            if let Ok(st) = std::process::Command::new(bin).args(*args).status() {
                if st.success() {
                    return Ok(());
                }
            }
        }
        Err("未找到可用的 Linux 系统锁屏命令（loginctl / xdg-screensaver）".to_string())
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        Err("当前系统暂不支持系统级一键锁屏".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_break_lock_state_lifecycle() {
        let st = BreakLockState::default();
        {
            let mut guard = st.0.lock().unwrap();
            assert!(guard.is_none());
            *guard = Some(SavedWindowState {
                was_fullscreen: false,
                was_maximized: true,
            });
        }
        {
            let mut guard = st.0.lock().unwrap();
            let taken = guard.take().unwrap();
            assert_eq!(
                taken,
                SavedWindowState {
                    was_fullscreen: false,
                    was_maximized: true
                }
            );
            assert!(guard.is_none());
        }
    }

    #[test]
    fn test_break_lock_config_normalize_and_disk_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();

        // Missing file returns None
        assert!(load_break_lock_config_from_root(root).unwrap().is_none());

        let mut cfg = BreakLockConfig {
            break_reminder_mins: 999,
            break_duration_mins: 0,
            break_lock_enabled: true,
            break_strict_mode: true,
            strict_unlock_mode: "invalid_mode".to_string(),
            strict_hold_seconds: 99,
            strict_block_esc: false,
            strict_allow_snooze: true,
            max_snooze_per_day: 99,
            snooze_minutes: 0,
            pre_warn_seconds: 999,
            sound_enabled: false,
            auto_exit_on_finish: true,
            custom_break_message: "  起来活动一下  ".to_string(),
            work_schedule_enabled: true,
            work_start_time: "bad".to_string(),
            work_end_time: "18:30".to_string(),
            lunch_break_enabled: true,
            lunch_start_time: "12:00".to_string(),
            lunch_end_time: "99:99".to_string(),
            work_days: vec![6, 1, 9, 1, 0, 5],
        };

        let saved = save_break_lock_config_to_root(root, &cfg).unwrap();
        assert_eq!(saved.break_reminder_mins, 240);
        assert_eq!(saved.break_duration_mins, 1);
        assert_eq!(saved.strict_unlock_mode, "hold");
        assert_eq!(saved.strict_hold_seconds, 30);
        assert_eq!(saved.max_snooze_per_day, 20);
        assert_eq!(saved.snooze_minutes, 1);
        assert_eq!(saved.pre_warn_seconds, 300);
        assert_eq!(saved.custom_break_message, "起来活动一下");
        assert_eq!(saved.work_start_time, "09:00");
        assert_eq!(saved.work_end_time, "18:30");
        assert_eq!(saved.lunch_start_time, "12:00");
        assert_eq!(saved.lunch_end_time, "13:30");
        assert_eq!(saved.work_days, vec![1, 5, 6]);

        let loaded = load_break_lock_config_from_root(root).unwrap().unwrap();
        assert_eq!(loaded, saved);

        // Verify valid math & none unlock modes persist cleanly
        cfg.strict_unlock_mode = "math".to_string();
        cfg.strict_hold_seconds = 5;
        let saved2 = save_break_lock_config_to_root(root, &cfg).unwrap();
        assert_eq!(saved2.strict_unlock_mode, "math");
        assert_eq!(saved2.strict_hold_seconds, 5);
    }
}
