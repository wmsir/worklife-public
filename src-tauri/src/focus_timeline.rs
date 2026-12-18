use chrono::{Duration as ChronoDuration, Local, NaiveDate};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use tauri::AppHandle;
use uuid::Uuid;

use crate::attendance::load_attendance_config_from_root;
use crate::life::{load_habits_from_root, read_journal_in_root};
use crate::self_care::load_self_care_day_in_root;
use crate::settings::data_root_dir;
use crate::store::{
    atomic_write_json, load_projects_from_root, load_todos_from_root, meta_dir, now_iso,
    today_ymd,
};
use crate::workspaces::{
    active_profile, load_registry_from_root, profile_has_plugin, PLUGIN_ATTENDANCE,
};

const MAX_FOCUS_SESSIONS_KEEP: usize = 3000;

fn default_focus_mode() -> String {
    "focus".to_string()
}

fn default_domain_work() -> String {
    "work".to_string()
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusSession {
    #[serde(default)]
    pub id: String,
    pub date: String,       // "YYYY-MM-DD"
    pub started_at: String, // "HH:MM"
    pub ended_at: String,   // "HH:MM"
    pub planned_mins: u32,
    pub actual_mins: u32,
    #[serde(default = "default_focus_mode")]
    pub mode: String, // "focus" | "short_break" | "long_break"
    #[serde(default = "default_domain_work")]
    pub domain: String, // "work" | "life" | "self_care"
    pub title: String,
    #[serde(default)]
    pub todo_id: Option<String>,
    #[serde(default)]
    pub task_code: Option<String>,
    #[serde(default)]
    pub note: String,
    #[serde(default = "default_true")]
    pub completed: bool,
    #[serde(default)]
    pub workspace_id: Option<String>,
    #[serde(default)]
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusDailyBucket {
    pub date: String,
    pub focus_mins: u32,
    pub work_mins: u32,
    pub life_mins: u32,
    pub self_care_mins: u32,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusTopTask {
    pub title: String,
    pub domain: String,
    pub task_code: Option<String>,
    pub total_mins: u32,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusStatsSummary {
    pub today: String,
    pub today_focus_mins: u32,
    pub today_work_mins: u32,
    pub today_life_mins: u32,
    pub today_self_care_mins: u32,
    pub today_completed_count: usize,
    pub week_focus_mins: u32,
    pub week_completed_count: usize,
    pub total_focus_mins: u32,
    pub total_completed_count: usize,
    pub streak_days: usize,
    pub daily_7d: Vec<FocusDailyBucket>,
    pub top_tasks: Vec<FocusTopTask>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusStudioData {
    pub sessions: Vec<FocusSession>,
    pub stats: FocusStatsSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TimelineEvent {
    #[serde(default)]
    pub id: String,
    pub date: String,       // "YYYY-MM-DD"
    #[serde(default)]
    pub start_time: String, // "HH:MM" or ""
    #[serde(default)]
    pub end_time: String,   // "HH:MM" or ""
    #[serde(default)]
    pub duration_mins: u32,
    #[serde(default = "default_domain_work")]
    pub domain: String, // "work" | "life" | "self_care"
    #[serde(default)]
    pub source: String, // "pomodoro" | "manual_block" | "todo" | "habit" | "journal" | "attendance"
    pub title: String,
    #[serde(default)]
    pub detail: String,
    #[serde(default)]
    pub ref_id: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default = "default_true")]
    pub completed: bool,
    #[serde(default)]
    pub editable: bool,
    #[serde(default)]
    pub workspace_id: Option<String>,
    #[serde(default)]
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DailySummaryMetrics {
    pub total_tracked_mins: u32,
    pub work_mins: u32,
    pub life_mins: u32,
    pub self_care_mins: u32,
    pub work_share_pct: f64,
    pub life_share_pct: f64,
    pub self_care_share_pct: f64,
    pub pomodoro_count: usize,
    pub pomodoro_mins: u32,
    pub manual_block_count: usize,
    pub todos_done: usize,
    pub todos_total: usize,
    pub work_todos_done: usize,
    pub life_todos_done: usize,
    pub habits_done: usize,
    pub habits_total: usize,
    pub has_journal: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DailySummaryPayload {
    pub date: String,
    pub events: Vec<TimelineEvent>,
    pub metrics: DailySummaryMetrics,
    pub work_report_md: String,
    pub full_review_md: String,
}

fn focus_sessions_path(root: &Path) -> PathBuf {
    meta_dir(root).join("focus_sessions.json")
}

fn timeline_month_path(root: &Path, ym: &str) -> PathBuf {
    meta_dir(root).join("timeline").join(format!("{ym}.json"))
}

fn normalize_domain(raw: &str) -> String {
    match raw.trim().to_ascii_lowercase().as_str() {
        "life" => "life".to_string(),
        "self_care" | "selfcare" | "care" => "self_care".to_string(),
        _ => "work".to_string(),
    }
}

fn hhmm_to_mins(s: &str) -> Option<u32> {
    let trimmed = s.trim();
    let mut parts = trimmed.split(':');
    let h: u32 = parts.next()?.parse().ok()?;
    let m: u32 = parts.next()?.parse().ok()?;
    if h > 23 || m > 59 {
        return None;
    }
    Some(h * 60 + m)
}

fn trim_hhmm(raw: &str) -> String {
    let t = raw.trim();
    if let Some(pos) = t.find('T').or_else(|| t.find(' ')) {
        let rest = &t[pos + 1..];
        if rest.len() >= 5 && rest.as_bytes()[2] == b':' {
            return rest[..5].to_string();
        }
    }
    if t.len() >= 5 && t.as_bytes()[2] == b':' {
        t[..5].to_string()
    } else {
        t.to_string()
    }
}

fn calc_duration_from_times(start: &str, end: &str, fallback: u32) -> u32 {
    if fallback > 0 {
        return fallback;
    }
    if let (Some(s), Some(e)) = (hhmm_to_mins(start), hhmm_to_mins(end)) {
        if e > s {
            return e - s;
        }
    }
    0
}

fn validate_ymd(date: &str) -> Result<String, String> {
    let trimmed = date.trim();
    NaiveDate::parse_from_str(trimmed, "%Y-%m-%d")
        .map_err(|e| format!("无效日期格式 {trimmed}: {e}"))?;
    Ok(trimmed.to_string())
}

pub fn load_focus_sessions_from_root(root: &Path) -> Result<Vec<FocusSession>, String> {
    let path = focus_sessions_path(root);
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = std::fs::read_to_string(&path).map_err(|e| format!("读取专注记录失败: {e}"))?;
    let mut list: Vec<FocusSession> =
        serde_json::from_str(&raw).map_err(|e| format!("解析专注记录失败: {e}"))?;
    list.sort_by(|a, b| {
        b.date
            .cmp(&a.date)
            .then_with(|| b.started_at.cmp(&a.started_at))
            .then_with(|| b.created_at.cmp(&a.created_at))
    });
    Ok(list)
}

pub fn save_focus_sessions_to_root(
    root: &Path,
    sessions: &[FocusSession],
) -> Result<(), String> {
    let mut sorted = sessions.to_vec();
    sorted.sort_by(|a, b| {
        b.date
            .cmp(&a.date)
            .then_with(|| b.started_at.cmp(&a.started_at))
            .then_with(|| b.created_at.cmp(&a.created_at))
    });
    if sorted.len() > MAX_FOCUS_SESSIONS_KEEP {
        sorted.truncate(MAX_FOCUS_SESSIONS_KEEP);
    }
    atomic_write_json(&focus_sessions_path(root), &sorted)
}

pub fn compute_focus_stats(sessions: &[FocusSession], today_str: &str) -> FocusStatsSummary {
    let today_dt = NaiveDate::parse_from_str(today_str, "%Y-%m-%d")
        .unwrap_or_else(|_| Local::now().date_naive());
    let today = today_dt.format("%Y-%m-%d").to_string();

    let mut today_focus_mins = 0u32;
    let mut today_work_mins = 0u32;
    let mut today_life_mins = 0u32;
    let mut today_self_care_mins = 0u32;
    let mut today_completed_count = 0usize;
    let mut week_focus_mins = 0u32;
    let mut week_completed_count = 0usize;
    let mut total_focus_mins = 0u32;
    let mut total_completed_count = 0usize;

    let mut day_map: BTreeMap<String, FocusDailyBucket> = BTreeMap::new();
    for offset in (0..7).rev() {
        let d = (today_dt - ChronoDuration::days(offset))
            .format("%Y-%m-%d")
            .to_string();
        day_map.insert(
            d.clone(),
            FocusDailyBucket {
                date: d,
                focus_mins: 0,
                work_mins: 0,
                life_mins: 0,
                self_care_mins: 0,
                count: 0,
            },
        );
    }

    let week_start = (today_dt - ChronoDuration::days(6))
        .format("%Y-%m-%d")
        .to_string();
    let mut active_dates: HashSet<String> = HashSet::new();
    let mut task_agg: HashMap<String, FocusTopTask> = HashMap::new();

    for s in sessions {
        if s.mode != "focus" || s.actual_mins == 0 {
            continue;
        }
        let mins = s.actual_mins;
        let dom = normalize_domain(&s.domain);
        total_focus_mins = total_focus_mins.saturating_add(mins);
        if s.completed {
            total_completed_count += 1;
        }
        active_dates.insert(s.date.clone());

        if s.date == today {
            today_focus_mins = today_focus_mins.saturating_add(mins);
            match dom.as_str() {
                "life" => today_life_mins = today_life_mins.saturating_add(mins),
                "self_care" => today_self_care_mins = today_self_care_mins.saturating_add(mins),
                _ => today_work_mins = today_work_mins.saturating_add(mins),
            }
            if s.completed {
                today_completed_count += 1;
            }
        }

        if s.date >= week_start && s.date <= today {
            week_focus_mins = week_focus_mins.saturating_add(mins);
            if s.completed {
                week_completed_count += 1;
            }
            if let Some(b) = day_map.get_mut(&s.date) {
                b.focus_mins = b.focus_mins.saturating_add(mins);
                match dom.as_str() {
                    "life" => b.life_mins = b.life_mins.saturating_add(mins),
                    "self_care" => b.self_care_mins = b.self_care_mins.saturating_add(mins),
                    _ => b.work_mins = b.work_mins.saturating_add(mins),
                }
                b.count += 1;
            }
        }

        let key = format!("{}::{}", dom, s.title.trim());
        let entry = task_agg.entry(key).or_insert_with(|| FocusTopTask {
            title: s.title.trim().to_string(),
            domain: dom,
            task_code: s.task_code.clone(),
            total_mins: 0,
            count: 0,
        });
        entry.total_mins = entry.total_mins.saturating_add(mins);
        entry.count += 1;
    }

    // Consecutive streak up to today (or yesterday if today hasn't started yet)
    let mut streak_days = 0usize;
    let mut cursor = if active_dates.contains(&today) {
        today_dt
    } else {
        today_dt - ChronoDuration::days(1)
    };
    while active_dates.contains(&cursor.format("%Y-%m-%d").to_string()) {
        streak_days += 1;
        cursor -= ChronoDuration::days(1);
    }

    let mut top_tasks: Vec<FocusTopTask> = task_agg.into_values().collect();
    top_tasks.sort_by(|a, b| b.total_mins.cmp(&a.total_mins).then_with(|| a.title.cmp(&b.title)));
    top_tasks.truncate(8);

    FocusStatsSummary {
        today,
        today_focus_mins,
        today_work_mins,
        today_life_mins,
        today_self_care_mins,
        today_completed_count,
        week_focus_mins,
        week_completed_count,
        total_focus_mins,
        total_completed_count,
        streak_days,
        daily_7d: day_map.into_values().collect(),
        top_tasks,
    }
}

pub fn record_focus_session_in_root(
    root: &Path,
    mut session: FocusSession,
) -> Result<FocusStudioData, String> {
    let valid_date = validate_ymd(&session.date)?;
    session.date = valid_date;
    session.domain = normalize_domain(&session.domain);
    if session.id.trim().is_empty() {
        session.id = format!("focus-{}", Uuid::new_v4());
    }
    if session.title.trim().is_empty() {
        session.title = "深度专注时段".to_string();
    } else {
        session.title = session.title.trim().to_string();
    }
    session.started_at = trim_hhmm(&session.started_at);
    session.ended_at = trim_hhmm(&session.ended_at);
    session.actual_mins = calc_duration_from_times(
        &session.started_at,
        &session.ended_at,
        session.actual_mins,
    )
    .max(1);
    if session.planned_mins == 0 {
        session.planned_mins = session.actual_mins;
    }
    if session.created_at.trim().is_empty() {
        session.created_at = now_iso();
    }

    let mut list = load_focus_sessions_from_root(root)?;
    if let Some(existing) = list.iter_mut().find(|s| s.id == session.id) {
        *existing = session;
    } else {
        list.insert(0, session);
    }
    save_focus_sessions_to_root(root, &list)?;
    let stats = compute_focus_stats(&list, &today_ymd());
    Ok(FocusStudioData {
        sessions: list.into_iter().take(120).collect(),
        stats,
    })
}

pub fn delete_focus_session_in_root(root: &Path, id: &str) -> Result<FocusStudioData, String> {
    let mut list = load_focus_sessions_from_root(root)?;
    list.retain(|s| s.id != id);
    save_focus_sessions_to_root(root, &list)?;
    let stats = compute_focus_stats(&list, &today_ymd());
    Ok(FocusStudioData {
        sessions: list.into_iter().take(120).collect(),
        stats,
    })
}

pub fn load_manual_timeline_for_month(
    root: &Path,
    ym: &str,
) -> Result<Vec<TimelineEvent>, String> {
    let path = timeline_month_path(root, ym);
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = std::fs::read_to_string(&path).map_err(|e| format!("读取时间轴失败: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("解析时间轴失败: {e}"))
}

pub fn save_manual_timeline_for_month(
    root: &Path,
    ym: &str,
    items: &[TimelineEvent],
) -> Result<(), String> {
    atomic_write_json(&timeline_month_path(root, ym), &items)
}

pub fn upsert_timeline_block_in_root(
    root: &Path,
    mut event: TimelineEvent,
) -> Result<DailySummaryPayload, String> {
    let valid_date = validate_ymd(&event.date)?;
    event.date = valid_date.clone();
    event.domain = normalize_domain(&event.domain);
    event.source = "manual_block".to_string();
    event.editable = true;
    event.start_time = trim_hhmm(&event.start_time);
    event.end_time = trim_hhmm(&event.end_time);
    event.duration_mins =
        calc_duration_from_times(&event.start_time, &event.end_time, event.duration_mins);
    if event.title.trim().is_empty() {
        return Err("时间块标题不能为空".to_string());
    }
    event.title = event.title.trim().to_string();
    if event.id.trim().is_empty() {
        event.id = format!("blk-{}", Uuid::new_v4());
    }
    if event.created_at.trim().is_empty() {
        event.created_at = now_iso();
    }

    let ym = &valid_date[..7];
    let mut items = load_manual_timeline_for_month(root, ym)?;
    if let Some(existing) = items.iter_mut().find(|x| x.id == event.id) {
        *existing = event;
    } else {
        items.push(event);
    }
    save_manual_timeline_for_month(root, ym, &items)?;
    build_daily_summary_from_root(root, &valid_date)
}

pub fn delete_timeline_block_in_root(
    root: &Path,
    date: &str,
    id: &str,
) -> Result<DailySummaryPayload, String> {
    let valid_date = validate_ymd(date)?;
    let ym = &valid_date[..7];
    let mut items = load_manual_timeline_for_month(root, ym)?;
    items.retain(|x| x.id != id);
    save_manual_timeline_for_month(root, ym, &items)?;
    build_daily_summary_from_root(root, &valid_date)
}

pub fn build_daily_summary_from_root(
    root: &Path,
    date: &str,
) -> Result<DailySummaryPayload, String> {
    let valid_date = validate_ymd(date)?;
    let ym = &valid_date[..7];

    let ws_reg = load_registry_from_root(root).ok();
    let active_ws = ws_reg.as_ref().and_then(active_profile);
    let personal_only = active_ws.map(|p| p.mode == "personal").unwrap_or(false);
    let att_enabled = active_ws
        .map(|p| profile_has_plugin(p, PLUGIN_ATTENDANCE))
        .unwrap_or(true);

    let mut events: Vec<TimelineEvent> = Vec::new();
    let mut work_mins = 0u32;
    let mut life_mins = 0u32;
    let mut self_care_mins = 0u32;
    let mut pomodoro_count = 0usize;
    let mut pomodoro_mins = 0u32;
    let mut manual_block_count = 0usize;

    // 1. Manual time blocks
    if let Ok(blocks) = load_manual_timeline_for_month(root, ym) {
        for mut b in blocks.into_iter().filter(|x| x.date == valid_date) {
            if personal_only && b.domain == "work" {
                continue;
            }
            b.editable = true;
            manual_block_count += 1;
            match b.domain.as_str() {
                "life" => life_mins = life_mins.saturating_add(b.duration_mins),
                "self_care" => self_care_mins = self_care_mins.saturating_add(b.duration_mins),
                _ => work_mins = work_mins.saturating_add(b.duration_mins),
            }
            events.push(b);
        }
    }

    // 2. Pomodoro focus sessions
    if let Ok(sessions) = load_focus_sessions_from_root(root) {
        for s in sessions
            .into_iter()
            .filter(|x| x.date == valid_date && x.mode == "focus")
        {
            if personal_only && s.domain == "work" {
                continue;
            }
            pomodoro_count += 1;
            pomodoro_mins = pomodoro_mins.saturating_add(s.actual_mins);
            match s.domain.as_str() {
                "life" => life_mins = life_mins.saturating_add(s.actual_mins),
                "self_care" => self_care_mins = self_care_mins.saturating_add(s.actual_mins),
                _ => work_mins = work_mins.saturating_add(s.actual_mins),
            }
            let mut tags = Vec::new();
            if let Some(ref code) = s.task_code {
                if !code.trim().is_empty() {
                    tags.push(code.trim().to_string());
                }
            }
            events.push(TimelineEvent {
                id: format!("pomo:{}", s.id),
                date: valid_date.clone(),
                start_time: trim_hhmm(&s.started_at),
                end_time: trim_hhmm(&s.ended_at),
                duration_mins: s.actual_mins,
                domain: s.domain,
                source: "pomodoro".to_string(),
                title: s.title,
                detail: if s.note.trim().is_empty() {
                    format!("番茄专注 {} 分钟", s.actual_mins)
                } else {
                    s.note
                },
                ref_id: s.todo_id.or(s.task_code),
                tags,
                completed: s.completed,
                editable: false,
                workspace_id: s.workspace_id,
                created_at: s.created_at,
            });
        }
    }

    // 3. Todos (scheduled for date or completed on date)
    let projects = load_projects_from_root(root).unwrap_or_default();
    let proj_kind_map: HashMap<String, String> = projects
        .iter()
        .map(|p| (p.id.clone(), p.kind.clone()))
        .collect();
    let proj_name_map: HashMap<String, String> = projects
        .iter()
        .map(|p| (p.id.clone(), p.name.clone()))
        .collect();

    let todos = load_todos_from_root(root).unwrap_or_default();
    let mut todos_done = 0usize;
    let mut todos_total = 0usize;
    let mut work_todos_done = 0usize;
    let mut life_todos_done = 0usize;
    let mut work_done_titles: Vec<String> = Vec::new();
    let mut work_pending_titles: Vec<String> = Vec::new();
    let mut life_done_titles: Vec<String> = Vec::new();

    for td in todos {
        let on_date = td.date.as_deref() == Some(valid_date.as_str());
        let done_on_date = td
            .done_at
            .as_deref()
            .map(|c| c.starts_with(&valid_date))
            .unwrap_or(false);
        if !on_date && !done_on_date {
            continue;
        }
        let kind = proj_kind_map
            .get(&td.project_id)
            .map(|s| s.as_str())
            .unwrap_or("life");
        let domain = if kind == "work" { "work" } else { "life" };
        if personal_only && domain == "work" {
            continue;
        }

        todos_total += 1;
        if td.done {
            todos_done += 1;
            if domain == "work" {
                work_todos_done += 1;
                work_done_titles.push(td.title.clone());
            } else {
                life_todos_done += 1;
                life_done_titles.push(td.title.clone());
            }
        } else if domain == "work" {
            work_pending_titles.push(td.title.clone());
        }

        let start_t = td
            .time
            .as_deref()
            .map(trim_hhmm)
            .unwrap_or_else(|| {
                td.done_at
                    .as_deref()
                    .and_then(|c| c.get(11..16))
                    .unwrap_or("")
                    .to_string()
            });
        let pname = proj_name_map
            .get(&td.project_id)
            .cloned()
            .unwrap_or_default();
        let detail = if td.pomodoros > 0 {
            format!("{} · 🍅 {} 个番茄", pname, td.pomodoros)
        } else {
            pname
        };
        events.push(TimelineEvent {
            id: format!("todo:{}", td.id),
            date: valid_date.clone(),
            start_time: start_t,
            end_time: String::new(),
            duration_mins: 0,
            domain: domain.to_string(),
            source: "todo".to_string(),
            title: td.title,
            detail,
            ref_id: Some(td.id),
            tags: td.tags,
            completed: td.done,
            editable: false,
            workspace_id: None,
            created_at: td.created_at,
        });
    }

    // 4. Habits checked in on date
    let habits = load_habits_from_root(root).unwrap_or_default();
    let active_habits: Vec<_> = habits.into_iter().filter(|h| !h.archived).collect();
    let habits_total = active_habits.len();
    let mut habits_done = 0usize;
    let mut checked_habit_names: Vec<String> = Vec::new();
    for h in active_habits {
        if h.checkins.iter().any(|d| d == &valid_date) {
            habits_done += 1;
            checked_habit_names.push(format!("{} {}", h.icon, h.name));
            events.push(TimelineEvent {
                id: format!("habit:{}", h.id),
                date: valid_date.clone(),
                start_time: h.reminder_time.unwrap_or_default(),
                end_time: String::new(),
                duration_mins: 0,
                domain: "life".to_string(),
                source: "habit".to_string(),
                title: format!("习惯打卡：{} {}", h.icon, h.name),
                detail: "已完成今日坚持".to_string(),
                ref_id: Some(h.id),
                tags: vec!["习惯".to_string()],
                completed: true,
                editable: false,
                workspace_id: None,
                created_at: h.created_at,
            });
        }
    }

    // 5. Daily journal check
    let journal = read_journal_in_root(root, &valid_date).ok();
    let has_journal = journal.as_ref().map(|j| j.exists).unwrap_or(false);
    if let Some(j) = journal {
        if j.exists {
            let preview: String = j
                .content
                .lines()
                .map(str::trim)
                .find(|l| !l.is_empty() && !l.starts_with('#'))
                .unwrap_or("已撰写今日简记")
                .chars()
                .take(70)
                .collect();
            events.push(TimelineEvent {
                id: format!("journal:{valid_date}"),
                date: valid_date.clone(),
                start_time: "22:00".to_string(),
                end_time: String::new(),
                duration_mins: 0,
                domain: "life".to_string(),
                source: "journal".to_string(),
                title: format!("每日简记与复盘（心情 {}/5 · 精力 {}/5）", j.mood, j.energy),
                detail: preview,
                ref_id: Some(valid_date.clone()),
                tags: j.tags,
                completed: true,
                editable: false,
                workspace_id: None,
                created_at: String::new(),
            });
        }
    }

    // 5.5 Self-Care hydration, breathing, eye-rest & stretch records
    let mut self_care_notes: Vec<String> = Vec::new();
    if let Some(sc) = load_self_care_day_in_root(root, &valid_date) {
        if sc.has_activity() {
            for r in &sc.reset_log {
                self_care_mins = self_care_mins.saturating_add(r.mins);
                let kind_tag = match r.kind.as_str() {
                    "eye" => "护眼",
                    "stretch" => "拉伸",
                    "breathe" => "呼吸",
                    "walk" => "走动",
                    _ => "修整",
                };
                events.push(TimelineEvent {
                    id: format!("sc:{}", r.id),
                    date: valid_date.clone(),
                    start_time: trim_hhmm(&r.time),
                    end_time: String::new(),
                    duration_mins: r.mins,
                    domain: "self_care".to_string(),
                    source: "self_care".to_string(),
                    title: r.title.clone(),
                    detail: format!("身心微修整 · {} 分钟", r.mins),
                    ref_id: Some(r.id.clone()),
                    tags: vec![kind_tag.to_string()],
                    completed: true,
                    editable: false,
                    workspace_id: None,
                    created_at: String::new(),
                });
            }
            if sc.water_ml > 0 {
                let last_time = sc.water_events.last().cloned().unwrap_or_default();
                let water_desc = format!("饮水 {} ml（{} 杯）", sc.water_ml, sc.water_cups);
                self_care_notes.push(water_desc.clone());
                events.push(TimelineEvent {
                    id: format!("sc-water:{valid_date}"),
                    date: valid_date.clone(),
                    start_time: trim_hhmm(&last_time),
                    end_time: String::new(),
                    duration_mins: 0,
                    domain: "self_care".to_string(),
                    source: "self_care".to_string(),
                    title: format!("今日饮水打卡：{water_desc}"),
                    detail: if sc.energy_level > 0 {
                        format!(
                            "精力状态 {}/5{}",
                            sc.energy_level,
                            if sc.mood_tag.is_empty() {
                                String::new()
                            } else {
                                format!(" · {}", sc.mood_tag)
                            }
                        )
                    } else {
                        "保持水分补给".to_string()
                    },
                    ref_id: None,
                    tags: vec!["饮水".to_string()],
                    completed: true,
                    editable: false,
                    workspace_id: None,
                    created_at: String::new(),
                });
            }
            if sc.breathing_count > 0 || sc.eye_rest_count > 0 || sc.stretch_count > 0 {
                self_care_notes.push(format!(
                    "呼吸 {} 次({}m) / 护眼 {} 次 / 拉伸 {} 次",
                    sc.breathing_count, sc.breathing_mins, sc.eye_rest_count, sc.stretch_count
                ));
            }
        }
    }

    // 6. Attendance clock-in / clock-out (only when attendance plugin enabled)
    let mut clock_summary: Option<String> = None;
    if att_enabled && !personal_only {
        if let Ok(att_cfg) = load_attendance_config_from_root(root) {
            if let Some(snap) = att_cfg.cached_snapshot {
                if let Some(day_rec) = snap.days.into_iter().find(|d| d.date == valid_date) {
                    if !day_rec.clock_in.trim().is_empty() {
                        let ci = trim_hhmm(&day_rec.clock_in);
                        events.push(TimelineEvent {
                            id: format!("att-in:{valid_date}"),
                            date: valid_date.clone(),
                            start_time: ci.clone(),
                            end_time: String::new(),
                            duration_mins: 0,
                            domain: "work".to_string(),
                            source: "attendance".to_string(),
                            title: format!("上班打卡 ({})", day_rec.clock_in),
                            detail: day_rec.day_label.clone(),
                            ref_id: None,
                            tags: vec!["考勤".to_string()],
                            completed: true,
                            editable: false,
                            workspace_id: active_ws.map(|w| w.id.clone()),
                            created_at: String::new(),
                        });
                    }
                    if !day_rec.clock_out.trim().is_empty() && day_rec.clock_out != day_rec.clock_in
                    {
                        let co = trim_hhmm(&day_rec.clock_out);
                        events.push(TimelineEvent {
                            id: format!("att-out:{valid_date}"),
                            date: valid_date.clone(),
                            start_time: co.clone(),
                            end_time: String::new(),
                            duration_mins: 0,
                            domain: "work".to_string(),
                            source: "attendance".to_string(),
                            title: format!("下班打卡 ({})", day_rec.clock_out),
                            detail: day_rec.clock.clone(),
                            ref_id: None,
                            tags: vec!["考勤".to_string()],
                            completed: true,
                            editable: false,
                            workspace_id: active_ws.map(|w| w.id.clone()),
                            created_at: String::new(),
                        });
                    }
                    if !day_rec.clock.trim().is_empty() {
                        clock_summary = Some(day_rec.clock);
                    }
                }
            }
        }
    }

    // Sort timeline chronologically: timed events ascending first, then untimed events
    events.sort_by(|a, b| {
        let a_empty = a.start_time.trim().is_empty();
        let b_empty = b.start_time.trim().is_empty();
        a_empty
            .cmp(&b_empty)
            .then_with(|| a.start_time.cmp(&b.start_time))
            .then_with(|| a.source.cmp(&b.source))
            .then_with(|| a.title.cmp(&b.title))
    });

    let total_tracked_mins = work_mins
        .saturating_add(life_mins)
        .saturating_add(self_care_mins);
    let (work_share_pct, life_share_pct, self_care_share_pct) = if total_tracked_mins > 0 {
        let tot = total_tracked_mins as f64;
        let wp = ((work_mins as f64 / tot) * 1000.0).round() / 10.0;
        let lp = ((life_mins as f64 / tot) * 1000.0).round() / 10.0;
        let sp = (100.0 - wp - lp).max(0.0);
        (wp, lp, (sp * 10.0).round() / 10.0)
    } else {
        (0.0, 0.0, 0.0)
    };

    // Build Work Daily Report Markdown (pure work domain)
    let work_blocks: Vec<String> = events
        .iter()
        .filter(|e| {
            e.domain == "work" && (e.source == "pomodoro" || e.source == "manual_block")
        })
        .map(|e| {
            let t_range = if !e.start_time.is_empty() && !e.end_time.is_empty() {
                format!("{}-{}", e.start_time, e.end_time)
            } else if !e.start_time.is_empty() {
                e.start_time.clone()
            } else {
                "时段".to_string()
            };
            format!("- [{}] {}（{} 分钟）", t_range, e.title, e.duration_mins)
        })
        .collect();

    let company_title = active_ws
        .filter(|p| p.mode != "personal")
        .map(|p| p.company_name.trim())
        .filter(|s| !s.is_empty());
    let work_report_heading = match company_title {
        Some(cn) => format!("## 📋 工作日报 · {cn} · {valid_date}"),
        None => format!("## 📋 工作日报 · {valid_date}"),
    };

    let mut work_lines = vec![
        work_report_heading,
        String::new(),
        format!(
            "- 工作专注/时间块累计：**{} 分钟**（{:.1} 小时）",
            work_mins,
            work_mins as f64 / 60.0
        ),
    ];
    if let Some(ref clk) = clock_summary {
        work_lines.push(format!("- 考勤打卡：`{clk}`"));
    }
    work_lines.push(String::new());
    work_lines.push("### ✅ 今日已完成工作".to_string());
    if work_done_titles.is_empty() {
        work_lines.push("- （暂无已勾选工作待办）".to_string());
    } else {
        for t in &work_done_titles {
            work_lines.push(format!("- {t}"));
        }
    }
    if !work_blocks.is_empty() {
        work_lines.push(String::new());
        work_lines.push("### ⏱️ 工作专注与时间实录".to_string());
        work_lines.extend(work_blocks);
    }
    if !work_pending_titles.is_empty() {
        work_lines.push(String::new());
        work_lines.push("### 🚧 待跟进工作".to_string());
        for t in &work_pending_titles {
            work_lines.push(format!("- {t}"));
        }
    }
    let work_report_md = work_lines.join("\n");

    // Build Full Personal Review Markdown (Work + Life + Focus + Habits)
    let mut full_lines = vec![
        format!("## 🗓️ 每日统一复盘 · {valid_date}"),
        String::new(),
        format!(
            "> 已记录时间 **{} 分钟**（工作 {}m · 生活 {}m · 修整 {}m）｜番茄专注 **{} 次 / {}m**｜待办 **{}/{}**｜习惯 **{}/{}**",
            total_tracked_mins,
            work_mins,
            life_mins,
            self_care_mins,
            pomodoro_count,
            pomodoro_mins,
            todos_done,
            todos_total,
            habits_done,
            habits_total
        ),
        String::new(),
        "### 🕒 今日时间轴实录".to_string(),
    ];
    let timeline_rows: Vec<String> = events
        .iter()
        .filter(|e| e.source != "journal")
        .map(|e| {
            let dom_lbl = match e.domain.as_str() {
                "life" => "生活",
                "self_care" => "修整",
                _ => "工作",
            };
            let time_part = if !e.start_time.is_empty() && !e.end_time.is_empty() {
                format!("{}-{}", e.start_time, e.end_time)
            } else if !e.start_time.is_empty() {
                e.start_time.clone()
            } else {
                "全天".to_string()
            };
            let dur = if e.duration_mins > 0 {
                format!(" ({}m)", e.duration_mins)
            } else {
                String::new()
            };
            format!("- `{time_part}` [{dom_lbl}] {}{dur}", e.title)
        })
        .collect();
    if timeline_rows.is_empty() {
        full_lines.push("- 今日暂无时间轴记录".to_string());
    } else {
        full_lines.extend(timeline_rows);
    }
    if !life_done_titles.is_empty() || !checked_habit_names.is_empty() || !self_care_notes.is_empty()
    {
        full_lines.push(String::new());
        full_lines.push("### 🌱 生活、习惯与身心修整".to_string());
        for t in &life_done_titles {
            full_lines.push(format!("- [完成] {t}"));
        }
        if !checked_habit_names.is_empty() {
            full_lines.push(format!("- 习惯打卡：{}", checked_habit_names.join("、")));
        }
        if !self_care_notes.is_empty() {
            full_lines.push(format!("- 身心修整：{}", self_care_notes.join("；")));
        }
    }
    let full_review_md = full_lines.join("\n");

    Ok(DailySummaryPayload {
        date: valid_date,
        events,
        metrics: DailySummaryMetrics {
            total_tracked_mins,
            work_mins,
            life_mins,
            self_care_mins,
            work_share_pct,
            life_share_pct,
            self_care_share_pct,
            pomodoro_count,
            pomodoro_mins,
            manual_block_count,
            todos_done,
            todos_total,
            work_todos_done,
            life_todos_done,
            habits_done,
            habits_total,
            has_journal,
        },
        work_report_md,
        full_review_md,
    })
}

#[tauri::command]
pub fn record_focus_session(
    app: AppHandle,
    session: FocusSession,
) -> Result<FocusStudioData, String> {
    let root = data_root_dir(&app)?;
    record_focus_session_in_root(&root, session)
}

#[tauri::command]
pub fn delete_focus_session(app: AppHandle, id: String) -> Result<FocusStudioData, String> {
    let root = data_root_dir(&app)?;
    delete_focus_session_in_root(&root, &id)
}

#[tauri::command]
pub fn get_focus_studio_data(app: AppHandle) -> Result<FocusStudioData, String> {
    let root = data_root_dir(&app)?;
    let list = load_focus_sessions_from_root(&root)?;
    let stats = compute_focus_stats(&list, &today_ymd());
    Ok(FocusStudioData {
        sessions: list.into_iter().take(120).collect(),
        stats,
    })
}

#[tauri::command]
pub fn upsert_timeline_block(
    app: AppHandle,
    event: TimelineEvent,
) -> Result<DailySummaryPayload, String> {
    let root = data_root_dir(&app)?;
    upsert_timeline_block_in_root(&root, event)
}

#[tauri::command]
pub fn delete_timeline_block(
    app: AppHandle,
    date: String,
    id: String,
) -> Result<DailySummaryPayload, String> {
    let root = data_root_dir(&app)?;
    delete_timeline_block_in_root(&root, &date, &id)
}

#[tauri::command]
pub fn get_daily_summary(app: AppHandle, date: String) -> Result<DailySummaryPayload, String> {
    let root = data_root_dir(&app)?;
    build_daily_summary_from_root(&root, &date)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::life::toggle_habit_checkin_in_root;
    use crate::store::{save_todos_to_root, Todo};

    #[test]
    fn test_focus_session_persistence_stats_and_streak() {
        let tmp = tempfile::tempdir().unwrap();
        let d1 = "2026-12-17";
        let d2 = "2026-12-18";

        record_focus_session_in_root(
            tmp.path(),
            FocusSession {
                id: String::new(),
                date: d1.into(),
                started_at: "10:00".into(),
                ended_at: "10:25".into(),
                planned_mins: 25,
                actual_mins: 25,
                mode: "focus".into(),
                domain: "work".into(),
                title: "重构插件架构".into(),
                todo_id: None,
                task_code: Some("TASK-1".into()),
                note: String::new(),
                completed: true,
                workspace_id: None,
                created_at: String::new(),
            },
        )
        .unwrap();

        let data = record_focus_session_in_root(
            tmp.path(),
            FocusSession {
                id: String::new(),
                date: d2.into(),
                started_at: "14:00".into(),
                ended_at: "14:45".into(),
                planned_mins: 45,
                actual_mins: 45,
                mode: "focus".into(),
                domain: "life".into(),
                title: "阅读技术书籍".into(),
                todo_id: None,
                task_code: None,
                note: "读完第3章".into(),
                completed: true,
                workspace_id: None,
                created_at: String::new(),
            },
        )
        .unwrap();

        assert_eq!(data.sessions.len(), 2);
        let stats = compute_focus_stats(&data.sessions, d2);
        assert_eq!(stats.today_focus_mins, 45);
        assert_eq!(stats.today_life_mins, 45);
        assert_eq!(stats.week_focus_mins, 70);
        assert_eq!(stats.streak_days, 2);
        assert_eq!(stats.daily_7d.len(), 7);
    }

    #[test]
    fn test_unified_daily_timeline_merges_focus_blocks_todos_and_habits() {
        let tmp = tempfile::tempdir().unwrap();
        let date = "2026-12-18";

        // 1. Focus session (work 30m)
        record_focus_session_in_root(
            tmp.path(),
            FocusSession {
                id: "f1".into(),
                date: date.into(),
                started_at: "09:30".into(),
                ended_at: "10:00".into(),
                planned_mins: 30,
                actual_mins: 30,
                mode: "focus".into(),
                domain: "work".into(),
                title: "接口联调".into(),
                todo_id: None,
                task_code: Some("NOAT-100".into()),
                note: String::new(),
                completed: true,
                workspace_id: None,
                created_at: String::new(),
            },
        )
        .unwrap();

        // 2. Manual time block (self_care 30m)
        upsert_timeline_block_in_root(
            tmp.path(),
            TimelineEvent {
                id: "b1".into(),
                date: date.into(),
                start_time: "18:30".into(),
                end_time: "19:00".into(),
                duration_mins: 0, // auto-computed from 18:30..19:00 = 30m
                domain: "self_care".into(),
                source: "manual_block".into(),
                title: "拉伸放松与冥想".into(),
                detail: String::new(),
                ref_id: None,
                tags: vec![],
                completed: true,
                editable: true,
                workspace_id: None,
                created_at: String::new(),
            },
        )
        .unwrap();

        // 3. Seed work todo + habit checkin
        let _ = load_projects_from_root(tmp.path()).unwrap();
        save_todos_to_root(
            tmp.path(),
            &[Todo {
                id: "t1".into(),
                project_id: "work".into(),
                title: "完成 Phase 2 设计".into(),
                note: String::new(),
                done: true,
                priority: 1,
                date: Some(date.into()),
                time: Some("11:00".into()),
                template_id: None,
                repeat: "none".into(),
                tags: vec!["架构".into()],
                subtasks: vec![],
                task_code: None,
                pomodoros: 2,
                created_at: now_iso(),
                done_at: Some(format!("{date}T11:30:00")),
                spawned_next: false,
            }],
        )
        .unwrap();
        let _ = toggle_habit_checkin_in_root(tmp.path(), "habit-water", date).unwrap();

        let summary = build_daily_summary_from_root(tmp.path(), date).unwrap();
        assert_eq!(summary.metrics.work_mins, 30);
        assert_eq!(summary.metrics.self_care_mins, 30);
        assert_eq!(summary.metrics.total_tracked_mins, 60);
        assert_eq!(summary.metrics.work_share_pct, 50.0);
        assert_eq!(summary.metrics.pomodoro_count, 1);
        assert_eq!(summary.metrics.todos_done, 1);
        assert_eq!(summary.metrics.habits_done, 1);
        assert!(summary.work_report_md.contains("完成 Phase 2 设计"));
        assert!(!summary.work_report_md.contains("拉伸放松与冥想"));
        assert!(summary.full_review_md.contains("拉伸放松与冥想"));
        assert!(summary.full_review_md.contains("喝水 2L"));

        // Delete manual block and confirm metrics recalculate
        let after_del = delete_timeline_block_in_root(tmp.path(), date, "b1").unwrap();
        assert_eq!(after_del.metrics.self_care_mins, 0);
        assert_eq!(after_del.metrics.total_tracked_mins, 30);
    }
}
