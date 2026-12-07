# LifeWork Studio（工作与生活管理工作台）

面向个人与研发团队的一体化桌面工作台，基于 **Tauri v2 + React 19 + TypeScript + Rust + Tailwind CSS v4** 构建，支持本地数据目录便携迁移、离线台账、工作协同（DevOps / Git / 工时 / 考勤）与个人生活效率管理，并支持打包为单文件便携版 `LifeWork.exe`。

---

## 核心功能模块

### 1. 今日工作台与任务规划
- **今日聚焦 (`/today`)**：支持 `@时间 !优先级 #标签 /重复` 速记语法，聚合今日/逾期待办、今日习惯打卡、倒数日及今日考勤打卡状态。
- **全部待办 (`/todos`) & 全景月历 (`/calendar`)**：列表与优先级看板双视图、中国法定节假日/调休/农历黄历展示（已内置 2024–2027 年官方放假与调休数据）。
- **排期模板 (`/templates`)**：支持内置及自定义项目排期模板（自动跳过周末与法定节假日、支持工作日历实时预览）。
- **项目树与本地文件空间 (`/project/:id`)**：支持多级工作/生活项目目录、本地文件读写与安全回收站（删除项目及文件自动归档至 `.lifework/trash/`）。
- **专注番茄钟与护眼锁屏**：全屏悬浮计时、桌面休眠唤醒不漂移的真实时间戳倒计时、强制/弹性护眼休息提醒。

### 2. 研发工作协同 (`/work/*`)
- **考勤打卡查看与忘打卡提醒 (`/work/attendance`)**：
  - 集成考勤查询接口，结合法定节假日/调休与请假区间自动排除非出勤日，精准识别 **未打卡 / 待打卡 / 缺少上班卡或下班卡 / 补卡**。
  - 内置扫码登录窗口自动捕获 `X-token` 与后台 **300 秒（5 分钟）** 定时保活心跳。
  - 支持超过晚间提醒时间桌面弹窗提示、一键生成「补卡核实待办」、以及 **SOAP WebService 短信/微信提醒下发**。
- **工时填报与缺报检查 (`/work/report`, `/work/miss`, `/work/team`)**：动态配置接口规则与每日标准工时，支持按迭代筛选任务卡片与当前迭代汇总/补报排期、批量生成声明计划、个人与团队日历缺报排查及企微通知。
- **流程流转与 Git 协同 (`/work/flow`, `/work/branch`, `/work/mr`)**：卡片状态流转、附件快速上传、批量创建分支与提交/审批 MR。
- **离线任务台账 & 工作周报 (`/work/ledger`, `/work/weekly`, `/work/task/:code`)**：任务文件夹与 `task.json` / `requirement.md` 同步、规范化数据库变更脚本目录（`SQL/01_DDL`、`SQL/02_DML`、`SQL/03_回滚/{DDL,DML}`）支持多方言模板生成与正向 SQL 智能推导对应回滚 SQL 及一键配对切换、可配置化周报导出（自由勾选与排序任务编号、任务名称、进度%、遇到的问题、是否需要协助等字段，支持 `.md` / `.txt` / UTF-8 BOM `.csv` 导出与预设方案）、对接腾讯文档 MCP / 智能表格 Webhook (`/tencent-docs`)。
- **保函/保单预览 (`/work/policy-preview`) & 一键出单流水线 (`/work/policy-pipeline`)**：原生 Rust HTTP 直连免跨域与完整 `Cookie` 传递，支持电子保函/电子保单接口调试、三级流水线（清保单缓存 → 清模板缓存 → 下载预览 PDF）及 PDF 内嵌预览/另存为。

### 3. 生活空间与实用工具 (`/life/*`)
- **生活概览、日记、收支与固定账单 (`/life/overview`, `/life/journal`, `/life/finance`)**：心情日记归档、月度预算监控、固定账单按月幂等入账及防公式注入 CSV 导出。
- **便签与代码片段 (`/notes`) & 常用百宝箱 (`/tools`)**：支持全文检索定位与一键复制统计。
- **本地镜像 / UTF-8 ZIP 备份与安全恢复 (`/backup`)**：支持本地同步盘与 WebDAV 定时备份，并支持从 ZIP 快照安全校验恢复（含 Zip-Slip 防护、CRC32 校验与恢复前自动生成 `.lifework` 安全快照）。

---

## 本地开发与验证

### 环境要求
- Node.js 20+ / 24+
- Rust Toolchain（Windows 支持 `x86_64-pc-windows-msvc` 或 `x86_64-pc-windows-gnu` + WebView2）

### 常用命令

```bash
# 安装前端依赖
npm ci

# 启动桌面端热更新开发
npm run tauri dev

# 代码规范检查与类型检查
npm run lint
npx tsc -b

# 构建前端产物
npm run build

# 运行 Rust 后端单元测试
cargo test --manifest-path src-tauri/Cargo.toml --lib

# 打包单文件便携版 Windows EXE
npm run app:portable
```

---

## 数据安全与便携说明

- 工作区数据默认保存在可执行文件同级的 `.lifework`（或用户自定义的数据根目录），业务数据与配置均为明文 JSON / Markdown，方便离线迁移与版本控制。
- 强烈建议在「网盘备份 (`/backup`)」中开启定时本地镜像或 WebDAV ZIP 快照备份。

---

## 📄 开源协议与商业授权 / License

> Required Notice: Copyright (c) 2026 FWPT.CN (wmsir) (https://fwpt.cn)

本项目采用 **「源码可见 · 禁止商用 + 商业授权 / 收益分成」** 双协议模式：

- **非商业使用**：源码基于 [PolyForm Noncommercial License 1.0.0](./LICENSE) 开放，允许个人学习、研究与非商业自用，**严禁任何未经授权的商业使用、商用分发、SaaS 托管或广告/内购/订阅变现**。
- **商业授权与分成合作**：如需商用部署、二次开发变现或游戏/产品联运，请先查阅 [COMMERCIAL-LICENSE.md](./COMMERCIAL-LICENSE.md) 并联系版权方 **FWPT.CN (wmsir)** 取得书面商业授权或签署收益分成合作协议（邮箱：`admin@fwpt.cn` ｜ 官网：https://fwpt.cn）。
