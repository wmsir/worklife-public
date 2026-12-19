#!/usr/bin/env bash
set -euo pipefail

BUILD_MODE="${1:-release}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
RAW_DIST="${SCRIPT_DIR}/entry/src/main/resources/rawfile/dist"

echo "[1/3] 构建 LifeWork 前端产物..."
if [[ "${SKIP_WEB_BUILD:-0}" != "1" ]]; then
  (cd "${REPO_ROOT}" && npm run build)
fi

if [[ ! -f "${REPO_ROOT}/dist/index.html" ]]; then
  echo "ERROR: 未找到 ${REPO_ROOT}/dist/index.html，请先运行 npm run build" >&2
  exit 1
fi

echo "[2/3] 同步前端产物到 HarmonyOS rawfile/dist..."
mkdir -p "${RAW_DIST}"
find "${RAW_DIST}" -mindepth 1 ! -name '.gitkeep' -exec rm -rf {} +
cp -R "${REPO_ROOT}/dist/." "${RAW_DIST}/"
echo "已同步前端资源至: ${RAW_DIST}"

echo "[3/3] 检查 hvigorw 构建工具..."
if command -v hvigorw >/dev/null 2>&1; then
  (cd "${SCRIPT_DIR}" && hvigorw assembleHap --mode module -p product=default -p "buildMode=${BUILD_MODE}" --no-daemon)
  echo "HAP 构建完成！输出目录：${SCRIPT_DIR}/entry/build/default/outputs/default/"
else
  echo "未检测到全局 hvigorw CLI。"
  echo "前端资源已同步完成！请用 DevEco Studio 5.0+ 打开目录：${SCRIPT_DIR}"
  echo "点击 Build -> Build Hap(s)/APP(s) -> Build Hap(s) 即可打包 HarmonyOS NEXT (PC/平板/手机) .hap。"
fi
