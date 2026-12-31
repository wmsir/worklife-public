# Changelog

All notable changes to **LifeWork Studio** are documented in this file.

## [0.9.4] - 2026-12-31 (Prevent QR Code Obstruction in Login Window)

### Fixed
- **QR Code Login Notice Obstruction (`src-tauri/src/login.rs`)**:
  - Restricted the injected HTTP login notice banner in `LOGIN_INIT_SCRIPT` strictly to the top-level document (`window.self === window.top`), preventing WebView2 from injecting the floating prompt inside nested SSO / WeChat QR-code `<iframe>` elements where it overlapped the QR code.
  - Moved the top-frame notice from top-center to a compact, click-to-dismiss bottom-right corner pill (`×` button, auto-removes from DOM after 3.6s) with automatic QR/canvas/iframe overlap avoidance and compact-viewport suppression so it can never cover the QR code.

## [0.9.3] - 2026-12-25 (Direct Electronic Policy / Guarantee JSON & Base64 to PDF Parser)

### Added
- **Direct JSON / Base64 to PDF Parse Mode in Policy Preview (`/work/policy-preview`)**:
  - Added a dedicated **「JSON / Base64 解析 PDF」** mode alongside **「API 接口调试」** so users can directly paste complete electronic policy/guarantee JSON responses (e.g. `{"responseCode":"0000","errorMessage":"success","base64FileData":"JVBERi0..."}`), Data URIs, or raw Base64 strings—or import/drag-and-drop `.json` / `.txt` files or 1-click paste from clipboard—to decode, preview, open in system reader, and save as PDF completely offline.
  - Added smart recursive extraction (`parsePolicyPdfInput` in `src/lib/policyTools.ts` and `extract_pdf_base64_from_text` in `src-tauri/src/policy_tools.rs`) supporting `base64FileData`, `fileData`, `pdfBase64`, `fileBase64`, `pdfData`, `elecPolicyData`, `guaranteeData`, nested `data`/`result` structures, UTF-8 BOM stripping, URL-safe Base64, escaped slashes, and unescaped-newline fallback.
  - Added PDF version detection, page count display, and `%%EOF` truncation warning banner inside `PolicyPdfPreview.tsx`, plus browser download fallback for Web/HarmonyOS builds.
- **Universal Toolbox Tool (`pdf-base64-parser`)**:
  - Added **「电子保单/保函 Base64 转 PDF」** to **常用百宝箱 → 文档与 PDF** (`src/components/toolbox/fwptPdfTools.tsx` & `toolRegistry.ts`) so any workspace (even with GS plugin disabled) can parse and save PDF Base64/JSON offline.

## [0.9.2] - 2026-12-25 (Preserve Policy Preview Edits Across Business Type Switches)

### Fixed
- **Per-Business-Type Persistent Drafts in Policy Preview (`/work/policy-preview`)**:
  - Switching between **电子保函** (`guarantee`) and **电子保单** (`policy`) now saves the current type's latest edits and restores the target type's latest modified values (URL, Method, Params, Headers, Body, File Prefix) instead of overwriting back to initial factory defaults.
  - Added `presetDrafts` persistence to `policy_tools_config.json` (`src-tauri/src/policy_tools.rs`) plus automatic debounced + unmount persistence so edits survive page switches and app restarts.
  - Clicking **「重置」** now resets only the currently active business type while preserving the other business type's saved modifications.

## [0.9.1] - 2026-12-24 (One-Click Git Commit Message Copy Across All Task Views)

### Improved
- **Unified Git Commit Specification Copy (`#任务号 任务名称`, e.g. `#XA_NOAT-0005451 需求名称`)**:
  - Added canonical `formatGitCommitMessage(code, name)` helper in `src/lib/wtx.ts` preventing duplicate `#` prefixes.
  - **任务台账 (`/work/ledger`)**: Upgraded the bare `#` icon in both table rows and Kanban cards to an unmistakable `#Git` copy pill button, and updated the batch copy bar label to `复制 Git 提交规范 (#任务号 名称)`.
  - **填报与检查 (`/work/report`)**: Added inline row-level copy buttons (`编号` / `名称` / `#Git`), a `复制 Git 提交规范` batch toolbar button, and a `复制 Git 提交规范 (#编号 名称)` right-click context menu entry.
  - **创建分支 (`/work/branch`)、任务流转 (`/work/flow`)、提交 MR (`/work/mr`) 与任务详情 (`/work/task/:code`)**: Added 1-click `复制 Git 提交规范` buttons so developers can immediately copy `#任务号 任务名称` at any stage of the workflow.

## [0.9.0] - 2026-12-23 (Unified GS Company Plugin Architecture)

### Added
- **Unified GS Company Plugin Suite (`builtin.pack.gs`)**:
  - Consolidated all GS-company-specific capabilities into one dedicated, plug-and-play **GS 公司专属插件套件 (`builtin.pack.gs`)** governing 5 fine-grained sub-modules:
    1. **GS DevOps 研发全流程** (`builtin.pack.devops`: 工时填报、7:3 研运比、流转检查单、缺报提醒、团队统计、Git 分支/MR、接口规则、登录卡与后台会话保活)
    2. **GS 考勤打卡与加班费核算** (`builtin.pack.attendance`: 年度考勤日历、顶栏考勤胶囊、多年度历史归档加班费、后台心跳与漏卡提醒)
    3. **GS 保险保函与出单流水线** (`builtin.pack.insurance_policy`: 保函/保单预览与一键出单流水线)
    4. **GS 企业微信内网推送** (`builtin.pack.wechat`: WebService / Webhook 消息模板推送)
    5. **GS 腾讯文档与智能表格** (`builtin.pack.tencent_docs`: 腾讯文档 MCP 与智能表格同步)
  - Turning OFF the single **GS 公司专属插件** master switch immediately unloads all GS navigation items, topbar badges, sidebar login card, GS settings panels (DevOps/Git/WeChat/Cookie count/legacy import/R&D ratio), and stops all GS background keep-alive/heartbeat loops while preserving universal workspace functionality cleanly for non-GS companies.
  - Newly created custom company workspaces now default to **GS Plugin OFF** (with an explicit opt-in checkbox for GS teams), and Onboarding Wizard cleanly labels the GS preset as **「GS 公司专属全功能版」**.
- **Plugin Route Guard (`PluginRouteGuard.tsx`)**:
  - Direct navigation to any disabled GS or optional plugin route now displays a clean empty-state card with 1-click enable (when not in personal mode) instead of mounting inactive company screens.
- **Lossless `schema_version = 5` Migration (`workspaces.rs`)**:
  - Existing GS workspaces with any legacy DevOps/Attendance/Policy/WeChat/Tencent Docs plugins enabled are automatically upgraded to enable `builtin.pack.gs` with zero data loss; non-GS and generic workspaces stay completely GS-free.
  - Legacy `.lwpack.json` imports containing GS sub-plugins automatically upgrade to include `builtin.pack.gs`.

## [0.8.1] - 2026-12-22 (Break-Lock Pre-Lock Window Restoration)

### Fixed
- **Exact Pre-Lock Window & Focus Restoration on Break Exit (`break_lock.rs`, `BreakLockOverlay.tsx`)**:
  - When exiting the full-screen break lock (via **「提前结束休息」**, **「推迟 X 分钟」**, hold/math emergency unlock, `Esc`, or break completion), LifeWork now restores the exact window state from before the break started without popping up or flashing the LifeWork main window:
    - If LifeWork was minimized, it returns directly to the taskbar/dock minimized (`SW_SHOWMINNOACTIVE`) and restores foreground focus to your previous application.
    - If LifeWork was hidden, it hides cleanly and restores focus to your previous application.
    - If LifeWork was open in the background behind another application (e.g. IDE, browser, office suite), it hands foreground focus back to your previous window (`SetForegroundWindow`) and sinks LifeWork behind open windows (`HWND_BOTTOM` without activation).
    - If LifeWork itself was your active foreground window before lock, it restores to its original normal/maximized/fullscreen state.
  - Awaits `exit_break_lock_window` before unmounting the break overlay so the main dashboard never flashes during transition.

## [0.8.0] - 2026-12-19 (Multi-Platform Clients: Windows / macOS / Linux / HarmonyOS NEXT)

### Added
- **macOS Native Desktop Clients (Apple Silicon `aarch64` & Intel `x64`)**:
  - Official macOS `.dmg` drag-to-Applications installers built in CI (`LifeWork_0.8.0_aarch64.dmg` & `LifeWork_0.8.0_x64.dmg`), targeting macOS 11.0+ with native `icon.icns`.
  - Native macOS integrations: `$HOME/Documents/LifeWork` default data directory, `caffeinate -u` anti-sleep keep-alive, `pmset displaysleepnow` break-lock workstation lock, native Finder folder opening via `tauri-plugin-opener`, POSIX `curl` WebDAV engine, and POSIX `sh` L3 external plugin sample.
- **Linux Native Desktop Clients (`x64`)**:
  - Official Linux `.AppImage`, `.deb`, and `.rpm` packages built on Ubuntu 22.04 for broad glibc compatibility across Ubuntu, Debian, Fedora, Arch, Deepin/UOS, and Kylin.
  - Native Linux integrations: `$HOME/Documents/LifeWork` default data directory, `loginctl` / `xdg-screensaver` / `gnome-screensaver-command` / `dm-tool` workstation lock, `xdg-screensaver reset` keep-alive, `xdg-open` folder launch, and system `curl` WebDAV sync.
- **HarmonyOS NEXT Client (鸿蒙 PC `2in1` / 平板 `tablet` / 手机 `phone`)**:
  - Complete HarmonyOS NEXT API 12 (5.0.0 Stage Model) ArkTS client project under `harmonyos/` (`EntryAbility.ets`, `Index.ets`, `module.json5`, `build-profile.json5`, `build-hap.ps1`, `build-hap.sh`, `harmonyos/README.md`) with native `window.lwHarmonyBridge` JSBridge (device detection, system browser launch, native toast, back navigation).
  - New **Cross-Platform Offline Web / HarmonyOS Runtime (`src/lib/webFallback.ts` + `src/lib/runtimePlatform.ts`)** enabling LifeWork to run standalone inside HarmonyOS NEXT ArkUI `Web` with full local persistence for Workspaces, Todos, Projects, Focus Pomodoro, Daily Timeline & Review, Habits, Self-Care, Finance, Notes, Connectors, and all 92 offline Toolbox utilities.
  - CI automatically bundles the ready-to-compile HarmonyOS NEXT project with freshly built frontend assets embedded (`LifeWork_0.8.0_harmonyos-next-project.zip`).
- **OS-Aware Release Updater & Multi-Platform CI Matrix**:
  - `check_latest_release` automatically selects the matching download asset for Windows (`.exe`), macOS Apple Silicon (`aarch64.dmg`), macOS Intel (`x64.dmg`), Linux (`.AppImage`/`.deb`/`.rpm`), or HarmonyOS (`harmonyos-next-project.zip`).
  - Settings page now displays the detected client OS/runtime badge and multi-platform client download strip.
  - Unified GitHub Actions multi-platform pipeline producing all 4 platform families + combined `SHA256SUMS.txt` on every tagged release.

## [0.7.0] - 2026-12-19 (FWPT 71-in-1 Offline Toolbox & Multi-Profession Persona Suites — 92 Tools)

### Added
- **Complete FWPT 71-in-1 Offline Toolbox Packed Locally (`/tools`)**:
  - Packaged all 71 utilities from `fwpt.cn/tools` across all 9 categories (`数据与 SQL 12` · `编码与安全 12` · `文本与正则 17` · `图像多媒体 6` · `文档与 PDF 4` · `数学与工程 3` · `网络探针 7` · `商业金融 4` · `生活实用 6`) with zero cloud upload:
    - Real offline QR Code generator & local image decoder (`qrcode` + `jsqr`), real offline PDF split/extract/merge/text/metadata-sanitizer (`pdf-lib`), HTML5 Canvas image converter/compressor/resizer/watermark/9-grid-splitter/pixel-eyedropper, Web Crypto AES-256-GCM/CBC, MD5+SHA hasher, Web Audio Morse buzzer, SQL DDL-to-Entity, YAML/XML/JSON/CSV converters, LCS Diff, Regex Studio & Cheatsheet, Markdown GFM preview, Cron predictor, CIDR/Ports/HTTP/UA/IP probe, Mortgage/Tax/Compound/Car Loan, Workday Calendar, Unit Converter, BMI/BMR, Currency Exchange, Stopwatch, and Decision Wheel.
- **21 Profession-Specific Persona Tools Across 6 Plug-and-Play Packs**:
  - **会计 / 财务套件 (`builtin.pack.persona_accounting`, 5 tools)**: VAT Tax-Inclusive/Exclusive Splitter with RMB Uppercase, Batch Invoice/Reimbursement RMB Uppercase & Summary, Fixed Asset Depreciation (Straight-Line / DDB / SYD + CSV), Bank-to-Ledger Reconciliation Diff, and Employer Cost + Annual Bonus Tax Cliff Optimizer.
  - **设计师 / 新媒体套件 (`builtin.pack.persona_designer`, 4 tools)**: Brand 50–900 Palette & WCAG AA/AAA Contrast Checker, Typographic Scale & 300DPI mm/px Converter, Aspect Ratio & UI Grid Column Calculator, and SVG Minifier + Glassmorphism CSS Lab.
  - **老师 / 教培套件 (`builtin.pack.persona_teacher`, 4 tools)**: Class Score Distribution & Ranking Analyzer (+ CSV), Classroom No-Repeat Random Roll Call & Balanced Grouping (local roster memory), Smart Classroom Seating Chart & Weekly Row Rotation (+ CSV), and Multi-Dimension Term Comment Batch Generator.
  - **程序员增强 (`builtin.pack.devtools`, +2 tools)**: Linux Chmod Permission Matrix & JSON-to-TS/Java/Go/Python Dataclass Generator.
  - **运营 / 产品 / 商务套件 (`builtin.pack.persona_ops`, 3 tools)**: Ad ROI / Margin / Breakeven Calculator, A/B Test Z-Score & p-value Significance Checker, and Batch UTM Link Builder.
  - **行政 / HR / 法务套件 (`builtin.pack.persona_hr`, 3 tools)**: China Labor Law N/N+1/2N Severance & Annual Leave Calculator, Contract Probation Cap & 30-Day Renewal Reminder Calculator, and Fair Team Duty Roster (+ CSV) & Meeting Cost Estimator.
- **Panoramic 92-Tool Hall + Dual-Pane Focused Workbench**:
  - Instant search, Persona quick-filter pills, 15 category chips, starred favorites, recent tool history, lazy-loaded code-split bundles, and 1-click plug-and-play Persona Pack toggles in both `/tools` and `/workspaces` (automatic `schema_version = 4` migration).

## [0.6.1] - 2026-12-18 (Legacy Enterprise Compatibility & First-Class Company Profile Config)

### Added
- **Direct Company Profile Configuration in System Settings (`/settings`)**:
  - New prominent **「当前公司与工作空间配置」** panel allowing instant editing of Company/Organization Name (`companyName`), Workspace Display Name (`name`), Sidebar Work Group Title (`navGroupTitle`), Standard Work Hours (`workStartTime` / `workEndTime`, with 1-click sync to Break-Lock & Attendance), R&D/Ops Target Ratio (`rdRatioTarget`), Theme Accent Color, and Description directly on the existing enterprise workspace.
  - Inline plugin status pills with a 1-click **「一键启用全部企业功能」** recovery button and quick workspace switcher.
- **Company Branding Reflection Across UI & Reports**:
  - Configured `companyName` is immediately reflected in the sidebar workspace switcher card, DevOps login card header, `/work/*` breadcrumbs, browser/window title (`<Company> · LifeWork`), and daily work report Markdown headings (`## 📋 工作日报 · <Company> · <Date>`).
  - Onboarding Wizard now allows specifying an optional Company/Organization Name and preserves existing customizations on `enterprise-default`.
  - Workspaces page adds an explicit **「编辑名称」** button on every card, exposes R&D target ratio in the edit modal, and provides 1-click enable-all-plugins.

### Fixed
- **Lossless Multi-Company Snapshot Isolation (`workspaces.rs`)**:
  - Extended `WorkspaceSnapshot` with backward-compatible optional snapshots for `attendance.json`, `policy_tools_config.json`, and `tencent_docs.json` (plus resetting attendance runtime session verification on switch), guaranteeing 100% lossless round-trip when switching between your primary company workspace, Personal Mode, or additional companies without leaking credentials.
- **Zero-Interference Upgrade Guard for Existing Company Users (`App.tsx`)**:
  - Hardened the first-run onboarding trigger so any existing user with configured DevOps IP/space/projects/reviewers/WeChat, saved cookies/lastUser, notes, habits, countdowns, finance records, or customized workspace profiles is never interrupted by the first-run wizard.

## [0.6.0] - 2026-12-18 (Phase 4 · Cross-Industry & Commercial Release)

### Added
- **Zero-Code Cross-Company HTTP/JSONPath Connector (`/connectors`)**:
  - Workspace-isolated declarative REST connector engine (`src-tauri/src/connectors.rs`) supporting `GET/POST/PUT/PATCH/DELETE`, `Bearer`/`API Key`/`Basic` auth, dynamic form parameters, JSON-safe `{{work_report}}` / `{{full_review}}` / `{{today}}` variable interpolation, and pure-Rust JSONPath/dot-path extraction with 1-click "Import to Today Todo".
  - 7 cross-industry built-in presets: Feishu Bot, DingTalk Bot, Generic WeCom Bot, GitHub Issues/PR, GitLab MRs, Jira JQL Issues, and Generic Enterprise REST/ERP.
- **L3 External Plugin & `.xyplugin.json` Runtime (`.lifework/plugins/`)**:
  - Sandboxed execution of local script plugins (`.lwplugin.json`), Web/tool launch for `fwpt.cn`-compatible `.xyplugin.json` manifests, direct `.lwpack.json` import, and 1-click sample plugin scaffolding.
- **Cross-Industry Presets & First-Run Onboarding Wizard**:
  - 5 industry/role presets (Personal Life, General Office/Ops/Finance/Sales, Software Engineer, Creator/Designer/Consultant, Enterprise Full Suite), non-intrusive for existing users and re-openable anytime from Workspaces/Settings.
  - 5 new cross-industry schedule templates in `templates.rs` (General Project Delivery, Marketing Event, Monthly Finance Closing, Content Creation, Sales Bid) with 1-click non-destructive import in `/templates`.
- **Eye-Comfort Themes, Font Scaling & Commercial Release Polish**:
  - 3 calibrated visual themes (Classic Light, Warm Paper, Sage Eye-Care) + 3 global font scales (`100% / 106% / 112%`) persisted locally.
  - Live GitHub Releases update checker in Settings, FWPT.CN commercial licensing & copyright card, and embedded Windows `VS_VERSION_INFO` metadata in `LifeWork.exe`.
  - Cross-industry copy polish across `Layout`, `TodayPage`, `SettingsPage`, and `ShortcutsModal`.

## [0.5.0] - 2026-12-18 (Phase 3 · Self-Care Studio & `fwpt.cn` Utility Packs)

### Added
- **Personal Self-Care & Maintenance Center (`/life/self-care`)**: Visual 4-7-8 / Box / 4-2-6 breathing pacer with soft Web Audio chimes, hydration tracker with 7-day trend, guided eye-care/stretch micro-routines, energy/mood check-in, and personal periodic maintenance/renewal ledger — all synchronized into the Unified Daily Timeline.
- **Pluggable `fwpt.cn` Offline Utility Packs (`/tools`)**:
  - Always-on Life & Finance calculators (Mortgage comparison, China cumulative income tax, Compound investing, BMI/BMR/hydration sync, Decision wheel).
  - Pluggable DevTools pack (`builtin.pack.devtools`): LCS line Diff, Regex Studio, offline JWT decoder, WebCrypto SHA-1/256/512, CSPRNG password generator, 5/6-field Cron predictor, JSON-to-TS/Java/Go codegen, CIDR subnet calculator, and Port/HTTP dictionary.

## [0.4.0] - 2026-12-18 (Phase 2 · Pomodoro Focus Studio & Unified Daily Timeline)

### Added
- **Pomodoro Focus Studio (`/focus`)**: Circular SVG timer, task/todo binding, 25/5/15 cycles, pure Web Audio procedural ambient soundscapes (rain, cafe, wind, pink noise), 7-day stacked charts, streak counter, top tasks, and manual backfill.
- **Unified Daily Timeline & Auto-Review (`/today?tab=timeline`)**: Chronological aggregation of Pomodoro sessions, manual time blocks, todos, habits, journal, and attendance with Work/Life/Self-Care ratio bar, sanitized Work Daily Report, and Full Daily Review with 1-click write to Daily Journal.

## [0.3.0] - 2026-12-17 (Phase 1 · Pluggable Architecture & Multi-Company Workspaces)

### Added
- **Modular Plugin Registry & Multi-Company Isolation (`/workspaces`)**: Pure Personal Mode, Generic Work Mode, Enterprise Workspace, isolated `.lifework/workspaces/<id>/snapshot.json`, redacted `.lwpack.json` export/import, and plugin-gated navigation and background heartbeats.
