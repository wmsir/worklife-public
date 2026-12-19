export type ClientOsKind = "windows" | "macos" | "linux" | "harmonyos" | "web";
export type ClientRuntimeKind = "tauri" | "harmonyos" | "web";

export interface HarmonyNativeBridge {
  getPlatformInfo?: () => string;
  openExternalUrl?: (url: string) => boolean;
  showToast?: (message: string) => void;
  saveTextFile?: (fileName: string, content: string) => boolean;
  getAppVersion?: () => string;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: {
      invoke?: unknown;
    };
    lwHarmonyBridge?: HarmonyNativeBridge;
  }
}

export interface ClientPlatformInfo {
  os: ClientOsKind;
  runtime: ClientRuntimeKind;
  label: string;
  shortBadge: string;
  downloadButtonLabel: string;
  deviceType: string;
}

export function isTauriRuntime(): boolean {
  if (typeof window === "undefined") return false;
  return typeof window.__TAURI_INTERNALS__?.invoke === "function";
}

export function isHarmonyRuntime(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.lwHarmonyBridge === "object" && window.lwHarmonyBridge !== null) {
    return true;
  }
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  return /OpenHarmony|HarmonyOS/i.test(ua);
}

export function detectClientPlatform(): ClientPlatformInfo {
  if (isHarmonyRuntime()) {
    let deviceType = "HarmonyOS NEXT";
    try {
      const raw = window.lwHarmonyBridge?.getPlatformInfo?.();
      if (raw) {
        const parsed = JSON.parse(raw) as { deviceType?: string };
        if (parsed.deviceType) deviceType = `HarmonyOS NEXT (${parsed.deviceType})`;
      }
    } catch {
      // ignore bridge parse failure
    }
    return {
      os: "harmonyos",
      runtime: "harmonyos",
      label: deviceType,
      shortBadge: "鸿蒙客户端",
      downloadButtonLabel: "获取鸿蒙新版",
      deviceType,
    };
  }

  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  const platform =
    typeof navigator !== "undefined" ? (navigator.platform || "").toLowerCase() : "";
  const tauri = isTauriRuntime();
  const runtime: ClientRuntimeKind = tauri ? "tauri" : "web";

  if (platform.includes("mac") || /Macintosh|Mac OS X/i.test(ua)) {
    return {
      os: "macos",
      runtime,
      label: tauri ? "macOS 桌面端" : "macOS Web 预览",
      shortBadge: tauri ? "macOS 原生版" : "macOS Web",
      downloadButtonLabel: "下载新版 DMG",
      deviceType: "macOS",
    };
  }

  if (platform.includes("win") || /Windows/i.test(ua)) {
    return {
      os: "windows",
      runtime,
      label: tauri ? "Windows 桌面端" : "Windows Web 预览",
      shortBadge: tauri ? "Windows 桌面版" : "Windows Web",
      downloadButtonLabel: "下载新版 EXE",
      deviceType: "Windows",
    };
  }

  if (platform.includes("linux") || /Linux|X11/i.test(ua)) {
    return {
      os: "linux",
      runtime,
      label: tauri ? "Linux 桌面端" : "Linux Web 预览",
      shortBadge: tauri ? "Linux 原生版" : "Linux Web",
      downloadButtonLabel: "下载新版 Linux 包",
      deviceType: "Linux",
    };
  }

  return {
    os: "web",
    runtime,
    label: tauri ? "跨平台桌面端" : "独立浏览器端",
    shortBadge: tauri ? "桌面端" : "浏览器端",
    downloadButtonLabel: "下载新版客户端",
    deviceType: "Desktop",
  };
}
