param(
  [switch]$SkipWebBuild,
  [ValidateSet("debug", "release")]
  [string]$BuildMode = "release"
)

$ErrorActionPreference = "Stop"
$HarmonyDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $HarmonyDir
$RawDistDir = Join-Path $HarmonyDir "entry\src\main\resources\rawfile\dist"

Write-Host "[1/3] 准备 LifeWork 前端产物..." -ForegroundColor Cyan
if (-not $SkipWebBuild) {
  Push-Location $RepoRoot
  try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "npm run build failed" }
  } finally {
    Pop-Location
  }
}

$WebDist = Join-Path $RepoRoot "dist"
if (-not (Test-Path (Join-Path $WebDist "index.html"))) {
  throw "未找到 $WebDist\index.html，请先运行 npm run build"
}

Write-Host "[2/3] 同步前端静态资源到 HarmonyOS rawfile/dist..." -ForegroundColor Cyan
if (Test-Path $RawDistDir) {
  Get-ChildItem -Path $RawDistDir -Force | Where-Object { $_.Name -ne ".gitkeep" } | Remove-Item -Recurse -Force
} else {
  New-Item -ItemType Directory -Path $RawDistDir -Force | Out-Null
}
Copy-Item -Path (Join-Path $WebDist "*") -Destination $RawDistDir -Recurse -Force
Write-Host "已同步前端资源至: $RawDistDir" -ForegroundColor Green

Write-Host "[3/3] 检查 HarmonyOS hvigorw 构建工具..." -ForegroundColor Cyan
$hvigor = Get-Command hvigorw -ErrorAction SilentlyContinue
if (-not $hvigor) {
  $hvigor = Get-Command hvigorw.bat -ErrorAction SilentlyContinue
}
if ($hvigor) {
  Push-Location $HarmonyDir
  try {
    & $hvigor.Source assembleHap --mode module -p product=default -p buildMode=$BuildMode --no-daemon
    if ($LASTEXITCODE -ne 0) { throw "hvigorw assembleHap failed" }
    Write-Host "HAP 构建完成！输出目录：$HarmonyDir\entry\build\default\outputs\default\" -ForegroundColor Green
  } finally {
    Pop-Location
  }
} else {
  Write-Host "未检测到全局 hvigorw CLI。" -ForegroundColor Yellow
  Write-Host "前端资源已全部内嵌完成！请直接用 DevEco Studio 5.0+ 打开目录：$HarmonyDir" -ForegroundColor Yellow
  Write-Host "然后点击 Build -> Build Hap(s)/APP(s) -> Build Hap(s) 即可生成 HarmonyOS NEXT (PC/平板/手机) .hap 安装包。" -ForegroundColor Yellow
}
