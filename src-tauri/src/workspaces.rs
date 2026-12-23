use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::{OnceLock, RwLock};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_opener::OpenerExt;
use uuid::Uuid;

use crate::attendance::{
    attendance_path, load_attendance_config_from_root, reset_attendance_runtime_session,
    save_attendance_config_to_root, AttendanceConfig,
};
use crate::policy_tools::{
    load_policy_tools_config_from_root, policy_tools_config_path,
    save_policy_tools_config_in_root, PolicyToolsConfig,
};
use crate::settings::{
    data_root_dir, default_worktime_config, load_settings_sync, save_settings_sync, CookieRec,
    Settings,
};
use crate::sidecar::{emit_app_log, Sidecar};
use crate::store::{atomic_write_json, meta_dir, now_iso};
use crate::tencent_docs::{
    load_config_from_root as load_tencent_docs_from_root,
    save_config_to_root as save_tencent_docs_to_root, tencent_docs_path, TencentDocsConfig,
};
use crate::worktime::api_config::{
    api_config_path, load_api_config_sync, save_api_config_file_only, ApiConfig,
};

pub const PLUGIN_WORK_LEDGER: &str = "builtin.work.ledger";
pub const PLUGIN_WORK_WEEKLY: &str = "builtin.work.weekly";
pub const PLUGIN_GS_SUITE: &str = "builtin.pack.gs";
pub const PLUGIN_DEVOPS: &str = "builtin.pack.devops";
pub const PLUGIN_ATTENDANCE: &str = "builtin.pack.attendance";
pub const PLUGIN_INSURANCE_POLICY: &str = "builtin.pack.insurance_policy";
pub const PLUGIN_TENCENT_DOCS: &str = "builtin.pack.tencent_docs";
pub const PLUGIN_WECHAT_NOTIFY: &str = "builtin.pack.wechat";
pub const PLUGIN_DEVTOOLS: &str = "builtin.pack.devtools";
pub const PLUGIN_CONNECTORS: &str = "builtin.pack.connectors";
pub const PLUGIN_PERSONA_ACCOUNTING: &str = "builtin.pack.persona_accounting";
pub const PLUGIN_PERSONA_DESIGNER: &str = "builtin.pack.persona_designer";
pub const PLUGIN_PERSONA_TEACHER: &str = "builtin.pack.persona_teacher";
pub const PLUGIN_PERSONA_OPS: &str = "builtin.pack.persona_ops";
pub const PLUGIN_PERSONA_HR: &str = "builtin.pack.persona_hr";

pub const GS_SUB_PLUGINS: &[&str] = &[
    PLUGIN_DEVOPS,
    PLUGIN_ATTENDANCE,
    PLUGIN_INSURANCE_POLICY,
    PLUGIN_WECHAT_NOTIFY,
    PLUGIN_TENCENT_DOCS,
];

pub fn is_gs_sub_plugin(plugin_id: &str) -> bool {
    GS_SUB_PLUGINS.contains(&plugin_id)
}

pub fn gs_suite_plugins() -> Vec<String> {
    let mut list = vec![PLUGIN_GS_SUITE.to_string()];
    list.extend(GS_SUB_PLUGINS.iter().map(|s| (*s).to_string()));
    list
}

pub const WORKSPACE_PERSONAL_ID: &str = "personal";
pub const WORKSPACE_GENERIC_ID: &str = "generic-work";
pub const WORKSPACE_ENTERPRISE_ID: &str = "enterprise-default";

pub const PACK_FORMAT_TAG: &str = "lifework-company-pack";

fn default_mode_company() -> String {
    "company".to_string()
}

fn default_work_start() -> String {
    "09:00".to_string()
}

fn default_work_end() -> String {
    "17:30".to_string()
}

fn default_rd_ratio() -> f64 {
    0.7
}

fn default_schema_version() -> u32 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CustomWorkspaceLink {
    pub id: String,
    pub label: String,
    pub url: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub group: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceProfile {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub company_name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_mode_company")]
    pub mode: String, // "personal" | "generic" | "company"
    #[serde(default)]
    pub icon: String,
    #[serde(default)]
    pub color: String,
    #[serde(default)]
    pub enabled_plugins: Vec<String>,
    #[serde(default)]
    pub nav_group_title: String,
    #[serde(default)]
    pub custom_links: Vec<CustomWorkspaceLink>,
    #[serde(default = "default_work_start")]
    pub work_start_time: String,
    #[serde(default = "default_work_end")]
    pub work_end_time: String,
    #[serde(default = "default_rd_ratio")]
    pub rd_ratio_target: f64,
    #[serde(default)]
    pub builtin: bool,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceRegistryState {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    pub active_workspace_id: String,
    pub profiles: Vec<WorkspaceProfile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSnapshot {
    pub profile_id: String,
    pub saved_at: String,
    pub worktime: Value,
    #[serde(default)]
    pub cookies: Vec<CookieRec>,
    #[serde(default)]
    pub api_config: Option<ApiConfig>,
    #[serde(default)]
    pub attendance_config: Option<AttendanceConfig>,
    #[serde(default)]
    pub policy_tools_config: Option<PolicyToolsConfig>,
    #[serde(default)]
    pub tencent_docs_config: Option<TencentDocsConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanyPackFile {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    pub pack_format: String,
    #[serde(default)]
    pub exported_at: String,
    #[serde(default)]
    pub includes_secrets: bool,
    pub profile: WorkspaceProfile,
    #[serde(default)]
    pub worktime_template: Option<Value>,
    #[serde(default)]
    pub cookies: Vec<CookieRec>,
    #[serde(default)]
    pub api_config: Option<ApiConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledExternalPack {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub pack_type: String,
    pub file_path: String,
    pub valid: bool,
    pub error: Option<String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub command: Option<String>,
    #[serde(default)]
    pub entry: Option<String>,
}

static WORKSPACE_CACHE: OnceLock<RwLock<Option<WorkspaceRegistryState>>> = OnceLock::new();

fn cache_lock() -> &'static RwLock<Option<WorkspaceRegistryState>> {
    WORKSPACE_CACHE.get_or_init(|| RwLock::new(None))
}

fn update_cache(state: &WorkspaceRegistryState) {
    if let Ok(mut guard) = cache_lock().write() {
        *guard = Some(state.clone());
    }
}

pub fn persona_pack_plugins() -> Vec<String> {
    vec![
        PLUGIN_PERSONA_ACCOUNTING.to_string(),
        PLUGIN_PERSONA_DESIGNER.to_string(),
        PLUGIN_PERSONA_TEACHER.to_string(),
        PLUGIN_PERSONA_OPS.to_string(),
        PLUGIN_PERSONA_HR.to_string(),
    ]
}

pub fn all_builtin_plugins() -> Vec<String> {
    let mut list = vec![
        PLUGIN_WORK_LEDGER.to_string(),
        PLUGIN_WORK_WEEKLY.to_string(),
        PLUGIN_DEVTOOLS.to_string(),
        PLUGIN_CONNECTORS.to_string(),
    ];
    list.extend(persona_pack_plugins());
    list.extend(gs_suite_plugins());
    list
}

pub fn generic_work_plugins() -> Vec<String> {
    let mut list = vec![
        PLUGIN_WORK_LEDGER.to_string(),
        PLUGIN_WORK_WEEKLY.to_string(),
        PLUGIN_DEVTOOLS.to_string(),
        PLUGIN_CONNECTORS.to_string(),
    ];
    list.extend(persona_pack_plugins());
    list
}

fn sanitize_profile_id(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .to_ascii_lowercase()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('-').to_string();
    if trimmed.is_empty() {
        format!("company-{}", &Uuid::new_v4().to_string()[..8])
    } else {
        trimmed
    }
}

pub fn default_workspace_registry() -> WorkspaceRegistryState {
    let now = now_iso();
    WorkspaceRegistryState {
        schema_version: 5,
        active_workspace_id: WORKSPACE_ENTERPRISE_ID.to_string(),
        profiles: vec![
            WorkspaceProfile {
                id: WORKSPACE_PERSONAL_ID.to_string(),
                name: "纯个人生活模式".to_string(),
                company_name: String::new(),
                description: "完全隐藏所有公司工作菜单、登录卡片与后台心跳，专注个人生活、习惯、简记、记账与番茄专注。".to_string(),
                mode: "personal".to_string(),
                icon: "heart".to_string(),
                color: "#ec4899".to_string(),
                enabled_plugins: Vec::new(),
                nav_group_title: String::new(),
                custom_links: Vec::new(),
                work_start_time: "09:00".to_string(),
                work_end_time: "17:30".to_string(),
                rd_ratio_target: 0.7,
                builtin: true,
                created_at: now.clone(),
                updated_at: now.clone(),
            },
            WorkspaceProfile {
                id: WORKSPACE_GENERIC_ID.to_string(),
                name: "通用职场模式".to_string(),
                company_name: "通用工作空间".to_string(),
                description: "适用于非 GS 的任意公司员工：仅启用离线任务台账、SQL 规范、通用周报、通用连接器与百宝箱，不挂载 GS 专属内网功能。".to_string(),
                mode: "generic".to_string(),
                icon: "briefcase".to_string(),
                color: "#0ea5e9".to_string(),
                enabled_plugins: generic_work_plugins(),
                nav_group_title: "工作".to_string(),
                custom_links: Vec::new(),
                work_start_time: "09:00".to_string(),
                work_end_time: "18:00".to_string(),
                rd_ratio_target: 0.7,
                builtin: true,
                created_at: now.clone(),
                updated_at: now.clone(),
            },
            WorkspaceProfile {
                id: WORKSPACE_ENTERPRISE_ID.to_string(),
                name: "GS 企业工作空间".to_string(),
                company_name: "GS".to_string(),
                description: "已启用「GS 公司专属插件」（DevOps 工时/7:3研运比/MR、考勤加班费、保险保单工具、企微通知、腾讯文档），平滑兼容全部历史配置。".to_string(),
                mode: "company".to_string(),
                icon: "building".to_string(),
                color: "#2563eb".to_string(),
                enabled_plugins: all_builtin_plugins(),
                nav_group_title: "工作".to_string(),
                custom_links: Vec::new(),
                work_start_time: "09:00".to_string(),
                work_end_time: "17:30".to_string(),
                rd_ratio_target: 0.7,
                builtin: true,
                created_at: now.clone(),
                updated_at: now,
            },
        ],
    }
}

pub fn workspaces_registry_path(root: &Path) -> PathBuf {
    meta_dir(root).join("workspaces.json")
}

pub fn workspace_profile_dir(root: &Path, profile_id: &str) -> PathBuf {
    meta_dir(root)
        .join("workspaces")
        .join(sanitize_profile_id(profile_id))
}

pub fn workspace_snapshot_path(root: &Path, profile_id: &str) -> PathBuf {
    workspace_profile_dir(root, profile_id).join("snapshot.json")
}

pub fn external_plugins_dir(root: &Path) -> PathBuf {
    meta_dir(root).join("plugins")
}

fn normalize_registry(state: &mut WorkspaceRegistryState) {
    let needs_v2_devtools_migration = state.schema_version < 2;
    let needs_v3_connectors_migration = state.schema_version < 3;
    let needs_v4_persona_packs_migration = state.schema_version < 4;
    let needs_v5_gs_suite_migration = state.schema_version < 5;
    if state.schema_version < 5 {
        state.schema_version = 5;
    }
    if state.profiles.is_empty() {
        *state = default_workspace_registry();
        return;
    }
    for p in &mut state.profiles {
        if p.mode == "personal" {
            p.enabled_plugins.clear();
        } else {
            if needs_v2_devtools_migration
                && !p.enabled_plugins.iter().any(|id| id == PLUGIN_DEVTOOLS)
                && (p.enabled_plugins.iter().any(|id| id == PLUGIN_WORK_LEDGER)
                    || p.enabled_plugins.iter().any(|id| id == PLUGIN_DEVOPS))
            {
                p.enabled_plugins.push(PLUGIN_DEVTOOLS.to_string());
            }
            if needs_v3_connectors_migration
                && !p.enabled_plugins.iter().any(|id| id == PLUGIN_CONNECTORS)
            {
                p.enabled_plugins.push(PLUGIN_CONNECTORS.to_string());
            }
            if needs_v4_persona_packs_migration {
                for pid in persona_pack_plugins() {
                    if !p.enabled_plugins.iter().any(|id| id == &pid) {
                        p.enabled_plugins.push(pid);
                    }
                }
            }
            if needs_v5_gs_suite_migration {
                let has_any_gs_sub = p
                    .enabled_plugins
                    .iter()
                    .any(|id| is_gs_sub_plugin(id.as_str()));
                if has_any_gs_sub && !p.enabled_plugins.iter().any(|id| id == PLUGIN_GS_SUITE) {
                    p.enabled_plugins.push(PLUGIN_GS_SUITE.to_string());
                }
            }
            // Enforce master <-> sub-module consistency for GS company plugin
            let has_gs_master = p.enabled_plugins.iter().any(|id| id == PLUGIN_GS_SUITE);
            let has_any_gs_sub = p
                .enabled_plugins
                .iter()
                .any(|id| is_gs_sub_plugin(id.as_str()));
            if has_gs_master && !has_any_gs_sub {
                for sub in GS_SUB_PLUGINS {
                    p.enabled_plugins.push((*sub).to_string());
                }
            } else if !has_gs_master && has_any_gs_sub {
                p.enabled_plugins
                    .retain(|id| !is_gs_sub_plugin(id.as_str()));
            }
        }
        p.rd_ratio_target = p.rd_ratio_target.clamp(0.1, 0.9);
        if p.work_start_time.trim().is_empty() {
            p.work_start_time = "09:00".to_string();
        }
        if p.work_end_time.trim().is_empty() {
            p.work_end_time = "17:30".to_string();
        }
        // Deduplicate enabled plugins while keeping order
        let mut dedup = Vec::new();
        for pid in &p.enabled_plugins {
            let trimmed = pid.trim();
            if !trimmed.is_empty() && !dedup.iter().any(|x| x == trimmed) {
                dedup.push(trimmed.to_string());
            }
        }
        p.enabled_plugins = dedup;
    }
    if !state
        .profiles
        .iter()
        .any(|p| p.id == state.active_workspace_id)
    {
        state.active_workspace_id = state.profiles[0].id.clone();
    }
}

pub fn load_registry_from_root(root: &Path) -> Result<WorkspaceRegistryState, String> {
    let path = workspaces_registry_path(root);
    if !path.exists() {
        let def = default_workspace_registry();
        atomic_write_json(&path, &def)?;
        return Ok(def);
    }
    let raw = std::fs::read_to_string(&path).map_err(|e| format!("读取工作空间配置失败: {e}"))?;
    let mut state: WorkspaceRegistryState =
        serde_json::from_str(&raw).map_err(|e| format!("解析工作空间配置失败: {e}"))?;
    normalize_registry(&mut state);
    Ok(state)
}

pub fn save_registry_to_root(
    root: &Path,
    state: &WorkspaceRegistryState,
) -> Result<WorkspaceRegistryState, String> {
    let mut clean = state.clone();
    normalize_registry(&mut clean);
    let path = workspaces_registry_path(root);
    atomic_write_json(&path, &clean)?;
    Ok(clean)
}

pub fn active_profile(state: &WorkspaceRegistryState) -> Option<&WorkspaceProfile> {
    state
        .profiles
        .iter()
        .find(|p| p.id == state.active_workspace_id)
        .or_else(|| state.profiles.first())
}

pub fn profile_has_plugin(profile: &WorkspaceProfile, plugin_id: &str) -> bool {
    if profile.mode == "personal" {
        return false;
    }
    if is_gs_sub_plugin(plugin_id) {
        return profile.enabled_plugins.iter().any(|p| p == PLUGIN_GS_SUITE)
            && profile.enabled_plugins.iter().any(|p| p == plugin_id);
    }
    profile.enabled_plugins.iter().any(|p| p == plugin_id)
}

pub fn apply_plugin_toggle_to_profile(
    prof: &mut WorkspaceProfile,
    plugin_id: &str,
    enabled: bool,
) -> Result<(), String> {
    if prof.mode == "personal" && enabled {
        return Err("纯个人生活模式不支持启用工作插件，请切换至通用职场或公司档案".to_string());
    }
    let pid = plugin_id.trim();
    if pid.is_empty() {
        return Ok(());
    }
    if pid == PLUGIN_GS_SUITE {
        if enabled {
            for gs_id in gs_suite_plugins() {
                if !prof.enabled_plugins.iter().any(|x| x == &gs_id) {
                    prof.enabled_plugins.push(gs_id);
                }
            }
        } else {
            prof.enabled_plugins
                .retain(|x| x != PLUGIN_GS_SUITE && !is_gs_sub_plugin(x.as_str()));
        }
    } else if is_gs_sub_plugin(pid) {
        if enabled {
            if !prof.enabled_plugins.iter().any(|x| x == PLUGIN_GS_SUITE) {
                prof.enabled_plugins.push(PLUGIN_GS_SUITE.to_string());
            }
            if !prof.enabled_plugins.iter().any(|x| x == pid) {
                prof.enabled_plugins.push(pid.to_string());
            }
        } else {
            prof.enabled_plugins.retain(|x| x != pid);
            let any_gs_left = prof
                .enabled_plugins
                .iter()
                .any(|x| is_gs_sub_plugin(x.as_str()));
            if !any_gs_left {
                prof.enabled_plugins.retain(|x| x != PLUGIN_GS_SUITE);
            }
        }
    } else if enabled {
        if !prof.enabled_plugins.iter().any(|x| x == pid) {
            prof.enabled_plugins.push(pid.to_string());
        }
    } else {
        prof.enabled_plugins.retain(|x| x != pid);
    }
    Ok(())
}

pub fn is_plugin_enabled(app: &AppHandle, plugin_id: &str) -> bool {
    if let Ok(guard) = cache_lock().read() {
        if let Some(ref state) = *guard {
            return active_profile(state)
                .map(|p| profile_has_plugin(p, plugin_id))
                .unwrap_or(true);
        }
    }
    let Ok(root) = data_root_dir(app) else {
        return true;
    };
    match load_registry_from_root(&root) {
        Ok(state) => {
            update_cache(&state);
            active_profile(&state)
                .map(|p| profile_has_plugin(p, plugin_id))
                .unwrap_or(true)
        }
        Err(_) => true,
    }
}

pub fn snapshot_profile_to_root(
    root: &Path,
    profile_id: &str,
    settings: &Settings,
    api_cfg: Option<&ApiConfig>,
) -> Result<(), String> {
    snapshot_profile_with_side_configs(root, profile_id, settings, api_cfg, false)
}

fn snapshot_profile_with_side_configs(
    root: &Path,
    profile_id: &str,
    settings: &Settings,
    api_cfg: Option<&ApiConfig>,
    capture_side_configs: bool,
) -> Result<(), String> {
    let (attendance_config, policy_tools_config, tencent_docs_config) = if capture_side_configs {
        let att = if attendance_path(root).exists() {
            load_attendance_config_from_root(root).ok()
        } else {
            None
        };
        let pol = if policy_tools_config_path(root).exists() {
            load_policy_tools_config_from_root(root).ok()
        } else {
            None
        };
        let td = if tencent_docs_path(root).exists() {
            load_tencent_docs_from_root(root).ok()
        } else {
            None
        };
        (att, pol, td)
    } else {
        (None, None, None)
    };

    let snap = WorkspaceSnapshot {
        profile_id: profile_id.to_string(),
        saved_at: now_iso(),
        worktime: settings.worktime.clone(),
        cookies: settings.cookies.clone(),
        api_config: api_cfg.cloned(),
        attendance_config,
        policy_tools_config,
        tencent_docs_config,
    };
    let path = workspace_snapshot_path(root, profile_id);
    atomic_write_json(&path, &snap)
}

fn apply_side_configs_for_target(
    root: &Path,
    target_id: &str,
    snap: Option<&WorkspaceSnapshot>,
) {
    let is_legacy_enterprise = target_id == WORKSPACE_ENTERPRISE_ID;
    match snap.and_then(|s| s.attendance_config.as_ref()) {
        Some(att) => {
            let _ = save_attendance_config_to_root(root, att);
        }
        None if !is_legacy_enterprise && attendance_path(root).exists() => {
            let _ = save_attendance_config_to_root(root, &AttendanceConfig::default());
        }
        None => {}
    }
    match snap.and_then(|s| s.policy_tools_config.as_ref()) {
        Some(pol) => {
            let _ = save_policy_tools_config_in_root(root, pol.clone());
        }
        None if !is_legacy_enterprise && policy_tools_config_path(root).exists() => {
            let _ = save_policy_tools_config_in_root(root, PolicyToolsConfig::default());
        }
        None => {}
    }
    match snap.and_then(|s| s.tencent_docs_config.as_ref()) {
        Some(td) => {
            let _ = save_tencent_docs_to_root(root, td.clone());
        }
        None if !is_legacy_enterprise && tencent_docs_path(root).exists() => {
            let _ = save_tencent_docs_to_root(root, TencentDocsConfig::default());
        }
        None => {}
    }
}

pub fn load_profile_snapshot_from_root(root: &Path, profile_id: &str) -> Option<WorkspaceSnapshot> {
    let path = workspace_snapshot_path(root, profile_id);
    let raw = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

pub fn sanitize_worktime_for_export(worktime: &Value, include_secrets: bool) -> Value {
    let mut cloned = worktime.clone();
    if include_secrets {
        return cloned;
    }
    if let Some(wx) = cloned
        .get_mut("wechat_config")
        .and_then(|v| v.as_object_mut())
    {
        wx.insert("webhook_url".to_string(), json!(""));
        wx.insert("sys_id".to_string(), json!(""));
        wx.insert("sys_id_pass".to_string(), json!(""));
        wx.insert("target_erp".to_string(), json!(""));
    }
    cloned
}

pub fn export_company_pack_from_root(
    root: &Path,
    profile_id: &str,
    active_settings: &Settings,
    active_api_cfg: Option<&ApiConfig>,
    include_secrets: bool,
) -> Result<String, String> {
    let registry = load_registry_from_root(root)?;
    let profile = registry
        .profiles
        .iter()
        .find(|p| p.id == profile_id)
        .cloned()
        .ok_or_else(|| format!("未找到工作空间档案: {profile_id}"))?;

    let is_active = registry.active_workspace_id == profile.id;
    let snap = load_profile_snapshot_from_root(root, &profile.id);

    let (raw_worktime, raw_cookies, raw_api) = if is_active {
        (
            Some(active_settings.worktime.clone()),
            active_settings.cookies.clone(),
            active_api_cfg.cloned(),
        )
    } else if let Some(s) = snap {
        (Some(s.worktime), s.cookies, s.api_config)
    } else {
        (Some(default_worktime_config()), Vec::new(), None)
    };

    let worktime_template =
        raw_worktime.map(|w| sanitize_worktime_for_export(&w, include_secrets));
    let cookies = if include_secrets {
        raw_cookies
    } else {
        Vec::new()
    };

    let pack = CompanyPackFile {
        schema_version: 1,
        pack_format: PACK_FORMAT_TAG.to_string(),
        exported_at: now_iso(),
        includes_secrets: include_secrets,
        profile: WorkspaceProfile {
            builtin: false,
            ..profile
        },
        worktime_template,
        cookies,
        api_config: raw_api,
    };

    serde_json::to_string_pretty(&pack).map_err(|e| format!("序列化公司配置包失败: {e}"))
}

pub fn switch_workspace_in_root(
    root: &Path,
    target_profile_id: &str,
    settings: &mut Settings,
    current_api_cfg: Option<&ApiConfig>,
) -> Result<(WorkspaceRegistryState, WorkspaceProfile, Option<ApiConfig>), String> {
    let mut registry = load_registry_from_root(root)?;
    let target = registry
        .profiles
        .iter()
        .find(|p| p.id == target_profile_id)
        .cloned()
        .ok_or_else(|| format!("目标工作空间不存在: {target_profile_id}"))?;

    let prev_id = registry.active_workspace_id.clone();
    if prev_id != target.id {
        // 1. Save outgoing profile snapshot (only for non-personal profiles so we never clobber company creds)
        if let Some(prev_prof) = registry.profiles.iter().find(|p| p.id == prev_id) {
            if prev_prof.mode != "personal" {
                let _ = snapshot_profile_with_side_configs(
                    root,
                    &prev_id,
                    settings,
                    current_api_cfg,
                    true,
                );
            }
        }

        // 2. Restore incoming profile snapshot if available (non-personal)
        let mut next_api_cfg: Option<ApiConfig> = None;
        if target.mode != "personal" {
            if let Some(snap) = load_profile_snapshot_from_root(root, &target.id) {
                settings.worktime = snap.worktime.clone();
                settings.cookies = snap.cookies.clone();
                next_api_cfg = snap.api_config.clone();
                apply_side_configs_for_target(root, &target.id, Some(&snap));
            } else if target.id == WORKSPACE_ENTERPRISE_ID {
                // Switching into built-in default enterprise profile without prior snapshot:
                // keep all existing legacy company settings & side configs intact on disk.
            } else {
                // Brand new company/generic profile starts with clean defaults (never leaks prev company's IP/cookies/tokens)
                settings.worktime = default_worktime_config();
                settings.cookies.clear();
                next_api_cfg = Some(ApiConfig::default());
                apply_side_configs_for_target(root, &target.id, None);
            }
        }

        registry.active_workspace_id = target.id.clone();
        let saved = save_registry_to_root(root, &registry)?;
        return Ok((saved, target, next_api_cfg));
    }

    Ok((registry, target, None))
}

pub fn import_company_pack_into_root(
    root: &Path,
    pack_json: &str,
    activate: bool,
    settings: &mut Settings,
    current_api_cfg: Option<&ApiConfig>,
) -> Result<(WorkspaceRegistryState, WorkspaceProfile, Option<ApiConfig>), String> {
    let pack: CompanyPackFile =
        serde_json::from_str(pack_json).map_err(|e| format!("配置包 JSON 格式无效: {e}"))?;
    if !pack.pack_format.is_empty() && pack.pack_format != PACK_FORMAT_TAG {
        return Err(format!(
            "不支持的配置包格式: {}（期望 {}）",
            pack.pack_format, PACK_FORMAT_TAG
        ));
    }

    let mut registry = load_registry_from_root(root)?;
    let now = now_iso();
    let mut prof = pack.profile;
    prof.builtin = false;
    if prof.name.trim().is_empty() {
        prof.name = if !prof.company_name.trim().is_empty() {
            prof.company_name.trim().to_string()
        } else {
            "导入的公司工作空间".to_string()
        };
    }

    // Avoid colliding with built-in profile IDs on import
    let raw_id = sanitize_profile_id(&prof.id);
    if raw_id == WORKSPACE_PERSONAL_ID
        || raw_id == WORKSPACE_GENERIC_ID
        || raw_id == WORKSPACE_ENTERPRISE_ID
    {
        prof.id = format!("pack-{}", &Uuid::new_v4().to_string()[..8]);
    } else {
        prof.id = raw_id;
    }
    if prof.created_at.is_empty() {
        prof.created_at = now.clone();
    }
    // Upgrade legacy .lwpack.json imports that listed GS sub-plugins before builtin.pack.gs existed
    if prof.mode != "personal"
        && prof
            .enabled_plugins
            .iter()
            .any(|id| is_gs_sub_plugin(id.as_str()))
        && !prof
            .enabled_plugins
            .iter()
            .any(|id| id == PLUGIN_GS_SUITE)
    {
        prof.enabled_plugins.push(PLUGIN_GS_SUITE.to_string());
    }
    prof.updated_at = now;

    // Persist the imported profile's isolated snapshot immediately
    let snap_settings = Settings {
        worktime: pack
            .worktime_template
            .unwrap_or_else(default_worktime_config),
        cookies: pack.cookies,
        ..settings.clone()
    };
    snapshot_profile_to_root(root, &prof.id, &snap_settings, pack.api_config.as_ref())?;

    if let Some(existing) = registry.profiles.iter_mut().find(|p| p.id == prof.id) {
        *existing = prof.clone();
    } else {
        registry.profiles.push(prof.clone());
    }
    let saved_reg = save_registry_to_root(root, &registry)?;

    if activate {
        switch_workspace_in_root(root, &prof.id, settings, current_api_cfg)
    } else {
        Ok((saved_reg, prof, None))
    }
}

pub fn scan_external_plugins_from_root(root: &Path) -> Vec<InstalledExternalPack> {
    let dir = external_plugins_dir(root);
    let _ = std::fs::create_dir_all(&dir);
    let mut out = Vec::new();
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return out;
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            let fname = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or_default()
                .to_ascii_lowercase();
            if fname.ends_with(".lwpack.json") {
                out.push(parse_external_pack_file(&path, "company-pack"));
            } else if fname.ends_with(".xyplugin.json") {
                out.push(parse_external_pack_file(&path, "xyplugin"));
            } else if fname.ends_with(".lwplugin.json") || fname.ends_with(".json") {
                out.push(parse_external_pack_file(&path, "external-plugin"));
            }
        } else if path.is_dir() {
            let manifest = path.join("manifest.json");
            if manifest.is_file() {
                out.push(parse_external_pack_file(&manifest, "external-plugin"));
            }
        }
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

fn parse_external_pack_file(path: &Path, default_type: &str) -> InstalledExternalPack {
    let fp = path.to_string_lossy().to_string();
    let fallback_name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("unknown")
        .to_string();
    let raw = match std::fs::read_to_string(path) {
        Ok(s) => s,
        Err(e) => {
            return InstalledExternalPack {
                id: fallback_name.clone(),
                name: fallback_name,
                version: "-".to_string(),
                description: String::new(),
                pack_type: default_type.to_string(),
                file_path: fp,
                valid: false,
                error: Some(format!("读取失败: {e}")),
                url: None,
                command: None,
                entry: None,
            };
        }
    };
    let val: Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(e) => {
            return InstalledExternalPack {
                id: fallback_name.clone(),
                name: fallback_name,
                version: "-".to_string(),
                description: String::new(),
                pack_type: default_type.to_string(),
                file_path: fp,
                valid: false,
                error: Some(format!("JSON 解析失败: {e}")),
                url: None,
                command: None,
                entry: None,
            };
        }
    };
    let id = val
        .get("id")
        .or_else(|| val.get("profile").and_then(|p| p.get("id")))
        .and_then(|v| v.as_str())
        .unwrap_or(&fallback_name)
        .to_string();
    let name = val
        .get("name")
        .or_else(|| val.get("profile").and_then(|p| p.get("name")))
        .and_then(|v| v.as_str())
        .unwrap_or(&fallback_name)
        .to_string();
    let version = val
        .get("version")
        .and_then(|v| v.as_str())
        .unwrap_or("1.0.0")
        .to_string();
    let description = val
        .get("description")
        .or_else(|| val.get("profile").and_then(|p| p.get("description")))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let pack_type = val
        .get("packFormat")
        .or_else(|| val.get("type"))
        .and_then(|v| v.as_str())
        .unwrap_or(default_type)
        .to_string();
    let url = val
        .get("url")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let command = val
        .get("command")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let entry = val
        .get("entry")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    InstalledExternalPack {
        id,
        name,
        version,
        description,
        pack_type,
        file_path: fp,
        valid: true,
        error: None,
        url,
        command,
        entry,
    }
}

#[tauri::command]
pub fn get_workspaces(app: AppHandle) -> Result<WorkspaceRegistryState, String> {
    let root = data_root_dir(&app)?;
    let state = load_registry_from_root(&root)?;
    update_cache(&state);
    Ok(state)
}

#[tauri::command]
pub async fn switch_workspace(
    app: AppHandle,
    profile_id: String,
) -> Result<WorkspaceRegistryState, String> {
    let root = data_root_dir(&app)?;
    let mut settings = load_settings_sync(&app)?;
    let cur_api = load_api_config_sync(&app).ok();

    let (saved_reg, target, next_api) =
        switch_workspace_in_root(&root, &profile_id, &mut settings, cur_api.as_ref())?;

    save_settings_sync(&app, &settings)?;
    if let Some(api_cfg) = next_api {
        let _ = save_api_config_file_only(&app, api_cfg);
    } else if target.mode != "personal" && !api_config_path(&root).exists() {
        let _ = save_api_config_file_only(&app, ApiConfig::default());
    }

    update_cache(&saved_reg);
    reset_attendance_runtime_session();

    // Restart sidecar engine cleanly so new workspace cookies/host/rules take effect immediately
    let sc = app.state::<Sidecar>();
    if target.mode == "personal" || !profile_has_plugin(&target, PLUGIN_DEVOPS) {
        sc.clear_session().await;
    } else {
        sc.clear_session().await;
        let _ = sc.restart(&app).await;
    }

    emit_app_log(
        &app,
        format!(
            "🧩 已切换工作空间至「{}」（模式: {}，已启用 {} 个插件）",
            target.name,
            target.mode,
            target.enabled_plugins.len()
        ),
    );
    let _ = app.emit("workspace-changed", &saved_reg);
    Ok(saved_reg)
}

pub fn upsert_workspace_in_root(
    root: &Path,
    mut profile: WorkspaceProfile,
) -> Result<WorkspaceRegistryState, String> {
    let mut registry = load_registry_from_root(root)?;
    let now = now_iso();

    profile.name = profile.name.trim().to_string();
    profile.company_name = profile.company_name.trim().to_string();
    profile.nav_group_title = profile.nav_group_title.trim().to_string();
    profile.description = profile.description.trim().to_string();

    if profile.name.is_empty() {
        return Err("工作空间名称不能为空".to_string());
    }
    if profile.id.trim().is_empty() {
        profile.id = format!("company-{}", &Uuid::new_v4().to_string()[..8]);
        profile.created_at = now.clone();
        profile.builtin = false;
    } else {
        profile.id = sanitize_profile_id(&profile.id);
    }
    profile.updated_at = now.clone();

    if let Some(existing) = registry.profiles.iter_mut().find(|p| p.id == profile.id) {
        profile.builtin = existing.builtin;
        if existing.created_at.is_empty() {
            profile.created_at = now;
        } else {
            profile.created_at = existing.created_at.clone();
        }
        *existing = profile;
    } else {
        if profile.created_at.is_empty() {
            profile.created_at = now;
        }
        registry.profiles.push(profile);
    }

    save_registry_to_root(root, &registry)
}

#[tauri::command]
pub fn upsert_workspace(
    app: AppHandle,
    profile: WorkspaceProfile,
) -> Result<WorkspaceRegistryState, String> {
    let root = data_root_dir(&app)?;
    let saved = upsert_workspace_in_root(&root, profile)?;
    update_cache(&saved);
    let _ = app.emit("workspace-changed", &saved);
    Ok(saved)
}

#[tauri::command]
pub async fn delete_workspace(
    app: AppHandle,
    profile_id: String,
) -> Result<WorkspaceRegistryState, String> {
    let root = data_root_dir(&app)?;
    let mut registry = load_registry_from_root(&root)?;
    if registry.profiles.len() <= 1 {
        return Err("至少需要保留一个工作空间档案".to_string());
    }
    let Some(idx) = registry.profiles.iter().position(|p| p.id == profile_id) else {
        return Err(format!("未找到工作空间: {profile_id}"));
    };
    if registry.profiles[idx].builtin {
        return Err("内置预设档案不可删除，可修改其插件开关或新建自定义公司档案".to_string());
    }

    let was_active = registry.active_workspace_id == profile_id;
    registry.profiles.remove(idx);
    let dir = workspace_profile_dir(&root, &profile_id);
    let _ = std::fs::remove_dir_all(dir);

    if was_active {
        let fallback_id = registry.profiles[0].id.clone();
        let saved = save_registry_to_root(&root, &registry)?;
        update_cache(&saved);
        return switch_workspace(app, fallback_id).await;
    }

    let saved = save_registry_to_root(&root, &registry)?;
    update_cache(&saved);
    let _ = app.emit("workspace-changed", &saved);
    Ok(saved)
}

#[tauri::command]
pub async fn toggle_workspace_plugin(
    app: AppHandle,
    profile_id: String,
    plugin_id: String,
    enabled: bool,
) -> Result<WorkspaceRegistryState, String> {
    let root = data_root_dir(&app)?;
    let mut registry = load_registry_from_root(&root)?;
    let Some(prof) = registry.profiles.iter_mut().find(|p| p.id == profile_id) else {
        return Err(format!("未找到工作空间: {profile_id}"));
    };
    let pid = plugin_id.trim().to_string();
    apply_plugin_toggle_to_profile(prof, &pid, enabled)?;
    prof.updated_at = now_iso();

    let is_active = registry.active_workspace_id == profile_id;
    let saved = save_registry_to_root(&root, &registry)?;
    update_cache(&saved);

    if is_active && !enabled && (pid == PLUGIN_GS_SUITE || pid == PLUGIN_DEVOPS) {
        let sc = app.state::<Sidecar>();
        sc.clear_session().await;
    }
    if is_active && !enabled && (pid == PLUGIN_GS_SUITE || pid == PLUGIN_ATTENDANCE) {
        reset_attendance_runtime_session();
    }

    emit_app_log(
        &app,
        format!(
            "🔌 插件 [{}] 已{}",
            pid,
            if enabled { "启用" } else { "停用" }
        ),
    );
    let _ = app.emit("workspace-changed", &saved);
    Ok(saved)
}

#[tauri::command]
pub fn export_company_pack(
    app: AppHandle,
    profile_id: String,
    include_secrets: Option<bool>,
) -> Result<String, String> {
    let root = data_root_dir(&app)?;
    let settings = load_settings_sync(&app)?;
    let api_cfg = load_api_config_sync(&app).ok();
    export_company_pack_from_root(
        &root,
        &profile_id,
        &settings,
        api_cfg.as_ref(),
        include_secrets.unwrap_or(false),
    )
}

#[tauri::command]
pub async fn import_company_pack(
    app: AppHandle,
    pack_json: String,
    activate: Option<bool>,
) -> Result<WorkspaceRegistryState, String> {
    let root = data_root_dir(&app)?;
    let mut settings = load_settings_sync(&app)?;
    let cur_api = load_api_config_sync(&app).ok();
    let should_activate = activate.unwrap_or(true);

    let (saved_reg, prof, next_api) = import_company_pack_into_root(
        &root,
        &pack_json,
        should_activate,
        &mut settings,
        cur_api.as_ref(),
    )?;

    if should_activate {
        save_settings_sync(&app, &settings)?;
        if let Some(api_cfg) = next_api {
            let _ = save_api_config_file_only(&app, api_cfg);
        }
        let sc = app.state::<Sidecar>();
        sc.clear_session().await;
        if profile_has_plugin(&prof, PLUGIN_DEVOPS) {
            let _ = sc.restart(&app).await;
        }
    }

    update_cache(&saved_reg);
    emit_app_log(
        &app,
        format!("📦 已导入公司配置包「{}」", prof.name),
    );
    let _ = app.emit("workspace-changed", &saved_reg);
    Ok(saved_reg)
}

#[tauri::command]
pub fn list_installed_packs(app: AppHandle) -> Result<Vec<InstalledExternalPack>, String> {
    let root = data_root_dir(&app)?;
    Ok(scan_external_plugins_from_root(&root))
}

#[tauri::command]
pub fn open_plugins_dir(app: AppHandle) -> Result<(), String> {
    let root = data_root_dir(&app)?;
    let dir = external_plugins_dir(&root);
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建插件目录失败: {e}"))?;
    app.opener()
        .open_path(dir.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| format!("打开插件目录失败: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_default_workspaces_and_plugin_gating() {
        let tmp = tempfile::tempdir().unwrap();
        let reg = load_registry_from_root(tmp.path()).unwrap();
        assert_eq!(reg.active_workspace_id, WORKSPACE_ENTERPRISE_ID);
        assert_eq!(reg.profiles.len(), 3);

        let personal = reg
            .profiles
            .iter()
            .find(|p| p.id == WORKSPACE_PERSONAL_ID)
            .unwrap();
        assert!(!profile_has_plugin(personal, PLUGIN_DEVOPS));
        assert!(!profile_has_plugin(personal, PLUGIN_ATTENDANCE));

        let generic = reg
            .profiles
            .iter()
            .find(|p| p.id == WORKSPACE_GENERIC_ID)
            .unwrap();
        assert!(profile_has_plugin(generic, PLUGIN_WORK_LEDGER));
        assert!(profile_has_plugin(generic, PLUGIN_WORK_WEEKLY));
        assert!(!profile_has_plugin(generic, PLUGIN_DEVOPS));
        assert!(!profile_has_plugin(generic, PLUGIN_INSURANCE_POLICY));

        let enterprise = reg
            .profiles
            .iter()
            .find(|p| p.id == WORKSPACE_ENTERPRISE_ID)
            .unwrap();
        assert!(profile_has_plugin(enterprise, PLUGIN_DEVOPS));
        assert!(profile_has_plugin(enterprise, PLUGIN_ATTENDANCE));
        assert!(profile_has_plugin(enterprise, PLUGIN_INSURANCE_POLICY));
    }

    #[test]
    fn test_workspace_switch_isolates_and_restores_company_snapshots() {
        let tmp = tempfile::tempdir().unwrap();
        let mut settings = Settings::default();
        settings.worktime["ip"] = json!("company-a.local:8880");
        settings.worktime["space_id"] = json!("26");
        settings.cookies.push(CookieRec {
            name: "SESSION".into(),
            value: "company-a-secret".into(),
            domain: "company-a.local".into(),
            path: "/".into(),
        });
        let mut api_a = ApiConfig::default();
        api_a.ip = "company-a.local".to_string();
        api_a.space_id = 26;

        // 1. Switch enterprise-default -> generic-work: snapshots company-a and resets active settings
        let (reg1, prof1, next_api1) =
            switch_workspace_in_root(tmp.path(), WORKSPACE_GENERIC_ID, &mut settings, Some(&api_a))
                .unwrap();
        assert_eq!(reg1.active_workspace_id, WORKSPACE_GENERIC_ID);
        assert_eq!(prof1.mode, "generic");
        assert!(settings.cookies.is_empty());
        assert_eq!(settings.worktime["ip"], json!("devops.example.local"));
        assert!(next_api1.is_some());

        // 2. Switch generic-work -> personal (does not overwrite company-a snapshot)
        let (reg2, prof2, _) =
            switch_workspace_in_root(tmp.path(), WORKSPACE_PERSONAL_ID, &mut settings, None)
                .unwrap();
        assert_eq!(reg2.active_workspace_id, WORKSPACE_PERSONAL_ID);
        assert_eq!(prof2.mode, "personal");

        // 3. Switch personal -> enterprise-default: restores company-a IP, spaceId, cookies, and api_config!
        let (reg3, _, restored_api) =
            switch_workspace_in_root(tmp.path(), WORKSPACE_ENTERPRISE_ID, &mut settings, None)
                .unwrap();
        assert_eq!(reg3.active_workspace_id, WORKSPACE_ENTERPRISE_ID);
        assert_eq!(settings.worktime["ip"], json!("company-a.local:8880"));
        assert_eq!(settings.cookies.len(), 1);
        assert_eq!(settings.cookies[0].value, "company-a-secret");
        assert_eq!(restored_api.unwrap().space_id, 26);
    }

    #[test]
    fn test_export_and_import_company_pack_redacts_secrets_by_default() {
        let tmp = tempfile::tempdir().unwrap();
        let mut settings = Settings::default();
        settings.worktime["ip"] = json!("acme.corp:9000");
        settings.worktime["wechat_config"]["webhook_url"] =
            json!("https://qyapi.weixin.qq.com/secret-key");
        settings.worktime["wechat_config"]["sys_id_pass"] = json!("top-secret");
        settings.cookies.push(CookieRec {
            name: "SESSION".into(),
            value: "should-strip".into(),
            domain: "acme.corp".into(),
            path: "/".into(),
        });

        let exported = export_company_pack_from_root(
            tmp.path(),
            WORKSPACE_ENTERPRISE_ID,
            &settings,
            Some(&ApiConfig::default()),
            false,
        )
        .unwrap();
        let parsed: CompanyPackFile = serde_json::from_str(&exported).unwrap();
        assert_eq!(parsed.pack_format, PACK_FORMAT_TAG);
        assert!(!parsed.includes_secrets);
        assert!(parsed.cookies.is_empty());
        assert_eq!(
            parsed.worktime_template.as_ref().unwrap()["wechat_config"]["webhook_url"],
            json!("")
        );
        assert_eq!(
            parsed.worktime_template.as_ref().unwrap()["wechat_config"]["sys_id_pass"],
            json!("")
        );
        assert_eq!(
            parsed.worktime_template.as_ref().unwrap()["ip"],
            json!("acme.corp:9000")
        );

        // Import into a brand-new profile and activate it
        let mut other_settings = Settings::default();
        let (reg, imported_prof, _) = import_company_pack_into_root(
            tmp.path(),
            &exported,
            true,
            &mut other_settings,
            None,
        )
        .unwrap();
        assert!(!imported_prof.builtin);
        assert_ne!(imported_prof.id, WORKSPACE_ENTERPRISE_ID);
        assert_eq!(reg.active_workspace_id, imported_prof.id);
        assert_eq!(other_settings.worktime["ip"], json!("acme.corp:9000"));
        assert!(other_settings.cookies.is_empty());
    }

    #[test]
    fn test_edit_enterprise_default_company_name_and_profile_persists() {
        let tmp = tempfile::tempdir().unwrap();
        let reg = load_registry_from_root(tmp.path()).unwrap();
        let mut enterprise = reg
            .profiles
            .into_iter()
            .find(|p| p.id == WORKSPACE_ENTERPRISE_ID)
            .unwrap();
        enterprise.name = "国寿财险研发台".to_string();
        enterprise.company_name = "中国人寿财产保险".to_string();
        enterprise.nav_group_title = "财险研发".to_string();
        enterprise.work_start_time = "08:45".to_string();
        enterprise.work_end_time = "17:45".to_string();
        enterprise.rd_ratio_target = 0.75;

        let saved = upsert_workspace_in_root(tmp.path(), enterprise).unwrap();
        let reloaded = load_registry_from_root(tmp.path()).unwrap();
        assert_eq!(saved, reloaded);
        let updated = reloaded
            .profiles
            .iter()
            .find(|p| p.id == WORKSPACE_ENTERPRISE_ID)
            .unwrap();
        assert!(updated.builtin);
        assert_eq!(updated.name, "国寿财险研发台");
        assert_eq!(updated.company_name, "中国人寿财产保险");
        assert_eq!(updated.nav_group_title, "财险研发");
        assert_eq!(updated.work_start_time, "08:45");
        assert_eq!(updated.work_end_time, "17:45");
        assert!((updated.rd_ratio_target - 0.75).abs() < 1e-6);
        assert!(profile_has_plugin(updated, PLUGIN_DEVOPS));
        assert!(profile_has_plugin(updated, PLUGIN_ATTENDANCE));
        assert!(profile_has_plugin(updated, PLUGIN_INSURANCE_POLICY));
    }

    #[test]
    fn test_workspace_switch_preserves_attendance_policy_and_tencent_docs_losslessly() {
        let tmp = tempfile::tempdir().unwrap();
        let mut settings = Settings::default();
        settings.worktime["ip"] = json!("9.0.16.159:8880");
        settings.worktime["branch_user_tag"] = json!("meng");
        settings.cookies.push(CookieRec {
            name: "DEVOPS_SID".into(),
            value: "token-company-a".into(),
            domain: "9.0.16.159".into(),
            path: "/".into(),
        });

        // Seed existing company's attendance, policy_tools, and tencent_docs configs
        let mut att_a = AttendanceConfig::default();
        att_a.job_number = 123456;
        att_a.x_token = "att-secret-a".to_string();
        att_a.overtime_hourly_rate = 450.0;
        save_attendance_config_to_root(tmp.path(), &att_a).unwrap();

        let mut pol_a = PolicyToolsConfig::default();
        pol_a.pipeline.policy_no = "POLICY-A-888".to_string();
        save_policy_tools_config_in_root(tmp.path(), pol_a).unwrap();

        let mut td_a = TencentDocsConfig::default();
        td_a.mcp_token = "td-token-a".to_string();
        save_tencent_docs_to_root(tmp.path(), td_a).unwrap();

        // 1. Switch enterprise-default -> generic-work: Company A configs are snapshotted & isolated
        let _ = switch_workspace_in_root(tmp.path(), WORKSPACE_GENERIC_ID, &mut settings, None)
            .unwrap();
        let att_in_generic = load_attendance_config_from_root(tmp.path()).unwrap();
        assert_eq!(att_in_generic.job_number, 0);
        assert!(att_in_generic.x_token.is_empty());
        let td_in_generic = load_tencent_docs_from_root(tmp.path()).unwrap();
        assert!(td_in_generic.mcp_token.is_empty());

        // 2. Switch generic-work -> personal -> enterprise-default
        let _ = switch_workspace_in_root(tmp.path(), WORKSPACE_PERSONAL_ID, &mut settings, None)
            .unwrap();
        let _ = switch_workspace_in_root(tmp.path(), WORKSPACE_ENTERPRISE_ID, &mut settings, None)
            .unwrap();

        // 3. Verify 100% of Company A's original configs are restored!
        assert_eq!(settings.worktime["ip"], json!("9.0.16.159:8880"));
        assert_eq!(settings.worktime["branch_user_tag"], json!("meng"));
        assert_eq!(settings.cookies[0].value, "token-company-a");

        let att_restored = load_attendance_config_from_root(tmp.path()).unwrap();
        assert_eq!(att_restored.job_number, 123456);
        assert_eq!(att_restored.x_token, "att-secret-a");
        assert!((att_restored.overtime_hourly_rate - 450.0).abs() < 1e-6);

        let pol_restored = load_policy_tools_config_from_root(tmp.path()).unwrap();
        assert_eq!(pol_restored.pipeline.policy_no, "POLICY-A-888");

        let td_restored = load_tencent_docs_from_root(tmp.path()).unwrap();
        assert_eq!(td_restored.mcp_token, "td-token-a");
    }

    #[test]
    fn test_schema_v3_migrates_persona_packs_without_breaking_enterprise_plugins() {
        let tmp = tempfile::tempdir().unwrap();
        let mut reg = default_workspace_registry();
        reg.schema_version = 3;
        for p in &mut reg.profiles {
            p.enabled_plugins.retain(|id| !id.starts_with("builtin.pack.persona_"));
        }
        atomic_write_json(&workspaces_registry_path(tmp.path()), &reg).unwrap();

        let loaded = load_registry_from_root(tmp.path()).unwrap();
        assert_eq!(loaded.schema_version, 5);
        let ent = loaded.profiles.iter().find(|p| p.id == WORKSPACE_ENTERPRISE_ID).unwrap();
        assert!(profile_has_plugin(ent, PLUGIN_GS_SUITE));
        assert!(profile_has_plugin(ent, PLUGIN_DEVOPS));
        assert!(profile_has_plugin(ent, PLUGIN_ATTENDANCE));
        assert!(profile_has_plugin(ent, PLUGIN_PERSONA_ACCOUNTING));
        assert!(profile_has_plugin(ent, PLUGIN_PERSONA_DESIGNER));
        assert!(profile_has_plugin(ent, PLUGIN_PERSONA_TEACHER));
        assert!(profile_has_plugin(ent, PLUGIN_PERSONA_OPS));
        assert!(profile_has_plugin(ent, PLUGIN_PERSONA_HR));

        let generic = loaded.profiles.iter().find(|p| p.id == WORKSPACE_GENERIC_ID).unwrap();
        assert!(!profile_has_plugin(generic, PLUGIN_GS_SUITE));
        assert!(!profile_has_plugin(generic, PLUGIN_DEVOPS));
        assert!(!profile_has_plugin(generic, PLUGIN_ATTENDANCE));

        let personal = loaded.profiles.iter().find(|p| p.id == WORKSPACE_PERSONAL_ID).unwrap();
        assert!(personal.enabled_plugins.is_empty());
    }

    #[test]
    fn test_gs_suite_master_toggle_and_subplugin_gating() {
        let mut reg = default_workspace_registry();
        let ent = reg
            .profiles
            .iter_mut()
            .find(|p| p.id == WORKSPACE_ENTERPRISE_ID)
            .unwrap();

        // Default GS enterprise workspace has GS suite + all 5 sub-plugins enabled
        assert!(profile_has_plugin(ent, PLUGIN_GS_SUITE));
        for sub in GS_SUB_PLUGINS {
            assert!(profile_has_plugin(ent, sub));
        }

        // Disabling GS master switch disables ALL 5 GS sub-plugins while preserving universal plugins
        apply_plugin_toggle_to_profile(ent, PLUGIN_GS_SUITE, false).unwrap();
        assert!(!profile_has_plugin(ent, PLUGIN_GS_SUITE));
        for sub in GS_SUB_PLUGINS {
            assert!(!profile_has_plugin(ent, sub));
        }
        assert!(profile_has_plugin(ent, PLUGIN_WORK_LEDGER));
        assert!(profile_has_plugin(ent, PLUGIN_WORK_WEEKLY));
        assert!(profile_has_plugin(ent, PLUGIN_CONNECTORS));

        // Enabling a single GS sub-plugin auto-enables GS master switch
        apply_plugin_toggle_to_profile(ent, PLUGIN_ATTENDANCE, true).unwrap();
        assert!(profile_has_plugin(ent, PLUGIN_GS_SUITE));
        assert!(profile_has_plugin(ent, PLUGIN_ATTENDANCE));
        assert!(!profile_has_plugin(ent, PLUGIN_DEVOPS));

        // Disabling the last remaining GS sub-plugin auto-disables GS master switch
        apply_plugin_toggle_to_profile(ent, PLUGIN_ATTENDANCE, false).unwrap();
        assert!(!profile_has_plugin(ent, PLUGIN_GS_SUITE));
        assert!(!profile_has_plugin(ent, PLUGIN_ATTENDANCE));

        // Re-enabling GS master switch brings back all 5 GS sub-plugins at once
        apply_plugin_toggle_to_profile(ent, PLUGIN_GS_SUITE, true).unwrap();
        assert!(profile_has_plugin(ent, PLUGIN_GS_SUITE));
        for sub in GS_SUB_PLUGINS {
            assert!(profile_has_plugin(ent, sub));
        }
    }

    #[test]
    fn test_schema_v4_migrates_to_v5_gs_suite_for_legacy_user_only() {
        let tmp = tempfile::tempdir().unwrap();
        let mut reg = default_workspace_registry();
        reg.schema_version = 4;
        for p in &mut reg.profiles {
            p.enabled_plugins.retain(|id| id != PLUGIN_GS_SUITE);
        }
        atomic_write_json(&workspaces_registry_path(tmp.path()), &reg).unwrap();

        let loaded = load_registry_from_root(tmp.path()).unwrap();
        assert_eq!(loaded.schema_version, 5);
        let ent = loaded.profiles.iter().find(|p| p.id == WORKSPACE_ENTERPRISE_ID).unwrap();
        assert!(profile_has_plugin(ent, PLUGIN_GS_SUITE));
        assert!(profile_has_plugin(ent, PLUGIN_DEVOPS));
        assert!(profile_has_plugin(ent, PLUGIN_ATTENDANCE));
        assert!(profile_has_plugin(ent, PLUGIN_INSURANCE_POLICY));
        assert!(profile_has_plugin(ent, PLUGIN_WECHAT_NOTIFY));
        assert!(profile_has_plugin(ent, PLUGIN_TENCENT_DOCS));

        let generic = loaded.profiles.iter().find(|p| p.id == WORKSPACE_GENERIC_ID).unwrap();
        assert!(!profile_has_plugin(generic, PLUGIN_GS_SUITE));
        assert!(!profile_has_plugin(generic, PLUGIN_DEVOPS));
    }
}
