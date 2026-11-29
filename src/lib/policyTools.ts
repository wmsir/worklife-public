import type {
  PolicyKvEntry,
  PolicyPipelineState,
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

export function defaultPolicyPreviewState(): PolicyPreviewState {
  return {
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
  };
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
