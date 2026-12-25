use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;
use uuid::Uuid;

use crate::settings::data_root_dir;
use crate::store::{atomic_write_json, meta_dir, FILE_LOCK};

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct KeyValueEntry {
    #[serde(default = "default_true")]
    pub on: bool,
    #[serde(default)]
    pub key: String,
    #[serde(default)]
    pub value: String,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PolicyHttpRequest {
    #[serde(default = "default_method_post")]
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub params: Vec<KeyValueEntry>,
    #[serde(default)]
    pub headers: Vec<KeyValueEntry>,
    #[serde(default = "default_body_raw")]
    pub body_type: String,
    #[serde(default)]
    pub raw_body: String,
    #[serde(default)]
    pub form_data: Vec<KeyValueEntry>,
    #[serde(default)]
    pub urlencoded: Vec<KeyValueEntry>,
    #[serde(default)]
    pub binary_file_path: Option<String>,
    #[serde(default)]
    pub binary_base64: Option<String>,
    #[serde(default = "default_preview_timeout_ms")]
    pub timeout_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PolicyHttpResponse {
    pub status: u16,
    pub status_text: String,
    pub ok: bool,
    pub elapsed_ms: u64,
    pub content_type: String,
    pub size_bytes: usize,
    pub headers: Vec<(String, String)>,
    pub body_text: String,
    pub is_pdf: bool,
    pub pdf_source: String,
    pub pdf_base64: Option<String>,
    pub pdf_bytes_len: usize,
    pub extracted_policy_no: Option<String>,
}

fn default_method_post() -> String {
    "POST".to_string()
}

fn default_body_raw() -> String {
    "raw".to_string()
}

fn default_preview_timeout_ms() -> u64 {
    30_000
}

fn default_pipeline_timeout_sec() -> u64 {
    5
}

fn default_preview_preset() -> String {
    "guarantee".to_string()
}

fn default_preview_url() -> String {
    "http://9.23.28.27:8080/policycenter/service/platform/docking/dowloadElectronicsGuarantee"
        .to_string()
}

fn default_preview_raw_sub_label() -> String {
    "Text".to_string()
}

fn default_preview_raw_body() -> String {
    "{\n    \"loginName\": \"220204199100000011\",\n    \"policyNo\": \"6618072026110106000222\",\n    \"businessType\": \"1\",\n    \"newFlag\": \"1\",\n    \"guaranteFlag\": true,\n    \"jointBusinessCode\": \"PXT\"\n}".to_string()
}

fn default_preview_headers() -> Vec<KeyValueEntry> {
    vec![
        KeyValueEntry {
            on: true,
            key: "Content-Type".to_string(),
            value: "text/plain".to_string(),
        },
        KeyValueEntry {
            on: true,
            key: "Cookie".to_string(),
            value: "route=1d156d4aed6bcb565a99826f7a1b5c37".to_string(),
        },
        KeyValueEntry {
            on: true,
            key: "Accept".to_string(),
            value: "application/json, */*".to_string(),
        },
    ]
}

fn default_kv_row() -> Vec<KeyValueEntry> {
    vec![KeyValueEntry {
        on: true,
        key: String::new(),
        value: String::new(),
    }]
}

fn default_file_prefix() -> String {
    "电子保函".to_string()
}

fn default_pipeline_base_url() -> String {
    "http://9.23.28.27:8080".to_string()
}

fn default_pipeline_policy_no() -> String {
    "6618072026610302000068".to_string()
}

fn default_pipeline_kind() -> String {
    "NPT-06-18070001-YYDS10895829520384-baoji".to_string()
}

fn default_pipeline_joint() -> String {
    "SSC".to_string()
}

fn default_pipeline_login_name() -> String {
    "220204199100000011".to_string()
}

fn default_pipeline_action_type() -> String {
    "1".to_string()
}

fn default_pipeline_business_type() -> String {
    "2".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PolicyPreviewPresetDraft {
    #[serde(default = "default_method_post")]
    pub method: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub params: Vec<KeyValueEntry>,
    #[serde(default = "default_preview_headers")]
    pub headers: Vec<KeyValueEntry>,
    #[serde(default = "default_body_raw")]
    pub body_type: String,
    #[serde(default = "default_preview_raw_sub_label")]
    pub raw_sub_label: String,
    #[serde(default)]
    pub raw_body: String,
    #[serde(default = "default_kv_row")]
    pub form_data: Vec<KeyValueEntry>,
    #[serde(default = "default_kv_row")]
    pub urlencoded: Vec<KeyValueEntry>,
    #[serde(default)]
    pub graphql_body: String,
    #[serde(default)]
    pub file_prefix: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PolicyPreviewState {
    #[serde(default = "default_preview_preset")]
    pub preset: String,
    #[serde(default = "default_method_post")]
    pub method: String,
    #[serde(default = "default_preview_url")]
    pub url: String,
    #[serde(default)]
    pub params: Vec<KeyValueEntry>,
    #[serde(default = "default_preview_headers")]
    pub headers: Vec<KeyValueEntry>,
    #[serde(default = "default_body_raw")]
    pub body_type: String,
    #[serde(default = "default_preview_raw_sub_label")]
    pub raw_sub_label: String,
    #[serde(default = "default_preview_raw_body")]
    pub raw_body: String,
    #[serde(default = "default_kv_row")]
    pub form_data: Vec<KeyValueEntry>,
    #[serde(default = "default_kv_row")]
    pub urlencoded: Vec<KeyValueEntry>,
    #[serde(default)]
    pub graphql_body: String,
    #[serde(default = "default_preview_timeout_ms")]
    pub timeout_ms: u64,
    #[serde(default = "default_file_prefix")]
    pub file_prefix: String,
    #[serde(default = "default_true")]
    pub auto_download: bool,
    #[serde(default = "default_true")]
    pub auto_switch: bool,
    #[serde(default)]
    pub preset_drafts: HashMap<String, PolicyPreviewPresetDraft>,
}

impl Default for PolicyPreviewState {
    fn default() -> Self {
        Self {
            preset: default_preview_preset(),
            method: default_method_post(),
            url: default_preview_url(),
            params: Vec::new(),
            headers: default_preview_headers(),
            body_type: default_body_raw(),
            raw_sub_label: default_preview_raw_sub_label(),
            raw_body: default_preview_raw_body(),
            form_data: default_kv_row(),
            urlencoded: default_kv_row(),
            graphql_body: String::new(),
            timeout_ms: default_preview_timeout_ms(),
            file_prefix: default_file_prefix(),
            auto_download: true,
            auto_switch: true,
            preset_drafts: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PolicyPipelineState {
    #[serde(default = "default_pipeline_base_url")]
    pub base_url: String,
    #[serde(default = "default_pipeline_policy_no")]
    pub policy_no: String,
    #[serde(default = "default_pipeline_kind")]
    pub kind: String,
    #[serde(default = "default_pipeline_joint")]
    pub joint_business_code: String,
    #[serde(default = "default_pipeline_login_name")]
    pub login_name: String,
    #[serde(default = "default_pipeline_action_type")]
    pub action_type: String,
    #[serde(default = "default_pipeline_business_type")]
    pub business_type: String,
    #[serde(default = "default_pipeline_timeout_sec")]
    pub timeout_sec: u64,
    #[serde(default = "default_true")]
    pub enable_step1: bool,
    #[serde(default = "default_true")]
    pub enable_step2: bool,
    #[serde(default = "default_true")]
    pub enable_step3: bool,
}

impl Default for PolicyPipelineState {
    fn default() -> Self {
        Self {
            base_url: default_pipeline_base_url(),
            policy_no: default_pipeline_policy_no(),
            kind: default_pipeline_kind(),
            joint_business_code: default_pipeline_joint(),
            login_name: default_pipeline_login_name(),
            action_type: default_pipeline_action_type(),
            business_type: default_pipeline_business_type(),
            timeout_sec: default_pipeline_timeout_sec(),
            enable_step1: true,
            enable_step2: true,
            enable_step3: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PolicyHistoryItem {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub source: String, // "preview" | "pipeline"
    #[serde(default)]
    pub policy_no: String,
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub joint_business_code: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub saved_at: String,
    #[serde(default)]
    pub ok: bool,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PolicyToolsConfig {
    #[serde(default)]
    pub preview: PolicyPreviewState,
    #[serde(default)]
    pub pipeline: PolicyPipelineState,
    #[serde(default)]
    pub history: Vec<PolicyHistoryItem>,
}

const B64_TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn base64_encode(input: &[u8]) -> String {
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = chunk.get(1).copied().unwrap_or(0) as usize;
        let b2 = chunk.get(2).copied().unwrap_or(0) as usize;
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(B64_TABLE[(triple >> 18) & 0x3F] as char);
        out.push(B64_TABLE[(triple >> 12) & 0x3F] as char);
        if chunk.len() > 1 {
            out.push(B64_TABLE[(triple >> 6) & 0x3F] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(B64_TABLE[triple & 0x3F] as char);
        } else {
            out.push('=');
        }
    }
    out
}

pub fn base64_decode(raw: &str) -> Result<Vec<u8>, String> {
    let stripped = raw
        .trim()
        .strip_prefix("data:application/pdf;base64,")
        .or_else(|| raw.trim().strip_prefix("data:application/octet-stream;base64,"))
        .unwrap_or(raw.trim());

    let mut clean = Vec::with_capacity(stripped.len());
    for b in stripped.bytes() {
        if b.is_ascii_whitespace() {
            continue;
        }
        let mapped = match b {
            b'-' => b'+',
            b'_' => b'/',
            _ => b,
        };
        clean.push(mapped);
    }

    if clean.is_empty() {
        return Ok(Vec::new());
    }
    while clean.len() % 4 != 0 {
        clean.push(b'=');
    }

    let mut out = Vec::with_capacity((clean.len() / 4) * 3);
    for chunk in clean.chunks_exact(4) {
        let mut vals = [0u8; 4];
        let mut pad = 0usize;
        for (idx, &ch) in chunk.iter().enumerate() {
            if ch == b'=' {
                pad += 1;
                vals[idx] = 0;
            } else {
                vals[idx] = match ch {
                    b'A'..=b'Z' => ch - b'A',
                    b'a'..=b'z' => ch - b'a' + 26,
                    b'0'..=b'9' => ch - b'0' + 52,
                    b'+' => 62,
                    b'/' => 63,
                    _ => return Err(format!("Base64 包含非法字符: {}", ch as char)),
                };
            }
        }
        if pad > 2 {
            return Err("Base64 填充格式不合法".to_string());
        }
        let triple = ((vals[0] as u32) << 18)
            | ((vals[1] as u32) << 12)
            | ((vals[2] as u32) << 6)
            | (vals[3] as u32);
        out.push(((triple >> 16) & 0xFF) as u8);
        if pad < 2 {
            out.push(((triple >> 8) & 0xFF) as u8);
        }
        if pad == 0 {
            out.push((triple & 0xFF) as u8);
        }
    }
    Ok(out)
}

pub fn policy_tools_config_path(root: &Path) -> PathBuf {
    meta_dir(root).join("policy_tools_config.json")
}

pub fn policy_pdf_dir(root: &Path) -> PathBuf {
    root.join("工作").join("保单预览")
}

pub fn sanitize_pdf_filename(raw: &str) -> String {
    let trimmed = raw.trim().replace("..", "");
    let cleaned: String = trimmed
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            _ if c.is_control() => '-',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim_matches(['.', ' ']).to_string();
    if trimmed.is_empty() {
        return "policy.pdf".to_string();
    }
    if trimmed.to_ascii_lowercase().ends_with(".pdf") {
        trimmed
    } else {
        format!("{trimmed}.pdf")
    }
}

fn normalize_policy_tools_config(mut cfg: PolicyToolsConfig) -> PolicyToolsConfig {
    cfg.preview.timeout_ms = cfg.preview.timeout_ms.clamp(1000, 120_000);
    cfg.pipeline.timeout_sec = cfg.pipeline.timeout_sec.clamp(1, 120);
    if cfg.history.len() > 20 {
        cfg.history.truncate(20);
    }
    cfg
}

pub fn load_policy_tools_config_from_root(root: &Path) -> Result<PolicyToolsConfig, String> {
    let path = policy_tools_config_path(root);
    let _guard = FILE_LOCK.lock().map_err(|e| format!("文件锁异常: {e}"))?;
    if !path.exists() {
        return Ok(PolicyToolsConfig::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("读取保单工具配置失败: {e}"))?;
    let parsed: PolicyToolsConfig =
        serde_json::from_str(&raw).map_err(|e| format!("解析保单工具配置失败: {e}"))?;
    Ok(normalize_policy_tools_config(parsed))
}

pub fn save_policy_tools_config_in_root(
    root: &Path,
    cfg: PolicyToolsConfig,
) -> Result<PolicyToolsConfig, String> {
    let normalized = normalize_policy_tools_config(cfg);
    atomic_write_json(&policy_tools_config_path(root), &normalized)?;
    Ok(normalized)
}

fn atomic_write_bytes(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let _guard = FILE_LOCK.lock().map_err(|e| format!("文件锁异常: {e}"))?;
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("创建目录失败 {}: {e}", parent.display()))?;
        }
    }
    let tmp = PathBuf::from(format!("{}.tmp-{}", path.to_string_lossy(), Uuid::new_v4()));
    fs::write(&tmp, bytes).map_err(|e| format!("写入临时文件失败 {}: {e}", tmp.display()))?;
    let mut last_err = None;
    for attempt in 0..3 {
        match fs::rename(&tmp, path) {
            Ok(()) => return Ok(()),
            Err(e) => {
                if attempt < 2 && e.kind() == std::io::ErrorKind::PermissionDenied {
                    std::thread::sleep(Duration::from_millis(20));
                    last_err = Some(e);
                    continue;
                }
                last_err = Some(e);
                break;
            }
        }
    }
    let _ = fs::remove_file(&tmp);
    Err(format!(
        "原子重命名失败 {}: {}",
        path.display(),
        last_err.map(|e| e.to_string()).unwrap_or_default()
    ))
}

pub fn save_policy_pdf_file_in_root(
    root: &Path,
    filename: &str,
    pdf_base64: &str,
    target_path: Option<&str>,
) -> Result<String, String> {
    let bytes = base64_decode(pdf_base64)?;
    if bytes.is_empty() {
        return Err("PDF 数据为空，无法保存".to_string());
    }
    let out_path = if let Some(raw) = target_path.map(str::trim).filter(|s| !s.is_empty()) {
        let mut pb = PathBuf::from(raw);
        let has_pdf = pb
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("pdf"))
            .unwrap_or(false);
        if !has_pdf {
            let new_name = match pb.file_name().and_then(|n| n.to_str()) {
                Some(name) if !name.is_empty() => format!("{name}.pdf"),
                _ => sanitize_pdf_filename(filename),
            };
            pb.set_file_name(new_name);
        }
        pb
    } else {
        policy_pdf_dir(root).join(sanitize_pdf_filename(filename))
    };

    atomic_write_bytes(&out_path, &bytes)?;
    Ok(out_path.to_string_lossy().to_string())
}

fn extract_json_string_recursive(val: &Value, keys: &[&str], depth: usize) -> Option<String> {
    if depth > 8 {
        return None;
    }
    match val {
        Value::Object(map) => {
            for k in keys {
                if let Some(s) = map.get(*k).and_then(|v| v.as_str()) {
                    let t = s.trim();
                    if !t.is_empty() {
                        return Some(t.to_string());
                    }
                }
            }
            for v in map.values() {
                if v.is_object() || v.is_array() {
                    if let Some(hit) = extract_json_string_recursive(v, keys, depth + 1) {
                        return Some(hit);
                    }
                }
            }
            None
        }
        Value::Array(arr) => {
            for item in arr {
                if let Some(hit) = extract_json_string_recursive(item, keys, depth + 1) {
                    return Some(hit);
                }
            }
            None
        }
        _ => None,
    }
}

fn find_pdf_base64_value_recursive(val: &Value, depth: usize) -> Option<String> {
    if depth > 8 {
        return None;
    }
    match val {
        Value::Object(map) => {
            for v in map.values() {
                if let Some(s) = v.as_str() {
                    let t = s.trim();
                    if t.len() >= 24
                        && (t.starts_with("JVBERi0")
                            || t.to_ascii_lowercase()
                                .starts_with("data:application/pdf;base64,"))
                    {
                        return Some(t.to_string());
                    }
                }
            }
            for v in map.values() {
                if v.is_object() || v.is_array() {
                    if let Some(hit) = find_pdf_base64_value_recursive(v, depth + 1) {
                        return Some(hit);
                    }
                }
            }
            None
        }
        Value::Array(arr) => {
            for item in arr {
                if let Some(hit) = find_pdf_base64_value_recursive(item, depth + 1) {
                    return Some(hit);
                }
            }
            None
        }
        _ => None,
    }
}

fn extract_json_string(val: &Value, keys: &[&str]) -> Option<String> {
    extract_json_string_recursive(val, keys, 0)
}

fn extract_pdf_base64_from_text(body_text: &str) -> (Option<String>, Option<String>) {
    const PDF_KEYS: &[&str] = &[
        "base64FileData",
        "fileData",
        "pdfBase64",
        "fileBase64",
        "pdfData",
        "elecPolicyData",
        "guaranteeData",
        "policyFileData",
        "fileContent",
        "base64",
        "content",
        "pdf",
        "data",
    ];
    const POLICY_KEYS: &[&str] = &[
        "policyNo",
        "policyno",
        "policy_no",
        "businessNo",
        "guaranteeNo",
    ];

    let trimmed = body_text.trim_start_matches('\u{feff}').trim();
    if let Ok(parsed) = serde_json::from_str::<Value>(trimmed) {
        let pno = extract_json_string(&parsed, POLICY_KEYS);
        let b64 = extract_json_string(&parsed, PDF_KEYS)
            .or_else(|| find_pdf_base64_value_recursive(&parsed, 0));
        return (pno, b64);
    }

    // Fallback for responses with unescaped newlines inside base64FileData or surrounding noise
    for key in PDF_KEYS {
        let needle = format!("\"{key}\"");
        if let Some(pos) = trimmed.find(&needle) {
            let after_key = &trimmed[pos + needle.len()..];
            if let Some(colon) = after_key.find(':') {
                let after_colon = after_key[colon + 1..].trim_start();
                if let Some(rest) = after_colon.strip_prefix('"') {
                    if let Some(end_quote) = rest.find('"') {
                        let candidate = rest[..end_quote].trim();
                        if candidate.len() >= 16 {
                            return (None, Some(candidate.replace("\\/", "/")));
                        }
                    }
                }
            }
        }
    }

    (None, None)
}

pub async fn execute_policy_http_request(req: PolicyHttpRequest) -> Result<PolicyHttpResponse, String> {
    let raw_url = req.url.trim();
    if !(raw_url.starts_with("http://") || raw_url.starts_with("https://")) {
        return Err("请求地址必须以 http:// 或 https:// 开头".to_string());
    }
    let mut parsed_url =
        reqwest::Url::parse(raw_url).map_err(|e| format!("请求地址格式有误: {e}"))?;

    let active_params: Vec<(String, String)> = req
        .params
        .iter()
        .filter(|p| p.on && !p.key.trim().is_empty())
        .map(|p| (p.key.trim().to_string(), p.value.clone()))
        .collect();
    if !active_params.is_empty() {
        let mut qp = parsed_url.query_pairs_mut();
        for (k, v) in &active_params {
            qp.append_pair(k, v);
        }
    }

    let method = match req.method.trim().to_ascii_uppercase().as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "PUT" => reqwest::Method::PUT,
        "PATCH" => reqwest::Method::PATCH,
        "DELETE" => reqwest::Method::DELETE,
        other => return Err(format!("不支持的 HTTP 方法: {other}")),
    };

    let timeout_ms = req.timeout_ms.clamp(1000, 120_000);
    let client = reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_millis(timeout_ms))
        .danger_accept_invalid_certs(true)
        .build()
        .map_err(|e| format!("初始化 HTTP 客户端失败: {e}"))?;

    let body_type = req.body_type.trim().to_ascii_lowercase();
    let mut builder = client.request(method.clone(), parsed_url);

    for h in &req.headers {
        if !h.on {
            continue;
        }
        let key = h.key.trim();
        if key.is_empty() {
            continue;
        }
        if body_type == "form-data" && key.eq_ignore_ascii_case("content-type") {
            continue;
        }
        builder = builder.header(key, h.value.as_str());
    }

    if method != reqwest::Method::GET {
        match body_type.as_str() {
            "none" => {}
            "form-data" => {
                let mut form = reqwest::multipart::Form::new();
                for row in &req.form_data {
                    if row.on && !row.key.trim().is_empty() {
                        form = form.text(row.key.trim().to_string(), row.value.clone());
                    }
                }
                builder = builder.multipart(form);
            }
            "urlencoded" => {
                let pairs: Vec<(String, String)> = req
                    .urlencoded
                    .iter()
                    .filter(|r| r.on && !r.key.trim().is_empty())
                    .map(|r| (r.key.trim().to_string(), r.value.clone()))
                    .collect();
                builder = builder.form(&pairs);
            }
            "binary" => {
                let bytes = if let Some(path) = req
                    .binary_file_path
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    fs::read(path).map_err(|e| format!("读取上传文件失败 ({path}): {e}"))?
                } else if let Some(b64) = req
                    .binary_base64
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    base64_decode(b64)?
                } else {
                    Vec::new()
                };
                builder = builder.body(bytes);
            }
            "raw" | "graphql" | "" => {
                builder = builder.body(req.raw_body.clone());
            }
            other => return Err(format!("不支持的 Body 类型: {other}")),
        }
    }

    let t0 = Instant::now();
    let resp = builder.send().await.map_err(|e| {
        if e.is_timeout() {
            format!("请求超时 (>{timeout_ms}ms)")
        } else {
            format!("请求失败: {e}")
        }
    })?;
    let elapsed_ms = t0.elapsed().as_millis() as u64;
    let status = resp.status().as_u16();
    let status_text = resp.status().canonical_reason().unwrap_or("").to_string();
    let ok = resp.status().is_success();
    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    let mut resp_headers = Vec::with_capacity(resp.headers().len());
    for (k, v) in resp.headers() {
        resp_headers.push((
            k.as_str().to_string(),
            v.to_str().unwrap_or("<binary>").to_string(),
        ));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("读取响应体失败: {e}"))?;
    let size_bytes = bytes.len();

    let is_raw_pdf = content_type.to_ascii_lowercase().contains("application/pdf")
        || bytes.starts_with(b"%PDF-");

    if is_raw_pdf {
        let encoded = base64_encode(&bytes);
        return Ok(PolicyHttpResponse {
            status,
            status_text,
            ok,
            elapsed_ms,
            content_type,
            size_bytes,
            headers: resp_headers,
            body_text: String::new(),
            is_pdf: true,
            pdf_source: "binary".to_string(),
            pdf_base64: Some(encoded),
            pdf_bytes_len: size_bytes,
            extracted_policy_no: None,
        });
    }

    let body_text = String::from_utf8_lossy(&bytes).to_string();
    let mut is_pdf = false;
    let mut pdf_source = String::new();
    let mut pdf_base64 = None;
    let mut pdf_bytes_len = 0usize;

    let (extracted_policy_no, maybe_b64) = extract_pdf_base64_from_text(&body_text);
    if let Some(raw_b64) = maybe_b64 {
        if let Ok(decoded) = base64_decode(&raw_b64) {
            if !decoded.is_empty() {
                let pdf_offset = decoded
                    .windows(5)
                    .take(1024)
                    .position(|w| w == b"%PDF-");
                let final_bytes = match pdf_offset {
                    Some(off) if off > 0 => &decoded[off..],
                    _ => &decoded[..],
                };
                is_pdf = true;
                pdf_source = "base64_json".to_string();
                pdf_bytes_len = final_bytes.len();
                pdf_base64 = Some(base64_encode(final_bytes));
            }
        }
    }

    Ok(PolicyHttpResponse {
        status,
        status_text,
        ok,
        elapsed_ms,
        content_type,
        size_bytes,
        headers: resp_headers,
        body_text,
        is_pdf,
        pdf_source,
        pdf_base64,
        pdf_bytes_len,
        extracted_policy_no,
    })
}

#[tauri::command]
pub fn get_policy_tools_config(app: AppHandle) -> Result<PolicyToolsConfig, String> {
    let root = data_root_dir(&app)?;
    load_policy_tools_config_from_root(&root)
}

#[tauri::command]
pub fn save_policy_tools_config(
    app: AppHandle,
    config: PolicyToolsConfig,
) -> Result<PolicyToolsConfig, String> {
    let root = data_root_dir(&app)?;
    save_policy_tools_config_in_root(&root, config)
}

#[tauri::command]
pub async fn policy_http_request(request: PolicyHttpRequest) -> Result<PolicyHttpResponse, String> {
    execute_policy_http_request(request).await
}

#[tauri::command]
pub fn save_policy_pdf_file(
    app: AppHandle,
    filename: String,
    pdf_base64: String,
    target_path: Option<String>,
) -> Result<String, String> {
    let root = data_root_dir(&app)?;
    save_policy_pdf_file_in_root(&root, &filename, &pdf_base64, target_path.as_deref())
}

#[tauri::command]
pub fn open_policy_pdf_file(
    app: AppHandle,
    filename: String,
    pdf_base64: String,
) -> Result<String, String> {
    let root = data_root_dir(&app)?;
    let preview_path = meta_dir(&root)
        .join("preview")
        .join(sanitize_pdf_filename(&filename));
    let saved = save_policy_pdf_file_in_root(
        &root,
        &filename,
        &pdf_base64,
        Some(&preview_path.to_string_lossy()),
    )?;
    app.opener()
        .open_path(saved.clone(), None::<&str>)
        .map_err(|e| format!("调用系统阅读器打开 PDF 失败: {e}"))?;
    Ok(saved)
}

#[tauri::command]
pub fn open_policy_pdf_dir(app: AppHandle) -> Result<(), String> {
    let root = data_root_dir(&app)?;
    let dir = policy_pdf_dir(&root);
    fs::create_dir_all(&dir).map_err(|e| format!("创建保单导出目录失败: {e}"))?;
    app.opener()
        .open_path(dir.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| format!("打开保单导出目录失败: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tempfile::tempdir;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    #[test]
    fn test_base64_encode_decode_roundtrip() {
        for sample in [
            b"".as_slice(),
            b"f",
            b"fo",
            b"foo",
            b"foob",
            b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n",
        ] {
            let enc = base64_encode(sample);
            let dec = base64_decode(&enc).unwrap();
            assert_eq!(dec.as_slice(), sample);
        }
        let stripped = base64_decode("data:application/pdf;base64, JVBE Rg== \n").unwrap();
        assert_eq!(stripped, b"%PDF");
        assert!(base64_decode("not!valid@").is_err());
    }

    #[test]
    fn test_extract_pdf_base64_from_text_variants() {
        let sample_pdf = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n";
        let sample_b64 = base64_encode(sample_pdf);

        // 1. Standard electronic policy/guarantee response JSON with UTF-8 BOM
        let standard = format!(
            "\u{feff}{{\"responseCode\":\"0000\",\"errorMessage\":\"success\",\"base64FileData\":\"{sample_b64}\"}}"
        );
        let (pno1, b64_1) = extract_pdf_base64_from_text(&standard);
        assert!(pno1.is_none());
        assert_eq!(base64_decode(b64_1.as_deref().unwrap()).unwrap(), sample_pdf);

        // 2. Deeply nested JSON with custom key starting with JVBERi0
        let nested = format!(
            "{{\"data\":{{\"result\":{{\"policyNo\":\"66180720260001\",\"customField\":\"{sample_b64}\"}}}}}}"
        );
        let (pno2, b64_2) = extract_pdf_base64_from_text(&nested);
        assert_eq!(pno2.as_deref(), Some("66180720260001"));
        assert_eq!(base64_decode(b64_2.as_deref().unwrap()).unwrap(), sample_pdf);

        // 3. Fallback when raw response contains unescaped newline inside base64FileData
        let broken_json = format!(
            "{{\"responseCode\":\"0000\",\"base64FileData\":\"{}\n{}\"}}",
            &sample_b64[..12],
            &sample_b64[12..]
        );
        let (_, b64_3) = extract_pdf_base64_from_text(&broken_json);
        assert_eq!(base64_decode(b64_3.as_deref().unwrap()).unwrap(), sample_pdf);
    }

    #[test]
    fn test_policy_tools_config_roundtrip_and_history_cap() {
        let dir = tempdir().unwrap();
        let init = load_policy_tools_config_from_root(dir.path()).unwrap();
        assert_eq!(init.preview.preset, "guarantee");
        assert_eq!(init.pipeline.timeout_sec, 5);

        let mut cfg = init;
        cfg.preview.timeout_ms = 999_999;
        cfg.preview.preset_drafts.insert(
            "guarantee".to_string(),
            PolicyPreviewPresetDraft {
                method: "POST".to_string(),
                url: "http://10.0.0.1/customGuarantee".to_string(),
                params: Vec::new(),
                headers: default_preview_headers(),
                body_type: "raw".to_string(),
                raw_sub_label: "JSON".to_string(),
                raw_body: "{\"policyNo\":\"CUSTOM-G-1\"}".to_string(),
                form_data: default_kv_row(),
                urlencoded: default_kv_row(),
                graphql_body: String::new(),
                file_prefix: "自定义保函".to_string(),
            },
        );
        cfg.preview.preset_drafts.insert(
            "policy".to_string(),
            PolicyPreviewPresetDraft {
                method: "POST".to_string(),
                url: "http://10.0.0.1/customPolicy".to_string(),
                params: Vec::new(),
                headers: default_preview_headers(),
                body_type: "raw".to_string(),
                raw_sub_label: "JSON".to_string(),
                raw_body: "{\"policyNo\":\"CUSTOM-P-2\"}".to_string(),
                form_data: default_kv_row(),
                urlencoded: default_kv_row(),
                graphql_body: String::new(),
                file_prefix: "自定义保单".to_string(),
            },
        );
        cfg.pipeline.timeout_sec = 0;
        cfg.history = (0..25)
            .map(|i| PolicyHistoryItem {
                id: format!("h-{i}"),
                source: "pipeline".to_string(),
                policy_no: format!("6618072026-{i}"),
                ok: true,
                ..Default::default()
            })
            .collect();

        let saved = save_policy_tools_config_in_root(dir.path(), cfg).unwrap();
        assert_eq!(saved.preview.timeout_ms, 120_000);
        assert_eq!(saved.pipeline.timeout_sec, 1);
        assert_eq!(saved.history.len(), 20);

        let reloaded = load_policy_tools_config_from_root(dir.path()).unwrap();
        assert_eq!(reloaded.history.len(), 20);
        assert_eq!(reloaded.history[0].id, "h-0");
        assert_eq!(
            reloaded.preview.preset_drafts.get("guarantee").unwrap().raw_body,
            "{\"policyNo\":\"CUSTOM-G-1\"}"
        );
        assert_eq!(
            reloaded.preview.preset_drafts.get("policy").unwrap().raw_body,
            "{\"policyNo\":\"CUSTOM-P-2\"}"
        );
    }

    #[test]
    fn test_policy_http_request_mock_pdf_and_base64_json_and_headers() {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        rt.block_on(async {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let addr = listener.local_addr().unwrap();
            let fake_pdf = b"%PDF-1.4 mock document bytes".to_vec();
            let server_pdf = fake_pdf.clone();
            let fake_pdf_b64 = base64_encode(&fake_pdf);

            let server = tokio::spawn(async move {
                for _ in 0..2 {
                    let (mut stream, _) = listener.accept().await.unwrap();
                    let mut req_bytes = Vec::new();
                    let mut chunk = [0u8; 2048];
                    loop {
                        let n = stream.read(&mut chunk).await.unwrap();
                        if n == 0 {
                            break;
                        }
                        req_bytes.extend_from_slice(&chunk[..n]);
                        if req_bytes.windows(4).any(|w| w == b"\r\n\r\n") {
                            break;
                        }
                    }
                    let req_str = String::from_utf8_lossy(&req_bytes).to_string();

                    if req_str.starts_with("POST /json-pdf") {
                        assert!(req_str.to_ascii_lowercase().contains("cookie: route=abc123"));
                        assert!(req_str.contains("foo=bar"));
                        let body = json!({
                            "responseCode": "0000",
                            "policyNo": "6618072026999",
                            "base64FileData": fake_pdf_b64,
                        })
                        .to_string();
                        let resp = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                            body.len(),
                            body
                        );
                        stream.write_all(resp.as_bytes()).await.unwrap();
                    } else {
                        let mut resp = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/pdf\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                            server_pdf.len()
                        )
                        .into_bytes();
                        resp.extend_from_slice(&server_pdf);
                        stream.write_all(&resp).await.unwrap();
                    }
                }
            });

            let res1 = execute_policy_http_request(PolicyHttpRequest {
                method: "POST".to_string(),
                url: format!("http://{addr}/json-pdf"),
                params: vec![KeyValueEntry {
                    on: true,
                    key: "foo".to_string(),
                    value: "bar".to_string(),
                }],
                headers: vec![KeyValueEntry {
                    on: true,
                    key: "Cookie".to_string(),
                    value: "route=abc123".to_string(),
                }],
                body_type: "raw".to_string(),
                raw_body: "{\"policyNo\":\"6618072026999\"}".to_string(),
                form_data: Vec::new(),
                urlencoded: Vec::new(),
                binary_file_path: None,
                binary_base64: None,
                timeout_ms: 5000,
            })
            .await
            .unwrap();

            assert!(res1.is_pdf);
            assert_eq!(res1.pdf_source, "base64_json");
            assert_eq!(res1.extracted_policy_no.as_deref(), Some("6618072026999"));
            assert_eq!(
                base64_decode(res1.pdf_base64.as_deref().unwrap()).unwrap(),
                fake_pdf
            );

            let res2 = execute_policy_http_request(PolicyHttpRequest {
                method: "GET".to_string(),
                url: format!("http://{addr}/stream-pdf"),
                params: Vec::new(),
                headers: Vec::new(),
                body_type: "none".to_string(),
                raw_body: String::new(),
                form_data: Vec::new(),
                urlencoded: Vec::new(),
                binary_file_path: None,
                binary_base64: None,
                timeout_ms: 5000,
            })
            .await
            .unwrap();

            assert!(res2.is_pdf);
            assert_eq!(res2.pdf_source, "binary");
            assert_eq!(
                base64_decode(res2.pdf_base64.as_deref().unwrap()).unwrap(),
                fake_pdf
            );

            let dir = tempdir().unwrap();
            let saved_path = save_policy_pdf_file_in_root(
                dir.path(),
                "电子保函-6618072026999",
                res2.pdf_base64.as_deref().unwrap(),
                None,
            )
            .unwrap();
            assert!(saved_path.ends_with(".pdf"));
            assert_eq!(fs::read(&saved_path).unwrap(), fake_pdf);

            server.await.unwrap();
        });
    }
}
