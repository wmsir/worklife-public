import type {
  PolicyKvEntry,
  PolicyPipelineState,
  PolicyPreviewPresetDraft,
  PolicyPreviewState,
  PolicyRawSubLabel,
  PolicyToolsConfig,
} from "./types";

export const GUARANTEE_PRESET = {
  preset: "guarantee" as const,
  url: "http://9.23.28.27:8080/policycenter/service/platform/docking/dowloadElectronicsGuarantee",
  rawBody: JSON.stringify(
    {
      loginName: "220204199100000011",
      policyNo: "6618072026110106000222",
      businessType: "1",
      newFlag: "1",
      guaranteFlag: true,
      jointBusinessCode: "PXT",
    },
    null,
    4,
  ),
  filePrefix: "电子保函",
};

export const POLICY_PRESET = {
  preset: "policy" as const,
  url: "http://9.23.28.27:8080/policycenter/service/platform/docking/dowloadPolicy",
  rawBody: JSON.stringify(
    {
      loginName: "110101199502010013",
      policyNo: "6618072026440705000028",
      businessType: "1",
      jointBusinessCode: "YYDS11202048577536",
    },
    null,
    4,
  ),
  filePrefix: "电子保单",
};

export const RAW_SUBTYPE_OPTIONS: Array<{ label: PolicyRawSubLabel; ct: string }> = [
  { label: "Text", ct: "text/plain" },
  { label: "JSON", ct: "application/json" },
  { label: "JavaScript", ct: "application/javascript" },
  { label: "HTML", ct: "text/html" },
  { label: "XML", ct: "application/xml" },
];

export function getRawSubContentType(label: PolicyRawSubLabel): string {
  return RAW_SUBTYPE_OPTIONS.find((o) => o.label === label)?.ct ?? "text/plain";
}

export function defaultPreviewHeaders(): PolicyKvEntry[] {
  return [
    { on: true, key: "Content-Type", value: "text/plain" },
    { on: true, key: "Cookie", value: "route=1d156d4aed6bcb565a99826f7a1b5c37" },
    { on: true, key: "Accept", value: "application/json, */*" },
  ];
}

export function normalizePolicyPresetKey(preset?: string): "guarantee" | "policy" {
  return preset === "policy" ? "policy" : "guarantee";
}

function cloneKvEntries(list: PolicyKvEntry[]): PolicyKvEntry[] {
  return list.map((item) => ({ ...item }));
}

export function extractPresetDraft(preview: PolicyPreviewState): PolicyPreviewPresetDraft {
  return {
    method: preview.method,
    url: preview.url,
    params: cloneKvEntries(preview.params),
    headers: cloneKvEntries(preview.headers),
    bodyType: preview.bodyType,
    rawSubLabel: preview.rawSubLabel,
    rawBody: preview.rawBody,
    formData: cloneKvEntries(preview.formData),
    urlencoded: cloneKvEntries(preview.urlencoded),
    graphqlBody: preview.graphqlBody,
    filePrefix: preview.filePrefix,
  };
}

export function defaultPresetDraftFor(
  preset: "guarantee" | "policy",
  base?: PolicyPreviewState,
): PolicyPreviewPresetDraft {
  const src = preset === "policy" ? POLICY_PRESET : GUARANTEE_PRESET;
  return {
    method: base?.method || "POST",
    url: src.url,
    params: base ? cloneKvEntries(base.params) : [],
    headers: base ? cloneKvEntries(base.headers) : defaultPreviewHeaders(),
    bodyType: base?.bodyType || "raw",
    rawSubLabel: base?.rawSubLabel || "Text",
    rawBody: src.rawBody,
    formData: base ? cloneKvEntries(base.formData) : [{ on: true, key: "", value: "" }],
    urlencoded: base ? cloneKvEntries(base.urlencoded) : [{ on: true, key: "", value: "" }],
    graphqlBody: base?.graphqlBody || "",
    filePrefix: src.filePrefix,
  };
}

/**
 * 同步当前激活业务类型的最新修改值到 presetDrafts，确保切换或重启后均以最新修改值为准。
 */
export function syncActivePresetDraft(preview: PolicyPreviewState): PolicyPreviewState {
  const key = normalizePolicyPresetKey(preview.preset);
  return {
    ...preview,
    preset: key,
    presetDrafts: {
      ...(preview.presetDrafts ?? {}),
      [key]: extractPresetDraft(preview),
    },
  };
}

/**
 * 切换业务类型（电子保函 <-> 电子保单）：
 * 先保存当前业务类型的最新修改值，再恢复目标业务类型最近一次修改后的内容；
 * 仅在目标业务类型从未保存过草稿时才回退到默认模板。
 */
export function switchPolicyPreviewPreset(
  prev: PolicyPreviewState,
  nextPreset: "guarantee" | "policy",
): PolicyPreviewState {
  const prevKey = normalizePolicyPresetKey(prev.preset);
  if (prevKey === nextPreset) {
    return syncActivePresetDraft(prev);
  }
  const nextDrafts: Record<string, PolicyPreviewPresetDraft> = {
    ...(prev.presetDrafts ?? {}),
    [prevKey]: extractPresetDraft(prev),
  };
  const existingTarget = nextDrafts[nextPreset];
  const targetDraft = existingTarget
    ? {
        ...existingTarget,
        params: cloneKvEntries(existingTarget.params ?? []),
        headers: cloneKvEntries(
          existingTarget.headers?.length ? existingTarget.headers : prev.headers,
        ),
        formData: cloneKvEntries(
          existingTarget.formData?.length
            ? existingTarget.formData
            : [{ on: true, key: "", value: "" }],
        ),
        urlencoded: cloneKvEntries(
          existingTarget.urlencoded?.length
            ? existingTarget.urlencoded
            : [{ on: true, key: "", value: "" }],
        ),
      }
    : defaultPresetDraftFor(nextPreset, prev);

  nextDrafts[nextPreset] = targetDraft;

  return {
    ...prev,
    preset: nextPreset,
    method: targetDraft.method,
    url: targetDraft.url,
    params: targetDraft.params,
    headers: targetDraft.headers,
    bodyType: targetDraft.bodyType,
    rawSubLabel: targetDraft.rawSubLabel,
    rawBody: targetDraft.rawBody,
    formData: targetDraft.formData,
    urlencoded: targetDraft.urlencoded,
    graphqlBody: targetDraft.graphqlBody,
    filePrefix: targetDraft.filePrefix,
    presetDrafts: nextDrafts,
  };
}

/**
 * 仅重置当前选中的业务类型到默认初始值，不清除另一个业务类型已保存的修改内容。
 */
export function resetCurrentPresetDraft(prev: PolicyPreviewState): PolicyPreviewState {
  const curKey = normalizePolicyPresetKey(prev.preset);
  const fresh = defaultPresetDraftFor(curKey);
  return {
    ...prev,
    preset: curKey,
    method: fresh.method,
    url: fresh.url,
    params: fresh.params,
    headers: fresh.headers,
    bodyType: fresh.bodyType,
    rawSubLabel: fresh.rawSubLabel,
    rawBody: fresh.rawBody,
    formData: fresh.formData,
    urlencoded: fresh.urlencoded,
    graphqlBody: fresh.graphqlBody,
    timeoutMs: 30000,
    filePrefix: fresh.filePrefix,
    autoDownload: true,
    autoSwitch: true,
    presetDrafts: {
      ...(prev.presetDrafts ?? {}),
      [curKey]: fresh,
    },
  };
}

export function defaultPolicyPreviewState(): PolicyPreviewState {
  const base: PolicyPreviewState = {
    preset: GUARANTEE_PRESET.preset,
    method: "POST",
    url: GUARANTEE_PRESET.url,
    params: [],
    headers: defaultPreviewHeaders(),
    bodyType: "raw",
    rawSubLabel: "Text",
    rawBody: GUARANTEE_PRESET.rawBody,
    formData: [{ on: true, key: "", value: "" }],
    urlencoded: [{ on: true, key: "", value: "" }],
    graphqlBody: "",
    timeoutMs: 30000,
    filePrefix: GUARANTEE_PRESET.filePrefix,
    autoDownload: true,
    autoSwitch: true,
    presetDrafts: {},
  };
  return syncActivePresetDraft(base);
}

export function defaultPolicyPipelineState(): PolicyPipelineState {
  return {
    baseUrl: "http://9.23.28.27:8080",
    policyNo: "6618072026610302000068",
    kind: "NPT-06-18070001-YYDS10895829520384-baoji",
    jointBusinessCode: "SSC",
    loginName: "220204199100000011",
    actionType: "1",
    businessType: "2",
    timeoutSec: 5,
    enableStep1: true,
    enableStep2: true,
    enableStep3: true,
  };
}

export function defaultPolicyToolsConfig(): PolicyToolsConfig {
  return {
    preview: defaultPolicyPreviewState(),
    pipeline: defaultPolicyPipelineState(),
    history: [],
  };
}

export function fmtBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0B";
  if (n < 1024) return `${n}B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)}KB`;
  return `${(n / 1048576).toFixed(2)}MB`;
}

export function formatCompactTimestamp(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

export function extractPolicyNoFromRaw(raw: string): string {
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const v =
      obj.policyNo ?? obj.policyno ?? obj.policy_no ?? obj.businessNo ?? obj.guaranteeNo;
    if (typeof v === "string" && v.trim()) return v.trim();
  } catch {
    const m = raw.match(/"(?:policyNo|policyno|policy_no|businessNo|guaranteeNo)"\s*:\s*"([^"]+)"/);
    if (m?.[1]) return m[1].trim();
  }
  return "";
}

const PDF_BASE64_KEYS = [
  "base64FileData",
  "fileData",
  "pdfBase64",
  "fileBase64",
  "pdfData",
  "elecPolicyData",
  "guaranteeData",
  "policyFileData",
  "fileContent",
  "base64",
  "content",
  "pdf",
  "data",
] as const;

export function normalizeBase64String(raw: string): string {
  let s = raw.replace(/^\uFEFF/, "").trim();
  // Strip wrapping quotes if user pasted a JSON string literal directly
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  // Strip data URI prefix (e.g. data:application/pdf;base64,...)
  const dataUriIdx = s.toLowerCase().indexOf(";base64,");
  if (s.toLowerCase().startsWith("data:") && dataUriIdx >= 0) {
    s = s.slice(dataUriIdx + ";base64,".length);
  }
  // Unescape JSON-escaped forward slashes & literal \r/\n sequences if extracted via regex
  s = s.replace(/\\\//g, "/").replace(/\\r|\\n/g, "");
  // Remove whitespace and normalize URL-safe Base64
  s = s.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!s) return "";
  const rem = s.length % 4;
  if (rem === 1) {
    throw new Error("Base64 长度不合法（余数为 1），数据可能已被截断");
  }
  if (rem > 0) {
    s = s.padEnd(s.length + (4 - rem), "=");
  }
  return s;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function decodeBase64ToBytes(raw: string): {
  bytes: Uint8Array;
  normalizedBase64: string;
} {
  const normalizedBase64 = normalizeBase64String(raw);
  if (!normalizedBase64) {
    throw new Error("Base64 数据为空");
  }
  if (!/^[A-Za-z0-9+/]+=*$/.test(normalizedBase64)) {
    throw new Error("Base64 包含非法字符，请检查是否误粘贴了多余文本");
  }
  let bin: string;
  try {
    bin = atob(normalizedBase64);
  } catch (err) {
    throw new Error(`Base64 解码失败：${String(err)}`);
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return { bytes, normalizedBase64 };
}

export interface PdfBytesInspection {
  isPdfHeader: boolean;
  pdfHeaderOffset: number;
  pdfVersion: string | null;
  pageCountEstimate: number | null;
  truncatedLikely: boolean;
}

export function inspectPdfBytes(bytes: Uint8Array): PdfBytesInspection {
  const headLen = Math.min(bytes.length, 1024);
  const headStr = new TextDecoder("latin1").decode(bytes.subarray(0, headLen));
  const pdfHeaderOffset = headStr.indexOf("%PDF-");
  const isPdfHeader = pdfHeaderOffset >= 0;

  let pdfVersion: string | null = null;
  if (isPdfHeader) {
    const verMatch = headStr.slice(pdfHeaderOffset, pdfHeaderOffset + 16).match(/^%PDF-(\d+\.\d+)/);
    if (verMatch?.[1]) {
      pdfVersion = verMatch[1];
    }
  }

  let pageCountEstimate: number | null = null;
  let truncatedLikely = false;
  if (isPdfHeader) {
    const fullLatin = new TextDecoder("latin1").decode(bytes);
    const pagesTreeMatches = fullLatin.match(/\/Type\s*\/Page\b(?!s)/g);
    if (pagesTreeMatches && pagesTreeMatches.length > 0) {
      pageCountEstimate = pagesTreeMatches.length;
    }
    const tailSlice = fullLatin.slice(Math.max(0, fullLatin.length - 4096));
    truncatedLikely = !tailSlice.includes("%%EOF");
  }

  return {
    isPdfHeader,
    pdfHeaderOffset,
    pdfVersion,
    pageCountEstimate,
    truncatedLikely,
  };
}

export interface ParsedPolicyPdfResult {
  ok: boolean;
  error?: string;
  pdfBase64: string;
  pdfBytesLen: number;
  isPdfHeader: boolean;
  pdfVersion: string | null;
  pageCountEstimate: number | null;
  truncatedLikely: boolean;
  sourceType: "base64_json" | "raw_base64" | "data_uri";
  matchedField: string | null;
  responseCode: string | null;
  errorMessage: string | null;
  policyNo: string | null;
  displayJson: string | null;
}

function findStringFieldRecursive(
  node: unknown,
  keys: readonly string[],
  depth = 0,
): { key: string; value: string } | null {
  if (depth > 8 || node === null || node === undefined) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findStringFieldRecursive(item, keys, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof node !== "object") return null;
  const obj = node as Record<string, unknown>;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim()) {
      return { key, value: val.trim() };
    }
    if (typeof val === "number" && (key === "responseCode" || key === "code" || key === "status")) {
      return { key, value: String(val) };
    }
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === "object") {
      const hit = findStringFieldRecursive(val, keys, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

function findPdfBase64ValueRecursive(
  node: unknown,
  depth = 0,
): { key: string; value: string } | null {
  if (depth > 8 || node === null || node === undefined) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findPdfBase64ValueRecursive(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof node !== "object") return null;
  const obj = node as Record<string, unknown>;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string" && v.length >= 24) {
      const t = v.trim();
      if (
        t.startsWith("JVBERi0") ||
        t.toLowerCase().startsWith("data:application/pdf;base64,")
      ) {
        return { key: k, value: t };
      }
    }
  }
  for (const v of Object.values(obj)) {
    if (v && typeof v === "object") {
      const hit = findPdfBase64ValueRecursive(v, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

/**
 * 智能解析电子保单/电子保函 JSON 响应（如 {"responseCode":"0000","errorMessage":"success","base64FileData":"JVBERi0..."}）、
 * Data URI 或纯 Base64 字符串为可直接预览与保存的 PDF 数据。
 */
export function parsePolicyPdfInput(input: string): ParsedPolicyPdfResult {
  const emptyFail = (
    error: string,
    extra?: Partial<ParsedPolicyPdfResult>,
  ): ParsedPolicyPdfResult => ({
    ok: false,
    error,
    pdfBase64: "",
    pdfBytesLen: 0,
    isPdfHeader: false,
    pdfVersion: null,
    pageCountEstimate: null,
    truncatedLikely: false,
    sourceType: "base64_json",
    matchedField: null,
    responseCode: null,
    errorMessage: null,
    policyNo: null,
    displayJson: null,
    ...extra,
  });

  const trimmed = input.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    return emptyFail("请先粘贴电子保单/保函 JSON 响应或 PDF Base64 字符串");
  }

  let candidateB64 = "";
  let sourceType: "base64_json" | "raw_base64" | "data_uri" = "raw_base64";
  let matchedField: string | null = null;
  let responseCode: string | null = null;
  let errorMessage: string | null = null;
  let policyNo: string | null = null;
  let displayJson: string | null = null;

  // 1) Try standard JSON parse (including single-level stringified JSON)
  let parsedJson: unknown = null;
  if (
    trimmed.startsWith("{") ||
    trimmed.startsWith("[") ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    try {
      let parsed: unknown = JSON.parse(trimmed);
      if (typeof parsed === "string" && (parsed.trim().startsWith("{") || parsed.trim().startsWith("["))) {
        try {
          parsed = JSON.parse(parsed);
        } catch {
          // keep string
        }
      }
      if (parsed && typeof parsed === "object") {
        parsedJson = parsed;
      }
    } catch {
      // fall through to regex / raw Base64 fallback
    }
  }

  if (parsedJson && typeof parsedJson === "object") {
    sourceType = "base64_json";
    responseCode =
      findStringFieldRecursive(parsedJson, ["responseCode", "code", "retCode", "status"])?.value ??
      null;
    errorMessage =
      findStringFieldRecursive(parsedJson, ["errorMessage", "message", "msg", "retMsg"])?.value ??
      null;
    policyNo =
      findStringFieldRecursive(parsedJson, [
        "policyNo",
        "policyno",
        "policy_no",
        "businessNo",
        "guaranteeNo",
      ])?.value ?? null;

    const fieldHit =
      findStringFieldRecursive(parsedJson, PDF_BASE64_KEYS) ??
      findPdfBase64ValueRecursive(parsedJson);

    if (fieldHit) {
      matchedField = fieldHit.key;
      candidateB64 = fieldHit.value;
    } else {
      const codeHint = responseCode ? `responseCode=${responseCode}` : "";
      const msgHint = errorMessage ? `${errorMessage}` : "";
      const detail = [codeHint, msgHint].filter(Boolean).join(" · ");
      return emptyFail(
        detail
          ? `JSON 中未找到 PDF Base64 字段（${detail}）`
          : "JSON 中未找到 base64FileData / fileData / pdfBase64 等有效字段",
        {
          responseCode,
          errorMessage,
          policyNo,
          displayJson: foldBase64InJson(trimmed).display,
        },
      );
    }
    displayJson = foldBase64InJson(trimmed).display;
  } else {
    // 2) Fallback: regex extraction from dirty/log-wrapped JSON or raw Base64
    const keyRegex =
      /"(base64FileData|fileData|pdfBase64|fileBase64|pdfData|elecPolicyData|guaranteeData|policyFileData|fileContent|base64|content)"\s*:\s*"([^"]+)"/;
    const keyMatch = trimmed.match(keyRegex);
    if (keyMatch?.[2]) {
      sourceType = "base64_json";
      matchedField = keyMatch[1];
      candidateB64 = keyMatch[2];
      const codeM = trimmed.match(/"(?:responseCode|code)"\s*:\s*"?([^",\s}]+)"?/);
      const msgM = trimmed.match(/"(?:errorMessage|message|msg)"\s*:\s*"([^"]*)"/);
      const pnoM = trimmed.match(
        /"(?:policyNo|policyno|policy_no|businessNo|guaranteeNo)"\s*:\s*"([^"]*)"/,
      );
      responseCode = codeM?.[1] ?? null;
      errorMessage = msgM?.[1] ?? null;
      policyNo = pnoM?.[1] ?? null;
      displayJson = foldBase64InJson(trimmed).display;
    } else if (trimmed.toLowerCase().startsWith("data:") && trimmed.toLowerCase().includes(";base64,")) {
      sourceType = "data_uri";
      candidateB64 = trimmed;
    } else {
      // Check if an embedded JVBERi0... PDF Base64 token exists inside surrounding log text
      const pdfTokenMatch = trimmed.match(/(JVBERi0[A-Za-z0-9+/=_\-\s\\]{20,})/);
      if (pdfTokenMatch?.[1] && trimmed.includes("{")) {
        sourceType = "base64_json";
        matchedField = "auto-detected";
        candidateB64 = pdfTokenMatch[1].replace(/["},]+$/, "");
        displayJson = foldBase64InJson(trimmed).display;
      } else {
        sourceType = "raw_base64";
        candidateB64 = trimmed;
      }
    }
  }

  let decoded: { bytes: Uint8Array; normalizedBase64: string };
  try {
    decoded = decodeBase64ToBytes(candidateB64);
  } catch (err) {
    return emptyFail(String(err instanceof Error ? err.message : err), {
      sourceType,
      matchedField,
      responseCode,
      errorMessage,
      policyNo,
      displayJson,
    });
  }

  const inspection = inspectPdfBytes(decoded.bytes);
  let finalBytes = decoded.bytes;
  let finalBase64 = decoded.normalizedBase64;
  if (inspection.isPdfHeader && inspection.pdfHeaderOffset > 0) {
    finalBytes = decoded.bytes.subarray(inspection.pdfHeaderOffset);
    finalBase64 = bytesToBase64(finalBytes);
  }

  return {
    ok: true,
    pdfBase64: finalBase64,
    pdfBytesLen: finalBytes.length,
    isPdfHeader: inspection.isPdfHeader,
    pdfVersion: inspection.pdfVersion,
    pageCountEstimate: inspection.pageCountEstimate,
    truncatedLikely: inspection.truncatedLikely,
    sourceType,
    matchedField,
    responseCode,
    errorMessage,
    policyNo,
    displayJson,
  };
}

export function foldBase64InJson(rawText: string): { display: string; folded: boolean } {
  let formatted = rawText.replace(/^\uFEFF/, "");
  try {
    formatted = JSON.stringify(JSON.parse(formatted), null, 2);
  } catch {
    // keep original text
  }
  let folded = false;
  const display = formatted.replace(
    /"(base64FileData|fileData|pdfBase64|fileBase64|pdfData|elecPolicyData|guaranteeData|policyFileData|fileContent|base64|content)"\s*:\s*"([^"]{80,})"/g,
    (_m, key: string, val: string) => {
      folded = true;
      return `"${key}": "[Base64 数据已折叠 (${fmtBytes(val.length)})，请切换到「PDF 预览」查看]"`;
    },
  );
  return { display, folded };
}
