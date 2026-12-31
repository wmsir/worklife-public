use serde::Serialize;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use uuid::Uuid;

use crate::settings::{load_settings_sync, save_settings_sync, CookieRec};
use crate::sidecar::{emit_app_log, Sidecar};
use crate::worktime::api_config::{load_api_config_sync, probe_url, ApiConfig, ProbeResult};
use crate::worktime::client::{
    cookie_domain_matches, cookie_list_fingerprint, is_devops_auth_expired_error,
    merge_cookies_in_place,
};

static LOGIN_WATCH_GEN: AtomicU64 = AtomicU64::new(0);

const LOGIN_INIT_SCRIPT: &str = r#"
(function () {
  if (window.__lwLoginInitInstalled) return;
  window.__lwLoginInitInstalled = true;

  var isTopFrame = false;
  try {
    isTopFrame = window.self === window.top;
  } catch (_) {
    isTopFrame = false;
  }

  var noticeTimer = null;
  var removeTimer = null;

  function dismissNotice() {
    if (noticeTimer) {
      clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    if (removeTimer) {
      clearTimeout(removeTimer);
      removeTimer = null;
    }
    var el = document.getElementById("__lw_http_notice_banner");
    if (!el) return;
    el.style.opacity = "0";
    el.style.pointerEvents = "none";
    removeTimer = setTimeout(function () {
      var cur = document.getElementById("__lw_http_notice_banner");
      if (cur && cur.parentNode) cur.parentNode.removeChild(cur);
    }, 240);
  }

  function hasVisualOverlap(boxLeft, boxTop, boxRight, boxBottom) {
    try {
      var nodes = document.querySelectorAll("iframe, canvas, img, svg");
      for (var i = 0; i < nodes.length; i++) {
        var r = nodes[i].getBoundingClientRect();
        if (r.width < 90 || r.height < 90) continue;
        // Ignore full-page background images/containers
        if (r.width > window.innerWidth * 0.85 && r.height > window.innerHeight * 0.85) continue;
        var hit = !(r.right <= boxLeft || r.left >= boxRight || r.bottom <= boxTop || r.top >= boxBottom);
        if (hit) return true;
      }
    } catch (_) {}
    return false;
  }

  function showNonBlockingNotice(msg) {
    try {
      // Never inject any floating banner inside nested iframes (e.g. SSO QR-code iframe)
      if (!isTopFrame) return;
      var text = String(msg || "").trim();
      if (!text) return;
      var attach = function () {
        var vw = window.innerWidth || 0;
        var vh = window.innerHeight || 0;
        // Skip floating toast on narrow/compact viewports where window title already conveys guidance
        if (vw < 520 || vh < 420) return;

        var host = document.body || document.documentElement;
        if (!host) return;

        var estW = Math.min(440, Math.max(240, vw - 32));
        var estH = 44;
        var marginR = 16;
        var marginB = 14;
        var anchorSide = "right";
        if (hasVisualOverlap(vw - marginR - estW, vh - marginB - estH, vw - marginR, vh - marginB)) {
          if (!hasVisualOverlap(marginR, vh - marginB - estH, marginR + estW, vh - marginB)) {
            anchorSide = "left";
          } else {
            // Both bottom corners overlap visual elements (e.g. QR code/canvas); skip banner completely
            return;
          }
        }

        if (removeTimer) {
          clearTimeout(removeTimer);
          removeTimer = null;
        }

        var el = document.getElementById("__lw_http_notice_banner");
        if (!el) {
          el = document.createElement("div");
          el.id = "__lw_http_notice_banner";
          el.title = "点击关闭提示";
          el.onclick = dismissNotice;
          host.appendChild(el);
        }

        el.style.cssText = [
          "position:fixed",
          "bottom:" + marginB + "px",
          anchorSide === "right" ? "right:" + marginR + "px" : "left:" + marginR + "px",
          "z-index:2147483647",
          "pointer-events:auto",
          "cursor:pointer",
          "display:inline-flex",
          "align-items:center",
          "gap:8px",
          "max-width:min(440px,calc(100vw - 32px))",
          "padding:7px 12px",
          "border-radius:10px",
          "background:rgba(15,23,42,0.88)",
          "color:#f8fafc",
          "font:500 12px/1.4 'Microsoft YaHei',system-ui,sans-serif",
          "box-shadow:0 8px 24px rgba(15,23,42,0.22)",
          "border:1px solid rgba(148,163,184,0.3)",
          "transition:opacity 0.22s ease",
          "opacity:1"
        ].join(";");

        el.textContent = "";
        var span = document.createElement("span");
        span.textContent = text;
        var closeBtn = document.createElement("span");
        closeBtn.textContent = "×";
        closeBtn.style.cssText = "font-size:14px;line-height:1;opacity:0.75;padding-left:2px;flex-shrink:0;";
        el.appendChild(span);
        el.appendChild(closeBtn);

        if (noticeTimer) clearTimeout(noticeTimer);
        noticeTimer = setTimeout(dismissNotice, 3600);
      };
      if (document.body || document.documentElement) {
        attach();
      } else {
        window.addEventListener("DOMContentLoaded", attach, { once: true });
      }
    } catch (_) {}
  }

  var origAlert = typeof window.alert === "function" ? window.alert.bind(window) : null;
  var origConfirm = typeof window.confirm === "function" ? window.confirm.bind(window) : null;
  var httpRe = /http|https|安全|不安全|协议|加密|证书|扫码|内网/i;

  window.alert = function (msg) {
    var s = String(msg || "");
    if (window.location && (window.location.protocol === "http:" || httpRe.test(s))) {
      showNonBlockingNotice("提示：" + (s || "当前为 HTTP 内网登录，请直接扫码/输入账号，成功后将自动关闭"));
      return;
    }
    if (origAlert) {
      try { origAlert(msg); } catch (_) {}
    }
  };

  window.confirm = function (msg) {
    var s = String(msg || "");
    if (window.location && (window.location.protocol === "http:" || httpRe.test(s))) {
      showNonBlockingNotice("提示：" + (s || "当前使用 HTTP 连接，已自动允许继续"));
      return true;
    }
    return origConfirm ? origConfirm(msg) : true;
  };

  if (isTopFrame && window.location && window.location.protocol === "http:") {
    var triggerInitialNotice = function () {
      showNonBlockingNotice("HTTP 内网连接：直接扫码或输入账号登录，成功后自动同步并关闭弹窗");
    };
    if (document.readyState === "loading") {
      window.addEventListener("DOMContentLoaded", triggerInitialNotice, { once: true });
    } else {
      triggerInitialNotice();
    }
  }
})();
"#;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginWindowResult {
    pub opened: bool,
    pub is_http: bool,
    pub probe: ProbeResult,
}

fn configured_api_config(app: &AppHandle) -> ApiConfig {
    load_api_config_sync(app).unwrap_or_default()
}

fn emit_login_closed(app: &AppHandle) {
    let _ = app.emit("login-window-closed", json!({ "closed": true }));
}

fn emit_login_succeeded(app: &AppHandle, info: &Value) {
    let _ = app.emit("login-succeeded", info);
}

fn map_tauri_cookie(c: tauri::webview::Cookie<'_>, host_only: &str) -> CookieRec {
    CookieRec {
        name: c.name().to_string(),
        value: c.value().to_string(),
        domain: c
            .domain()
            .map(|d| d.trim().to_string())
            .filter(|d| !d.is_empty())
            .unwrap_or_else(|| host_only.to_string()),
        path: c
            .path()
            .map(|p| p.trim().to_string())
            .filter(|p| !p.is_empty())
            .unwrap_or_else(|| "/".to_string()),
    }
}

pub fn collect_host_cookies_from_window(
    win: &WebviewWindow,
    api_cfg: &ApiConfig,
) -> Vec<CookieRec> {
    let host_only = api_cfg.host_only();
    let base_host = api_cfg.base_host();
    let probe_urls = [
        api_cfg.login_url(),
        format!("{base_host}/"),
        format!("{base_host}/codingRoot/"),
        format!("{base_host}/devops-api/webapi/mergeRequests"),
        format!("{base_host}/devops-api/arch/api/v1/user/info"),
    ];

    let mut merged: Vec<CookieRec> = Vec::new();
    for u_str in probe_urls {
        if let Ok(u) = u_str.parse::<tauri::Url>() {
            if let Ok(list) = win.cookies_for_url(u) {
                let updates: Vec<(CookieRec, bool)> = list
                    .into_iter()
                    .map(|c| (map_tauri_cookie(c, &host_only), false))
                    .collect();
                merge_cookies_in_place(&mut merged, &updates);
            }
        }
    }

    // Also inspect all WebView2 cookies matching the configured host/parent domain so
    // path-scoped cookies (e.g. /devops-api/webapi, /codingRoot) are never dropped.
    if let Ok(all) = win.cookies() {
        let updates: Vec<(CookieRec, bool)> = all
            .into_iter()
            .filter(|c| {
                let dom = c.domain().unwrap_or("");
                dom.trim().is_empty()
                    || cookie_domain_matches(dom, &host_only, &host_only)
                    || dom.contains(&host_only)
            })
            .map(|c| (map_tauri_cookie(c, &host_only), false))
            .collect();
        merge_cookies_in_place(&mut merged, &updates);
    }

    merged
}

pub fn collect_host_cookies_from_app(app: &AppHandle, api_cfg: &ApiConfig) -> Vec<CookieRec> {
    let mut merged = Vec::new();
    for label in ["login", "main"] {
        if let Some(win) = app.get_webview_window(label) {
            let list = collect_host_cookies_from_window(&win, api_cfg);
            let updates: Vec<(CookieRec, bool)> = list.into_iter().map(|c| (c, false)).collect();
            merge_cookies_in_place(&mut merged, &updates);
        }
    }
    merged
}

fn cookies_fingerprint(cookies: &[CookieRec]) -> String {
    cookie_list_fingerprint(cookies)
}

async fn apply_cookies_and_whoami(
    app: &AppHandle,
    cookies: Vec<CookieRec>,
) -> Result<Value, String> {
    let state = app.state::<Sidecar>();
    state.ensure_initialized(app).await?;
    // Pre-validate cookies before mutating active session state so pasting an invalid/expired
    // cookie fails cleanly without wiping an active session or firing a spurious logout event.
    state.probe_cookies_user_only(&cookies).await?;
    state
        .call(
            app,
            format!("setck-{}", Uuid::new_v4()),
            "__set_cookies",
            json!({ "cookies": cookies }),
        )
        .await?;

    let info = state
        .call(
            app,
            format!("whoami-{}", Uuid::new_v4()),
            "__whoami",
            json!({}),
        )
        .await?;

    let mut cfg = load_settings_sync(app)?;
    cfg.cookies = cookies;
    cfg.last_user = Some(info.clone());
    save_settings_sync(app, &cfg)?;

    let real_name = info
        .get("realName")
        .and_then(|v| v.as_str())
        .unwrap_or("已登录");
    let org_name = info
        .get("orgName")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if org_name.is_empty() {
        emit_app_log(app, format!("✅ DevOps 登录成功：{real_name}"));
    } else {
        emit_app_log(app, format!("✅ DevOps 登录成功：{real_name}（{org_name}）"));
    }
    emit_login_succeeded(app, &info);
    Ok(info)
}

fn spawn_login_watcher(
    app: AppHandle,
    api_cfg: ApiConfig,
    watch_id: u64,
    coding_sync_mode: bool,
) {
    tauri::async_runtime::spawn(async move {
        let state = app.state::<Sidecar>();
        let _ = state.ensure_initialized(&app).await;
        let mut last_failed_fp = String::new();
        let mut coding_warmup_started = coding_sync_mode;
        let mut coding_warmup_ticks = 0u32;

        for _ in 0..250 {
            tokio::time::sleep(Duration::from_millis(if coding_warmup_started {
                700
            } else {
                1200
            }))
            .await;
            if LOGIN_WATCH_GEN.load(Ordering::SeqCst) != watch_id {
                break;
            }
            let Some(win) = app.get_webview_window("login") else {
                break;
            };
            let cookies = collect_host_cookies_from_window(&win, &api_cfg);
            if cookies.is_empty() {
                continue;
            }
            let fp = cookies_fingerprint(&cookies);
            if fp.is_empty() {
                continue;
            }
            if !coding_warmup_started && fp == last_failed_fp {
                continue;
            }

            if state.probe_cookies_user_only(&cookies).await.is_ok() {
                // Verify whether Coding/Git WebAPI is already authorized too
                let final_cookies = match state.probe_webapi_cookies(&cookies).await {
                    Ok(merged) => Some(merged),
                    Err(_) => {
                        if !coding_warmup_started {
                            coding_warmup_started = true;
                            coding_warmup_ticks = 0;
                            let coding_url_str = format!("{}/codingRoot/", api_cfg.base_host());
                            if let Ok(coding_url) = coding_url_str.parse::<tauri::Url>() {
                                emit_app_log(
                                    &app,
                                    "🔑 DevOps 主会话已就绪，正在自动访问 /codingRoot/ 同步代码库(Git/MR)授权...",
                                );
                                let _ = win.navigate(coding_url);
                            }
                            continue;
                        }
                        coding_warmup_ticks += 1;
                        if coding_sync_mode {
                            // In explicit coding sync mode, wait until user completes auth or 25 ticks (~17s)
                            if coding_warmup_ticks < 25 {
                                continue;
                            }
                            None
                        } else if coding_warmup_ticks < 10 {
                            // In normal login mode, wait up to ~7s for /codingRoot/ SSO to finish
                            continue;
                        } else {
                            emit_app_log(
                                &app,
                                "ℹ️ 已同步 DevOps 主会话（代码库子会话暂未返回 200，若提交 MR 提示 401 可点击「同步代码库授权」）",
                            );
                            Some(cookies)
                        }
                    }
                };

                let Some(ready_cookies) = final_cookies else {
                    if coding_sync_mode && coding_warmup_ticks >= 25 {
                        // Keep window open for user manual login if still 401; reset counter so it retries on cookie change
                        last_failed_fp = fp;
                        coding_warmup_ticks = 0;
                    }
                    continue;
                };

                if LOGIN_WATCH_GEN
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
                match apply_cookies_and_whoami(&app, ready_cookies).await {
                    Ok(_) => {
                        let _ = win.close();
                        emit_login_closed(&app);
                        emit_app_log(
                            &app,
                            if coding_sync_mode {
                                "🚪 代码库(Git/MR)授权同步成功，已更新会话 Cookie 并自动关闭窗口"
                            } else {
                                "🚪 扫码/网页登录成功，已自动同步个人基础数据、代码库授权与交付产能并关闭登录弹窗"
                            },
                        );
                    }
                    Err(e) => {
                        emit_app_log(&app, format!("⚠️ 自动同步登录信息失败：{e}"));
                    }
                }
                break;
            } else {
                last_failed_fp = fp;
            }
        }
    });
}

async fn open_devops_window_at(
    app: AppHandle,
    target_url_str: String,
    window_title: String,
    force: bool,
    coding_sync_mode: bool,
) -> Result<LoginWindowResult, String> {
    let api_cfg = configured_api_config(&app);
    let is_http = target_url_str.to_ascii_lowercase().starts_with("http://");
    let host_only = api_cfg.host_only();

    let probe = if !force {
        let res = probe_url(&target_url_str, api_cfg.rules.connect_check_timeout_ms).await;
        if !res.reachable {
            LOGIN_WATCH_GEN.fetch_add(1, Ordering::SeqCst);
            if let Some(stale) = app.get_webview_window("login") {
                let _ = stale.close();
            }
            emit_login_closed(&app);
            emit_app_log(
                &app,
                format!("⚠️ DevOps 内网不可达 ({target_url_str})：{}", res.message),
            );
            return Ok(LoginWindowResult {
                opened: false,
                is_http,
                probe: res,
            });
        }
        res
    } else {
        let port_u16 = api_cfg
            .effective_port()
            .parse::<u16>()
            .unwrap_or(if api_cfg.normalized_scheme() == "https" {
                443
            } else {
                80
            });
        ProbeResult {
            reachable: true,
            url: target_url_str.clone(),
            host: host_only.clone(),
            port: port_u16,
            status_code: None,
            latency_ms: 0,
            reason_kind: "forced".to_string(),
            message: "已跳过连通检测，强制打开网页窗口".to_string(),
        }
    };

    let url: tauri::Url = target_url_str
        .parse()
        .map_err(|e| format!("无效登录 URL {target_url_str}: {e}"))?;

    let watch_gen = LOGIN_WATCH_GEN.fetch_add(1, Ordering::SeqCst) + 1;

    if let Some(win) = app.get_webview_window("login") {
        let _ = win.set_title(&window_title);
        let _ = win.navigate(url);
        let _ = win.show();
        let _ = win.set_focus();
        spawn_login_watcher(app.clone(), api_cfg, watch_gen, coding_sync_mode);
        emit_app_log(
            &app,
            format!("🔑 已打开 DevOps 授权窗口: {target_url_str}"),
        );
        return Ok(LoginWindowResult {
            opened: true,
            is_http,
            probe,
        });
    }

    let win = WebviewWindowBuilder::new(&app, "login", WebviewUrl::External(url))
        .title(&window_title)
        .inner_size(1100.0, 800.0)
        .initialization_script(LOGIN_INIT_SCRIPT)
        .build()
        .map_err(|e| format!("打开登录窗口失败: {e}"))?;

    let app_ev = app.clone();
    win.on_window_event(move |event| {
        if matches!(
            event,
            WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed
        ) {
            LOGIN_WATCH_GEN.fetch_add(1, Ordering::SeqCst);
            emit_login_closed(&app_ev);
        }
    });

    spawn_login_watcher(app.clone(), api_cfg, watch_gen, coding_sync_mode);

    emit_app_log(
        &app,
        if coding_sync_mode {
            format!("🔑 已打开代码库(Coding)授权窗口: {target_url_str}（如已登录将自动完成授权并关闭）")
        } else if is_http {
            format!("🔑 已打开 DevOps HTTP 登录窗口: {target_url_str}（提示：直接使用无需确认，登录后自动同步代码库并关闭）")
        } else {
            format!("🔑 已打开 DevOps 登录窗口: {target_url_str} ({})", probe.message)
        },
    );
    Ok(LoginWindowResult {
        opened: true,
        is_http,
        probe,
    })
}

#[tauri::command]
pub async fn open_login_window(
    app: AppHandle,
    force: Option<bool>,
) -> Result<LoginWindowResult, String> {
    let api_cfg = configured_api_config(&app);
    let url_str = api_cfg.login_url();
    let title = format!(
        "登录 DevOps（{}，扫码/账号登录成功后将自动同步并关闭窗口）",
        api_cfg.base_host()
    );
    open_devops_window_at(app, url_str, title, force.unwrap_or(false), false).await
}

#[tauri::command]
pub async fn sync_coding_session(
    app: AppHandle,
    force: Option<bool>,
) -> Result<LoginWindowResult, String> {
    let api_cfg = configured_api_config(&app);
    let url_str = format!("{}/codingRoot/", api_cfg.base_host());
    let title = format!(
        "同步代码库(Git/MR)授权（{}，完成验证后将自动同步并关闭窗口）",
        api_cfg.base_host()
    );
    open_devops_window_at(app, url_str, title, force.unwrap_or(false), true).await
}

#[tauri::command]
pub async fn close_login_window(app: AppHandle) -> Result<bool, String> {
    LOGIN_WATCH_GEN.fetch_add(1, Ordering::SeqCst);
    if let Some(win) = app.get_webview_window("login") {
        let _ = win.close();
        emit_login_closed(&app);
        emit_app_log(&app, "❎ 已关闭 DevOps 登录弹窗");
        Ok(true)
    } else {
        emit_login_closed(&app);
        Ok(false)
    }
}

#[tauri::command]
pub async fn capture_login_cookies(app: AppHandle) -> Result<Value, String> {
    let win = app
        .get_webview_window("login")
        .ok_or_else(|| "请先点击「扫码/网页登录」打开登录窗口".to_string())?;

    let api_cfg = configured_api_config(&app);
    let cookies = collect_host_cookies_from_window(&win, &api_cfg);
    if cookies.is_empty() {
        return Err("未捕获到登录 Cookie，请确认已在打开的窗口中完成登录".to_string());
    }

    LOGIN_WATCH_GEN.fetch_add(1, Ordering::SeqCst);
    let info = apply_cookies_and_whoami(&app, cookies).await?;
    let _ = win.close();
    emit_login_closed(&app);
    Ok(info)
}

#[tauri::command]
pub async fn set_cookie_string(app: AppHandle, s: String) -> Result<Value, String> {
    let api_cfg = configured_api_config(&app);
    let host_only = api_cfg.host_only();
    let trimmed_all = s.trim().replace(['\r', '\n'], "");
    let stripped = if trimmed_all.len() >= 7 && trimmed_all[..7].eq_ignore_ascii_case("cookie:") {
        trimmed_all[7..].trim()
    } else {
        trimmed_all.as_str()
    };
    let mut cookies = Vec::new();
    for part in stripped.split(';') {
        let trimmed = part.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once('=') {
            let name = k.trim().to_string();
            let value = v.trim().to_string();
            if !name.is_empty() {
                cookies.push(CookieRec {
                    name,
                    value,
                    domain: host_only.clone(),
                    path: "/".to_string(),
                });
            }
        }
    }
    if cookies.is_empty() {
        return Err("Cookie 字符串格式无效（示例：key1=val1; key2=val2）".to_string());
    }
    let info = apply_cookies_and_whoami(&app, cookies).await?;
    let state = app.state::<Sidecar>();
    let _ = state.recover_webapi_session_on_401(Some(&app)).await;
    Ok(info)
}

#[tauri::command]
pub async fn auto_login(app: AppHandle) -> Result<Value, String> {
    let api_cfg = configured_api_config(&app);
    let mut cookies: Vec<CookieRec> = Vec::new();

    if let Ok(cfg) = load_settings_sync(&app) {
        if !cfg.cookies.is_empty() {
            cookies = cfg.cookies;
        }
    }

    let webview_cookies = collect_host_cookies_from_app(&app, &api_cfg);
    if !webview_cookies.is_empty() {
        let updates: Vec<(CookieRec, bool)> = webview_cookies
            .into_iter()
            .map(|c| (c, false))
            .collect();
        merge_cookies_in_place(&mut cookies, &updates);
    }

    if cookies.is_empty() {
        return Err(
            "未检测到已缓存的 DevOps 登录会话，请点击「网页/扫码登录」或「粘贴 Cookie」登录"
                .to_string(),
        );
    }

    let state = app.state::<Sidecar>();
    state.ensure_initialized(&app).await?;
    if let Err(err) = state.probe_cookies_user_only(&cookies).await {
        if is_devops_auth_expired_error(&err) {
            if let Ok(mut cfg) = load_settings_sync(&app) {
                if !cfg.cookies.is_empty() || cfg.last_user.is_some() {
                    cfg.cookies.clear();
                    cfg.last_user = None;
                    let _ = save_settings_sync(&app, &cfg);
                }
            }
            state.set_cookies(Vec::new()).await;
            return Err(format!(
                "缓存的 DevOps 登录凭据已失效（{err}），已自动清理旧凭据，请重新「网页/扫码登录」或粘贴最新 Cookie"
            ));
        }
        return Err(err);
    }

    apply_cookies_and_whoami(&app, cookies).await
}

#[tauri::command]
pub async fn whoami(app: AppHandle) -> Result<Value, String> {
    let state = app.state::<Sidecar>();
    state.ensure_initialized(&app).await?;
    // When not yet verified in this session (e.g. app startup offline check), run a fast
    // single-shot silent probe first so offline startups don't spam retry/network logs.
    if !state.is_authenticated().await {
        let cookies = state.cookies_snapshot().await;
        if cookies.is_empty() {
            return Err("未登录：请先登录 DevOps".to_string());
        }
        if let Err(err) = state.probe_cookies_user_only(&cookies).await {
            if is_devops_auth_expired_error(&err) {
                state
                    .handle_devops_session_expired(Some(&app), &err)
                    .await;
            }
            return Err(err);
        }
    }
    let info = state
        .call(
            &app,
            format!("whoami-{}", Uuid::new_v4()),
            "__whoami",
            json!({}),
        )
        .await?;
    if let Ok(mut cfg) = load_settings_sync(&app) {
        cfg.last_user = Some(info.clone());
        let _ = save_settings_sync(&app, &cfg);
    }
    Ok(info)
}

#[tauri::command]
pub async fn logout(app: AppHandle) -> Result<(), String> {
    let mut cfg = load_settings_sync(&app)?;
    cfg.cookies.clear();
    cfg.last_user = None;
    save_settings_sync(&app, &cfg)?;

    let state = app.state::<Sidecar>();
    let _ = state
        .call(
            &app,
            format!("logout-{}", Uuid::new_v4()),
            "__set_cookies",
            json!({ "cookies": [] }),
        )
        .await;
    emit_app_log(&app, "🚪 已退出 DevOps 登录");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::LOGIN_INIT_SCRIPT;

    #[test]
    fn test_login_init_script_guards_subframes_and_avoids_qr_obstruction() {
        // Must only render visual banners in the top-level document, never inside QR iframes.
        assert!(LOGIN_INIT_SCRIPT.contains("window.self === window.top"));
        assert!(LOGIN_INIT_SCRIPT.contains("if (!isTopFrame) return;"));
        // Must not pin a top-center banner that overlaps login headers/QR codes.
        assert!(!LOGIN_INIT_SCRIPT.contains("\"top:12px\""));
        assert!(!LOGIN_INIT_SCRIPT.contains("\"translateX(-50%)\""));
        // Must anchor to bottom corner with visual overlap avoidance and click-to-dismiss cleanup.
        assert!(LOGIN_INIT_SCRIPT.contains("\"bottom:\" + marginB + \"px\""));
        assert!(LOGIN_INIT_SCRIPT.contains("hasVisualOverlap"));
        assert!(LOGIN_INIT_SCRIPT.contains("el.onclick = dismissNotice;"));
        assert!(LOGIN_INIT_SCRIPT.contains("removeChild(cur)"));
    }
}
