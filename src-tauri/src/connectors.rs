use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tauri::AppHandle;
use tokio::io::AsyncWriteExt;
use uuid::Uuid;

use crate::focus_timeline::build_daily_summary_from_root;
use crate::settings::data_root_dir;
use crate::store::{atomic_write_json, now_iso, today_ymd};
use crate::workspaces::{
    active_profile, external_plugins_dir, load_registry_from_root, workspace_profile_dir,
    WORKSPACE_ENTERPRISE_ID,
};

const MAX_RESPONSE_BYTES: usize = 2 * 1024 * 1024;
const MAX_SCRIPT_OUTPUT_BYTES: usize = 256 * 1024;

fn default_method() -> String {
    "GET".to_string()
}

fn default_auth_type() -> String {
    "none".to_string()
}

fn default_timeout_secs() -> u64 {
    15
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ConnectorField {
    pub key: String,
    pub label: String,
    #[serde(default)]
    pub default_value: String,
    #[serde(default)]
    pub placeholder: String,
    #[serde(default)]
    pub secret: bool,
    #[serde(default)]
    pub multiline: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ConnectorHeader {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ConnectorDefinition {
    #[serde(default)]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub category: String, // "通知推送" | "研发协同" | "办公/ERP" | "自定义接口"
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_method")]
    pub method: String,
    pub url: String,
    #[serde(default = "default_auth_type")]
    pub auth_type: String, // "none" | "bearer" | "api_key_header" | "basic"
    #[serde(default)]
    pub auth_header: String,
    #[serde(default)]
    pub auth_token: String,
    #[serde(default)]
    pub headers: Vec<ConnectorHeader>,
    #[serde(default)]
    pub body_template: String,
    #[serde(default)]
    pub response_extract_path: String,
    #[serde(default)]
    pub item_title_field: String,
    #[serde(default)]
    pub item_subtitle_field: String,
    #[serde(default)]
    pub item_url_field: String,
    #[serde(default)]
    pub fields: Vec<ConnectorField>,
    #[serde(default = "default_timeout_secs")]
    pub timeout_secs: u64,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectorsStatePayload {
    pub workspace_id: String,
    pub connectors: Vec<ConnectorDefinition>,
    pub presets: Vec<ConnectorDefinition>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ExtractedConnectorItem {
    pub title: String,
    pub subtitle: String,
    pub url: String,
    pub raw: Value,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectorExecutionResult {
    pub ok: bool,
    pub status: u16,
    pub latency_ms: u64,
    pub resolved_url: String,
    pub raw_body: String,
    pub pretty_json: Option<String>,
    pub extracted_json: Option<String>,
    pub extracted_items: Vec<ExtractedConnectorItem>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalScriptRunResult {
    pub ok: bool,
    pub exit_code: i32,
    pub duration_ms: u64,
    pub stdout: String,
    pub stderr: String,
    pub parsed_json: Option<Value>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseUpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_url: String,
    pub download_url: Option<String>,
    pub asset_name: Option<String>,
    pub platform_os: String,
    pub platform_arch: String,
    pub published_at: String,
    pub notes: String,
}

fn connectors_path_for_workspace(root: &Path, workspace_id: &str) -> PathBuf {
    workspace_profile_dir(root, workspace_id).join("connectors.json")
}

fn active_workspace_id_in_root(root: &Path) -> (String, String) {
    if let Ok(reg) = load_registry_from_root(root) {
        if let Some(p) = active_profile(&reg) {
            return (p.id.clone(), p.name.clone());
        }
    }
    (
        WORKSPACE_ENTERPRISE_ID.to_string(),
        "默认工作空间".to_string(),
    )
}

pub fn builtin_connector_presets() -> Vec<ConnectorDefinition> {
    vec![
        ConnectorDefinition {
            id: "preset-feishu-bot".into(),
            name: "飞书群机器人 · 一键推日报/通知".into(),
            category: "通知推送".into(),
            description: "跨行业通用：填入飞书自定义机器人 Webhook Token，支持 {{work_report}} 自动发送今日汇总日报。".into(),
            method: "POST".into(),
            url: "https://open.feishu.cn/open-apis/bot/v2/hook/{{webhook_token}}".into(),
            auth_type: "none".into(),
            auth_header: String::new(),
            auth_token: String::new(),
            headers: vec![ConnectorHeader {
                key: "Content-Type".into(),
                value: "application/json".into(),
            }],
            body_template: "{\n  \"msg_type\": \"text\",\n  \"content\": {\n    \"text\": \"{{message}}\"\n  }\n}".into(),
            response_extract_path: "$".into(),
            item_title_field: String::new(),
            item_subtitle_field: String::new(),
            item_url_field: String::new(),
            fields: vec![
                ConnectorField {
                    key: "webhook_token".into(),
                    label: "飞书 Webhook Token".into(),
                    default_value: String::new(),
                    placeholder: "例如：xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx".into(),
                    secret: true,
                    multiline: false,
                },
                ConnectorField {
                    key: "message".into(),
                    label: "推送内容（支持 {{work_report}} / {{full_review}}）".into(),
                    default_value: "{{work_report}}".into(),
                    placeholder: "默认自动拉取今日纯工作日报".into(),
                    secret: false,
                    multiline: true,
                },
            ],
            timeout_secs: 15,
            created_at: String::new(),
            updated_at: String::new(),
        },
        ConnectorDefinition {
            id: "preset-dingtalk-bot".into(),
            name: "钉钉群机器人 · 一键推日报/通知".into(),
            category: "通知推送".into(),
            description: "适用于任意使用钉钉的公司团队：通过自定义机器人发送 Markdown 工作日报或项目播报。".into(),
            method: "POST".into(),
            url: "https://oapi.dingtalk.com/robot/send?access_token={{access_token}}".into(),
            auth_type: "none".into(),
            auth_header: String::new(),
            auth_token: String::new(),
            headers: vec![ConnectorHeader {
                key: "Content-Type".into(),
                value: "application/json".into(),
            }],
            body_template: "{\n  \"msgtype\": \"markdown\",\n  \"markdown\": {\n    \"title\": \"工作日报 {{today}}\",\n    \"text\": \"{{message}}\"\n  }\n}".into(),
            response_extract_path: "$".into(),
            item_title_field: String::new(),
            item_subtitle_field: String::new(),
            item_url_field: String::new(),
            fields: vec![
                ConnectorField {
                    key: "access_token".into(),
                    label: "钉钉 access_token".into(),
                    default_value: String::new(),
                    placeholder: "粘贴钉钉机器人 access_token".into(),
                    secret: true,
                    multiline: false,
                },
                ConnectorField {
                    key: "message".into(),
                    label: "Markdown 推送正文".into(),
                    default_value: "{{work_report}}".into(),
                    placeholder: "支持 {{work_report}} / {{today}}".into(),
                    secret: false,
                    multiline: true,
                },
            ],
            timeout_secs: 15,
            created_at: String::new(),
            updated_at: String::new(),
        },
        ConnectorDefinition {
            id: "preset-wecom-bot".into(),
            name: "企业微信群机器人 · 通用 Markdown 推送".into(),
            category: "通知推送".into(),
            description: "跨公司通用企微群机器人，无需内网配置，一键推送工作日报或提醒。".into(),
            method: "POST".into(),
            url: "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key={{bot_key}}".into(),
            auth_type: "none".into(),
            auth_header: String::new(),
            auth_token: String::new(),
            headers: vec![ConnectorHeader {
                key: "Content-Type".into(),
                value: "application/json".into(),
            }],
            body_template: "{\n  \"msgtype\": \"markdown\",\n  \"markdown\": {\n    \"content\": \"{{message}}\"\n  }\n}".into(),
            response_extract_path: "$".into(),
            item_title_field: String::new(),
            item_subtitle_field: String::new(),
            item_url_field: String::new(),
            fields: vec![
                ConnectorField {
                    key: "bot_key".into(),
                    label: "企微机器人 key".into(),
                    default_value: String::new(),
                    placeholder: "Webhook URL 中 key= 后面的部分".into(),
                    secret: true,
                    multiline: false,
                },
                ConnectorField {
                    key: "message".into(),
                    label: "推送正文".into(),
                    default_value: "{{work_report}}".into(),
                    placeholder: "支持 {{work_report}}".into(),
                    secret: false,
                    multiline: true,
                },
            ],
            timeout_secs: 15,
            created_at: String::new(),
            updated_at: String::new(),
        },
        ConnectorDefinition {
            id: "preset-github-issues".into(),
            name: "GitHub 仓库 Issues / PR 拉取".into(),
            category: "研发协同".into(),
            description: "查询指定 GitHub 仓库的开放 Issues，支持一键转为 LifeWork 今日待办。".into(),
            method: "GET".into(),
            url: "https://api.github.com/repos/{{owner}}/{{repo}}/issues?state=open&per_page=15".into(),
            auth_type: "bearer".into(),
            auth_header: "Authorization".into(),
            auth_token: String::new(),
            headers: vec![
                ConnectorHeader {
                    key: "Accept".into(),
                    value: "application/vnd.github+json".into(),
                },
                ConnectorHeader {
                    key: "User-Agent".into(),
                    value: "LifeWork-Connector".into(),
                },
            ],
            body_template: String::new(),
            response_extract_path: "$".into(),
            item_title_field: "title".into(),
            item_subtitle_field: "state".into(),
            item_url_field: "html_url".into(),
            fields: vec![
                ConnectorField {
                    key: "owner".into(),
                    label: "仓库所有者 (owner)".into(),
                    default_value: "wmsir".into(),
                    placeholder: "GitHub 用户名或组织名".into(),
                    secret: false,
                    multiline: false,
                },
                ConnectorField {
                    key: "repo".into(),
                    label: "仓库名 (repo)".into(),
                    default_value: "worklife-public".into(),
                    placeholder: "仓库名称".into(),
                    secret: false,
                    multiline: false,
                },
            ],
            timeout_secs: 15,
            created_at: String::new(),
            updated_at: String::new(),
        },
        ConnectorDefinition {
            id: "preset-gitlab-mrs".into(),
            name: "GitLab 我的待处理 Merge Requests".into(),
            category: "研发协同".into(),
            description: "适配任意自建或官方 GitLab：拉取指派给我的开放 MR 并可一键导入待办。".into(),
            method: "GET".into(),
            url: "{{gitlab_base}}/api/v4/merge_requests?state=opened&scope=assigned_to_me&per_page=20".into(),
            auth_type: "api_key_header".into(),
            auth_header: "PRIVATE-TOKEN".into(),
            auth_token: String::new(),
            headers: Vec::new(),
            body_template: String::new(),
            response_extract_path: "$".into(),
            item_title_field: "title".into(),
            item_subtitle_field: "source_branch".into(),
            item_url_field: "web_url".into(),
            fields: vec![ConnectorField {
                key: "gitlab_base".into(),
                label: "GitLab 域名".into(),
                default_value: "https://gitlab.com".into(),
                placeholder: "如：https://git.your-company.com".into(),
                secret: false,
                multiline: false,
            }],
            timeout_secs: 15,
            created_at: String::new(),
            updated_at: String::new(),
        },
        ConnectorDefinition {
            id: "preset-jira-issues".into(),
            name: "Jira 个人待办工单查询 (JQL)".into(),
            category: "研发协同".into(),
            description: "拉取 Jira 指派给当前用户的未完成工单（提取 $.issues），支持一键导入今日行动清单。".into(),
            method: "GET".into(),
            url: "{{jira_base}}/rest/api/2/search?jql=assignee=currentUser()%20AND%20resolution=Unresolved&maxResults=20".into(),
            auth_type: "bearer".into(),
            auth_header: "Authorization".into(),
            auth_token: String::new(),
            headers: vec![ConnectorHeader {
                key: "Accept".into(),
                value: "application/json".into(),
            }],
            body_template: String::new(),
            response_extract_path: "$.issues".into(),
            item_title_field: "fields.summary".into(),
            item_subtitle_field: "key".into(),
            item_url_field: "self".into(),
            fields: vec![ConnectorField {
                key: "jira_base".into(),
                label: "Jira 地址".into(),
                default_value: "https://jira.your-company.com".into(),
                placeholder: "填入企业 Jira 基础地址".into(),
                secret: false,
                multiline: false,
            }],
            timeout_secs: 15,
            created_at: String::new(),
            updated_at: String::new(),
        },
        ConnectorDefinition {
            id: "preset-generic-rest".into(),
            name: "通用企业 REST / ERP / OA 接口查询".into(),
            category: "办公/ERP".into(),
            description: "面向全行业（财务/运营/电商/外贸/行政）：零代码配置任意企业 JSON 接口与 JSONPath 数据提取。".into(),
            method: "GET".into(),
            url: "{{endpoint_url}}".into(),
            auth_type: "bearer".into(),
            auth_header: "Authorization".into(),
            auth_token: String::new(),
            headers: vec![ConnectorHeader {
                key: "Accept".into(),
                value: "application/json".into(),
            }],
            body_template: String::new(),
            response_extract_path: "$.data".into(),
            item_title_field: "name".into(),
            item_subtitle_field: "status".into(),
            item_url_field: "url".into(),
            fields: vec![ConnectorField {
                key: "endpoint_url".into(),
                label: "目标接口地址".into(),
                default_value: "https://httpbin.org/json".into(),
                placeholder: "https://api.your-company.com/v1/items".into(),
                secret: false,
                multiline: false,
            }],
            timeout_secs: 15,
            created_at: String::new(),
            updated_at: String::new(),
        },
    ]
}

pub fn load_connectors_in_root(
    root: &Path,
    workspace_id: &str,
) -> Result<Vec<ConnectorDefinition>, String> {
    let path = connectors_path_for_workspace(root, workspace_id);
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = std::fs::read_to_string(&path).map_err(|e| format!("读取连接器配置失败: {e}"))?;
    let list: Vec<ConnectorDefinition> =
        serde_json::from_str(&raw).map_err(|e| format!("解析连接器配置失败: {e}"))?;
    Ok(list)
}

pub fn save_connectors_in_root(
    root: &Path,
    workspace_id: &str,
    connectors: &[ConnectorDefinition],
) -> Result<(), String> {
    let path = connectors_path_for_workspace(root, workspace_id);
    let owned = connectors.to_vec();
    atomic_write_json(&path, &owned)
}

pub fn upsert_connector_in_root(
    root: &Path,
    workspace_id: &str,
    mut def: ConnectorDefinition,
) -> Result<Vec<ConnectorDefinition>, String> {
    let name = def.name.trim().to_string();
    let url = def.url.trim().to_string();
    if name.is_empty() {
        return Err("连接器名称不能为空".to_string());
    }
    if url.is_empty() {
        return Err("请求 URL 不能为空".to_string());
    }
    def.name = name;
    def.url = url;
    def.method = def.method.trim().to_ascii_uppercase();
    if !matches!(
        def.method.as_str(),
        "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
    ) {
        def.method = "GET".to_string();
    }
    def.timeout_secs = def.timeout_secs.clamp(3, 60);
    if def.category.trim().is_empty() {
        def.category = "自定义接口".to_string();
    }
    let now = now_iso();
    let mut list = load_connectors_in_root(root, workspace_id)?;
    if def.id.trim().is_empty() {
        def.id = format!("conn-{}", &Uuid::new_v4().to_string()[..8]);
        def.created_at = now.clone();
        def.updated_at = now;
        list.insert(0, def);
    } else if let Some(existing) = list.iter_mut().find(|c| c.id == def.id) {
        def.created_at = existing.created_at.clone();
        def.updated_at = now;
        *existing = def;
    } else {
        def.created_at = now.clone();
        def.updated_at = now;
        list.insert(0, def);
    }
    save_connectors_in_root(root, workspace_id, &list)?;
    Ok(list)
}

pub fn delete_connector_in_root(
    root: &Path,
    workspace_id: &str,
    id: &str,
) -> Result<Vec<ConnectorDefinition>, String> {
    let mut list = load_connectors_in_root(root, workspace_id)?;
    list.retain(|c| c.id != id);
    save_connectors_in_root(root, workspace_id, &list)?;
    Ok(list)
}

/// Pure-Rust Base64 encoder (RFC 4648) for Basic Auth headers.
fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((n >> 6) & 63) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(n & 63) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn json_escape_inner(s: &str) -> String {
    let encoded = serde_json::to_string(s).unwrap_or_else(|_| "\"\"".to_string());
    if encoded.len() >= 2 {
        encoded[1..encoded.len() - 1].to_string()
    } else {
        String::new()
    }
}

fn interpolate_template(template: &str, vars: &HashMap<String, String>, json_safe: bool) -> String {
    let mut out = template.to_string();
    // Run up to 2 passes so field defaults referencing {{work_report}} / {{today}} resolve too!
    for _ in 0..2 {
        let mut changed = false;
        for (k, v) in vars {
            let token = format!("{{{{{k}}}}}");
            if out.contains(&token) {
                let replacement = if json_safe {
                    json_escape_inner(v)
                } else {
                    v.clone()
                };
                out = out.replace(&token, &replacement);
                changed = true;
            }
        }
        if !changed {
            break;
        }
    }
    out
}

/// Lightweight JSONPath / dot-path extractor supporting `$`, `$.a.b`, `items[0].title`, `items[*].name`.
pub fn extract_json_path(val: &Value, path: &str) -> Option<Value> {
    let trimmed = path.trim();
    if trimmed.is_empty() || trimmed == "$" {
        return Some(val.clone());
    }
    let clean = trimmed
        .strip_prefix("$.")
        .or_else(|| trimmed.strip_prefix('$'))
        .unwrap_or(trimmed)
        .trim_start_matches('.');
    if clean.is_empty() {
        return Some(val.clone());
    }
    let segments: Vec<&str> = clean.split('.').filter(|s| !s.is_empty()).collect();
    extract_segments(val, &segments)
}

fn extract_segments(cur: &Value, segs: &[&str]) -> Option<Value> {
    if segs.is_empty() {
        return Some(cur.clone());
    }
    let head = segs[0];
    let rest = &segs[1..];

    if let Some(br_pos) = head.find('[') {
        let key = &head[..br_pos];
        let idx_part = head[br_pos + 1..].trim_end_matches(']');
        let target = if key.is_empty() {
            cur
        } else {
            cur.get(key)?
        };
        let arr = target.as_array()?;
        if idx_part == "*" {
            let mut projected = Vec::new();
            for elem in arr {
                if let Some(v) = extract_segments(elem, rest) {
                    projected.push(v);
                }
            }
            return Some(Value::Array(projected));
        }
        let idx: usize = idx_part.parse().ok()?;
        let elem = arr.get(idx)?;
        return extract_segments(elem, rest);
    }

    let next = cur.get(head)?;
    extract_segments(next, rest)
}

fn value_to_display_string(val: &Value) -> String {
    match val {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        other => other.to_string(),
    }
}

fn map_extracted_items(
    extracted: &Value,
    title_field: &str,
    subtitle_field: &str,
    url_field: &str,
) -> Vec<ExtractedConnectorItem> {
    let Some(arr) = extracted.as_array() else {
        return Vec::new();
    };
    let tf = title_field.trim();
    let sf = subtitle_field.trim();
    let uf = url_field.trim();
    let mut items = Vec::new();
    for elem in arr.iter().take(100) {
        let title = if !tf.is_empty() {
            extract_json_path(elem, tf)
                .map(|v| value_to_display_string(&v))
                .unwrap_or_default()
        } else if let Some(s) = elem.as_str() {
            s.to_string()
        } else {
            elem.get("title")
                .or_else(|| elem.get("name"))
                .or_else(|| elem.get("summary"))
                .or_else(|| elem.get("id"))
                .map(value_to_display_string)
                .unwrap_or_else(|| elem.to_string().chars().take(80).collect())
        };
        if title.trim().is_empty() {
            continue;
        }
        let subtitle = if !sf.is_empty() {
            extract_json_path(elem, sf)
                .map(|v| value_to_display_string(&v))
                .unwrap_or_default()
        } else {
            String::new()
        };
        let url = if !uf.is_empty() {
            extract_json_path(elem, uf)
                .map(|v| value_to_display_string(&v))
                .unwrap_or_default()
        } else {
            String::new()
        };
        items.push(ExtractedConnectorItem {
            title,
            subtitle,
            url,
            raw: elem.clone(),
        });
    }
    items
}

pub async fn execute_connector_in_root(
    root: &Path,
    def: &ConnectorDefinition,
    field_values: &HashMap<String, String>,
) -> Result<ConnectorExecutionResult, String> {
    let (_, ws_name) = active_workspace_id_in_root(root);
    let today = today_ymd();
    let mut vars: HashMap<String, String> = HashMap::new();
    vars.insert("today".to_string(), today.clone());
    vars.insert("now".to_string(), now_iso());
    vars.insert("workspace_name".to_string(), ws_name);

    for f in &def.fields {
        let v = field_values
            .get(&f.key)
            .cloned()
            .unwrap_or_else(|| f.default_value.clone());
        vars.insert(f.key.clone(), v);
    }
    for (k, v) in field_values {
        vars.insert(k.clone(), v.clone());
    }

    // Lazily compute today's work_report / full_review only if referenced!
    let combined_check = format!(
        "{} {} {}",
        def.url,
        def.body_template,
        vars.values().cloned().collect::<Vec<_>>().join(" ")
    );
    if combined_check.contains("{{work_report}}") || combined_check.contains("{{full_review}}") {
        if let Ok(summary) = build_daily_summary_from_root(root, &today) {
            vars.insert("work_report".to_string(), summary.work_report_md);
            vars.insert("full_review".to_string(), summary.full_review_md);
        } else {
            vars.insert("work_report".to_string(), format!("今日工作日报 ({today})"));
            vars.insert("full_review".to_string(), format!("今日完整复盘 ({today})"));
        }
    }

    let resolved_url = interpolate_template(&def.url, &vars, false).trim().to_string();
    if !(resolved_url.starts_with("http://") || resolved_url.starts_with("https://")) {
        return Err(format!("无效请求地址（仅支持 http:// 或 https://）：{resolved_url}"));
    }

    let is_local = resolved_url.contains("://127.0.0.1")
        || resolved_url.contains("://localhost")
        || resolved_url.contains("://[::1]");
    let mut client_builder = reqwest::Client::builder()
        .timeout(Duration::from_secs(def.timeout_secs.clamp(3, 60)));
    if is_local {
        client_builder = client_builder.no_proxy();
    }
    let client = client_builder
        .build()
        .map_err(|e| format!("初始化 HTTP 客户端失败: {e}"))?;

    let method = reqwest::Method::from_bytes(def.method.trim().to_ascii_uppercase().as_bytes())
        .unwrap_or(reqwest::Method::GET);

    let mut req = client.request(method.clone(), &resolved_url);

    // Custom headers
    let mut has_content_type = false;
    for h in &def.headers {
        let k = h.key.trim();
        if k.is_empty() {
            continue;
        }
        if k.eq_ignore_ascii_case("content-type") {
            has_content_type = true;
        }
        let v = interpolate_template(&h.value, &vars, false);
        req = req.header(k, v);
    }

    // Auth strategy
    let resolved_token = interpolate_template(&def.auth_token, &vars, false).trim().to_string();
    if !resolved_token.is_empty() {
        match def.auth_type.trim() {
            "bearer" => {
                req = req.header("Authorization", format!("Bearer {resolved_token}"));
            }
            "basic" => {
                let encoded = base64_encode(resolved_token.as_bytes());
                req = req.header("Authorization", format!("Basic {encoded}"));
            }
            "api_key_header" => {
                let hdr = if def.auth_header.trim().is_empty() {
                    "X-API-Key"
                } else {
                    def.auth_header.trim()
                };
                req = req.header(hdr, resolved_token);
            }
            _ => {}
        }
    }

    if !def.body_template.trim().is_empty() && method != reqwest::Method::GET {
        let trimmed_tpl = def.body_template.trim();
        let looks_json = trimmed_tpl.starts_with('{') || trimmed_tpl.starts_with('[');
        let body = interpolate_template(&def.body_template, &vars, looks_json);
        if looks_json && !has_content_type {
            req = req.header("Content-Type", "application/json");
        }
        req = req.body(body);
    }

    let t0 = Instant::now();
    let resp = match req.send().await {
        Ok(r) => r,
        Err(e) => {
            return Ok(ConnectorExecutionResult {
                ok: false,
                status: 0,
                latency_ms: t0.elapsed().as_millis() as u64,
                resolved_url,
                raw_body: String::new(),
                pretty_json: None,
                extracted_json: None,
                extracted_items: Vec::new(),
                error: Some(format!("网络请求失败: {e}")),
            });
        }
    };

    let status = resp.status().as_u16();
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("读取响应体失败: {e}"))?;
    let latency_ms = t0.elapsed().as_millis() as u64;
    let capped = if bytes.len() > MAX_RESPONSE_BYTES {
        &bytes[..MAX_RESPONSE_BYTES]
    } else {
        &bytes[..]
    };
    let raw_body = String::from_utf8_lossy(capped).to_string();

    let mut pretty_json = None;
    let mut extracted_json = None;
    let mut extracted_items = Vec::new();

    if let Ok(parsed) = serde_json::from_str::<Value>(&raw_body) {
        pretty_json = serde_json::to_string_pretty(&parsed).ok();
        let extracted = extract_json_path(&parsed, &def.response_extract_path)
            .unwrap_or_else(|| parsed.clone());
        extracted_json = serde_json::to_string_pretty(&extracted).ok();
        extracted_items = map_extracted_items(
            &extracted,
            &def.item_title_field,
            &def.item_subtitle_field,
            &def.item_url_field,
        );
    }

    Ok(ConnectorExecutionResult {
        ok: (200..300).contains(&status),
        status,
        latency_ms,
        resolved_url,
        raw_body,
        pretty_json,
        extracted_json,
        extracted_items,
        error: if (200..300).contains(&status) {
            None
        } else {
            Some(format!("HTTP 状态码 {status}"))
        },
    })
}

/// Validates that `file_path` resolves strictly inside `<root>/.lifework/plugins/`.
pub fn ensure_path_inside_plugins_dir(root: &Path, file_path: &str) -> Result<PathBuf, String> {
    let plugins_dir = external_plugins_dir(root);
    std::fs::create_dir_all(&plugins_dir).map_err(|e| format!("创建插件目录失败: {e}"))?;
    let canon_dir = std::fs::canonicalize(&plugins_dir)
        .map_err(|e| format!("解析插件目录路径失败: {e}"))?;
    let canon_file =
        std::fs::canonicalize(file_path).map_err(|e| format!("找不到插件文件 {file_path}: {e}"))?;
    if !canon_file.starts_with(&canon_dir) {
        return Err("安全拦截：仅允许执行 .lifework/plugins/ 目录内的插件文件".to_string());
    }
    Ok(canon_file)
}

pub fn scaffold_sample_plugins_in_root(root: &Path) -> Result<Vec<String>, String> {
    let dir = external_plugins_dir(root);
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建插件目录失败: {e}"))?;

    let mut created = Vec::new();

    let script_sample_path = dir.join("sample-hello.lwplugin.json");
    #[cfg(target_os = "windows")]
    let script_manifest = json!({
        "id": "sample-hello-script",
        "name": "示例本地脚本插件（环境体检）",
        "version": "1.0.0",
        "type": "script",
        "description": "演示如何通过 JSON-RPC / 标准输出接入自定义 PowerShell/Python/Node 自动化脚本。",
        "command": "powershell",
        "args": [
            "-NoProfile",
            "-Command",
            "Write-Output ('{\"status\":\"ok\",\"today\":\"' + $env:LIFEWORK_TODAY + '\",\"dataRoot\":\"' + ($env:LIFEWORK_DATA_ROOT -replace '\\\\','/') + '\",\"message\":\"LifeWork L3 外部脚本运行时就绪！\"}')"
        ],
        "timeoutSecs": 10
    });
    #[cfg(not(target_os = "windows"))]
    let script_manifest = json!({
        "id": "sample-hello-script",
        "name": "示例本地脚本插件（环境体检）",
        "version": "1.0.0",
        "type": "script",
        "description": "演示如何通过标准输出 JSON 接入自定义 Shell/Python/Node 自动化脚本（macOS / Linux 原生支持）。",
        "command": "sh",
        "args": [
            "-c",
            "printf '{\"status\":\"ok\",\"today\":\"%s\",\"dataRoot\":\"%s\",\"message\":\"LifeWork L3 外部脚本运行时就绪！\"}\\n' \"$LIFEWORK_TODAY\" \"$LIFEWORK_DATA_ROOT\""
        ],
        "timeoutSecs": 10
    });
    atomic_write_json(&script_sample_path, &script_manifest)?;
    created.push(script_sample_path.to_string_lossy().to_string());

    let xy_sample_path = dir.join("fwpt-tools.xyplugin.json");
    let xy_manifest = json!({
        "id": "fwpt-tools-xy",
        "name": "FWPT 71合1在线工具箱（.xyplugin 兼容示例）",
        "version": "1.0.0",
        "type": "xyplugin-web",
        "description": "兼容 fwpt.cn .xyplugin.json 清单格式：一键在浏览器中启动外部 Web 工具面板。",
        "url": "https://fwpt.cn/tools"
    });
    atomic_write_json(&xy_sample_path, &xy_manifest)?;
    created.push(xy_sample_path.to_string_lossy().to_string());

    Ok(created)
}

pub async fn run_external_script_in_root(
    root: &Path,
    file_path: &str,
    input_json: &str,
) -> Result<ExternalScriptRunResult, String> {
    let canon = ensure_path_inside_plugins_dir(root, file_path)?;
    let raw = std::fs::read_to_string(&canon).map_err(|e| format!("读取插件清单失败: {e}"))?;
    let val: Value =
        serde_json::from_str(&raw).map_err(|e| format!("解析插件清单 JSON 失败: {e}"))?;

    let cmd_str = val
        .get("command")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "该插件清单未配置 command 执行命令".to_string())?;

    let args: Vec<String> = val
        .get("args")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|x| x.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    let timeout_secs = val
        .get("timeoutSecs")
        .and_then(|v| v.as_u64())
        .unwrap_or(15)
        .clamp(2, 30);

    let plugin_dir = canon.parent().unwrap_or(root);
    let mut cmd = tokio::process::Command::new(cmd_str);
    cmd.args(&args)
        .current_dir(plugin_dir)
        .env("LIFEWORK_DATA_ROOT", root.to_string_lossy().to_string())
        .env("LIFEWORK_TODAY", today_ymd())
        .env("LIFEWORK_PLUGIN_DIR", plugin_dir.to_string_lossy().to_string())
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());

    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }

    let t0 = Instant::now();
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("启动脚本命令 '{cmd_str}' 失败: {e}"))?;

    if let Some(mut stdin) = child.stdin.take() {
        if !input_json.is_empty() {
            let _ = stdin.write_all(input_json.as_bytes()).await;
        }
        let _ = stdin.shutdown().await;
    }

    let output = match tokio::time::timeout(Duration::from_secs(timeout_secs), child.wait_with_output()).await {
        Ok(Ok(out)) => out,
        Ok(Err(e)) => {
            return Ok(ExternalScriptRunResult {
                ok: false,
                exit_code: -1,
                duration_ms: t0.elapsed().as_millis() as u64,
                stdout: String::new(),
                stderr: String::new(),
                parsed_json: None,
                error: Some(format!("等待脚本输出失败: {e}")),
            });
        }
        Err(_) => {
            return Ok(ExternalScriptRunResult {
                ok: false,
                exit_code: -1,
                duration_ms: t0.elapsed().as_millis() as u64,
                stdout: String::new(),
                stderr: String::new(),
                parsed_json: None,
                error: Some(format!("脚本执行超时（上限 {timeout_secs} 秒）")),
            });
        }
    };

    let duration_ms = t0.elapsed().as_millis() as u64;
    let out_bytes = if output.stdout.len() > MAX_SCRIPT_OUTPUT_BYTES {
        &output.stdout[..MAX_SCRIPT_OUTPUT_BYTES]
    } else {
        &output.stdout[..]
    };
    let err_bytes = if output.stderr.len() > MAX_SCRIPT_OUTPUT_BYTES {
        &output.stderr[..MAX_SCRIPT_OUTPUT_BYTES]
    } else {
        &output.stderr[..]
    };
    let stdout = String::from_utf8_lossy(out_bytes).trim().to_string();
    let stderr = String::from_utf8_lossy(err_bytes).trim().to_string();
    let parsed_json = serde_json::from_str::<Value>(&stdout).ok();
    let exit_code = output.status.code().unwrap_or(-1);

    Ok(ExternalScriptRunResult {
        ok: output.status.success(),
        exit_code,
        duration_ms,
        stdout,
        stderr,
        parsed_json,
        error: if output.status.success() {
            None
        } else {
            Some(format!("脚本退出码 {exit_code}"))
        },
    })
}

pub fn parse_semver_tuple(raw: &str) -> (u32, u32, u32) {
    let clean = raw.trim().trim_start_matches(['v', 'V']);
    let core = clean.split(['-', '+']).next().unwrap_or(clean);
    let mut parts = core.split('.');
    let major = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let minor = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let patch = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    (major, minor, patch)
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    parse_semver_tuple(latest) > parse_semver_tuple(current)
}

pub fn select_release_asset_for_platform(
    assets: &[Value],
    os: &str,
    arch: &str,
) -> Option<(String, String)> {
    let find_matching = |pred: &dyn Fn(&str) -> bool| -> Option<(String, String)> {
        assets.iter().find_map(|a| {
            let name = a.get("name")?.as_str()?;
            let url = a.get("browser_download_url")?.as_str()?;
            if pred(&name.to_ascii_lowercase()) {
                Some((name.to_string(), url.to_string()))
            } else {
                None
            }
        })
    };

    match os {
        "windows" => find_matching(&|n| n.ends_with(".exe"))
            .or_else(|| find_matching(&|n| n.ends_with(".msi"))),
        "macos" => {
            if arch == "aarch64" {
                find_matching(&|n| {
                    n.ends_with(".dmg") && (n.contains("aarch64") || n.contains("arm64"))
                })
                .or_else(|| find_matching(&|n| n.ends_with(".dmg")))
            } else {
                find_matching(&|n| {
                    n.ends_with(".dmg") && (n.contains("x64") || n.contains("x86_64"))
                })
                .or_else(|| find_matching(&|n| n.ends_with(".dmg")))
            }
        }
        "linux" => find_matching(&|n| n.ends_with(".appimage"))
            .or_else(|| find_matching(&|n| n.ends_with(".deb")))
            .or_else(|| find_matching(&|n| n.ends_with(".rpm"))),
        _ => find_matching(&|n| n.contains("harmony") && n.ends_with(".zip"))
            .or_else(|| find_matching(&|n| !n.ends_with(".txt"))),
    }
}

// ---------- Tauri Commands ----------

#[tauri::command]
pub fn list_connectors(app: AppHandle) -> Result<ConnectorsStatePayload, String> {
    let root = data_root_dir(&app)?;
    let (ws_id, _) = active_workspace_id_in_root(&root);
    let connectors = load_connectors_in_root(&root, &ws_id)?;
    Ok(ConnectorsStatePayload {
        workspace_id: ws_id,
        connectors,
        presets: builtin_connector_presets(),
    })
}

#[tauri::command]
pub fn upsert_connector(
    app: AppHandle,
    connector: ConnectorDefinition,
) -> Result<ConnectorsStatePayload, String> {
    let root = data_root_dir(&app)?;
    let (ws_id, _) = active_workspace_id_in_root(&root);
    let connectors = upsert_connector_in_root(&root, &ws_id, connector)?;
    Ok(ConnectorsStatePayload {
        workspace_id: ws_id,
        connectors,
        presets: builtin_connector_presets(),
    })
}

#[tauri::command]
pub fn delete_connector(app: AppHandle, id: String) -> Result<ConnectorsStatePayload, String> {
    let root = data_root_dir(&app)?;
    let (ws_id, _) = active_workspace_id_in_root(&root);
    let connectors = delete_connector_in_root(&root, &ws_id, &id)?;
    Ok(ConnectorsStatePayload {
        workspace_id: ws_id,
        connectors,
        presets: builtin_connector_presets(),
    })
}

#[tauri::command]
pub async fn execute_connector(
    app: AppHandle,
    connector: ConnectorDefinition,
    field_values: HashMap<String, String>,
) -> Result<ConnectorExecutionResult, String> {
    let root = data_root_dir(&app)?;
    execute_connector_in_root(&root, &connector, &field_values).await
}

#[tauri::command]
pub fn scaffold_sample_external_plugins(app: AppHandle) -> Result<Vec<String>, String> {
    let root = data_root_dir(&app)?;
    scaffold_sample_plugins_in_root(&root)
}

#[tauri::command]
pub async fn run_external_plugin_script(
    app: AppHandle,
    file_path: String,
    input_json: Option<String>,
) -> Result<ExternalScriptRunResult, String> {
    let root = data_root_dir(&app)?;
    run_external_script_in_root(&root, &file_path, input_json.as_deref().unwrap_or("{}")).await
}

#[tauri::command]
pub fn launch_external_plugin_web(app: AppHandle, file_path: String) -> Result<String, String> {
    let root = data_root_dir(&app)?;
    let canon = ensure_path_inside_plugins_dir(&root, &file_path)?;
    let raw = std::fs::read_to_string(&canon).map_err(|e| format!("读取插件清单失败: {e}"))?;
    let val: Value =
        serde_json::from_str(&raw).map_err(|e| format!("解析插件清单失败: {e}"))?;

    if let Some(url) = val.get("url").and_then(|v| v.as_str()).map(str::trim) {
        if url.starts_with("http://") || url.starts_with("https://") {
            tauri_plugin_opener::open_url(url, None::<&str>)
                .map_err(|e| format!("打开插件网页失败: {e}"))?;
            return Ok(url.to_string());
        }
    }

    if let Some(entry) = val.get("entry").and_then(|v| v.as_str()).map(str::trim) {
        let base = canon.parent().unwrap_or(&root);
        let entry_path = base.join(entry);
        let canon_entry = ensure_path_inside_plugins_dir(
            &root,
            &entry_path.to_string_lossy(),
        )?;
        let target = canon_entry.to_string_lossy().to_string();
        tauri_plugin_opener::open_path(&target, None::<&str>)
            .map_err(|e| format!("打开本地插件页面失败: {e}"))?;
        return Ok(target);
    }

    Err("该插件未配置可启动的 url 或本地 entry 页面".to_string())
}

#[tauri::command]
pub fn read_external_pack_content(app: AppHandle, file_path: String) -> Result<String, String> {
    let root = data_root_dir(&app)?;
    let canon = ensure_path_inside_plugins_dir(&root, &file_path)?;
    std::fs::read_to_string(&canon).map_err(|e| format!("读取配置包失败: {e}"))
}

#[tauri::command]
pub async fn check_latest_release() -> Result<ReleaseUpdateInfo, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| format!("初始化网络客户端失败: {e}"))?;

    let resp = client
        .get("https://api.github.com/repos/wmsir/worklife-public/releases/latest")
        .header("User-Agent", format!("LifeWork/{current}"))
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("检查更新失败（请确认网络可访问 GitHub）: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("GitHub API 返回状态码 {}", resp.status().as_u16()));
    }

    let val: Value = resp
        .json()
        .await
        .map_err(|e| format!("解析版本信息失败: {e}"))?;

    let tag = val
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or(&current)
        .to_string();
    let release_url = val
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or("https://github.com/wmsir/worklife-public/releases")
        .to_string();
    let published_at = val
        .get("published_at")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let notes = val
        .get("body")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .chars()
        .take(600)
        .collect();
    let (asset_name, download_url) = val
        .get("assets")
        .and_then(|a| a.as_array())
        .and_then(|arr| {
            select_release_asset_for_platform(arr, std::env::consts::OS, std::env::consts::ARCH)
        })
        .map(|(n, u)| (Some(n), Some(u)))
        .unwrap_or((None, None));

    let latest_clean = tag.trim_start_matches(['v', 'V']).to_string();
    let has_update = is_newer_version(&current, &latest_clean);

    Ok(ReleaseUpdateInfo {
        current_version: current,
        latest_version: latest_clean,
        has_update,
        release_url,
        download_url,
        asset_name,
        platform_os: std::env::consts::OS.to_string(),
        platform_arch: std::env::consts::ARCH.to_string(),
        published_at,
        notes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    #[test]
    fn test_jsonpath_dot_index_and_wildcard_extraction() {
        let doc = json!({
            "code": 0,
            "data": {
                "issues": [
                    { "key": "PROJ-1", "fields": { "summary": "需求评审" } },
                    { "key": "PROJ-2", "fields": { "summary": "联调发布" } }
                ]
            }
        });
        assert_eq!(extract_json_path(&doc, "$.code"), Some(json!(0)));
        assert_eq!(
            extract_json_path(&doc, "$.data.issues[1].fields.summary"),
            Some(json!("联调发布"))
        );
        assert_eq!(
            extract_json_path(&doc, "$.data.issues[*].key"),
            Some(json!(["PROJ-1", "PROJ-2"]))
        );
    }

    #[test]
    fn test_semver_compare_for_update_checker() {
        assert!(is_newer_version("0.5.0", "0.6.0"));
        assert!(is_newer_version("0.6.0", "v1.0.0"));
        assert!(!is_newer_version("0.6.0", "0.6.0"));
        assert!(!is_newer_version("0.6.1", "0.6.0"));
    }

    #[test]
    fn test_select_release_asset_for_each_platform() {
        let assets = vec![
            json!({ "name": "SHA256SUMS.txt", "browser_download_url": "https://ex/sums" }),
            json!({ "name": "LifeWork.exe", "browser_download_url": "https://ex/win" }),
            json!({ "name": "LifeWork_0.8.0_aarch64.dmg", "browser_download_url": "https://ex/mac-arm" }),
            json!({ "name": "LifeWork_0.8.0_x64.dmg", "browser_download_url": "https://ex/mac-x64" }),
            json!({ "name": "LifeWork_0.8.0_amd64.AppImage", "browser_download_url": "https://ex/linux-appimage" }),
            json!({ "name": "LifeWork_0.8.0_amd64.deb", "browser_download_url": "https://ex/linux-deb" }),
            json!({ "name": "LifeWork-0.8.0-harmonyos-next-project.zip", "browser_download_url": "https://ex/harmony" }),
        ];

        assert_eq!(
            select_release_asset_for_platform(&assets, "windows", "x86_64"),
            Some(("LifeWork.exe".into(), "https://ex/win".into()))
        );
        assert_eq!(
            select_release_asset_for_platform(&assets, "macos", "aarch64"),
            Some(("LifeWork_0.8.0_aarch64.dmg".into(), "https://ex/mac-arm".into()))
        );
        assert_eq!(
            select_release_asset_for_platform(&assets, "macos", "x86_64"),
            Some(("LifeWork_0.8.0_x64.dmg".into(), "https://ex/mac-x64".into()))
        );
        assert_eq!(
            select_release_asset_for_platform(&assets, "linux", "x86_64"),
            Some(("LifeWork_0.8.0_amd64.AppImage".into(), "https://ex/linux-appimage".into()))
        );
        assert_eq!(
            select_release_asset_for_platform(&assets, "harmonyos", "aarch64"),
            Some((
                "LifeWork-0.8.0-harmonyos-next-project.zip".into(),
                "https://ex/harmony".into()
            ))
        );
    }

    #[test]
    fn test_external_plugin_scaffold_and_path_traversal_guard() {
        let tmp = TempDir::new().unwrap();
        let files = scaffold_sample_plugins_in_root(tmp.path()).unwrap();
        assert_eq!(files.len(), 2);
        for f in &files {
            assert!(ensure_path_inside_plugins_dir(tmp.path(), f).is_ok());
        }
        // Outside plugins dir must be blocked!
        let outside = tmp.path().join("secret.txt");
        std::fs::write(&outside, "secret").unwrap();
        assert!(
            ensure_path_inside_plugins_dir(tmp.path(), &outside.to_string_lossy()).is_err()
        );
    }

    #[test]
    fn test_connector_template_interpolation_and_live_http_mock() {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        rt.block_on(async {
        let tmp = TempDir::new().unwrap();
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();

        let server = tokio::spawn(async move {
            let (mut sock, _) = listener.accept().await.unwrap();
            let mut req_bytes = Vec::new();
            let mut chunk = [0u8; 2048];
            let mut header_end = None;
            let mut content_len = 0usize;
            loop {
                let n = sock.read(&mut chunk).await.unwrap();
                if n == 0 {
                    break;
                }
                req_bytes.extend_from_slice(&chunk[..n]);
                if header_end.is_none() {
                    if let Some(pos) = req_bytes.windows(4).position(|w| w == b"\r\n\r\n") {
                        header_end = Some(pos + 4);
                        let hdr_str = String::from_utf8_lossy(&req_bytes[..pos]);
                        for line in hdr_str.lines() {
                            if let Some((k, v)) = line.split_once(':') {
                                if k.trim().eq_ignore_ascii_case("content-length") {
                                    content_len = v.trim().parse::<usize>().unwrap_or(0);
                                }
                            }
                        }
                    }
                }
                if let Some(end) = header_end {
                    if req_bytes.len() >= end + content_len {
                        break;
                    }
                }
            }
            let req_text = String::from_utf8_lossy(&req_bytes).to_string();
            assert!(
                req_text.contains("POST /hook/tok-123"),
                "unexpected request: {req_text}"
            );
            assert!(
                req_text
                    .to_ascii_lowercase()
                    .contains("authorization: bearer secret-xyz"),
                "missing bearer auth in request: {req_text}"
            );
            let body = r#"{"ok":true,"items":[{"name":"客户签约跟进","status":"进行中","link":"https://fwpt.cn"}]}"#;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            sock.write_all(resp.as_bytes()).await.unwrap();
            let _ = sock.shutdown().await;
        });

        let def = ConnectorDefinition {
            id: "c1".into(),
            name: "测试连接器".into(),
            category: "办公/ERP".into(),
            description: String::new(),
            method: "POST".into(),
            url: format!("http://{addr}/hook/{{{{token}}}}"),
            auth_type: "bearer".into(),
            auth_header: String::new(),
            auth_token: "secret-xyz".into(),
            headers: vec![],
            body_template: "{\"msg\":\"{{note}}\"}".into(),
            response_extract_path: "$.items".into(),
            item_title_field: "name".into(),
            item_subtitle_field: "status".into(),
            item_url_field: "link".into(),
            fields: vec![],
            timeout_secs: 10,
            created_at: String::new(),
            updated_at: String::new(),
        };

        let mut vals = HashMap::new();
        vals.insert("token".into(), "tok-123".into());
        vals.insert("note".into(), "第一行\n第二行\"引号\"".into());

        let res = execute_connector_in_root(tmp.path(), &def, &vals)
            .await
            .unwrap();
        server.await.unwrap();

        assert!(res.ok);
        assert_eq!(res.status, 200);
        assert_eq!(res.extracted_items.len(), 1);
        assert_eq!(res.extracted_items[0].title, "客户签约跟进");
        assert_eq!(res.extracted_items[0].subtitle, "进行中");
        assert_eq!(res.extracted_items[0].url, "https://fwpt.cn");
        });
    }
}
