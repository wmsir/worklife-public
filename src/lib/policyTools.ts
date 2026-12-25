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
    const v = obj.policyNo ?? obj.policyno ?? obj.policy_no ?? obj.businessNo;
    if (typeof v === "string" && v.trim()) return v.trim();
  } catch {
    const m = raw.match(/"policyNo"\s*:\s*"([^"]+)"/);
    if (m?.[1]) return m[1].trim();
  }
  return "";
}

export function foldBase64InJson(rawText: string): { display: string; folded: boolean } {
  let formatted = rawText;
  try {
    formatted = JSON.stringify(JSON.parse(rawText), null, 2);
  } catch {
    // keep original text
  }
  let folded = false;
  const display = formatted.replace(
    /"(base64FileData|fileData|pdfBase64|base64|content)"\s*:\s*"([^"]{80,})"/g,
    (_m, key: string, val: string) => {
      folded = true;
      return `"${key}": "[Base64 数据已折叠 (${fmtBytes(val.length)})，请切换到「PDF 预览」查看]"`;
    },
  );
  return { display, folded };
}
