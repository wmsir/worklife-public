use chrono::{Duration as ChronoDuration, Local, NaiveDate};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::AppHandle;
use uuid::Uuid;

use crate::settings::data_root_dir;
use crate::store::{atomic_write_json, meta_dir, now_iso, today_ymd};

const MAX_SELF_CARE_DAYS: usize = 400;

fn default_water_goal_ml() -> u32 {
    2000
}

fn default_cup_size_ml() -> u32 {
    250
}

fn default_eye_rest_goal() -> u32 {
    4
}

fn default_cycle_days() -> u32 {
    90
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SelfCareConfig {
    #[serde(default = "default_water_goal_ml")]
    pub water_goal_ml: u32,
    #[serde(default = "default_cup_size_ml")]
    pub cup_size_ml: u32,
    #[serde(default = "default_eye_rest_goal")]
    pub eye_rest_goal: u32,
}

impl Default for SelfCareConfig {
    fn default() -> Self {
        Self {
            water_goal_ml: default_water_goal_ml(),
            cup_size_ml: default_cup_size_ml(),
            eye_rest_goal: default_eye_rest_goal(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SelfCareResetEntry {
    pub id: String,
    pub time: String, // "HH:MM"
    pub kind: String, // "eye" | "stretch" | "breathe" | "walk"
    pub title: String,
    #[serde(default)]
    pub mins: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SelfCareDayLog {
    pub date: String,
    #[serde(default)]
    pub water_ml: u32,
    #[serde(default)]
    pub water_cups: u32,
    #[serde(default)]
    pub water_events: Vec<String>,
    #[serde(default)]
    pub eye_rest_count: u32,
    #[serde(default)]
    pub stretch_count: u32,
    #[serde(default)]
    pub breathing_mins: u32,
    #[serde(default)]
    pub breathing_count: u32,
    #[serde(default)]
    pub walk_count: u32,
    #[serde(default)]
    pub energy_level: u8,
    #[serde(default)]
    pub mood_tag: String,
    #[serde(default)]
    pub reset_log: Vec<SelfCareResetEntry>,
}

impl SelfCareDayLog {
    pub fn empty(date: &str) -> Self {
        Self {
            date: date.to_string(),
            water_ml: 0,
            water_cups: 0,
            water_events: Vec::new(),
            eye_rest_count: 0,
            stretch_count: 0,
            breathing_mins: 0,
            breathing_count: 0,
            walk_count: 0,
            energy_level: 0,
            mood_tag: String::new(),
            reset_log: Vec::new(),
        }
    }

    pub fn total_reset_mins(&self) -> u32 {
        self.reset_log
            .iter()
            .fold(0u32, |acc, r| acc.saturating_add(r.mins))
    }

    pub fn has_activity(&self) -> bool {
        self.water_ml > 0
            || self.eye_rest_count > 0
            || self.stretch_count > 0
            || self.breathing_count > 0
            || self.walk_count > 0
            || !self.reset_log.is_empty()
            || self.energy_level > 0
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MaintenanceItem {
    #[serde(default)]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub category: String,
    #[serde(default = "default_cycle_days")]
    pub cycle_days: u32,
    #[serde(default)]
    pub last_done_date: String,
    #[serde(default)]
    pub next_due_date: String,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub cost: Option<f64>,
    #[serde(default)]
    pub history: Vec<String>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct SelfCareStoreFile {
    #[serde(default)]
    config: SelfCareConfig,
    #[serde(default)]
    days: Vec<SelfCareDayLog>,
    #[serde(default)]
    maintenance: Vec<MaintenanceItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SelfCareOverviewPayload {
    pub today: String,
    pub config: SelfCareConfig,
    pub today_log: SelfCareDayLog,
    pub recent_7d: Vec<SelfCareDayLog>,
    pub maintenance: Vec<MaintenanceItem>,
    pub overdue_maintenance_count: usize,
    pub due_soon_maintenance_count: usize,
}

fn self_care_path(root: &Path) -> PathBuf {
    meta_dir(root).join("self_care.json")
}

fn now_hhmm() -> String {
    Local::now().format("%H:%M").to_string()
}

fn validate_ymd(raw: &str) -> Result<String, String> {
    let t = raw.trim();
    NaiveDate::parse_from_str(t, "%Y-%m-%d").map_err(|e| format!("无效日期 {t}: {e}"))?;
    Ok(t.to_string())
}

fn add_days_ymd(base: &str, days: i64) -> String {
    NaiveDate::parse_from_str(base.trim(), "%Y-%m-%d")
        .unwrap_or_else(|_| Local::now().date_naive())
        .checked_add_signed(ChronoDuration::days(days))
        .unwrap_or_else(|| Local::now().date_naive())
        .format("%Y-%m-%d")
        .to_string()
}

fn default_starter_maintenance(today: &str) -> Vec<MaintenanceItem> {
    let now = now_iso();
    vec![
        MaintenanceItem {
            id: "maint-toothbrush".to_string(),
            name: "电动牙刷刷头更换".to_string(),
            category: "身体与健康".to_string(),
            cycle_days: 90,
            last_done_date: today.to_string(),
            next_due_date: add_days_ymd(today, 90),
            note: "建议每 3 个月更换刷头，保护牙龈健康".to_string(),
            cost: Some(39.0),
            history: Vec::new(),
            created_at: now.clone(),
            updated_at: now.clone(),
        },
        MaintenanceItem {
            id: "maint-filter".to_string(),
            name: "空调滤网 / 净水器滤芯清洁检查".to_string(),
            category: "居家与家电".to_string(),
            cycle_days: 180,
            last_done_date: today.to_string(),
            next_due_date: add_days_ymd(today, 180),
            note: "换季清洗滤网、检查净水器 TDS 与滤芯寿命".to_string(),
            cost: None,
            history: Vec::new(),
            created_at: now.clone(),
            updated_at: now.clone(),
        },
        MaintenanceItem {
            id: "maint-checkup".to_string(),
            name: "个人年度体检与口腔洗牙".to_string(),
            category: "身体与健康".to_string(),
            cycle_days: 365,
            last_done_date: today.to_string(),
            next_due_date: add_days_ymd(today, 365),
            note: "预约体检套餐 + 半年/一年洁牙复查".to_string(),
            cost: None,
            history: Vec::new(),
            created_at: now.clone(),
            updated_at: now.clone(),
        },
        MaintenanceItem {
            id: "maint-pc".to_string(),
            name: "电脑风扇清灰与重要资料冷备".to_string(),
            category: "数码与车辆".to_string(),
            cycle_days: 180,
            last_done_date: today.to_string(),
            next_due_date: add_days_ymd(today, 180),
            note: "清理散热灰尘、核查 LifeWork 备份与磁盘健康".to_string(),
            cost: None,
            history: Vec::new(),
            created_at: now.clone(),
            updated_at: now,
        },
    ]
}

fn normalize_config(cfg: &mut SelfCareConfig) {
    cfg.water_goal_ml = cfg.water_goal_ml.clamp(500, 6000);
    cfg.cup_size_ml = cfg.cup_size_ml.clamp(50, 1000);
    cfg.eye_rest_goal = cfg.eye_rest_goal.clamp(1, 20);
}

fn load_store_from_root(root: &Path) -> Result<SelfCareStoreFile, String> {
    let path = self_care_path(root);
    if !path.exists() {
        let today = today_ymd();
        let initial = SelfCareStoreFile {
            config: SelfCareConfig::default(),
            days: Vec::new(),
            maintenance: default_starter_maintenance(&today),
        };
        atomic_write_json(&path, &initial)?;
        return Ok(initial);
    }
    let raw = std::fs::read_to_string(&path).map_err(|e| format!("读取身心修整数据失败: {e}"))?;
    let mut store: SelfCareStoreFile =
        serde_json::from_str(&raw).map_err(|e| format!("解析身心修整数据失败: {e}"))?;
    normalize_config(&mut store.config);
    Ok(store)
}

fn save_store_to_root(root: &Path, store: &mut SelfCareStoreFile) -> Result<(), String> {
    normalize_config(&mut store.config);
    store.days.sort_by(|a, b| b.date.cmp(&a.date));
    if store.days.len() > MAX_SELF_CARE_DAYS {
        store.days.truncate(MAX_SELF_CARE_DAYS);
    }
    atomic_write_json(&self_care_path(root), store)
}

/// Read-only helper for `focus_timeline` (does not create files if absent).
pub fn load_self_care_day_in_root(root: &Path, date: &str) -> Option<SelfCareDayLog> {
    let path = self_care_path(root);
    if !path.exists() {
        return None;
    }
    let raw = std::fs::read_to_string(&path).ok()?;
    let store: SelfCareStoreFile = serde_json::from_str(&raw).ok()?;
    store.days.into_iter().find(|d| d.date == date)
}

fn build_overview_from_store(store: &SelfCareStoreFile, today: &str) -> SelfCareOverviewPayload {
    let today_log = store
        .days
        .iter()
        .find(|d| d.date == today)
        .cloned()
        .unwrap_or_else(|| SelfCareDayLog::empty(today));

    let today_nd = NaiveDate::parse_from_str(today, "%Y-%m-%d")
        .unwrap_or_else(|_| Local::now().date_naive());
    let mut recent_7d = Vec::with_capacity(7);
    for offset in (0..7).rev() {
        let d_str = (today_nd - ChronoDuration::days(offset))
            .format("%Y-%m-%d")
            .to_string();
        let entry = store
            .days
            .iter()
            .find(|x| x.date == d_str)
            .cloned()
            .unwrap_or_else(|| SelfCareDayLog::empty(&d_str));
        recent_7d.push(entry);
    }

    let mut maintenance = store.maintenance.clone();
    maintenance.sort_by(|a, b| a.next_due_date.cmp(&b.next_due_date).then_with(|| a.name.cmp(&b.name)));

    let soon_cutoff = (today_nd + ChronoDuration::days(14))
        .format("%Y-%m-%d")
        .to_string();
    let mut overdue_maintenance_count = 0usize;
    let mut due_soon_maintenance_count = 0usize;
    for item in &maintenance {
        if !item.next_due_date.is_empty() {
            if item.next_due_date.as_str() < today {
                overdue_maintenance_count += 1;
            } else if item.next_due_date.as_str() <= soon_cutoff.as_str() {
                due_soon_maintenance_count += 1;
            }
        }
    }

    SelfCareOverviewPayload {
        today: today.to_string(),
        config: store.config.clone(),
        today_log,
        recent_7d,
        maintenance,
        overdue_maintenance_count,
        due_soon_maintenance_count,
    }
}

pub fn get_overview_in_root(root: &Path, today: &str) -> Result<SelfCareOverviewPayload, String> {
    let store = load_store_from_root(root)?;
    Ok(build_overview_from_store(&store, today))
}

pub fn save_config_in_root(
    root: &Path,
    mut config: SelfCareConfig,
    today: &str,
) -> Result<SelfCareOverviewPayload, String> {
    let mut store = load_store_from_root(root)?;
    normalize_config(&mut config);
    store.config = config;
    save_store_to_root(root, &mut store)?;
    Ok(build_overview_from_store(&store, today))
}

pub fn log_action_in_root(
    root: &Path,
    date: &str,
    kind: &str,
    amount: Option<i32>,
    title: Option<String>,
    mins: Option<u32>,
    today: &str,
) -> Result<SelfCareOverviewPayload, String> {
    let valid_date = validate_ymd(date)?;
    let mut store = load_store_from_root(root)?;
    let cup_size = store.config.cup_size_ml;

    let idx = if let Some(pos) = store.days.iter().position(|d| d.date == valid_date) {
        pos
    } else {
        store.days.push(SelfCareDayLog::empty(&valid_date));
        store.days.len() - 1
    };

    let day = &mut store.days[idx];
    let hhmm = now_hhmm();
    match kind.trim().to_ascii_lowercase().as_str() {
        "water" => {
            let delta = amount.unwrap_or(cup_size as i32);
            if delta >= 0 {
                day.water_ml = day.water_ml.saturating_add(delta as u32).min(12_000);
                day.water_cups = day.water_cups.saturating_add(1);
                day.water_events.push(hhmm);
                if day.water_events.len() > 60 {
                    day.water_events.remove(0);
                }
            } else {
                let sub = delta.unsigned_abs();
                day.water_ml = day.water_ml.saturating_sub(sub);
                day.water_cups = day.water_cups.saturating_sub(1);
                let _ = day.water_events.pop();
            }
        }
        "eye" => {
            let m = mins.unwrap_or(2).clamp(1, 60);
            day.eye_rest_count = day.eye_rest_count.saturating_add(1);
            day.reset_log.push(SelfCareResetEntry {
                id: Uuid::new_v4().to_string(),
                time: hhmm,
                kind: "eye".to_string(),
                title: title
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| "20-20-20 护眼远眺放松".to_string()),
                mins: m,
            });
        }
        "stretch" => {
            let m = mins.unwrap_or(3).clamp(1, 90);
            day.stretch_count = day.stretch_count.saturating_add(1);
            day.reset_log.push(SelfCareResetEntry {
                id: Uuid::new_v4().to_string(),
                time: hhmm,
                kind: "stretch".to_string(),
                title: title
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| "肩颈与脊柱微拉伸".to_string()),
                mins: m,
            });
        }
        "breathe" => {
            let m = mins.unwrap_or(2).clamp(1, 60);
            day.breathing_count = day.breathing_count.saturating_add(1);
            day.breathing_mins = day.breathing_mins.saturating_add(m);
            day.reset_log.push(SelfCareResetEntry {
                id: Uuid::new_v4().to_string(),
                time: hhmm,
                kind: "breathe".to_string(),
                title: title
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| "呼吸放松练习".to_string()),
                mins: m,
            });
        }
        "walk" => {
            let m = mins.unwrap_or(5).clamp(1, 120);
            day.walk_count = day.walk_count.saturating_add(1);
            day.reset_log.push(SelfCareResetEntry {
                id: Uuid::new_v4().to_string(),
                time: hhmm,
                kind: "walk".to_string(),
                title: title
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| "起身走动与活动关节".to_string()),
                mins: m,
            });
        }
        "energy" => {
            let lv = amount.unwrap_or(3).clamp(1, 5) as u8;
            day.energy_level = lv;
            if let Some(tag) = title {
                day.mood_tag = tag.trim().to_string();
            }
        }
        other => {
            return Err(format!("不支持的修整记录类型: {other}"));
        }
    }

    if day.reset_log.len() > 80 {
        let trim = day.reset_log.len() - 80;
        day.reset_log.drain(0..trim);
    }

    save_store_to_root(root, &mut store)?;
    Ok(build_overview_from_store(&store, today))
}

pub fn upsert_maintenance_in_root(
    root: &Path,
    mut item: MaintenanceItem,
    today: &str,
) -> Result<SelfCareOverviewPayload, String> {
    let name = item.name.trim().to_string();
    if name.is_empty() {
        return Err("保养/修整项目名称不能为空".to_string());
    }
    item.name = name;
    item.category = if item.category.trim().is_empty() {
        "其他".to_string()
    } else {
        item.category.trim().to_string()
    };
    item.cycle_days = item.cycle_days.clamp(1, 3650);
    if item.last_done_date.trim().is_empty() {
        item.last_done_date = today.to_string();
    } else {
        item.last_done_date = validate_ymd(&item.last_done_date)?;
    }
    if item.next_due_date.trim().is_empty() {
        item.next_due_date = add_days_ymd(&item.last_done_date, item.cycle_days as i64);
    } else {
        item.next_due_date = validate_ymd(&item.next_due_date)?;
    }
    item.note = item.note.trim().to_string();

    let now = now_iso();
    let mut store = load_store_from_root(root)?;
    if item.id.trim().is_empty() {
        item.id = format!("maint-{}", &Uuid::new_v4().to_string()[..8]);
        item.created_at = now.clone();
        item.updated_at = now;
        store.maintenance.push(item);
    } else if let Some(existing) = store.maintenance.iter_mut().find(|m| m.id == item.id) {
        item.created_at = existing.created_at.clone();
        item.history = existing.history.clone();
        item.updated_at = now;
        *existing = item;
    } else {
        item.created_at = now.clone();
        item.updated_at = now;
        store.maintenance.push(item);
    }

    save_store_to_root(root, &mut store)?;
    Ok(build_overview_from_store(&store, today))
}

pub fn complete_maintenance_in_root(
    root: &Path,
    id: &str,
    done_date: &str,
    today: &str,
) -> Result<SelfCareOverviewPayload, String> {
    let valid_done = validate_ymd(done_date)?;
    let mut store = load_store_from_root(root)?;
    let item = store
        .maintenance
        .iter_mut()
        .find(|m| m.id == id)
        .ok_or_else(|| format!("未找到保养项目: {id}"))?;
    item.last_done_date = valid_done.clone();
    item.next_due_date = add_days_ymd(&valid_done, item.cycle_days as i64);
    if !item.history.iter().any(|d| d == &valid_done) {
        item.history.insert(0, valid_done);
        if item.history.len() > 30 {
            item.history.truncate(30);
        }
    }
    item.updated_at = now_iso();

    save_store_to_root(root, &mut store)?;
    Ok(build_overview_from_store(&store, today))
}

pub fn delete_maintenance_in_root(
    root: &Path,
    id: &str,
    today: &str,
) -> Result<SelfCareOverviewPayload, String> {
    let mut store = load_store_from_root(root)?;
    store.maintenance.retain(|m| m.id != id);
    save_store_to_root(root, &mut store)?;
    Ok(build_overview_from_store(&store, today))
}

// ---------- Tauri Commands ----------

#[tauri::command]
pub fn get_self_care_overview(app: AppHandle) -> Result<SelfCareOverviewPayload, String> {
    let root = data_root_dir(&app)?;
    get_overview_in_root(&root, &today_ymd())
}

#[tauri::command]
pub fn save_self_care_config(
    app: AppHandle,
    config: SelfCareConfig,
) -> Result<SelfCareOverviewPayload, String> {
    let root = data_root_dir(&app)?;
    save_config_in_root(&root, config, &today_ymd())
}

#[tauri::command]
pub fn log_self_care_action(
    app: AppHandle,
    date: Option<String>,
    kind: String,
    amount: Option<i32>,
    title: Option<String>,
    mins: Option<u32>,
) -> Result<SelfCareOverviewPayload, String> {
    let root = data_root_dir(&app)?;
    let today = today_ymd();
    let target = date
        .filter(|d| !d.trim().is_empty())
        .unwrap_or_else(|| today.clone());
    log_action_in_root(&root, &target, &kind, amount, title, mins, &today)
}

#[tauri::command]
pub fn upsert_maintenance_item(
    app: AppHandle,
    item: MaintenanceItem,
) -> Result<SelfCareOverviewPayload, String> {
    let root = data_root_dir(&app)?;
    upsert_maintenance_in_root(&root, item, &today_ymd())
}

#[tauri::command]
pub fn complete_maintenance_item(
    app: AppHandle,
    id: String,
    done_date: Option<String>,
) -> Result<SelfCareOverviewPayload, String> {
    let root = data_root_dir(&app)?;
    let today = today_ymd();
    let done = done_date
        .filter(|d| !d.trim().is_empty())
        .unwrap_or_else(|| today.clone());
    complete_maintenance_in_root(&root, &id, &done, &today)
}

#[tauri::command]
pub fn delete_maintenance_item(
    app: AppHandle,
    id: String,
) -> Result<SelfCareOverviewPayload, String> {
    let root = data_root_dir(&app)?;
    delete_maintenance_in_root(&root, &id, &today_ymd())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn test_self_care_hydration_resets_and_7d_overview() {
        let tmp = TempDir::new().unwrap();
        let today = "2026-12-18";

        let init = get_overview_in_root(tmp.path(), today).unwrap();
        assert_eq!(init.config.water_goal_ml, 2000);
        assert_eq!(init.recent_7d.len(), 7);
        assert_eq!(init.maintenance.len(), 4);

        let ov = log_action_in_root(tmp.path(), today, "water", Some(250), None, None, today).unwrap();
        assert_eq!(ov.today_log.water_ml, 250);
        assert_eq!(ov.today_log.water_cups, 1);

        let ov = log_action_in_root(tmp.path(), today, "water", Some(300), None, None, today).unwrap();
        assert_eq!(ov.today_log.water_ml, 550);
        assert_eq!(ov.today_log.water_cups, 2);

        // Undo 300ml
        let ov = log_action_in_root(tmp.path(), today, "water", Some(-300), None, None, today).unwrap();
        assert_eq!(ov.today_log.water_ml, 250);
        assert_eq!(ov.today_log.water_cups, 1);

        let ov = log_action_in_root(
            tmp.path(),
            today,
            "breathe",
            None,
            Some("4-7-8 放松呼吸".into()),
            Some(3),
            today,
        )
        .unwrap();
        assert_eq!(ov.today_log.breathing_count, 1);
        assert_eq!(ov.today_log.breathing_mins, 3);
        assert_eq!(ov.today_log.total_reset_mins(), 3);

        let ov = log_action_in_root(
            tmp.path(),
            today,
            "energy",
            Some(4),
            Some("精力充沛".into()),
            None,
            today,
        )
        .unwrap();
        assert_eq!(ov.today_log.energy_level, 4);
        assert_eq!(ov.today_log.mood_tag, "精力充沛");
    }

    #[test]
    fn test_maintenance_item_lifecycle_and_due_counts() {
        let tmp = TempDir::new().unwrap();
        let today = "2026-12-18";

        let ov = upsert_maintenance_in_root(
            tmp.path(),
            MaintenanceItem {
                id: String::new(),
                name: "汽车小保养换机油".into(),
                category: "数码与车辆".into(),
                cycle_days: 180,
                last_done_date: "2026-06-01".into(),
                next_due_date: "2026-12-01".into(), // overdue
                note: "5W-30 全合成".into(),
                cost: Some(580.0),
                history: vec![],
                created_at: String::new(),
                updated_at: String::new(),
            },
            today,
        )
        .unwrap();
        assert_eq!(ov.overdue_maintenance_count, 1);
        let created = ov
            .maintenance
            .iter()
            .find(|m| m.name == "汽车小保养换机油")
            .unwrap()
            .clone();

        // Mark completed today -> next due shifts +180 days, overdue clears
        let ov2 = complete_maintenance_in_root(tmp.path(), &created.id, today, today).unwrap();
        assert_eq!(ov2.overdue_maintenance_count, 0);
        let updated = ov2
            .maintenance
            .iter()
            .find(|m| m.id == created.id)
            .unwrap();
        assert_eq!(updated.last_done_date, today);
        assert_eq!(updated.next_due_date, "2027-06-16");
        assert_eq!(updated.history, vec![today.to_string()]);

        let ov3 = delete_maintenance_in_root(tmp.path(), &created.id, today).unwrap();
        assert!(!ov3.maintenance.iter().any(|m| m.id == created.id));
    }
}
