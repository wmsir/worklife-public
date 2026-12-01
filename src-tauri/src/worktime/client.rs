use reqwest::{Client, Method};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::{Mutex, RwLock};

use crate::settings::{load_settings_sync, save_settings_sync, CookieRec};
use crate::sidecar::emit_app_log;

use super::api_config::{load_api_config_sync, ApiConfig, ApiParamRules};
use super::constants::default_wechat_config;
use super::hours;

const BROWSER_USER_AGENT: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

fn normalize_cookie_domain(raw: &str) -> String {
    let mut d = raw.trim().to_ascii_lowercase();
    if d.starts_with('.') {
        d = d.trim_start_matches('.').to_string();
    }
    if let Some((left, right)) = d.rsplit_once(':') {
        if !left.is_empty() && !right.is_empty() && right.chars().all(|c| c.is_ascii_digit()) {
            d = left.to_string();
        }
    }
    d
}

fn normalize_cookie_path(raw: &str) -> String {
    let p = raw.trim();
    if p.is_empty() || !p.starts_with('/') {
        "/".to_string()
    } else {
        p.to_string()
    }
}

fn default_cookie_path_for_url_path(url_path: &str) -> String {
    if !url_path.starts_with('/') || url_path == "/" {
        return "/".to_string();
    }
    match url_path.rfind('/') {
        Some(0) | None => "/".to_string(),
        Some(idx) => url_path[..idx].to_string(),
    }
}

pub fn cookie_domain_matches(cookie_domain: &str, req_host: &str, default_host: &str) -> bool {
    let rh = normalize_cookie_domain(req_host);
    if rh.is_empty() {
        return true;
    }
    let cd = normalize_cookie_domain(cookie_domain);
    if cd.is_empty() {
        let dh = normalize_cookie_domain(default_host);
        return dh.is_empty() || rh == dh;
    }
    if rh == cd {
        return true;
    }
    let is_ip = rh.parse::<std::net::IpAddr>().is_ok() || cd.parse::<std::net::IpAddr>().is_ok();
    if is_ip {
        return false;
    }
    rh.ends_with(&format!(".{cd}"))
}

pub fn cookie_path_matches(cookie_path: &str, req_path: &str) -> bool {
    let cp = normalize_cookie_path(cookie_path);
    let rp = if req_path.is_empty() { "/" } else { req_path };
    if cp == "/" || rp == cp {
        return true;
    }
    if let Some(rest) = rp.strip_prefix(&cp) {
        cp.ends_with('/') || rest.starts_with('/')
    } else {
        false
    }
}

pub fn cookie_header_for_url_slice(
    cookies: &[CookieRec],
    url_str: &str,
    default_host: &str,
) -> String {
    let Ok(parsed) = reqwest::Url::parse(url_str) else {
        return cookies
            .iter()
            .filter(|c| !c.name.trim().is_empty())
            .map(|c| format!("{}={}", c.name.trim(), c.value.trim()))
            .collect::<Vec<_>>()
            .join("; ");
    };
    let req_host = parsed.host_str().unwrap_or("");
    let req_path = parsed.path();

    let mut matched: Vec<(usize, &CookieRec)> = cookies
        .iter()
        .enumerate()
        .filter(|(_, c)| {
            !c.name.trim().is_empty()
                && cookie_domain_matches(&c.domain, req_host, default_host)
                && cookie_path_matches(&c.path, req_path)
        })
        .collect();

    // RFC 6265 §5.4: more specific (longer) paths come first
    matched.sort_by(|(idx_a, a), (idx_b, b)| {
        let len_a = normalize_cookie_path(&a.path).len();
        let len_b = normalize_cookie_path(&b.path).len();
        len_b.cmp(&len_a).then_with(|| idx_a.cmp(idx_b))
    });

    let mut seen_exact: HashSet<(String, String)> = HashSet::new();
    let mut parts: Vec<String> = Vec::with_capacity(matched.len());
    for (_, c) in matched {
        let name = c.name.trim().to_string();
        let val = c.value.trim().to_string();
        if seen_exact.insert((name.clone(), val.clone())) {
            parts.push(format!("{name}={val}"));
        }
    }
    parts.join("; ")
}

pub fn parse_set_cookie_header(raw: &str, req_url: &reqwest::Url) -> Option<(CookieRec, bool)> {
    let mut segs = raw.split(';');
    let first = segs.next()?.trim();
    let (name_raw, value_raw) = first.split_once('=')?;
    let name = name_raw.trim().to_string();
    if name.is_empty() {
        return None;
    }
    let value = value_raw.trim().to_string();
    let mut domain = req_url.host_str().unwrap_or("").to_string();
    let mut path = default_cookie_path_for_url_path(req_url.path());
    let mut is_delete = false;

    for attr in segs {
        let attr = attr.trim();
        if attr.is_empty() {
            continue;
        }
        if let Some((k, v)) = attr.split_once('=') {
            let lk = k.trim().to_ascii_lowercase();
            let val = v.trim();
            match lk.as_str() {
                "domain" => {
                    let norm = normalize_cookie_domain(val);
                    if !norm.is_empty() {
                        domain = norm;
                    }
                }
                "path" => {
                    if !val.is_empty() {
                        path = normalize_cookie_path(val);
                    }
                }
                "max-age" => {
                    if let Ok(secs) = val.parse::<i64>() {
                        if secs <= 0 {
                            is_delete = true;
                        }
                    }
                }
                "expires" => {
                    if val.contains("1970") || val.contains("1969") {
                        is_delete = true;
                    }
                }
                _ => {}
            }
        }
    }

    if value.is_empty() && is_delete {
        return Some((
            CookieRec {
                name,
                value,
                domain,
                path,
            },
            true,
        ));
    }

    Some((
        CookieRec {
            name,
            value,
            domain,
            path,
        },
        is_delete,
    ))
}

pub fn merge_cookies_in_place(
    store: &mut Vec<CookieRec>,
    updates: &[(CookieRec, bool)],
) -> bool {
    let mut changed = false;
    for (upd, is_delete) in updates {
        let key_name = upd.name.trim();
        if key_name.is_empty() {
            continue;
        }
        let key_dom = normalize_cookie_domain(&upd.domain);
        let key_path = normalize_cookie_path(&upd.path);

        if let Some(pos) = store.iter().position(|c| {
            c.name.trim() == key_name
                && normalize_cookie_domain(&c.domain) == key_dom
                && normalize_cookie_path(&c.path) == key_path
        }) {
            if *is_delete {
                store.remove(pos);
                changed = true;
            } else if store[pos].value != upd.value {
                store[pos].value = upd.value.clone();
                changed = true;
            }
        } else if !*is_delete {
            store.push(CookieRec {
                name: key_name.to_string(),
                value: upd.value.clone(),
                domain: if key_dom.is_empty() {
                    upd.domain.trim().to_string()
                } else {
                    key_dom
                },
                path: key_path,
            });
            changed = true;
        }
    }
    changed
}

pub fn cookie_list_fingerprint(cookies: &[CookieRec]) -> String {
    let mut rows: Vec<String> = cookies
        .iter()
        .filter(|c| !c.name.trim().is_empty())
        .map(|c| {
            format!(
                "{}|{}|{}={}",
                normalize_cookie_domain(&c.domain),
                normalize_cookie_path(&c.path),
                c.name.trim(),
                c.value.trim()
            )
        })
        .collect();
    rows.sort();
    rows.join(";")
}

fn persist_cookies_to_settings(app: &AppHandle, cookies: &[CookieRec]) {
    if let Ok(mut cfg) = load_settings_sync(app) {
        if cookie_list_fingerprint(&cfg.cookies) != cookie_list_fingerprint(cookies) {
            cfg.cookies = cookies.to_vec();
            let _ = save_settings_sync(app, &cfg);
        }
    }
}

fn is_webapi_url(url: &str) -> bool {
    url.to_ascii_lowercase().contains("/devops-api/webapi/")
}

pub fn val_as_i64(v: &Value) -> Option<i64> {
    match v {
        Value::Number(n) => n.as_i64().or_else(|| n.as_f64().map(|f| f as i64)),
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() {
                None
            } else {
                t.parse::<i64>()
                    .ok()
                    .or_else(|| t.parse::<f64>().ok().map(|f| f as i64))
            }
        }
        _ => None,
    }
}

pub fn val_as_f64(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() {
                None
            } else {
                t.parse::<f64>().ok()
            }
        }
        _ => None,
    }
}

pub fn val_as_str(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        other => other.to_string(),
    }
}

pub fn truncate_chars(s: &str, max_chars: usize) -> String {
    let mut out = String::new();
    let mut count = 0usize;
    for ch in s.chars() {
        if count >= max_chars {
            out.push_str("...(已截断)");
            break;
        }
        out.push(ch);
        count += 1;
    }
    out
}

pub const MAX_CARD_CACHE: usize = 500;
pub const MAX_CARD_DETAIL_CACHE: usize = 200;
pub const MAX_WORK_DAYS_CACHE: usize = 100;
pub const MAX_MR_CACHE: usize = 300;

pub struct EngineState {
    pub ip: String,
    pub space_id: i64,
    pub api_config: ApiConfig,
    pub cookies: Vec<CookieRec>,
    pub wechat_config: Value,
    pub current_user: Option<Value>,
    pub name_to_erp: HashMap<String, String>,
    pub erp_to_name: HashMap<String, String>,
    pub card_cache: HashMap<String, i64>,
    pub card_detail_cache: HashMap<i64, Value>,
    pub work_days_cache: HashMap<i64, Vec<Value>>,
    pub mr_cache: HashMap<String, Value>,
    pub space_tags_cache: HashMap<i64, Vec<Value>>,
}

impl EngineState {
    pub fn insert_card_cache(&mut self, key: String, val: i64) {
        if !self.card_cache.contains_key(&key) && self.card_cache.len() >= MAX_CARD_CACHE {
            self.card_cache.clear();
        }
        self.card_cache.insert(key, val);
    }

    pub fn insert_card_detail_cache(&mut self, key: i64, val: Value) {
        if !self.card_detail_cache.contains_key(&key)
            && self.card_detail_cache.len() >= MAX_CARD_DETAIL_CACHE
        {
            self.card_detail_cache.clear();
        }
        self.card_detail_cache.insert(key, val);
    }

    pub fn insert_work_days_cache(&mut self, key: i64, val: Vec<Value>) {
        if !self.work_days_cache.contains_key(&key)
            && self.work_days_cache.len() >= MAX_WORK_DAYS_CACHE
        {
            self.work_days_cache.clear();
        }
        self.work_days_cache.insert(key, val);
    }

    pub fn insert_mr_cache(&mut self, key: String, val: Value) {
        if !self.mr_cache.contains_key(&key) && self.mr_cache.len() >= MAX_MR_CACHE {
            self.mr_cache.clear();
        }
        self.mr_cache.insert(key, val);
    }
}

impl Default for EngineState {
    fn default() -> Self {
        Self {
            ip: "devops.example.local".to_string(),
            space_id: 1,
            api_config: ApiConfig::default(),
            cookies: Vec::new(),
            wechat_config: default_wechat_config(),
            current_user: None,
            name_to_erp: HashMap::new(),
            erp_to_name: HashMap::new(),
            card_cache: HashMap::new(),
            card_detail_cache: HashMap::new(),
            work_days_cache: HashMap::new(),
            mr_cache: HashMap::new(),
            space_tags_cache: HashMap::new(),
        }
    }
}

#[derive(Clone)]
pub struct WorktimeEngine {
    pub http: Client,
    pub initialized: Arc<Mutex<bool>>,
    pub state: Arc<RwLock<EngineState>>,
    pub stop_flag: Arc<AtomicBool>,
}

impl Default for WorktimeEngine {
    fn default() -> Self {
        let http = Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .danger_accept_invalid_certs(true)
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(30))
            .pool_idle_timeout(Duration::from_secs(60))
            .pool_max_idle_per_host(4)
            .build()
            .expect("build reqwest client");
        Self {
            http,
            initialized: Arc::new(Mutex::new(false)),
            state: Arc::new(RwLock::new(EngineState::default())),
            stop_flag: Arc::new(AtomicBool::new(false)),
        }
    }
}

impl WorktimeEngine {
    #[cfg(test)]
    pub fn with_host_and_cookies(base_ip_port: &str, space_id: i64, cookies: Vec<CookieRec>) -> Self {
        let eng = Self::default();
        if let Ok(mut st) = eng.state.try_write() {
            st.ip = base_ip_port.to_string();
            st.space_id = space_id;
            st.api_config.apply_ip_string(base_ip_port);
            st.api_config.space_id = space_id;
            st.cookies = cookies;
        }
        if let Ok(mut init) = eng.initialized.try_lock() {
            *init = true;
        }
        eng
    }

    pub async fn api_config(&self) -> ApiConfig {
        self.state.read().await.api_config.clone()
    }

    pub async fn rules(&self) -> ApiParamRules {
        self.state.read().await.api_config.rules.clone()
    }

    pub async fn set_api_config(&self, mut cfg: ApiConfig) {
        cfg.merge_missing_defaults();
        let mut st = self.state.write().await;
        st.ip = cfg.settings_ip_value();
        st.space_id = cfg.space_id;
        let wx_url = cfg.endpoint_url("wechat_webservice");
        if !wx_url.trim().is_empty() {
            if let Some(obj) = st.wechat_config.as_object_mut() {
                obj.insert("url".to_string(), Value::String(wx_url));
            }
        }
        st.api_config = cfg;
        st.card_cache.clear();
        st.card_detail_cache.clear();
        st.work_days_cache.clear();
        st.mr_cache.clear();
        st.space_tags_cache.clear();
    }

    pub async fn resolve_endpoint(&self, key: &str, vars: &[(&str, &str)]) -> (Method, String) {
        let st = self.state.read().await;
        st.api_config.render_endpoint(key, vars)
    }

    pub async fn resolve_endpoint_full(
        &self,
        key: &str,
        vars: &[(&str, &str)],
        json_body: Option<&Value>,
    ) -> (Method, String, Vec<(String, String)>, Option<Value>) {
        let cfg = self.api_config().await;
        let (method, url) = cfg.render_endpoint(key, vars);
        let headers = cfg.endpoint_headers(key, vars);
        let body = json_body.map(|b| cfg.apply_body_params(key, b));
        (method, url, headers, body)
    }

    #[allow(dead_code)]
    pub async fn base_host(&self) -> String {
        self.state.read().await.api_config.base_host()
    }

    pub async fn space_id(&self) -> i64 {
        self.state.read().await.api_config.space_id
    }

    pub async fn has_cookies(&self) -> bool {
        !self.state.read().await.cookies.is_empty()
    }

    pub async fn is_authenticated(&self) -> bool {
        let st = self.state.read().await;
        !st.cookies.is_empty() && st.current_user.is_some()
    }

    pub async fn clear_authenticated_user(&self) {
        self.state.write().await.current_user = None;
    }

    pub async fn require_logged_in(&self) -> Result<(), String> {
        if !self.has_cookies().await {
            return Err("未登录：请先登录 DevOps".to_string());
        }
        Ok(())
    }

    pub async fn ensure_initialized(&self, app: &AppHandle) -> Result<(), String> {
        let mut init_guard = self.initialized.lock().await;
        if *init_guard {
            return Ok(());
        }
        let settings = load_settings_sync(app)?;
        let api_cfg = load_api_config_sync(app).unwrap_or_default();
        self.apply_settings_and_api_config(&settings, api_cfg).await;
        *init_guard = true;
        Ok(())
    }

    async fn apply_settings_and_api_config(
        &self,
        settings: &crate::settings::Settings,
        mut api_cfg: ApiConfig,
    ) {
        api_cfg.merge_missing_defaults();
        let mut st = self.state.write().await;
        st.ip = api_cfg.settings_ip_value();
        st.space_id = api_cfg.space_id;
        st.api_config = api_cfg;
        if let Some(wc) = settings.worktime.get("wechat_config") {
            if let (Some(base_obj), Some(new_obj)) =
                (st.wechat_config.as_object_mut(), wc.as_object())
            {
                for (k, v) in new_obj {
                    base_obj.insert(k.clone(), v.clone());
                }
            }
        }
        st.cookies = settings.cookies.clone();
    }

    pub fn emit_callback(app: &AppHandle, call_id: &str, name: &str, args: Vec<Value>) {
        if call_id.is_empty() {
            return;
        }
        let _ = app.emit(
            "wt-callback",
            json!({
                "event": "callback",
                "id": call_id,
                "name": name,
                "args": args,
                "kwargs": {}
            }),
        );
    }

    fn log(app: Option<&AppHandle>, silent: bool, msg: String) {
        if !silent {
            if let Some(a) = app {
                emit_app_log(a, msg);
            }
        }
    }

    pub async fn cookie_header(&self) -> String {
        let st = self.state.read().await;
        st.cookies
            .iter()
            .filter(|c| !c.name.trim().is_empty())
            .map(|c| format!("{}={}", c.name.trim(), c.value.trim()))
            .collect::<Vec<_>>()
            .join("; ")
    }

    pub async fn cookie_header_for_url(&self, url: &str) -> String {
        let st = self.state.read().await;
        let default_host = st.api_config.host_only();
        cookie_header_for_url_slice(&st.cookies, url, &default_host)
    }

    pub async fn cookies_snapshot(&self) -> Vec<CookieRec> {
        self.state.read().await.cookies.clone()
    }

    pub async fn merge_cookies(&self, app: Option<&AppHandle>, new_cookies: &[CookieRec]) -> bool {
        if new_cookies.is_empty() {
            return false;
        }
        let updates: Vec<(CookieRec, bool)> =
            new_cookies.iter().cloned().map(|c| (c, false)).collect();
        let (changed, snapshot) = {
            let mut st = self.state.write().await;
            let changed = merge_cookies_in_place(&mut st.cookies, &updates);
            (changed, st.cookies.clone())
        };
        if changed {
            if let Some(a) = app {
                persist_cookies_to_settings(a, &snapshot);
            }
        }
        changed
    }

    async fn apply_response_set_cookies(
        &self,
        app: Option<&AppHandle>,
        req_url: &str,
        headers: &reqwest::header::HeaderMap,
    ) -> bool {
        let Ok(parsed_url) = reqwest::Url::parse(req_url) else {
            return false;
        };
        let mut parsed_updates = Vec::new();
        for val in headers.get_all(reqwest::header::SET_COOKIE) {
            if let Ok(raw) = val.to_str() {
                if let Some(item) = parse_set_cookie_header(raw, &parsed_url) {
                    parsed_updates.push(item);
                }
            }
        }
        if parsed_updates.is_empty() {
            return false;
        }
        let (changed, snapshot) = {
            let mut st = self.state.write().await;
            let changed = merge_cookies_in_place(&mut st.cookies, &parsed_updates);
            (changed, st.cookies.clone())
        };
        if changed {
            if let Some(a) = app {
                persist_cookies_to_settings(a, &snapshot);
            }
        }
        changed
    }

    #[allow(dead_code, clippy::too_many_arguments)]
    pub async fn api_request(
        &self,
        app: Option<&AppHandle>,
        method: Method,
        url: &str,
        query: Option<&[(&str, String)]>,
        json_body: Option<&Value>,
        common_headers: bool,
        timeout_secs: u64,
        max_retries: usize,
        silent: bool,
    ) -> Result<(u16, String), String> {
        self.api_request_with_headers(
            app,
            method,
            url,
            query,
            json_body,
            None,
            common_headers,
            timeout_secs,
            max_retries,
            silent,
        )
        .await
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn api_request_with_headers(
        &self,
        app: Option<&AppHandle>,
        method: Method,
        url: &str,
        query: Option<&[(&str, String)]>,
        json_body: Option<&Value>,
        extra_headers: Option<&[(String, String)]>,
        common_headers: bool,
        timeout_secs: u64,
        max_retries: usize,
        silent: bool,
    ) -> Result<(u16, String), String> {
        let mut req_desc = format!("🌐 [API 请求] {} {}", method.as_str(), url);
        if let Some(q) = query {
            if !q.is_empty() {
                let q_str: Vec<String> = q.iter().map(|(k, v)| format!("{k}={v}")).collect();
                req_desc.push_str(&format!("\n   ↳ [URL 参数]: {}", q_str.join("&")));
            }
        }
        if let Some(hdrs) = extra_headers {
            if !hdrs.is_empty() {
                let h_str: Vec<String> = hdrs
                    .iter()
                    .map(|(k, v)| {
                        let lk = k.trim().to_ascii_lowercase();
                        let masked = if matches!(
                            lk.as_str(),
                            "authorization"
                                | "x-token"
                                | "token"
                                | "cookie"
                                | "api-key"
                                | "x-api-key"
                                | "password"
                                | "secret"
                        ) || lk.contains("token")
                            || lk.contains("secret")
                            || lk.contains("password")
                        {
                            if v.chars().count() > 6 {
                                let head: String = v.chars().take(3).collect();
                                format!("{head}***")
                            } else {
                                "***".to_string()
                            }
                        } else {
                            v.clone()
                        };
                        format!("{k}: {masked}")
                    })
                    .collect();
                req_desc.push_str(&format!(
                    "\n   ↳ [Header 参数]: {}",
                    truncate_chars(&h_str.join("; "), 200)
                ));
            }
        }
        if let Some(body) = json_body {
            let b_str = truncate_chars(&body.to_string(), 300);
            req_desc.push_str(&format!("\n   ↳ [Body 参数]: {b_str}"));
        }
        Self::log(app, silent, req_desc);

        let base_host = self.base_host().await;
        let base_host_only = self.api_config().await.host_only();

        for attempt in 0..=max_retries {
            if attempt > 0 {
                Self::log(
                    app,
                    silent,
                    format!("🔄 [重连重试] 正在进行第 {attempt} 次网络请求重试..."),
                );
            }

            let mut current_method = method.clone();
            let mut current_url = url.to_string();
            let mut current_query = query;
            let mut current_body = json_body;
            let mut retry_needed = false;

            for hop in 0..=8usize {
                let cookie_hdr = self.cookie_header_for_url(&current_url).await;
                let has_extra_key = |target: &str| {
                    extra_headers
                        .map(|hs| hs.iter().any(|(k, _)| k.eq_ignore_ascii_case(target)))
                        .unwrap_or(false)
                };
                let is_same_host = reqwest::Url::parse(&current_url)
                    .ok()
                    .and_then(|u| u.host_str().map(|h| h.to_string()))
                    .map(|h| cookie_domain_matches(&base_host_only, &h, &base_host_only))
                    .unwrap_or(false);

                let mut rb = self
                    .http
                    .request(current_method.clone(), &current_url)
                    .timeout(Duration::from_secs(timeout_secs));
                if !cookie_hdr.is_empty() && !has_extra_key("cookie") {
                    rb = rb.header("Cookie", &cookie_hdr);
                }
                if !has_extra_key("user-agent") {
                    rb = rb.header("User-Agent", BROWSER_USER_AGENT);
                }
                if common_headers {
                    if !has_extra_key("accept") {
                        rb = rb.header("accept", "application/json, text/plain, */*");
                    }
                    if !has_extra_key("accept-language") {
                        rb = rb.header("accept-language", "zh-CN,zh;q=0.9");
                    }
                    if !has_extra_key("content-type") && current_body.is_some() {
                        rb = rb.header("content-type", "application/json;charset=utf-8");
                    }
                } else if is_same_host && !has_extra_key("accept") {
                    rb = rb.header("accept", "application/json, text/plain, */*");
                }
                if is_same_host && !has_extra_key("referer") {
                    let referer = if is_webapi_url(&current_url) {
                        format!("{base_host}/codingRoot/")
                    } else {
                        format!("{base_host}/")
                    };
                    rb = rb.header("Referer", referer);
                }
                if let Some(hdrs) = extra_headers {
                    for (k, v) in hdrs {
                        rb = rb.header(k.as_str(), v.as_str());
                    }
                }
                if let Some(q) = current_query {
                    if !q.is_empty() {
                        rb = rb.query(q);
                    }
                }
                if let Some(body) = current_body {
                    rb = rb.json(body);
                }

                match rb.send().await {
                    Ok(resp) => {
                        let status = resp.status().as_u16();
                        let resp_headers = resp.headers().clone();
                        let cookies_updated = self
                            .apply_response_set_cookies(app, &current_url, &resp_headers)
                            .await;
                        if cookies_updated && !silent {
                            Self::log(
                                app,
                                silent,
                                "🍪 [会话更新] 已捕获并同步服务端返回的 Set-Cookie".to_string(),
                            );
                        }

                        if matches!(status, 301 | 302 | 303 | 307 | 308) && hop < 8 {
                            if let Some(loc_val) = resp_headers
                                .get(reqwest::header::LOCATION)
                                .and_then(|v| v.to_str().ok())
                            {
                                let next_url = reqwest::Url::parse(&current_url)
                                    .ok()
                                    .and_then(|base| base.join(loc_val.trim()).ok())
                                    .map(|u| u.to_string())
                                    .unwrap_or_else(|| loc_val.trim().to_string());
                                Self::log(
                                    app,
                                    silent,
                                    format!("↪️ [重定向 {status}] -> {next_url}"),
                                );
                                if status == 303
                                    || ((status == 301 || status == 302)
                                        && current_method == Method::POST)
                                {
                                    current_method = Method::GET;
                                    current_body = None;
                                }
                                current_url = next_url;
                                current_query = None;
                                continue;
                            }
                        }

                        let text = resp
                            .text()
                            .await
                            .map_err(|e| format!("读取响应体失败: {e}"))?;
                        let snippet = truncate_chars(&text, 300);
                        Self::log(
                            app,
                            silent,
                            format!("📤 [API 返回] [{status}] -> {snippet}"),
                        );
                        if status == 401 && !silent {
                            let cookie_names: Vec<String> = cookie_hdr
                                .split(';')
                                .filter_map(|p| p.trim().split_once('=').map(|(k, _)| k.trim().to_string()))
                                .filter(|k| !k.is_empty())
                                .collect();
                            let www_auth = resp_headers
                                .get(reqwest::header::WWW_AUTHENTICATE)
                                .and_then(|v| v.to_str().ok())
                                .unwrap_or("");
                            let loc = resp_headers
                                .get(reqwest::header::LOCATION)
                                .and_then(|v| v.to_str().ok())
                                .unwrap_or("");
                            Self::log(
                                app,
                                silent,
                                format!(
                                    "🔎 [401 诊断] 已携带 Cookie: [{}] | WWW-Authenticate: {} | Location: {}",
                                    if cookie_names.is_empty() {
                                        "无".to_string()
                                    } else {
                                        cookie_names.join(", ")
                                    },
                                    if www_auth.is_empty() { "-" } else { www_auth },
                                    if loc.is_empty() { "-" } else { loc },
                                ),
                            );
                        }
                        return Ok((status, text));
                    }
                    Err(e) => {
                        if (e.is_connect() || e.is_timeout() || e.is_request())
                            && attempt < max_retries
                        {
                            Self::log(
                                app,
                                silent,
                                format!(
                                    "⚠️ [网络波动] 连接异常 ({e})，正在自动重新建立连接..."
                                ),
                            );
                            tokio::time::sleep(Duration::from_secs(1)).await;
                            retry_needed = true;
                            break;
                        }
                        let err_msg = format!("{} {current_url} 请求失败: {e}", method.as_str());
                        Self::log(app, silent, format!("❌ [API 异常] {err_msg}"));
                        return Err(err_msg);
                    }
                }
            }

            if !retry_needed {
                return Err(format!("{} {url} 重定向次数过多", method.as_str()));
            }
        }

        Err(format!("{} {url} 请求失败", method.as_str()))
    }

    pub async fn recover_webapi_session_on_401(&self, app: Option<&AppHandle>) -> bool {
        let before_fp = cookie_list_fingerprint(&self.cookies_snapshot().await);

        // 1. Pull all multi-path cookies from shared WebView2 profile if available
        if let Some(a) = app {
            let api_cfg = self.api_config().await;
            let fresh = crate::login::collect_host_cookies_from_app(a, &api_cfg);
            if !fresh.is_empty() {
                let merged = self.merge_cookies(app, &fresh).await;
                if merged {
                    Self::log(
                        app,
                        false,
                        format!(
                            "🍪 [WebAPI 恢复] 已从内置浏览器同步 {} 条全路径 Cookie",
                            fresh.len()
                        ),
                    );
                }
            }
        }

        // 2. HTTP SSO warmup against /codingRoot/ (follows redirects & captures Set-Cookie)
        let coding_url = format!("{}/codingRoot/", self.base_host().await);
        let _ = self
            .api_request_with_headers(
                app,
                Method::GET,
                &coding_url,
                None,
                None,
                None,
                false,
                10,
                0,
                true,
            )
            .await;

        // 3. Probe mr_list_open to verify whether Coding/WebAPI is now authorized
        let (probe_method, probe_url, probe_hdrs, _) =
            self.resolve_endpoint_full("mr_list_open", &[], None).await;
        let probe_ok = match self
            .api_request_with_headers(
                app,
                probe_method,
                &probe_url,
                None,
                None,
                if probe_hdrs.is_empty() {
                    None
                } else {
                    Some(probe_hdrs.as_slice())
                },
                true,
                10,
                0,
                true,
            )
            .await
        {
            Ok((st, _)) => (200..300).contains(&st),
            Err(_) => false,
        };

        let after_fp = cookie_list_fingerprint(&self.cookies_snapshot().await);
        probe_ok || after_fp != before_fp
    }

    pub async fn probe_webapi_cookies(
        &self,
        cookies: &[CookieRec],
    ) -> Result<Vec<CookieRec>, String> {
        let mut working = cookies.to_vec();
        let default_host = self.api_config().await.host_only();
        let base_host = self.base_host().await;
        let (method, url, extra_headers, _) =
            self.resolve_endpoint_full("mr_list_open", &[], None).await;

        let mut current_method = method;
        let mut current_url = url;
        for hop in 0..=6usize {
            let cookie_hdr = cookie_header_for_url_slice(&working, &current_url, &default_host);
            let mut rb = self
                .http
                .request(current_method.clone(), &current_url)
                .timeout(Duration::from_secs(6))
                .header("User-Agent", BROWSER_USER_AGENT)
                .header("accept", "application/json, text/plain, */*")
                .header("Referer", format!("{base_host}/codingRoot/"));
            if !cookie_hdr.is_empty() {
                rb = rb.header("Cookie", cookie_hdr);
            }
            for (k, v) in &extra_headers {
                rb = rb.header(k.as_str(), v.as_str());
            }
            let resp = rb
                .send()
                .await
                .map_err(|e| format!("探测代码库会话失败: {e}"))?;
            let status = resp.status().as_u16();
            let resp_headers = resp.headers().clone();
            if let Ok(parsed) = reqwest::Url::parse(&current_url) {
                let mut updates = Vec::new();
                for v in resp_headers.get_all(reqwest::header::SET_COOKIE) {
                    if let Ok(raw) = v.to_str() {
                        if let Some(item) = parse_set_cookie_header(raw, &parsed) {
                            updates.push(item);
                        }
                    }
                }
                if !updates.is_empty() {
                    merge_cookies_in_place(&mut working, &updates);
                }
            }
            if matches!(status, 301 | 302 | 303 | 307 | 308) && hop < 6 {
                if let Some(loc) = resp_headers
                    .get(reqwest::header::LOCATION)
                    .and_then(|v| v.to_str().ok())
                {
                    let next_url = reqwest::Url::parse(&current_url)
                        .ok()
                        .and_then(|b| b.join(loc.trim()).ok())
                        .map(|u| u.to_string())
                        .unwrap_or_else(|| loc.trim().to_string());
                    current_method = Method::GET;
                    current_url = next_url;
                    continue;
                }
            }
            if (200..300).contains(&status) {
                return Ok(working);
            }
            return Err(format!("WebAPI HTTP {status}"));
        }
        Err("WebAPI 重定向过多".to_string())
    }

    pub async fn keep_alive_webapi_silent(&self, app: Option<&AppHandle>) -> Option<u16> {
        let (method, url, extra_headers, _) =
            self.resolve_endpoint_full("mr_list_open", &[], None).await;
        let hdr_opt = if extra_headers.is_empty() {
            None
        } else {
            Some(extra_headers.as_slice())
        };
        match self
            .api_request_with_headers(app, method, &url, None, None, hdr_opt, true, 10, 0, true)
            .await
        {
            Ok((status, _)) => Some(status),
            Err(_) => None,
        }
    }

    async fn format_401_error(&self, url: &str, text: &str) -> String {
        let base_msg = truncate_chars(text, 250);
        if is_webapi_url(url) {
            let snapshot = self.cookies_snapshot().await;
            let main_ok = self.probe_cookies_user_only(&snapshot).await.is_ok();
            if main_ok {
                return format!(
                    "HTTP 状态码 401（代码库 Coding/WebAPI 会话未授权或已过期，DevOps 主会话仍有效；请点击「同步代码库授权」或在左侧栏重新登录）{}",
                    if base_msg.trim().is_empty() {
                        String::new()
                    } else {
                        format!(": {base_msg}")
                    }
                );
            }
            return format!(
                "HTTP 状态码 401（DevOps 登录会话已过期，请点击左侧栏重新「网页/扫码登录」或粘贴最新 Cookie）{}",
                if base_msg.trim().is_empty() {
                    String::new()
                } else {
                    format!(": {base_msg}")
                }
            );
        }
        format!("HTTP 状态码 401: {base_msg}")
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn call_endpoint_raw(
        &self,
        app: Option<&AppHandle>,
        endpoint_key: &str,
        vars: &[(&str, &str)],
        query: Option<&[(&str, String)]>,
        json_body: Option<&Value>,
        common_headers: bool,
        timeout_secs: u64,
        max_retries: usize,
        silent: bool,
    ) -> Result<(u16, String), String> {
        let (method, url, extra_headers, transformed_body) =
            self.resolve_endpoint_full(endpoint_key, vars, json_body).await;
        let hdr_opt = if extra_headers.is_empty() {
            None
        } else {
            Some(extra_headers.as_slice())
        };
        let (status, text) = self
            .api_request_with_headers(
                app,
                method.clone(),
                &url,
                query,
                transformed_body.as_ref(),
                hdr_opt,
                common_headers,
                timeout_secs,
                max_retries,
                silent,
            )
            .await?;

        if status == 401 && !silent && is_webapi_url(&url) {
            Self::log(
                app,
                false,
                "🔄 [WebAPI 401 自动恢复] 检测到代码库接口返回 401，正在尝试同步 Cookie 并预热 /codingRoot/ 会话后自动重试...".to_string(),
            );
            if self.recover_webapi_session_on_401(app).await {
                return self
                    .api_request_with_headers(
                        app,
                        method,
                        &url,
                        query,
                        transformed_body.as_ref(),
                        hdr_opt,
                        common_headers,
                        timeout_secs,
                        max_retries,
                        silent,
                    )
                    .await;
            }
        }
        Ok((status, text))
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn call_endpoint_json(
        &self,
        app: Option<&AppHandle>,
        endpoint_key: &str,
        vars: &[(&str, &str)],
        query: Option<&[(&str, String)]>,
        json_body: Option<&Value>,
        common_headers: bool,
        timeout_secs: u64,
    ) -> Result<(u16, Value), String> {
        let rules = self.rules().await;
        let effective_timeout = if rules.request_timeout_secs > 0 {
            let extra = timeout_secs.saturating_sub(15);
            rules.request_timeout_secs.saturating_add(extra).clamp(3, 300)
        } else {
            timeout_secs.clamp(3, 300)
        };
        let effective_retries = rules.max_retries.min(5);
        let (method, url, extra_headers, transformed_body) =
            self.resolve_endpoint_full(endpoint_key, vars, json_body).await;
        let hdr_opt = if extra_headers.is_empty() {
            None
        } else {
            Some(extra_headers.as_slice())
        };
        let (mut status, mut text) = self
            .api_request_with_headers(
                app,
                method.clone(),
                &url,
                query,
                transformed_body.as_ref(),
                hdr_opt,
                common_headers,
                effective_timeout,
                effective_retries,
                false,
            )
            .await?;
        if status == 401 && is_webapi_url(&url) {
            Self::log(
                app,
                false,
                "🔄 [WebAPI 401 自动恢复] 检测到代码库接口返回 401，正在尝试同步 Cookie 并预热 /codingRoot/ 会话后自动重试...".to_string(),
            );
            if self.recover_webapi_session_on_401(app).await {
                let retry_res = self
                    .api_request_with_headers(
                        app,
                        method,
                        &url,
                        query,
                        transformed_body.as_ref(),
                        hdr_opt,
                        common_headers,
                        effective_timeout,
                        effective_retries,
                        false,
                    )
                    .await?;
                status = retry_res.0;
                text = retry_res.1;
            }
        }
        if !(200..300).contains(&status) {
            if status == 401 {
                return Err(self.format_401_error(&url, &text).await);
            }
            return Err(format!(
                "HTTP 状态码 {status}: {}",
                truncate_chars(&text, 250)
            ));
        }
        if text.trim().is_empty() {
            return Ok((status, json!({ "status": status })));
        }
        match serde_json::from_str::<Value>(&text) {
            Ok(v) => Ok((status, v)),
            Err(_) => Ok((status, json!({ "status": status, "text": text }))),
        }
    }

    #[allow(dead_code, clippy::too_many_arguments)]
    pub async fn api_json_checked(
        &self,
        app: Option<&AppHandle>,
        method: Method,
        url: &str,
        query: Option<&[(&str, String)]>,
        json_body: Option<&Value>,
        common_headers: bool,
        timeout_secs: u64,
    ) -> Result<(u16, Value), String> {
        let rules = self.rules().await;
        let effective_timeout = if rules.request_timeout_secs > 0 {
            let extra = timeout_secs.saturating_sub(15);
            rules.request_timeout_secs.saturating_add(extra).clamp(3, 300)
        } else {
            timeout_secs.clamp(3, 300)
        };
        let effective_retries = rules.max_retries.min(5);
        let (status, text) = self
            .api_request(
                app,
                method,
                url,
                query,
                json_body,
                common_headers,
                effective_timeout,
                effective_retries,
                false,
            )
            .await?;
        if !(200..300).contains(&status) {
            return Err(format!(
                "HTTP 状态码 {status}: {}",
                truncate_chars(&text, 250)
            ));
        }
        if text.trim().is_empty() {
            return Ok((status, json!({ "status": status })));
        }
        match serde_json::from_str::<Value>(&text) {
            Ok(v) => Ok((status, v)),
            Err(_) => Ok((status, json!({ "status": status, "text": text }))),
        }
    }

    pub async fn reset_caches(&self) {
        let mut st = self.state.write().await;
        st.card_cache.clear();
        st.card_detail_cache.clear();
        st.work_days_cache.clear();
        st.mr_cache.clear();
    }

    pub async fn set_cookies(&self, cookies: Vec<CookieRec>) {
        let mut st = self.state.write().await;
        if cookies.is_empty() {
            st.cookies.clear();
            st.current_user = None;
        } else {
            st.cookies = cookies;
        }
    }

    pub async fn reconfigure(&self, ip: String, space_id: i64) {
        let mut st = self.state.write().await;
        st.ip = ip.trim().to_string();
        st.space_id = space_id;
        st.api_config.apply_ip_string(&ip);
        if space_id > 0 {
            st.api_config.space_id = space_id;
        }
        st.space_tags_cache.clear();
    }

    pub async fn set_wechat_config(&self, cfg: &Value) {
        let mut st = self.state.write().await;
        if let (Some(base_obj), Some(new_obj)) =
            (st.wechat_config.as_object_mut(), cfg.as_object())
        {
            for (k, v) in new_obj {
                base_obj.insert(k.clone(), v.clone());
            }
        }
    }

    pub async fn probe_cookies_user_only(&self, cookies: &[CookieRec]) -> Result<Value, String> {
        let default_host = self.api_config().await.host_only();
        let (method, url, extra_headers, _) = self.resolve_endpoint_full("user_info", &[], None).await;
        let cookie_hdr = cookie_header_for_url_slice(cookies, &url, &default_host);
        if cookie_hdr.is_empty() {
            return Err("Cookie 为空".to_string());
        }
        let mut rb = self
            .http
            .request(method, &url)
            .timeout(Duration::from_secs(6))
            .header("Cookie", cookie_hdr)
            .header("User-Agent", BROWSER_USER_AGENT)
            .header("accept", "application/json, text/plain, */*");
        for (k, v) in extra_headers {
            rb = rb.header(k.as_str(), v.as_str());
        }
        let resp = rb
            .send()
            .await
            .map_err(|e| format!("探测会话失败: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("HTTP {}", resp.status().as_u16()));
        }
        let body: Value = resp
            .json()
            .await
            .map_err(|e| format!("解析用户信息 JSON 失败: {e}"))?;
        let data = body.get("data").cloned().unwrap_or(Value::Null);
        let erp = data
            .get("userErp")
            .or_else(|| data.get("erp"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        if erp.is_empty() {
            return Err("尚未完成登录认证".to_string());
        }
        Ok(data)
    }

    pub async fn whoami(&self, app: Option<&AppHandle>) -> Result<Value, String> {
        self.require_logged_in().await?;
        let user = hours::get_current_user(self, app).await?;
        let erp = user
            .get("userErp")
            .or_else(|| user.get("erp"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if erp.is_empty() {
            return Err("会话已失效，未获取到用户信息".to_string());
        }

        // 登录或刷新身份后自动同步空间成员目录与个人交付产能基线数据
        let members = hours::get_members(self, app).await.unwrap_or_default();
        if !members.is_empty() {
            Self::log(
                app,
                false,
                format!("👥 已自动同步空间成员目录，共 {} 人", members.len()),
            );
        }

        let cap_raw = hours::get_delivery_capacity(self, app)
            .await
            .unwrap_or(Value::Null);

        let cap_name = cap_raw
            .get("userName")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        let resolved_name = hours::resolve_erp_to_name(self, app, &erp).await;
        let user_direct_name = user
            .get("name")
            .or_else(|| user.get("realName"))
            .or_else(|| user.get("nickName"))
            .or_else(|| user.get("userName"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        let org_name = user
            .get("org")
            .and_then(|o| o.get("name"))
            .or_else(|| user.get("deptName"))
            .or_else(|| user.get("orgName"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .unwrap_or("")
            .to_string();
        let email = user
            .get("email")
            .or_else(|| user.get("userEmail"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .unwrap_or("")
            .to_string();

        let real_name = cap_name
            .or_else(|| {
                if resolved_name.is_empty() {
                    None
                } else {
                    Some(resolved_name)
                }
            })
            .or(user_direct_name)
            .unwrap_or_else(|| {
                if !org_name.is_empty() {
                    org_name.clone()
                } else {
                    erp.clone()
                }
            });

        let synced_at = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();

        let capacity = match cap_raw {
            Value::Object(mut obj) if !obj.is_empty() => {
                let has_uname = obj
                    .get("userName")
                    .and_then(|v| v.as_str())
                    .map(|s| !s.trim().is_empty())
                    .unwrap_or(false);
                if !has_uname {
                    obj.insert("userName".to_string(), Value::String(real_name.clone()));
                }
                let val_num = obj
                    .get("personalDeliveryCapacity")
                    .and_then(val_as_f64)
                    .unwrap_or(0.0);
                let std_num = obj
                    .get("personalDeliveryCapacityStandard")
                    .and_then(val_as_f64)
                    .unwrap_or(0.0);
                let qualified = obj
                    .get("isQualified")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                Self::log(
                    app,
                    false,
                    format!(
                        "📊 已自动同步个人交付产能：{real_name} · 产能 {:.4} / 基准 {:.2} ({})",
                        val_num,
                        std_num,
                        if qualified { "已达标" } else { "未达标" }
                    ),
                );
                Value::Object(obj)
            }
            _ => Value::Null,
        };

        {
            let mut st = self.state.write().await;
            st.current_user = Some(user.clone());
        }
        Ok(json!({
            "user": user,
            "realName": real_name,
            "orgName": org_name,
            "erp": erp,
            "email": email,
            "memberCount": members.len(),
            "syncedAt": synced_at,
            "capacity": capacity,
        }))
    }

    pub async fn stop_running(&self, app: &AppHandle) -> Result<(), String> {
        self.stop_flag.store(true, Ordering::SeqCst);
        emit_app_log(app, "⏹ 已发送中止信号给后台任务");
        Ok(())
    }

    pub async fn restart(&self, app: &AppHandle) -> Result<(), String> {
        self.stop_flag.store(false, Ordering::SeqCst);
        self.reset_caches().await;
        let settings = load_settings_sync(app)?;
        let api_cfg = load_api_config_sync(app).unwrap_or_default();
        self.apply_settings_and_api_config(&settings, api_cfg).await;
        *self.initialized.lock().await = true;
        Ok(())
    }

    pub fn clear_stop(&self) {
        self.stop_flag.store(false, Ordering::SeqCst);
    }

    pub fn is_stopped(&self) -> bool {
        self.stop_flag.load(Ordering::SeqCst)
    }

    pub async fn call(
        &self,
        app: &AppHandle,
        id: String,
        method: &str,
        params: Value,
    ) -> Result<Value, String> {
        self.ensure_initialized(app).await?;
        super::dispatch(self, Some(app), &id, method, params).await
    }
}
