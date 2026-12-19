# LifeWork Studio · HarmonyOS NEXT（鸿蒙 PC / 平板 / 手机）客户端

本目录是 **LifeWork Studio** 的官方 **HarmonyOS NEXT (API 12 / 5.0.0 Stage Model)** ArkTS 工程，原生适配：

- **鸿蒙电脑（`2in1`）**（支持全屏 / 分屏 / 悬浮自由窗口）
- **鸿蒙平板（`tablet`）**
- **鸿蒙手机（`phone`）**

## 内置核心能力

1. **离线完整运行**：前端 React + Vite 产物直接内嵌于 `entry/src/main/resources/rawfile/dist/`，零外网依赖即可秒开运行。
2. **鸿蒙原生桥接（`window.lwHarmonyBridge`）**：
   - 自动识别 `HarmonyOS NEXT` 设备形态（2in1 PC / 平板 / 手机）
   - 原生唤起系统浏览器打开外部链接（`ohos.want.action.viewData`）
   - 原生系统轻提示与返回键 WebView 历史栈拦截
3. **跨端离线存储引擎**：
   - 在鸿蒙沙盒内直接支持多工作空间、待办、项目、番茄专注、每日时间线与复盘、习惯打卡、身心修整、财务记账、笔记片段、零代码连接器，以及 **92 款全离线百宝箱工具**（含 71 款 FWPT 常用工具 + 会计/设计师/教师/程序员/运营/HR 职业专属工具包）。

## 快速构建 `.hap` 安装包

### 方式一：直接使用 GitHub Release 发布的预打包工程（最简单）

1. 从 [GitHub Releases](https://github.com/wmsir/worklife-public/releases) 下载 `LifeWork-<version>-harmonyos-next-project.zip`（**已预内置最新编译好的前端 `rawfile/dist/`**，无需安装 Node.js）。
2. 解压后使用 **DevEco Studio 5.0+** 打开目录。
3. 在 `File -> Project Structure -> Signing Configs` 勾选自动签名（或配置您的华为签名证书）。
4. 点击 **Build -> Build Hap(s)/APP(s) -> Build Hap(s)** 或直接点击 **Run** 部署到鸿蒙电脑 / 平板 / 手机。

### 方式二：从源码一键同步并构建

- **Windows PowerShell**：
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\harmonyos\build-hap.ps1
  ```
- **macOS / Linux**：
  ```bash
  bash ./harmonyos/build-hap.sh
  ```

若系统已配置华为 Command Line Tools（`hvigorw` 在 `PATH` 中），脚本将自动完成 `npm run build`、资源同步并直接输出 `.hap` 到 `harmonyos/entry/build/default/outputs/default/`。
