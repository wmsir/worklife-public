# LifeWork Studio — 跨行业插拔式全平台工作与生活管理工作台

> **Windows / macOS / Linux / 鸿蒙 HarmonyOS NEXT 多端支持 · 生活独立纯净 · 公司配置化插拔 · 100% 本地数据主权**

**LifeWork Studio** 是基于 **Tauri v2 + React 19 + TypeScript + Rust + Tailwind CSS v4 + ArkTS (HarmonyOS NEXT)** 打造的轻量级多端工作与生活一体化平台：

| 平台 | 发布产物 | 支持架构 / 设备 |
|---|---|---|
| **Windows** | `LifeWork.exe`（单文件便携版，免安装/免注册表） | Windows 10 / 11 (x64) |
| **macOS** | `LifeWork_<ver>_aarch64.dmg` / `LifeWork_<ver>_x64.dmg` | macOS 11+ (Apple Silicon & Intel) |
| **Linux** | `.AppImage` / `.deb` / `.rpm` | Ubuntu / Debian / Fedora / Deepin / Kylin (x64) |
| **HarmonyOS NEXT** | `LifeWork_<ver>_harmonyos-next-project.zip`（含已编译前端，DevEco Studio 一键出 `.hap`） | 鸿蒙 PC (`2in1`) / 平板 (`tablet`) / 手机 (`phone`) |

无论你是**互联网研发、运营/市场、财务/行政、销售/商务、自由创作者/设计师，还是专注个人生活自律的学生与居家用户**，都可以通过「**行业场景向导** + **三级插拔式架构**」按需装配属于自己的专属工作台。

---

## 核心架构：生活独立化 · 公司配置化 · 统一每日汇总

```text
┌────────────────────────────────────────────────────────────────────────────┐
│  统一每日枢纽（今日行动清单 + 统一每日时间轴与复盘 + 番茄专注工作室）         │
├─────────────────────────────────┬──────────────────────────────────────────┤
│  独立生活域（全离线 · 零工作干扰）│  可插拔工作域（按公司/行业自由组装）     │
│  • 身心修整（呼吸/饮水/拉伸）    │  • L1 内置插件按需开关（9 大模块）        │
│  • 周期保养与证件续期台账        │  • L2 零代码 .lwpack.json 公司包导入导出 │
│  • 习惯打卡 / 倒数日 / 每日简记  │  • L2 跨公司 HTTP/JSONPath 通用连接器    │
│  • 轻记账 / 预算 / 固定账单      │  • L3 .lifework/plugins/ 本地脚本与      │
│  • 生活财务健康测算（房贷/个税）  │    fwpt.cn 兼容 .xyplugin.json 运行时    │
└─────────────────────────────────┴──────────────────────────────────────────┘
```

---

## 核心功能一览

### 1. 五大行业场景向导 & 多公司隔离工作空间（`/workspaces`）
- **首次启动场景向导**：10 秒选择适合自己的预设方案（纯个人生活与成长 / 通用职场全行业办公 / 软件研发工程师 / 独立创作者与咨询 / 企业内网全功能版），老用户平滑兼容零打扰。
- **多公司档案物理隔离**：不同公司的接口地址、凭据、工作时间与启用插件隔离存放在 `.lifework/workspaces/<id>/`，切换工作空间或切回「纯个人生活模式」时自动保存快照并卸载企业菜单、顶栏徽章与后台心跳。
- **团队一键共享**：支持脱敏导出 `.lwpack.json` 公司配置包，同事导入即可拥有同款配置。

### 2. 番茄专注工作室 & 统一每日时间轴复盘（`/focus`, `/today`）
- **番茄专注工作室 (`/focus`)**：圆形 SVG 计时环、经典 `25/5/15` 及自定义节律、绑定待办/任务自动归类（工作 / 生活 / 自我修整）、零依赖 Web Audio 程序化氛围白噪音（雨声 / 咖啡馆 / 林间微风 / 粉噪）、近 7 天投入分布图表、连续专注天数及手动补记。
- **统一每日时间轴与复盘 (`/today?tab=timeline`)**：按日期自动聚合**番茄专注、手动时间块、待办事项、习惯打卡、身心修整、每日简记与考勤打卡**，可视化展示工作 / 生活 / 自我修整时间配比。
- **双视角一键导出**：自动生成**纯工作日报**（严格脱敏过滤生活隐私，可直接贴群/推送）与**完整每日复盘**（一键写入对应日期的每日简记 Markdown）。
- **全景月历与全行业排期模板 (`/calendar`, `/templates`)**：内置 2024–2027 年中国法定节假日/调休/农历黄历，内置研发、通用项目交付、运营活动、财务月度结账、自媒体创作、商务投标及生活筹备等多行业排期模板，自动跳过周末与法定节假日。

### 3. 个人身心修整与周期保养中心（`/life/self-care`, `/life/*`）
- **可视化呼吸减压引导器**：内置 `4-7-8 助眠减压`、`4-4-4-4 方块呼吸`、`4-2-6 轻快恢复` 动态呼吸圆环与柔音节拍。
- **饮水补给站 & 工间微拉伸**：自定义每日饮水目标与单杯容量、近 7 天饮水趋势、护眼 20-20-20 / 肩颈释放 / 起身活血倒计时跟练与精力温度打卡，全部自动汇入每日时间轴。
- **个人周期保养与续期台账**：管理牙刷刷头、空调/净水器滤芯、车辆保养、年度体检、证件续期等周期事项，逾期/14 天临期提醒，一键完成自动按周期顺延下次日期。
- **生活概览、简记与轻记账 (`/life/overview`, `/life/journal`, `/life/finance`)**：心情日记 Markdown 归档、月度预算监控、固定账单按月幂等入账及防公式注入 CSV 导出。

### 4. 个人工具与 `fwpt.cn` 插拔式离线百宝箱（`/tools`）
- **全模式常驻生活财务工具**：房贷等额本息 vs 等额本金对比、中国新版累计预扣个税 12 月明细、复利定投测算、BMI/BMR/TDEE 代谢与饮水目标同步、随机决策助手、时间戳与法定工作日推算、URL/Base64/UUID/人民币大写金额。
- **可插拔开发者工具包 (`builtin.pack.devtools`)**：批量单号去重 SQL 拼接、JSON 美化排序、逐行 LCS 代码 Diff、正则表达式工作室、JWT 离线解码、WebCrypto SHA-1/256/512、CSPRNG 强密码批量生成、5/6 位 Cron 触发时间预测、JSON 转 TypeScript/Java/Go 实体、CIDR 子网计算与常用端口/HTTP 状态码离线字典。

### 5. 跨公司零代码连接器 & L3 本地插件运行时（`/connectors`, `/workspaces`）
- **零代码 HTTP / JSONPath 连接器 (`/connectors`)**：按工作空间隔离，内置 7 套跨行业预设——**飞书群机器人、钉钉群机器人、企业微信群机器人、GitHub Issues/PR、GitLab Merge Requests、Jira 工单与通用 REST/ERP 查询**。支持 `{{work_report}}` / `{{full_review}}` / `{{today}}` 系统变量一键推送日报，并支持将 JSONPath 提取结果一键转为今日待办。
- **L3 外部插件运行时 (`.lifework/plugins/`)**：支持运行本地脚本插件（`.lwplugin.json`，受控路径沙箱 + 超时保护）、装载 `.lwpack.json` 配置包及兼容 `fwpt.cn` `.xyplugin.json` Web 工具清单，内置「一键生成示例插件」。

### 6. 护眼体验、本地备份与商业级桌面细节
- **三套护眼主题与高分屏字号缩放**：纯净清爽白 / 暖纸护眼米 / 豆沙护眼绿 + `100% / 106% / 112%` 全局缩放；内置可配置工作时间与强制/弹性解锁策略的护眼休息锁屏。
- **安全备份与在线版本检查 (`/backup`, `/settings`)**：支持本地同步盘增量镜像、WebDAV 直连 UTF-8 ZIP 加密快照与 Zip-Slip 安全恢复；设置页内置 GitHub Releases 最新版本检查与一键下载。

---

## 本地开发与构建

```bash
# 安装前端依赖
npm ci

# 启动桌面端热更新开发
npm run tauri dev

# 代码规范检查与前端生产构建
npm run lint
npm run build

# 运行 Rust 后端全量单元测试
cargo test --manifest-path src-tauri/Cargo.toml --lib

# 打包单文件便携版 Windows EXE
npm run app:portable

# 打包 macOS (.dmg) / Linux (.AppImage, .deb, .rpm)
npx tauri build

# 同步前端产物并构建 HarmonyOS NEXT (.hap)
powershell -ExecutionPolicy Bypass -File ./harmonyos/build-hap.ps1   # Windows
bash ./harmonyos/build-hap.sh                                         # macOS / Linux
```

---

## 数据安全与便携说明

- 全部数据默认存储于可执行文件同级的 `.lifework` 目录（或用户自定义数据根目录），以人类可读的 JSON / Markdown 文件保存，无云端锁定、无强制账号登录。
- 建议在「网盘备份 (`/backup`)」中启用定期本地同步盘镜像或 WebDAV ZIP 快照备份。

---

## 📄 开源协议与商业授权 / License

> Required Notice: Copyright (c) 2026 FWPT.CN (wmsir) (https://fwpt.cn)

本项目采用 **「源码可见 · 非商用免费 + 商业授权 / 收益分成」** 双协议模式：

- **非商业使用**：源码基于 [PolyForm Noncommercial License 1.0.0](./LICENSE) 开放，允许个人学习、研究与非商业自用，**严禁任何未经授权的商业使用、商用分发、SaaS 托管或广告/内购/订阅变现**。
- **商业授权与企业定制**：如需企业商用部署、白标定制或收益分成合作，请查阅 [COMMERCIAL-LICENSE.md](./COMMERCIAL-LICENSE.md) 并联系版权方 **FWPT.CN (wmsir)**（邮箱：`admin@fwpt.cn` ｜ 官网：https://fwpt.cn）。
