import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Copy,
  FileDiff,
  KeyRound,
  RefreshCw,
  Regex,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

type DevTextTab = "diff" | "regex" | "security";

interface DiffRow {
  kind: "same" | "add" | "del";
  leftNo: number | null;
  rightNo: number | null;
  text: string;
}

function computeLineDiff(leftRaw: string, rightRaw: string, ignoreTrim: boolean): DiffRow[] {
  const a = leftRaw.split(/\r?\n/);
  const b = rightRaw.split(/\r?\n/);
  const norm = (s: string) => (ignoreTrim ? s.trim() : s);
  const m = a.length;
  const n = b.length;

  // Guard huge inputs to stay instant
  if (m * n > 250_000) {
    const out: DiffRow[] = [];
    const maxLen = Math.max(m, n);
    for (let i = 0; i < maxLen; i += 1) {
      if (i < m && i < n && norm(a[i]) === norm(b[i])) {
        out.push({ kind: "same", leftNo: i + 1, rightNo: i + 1, text: b[i] });
      } else {
        if (i < m) out.push({ kind: "del", leftNo: i + 1, rightNo: null, text: a[i] });
        if (i < n) out.push({ kind: "add", leftNo: null, rightNo: i + 1, text: b[i] });
      }
    }
    return out;
  }

  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (norm(a[i]) === norm(b[j])) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (norm(a[i]) === norm(b[j])) {
      rows.push({ kind: "same", leftNo: i + 1, rightNo: j + 1, text: b[j] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ kind: "del", leftNo: i + 1, rightNo: null, text: a[i] });
      i += 1;
    } else {
      rows.push({ kind: "add", leftNo: null, rightNo: j + 1, text: b[j] });
      j += 1;
    }
  }
  while (i < m) {
    rows.push({ kind: "del", leftNo: i + 1, rightNo: null, text: a[i] });
    i += 1;
  }
  while (j < n) {
    rows.push({ kind: "add", leftNo: null, rightNo: j + 1, text: b[j] });
    j += 1;
  }
  return rows;
}

const REGEX_PRESETS = [
  { label: "中国手机号", pattern: "1[3-9]\\d{9}", flags: "g" },
  { label: "电子邮箱", pattern: "[\\w.+-]+@[\\w-]+\\.[\\w.-]+", flags: "gi" },
  { label: "日期 YYYY-MM-DD", pattern: "\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])", flags: "g" },
  { label: "IPv4 地址", pattern: "\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b", flags: "g" },
  { label: "URL 链接", pattern: "https?://[^\\s\"'<>]+", flags: "gi" },
  { label: "中文字符", pattern: "[\\u4e00-\\u9fa5]+", flags: "g" },
] as const;

function decodeBase64UrlJson(seg: string): string {
  const padded = seg.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (seg.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const text = new TextDecoder("utf-8").decode(bytes);
  return JSON.stringify(JSON.parse(text), null, 2);
}

function generateSecurePasswords(opts: {
  length: number;
  count: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
  noAmbiguous: boolean;
}): string[] {
  let pool = "";
  if (opts.upper) pool += "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (opts.lower) pool += "abcdefghijklmnopqrstuvwxyz";
  if (opts.digits) pool += "0123456789";
  if (opts.symbols) pool += "!@#$%^&*()-_=+[]{}?";
  if (opts.noAmbiguous) {
    pool = pool.replace(/[0O1lI]/g, "");
  }
  if (!pool) pool = "abcdefghijkmnopqrstuvwxyz23456789";
  const out: string[] = [];
  for (let c = 0; c < opts.count; c += 1) {
    const arr = new Uint32Array(opts.length);
    crypto.getRandomValues(arr);
    let pw = "";
    for (let i = 0; i < opts.length; i += 1) {
      pw += pool[arr[i] % pool.length];
    }
    out.push(pw);
  }
  return out;
}

export function DevTextRegexPanel() {
  const [sub, setSub] = useState<DevTextTab>("diff");

  // 1. Diff
  const [leftText, setLeftText] = useState(
    '{\n  "service": "order-api",\n  "timeout": 3000,\n  "retry": 2\n}',
  );
  const [rightText, setRightText] = useState(
    '{\n  "service": "order-api",\n  "timeout": 5000,\n  "retry": 3,\n  "circuitBreaker": true\n}',
  );
  const [ignoreTrim, setIgnoreTrim] = useState(false);
  const [onlyChanges, setOnlyChanges] = useState(false);

  // 2. Regex
  const [regexPattern, setRegexPattern] = useState("1[3-9]\\d{9}");
  const [regexFlags, setRegexFlags] = useState("g");
  const [regexSample, setRegexSample] = useState(
    "联系人：张三 13800138000，备用 18612345678；邮箱 dev@example.com，日期 2026-12-18。",
  );

  // 3. JWT / Hash / Password
  const [jwtInput, setJwtInput] = useState("");
  const [jwtCheckMs, setJwtCheckMs] = useState(() => Date.now());
  const [hashInput, setHashInput] = useState("LifeWork-2026");
  const [hashes, setHashes] = useState<{ sha1: string; sha256: string; sha512: string }>({
    sha1: "",
    sha256: "",
    sha512: "",
  });
  const [pwLen, setPwLen] = useState(16);
  const [pwCount, setPwCount] = useState(5);
  const [pwUpper, setPwUpper] = useState(true);
  const [pwLower, setPwLower] = useState(true);
  const [pwDigits, setPwDigits] = useState(true);
  const [pwSymbols, setPwSymbols] = useState(true);
  const [pwNoAmbig, setPwNoAmbig] = useState(true);
  const [passwords, setPasswords] = useState<string[]>(() =>
    generateSecurePasswords({
      length: 16,
      count: 5,
      upper: true,
      lower: true,
      digits: true,
      symbols: true,
      noAmbiguous: true,
    }),
  );

  useEffect(() => {
    if (sub !== "security") return;
    let active = true;
    const data = new TextEncoder().encode(hashInput);
    const toHex = (buf: ArrayBuffer) =>
      Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    void Promise.all([
      crypto.subtle.digest("SHA-1", data),
      crypto.subtle.digest("SHA-256", data),
      crypto.subtle.digest("SHA-512", data),
    ])
      .then(([b1, b256, b512]) => {
        if (active) {
          setHashes({ sha1: toHex(b1), sha256: toHex(b256), sha512: toHex(b512) });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sub, hashInput]);

  const diffRows = useMemo(
    () => computeLineDiff(leftText, rightText, ignoreTrim),
    [leftText, rightText, ignoreTrim],
  );
  const diffStats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const r of diffRows) {
      if (r.kind === "add") added += 1;
      else if (r.kind === "del") removed += 1;
    }
    return { added, removed };
  }, [diffRows]);

  const visibleDiffRows = useMemo(
    () => (onlyChanges ? diffRows.filter((r) => r.kind !== "same") : diffRows),
    [diffRows, onlyChanges],
  );

  const regexEval = useMemo(() => {
    if (!regexPattern) return { error: null as string | null, matches: [] as { text: string; index: number; groups: string[] }[] };
    try {
      const safeFlags = regexFlags.includes("g") ? regexFlags : `${regexFlags}g`;
      const re = new RegExp(regexPattern, safeFlags);
      const matches: { text: string; index: number; groups: string[] }[] = [];
      let m: RegExpExecArray | null;
      let guard = 0;
      while ((m = re.exec(regexSample)) !== null && guard < 200) {
        matches.push({ text: m[0], index: m.index, groups: m.slice(1) });
        if (m[0].length === 0) re.lastIndex += 1;
        guard += 1;
      }
      return { error: null, matches };
    } catch (err) {
      return { error: String(err), matches: [] };
    }
  }, [regexPattern, regexFlags, regexSample]);

  const jwtParsed = useMemo(() => {
    const raw = jwtInput.trim().replace(/^Bearer\s+/i, "");
    if (!raw) return null;
    const parts = raw.split(".");
    if (parts.length < 2) return { error: "无效 JWT 格式（应包含由 '.' 分隔的 Header.Payload.Signature）" };
    try {
      const header = decodeBase64UrlJson(parts[0]);
      const payloadStr = decodeBase64UrlJson(parts[1]);
      const payloadObj = JSON.parse(payloadStr) as { exp?: number; iat?: number };
      let expNote = "";
      if (typeof payloadObj.exp === "number") {
        const expMs = payloadObj.exp * 1000;
        const expired = expMs < jwtCheckMs;
        expNote = `${expired ? "已过期" : "有效中"}（${new Date(expMs).toLocaleString()}）`;
      }
      return { header, payload: payloadStr, expNote, error: null };
    } catch (err) {
      return { error: `Base64Url / JSON 解析失败: ${err}` };
    }
  }, [jwtInput, jwtCheckMs]);

  const copyText = (text: string, label: string) => {
    if (!text) return;
    void navigator.clipboard
      .writeText(text)
      .then(() => toast.success(`已复制${label}`))
      .catch(() => {});
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: "diff" as const, label: "文本 / 代码逐行 Diff", icon: FileDiff },
            { id: "regex" as const, label: "正则表达式工作室", icon: Regex },
            { id: "security" as const, label: "JWT 解析 / SHA 散列 / 强密码", icon: ShieldCheck },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = sub === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSub(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "border-violet-500 bg-violet-600 text-white shadow-2xs"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {sub === "diff" && (
        <div className="lw-card space-y-3 p-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="lw-nums flex items-center gap-2">
              <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono font-semibold text-emerald-700">
                +{diffStats.added} 新增
              </span>
              <span className="rounded bg-rose-50 px-2 py-0.5 font-mono font-semibold text-rose-700">
                -{diffStats.removed} 删除
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex cursor-pointer items-center gap-1.5 text-slate-600">
                <input
                  type="checkbox"
                  checked={ignoreTrim}
                  onChange={(e) => setIgnoreTrim(e.target.checked)}
                />
                <span>忽略首尾空白</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 text-slate-600">
                <input
                  type="checkbox"
                  checked={onlyChanges}
                  onChange={(e) => setOnlyChanges(e.target.checked)}
                />
                <span>仅看差异行</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  const tmp = leftText;
                  setLeftText(rightText);
                  setRightText(tmp);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeftRight className="h-3 w-3" />
                <span>左右互换</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <div className="mb-1 text-[11px] font-medium text-slate-500">原始文本（左）</div>
              <textarea
                rows={7}
                value={leftText}
                onChange={(e) => setLeftText(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 font-mono text-xs focus:border-violet-500 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <div className="mb-1 text-[11px] font-medium text-slate-500">目标文本（右）</div>
              <textarea
                rows={7}
                value={rightText}
                onChange={(e) => setRightText(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 font-mono text-xs focus:border-violet-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 font-mono text-xs">
            {visibleDiffRows.length === 0 ? (
              <div className="py-6 text-center text-slate-400">两段文本完全一致</div>
            ) : (
              visibleDiffRows.map((row, idx) => (
                <div
                  key={idx}
                  className={`flex gap-2 px-3 py-0.5 whitespace-pre-wrap break-all ${
                    row.kind === "add"
                      ? "bg-emerald-50 text-emerald-900"
                      : row.kind === "del"
                        ? "bg-rose-50 text-rose-900"
                        : "bg-white text-slate-600"
                  }`}
                >
                  <span className="lw-nums w-8 shrink-0 select-none text-right text-[10px] text-slate-400">
                    {row.leftNo ?? ""}
                  </span>
                  <span className="lw-nums w-8 shrink-0 select-none text-right text-[10px] text-slate-400">
                    {row.rightNo ?? ""}
                  </span>
                  <span className="w-3 shrink-0 select-none font-bold">
                    {row.kind === "add" ? "+" : row.kind === "del" ? "-" : " "}
                  </span>
                  <span className="flex-1">{row.text || " "}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {sub === "regex" && (
        <div className="lw-card space-y-3 p-5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-500">常用预设：</span>
            {REGEX_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setRegexPattern(p.pattern);
                  setRegexFlags(p.flags);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:border-violet-300 hover:bg-violet-50"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono">
              <span className="text-slate-400">/</span>
              <input
                type="text"
                value={regexPattern}
                onChange={(e) => setRegexPattern(e.target.value)}
                placeholder="输入正则表达式"
                className="min-w-0 flex-1 px-1.5 text-xs text-slate-900 focus:outline-none"
              />
              <span className="text-slate-400">/</span>
              <input
                type="text"
                value={regexFlags}
                onChange={(e) => setRegexFlags(e.target.value.replace(/[^gimsuy]/g, ""))}
                className="w-12 pl-1 text-xs font-semibold text-violet-700 focus:outline-none"
                title="正则修饰符，如 gim"
              />
            </div>
            <span className="lw-nums rounded-lg bg-violet-50 px-2.5 py-1.5 font-semibold text-violet-700">
              命中 {regexEval.matches.length} 处
            </span>
          </div>

          {regexEval.error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {regexEval.error}
            </div>
          )}

          <textarea
            rows={5}
            value={regexSample}
            onChange={(e) => setRegexSample(e.target.value)}
            placeholder="粘贴测试文本…"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-3 font-mono text-xs focus:border-violet-500 focus:bg-white focus:outline-none"
          />

          <div className="space-y-1.5">
            <div className="font-semibold text-slate-700">匹配结果明细</div>
            {regexEval.matches.length === 0 ? (
              <div className="rounded-xl bg-slate-50 py-4 text-center text-slate-400">暂无匹配项</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {regexEval.matches.map((m, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => copyText(m.text, "匹配值")}
                    className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50/70 px-2 py-1 font-mono text-[11px] text-violet-900 hover:bg-violet-100"
                    title={`位置 #${m.index}（点击复制）`}
                  >
                    <span>{m.text}</span>
                    {m.groups.length > 0 && (
                      <span className="text-[10px] text-violet-500">
                        ({m.groups.join(", ")})
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {sub === "security" && (
        <div className="space-y-4 text-xs">
          {/* JWT Decoder */}
          <div className="lw-card space-y-3 p-5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900">JWT 离线解码器（零上传）</span>
              {jwtParsed && !jwtParsed.error && jwtParsed.expNote && (
                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                  {jwtParsed.expNote}
                </span>
              )}
            </div>
            <textarea
              rows={2}
              value={jwtInput}
              onChange={(e) => {
                setJwtInput(e.target.value);
                setJwtCheckMs(Date.now());
              }}
              placeholder="粘贴 JWT Token（可带 Bearer 前缀），本地离线解析 Header 与 Payload…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 font-mono text-xs focus:border-violet-500 focus:bg-white focus:outline-none"
            />
            {jwtParsed &&
              (jwtParsed.error ? (
                <div className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">
                  {jwtParsed.error}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <pre className="max-h-48 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] text-emerald-300">
                    {jwtParsed.header}
                  </pre>
                  <pre className="max-h-48 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] text-sky-300">
                    {jwtParsed.payload}
                  </pre>
                </div>
              ))}
          </div>

          {/* SHA Hashes */}
          <div className="lw-card space-y-3 p-5">
            <div className="font-semibold text-slate-900">SHA 摘要散列（WebCrypto 本地计算）</div>
            <input
              type="text"
              value={hashInput}
              onChange={(e) => setHashInput(e.target.value)}
              placeholder="输入任意字符串实时计算 SHA-1 / SHA-256 / SHA-512"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
            />
            <div className="space-y-1.5">
              {(
                [
                  { label: "SHA-1", val: hashes.sha1 },
                  { label: "SHA-256", val: hashes.sha256 },
                  { label: "SHA-512", val: hashes.sha512 },
                ] as const
              ).map((h) => (
                <div
                  key={h.label}
                  className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5"
                >
                  <span className="w-16 shrink-0 font-semibold text-slate-500">{h.label}</span>
                  <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-800">
                    {h.val}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(h.val, h.label)}
                    className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Password Generator */}
          <div className="lw-card space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <KeyRound className="h-4 w-4 text-violet-600" />
                <span>高强度随机密码批量生成（CSPRNG）</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setPasswords(
                    generateSecurePasswords({
                      length: pwLen,
                      count: pwCount,
                      upper: pwUpper,
                      lower: pwLower,
                      digits: pwDigits,
                      symbols: pwSymbols,
                      noAmbiguous: pwNoAmbig,
                    }),
                  )
                }
                className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>重新生成</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              <label className="flex items-center gap-1.5">
                <span>长度</span>
                <input
                  type="number"
                  min={8}
                  max={64}
                  value={pwLen}
                  onChange={(e) => setPwLen(Math.max(8, Math.min(64, Number(e.target.value) || 16)))}
                  className="lw-nums w-14 rounded border border-slate-200 px-1.5 py-0.5 font-mono"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span>数量</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={pwCount}
                  onChange={(e) => setPwCount(Math.max(1, Math.min(20, Number(e.target.value) || 5)))}
                  className="lw-nums w-12 rounded border border-slate-200 px-1.5 py-0.5 font-mono"
                />
              </label>
              <label className="flex cursor-pointer items-center gap-1">
                <input type="checkbox" checked={pwUpper} onChange={(e) => setPwUpper(e.target.checked)} />
                <span>A-Z</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1">
                <input type="checkbox" checked={pwLower} onChange={(e) => setPwLower(e.target.checked)} />
                <span>a-z</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1">
                <input type="checkbox" checked={pwDigits} onChange={(e) => setPwDigits(e.target.checked)} />
                <span>0-9</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1">
                <input type="checkbox" checked={pwSymbols} onChange={(e) => setPwSymbols(e.target.checked)} />
                <span>符号</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1">
                <input type="checkbox" checked={pwNoAmbig} onChange={(e) => setPwNoAmbig(e.target.checked)} />
                <span>排除 0O1lI</span>
              </label>
            </div>

            <div className="space-y-1.5">
              {passwords.map((pw, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-1.5 font-mono text-xs text-slate-900"
                >
                  <span className="truncate">{pw}</span>
                  <button
                    type="button"
                    onClick={() => copyText(pw, "密码")}
                    className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
