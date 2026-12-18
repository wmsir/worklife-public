# Changelog

All notable changes to **LifeWork Studio** are documented in this file.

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
