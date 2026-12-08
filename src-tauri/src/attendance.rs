use chrono::{Datelike, Duration as ChronoDuration, Local, NaiveDate};
use percent_encoding::percent_decode_str;
use regex::Regex;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{LazyLock, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

use crate::login::LoginWindowResult;
use crate::settings::{data_root_dir, load_settings_sync};
use crate::sidecar::emit_app_log;
use crate::store::{atomic_write_json, meta_dir, now_iso, today_ymd, FILE_LOCK};
use crate::worktime::api_config::{load_api_config_sync, probe_url, ProbeResult};
use crate::worktime::calendar::{days_in_month, get_day_info};
use crate::worktime::client::val_as_str;

const DEFAULT_ATTENDANCE_API_URL: &str =
    "http://9.0.16.149:18081/diop/screenAuth/api/attendance-detail";
const DEFAULT_ATTENDANCE_LOGIN_URL: &str =
    "http://9.0.16.149:18081/#/dynamic/screem/attendance-out";
const DEFAULT_SOAP_URL: &str =
    "http://9.0.17.53:8081/wechatBase-service/services/ExternalMessageService/sendTextMsg";
const DEFAULT_SOAP_NAMESPACE: &str = "http://service.message.webservice.chinaLife.cn";
const DEFAULT_SOAP_SYS_ID: &str = "FKZXTEST";
const DEFAULT_SOAP_SYS_FLAG: &str = "FKZXTESTFLAG";

static ATTENDANCE_WATCH_GEN: AtomicU64 = AtomicU64::new(0);
static ATTENDANCE_HTTP_CLIENT: OnceLock<Client> = OnceLock::new();

#[derive(Default)]
struct AttendanceRuntimeTracker {
    session_verified: bool,
    last_ping_at: Option<Instant>,
    last_past_alert_date: String,
    last_evening_alert_date: String,
    last_expired_alert_token: String,
}

fn should_run_attendance_heartbeat(cfg: &AttendanceConfig, session_verified: bool) -> bool {
    session_verified
        && cfg.enabled
        && !cfg.x_token.trim().is_empty()
        && is_valid_job_number(cfg.job_number)
        && cfg.token_status == "valid"
}

static ATTENDANCE_RUNTIME: LazyLock<Mutex<AttendanceRuntimeTracker>> =
    LazyLock::new(|| Mutex::new(AttendanceRuntimeTracker::default()));

fn http_client() -> &'static Client {
    ATTENDANCE_HTTP_CLIENT.get_or_init(|| {
        Client::builder()
            .no_proxy()
            .pool_max_idle_per_host(2)
            .danger_accept_invalid_certs(true)
            .connect_timeout(Duration::from_secs(6))
            .timeout(Duration::from_secs(15))
            .build()
            .unwrap_or_else(|_| Client::new())
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttendanceSoapConfig {
    #[serde(default)]
    pub push_enabled: bool,
    #[serde(default = "default_soap_url")]
    pub soap_url: String,
    #[serde(default = "default_soap_ns")]
    pub soap_namespace: String,
    #[serde(default = "default_soap_sys_id")]
    pub sys_id: String,
    #[serde(default)]
    pub sys_id_pass: String,
    #[serde(default = "default_soap_sys_flag")]
    pub sys_flag: String,
    #[serde(default = "default_soap_user_type")]
    pub user_type: String,
    #[serde(default)]
    pub user_num: String,
    #[serde(default)]
    pub auto_push_on_miss: bool,
    #[serde(default)]
    pub last_auto_push_key: String,
}

fn default_soap_url() -> String {
    DEFAULT_SOAP_URL.to_string()
}

fn default_soap_ns() -> String {
    DEFAULT_SOAP_NAMESPACE.to_string()
}

fn default_soap_sys_id() -> String {
    DEFAULT_SOAP_SYS_ID.to_string()
}

fn default_soap_sys_flag() -> String {
    DEFAULT_SOAP_SYS_FLAG.to_string()
}

fn default_soap_user_type() -> String {
    "1".to_string()
}

impl Default for AttendanceSoapConfig {
    fn default() -> Self {
        Self {
            push_enabled: false,
            soap_url: default_soap_url(),
            soap_namespace: default_soap_ns(),
            sys_id: default_soap_sys_id(),
            sys_id_pass: String::new(),
            sys_flag: default_soap_sys_flag(),
            user_type: default_soap_user_type(),
            user_num: String::new(),
            auto_push_on_miss: false,
            last_auto_push_key: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LeaveRecordItem {
    pub raw_date: String,
    pub start_date: String,
    pub end_date: String,
    pub leave_type: String,
    pub days: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttendanceDayRecord {
    pub date: String,
    pub month: u32,
    pub clock: String,
    pub clock_in: String,
    pub clock_out: String,
    pub is_supplement: bool,
    pub is_workday: bool,
    pub day_type: String,
    pub day_label: String,
    pub weekday_str: String,
    #[serde(default)]
    pub leave_type: Option<String>,
    pub status: String,
    #[serde(default)]
    pub anomaly_reason: String,
    #[serde(default)]
    pub is_today_pending_off: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttendanceYearSnapshot {
    pub job_number: i64,
    pub year: i32,
    pub fetched_at: String,
    pub today: String,
    pub days: Vec<AttendanceDayRecord>,
    pub leaves: Vec<LeaveRecordItem>,
    pub past_miss_dates: Vec<String>,
    pub current_month_miss_dates: Vec<String>,
    pub today_needs_attention: bool,
    #[serde(default)]
    pub today_record: Option<AttendanceDayRecord>,
    #[serde(default)]
    pub recent_three_days_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttendanceConfig {
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default = "default_api_url")]
    pub api_url: String,
    #[serde(default = "default_login_url")]
    pub login_url: String,
    #[serde(default)]
    pub job_number: i64,
    #[serde(default)]
    pub x_token: String,
    #[serde(default = "default_token_status")]
    pub token_status: String,
    #[serde(default)]
    pub token_updated_at: String,
    #[serde(default = "default_heartbeat_secs")]
    pub heartbeat_interval_secs: u64,
    #[serde(default)]
    pub last_heartbeat_at: String,
    #[serde(default = "default_true")]
    pub auto_remind_enabled: bool,
    #[serde(default = "default_evening_remind")]
    pub evening_remind_time: String,
    #[serde(default)]
    pub soap: AttendanceSoapConfig,
    #[serde(default)]
    pub cached_snapshot: Option<AttendanceYearSnapshot>,
}

fn default_true() -> bool {
    true
}

fn default_api_url() -> String {
    DEFAULT_ATTENDANCE_API_URL.to_string()
}

fn default_login_url() -> String {
    DEFAULT_ATTENDANCE_LOGIN_URL.to_string()
}

fn default_token_status() -> String {
    "unconfigured".to_string()
}

fn default_heartbeat_secs() -> u64 {
    300
}

fn default_evening_remind() -> String {
    "18:30".to_string()
}

impl Default for AttendanceConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            api_url: default_api_url(),
            login_url: default_login_url(),
            job_number: 0,
            x_token: String::new(),
            token_status: default_token_status(),
            token_updated_at: String::new(),
            heartbeat_interval_secs: default_heartbeat_secs(),
            last_heartbeat_at: String::new(),
            auto_remind_enabled: true,
            evening_remind_time: default_evening_remind(),
            soap: AttendanceSoapConfig::default(),
            cached_snapshot: None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AttendancePushResult {
    pub ok: bool,
    pub response_snippet: String,
    pub message: String,
    pub sent_content: String,
}

const MAX_JOB_NUMBER: i64 = i32::MAX as i64;

fn is_valid_job_number(n: i64) -> bool {
    (1..=MAX_JOB_NUMBER).contains(&n)
}

fn infer_job_number_from_last_user(lu: &Value) -> Option<i64> {
    let candidates = [
        lu.get("jobNumber"),
        lu.get("user").and_then(|u| u.get("jobNumber")),
        lu.get("user").and_then(|u| u.get("jobNo")),
        lu.get("user").and_then(|u| u.get("employeeNo")),
        lu.get("erp"),
        lu.get("user").and_then(|u| u.get("userErp")),
    ];
    for cand in candidates.into_iter().flatten() {
        let s = val_as_str(cand);
        if let Ok(n) = s.trim().parse::<i64>() {
            if is_valid_job_number(n) {
                return Some(n);
            }
        }
    }
    None
}

fn attendance_path(root: &Path) -> PathBuf {
    meta_dir(root).join("attendance.json")
}

fn normalize_attendance_config(cfg: &mut AttendanceConfig) {
    if cfg.job_number != 0 && !is_valid_job_number(cfg.job_number) {
        cfg.job_number = 0;
        cfg.cached_snapshot = None;
    }
    if cfg.api_url.trim().is_empty() {
        cfg.api_url = default_api_url();
    } else {
        cfg.api_url = cfg.api_url.trim().to_string();
    }
    if cfg.login_url.trim().is_empty() {
        cfg.login_url = default_login_url();
    } else {
        cfg.login_url = cfg.login_url.trim().to_string();
    }
    cfg.x_token = cfg.x_token.trim().to_string();
    cfg.heartbeat_interval_secs = cfg.heartbeat_interval_secs.clamp(60, 3600);
    if !is_valid_hhmm(&cfg.evening_remind_time) {
        cfg.evening_remind_time = default_evening_remind();
    }
    if cfg.x_token.is_empty() {
        cfg.token_status = "unconfigured".to_string();
    } else if cfg.token_status.trim().is_empty() || cfg.token_status == "unconfigured" {
        cfg.token_status = "valid".to_string();
    }
    if cfg.soap.soap_url.trim().is_empty() {
        cfg.soap.soap_url = default_soap_url();
    } else {
        cfg.soap.soap_url = cfg.soap.soap_url.trim().to_string();
    }
    if cfg.soap.soap_namespace.trim().is_empty() {
        cfg.soap.soap_namespace = default_soap_ns();
    } else {
        cfg.soap.soap_namespace = cfg.soap.soap_namespace.trim().to_string();
    }
    if cfg.soap.sys_id.trim().is_empty() {
        cfg.soap.sys_id = default_soap_sys_id();
    }
    if cfg.soap.sys_flag.trim().is_empty() {
        cfg.soap.sys_flag = default_soap_sys_flag();
    }
    if cfg.soap.user_type.trim() != "2" {
        cfg.soap.user_type = "1".to_string();
    }
}

pub fn load_attendance_config_from_root(root: &Path) -> Result<AttendanceConfig, String> {
    let path = attendance_path(root);
    let _guard = FILE_LOCK.lock().map_err(|e| format!("文件锁异常: {e}"))?;
    if !path.exists() {
        let def = AttendanceConfig::default();
        return Ok(def);
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("读取考勤配置失败: {e}"))?;
    let mut cfg: AttendanceConfig =
        serde_json::from_str(&raw).map_err(|e| format!("解析考勤配置失败: {e}"))?;
    normalize_attendance_config(&mut cfg);
    Ok(cfg)
}

pub fn save_attendance_config_to_root(root: &Path, cfg: &AttendanceConfig) -> Result<(), String> {
    atomic_write_json(&attendance_path(root), cfg)
}

fn is_valid_hhmm(s: &str) -> bool {
    let trimmed = s.trim();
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

fn looks_like_clock_time(part: &str) -> bool {
    let t = part.trim();
    if t.is_empty() || t.contains("待打卡") {
        return false;
    }
    let parts: Vec<&str> = t.split(':').collect();
    if parts.len() < 2 || parts.len() > 3 {
        return false;
    }
    parts.iter().all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit()))
}

fn parse_clock_times(clock_raw: &str) -> (String, String, bool, bool) {
    let trimmed = clock_raw.trim();
    let is_supplement = trimmed.contains("补卡");
    if trimmed.is_empty() {
        return (String::new(), String::new(), is_supplement, false);
    }
    let cleaned = trimmed
        .replace("（补卡）", "")
        .replace("(补卡)", "")
        .replace("补卡", "");
    let cleaned = cleaned.trim();
    let has_pending_kw = cleaned.contains("待打卡");

    if let Some((left, right)) = cleaned.split_once('-') {
        let l_trim = left.trim();
        let r_trim = right.trim();
        let clock_in = if looks_like_clock_time(l_trim) {
            l_trim.to_string()
        } else {
            String::new()
        };
        let clock_out = if looks_like_clock_time(r_trim) {
            r_trim.to_string()
        } else {
            String::new()
        };
        return (clock_in, clock_out, is_supplement, has_pending_kw);
    }

    if looks_like_clock_time(cleaned) {
        let hour = cleaned
            .split(':')
            .next()
            .and_then(|h| h.parse::<u32>().ok())
            .unwrap_or(0);
        if hour >= 13 {
            return (String::new(), cleaned.to_string(), is_supplement, has_pending_kw);
        }
        return (cleaned.to_string(), String::new(), is_supplement, has_pending_kw);
    }
    (String::new(), String::new(), is_supplement, has_pending_kw)
}

fn normalize_ymd_str(raw: &str) -> Option<String> {
    let re = Regex::new(r"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$").ok()?;
    let caps = re.captures(raw.trim())?;
    let y = caps.get(1)?.as_str().parse::<i32>().ok()?;
    let m = caps.get(2)?.as_str().parse::<u32>().ok()?;
    let d = caps.get(3)?.as_str().parse::<u32>().ok()?;
    let nd = NaiveDate::from_ymd_opt(y, m, d)?;
    Some(nd.format("%Y-%m-%d").to_string())
}

fn parse_leave_range(raw: &str) -> Option<(String, String, usize)> {
    let re = Regex::new(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})").ok()?;
    let dates: Vec<String> = re
        .captures_iter(raw)
        .filter_map(|caps| {
            let y = caps.get(1)?.as_str().parse::<i32>().ok()?;
            let m = caps.get(2)?.as_str().parse::<u32>().ok()?;
            let d = caps.get(3)?.as_str().parse::<u32>().ok()?;
            NaiveDate::from_ymd_opt(y, m, d).map(|nd| nd.format("%Y-%m-%d").to_string())
        })
        .collect();
    if dates.is_empty() {
        return None;
    }
    let start = dates[0].clone();
    let end = if dates.len() >= 2 {
        dates[1].clone()
    } else {
        dates[0].clone()
    };
    let (s, e) = if start <= end {
        (start, end)
    } else {
        (end, start)
    };
    let sd = NaiveDate::parse_from_str(&s, "%Y-%m-%d").ok()?;
    let ed = NaiveDate::parse_from_str(&e, "%Y-%m-%d").ok()?;
    let days = (ed - sd).num_days().max(0) as usize + 1;
    Some((s, e, days))
}

pub fn build_attendance_snapshot(
    raw_resp: &Value,
    job_number: i64,
    year: i32,
    today_str: &str,
    now_hhmm: &str,
    evening_remind_time: &str,
) -> AttendanceYearSnapshot {
    let safe_year = year.clamp(1900, 2100);
    let cutoff_hhmm = if is_valid_hhmm(evening_remind_time) {
        evening_remind_time.trim()
    } else {
        "18:30"
    };

    // 1. Parse leaveInfo.detail
    let mut leaves: Vec<LeaveRecordItem> = Vec::new();
    if let Some(arr) = raw_resp
        .get("leaveInfo")
        .and_then(|l| l.get("detail"))
        .and_then(|d| d.as_array())
    {
        for item in arr {
            let raw_date = item.get("date").map(val_as_str).unwrap_or_default().trim().to_string();
            let leave_type = item
                .get("type")
                .map(val_as_str)
                .unwrap_or_else(|| "请假".to_string())
                .trim()
                .to_string();
            if let Some((start_date, end_date, days)) = parse_leave_range(&raw_date) {
                leaves.push(LeaveRecordItem {
                    raw_date,
                    start_date,
                    end_date,
                    leave_type: if leave_type.is_empty() {
                        "请假".to_string()
                    } else {
                        leave_type
                    },
                    days,
                });
            }
        }
    }

    // 2. Parse clockInfo -> map date -> clock string
    let mut raw_clock_map: BTreeMap<String, String> = BTreeMap::new();
    let mut months_returned: BTreeMap<u32, bool> = BTreeMap::new();
    if let Some(months_arr) = raw_resp.get("clockInfo").and_then(|v| v.as_array()) {
        for m_obj in months_arr {
            let m_num = m_obj
                .get("month")
                .map(val_as_str)
                .and_then(|s| s.trim().parse::<u32>().ok())
                .unwrap_or(0);
            if (1..=12).contains(&m_num) {
                months_returned.insert(m_num, true);
            }
            if let Some(details) = m_obj.get("clockDetail").and_then(|v| v.as_array()) {
                for d_obj in details {
                    let raw_d = d_obj.get("date").map(val_as_str).unwrap_or_default();
                    if let Some(d_str) = normalize_ymd_str(&raw_d) {
                        let clk = d_obj.get("clock").map(val_as_str).unwrap_or_default().trim().to_string();
                        raw_clock_map.insert(d_str, clk);
                    }
                }
            }
        }
    }

    // Determine earliest active date (non-empty clock or leave) so we don't flag pre-onboarding months as missed
    let mut earliest_active: Option<String> = None;
    for (d, clk) in &raw_clock_map {
        if !clk.trim().is_empty() {
            earliest_active = Some(match earliest_active {
                Some(prev) if prev <= *d => prev,
                _ => d.clone(),
            });
        }
    }
    for lv in &leaves {
        if lv.start_date.starts_with(&format!("{safe_year:04}-")) {
            earliest_active = Some(match earliest_active {
                Some(prev) if prev <= lv.start_date => prev,
                _ => lv.start_date.clone(),
            });
        }
    }
    let floor_date = if let Some(ref ea) = earliest_active {
        format!("{}-01", &ea[..7])
    } else if today_str.starts_with(&format!("{safe_year:04}-")) {
        format!("{}-01", &today_str[..7])
    } else {
        format!("{safe_year:04}-01-01")
    };

    // 3. Evaluate every day across months present or all 12 months up to year-end
    let mut days: Vec<AttendanceDayRecord> = Vec::new();
    let mut past_miss_dates: Vec<String> = Vec::new();
    let mut current_month_miss_dates: Vec<String> = Vec::new();
    let mut today_needs_attention = false;
    let mut today_record: Option<AttendanceDayRecord> = None;
    let cur_ym = &today_str[..7];

    for month in 1..=12u32 {
        let max_d = days_in_month(safe_year, month);
        for day_num in 1..=max_d {
            let Some(nd) = NaiveDate::from_ymd_opt(safe_year, month, day_num) else {
                continue;
            };
            let ymd = nd.format("%Y-%m-%d").to_string();
            let clock = raw_clock_map.get(&ymd).cloned().unwrap_or_default();
            let (clock_in, clock_out, is_supplement, has_pending_kw) = parse_clock_times(&clock);

            let info = get_day_info(nd);
            let is_workday = info
                .get("is_workday")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let day_type = info
                .get("day_type")
                .map(val_as_str)
                .unwrap_or_else(|| "workday".to_string());
            let day_label = info
                .get("label")
                .map(val_as_str)
                .unwrap_or_else(|| "工作日".to_string());
            let weekday_str = info
                .get("weekday_str")
                .map(val_as_str)
                .unwrap_or_default();

            let leave_type = leaves
                .iter()
                .find(|lv| ymd >= lv.start_date && ymd <= lv.end_date)
                .map(|lv| lv.leave_type.clone());

            let has_both = !clock_in.is_empty() && !clock_out.is_empty() && !has_pending_kw;
            let has_any_punch = !clock_in.is_empty() || !clock_out.is_empty();

            let mut anomaly_reason = String::new();
            let mut is_today_pending_off = false;

            let status = if ymd > today_str.to_string() {
                if leave_type.is_some() {
                    "leave"
                } else if !is_workday {
                    "rest"
                } else {
                    "future"
                }
            } else if leave_type.is_some() {
                "leave"
            } else if !is_workday {
                if !clock.is_empty() {
                    "overtime"
                } else {
                    "rest"
                }
            } else if has_both {
                if is_supplement {
                    "supplement"
                } else {
                    "normal"
                }
            } else if ymd == today_str {
                if now_hhmm < "12:00" {
                    if !clock_in.is_empty() && (has_pending_kw || clock_out.is_empty()) {
                        is_today_pending_off = true;
                        anomaly_reason = "下班待打卡".to_string();
                        "pending_off"
                    } else {
                        anomaly_reason = "上午待打卡".to_string();
                        "pending_today"
                    }
                } else {
                    // 12:00 之后判定规则
                    if clock.is_empty() {
                        today_needs_attention = true;
                        anomaly_reason = "今日暂未检测到打卡记录".to_string();
                        "missing"
                    } else if clock_in.is_empty() && !clock_out.is_empty() {
                        today_needs_attention = true;
                        anomaly_reason = "缺少上班卡".to_string();
                        "missing"
                    } else {
                        // Has morning punch, missing evening punch / contains "待打卡"
                        is_today_pending_off = true;
                        today_needs_attention = true;
                        if now_hhmm >= cutoff_hhmm {
                            anomaly_reason = "已过下班提醒时间，下班尚未打卡（待打卡）".to_string();
                            "missing"
                        } else {
                            anomaly_reason = "下班待打卡（12:00 后下班卡未完成）".to_string();
                            "pending_off"
                        }
                    }
                }
            } else {
                // Past workday (ymd < today_str)
                let should_check =
                    ymd >= floor_date && (months_returned.is_empty() || months_returned.contains_key(&month) || !clock.is_empty());
                if !should_check {
                    "untracked"
                } else {
                    anomaly_reason = if clock.is_empty() {
                        "全天未打卡".to_string()
                    } else if has_pending_kw || (!clock_in.is_empty() && clock_out.is_empty()) {
                        "缺少下班卡（待打卡）".to_string()
                    } else if clock_in.is_empty() && !clock_out.is_empty() {
                        "缺少上班卡".to_string()
                    } else if has_any_punch {
                        "打卡时间不完整".to_string()
                    } else {
                        "漏打卡".to_string()
                    };
                    past_miss_dates.push(ymd.clone());
                    if ymd.starts_with(cur_ym) {
                        current_month_miss_dates.push(ymd.clone());
                    }
                    "missing"
                }
            };

            let rec = AttendanceDayRecord {
                date: ymd.clone(),
                month,
                clock,
                clock_in,
                clock_out,
                is_supplement,
                is_workday,
                day_type,
                day_label,
                weekday_str,
                leave_type,
                status: status.to_string(),
                anomaly_reason,
                is_today_pending_off,
            };
            if ymd == today_str {
                today_record = Some(rec.clone());
            }
            days.push(rec);
        }
    }

    // Build recent 3 days summary text (matching Section 六 example format)
    let by_date: HashMap<&str, &AttendanceDayRecord> =
        days.iter().map(|d| (d.date.as_str(), d)).collect();
    let ref_date = NaiveDate::parse_from_str(today_str, "%Y-%m-%d")
        .unwrap_or_else(|_| Local::now().date_naive());
    let mut recent_lines = vec!["【最近三天打卡情况】".to_string()];
    let mut has_recent_anomaly = false;
    for offset in [-2i64, -1, 0] {
        let d = ref_date + ChronoDuration::days(offset);
        let ymd = d.format("%Y-%m-%d").to_string();
        if let Some(rec) = by_date.get(ymd.as_str()) {
            let desc = if !rec.clock.is_empty() {
                rec.clock.clone()
            } else if let Some(ref lv) = rec.leave_type {
                format!("请假（{lv}）")
            } else if !rec.is_workday {
                rec.day_label.clone()
            } else {
                "未打卡".to_string()
            };
            if rec.status == "missing" || (rec.date == today_str && rec.is_today_pending_off && now_hhmm >= "12:00") {
                has_recent_anomaly = true;
            }
            recent_lines.push(format!("{ymd} : {desc}"));
        }
    }
    if recent_lines.len() == 1 {
        recent_lines.push(format!(
            "{safe_year} 年历史快照：全年漏打卡 {} 天，请假 {} 段",
            past_miss_dates.len(),
            leaves.len()
        ));
    }
    if has_recent_anomaly || !current_month_miss_dates.is_empty() {
        recent_lines.push(
            "⚠️ 特别提醒：系统检测到您近期存在漏打卡或待打卡记录，请尽快核实补卡！".to_string(),
        );
    } else {
        recent_lines.push("✅ 最近三天及本月历史工作日打卡状态正常。".to_string());
    }

    AttendanceYearSnapshot {
        job_number,
        year: safe_year,
        fetched_at: now_iso(),
        today: today_str.to_string(),
        days,
        leaves,
        past_miss_dates,
        current_month_miss_dates,
        today_needs_attention,
        today_record,
        recent_three_days_text: recent_lines.join("\n"),
    }
}

pub async fn fetch_attendance_detail(
    api_url: &str,
    x_token: &str,
    job_number: i64,
    year: i32,
) -> Result<Value, String> {
    if job_number <= 0 {
        return Err("请先配置有效的员工工号 (jobNumber，如 30001398)".to_string());
    }
    if job_number > MAX_JOB_NUMBER {
        return Err(format!(
            "员工工号 ({job_number}) 超出 32 位整数范围，请填写数字员工工号（如 30001398），勿填写身份证号或手机号"
        ));
    }
    let token = x_token.trim();
    if token.is_empty() {
        return Err("尚未配置考勤 X-token，请先扫码登录获取或手动粘贴".to_string());
    }
    let resp = http_client()
        .post(api_url.trim())
        .header("Content-Type", "application/json")
        .header("X-token", token)
        .json(&json!({
            "jobNumber": job_number,
            "year": year
        }))
        .send()
        .await
        .map_err(|e| format!("考勤接口网络请求失败: {e}"))?;

    let status = resp.status().as_u16();
    let text = resp
        .text()
        .await
        .map_err(|e| format!("读取考勤接口响应失败: {e}"))?;

    if status == 401 || status == 403 {
        return Err(format!("TOKEN_EXPIRED: HTTP {status}，X-token 已失效或无权限"));
    }
    if status >= 400 {
        return Err(format!("考勤接口返回 HTTP {status}: {}", text.chars().take(200).collect::<String>()));
    }
    if crate::worktime::client::looks_like_html_login_page(&text) {
        return Err("TOKEN_EXPIRED: 考勤接口重定向至登录页，X-token 已失效".to_string());
    }

    let parsed: Value = serde_json::from_str(&text)
        .map_err(|e| format!("解析考勤 JSON 响应失败: {e} ({})", text.chars().take(120).collect::<String>()))?;

    let code = parsed.get("code").and_then(|v| v.as_i64()).unwrap_or(-1);
    if code != 1 {
        let msg = parsed
            .get("msg")
            .or_else(|| parsed.get("message"))
            .map(val_as_str)
            .unwrap_or_else(|| "Token 已失效或过期".to_string());
        return Err(format!("TOKEN_EXPIRED: code={code}, msg={msg}"));
    }

    Ok(parsed)
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

pub fn build_attendance_soap_xml(soap: &AttendanceSoapConfig, content: &str, envelope: bool) -> String {
    let ns = if soap.soap_namespace.trim().is_empty() {
        DEFAULT_SOAP_NAMESPACE
    } else {
        soap.soap_namespace.trim()
    };
    let inner = format!(
        r#"<ser:sendTextMsg xmlns:ser="{ns}">
    <arg0>
        <sys_id>{sys_id}</sys_id>
        <sys_id_pass>{sys_id_pass}</sys_id_pass>
        <sys_flag>{sys_flag}</sys_flag>
        <userType>{user_type}</userType>
        <userNum>{user_num}</userNum>
        <content>{content}</content>
    </arg0>
</ser:sendTextMsg>"#,
        ns = xml_escape(ns),
        sys_id = xml_escape(soap.sys_id.trim()),
        sys_id_pass = xml_escape(&soap.sys_id_pass),
        sys_flag = xml_escape(soap.sys_flag.trim()),
        user_type = xml_escape(soap.user_type.trim()),
        user_num = xml_escape(soap.user_num.trim()),
        content = xml_escape(content),
    );
    if envelope {
        format!(
            r#"<?xml version="1.0" encoding="utf-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">
    <soapenv:Header/>
    <soapenv:Body>
        {inner}
    </soapenv:Body>
</soapenv:Envelope>"#
        )
    } else {
        format!("<?xml version=\"1.0\" encoding=\"utf-8\"?>\n{inner}")
    }
}

fn response_has_soap_ok(text: &str) -> bool {
    if let Ok(re) = Regex::new(r"<(?:[A-Za-z0-9_]+:)?errCode>\s*000000\s*</(?:[A-Za-z0-9_]+:)?errCode>") {
        return re.is_match(text);
    }
    text.contains("errCode>000000<")
}

pub async fn send_attendance_soap_notice(
    soap: &AttendanceSoapConfig,
    content: &str,
) -> Result<AttendancePushResult, String> {
    if soap.soap_url.trim().is_empty() {
        return Err("请先配置消息下发接口地址 (soapUrl)".to_string());
    }
    if soap.user_num.trim().is_empty() {
        return Err("请先配置接收人账号 (手机号或身份证号 userNum)".to_string());
    }
    if content.trim().is_empty() {
        return Err("提醒消息内容不能为空".to_string());
    }

    let xml_direct = build_attendance_soap_xml(soap, content, false);
    let resp = http_client()
        .post(soap.soap_url.trim())
        .header("Content-Type", "text/xml; charset=utf-8")
        .body(xml_direct.into_bytes())
        .send()
        .await
        .map_err(|e| format!("消息下发接口连接失败: {e}"))?;
    let status = resp.status().as_u16();
    let text = resp.text().await.unwrap_or_default();
    if status == 200 && response_has_soap_ok(&text) {
        return Ok(AttendancePushResult {
            ok: true,
            response_snippet: text.chars().take(240).collect(),
            message: format!("已成功下发考勤提醒至 {}", soap.user_num.trim()),
            sent_content: content.to_string(),
        });
    }

    // Fallback once with full SOAP Envelope in case server requires soapenv:Envelope
    let xml_env = build_attendance_soap_xml(soap, content, true);
    if let Ok(r2) = http_client()
        .post(soap.soap_url.trim())
        .header("Content-Type", "text/xml; charset=utf-8")
        .header("SOAPAction", "\"\"")
        .body(xml_env.into_bytes())
        .send()
        .await
    {
        let s2 = r2.status().as_u16();
        let t2 = r2.text().await.unwrap_or_default();
        if s2 == 200 && response_has_soap_ok(&t2) {
            return Ok(AttendancePushResult {
                ok: true,
                response_snippet: t2.chars().take(240).collect(),
                message: format!("已成功下发考勤提醒至 {}", soap.user_num.trim()),
                sent_content: content.to_string(),
            });
        }
        return Ok(AttendancePushResult {
            ok: false,
            response_snippet: t2.chars().take(240).collect(),
            message: format!(
                "消息下发未返回 errCode=000000 (HTTP {s2}): {}",
                t2.chars().take(160).collect::<String>()
            ),
            sent_content: content.to_string(),
        });
    }

    Ok(AttendancePushResult {
        ok: false,
        response_snippet: text.chars().take(240).collect(),
        message: format!(
            "消息下发未返回 errCode=000000 (HTTP {status}): {}",
            text.chars().take(160).collect::<String>()
        ),
        sent_content: content.to_string(),
    })
}

async fn query_and_save_attendance(
    app: &AppHandle,
    year_opt: Option<i32>,
    job_opt: Option<i64>,
    is_heartbeat: bool,
) -> Result<AttendanceYearSnapshot, String> {
    let root = data_root_dir(app)?;
    let mut cfg = load_attendance_config_from_root(&root)?;
    if let Some(j) = job_opt {
        if j != 0 {
            if !is_valid_job_number(j) {
                return Err(format!(
                    "员工工号 ({j}) 超出 32 位整数范围，请填写数字员工工号（如 30001398），勿填写身份证号或手机号"
                ));
            }
            cfg.job_number = j;
        }
    }
    let cur_year = Local::now().year();
    let target_year = year_opt.unwrap_or(cur_year).clamp(1900, 2100);

    match fetch_attendance_detail(&cfg.api_url, &cfg.x_token, cfg.job_number, target_year).await {
        Ok(raw) => {
            let today = today_ymd();
            let now_hhmm = Local::now().format("%H:%M").to_string();
            let snap = build_attendance_snapshot(
                &raw,
                cfg.job_number,
                target_year,
                &today,
                &now_hhmm,
                &cfg.evening_remind_time,
            );
            cfg.token_status = "valid".to_string();
            cfg.last_heartbeat_at = now_iso();
            if target_year == cur_year {
                cfg.cached_snapshot = Some(snap.clone());
            }
            save_attendance_config_to_root(&root, &cfg)?;
            if let Ok(mut rt) = ATTENDANCE_RUNTIME.lock() {
                rt.session_verified = true;
                rt.last_ping_at = Some(Instant::now());
                rt.last_expired_alert_token.clear();
            }
            let _ = app.emit("attendance-updated", &snap);
            if !is_heartbeat {
                emit_app_log(
                    app,
                    format!(
                        "🕒 [考勤同步] 已刷新 {} 年考勤（历史漏卡 {} 天，本月 {} 天）",
                        target_year,
                        snap.past_miss_dates.len(),
                        snap.current_month_miss_dates.len()
                    ),
                );
            }
            Ok(snap)
        }
        Err(err) => {
            let is_expired = err.starts_with("TOKEN_EXPIRED:");
            if is_expired {
                cfg.token_status = "expired".to_string();
                let _ = save_attendance_config_to_root(&root, &cfg);
                let token_fp = cfg.x_token.clone();
                let should_emit = if let Ok(mut rt) = ATTENDANCE_RUNTIME.lock() {
                    rt.session_verified = false;
                    if rt.last_expired_alert_token != token_fp {
                        rt.last_expired_alert_token = token_fp;
                        true
                    } else {
                        false
                    }
                } else {
                    true
                };
                if should_emit {
                    let _ = app.emit(
                        "attendance-token-expired",
                        json!({ "message": err }),
                    );
                    emit_app_log(app, format!("⚠️ [考勤保活] {err}，请重新扫码获取 X-token"));
                }
            } else if err.contains("网络请求失败") || err.to_lowercase().contains("timed out") {
                cfg.token_status = "offline".to_string();
                let _ = save_attendance_config_to_root(&root, &cfg);
            }
            Err(err)
        }
    }
}

pub async fn tick_attendance_background(app: AppHandle) {
    let Ok(root) = data_root_dir(&app) else {
        return;
    };
    let Ok(cfg) = load_attendance_config_from_root(&root) else {
        return;
    };
    let session_verified = ATTENDANCE_RUNTIME
        .lock()
        .map(|rt| rt.session_verified)
        .unwrap_or(false);
    // 仅在当前会话已检测到考勤登录/校验成功后才执行后台保活
    if !should_run_attendance_heartbeat(&cfg, session_verified) {
        return;
    }

    let interval = Duration::from_secs(cfg.heartbeat_interval_secs.clamp(60, 3600));
    let due = ATTENDANCE_RUNTIME
        .lock()
        .map(|rt| {
            rt.last_ping_at
                .map(|t| t.elapsed() >= interval)
                .unwrap_or(true)
        })
        .unwrap_or(false);
    if !due {
        return;
    }

    // Mark ping attempt timestamp before awaiting network so failures wait for next interval
    if let Ok(mut rt) = ATTENDANCE_RUNTIME.lock() {
        rt.last_ping_at = Some(Instant::now());
    }

    match query_and_save_attendance(&app, None, None, true).await {
        Ok(snap) => {
            emit_app_log(
                &app,
                format!(
                    "💓 [考勤保活] X-token 保活成功（工号 {}，每 {} 秒）",
                    cfg.job_number, cfg.heartbeat_interval_secs
                ),
            );

            if cfg.auto_remind_enabled {
                let today = today_ymd();
                let now_hhmm = Local::now().format("%H:%M").to_string();

                if !snap.current_month_miss_dates.is_empty() {
                    let should_alert_past = ATTENDANCE_RUNTIME
                        .lock()
                        .map(|mut rt| {
                            if rt.last_past_alert_date != today {
                                rt.last_past_alert_date = today.clone();
                                true
                            } else {
                                false
                            }
                        })
                        .unwrap_or(false);
                    if should_alert_past {
                        let preview = snap
                            .current_month_miss_dates
                            .iter()
                            .rev()
                            .take(3)
                            .cloned()
                            .collect::<Vec<_>>()
                            .join("、");
                        let _ = app.emit(
                            "attendance-miss-alert",
                            json!({
                                "kind": "past_miss",
                                "dates": snap.current_month_miss_dates,
                                "message": format!(
                                    "考勤提醒：本月发现 {} 个历史工作日存在漏打卡/未补全记录（{}）",
                                    snap.current_month_miss_dates.len(),
                                    preview
                                ),
                            }),
                        );
                    }
                }

                if let Some(ref tr) = snap.today_record {
                    if tr.is_workday
                        && tr.leave_type.is_none()
                        && now_hhmm >= cfg.evening_remind_time
                        && (tr.status == "missing" || tr.is_today_pending_off)
                    {
                        let should_alert_evening = ATTENDANCE_RUNTIME
                            .lock()
                            .map(|mut rt| {
                                if rt.last_evening_alert_date != today {
                                    rt.last_evening_alert_date = today.clone();
                                    true
                                } else {
                                    false
                                }
                            })
                            .unwrap_or(false);
                        if should_alert_evening {
                            let msg = if tr.clock.is_empty() {
                                format!("下班打卡提醒：今日 ({today}) 暂未检测到任何打卡记录，请记得打卡！")
                            } else {
                                format!(
                                    "下班打卡提醒：今日 ({today}) 状态为「{}」，离开前别忘了打下班卡！",
                                    tr.clock
                                )
                            };
                            let _ = app.emit(
                                "attendance-miss-alert",
                                json!({
                                    "kind": "evening_miss",
                                    "dates": [today.clone()],
                                    "message": msg,
                                }),
                            );

                            let push_key = format!("{today}:evening");
                            if cfg.soap.push_enabled
                                && cfg.soap.auto_push_on_miss
                                && cfg.soap.last_auto_push_key != push_key
                                && !cfg.soap.user_num.trim().is_empty()
                            {
                                match send_attendance_soap_notice(&cfg.soap, &snap.recent_three_days_text).await {
                                    Ok(res) if res.ok => {
                                        if let Ok(mut fresh) = load_attendance_config_from_root(&root) {
                                            fresh.soap.last_auto_push_key = push_key;
                                            let _ = save_attendance_config_to_root(&root, &fresh);
                                        }
                                        emit_app_log(&app, format!("📱 [考勤自动提醒] {}", res.message));
                                    }
                                    Ok(res) => {
                                        emit_app_log(&app, format!("⚠️ [考勤自动提醒] {}", res.message));
                                    }
                                    Err(e) => {
                                        emit_app_log(&app, format!("⚠️ [考勤自动提醒] {e}"));
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        Err(e) => {
            if !e.starts_with("TOKEN_EXPIRED:") {
                emit_app_log(&app, format!("⚠️ [考勤保活] 心跳请求异常: {e}"));
            }
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// QR 登录窗口自动捕获 X-token
// ─────────────────────────────────────────────────────────────────────────────

const ATTENDANCE_LOGIN_INIT_SCRIPT: &str = r#"
(function () {
  if (window.__lwAttInitInstalled) return;
  window.__lwAttInitInstalled = true;
  try {
    document.cookie = "__lw_att_xtoken=; path=/; max-age=0";
    document.cookie = "__lw_att_jobnum=; path=/; max-age=0";
  } catch (_) {}

  function saveToken(tok) {
    try {
      var clean = String(tok || "").trim();
      if (!clean || clean.length < 8) return;
      document.cookie = "__lw_att_xtoken=" + encodeURIComponent(clean) + "; path=/; max-age=3600";
    } catch (_) {}
  }

  function saveJobNumber(num) {
    try {
      var s = String(num || "").trim();
      if (!/^\d{1,10}$/.test(s)) return;
      var n = parseInt(s, 10);
      if (isFinite(n) && n > 0 && n <= 2147483647) {
        document.cookie = "__lw_att_jobnum=" + n + "; path=/; max-age=3600";
      }
    } catch (_) {}
  }

  function inspectHeaders(headers) {
    if (!headers) return;
    try {
      if (typeof headers.forEach === "function") {
        headers.forEach(function (v, k) {
          if (String(k).toLowerCase() === "x-token") saveToken(v);
        });
      } else if (typeof headers === "object") {
        for (var k in headers) {
          if (Object.prototype.hasOwnProperty.call(headers, k) && String(k).toLowerCase() === "x-token") {
            saveToken(headers[k]);
          }
        }
      }
    } catch (_) {}
  }

  function extractJobFromObj(obj) {
    if (!obj || typeof obj !== "object") return;
    if (obj.jobNumber) saveJobNumber(obj.jobNumber);
    if (obj.jobNo) saveJobNumber(obj.jobNo);
    if (obj.employeeNo) saveJobNumber(obj.employeeNo);
    if (obj.userInfo && typeof obj.userInfo === "object") {
      if (obj.userInfo.jobNumber) saveJobNumber(obj.userInfo.jobNumber);
      if (obj.userInfo.jobNo) saveJobNumber(obj.userInfo.jobNo);
      if (obj.userInfo.employeeNo) saveJobNumber(obj.userInfo.employeeNo);
    }
  }

  function inspectBody(body) {
    if (!body || typeof body !== "string") return;
    try {
      var obj = JSON.parse(body);
      extractJobFromObj(obj);
      if (obj && obj.data && typeof obj.data === "object") extractJobFromObj(obj.data);
    } catch (_) {}
  }

  function inspectResponseJson(text) {
    if (!text || typeof text !== "string" || text.length > 65536) return;
    try {
      var obj = JSON.parse(text);
      if (!obj || typeof obj !== "object") return;
      if (typeof obj.xToken === "string") saveToken(obj.xToken);
      else if (obj.data && typeof obj.data === "object") {
        if (typeof obj.data.xToken === "string") saveToken(obj.data.xToken);
        else if (typeof obj.data.token === "string") saveToken(obj.data.token);
      }
      extractJobFromObj(obj);
      if (obj.data && typeof obj.data === "object") extractJobFromObj(obj.data);
    } catch (_) {}
  }

  function scanStorage() {
    try {
      [window.localStorage, window.sessionStorage].forEach(function (st) {
        if (!st) return;
        for (var i = 0; i < st.length; i++) {
          var k = st.key(i);
          if (!k) continue;
          if (/^(x[-_]?token|token|access[-_]?token|auth[-_]?token)$/i.test(k)) {
            var val = st.getItem(k);
            if (val) {
              try {
                var parsed = JSON.parse(val);
                if (typeof parsed === "string") saveToken(parsed);
                else if (parsed && typeof parsed.token === "string") saveToken(parsed.token);
              } catch (_) {
                saveToken(val);
              }
            }
          }
          if (/user|emp|staff|info/i.test(k)) {
            var v2 = st.getItem(k);
            if (v2 && v2.indexOf("jobNumber") !== -1) inspectBody(v2);
          }
        }
      });
    } catch (_) {}
  }

  var origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (String(name || "").toLowerCase() === "x-token") {
      saveToken(value);
    }
    return origSetHeader.apply(this, arguments);
  };

  var origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    inspectBody(body);
    this.addEventListener("load", function () {
      try {
        var hdr = this.getResponseHeader && (this.getResponseHeader("X-token") || this.getResponseHeader("x-token"));
        if (hdr) saveToken(hdr);
        if (typeof this.responseText === "string" && (this.responseText.indexOf("token") !== -1 || this.responseText.indexOf("jobNumber") !== -1)) {
          inspectResponseJson(this.responseText);
        }
      } catch (_) {}
      scanStorage();
    });
    return origSend.apply(this, arguments);
  };

  if (typeof window.fetch === "function") {
    var origFetch = window.fetch;
    window.fetch = function (input, init) {
      try {
        if (input && input.headers) inspectHeaders(input.headers);
        if (init && init.headers) inspectHeaders(init.headers);
        if (init && init.body) inspectBody(init.body);
      } catch (_) {}
      return origFetch.apply(this, arguments).then(function (resp) {
        try {
          var hdr = resp && resp.headers && resp.headers.get && (resp.headers.get("X-token") || resp.headers.get("x-token"));
          if (hdr) saveToken(hdr);
          if (resp && typeof resp.clone === "function") {
            var ct = (resp.headers && resp.headers.get && resp.headers.get("content-type")) || "";
            if (ct.indexOf("json") !== -1) {
              resp.clone().text().then(function (t) {
                if (t && (t.indexOf("token") !== -1 || t.indexOf("jobNumber") !== -1)) {
                  inspectResponseJson(t);
                }
              }).catch(function () {});
            }
          }
        } catch (_) {}
        scanStorage();
        return resp;
      });
    };
  }

  setInterval(scanStorage, 900);
})();
"#;

fn extract_attendance_from_window(
    win: &WebviewWindow,
    url: &tauri::Url,
) -> (Option<String>, Option<i64>) {
    let mut token: Option<String> = None;
    let mut job_num: Option<i64> = None;

    let mut all_cookies = win.cookies_for_url(url.clone()).unwrap_or_default();
    if all_cookies.is_empty() {
        if let Ok(c2) = win.cookies() {
            all_cookies = c2;
        }
    }
    for c in all_cookies {
        let name = c.name().trim();
        let val = c.value().trim();
        if val.is_empty() {
            continue;
        }
        if name == "__lw_att_xtoken" || name.eq_ignore_ascii_case("x-token") {
            let decoded = percent_decode_str(val).decode_utf8_lossy().trim().to_string();
            if !decoded.is_empty() {
                token = Some(decoded);
            }
        } else if name == "__lw_att_jobnum" {
            if let Ok(n) = val.parse::<i64>() {
                if is_valid_job_number(n) {
                    job_num = Some(n);
                }
            }
        }
    }
    (token, job_num)
}

fn spawn_attendance_login_watcher(
    app: AppHandle,
    url: tauri::Url,
    watch_id: u64,
    prev_expired_token: Option<String>,
) {
    tauri::async_runtime::spawn(async move {
        let mut token_wait_grace: u8 = 0;
        for _ in 0..300 {
            tokio::time::sleep(Duration::from_millis(1000)).await;
            if ATTENDANCE_WATCH_GEN.load(Ordering::SeqCst) != watch_id {
                break;
            }
            let Some(win) = app.get_webview_window("attendance-login") else {
                break;
            };
            let (tok_opt, job_opt) = extract_attendance_from_window(&win, &url);
            let Some(tok) = tok_opt else {
                continue;
            };
            if prev_expired_token.as_deref() == Some(tok.as_str()) {
                continue;
            }

            if job_opt.is_none() && token_wait_grace < 2 {
                let already_has_job = data_root_dir(&app)
                    .ok()
                    .and_then(|r| load_attendance_config_from_root(&r).ok())
                    .map(|c| is_valid_job_number(c.job_number))
                    .unwrap_or(false);
                if !already_has_job {
                    token_wait_grace += 1;
                    continue;
                }
            }

            if ATTENDANCE_WATCH_GEN
                .compare_exchange(
                    watch_id,
                    watch_id.wrapping_add(1),
                    Ordering::SeqCst,
                    Ordering::SeqCst,
                )
                .is_err()
            {
                break;
            }

            if let Ok(root) = data_root_dir(&app) {
                if let Ok(mut cfg) = load_attendance_config_from_root(&root) {
                    cfg.x_token = tok;
                    cfg.token_status = "valid".to_string();
                    cfg.token_updated_at = now_iso();
                    if let Some(j) = job_opt {
                        if is_valid_job_number(j) {
                            cfg.job_number = j;
                        }
                    } else if !is_valid_job_number(cfg.job_number) {
                        if let Ok(settings) = load_settings_sync(&app) {
                            if let Some(lu) = settings.last_user {
                                if let Some(n) = infer_job_number_from_last_user(&lu) {
                                    cfg.job_number = n;
                                }
                            }
                        }
                    }
                    let _ = save_attendance_config_to_root(&root, &cfg);
                    if let Ok(mut rt) = ATTENDANCE_RUNTIME.lock() {
                        rt.last_expired_alert_token.clear();
                        rt.last_ping_at = None;
                    }
                    let _ = app.emit("attendance-login-succeeded", &cfg);
                    if is_valid_job_number(cfg.job_number) {
                        let _ = query_and_save_attendance(&app, None, None, false).await;
                    }
                }
            }

            let _ = win.close();
            let _ = app.emit("attendance-login-closed", json!({ "closed": true }));
            emit_app_log(&app, "✅ [考勤登录] 已自动捕获 X-token 并关闭扫码窗口");
            break;
        }
    });
}

#[tauri::command]
pub fn get_attendance_config(app: AppHandle) -> Result<AttendanceConfig, String> {
    let root = data_root_dir(&app)?;
    let mut cfg = load_attendance_config_from_root(&root)?;
    if !is_valid_job_number(cfg.job_number) {
        cfg.job_number = 0;
        if let Ok(settings) = load_settings_sync(&app) {
            if let Some(lu) = settings.last_user {
                if let Some(n) = infer_job_number_from_last_user(&lu) {
                    cfg.job_number = n;
                }
            }
        }
    }
    Ok(cfg)
}

#[tauri::command]
pub fn save_attendance_config(
    app: AppHandle,
    mut config: AttendanceConfig,
) -> Result<AttendanceConfig, String> {
    if config.job_number < 0 || config.job_number > MAX_JOB_NUMBER {
        return Err(
            "员工工号 (jobNumber) 必须为 1~2147483647 范围内的数字工号（如 30001398），请勿填写身份证号或手机号"
                .to_string(),
        );
    }
    let root = data_root_dir(&app)?;
    let existing = load_attendance_config_from_root(&root).unwrap_or_default();
    let job_changed = config.job_number != existing.job_number;
    let token_changed = config.x_token.trim() != existing.x_token.trim();
    if job_changed {
        config.cached_snapshot = None;
    } else if config.cached_snapshot.is_none() {
        config.cached_snapshot = existing.cached_snapshot;
    }
    if token_changed && !config.x_token.trim().is_empty() {
        config.token_updated_at = now_iso();
        config.token_status = "valid".to_string();
    }
    if config.soap.last_auto_push_key.is_empty() {
        config.soap.last_auto_push_key = existing.soap.last_auto_push_key;
    }
    normalize_attendance_config(&mut config);
    save_attendance_config_to_root(&root, &config)?;
    if let Ok(mut rt) = ATTENDANCE_RUNTIME.lock() {
        rt.last_expired_alert_token.clear();
        if !config.enabled
            || config.x_token.trim().is_empty()
            || !is_valid_job_number(config.job_number)
        {
            rt.session_verified = false;
            rt.last_ping_at = None;
        } else if job_changed || token_changed {
            rt.session_verified = false;
            rt.last_ping_at = None;
        }
    }
    Ok(config)
}

#[tauri::command]
pub async fn query_attendance(
    app: AppHandle,
    year: Option<i32>,
    job_number: Option<i64>,
) -> Result<AttendanceYearSnapshot, String> {
    query_and_save_attendance(&app, year, job_number, false).await
}

#[tauri::command]
pub async fn open_attendance_login_window(
    app: AppHandle,
    force: Option<bool>,
) -> Result<LoginWindowResult, String> {
    let root = data_root_dir(&app)?;
    let cfg = load_attendance_config_from_root(&root).unwrap_or_default();
    let api_cfg = load_api_config_sync(&app).unwrap_or_default();
    let url_str = cfg.login_url.clone();
    let is_http = url_str.to_ascii_lowercase().starts_with("http://");
    let forced = force.unwrap_or(false);

    let probe = if !forced {
        let res = probe_url(&url_str, api_cfg.rules.connect_check_timeout_ms).await;
        if !res.reachable {
            ATTENDANCE_WATCH_GEN.fetch_add(1, Ordering::SeqCst);
            if let Some(stale) = app.get_webview_window("attendance-login") {
                let _ = stale.close();
            }
            let _ = app.emit("attendance-login-closed", json!({ "closed": true }));
            emit_app_log(
                &app,
                format!("⚠️ 考勤内网不可达 ({url_str})：{}", res.message),
            );
            return Ok(LoginWindowResult {
                opened: false,
                is_http,
                probe: res,
            });
        }
        res
    } else {
        ProbeResult {
            reachable: true,
            url: url_str.clone(),
            host: String::new(),
            port: 18081,
            status_code: None,
            latency_ms: 0,
            reason_kind: "forced".to_string(),
            message: "已强制打开考勤登录窗口".to_string(),
        }
    };

    let url: tauri::Url = url_str
        .parse()
        .map_err(|e| format!("无效考勤登录 URL {url_str}: {e}"))?;
    let prev_expired_token = if cfg.token_status == "expired" && !cfg.x_token.trim().is_empty() {
        Some(cfg.x_token.trim().to_string())
    } else {
        None
    };
    let watch_gen = ATTENDANCE_WATCH_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    let title = "考勤扫码登录（登录成功后将自动捕获 X-token 并同步）";

    if let Some(win) = app.get_webview_window("attendance-login") {
        let _ = win.eval(
            "document.cookie='__lw_att_xtoken=; path=/; max-age=0';document.cookie='__lw_att_jobnum=; path=/; max-age=0';",
        );
        let _ = win.set_title(title);
        let _ = win.navigate(url.clone());
        let _ = win.show();
        let _ = win.set_focus();
        spawn_attendance_login_watcher(app.clone(), url, watch_gen, prev_expired_token);
        return Ok(LoginWindowResult {
            opened: true,
            is_http,
            probe,
        });
    }

    let win = WebviewWindowBuilder::new(&app, "attendance-login", WebviewUrl::External(url.clone()))
        .title(title)
        .inner_size(1080.0, 780.0)
        .initialization_script(ATTENDANCE_LOGIN_INIT_SCRIPT)
        .build()
        .map_err(|e| format!("打开考勤登录窗口失败: {e}"))?;

    let app_ev = app.clone();
    win.on_window_event(move |event| {
        if matches!(
            event,
            WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed
        ) {
            ATTENDANCE_WATCH_GEN.fetch_add(1, Ordering::SeqCst);
            let _ = app_ev.emit("attendance-login-closed", json!({ "closed": true }));
        }
    });

    spawn_attendance_login_watcher(app.clone(), url, watch_gen, prev_expired_token);
    emit_app_log(&app, format!("🔑 [考勤登录] 已打开扫码登录窗口: {url_str}"));
    Ok(LoginWindowResult {
        opened: true,
        is_http,
        probe,
    })
}

#[tauri::command]
pub async fn close_attendance_login_window(app: AppHandle) -> Result<bool, String> {
    ATTENDANCE_WATCH_GEN.fetch_add(1, Ordering::SeqCst);
    if let Some(win) = app.get_webview_window("attendance-login") {
        let _ = win.close();
        let _ = app.emit("attendance-login-closed", json!({ "closed": true }));
        Ok(true)
    } else {
        let _ = app.emit("attendance-login-closed", json!({ "closed": true }));
        Ok(false)
    }
}

#[tauri::command]
pub async fn capture_attendance_login_token(app: AppHandle) -> Result<AttendanceConfig, String> {
    let win = app
        .get_webview_window("attendance-login")
        .ok_or_else(|| "请先点击「扫码获取 Token」打开考勤登录窗口".to_string())?;
    let root = data_root_dir(&app)?;
    let mut cfg = load_attendance_config_from_root(&root)?;
    let url: tauri::Url = cfg
        .login_url
        .parse()
        .map_err(|e| format!("无效考勤登录 URL: {e}"))?;

    let (tok_opt, job_opt) = extract_attendance_from_window(&win, &url);
    let Some(tok) = tok_opt else {
        return Err("暂未捕获到 X-token，请确认已扫码登录并刷新考勤页面后再试，或使用「手动配置 Token」".to_string());
    };

    ATTENDANCE_WATCH_GEN.fetch_add(1, Ordering::SeqCst);
    cfg.x_token = tok;
    cfg.token_status = "valid".to_string();
    cfg.token_updated_at = now_iso();
    if let Some(j) = job_opt {
        if is_valid_job_number(j) {
            cfg.job_number = j;
        }
    }
    save_attendance_config_to_root(&root, &cfg)?;
    let _ = win.close();
    let _ = app.emit("attendance-login-closed", json!({ "closed": true }));
    let _ = app.emit("attendance-login-succeeded", &cfg);
    if is_valid_job_number(cfg.job_number) {
        let _ = query_and_save_attendance(&app, None, None, false).await;
        cfg = load_attendance_config_from_root(&root).unwrap_or(cfg);
    }
    Ok(cfg)
}

#[tauri::command]
pub fn logout_attendance(app: AppHandle) -> Result<AttendanceConfig, String> {
    let root = data_root_dir(&app)?;
    let mut cfg = load_attendance_config_from_root(&root)?;
    cfg.x_token.clear();
    cfg.token_status = "unconfigured".to_string();
    cfg.token_updated_at.clear();
    save_attendance_config_to_root(&root, &cfg)?;
    if let Ok(mut rt) = ATTENDANCE_RUNTIME.lock() {
        rt.session_verified = false;
        rt.last_ping_at = None;
        rt.last_expired_alert_token.clear();
    }
    Ok(cfg)
}

#[tauri::command]
pub async fn send_attendance_reminder(
    app: AppHandle,
    custom_content: Option<String>,
) -> Result<AttendancePushResult, String> {
    let root = data_root_dir(&app)?;
    let cfg = load_attendance_config_from_root(&root)?;
    let content = match custom_content {
        Some(c) if !c.trim().is_empty() => c.trim().to_string(),
        _ => cfg
            .cached_snapshot
            .as_ref()
            .map(|s| s.recent_three_days_text.clone())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "【考勤打卡提醒】\n请及时核对今日及近期考勤打卡记录。".to_string()),
    };
    let res = send_attendance_soap_notice(&cfg.soap, &content).await?;
    emit_app_log(
        &app,
        format!(
            "{} [考勤消息下发] {}",
            if res.ok { "📱" } else { "⚠️" },
            res.message
        ),
    );
    Ok(res)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    #[test]
    fn test_attendance_rules_exclude_holidays_and_leaves_and_detect_missed_clocks() {
        // 2026-07-01..07-02: leave (Wed, Thu)
        // 2026-07-03: Friday missing empty
        // 2026-07-04..07-05: weekend (Sat, Sun)
        // 2026-07-06: normal "08:44:02-18:35:10"
        // 2026-07-07: supplement "08:44:02-18:35:10（补卡）"
        // 2026-07-08: past day with "08:44:02-待打卡" -> missing
        // 2026-07-09: today with "08:44:02-待打卡"
        let raw = json!({
            "code": 1,
            "msg": "成功",
            "clockInfo": [
                {
                    "month": "7",
                    "clockDetail": [
                        { "date": "2026-07-01", "clock": "" },
                        { "date": "2026-07-02", "clock": "" },
                        { "date": "2026-07-03", "clock": "" },
                        { "date": "2026-07-04", "clock": "" },
                        { "date": "2026-07-05", "clock": "" },
                        { "date": "2026-07-06", "clock": "08:44:02-18:35:10" },
                        { "date": "2026-07-07", "clock": "08:44:02-18:35:10（补卡）" },
                        { "date": "2026-07-08", "clock": "08:44:02-待打卡" },
                        { "date": "2026-07-09", "clock": "08:44:02-待打卡" }
                    ]
                }
            ],
            "leaveInfo": {
                "detail": [
                    { "date": "2026-07-01 至 2026-07-02", "type": "年假" }
                ]
            }
        });

        // At 14:00 (after 12:00, before 18:30): today shows pending_off + today_needs_attention=true
        let snap = build_attendance_snapshot(&raw, 30001398, 2026, "2026-07-09", "14:00", "18:30");
        assert_eq!(snap.leaves.len(), 1);
        assert_eq!(snap.leaves[0].days, 2);
        assert_eq!(snap.past_miss_dates, vec!["2026-07-03", "2026-07-08"]);
        assert!(snap.today_needs_attention);
        assert_eq!(snap.today_record.as_ref().unwrap().status, "pending_off");

        let by_date: HashMap<&str, &AttendanceDayRecord> =
            snap.days.iter().map(|d| (d.date.as_str(), d)).collect();
        assert_eq!(by_date["2026-07-01"].status, "leave");
        assert_eq!(by_date["2026-07-02"].status, "leave");
        assert_eq!(by_date["2026-07-03"].status, "missing");
        assert_eq!(by_date["2026-07-04"].status, "rest");
        assert_eq!(by_date["2026-07-05"].status, "rest");
        assert_eq!(by_date["2026-07-06"].status, "normal");
        assert_eq!(by_date["2026-07-07"].status, "supplement");
        assert_eq!(by_date["2026-07-08"].status, "missing");

        // At 19:00 (after 18:30): today "待打卡" turns into "missing"
        let snap_eve = build_attendance_snapshot(&raw, 30001398, 2026, "2026-07-09", "19:00", "18:30");
        assert_eq!(snap_eve.today_record.as_ref().unwrap().status, "missing");
        assert!(snap_eve.recent_three_days_text.contains("2026-07-09 : 08:44:02-待打卡"));
        assert!(snap_eve.recent_three_days_text.contains("特别提醒"));

        // At 09:00 (before 12:00): today "08:44:02-待打卡" is pending_off and does NOT trigger anomaly
        let snap_am = build_attendance_snapshot(&raw, 30001398, 2026, "2026-07-09", "09:00", "18:30");
        assert!(!snap_am.today_needs_attention);
        assert_eq!(snap_am.today_record.as_ref().unwrap().status, "pending_off");

        // Flexible date formats ("2026/7/1 至 2026/7/2"), evening-only punch ("18:35:10" -> missing morning card),
        // and historical year summary when querying a past year.
        let flex_raw = json!({
            "code": 1,
            "msg": "成功",
            "clockInfo": [
                {
                    "month": "7",
                    "clockDetail": [
                        { "date": "2026/7/1", "clock": "" },
                        { "date": "2026/7/2", "clock": "" },
                        { "date": "2026/7/3", "clock": "18:35:10" }
                    ]
                }
            ],
            "leaveInfo": {
                "detail": [
                    { "date": "2026/7/1 至 2026/7/2", "type": "年假" }
                ]
            }
        });
        let flex_snap = build_attendance_snapshot(&flex_raw, 30001398, 2026, "2027-01-10", "10:00", "18:30");
        let flex_by_date: HashMap<&str, &AttendanceDayRecord> =
            flex_snap.days.iter().map(|d| (d.date.as_str(), d)).collect();
        assert_eq!(flex_by_date["2026-07-01"].status, "leave");
        assert_eq!(flex_by_date["2026-07-02"].status, "leave");
        assert_eq!(flex_by_date["2026-07-03"].status, "missing");
        assert_eq!(flex_by_date["2026-07-03"].clock_out, "18:35:10");
        assert_eq!(flex_by_date["2026-07-03"].anomaly_reason, "缺少上班卡");
        assert!(flex_snap.recent_three_days_text.contains("2026 年历史快照"));
    }

    #[test]
    fn test_attendance_http_and_soap_mock_roundtrip() {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();

        rt.block_on(async {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let addr = listener.local_addr().unwrap();

            let srv = tokio::spawn(async move {
                for _ in 0..3 {
                    let (mut sock, _) = listener.accept().await.unwrap();
                    let mut buf = Vec::new();
                    let mut tmp_buf = [0u8; 4096];
                    let header_end = loop {
                        let n = sock.read(&mut tmp_buf).await.unwrap_or(0);
                        if n == 0 {
                            break buf.len();
                        }
                        buf.extend_from_slice(&tmp_buf[..n]);
                        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                            break pos + 4;
                        }
                    };
                    let header_text = String::from_utf8_lossy(&buf[..header_end]).to_string();
                    let mut content_len = 0usize;
                    for line in header_text.lines() {
                        if let Some((k, v)) = line.split_once(':') {
                            if k.trim().eq_ignore_ascii_case("content-length") {
                                content_len = v.trim().parse::<usize>().unwrap_or(0);
                            }
                        }
                    }
                    while buf.len() < header_end + content_len {
                        let n = sock.read(&mut tmp_buf).await.unwrap_or(0);
                        if n == 0 {
                            break;
                        }
                        buf.extend_from_slice(&tmp_buf[..n]);
                    }

                    let req_line = header_text.lines().next().unwrap_or("");
                    let headers_lower = header_text.to_ascii_lowercase();
                    let (ctype, body) = if req_line.contains("/attendance-detail") {
                        if headers_lower.contains("x-token: good-token") {
                            (
                                "application/json; charset=utf-8",
                                json!({
                                    "code": 1,
                                    "msg": "成功",
                                    "clockInfo": [{ "month": "11", "clockDetail": [{ "date": "2026-11-27", "clock": "08:55:00-18:31:00" }] }],
                                    "leaveInfo": { "detail": [] }
                                })
                                .to_string(),
                            )
                        } else {
                            (
                                "application/json; charset=utf-8",
                                json!({ "code": 401, "msg": "token expired" }).to_string(),
                            )
                        }
                    } else {
                        (
                            "text/xml; charset=utf-8",
                            r#"<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><ns:sendTextMsgResponse xmlns:ns="http://service.message.webservice.chinaLife.cn"><return><ax29:errCode>000000</ax29:errCode></return></ns:sendTextMsgResponse></soap:Body></soap:Envelope>"#
                                .to_string(),
                        )
                    };

                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    );
                    sock.write_all(resp.as_bytes()).await.unwrap();
                    let _ = sock.shutdown().await;
                }
            });

            let api_url = format!("http://{addr}/diop/screenAuth/api/attendance-detail");
            let ok = fetch_attendance_detail(&api_url, "good-token", 30001398, 2026)
                .await
                .unwrap();
            assert_eq!(ok["code"], json!(1));

            let expired_err = fetch_attendance_detail(&api_url, "bad-token", 30001398, 2026)
                .await
                .unwrap_err();
            assert!(
                expired_err.starts_with("TOKEN_EXPIRED:"),
                "unexpected error string: {expired_err}"
            );

            let soap_cfg = AttendanceSoapConfig {
                push_enabled: true,
                soap_url: format!(
                    "http://{addr}/wechatBase-service/services/ExternalMessageService/sendTextMsg"
                ),
                sys_id: "FKZXTEST".into(),
                sys_id_pass: "7599859".into(),
                sys_flag: "FKZXTESTFLAG".into(),
                user_type: "1".into(),
                user_num: "15529238060".into(),
                ..Default::default()
            };
            let push_res = send_attendance_soap_notice(&soap_cfg, "测试提醒 <tag>")
                .await
                .unwrap();
            assert!(push_res.ok, "push failed: {}", push_res.message);

            srv.await.unwrap();
        });

        let dir = tempdir().unwrap();
        let mut cfg = AttendanceConfig::default();
        cfg.job_number = 30001398;
        cfg.x_token = "tok-1".into();
        save_attendance_config_to_root(dir.path(), &cfg).unwrap();
        let loaded = load_attendance_config_from_root(dir.path()).unwrap();
        assert_eq!(loaded.job_number, 30001398);
        assert_eq!(loaded.heartbeat_interval_secs, 300);
    }

    #[test]
    fn test_job_number_int32_guard_and_self_heal() {
        // 18-digit ID card number in DevOps `erp` must never be inferred as int32 jobNumber
        let lu_id_card = json!({
            "erp": "610126199009021412",
            "user": { "userErp": "610126199009021412" }
        });
        assert_eq!(infer_job_number_from_last_user(&lu_id_card), None);

        // Explicit valid jobNumber in user payload is preferred over ID card erp
        let lu_with_job = json!({
            "erp": "610126199009021412",
            "user": { "jobNumber": "30001398", "userErp": "610126199009021412" }
        });
        assert_eq!(infer_job_number_from_last_user(&lu_with_job), Some(30001398));

        // Previously polluted attendance.json containing an 18-digit number self-heals to 0
        let mut cfg = AttendanceConfig::default();
        cfg.job_number = 610126199009021400;
        normalize_attendance_config(&mut cfg);
        assert_eq!(cfg.job_number, 0);

        // fetch_attendance_detail rejects > i32::MAX immediately before hitting network
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let err = rt
            .block_on(fetch_attendance_detail(
                "http://127.0.0.1:1/unused",
                "tok",
                610126199009021400,
                2026,
            ))
            .unwrap_err();
        assert!(err.contains("32 位整数") || err.contains("身份证号"));
    }

    #[test]
    fn test_attendance_heartbeat_requires_verified_session() {
        let mut cfg = AttendanceConfig::default();
        cfg.enabled = true;
        cfg.job_number = 30001398;
        cfg.x_token = "tok-abc".into();
        cfg.token_status = "valid".into();

        // Unverified session (e.g. cold startup with cached token before login verified) must NOT run heartbeat
        assert!(!should_run_attendance_heartbeat(&cfg, false));
        // Verified session with valid token runs heartbeat
        assert!(should_run_attendance_heartbeat(&cfg, true));
        // Expired token stops heartbeat even if flag was true
        cfg.token_status = "expired".into();
        assert!(!should_run_attendance_heartbeat(&cfg, true));
    }
}
