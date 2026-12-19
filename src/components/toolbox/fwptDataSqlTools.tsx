import { useEffect, useMemo, useState } from "react";
import { Copy, Download, Pause, Play, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { formatYmd, todayYmd } from "../../lib/date";
import { getLunarAlmanac } from "../../lib/lunar";
import {
  copyToClipboard,
  downloadTextFile,
  parseColorToRgba,
  parseCsvRows,
  rgbToHex,
  rgbToHsl,
  sortJsonKeysDeep,
  toCsvString,
} from "./helpers";

function formatLocalDateTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/* ==================== 1. SQL IN 条件生成器 ==================== */
function SqlInBuilderTool() {
  const [raw, setRaw] = useState("XA_NOAT-0004819\nXA_NOAT-0005451\nXA_NOAT-0004819\nXA_NOAT-0006012");
  const [dedupe, setDedupe] = useState(true);
  const [quote, setQuote] = useState<"'" | '"' | "">("'");
  const [chunkSize, setChunkSize] = useState(1000);
  const [prefix, setPrefix] = useState("WHERE order_no IN (");
  const [suffix, setSuffix] = useState(")");
  const [sep, setSep] = useState(", ");

  const result = useMemo(() => {
    const tokens = raw
      .split(/[\r\n,，;；\t ]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const items = dedupe ? Array.from(new Set(tokens)) : tokens;
    const size = Math.max(1, Math.min(5000, chunkSize || 1000));
    const chunks: string[] = [];
    for (let i = 0; i < items.length; i += size) {
      const slice = items.slice(i, i + size).map((v) => `${quote}${v.replace(/'/g, "''")}${quote}`);
      chunks.push(`${prefix}${slice.join(sep)}${suffix}`);
    }
    return {
      totalRaw: tokens.length,
      totalUnique: items.length,
      chunks,
      text: chunks.join("\nOR "),
    };
  }, [raw, dedupe, quote, chunkSize, prefix, suffix, sep]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>粘贴 Excel 列 / 日志单号（支持换行、逗号、空格分隔）</span>
            <span className="text-[11px] text-slate-400">
              原始 {result.totalRaw} 条 · 输出 {result.totalUnique} 条
            </span>
          </div>
          <textarea
            rows={10}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs focus:border-blue-500 focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={dedupe} onChange={(e) => setDedupe(e.target.checked)} />
              <span>自动去重</span>
            </label>
            <label className="inline-flex items-center gap-1">
              <span>引号</span>
              <select
                value={quote}
                onChange={(e) => setQuote(e.target.value as "'" | '"' | "")}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
              >
                <option value="'">单引号 &apos;...&apos;</option>
                <option value='"'>双引号 &quot;...&quot;</option>
                <option value="">无引号（数字）</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-1">
              <span>每批</span>
              <input
                type="number"
                min={1}
                max={5000}
                value={chunkSize}
                onChange={(e) => setChunkSize(Number(e.target.value) || 1000)}
                className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs"
              />
              <span>条</span>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <label className="block">
              <span className="text-[11px] text-slate-500">前缀</span>
              <input
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono text-xs"
              />
            </label>
            <label className="block">
              <span className="text-[11px] text-slate-500">分隔符</span>
              <input
                value={sep}
                onChange={(e) => setSep(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono text-xs"
              />
            </label>
            <label className="block">
              <span className="text-[11px] text-slate-500">后缀</span>
              <input
                value={suffix}
                onChange={(e) => setSuffix(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono text-xs"
              />
            </label>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>生成结果（共 {result.chunks.length} 批）</span>
            <button
              type="button"
              onClick={() => void copyToClipboard(result.text, "SQL IN 条件")}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>复制全部</span>
            </button>
          </div>
          <textarea
            readOnly
            rows={14}
            value={result.text}
            className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}

/* ==================== 2. JSON 语法解析高亮 ==================== */
function JsonFormatterTool() {
  const [input, setInput] = useState(
    '{\n  "service": "LifeWork",\n  "version": "0.7.0",\n  "items": [\n    { "id": 1, "name": "任务台账", "active": true },\n    { "id": 2, "name": "番茄专注", "active": true }\n  ]\n}',
  );
  const [viewMode, setViewMode] = useState<"pretty" | "table">("pretty");
  const [indent, setIndent] = useState(2);
  const [sortKeys, setSortKeys] = useState(false);

  const parsed = useMemo(() => {
    try {
      const val = JSON.parse(input) as unknown;
      const finalVal = sortKeys ? sortJsonKeysDeep(val) : val;
      return { ok: true as const, value: finalVal, text: JSON.stringify(finalVal, null, indent) };
    } catch (e) {
      return { ok: false as const, error: String(e) };
    }
  }, [input, indent, sortKeys]);

  const tableRows = useMemo(() => {
    if (!parsed.ok) return null;
    const arr = Array.isArray(parsed.value)
      ? parsed.value
      : parsed.value && typeof parsed.value === "object"
        ? Object.values(parsed.value as Record<string, unknown>).find((v) => Array.isArray(v))
        : null;
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const objs = arr.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object" && !Array.isArray(x)));
    if (objs.length === 0) return null;
    const cols = Array.from(new Set(objs.flatMap((o) => Object.keys(o))));
    return { cols, objs };
  }, [parsed]);

  const tryAutoFix = () => {
    const fixed = input
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, '"$1"')
      .replace(/([{,]\s*)([a-zA-Z_$][\w$]*)(\s*:)/g, '$1"$2"$3');
    try {
      const v = JSON.parse(fixed);
      setInput(JSON.stringify(v, null, indent));
      toast.success("已自动修复常见尾逗号 / 单引号 / 未加引号键名");
    } catch (e) {
      toast.error(`无法自动修复: ${String(e)}`);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => parsed.ok && setInput(parsed.text)}
            className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
          >
            格式化
          </button>
          <button
            type="button"
            onClick={() => parsed.ok && setInput(JSON.stringify(parsed.value))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            压缩单行
          </button>
          <button
            type="button"
            onClick={tryAutoFix}
            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 font-medium text-amber-800 hover:bg-amber-100"
          >
            容错修复
          </button>
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1">
            <input type="checkbox" checked={sortKeys} onChange={(e) => setSortKeys(e.target.checked)} />
            <span>按 Key 排序</span>
          </label>
          <select
            value={indent}
            onChange={(e) => setIndent(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
          >
            <option value={2}>2 空格</option>
            <option value={4}>4 空格</option>
          </select>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setViewMode(viewMode === "pretty" ? "table" : "pretty")}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            {viewMode === "pretty" ? "切换二维表格视图" : "切换代码视图"}
          </button>
          {parsed.ok && (
            <button
              type="button"
              onClick={() => void copyToClipboard(parsed.text, "格式化 JSON")}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>复制</span>
            </button>
          )}
        </div>
      </div>

      {!parsed.ok && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          语法错误：{parsed.error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <textarea
          rows={15}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="粘贴 JSON 文本..."
          className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs focus:border-blue-500 focus:outline-none"
        />
        {viewMode === "table" && tableRows ? (
          <div className="max-h-[360px] overflow-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-100 text-slate-700">
                <tr>
                  {tableRows.cols.map((c) => (
                    <th key={c} className="border-b border-slate-200 px-3 py-2 font-mono font-semibold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableRows.objs.map((o, idx) => (
                  <tr key={idx} className="border-b border-slate-100 hover:bg-slate-50">
                    {tableRows.cols.map((c) => (
                      <td key={c} className="px-3 py-1.5 font-mono text-[11px] text-slate-700">
                        {typeof o[c] === "object" && o[c] !== null
                          ? JSON.stringify(o[c])
                          : String(o[c] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <pre className="max-h-[360px] overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-sky-200">
            {parsed.ok ? parsed.text : "// 等待合法 JSON 输入..."}
          </pre>
        )}
      </div>
    </div>
  );
}

/* ==================== 3. Unix 时间戳互转 ==================== */
function TimestampConverterTool() {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [running, setRunning] = useState(true);
  const [tsInput, setTsInput] = useState(() => String(Date.now()));
  const [dtDate, setDtDate] = useState(() => todayYmd());
  const [dtTime, setDtTime] = useState(() => formatLocalDateTime(Date.now()).slice(11));

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const parsedTs = useMemo(() => {
    const n = Number(tsInput.trim());
    if (!tsInput.trim() || !Number.isFinite(n)) return null;
    const isSec = Math.abs(n) < 1e11;
    const ms = Math.round(isSec ? n * 1000 : n);
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return null;
    return {
      unit: isSec ? "10位秒级" : "13位毫秒级",
      sec: Math.floor(ms / 1000),
      ms,
      local: formatLocalDateTime(ms),
      utc: d.toISOString(),
      lunar: getLunarAlmanac(formatYmd(d)),
    };
  }, [tsInput]);

  const parsedDt = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dtDate)) return null;
    const safeT = /^\d{2}:\d{2}(:\d{2})?$/.test(dtTime.trim())
      ? dtTime.trim().length === 5
        ? `${dtTime.trim()}:00`
        : dtTime.trim()
      : "00:00:00";
    const [y, m, d] = dtDate.split("-").map(Number);
    const [hh, mm, ss] = safeT.split(":").map(Number);
    const dt = new Date(y, m - 1, d, hh, mm, ss);
    if (Number.isNaN(dt.getTime())) return null;
    return { sec: Math.floor(dt.getTime() / 1000), ms: dt.getTime(), utc: dt.toISOString() };
  }, [dtDate, dtTime]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/50 p-4 text-xs">
        <div>
          <div className="text-[11px] text-slate-500">当前实时时间（北京/本地）</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-slate-900">
            {formatLocalDateTime(nowMs)}
          </div>
          <div className="mt-1 flex flex-wrap gap-3 font-mono text-[11px] text-blue-700">
            <span>秒级: {Math.floor(nowMs / 1000)}</span>
            <span>毫秒级: {nowMs}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setRunning((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{running ? "暂停" : "继续"}</span>
          </button>
          <button
            type="button"
            onClick={() => void copyToClipboard(String(Math.floor(nowMs / 1000)), "秒级时间戳")}
            className="rounded-xl bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
          >
            复制秒级
          </button>
          <button
            type="button"
            onClick={() => void copyToClipboard(String(nowMs), "毫秒时间戳")}
            className="rounded-xl border border-blue-200 bg-white px-3 py-1.5 font-medium text-blue-700 hover:bg-blue-50"
          >
            复制毫秒
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs">
          <div className="font-semibold text-slate-800">时间戳 → 日期时间</div>
          <div className="flex gap-2">
            <input
              value={tsInput}
              onChange={(e) => setTsInput(e.target.value)}
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => setTsInput(String(Date.now()))}
              className="rounded-xl border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50"
            >
              此刻
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: "-1天", delta: -86400_000 },
              { label: "+1小时", delta: 3600_000 },
              { label: "+1天", delta: 86400_000 },
              { label: "+7天", delta: 7 * 86400_000 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setTsInput(String(Date.now() + p.delta))}
                className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-200"
              >
                {p.label}
              </button>
            ))}
          </div>
          {parsedTs && (
            <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 font-mono text-[11px]">
              <div>识别格式：{parsedTs.unit}</div>
              <div className="flex items-center justify-between">
                <span>本地时间：{parsedTs.local}</span>
                <button
                  type="button"
                  onClick={() => void copyToClipboard(parsedTs.local, "本地时间")}
                  className="text-blue-600 hover:underline"
                >
                  复制
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span>UTC ISO：{parsedTs.utc}</span>
                <button
                  type="button"
                  onClick={() => void copyToClipboard(parsedTs.utc, "UTC 时间")}
                  className="text-blue-600 hover:underline"
                >
                  复制
                </button>
              </div>
              <div className="text-slate-500">
                农历：{parsedTs.lunar.lunarDateText} · {parsedTs.lunar.ganZhiYear}年
              </div>
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs">
          <div className="font-semibold text-slate-800">日期时间 → 时间戳</div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={dtDate}
              onChange={(e) => setDtDate(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
            />
            <input
              type="text"
              value={dtTime}
              onChange={(e) => setDtTime(e.target.value)}
              placeholder="HH:mm:ss"
              className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
            />
          </div>
          {parsedDt && (
            <div className="space-y-2 rounded-xl bg-slate-50 p-3 font-mono text-[11px]">
              <div className="flex items-center justify-between">
                <span>10位秒级：{parsedDt.sec}</span>
                <button
                  type="button"
                  onClick={() => void copyToClipboard(String(parsedDt.sec), "秒级时间戳")}
                  className="text-blue-600 hover:underline"
                >
                  复制
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span>13位毫秒：{parsedDt.ms}</span>
                <button
                  type="button"
                  onClick={() => void copyToClipboard(String(parsedDt.ms), "毫秒时间戳")}
                  className="text-blue-600 hover:underline"
                >
                  复制
                </button>
              </div>
              <div className="text-slate-500">ISO：{parsedDt.utc}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ==================== 4. 现代颜色格式转换器 ==================== */
function ColorConverterTool() {
  const [input, setInput] = useState("#2563eb");
  const [alpha, setAlpha] = useState(1);

  const rgba = useMemo(() => {
    const p = parseColorToRgba(input);
    return p ? { ...p, a: alpha } : { r: 37, g: 99, b: 235, a: alpha };
  }, [input, alpha]);

  const hsl = useMemo(() => rgbToHsl(rgba.r, rgba.g, rgba.b), [rgba]);
  const hex = rgbToHex(rgba.r, rgba.g, rgba.b);
  const hexAlpha = rgbToHex(rgba.r, rgba.g, rgba.b, rgba.a);
  const rgbStr = `rgb(${rgba.r}, ${rgba.g}, ${rgba.b})`;
  const rgbaStr = `rgba(${rgba.r}, ${rgba.g}, ${rgba.b}, ${rgba.a})`;
  const hslStr = `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`;
  const hslaStr = `hsla(${hsl.h}, ${hsl.s}%, ${hsl.l}%, ${rgba.a})`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs">
          <div
            className="h-28 w-full rounded-xl border border-slate-200 shadow-inner"
            style={{ backgroundColor: rgbaStr }}
          />
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={hex}
              onChange={(e) => setInput(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded-lg border border-slate-200 bg-white p-0.5"
            />
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="#2563eb / rgb(37,99,235) / hsl(...)"
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
            />
          </div>
          <label className="block">
            <div className="flex justify-between text-[11px] text-slate-600">
              <span>不透明度 Alpha</span>
              <span className="font-mono">{Math.round(alpha * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={alpha}
              onChange={(e) => setAlpha(Number(e.target.value))}
              className="mt-1 w-full"
            />
          </label>
        </div>

        <div className="md:col-span-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
          {[
            { label: "HEX", value: hex.toUpperCase() },
            { label: "HEX (含 Alpha)", value: hexAlpha.toUpperCase() },
            { label: "RGB", value: rgbStr },
            { label: "RGBA", value: rgbaStr },
            { label: "HSL", value: hslStr },
            { label: "HSLA", value: hslaStr },
            { label: "CSS 变量", value: `--brand-color: ${rgba.a < 1 ? rgbaStr : hex};` },
            { label: "Tailwind 任意值", value: `bg-[${rgba.a < 1 ? hexAlpha : hex}]` },
          ].map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-3"
            >
              <div className="min-w-0">
                <div className="text-[10px] font-medium text-slate-400">{row.label}</div>
                <div className="truncate font-mono text-xs font-semibold text-slate-800">
                  {row.value}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyToClipboard(row.value, row.label)}
                className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
              >
                复制
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ==================== 5. cURL 命令行生成与解析 ==================== */
function CurlBuilderTool() {
  const [method, setMethod] = useState("POST");
  const [url, setUrl] = useState("https://api.example.com/v1/orders");
  const [headersText, setHeadersText] = useState("Content-Type: application/json\nAuthorization: Bearer your_token");
  const [body, setBody] = useState('{"orderId": 1001, "status": "paid"}');
  const [rawCurl, setRawCurl] = useState("");

  const generated = useMemo(() => {
    const parts = [`curl -X ${method} '${url.trim()}'`];
    for (const line of headersText.split(/\r?\n/)) {
      const t = line.trim();
      if (t) parts.push(`  -H '${t.replace(/'/g, "'\\''")}'`);
    }
    if (body.trim() && method !== "GET" && method !== "HEAD") {
      parts.push(`  -d '${body.trim().replace(/'/g, "'\\''")}'`);
    }
    return parts.join(" \\\n");
  }, [method, url, headersText, body]);

  const parseCurl = () => {
    const cleaned = rawCurl.replace(/\\\r?\n/g, " ").trim();
    if (!cleaned) return;
    const mMatch = cleaned.match(/(?:-X|--request)\s+([A-Z]+)/i);
    const uMatch = cleaned.match(/https?:\/\/[^\s'"]+/);
    const hMatches = Array.from(cleaned.matchAll(/(?:-H|--header)\s+['"]([^'"]+)['"]/g)).map((m) => m[1]);
    const dMatch = cleaned.match(/(?:-d|--data|--data-raw)\s+['"]([\s\S]*?)['"](?:\s|$)/);
    if (mMatch) setMethod(mMatch[1].toUpperCase());
    else if (dMatch) setMethod("POST");
    else setMethod("GET");
    if (uMatch) setUrl(uMatch[0]);
    if (hMatches.length) setHeadersText(hMatches.join("\n"));
    if (dMatch) setBody(dMatch[1]);
    toast.success("已反向解析 cURL 命令至表单");
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div className="mb-1.5 flex items-center justify-between font-medium text-slate-700">
          <span>反向解析已有 cURL 命令（粘贴后点击解析）</span>
          <button
            type="button"
            onClick={parseCurl}
            className="rounded-lg bg-slate-800 px-3 py-1 text-[11px] font-medium text-white hover:bg-slate-700"
          >
            解析填充表单
          </button>
        </div>
        <textarea
          rows={2}
          value={rawCurl}
          onChange={(e) => setRawCurl(e.target.value)}
          placeholder="curl -X POST 'https://...' -H 'Authorization: Bearer xxx' -d '{...}'"
          className="w-full rounded-lg border border-slate-200 bg-white p-2 font-mono text-[11px]"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-mono font-semibold"
            >
              {["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <label className="block">
            <span className="font-medium text-slate-600">Headers（每行一个 Key: Value）</span>
            <textarea
              rows={4}
              value={headersText}
              onChange={(e) => setHeadersText(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 font-mono"
            />
          </label>
          <label className="block">
            <span className="font-medium text-slate-600">Request Body</span>
            <textarea
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 font-mono"
            />
          </label>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between font-medium text-slate-700">
            <span>生成的 cURL 命令</span>
            <button
              type="button"
              onClick={() => void copyToClipboard(generated, "cURL 命令")}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-white hover:bg-blue-700"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>复制</span>
            </button>
          </div>
          <pre className="min-h-[260px] overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300">
            {generated}
          </pre>
        </div>
      </div>
    </div>
  );
}

/* ==================== 6. JSON / YAML / XML 互转 ==================== */
function toYaml(val: unknown, level = 0): string {
  const pad = "  ".repeat(level);
  if (val === null || val === undefined) return "null";
  if (typeof val === "boolean" || typeof val === "number") return String(val);
  if (typeof val === "string") {
    if (val === "" || /[:#\n"'{}[\],&*?]|^\s|\s$/.test(val)) return JSON.stringify(val);
    return val;
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return "[]";
    return val
      .map((item) => {
        if (item && typeof item === "object") {
          const inner = toYaml(item, level + 1);
          return `${pad}- ${inner.trimStart()}`;
        }
        return `${pad}- ${toYaml(item, level + 1)}`;
      })
      .join("\n");
  }
  const entries = Object.entries(val as Record<string, unknown>);
  if (entries.length === 0) return "{}";
  return entries
    .map(([k, v]) => {
      if (v && typeof v === "object" && (!Array.isArray(v) || v.length > 0)) {
        return `${pad}${k}:\n${toYaml(v, level + 1)}`;
      }
      return `${pad}${k}: ${toYaml(v, level + 1)}`;
    })
    .join("\n");
}

function parseSimpleYaml(text: string): unknown {
  const lines = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => l.trim() && !l.trim().startsWith("#"));
  const parseScalar = (s: string): unknown => {
    const t = s.trim();
    if (t === "true") return true;
    if (t === "false") return false;
    if (t === "null" || t === "~") return null;
    if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
    if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
      return t.slice(1, -1);
    }
    return t;
  };
  const root: Record<string, unknown> = {};
  const stack: { indent: number; obj: Record<string, unknown> | unknown[]; key?: string }[] = [
    { indent: -1, obj: root },
  ];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const indent = line.search(/\S/);
    const trimmed = line.trim();
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    const top = stack[stack.length - 1];
    if (trimmed.startsWith("- ")) {
      const valStr = trimmed.slice(2).trim();
      if (!Array.isArray(top.obj) && top.key) {
        const arr: unknown[] = [];
        (top.obj as Record<string, unknown>)[top.key] = arr;
        stack.push({ indent: indent - 1, obj: arr });
      }
      const curArr = stack[stack.length - 1].obj;
      if (Array.isArray(curArr)) {
        const kv = valStr.match(/^([^:]+):\s*(.*)$/);
        if (kv) {
          const item: Record<string, unknown> = {};
          item[kv[1].trim()] = kv[2] ? parseScalar(kv[2]) : {};
          curArr.push(item);
          stack.push({ indent, obj: item, key: kv[1].trim() });
        } else {
          curArr.push(parseScalar(valStr));
        }
      }
    } else {
      const idx = trimmed.indexOf(":");
      if (idx === -1) continue;
      const k = trimmed.slice(0, idx).trim();
      const rest = trimmed.slice(idx + 1).trim();
      const parent = top.obj as Record<string, unknown>;
      if (!rest) {
        const nextLine = lines[i + 1]?.trim() ?? "";
        const child: Record<string, unknown> | unknown[] = nextLine.startsWith("- ") ? [] : {};
        parent[k] = child;
        stack.push({ indent, obj: child, key: k });
      } else {
        parent[k] = parseScalar(rest);
      }
    }
  }
  return root;
}

function toXml(val: unknown, tag = "root", level = 0): string {
  const pad = "  ".repeat(level);
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  if (val === null || val === undefined) return `${pad}<${tag} />`;
  if (typeof val !== "object") return `${pad}<${tag}>${esc(String(val))}</${tag}>`;
  if (Array.isArray(val)) {
    return val.map((item) => toXml(item, tag, level)).join("\n");
  }
  const inner = Object.entries(val as Record<string, unknown>)
    .map(([k, v]) => toXml(v, k.replace(/[^a-zA-Z0-9_-]/g, "_") || "item", level + 1))
    .join("\n");
  return `${pad}<${tag}>\n${inner}\n${pad}</${tag}>`;
}

function xmlNodeToObj(node: Element): unknown {
  const children = Array.from(node.children);
  if (children.length === 0) {
    const t = (node.textContent ?? "").trim();
    if (t === "true") return true;
    if (t === "false") return false;
    if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
    return t;
  }
  const obj: Record<string, unknown> = {};
  for (const ch of children) {
    const k = ch.tagName;
    const v = xmlNodeToObj(ch);
    if (k in obj) {
      if (!Array.isArray(obj[k])) obj[k] = [obj[k]];
      (obj[k] as unknown[]).push(v);
    } else {
      obj[k] = v;
    }
  }
  return obj;
}

function JsonYamlXmlTool() {
  const [srcFmt, setSrcFmt] = useState<"json" | "yaml" | "xml">("json");
  const [dstFmt, setDstFmt] = useState<"json" | "yaml" | "xml">("yaml");
  const [input, setInput] = useState(
    '{\n  "app": "LifeWork",\n  "port": 8080,\n  "features": ["tools", "pomodoro", "self-care"]\n}',
  );

  const output = useMemo(() => {
    try {
      let data: unknown;
      if (srcFmt === "json") {
        data = JSON.parse(input);
      } else if (srcFmt === "yaml") {
        data = parseSimpleYaml(input);
      } else {
        const doc = new DOMParser().parseFromString(input, "application/xml");
        const err = doc.querySelector("parsererror");
        if (err) throw new Error(err.textContent || "XML 解析失败");
        data = { [doc.documentElement.tagName]: xmlNodeToObj(doc.documentElement) };
      }
      if (dstFmt === "json") return { ok: true as const, text: JSON.stringify(data, null, 2) };
      if (dstFmt === "yaml") return { ok: true as const, text: toYaml(data) };
      return { ok: true as const, text: `<?xml version="1.0" encoding="UTF-8"?>\n${toXml(data)}` };
    } catch (e) {
      return { ok: false as const, text: String(e) };
    }
  }, [input, srcFmt, dstFmt]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span>源格式</span>
        <select
          value={srcFmt}
          onChange={(e) => setSrcFmt(e.target.value as "json" | "yaml" | "xml")}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold"
        >
          <option value="json">JSON</option>
          <option value="yaml">YAML</option>
          <option value="xml">XML</option>
        </select>
        <span>→ 目标格式</span>
        <select
          value={dstFmt}
          onChange={(e) => setDstFmt(e.target.value as "json" | "yaml" | "xml")}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold"
        >
          <option value="yaml">YAML</option>
          <option value="json">JSON</option>
          <option value="xml">XML</option>
        </select>
        <button
          type="button"
          onClick={() => {
            if (output.ok) {
              setSrcFmt(dstFmt);
              setDstFmt(srcFmt);
              setInput(output.text);
            }
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>互换方向</span>
        </button>
        {output.ok && (
          <button
            type="button"
            onClick={() => void copyToClipboard(output.text, `${dstFmt.toUpperCase()} 结果`)}
            className="ml-auto inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>复制输出</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea
          rows={14}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs"
        />
        <textarea
          readOnly
          rows={14}
          value={output.text}
          className={`w-full rounded-xl border p-3 font-mono text-xs ${
            output.ok
              ? "border-slate-200 bg-slate-950 text-emerald-300"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        />
      </div>
    </div>
  );
}

/* ==================== 7. CSV 与 JSON 双向转换 ==================== */
function CsvJsonConverterTool() {
  const [mode, setMode] = useState<"csv2json" | "json2csv">("csv2json");
  const [input, setInput] = useState("name,role,score\n张三,研发,96\n李四,会计,92\n王五,设计,95");

  const result = useMemo(() => {
    try {
      if (mode === "csv2json") {
        const rows = parseCsvRows(input);
        if (rows.length < 2) return { ok: true as const, text: "[]" };
        const headers = rows[0].map((h, i) => h.trim() || `col_${i + 1}`);
        const objs = rows.slice(1).map((r) => {
          const o: Record<string, string> = {};
          headers.forEach((h, i) => {
            o[h] = r[i] ?? "";
          });
          return o;
        });
        return { ok: true as const, text: JSON.stringify(objs, null, 2) };
      }
      const parsed = JSON.parse(input);
      if (!Array.isArray(parsed)) throw new Error("JSON 顶层必须是数组，如 [{...}, {...}]");
      const objs = parsed.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"));
      const cols = Array.from(new Set(objs.flatMap((o) => Object.keys(o))));
      const rows = [
        cols,
        ...objs.map((o) =>
          cols.map((c) => {
            const v = o[c];
            return typeof v === "object" && v !== null ? JSON.stringify(v) : (v as string | number | boolean | null);
          }),
        ),
      ];
      return { ok: true as const, text: toCsvString(rows) };
    } catch (e) {
      return { ok: false as const, text: String(e) };
    }
  }, [input, mode]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setMode("csv2json")}
          className={`rounded-lg px-3 py-1.5 font-medium ${mode === "csv2json" ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-700"}`}
        >
          CSV → JSON
        </button>
        <button
          type="button"
          onClick={() => {
            if (mode === "csv2json" && result.ok) setInput(result.text);
            setMode("json2csv");
          }}
          className={`rounded-lg px-3 py-1.5 font-medium ${mode === "json2csv" ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-700"}`}
        >
          JSON → CSV
        </button>
        {result.ok && (
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={() => void copyToClipboard(result.text, "转换结果")}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>复制</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  mode === "json2csv" ? `\uFEFF${result.text}` : result.text,
                  mode === "json2csv" ? "export.csv" : "export.json",
                )
              }
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-medium text-white hover:bg-emerald-700"
            >
              <Download className="h-3.5 w-3.5" />
              <span>下载文件</span>
            </button>
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea
          rows={13}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs"
        />
        <textarea
          readOnly
          rows={13}
          value={result.text}
          className={`w-full rounded-xl border p-3 font-mono text-xs ${
            result.ok ? "border-slate-200 bg-slate-950 text-sky-200" : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        />
      </div>
    </div>
  );
}

/* ==================== 8. SQL DDL 转实体类 ==================== */
function SqlDdlToEntityTool() {
  const [ddl, setDdl] = useState(
    `CREATE TABLE t_policy_order (\n  id BIGINT NOT NULL COMMENT '主键ID',\n  policy_no VARCHAR(64) NOT NULL COMMENT '保单号',\n  amount DECIMAL(14,2) DEFAULT 0 COMMENT '保费金额',\n  is_paid TINYINT(1) DEFAULT 0 COMMENT '是否已支付',\n  created_at DATETIME COMMENT '创建时间'\n);`,
  );
  const [lang, setLang] = useState<"java" | "go" | "ts">("java");

  const output = useMemo(() => {
    const tblMatch = ddl.match(/create\s+table\s+(?:if\s+not\s+exists\s+)?[`"']?([\w.]+)[`"']?/i);
    const rawTable = (tblMatch?.[1] ?? "EntityModel").split(".").pop() ?? "EntityModel";
    const className = rawTable
      .replace(/^t_/, "")
      .split("_")
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
      .join("");

    const cols: { name: string; camel: string; pascal: string; sqlType: string; comment: string }[] = [];
    for (const rawLine of ddl.split(/\r?\n/)) {
      const line = rawLine.trim().replace(/,$/, "");
      if (!line || /^(create|primary|unique|key|index|constraint|\)|--)/i.test(line)) continue;
      const m = line.match(/^[`"']?(\w+)[`"']?\s+([a-zA-Z0-9_]+(?:\([^)]+\))?)(.*)$/);
      if (!m) continue;
      const colName = m[1];
      const sqlType = m[2].toUpperCase();
      const commentMatch = m[3].match(/comment\s+['"]([^'"]*)['"]/i);
      const parts = colName.toLowerCase().split("_").filter(Boolean);
      const camel = parts.map((p, idx) => (idx === 0 ? p : p[0].toUpperCase() + p.slice(1))).join("");
      const pascal = parts.map((p) => p[0].toUpperCase() + p.slice(1)).join("");
      cols.push({ name: colName, camel, pascal, sqlType, comment: commentMatch?.[1] ?? "" });
    }

    const mapJava = (t: string) => {
      if (t.startsWith("BIGINT")) return "Long";
      if (t.startsWith("TINYINT(1)") || t.startsWith("BOOL")) return "Boolean";
      if (t.startsWith("INT") || t.startsWith("TINYINT") || t.startsWith("SMALLINT")) return "Integer";
      if (t.startsWith("DECIMAL") || t.startsWith("NUMERIC")) return "BigDecimal";
      if (t.startsWith("DOUBLE") || t.startsWith("FLOAT")) return "Double";
      if (t.startsWith("DATETIME") || t.startsWith("TIMESTAMP")) return "LocalDateTime";
      if (t.startsWith("DATE")) return "LocalDate";
      return "String";
    };
    const mapGo = (t: string) => {
      if (t.startsWith("BIGINT")) return "int64";
      if (t.startsWith("TINYINT(1)") || t.startsWith("BOOL")) return "bool";
      if (t.startsWith("INT") || t.startsWith("TINYINT") || t.startsWith("SMALLINT")) return "int";
      if (t.startsWith("DECIMAL") || t.startsWith("DOUBLE") || t.startsWith("FLOAT")) return "float64";
      if (t.startsWith("DATETIME") || t.startsWith("TIMESTAMP") || t.startsWith("DATE")) return "time.Time";
      return "string";
    };
    const mapTs = (t: string) => {
      if (t.startsWith("TINYINT(1)") || t.startsWith("BOOL")) return "boolean";
      if (/^(BIGINT|INT|TINYINT|SMALLINT|DECIMAL|NUMERIC|DOUBLE|FLOAT)/.test(t)) return "number";
      return "string";
    };

    if (lang === "java") {
      const fields = cols
        .map(
          (c) =>
            `${c.comment ? `    /** ${c.comment} */\n` : ""}    private ${mapJava(c.sqlType)} ${c.camel};`,
        )
        .join("\n\n");
      return `@Data\npublic class ${className} {\n${fields}\n}`;
    }
    if (lang === "go") {
      const fields = cols
        .map(
          (c) =>
            `\t${c.pascal} ${mapGo(c.sqlType)} \`json:"${c.camel}" db:"${c.name}"\`${c.comment ? ` // ${c.comment}` : ""}`,
        )
        .join("\n");
      return `type ${className} struct {\n${fields}\n}`;
    }
    const fields = cols
      .map((c) => `  ${c.camel}: ${mapTs(c.sqlType)};${c.comment ? ` // ${c.comment}` : ""}`)
      .join("\n");
    return `export interface ${className} {\n${fields}\n}`;
  }, [ddl, lang]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "java", label: "Java (Lombok @Data)" },
            { id: "go", label: "Go Struct (json/db tag)" },
            { id: "ts", label: "TypeScript Interface" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setLang(item.id)}
            className={`rounded-lg px-3 py-1.5 font-medium ${lang === item.id ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-700"}`}
          >
            {item.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => void copyToClipboard(output, "实体类代码")}
          className="ml-auto inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700"
        >
          <Copy className="h-3.5 w-3.5" />
          <span>复制代码</span>
        </button>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea
          rows={13}
          value={ddl}
          onChange={(e) => setDdl(e.target.value)}
          className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs"
        />
        <pre className="overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300">
          {output}
        </pre>
      </div>
    </div>
  );
}

/* ==================== 9. Cron 表达式生成与预测 ==================== */
function matchCronField(expr: string, val: number, min: number, max: number): boolean {
  const clean = expr.trim().replace(/\?/g, "*");
  if (clean === "*") return true;
  for (const part of clean.split(",")) {
    const [rangePart, stepPart] = part.split("/");
    const step = stepPart ? Math.max(1, Number(stepPart)) : 1;
    let start = min;
    let end = max;
    if (rangePart !== "*") {
      if (rangePart.includes("-")) {
        const [a, b] = rangePart.split("-").map(Number);
        start = a;
        end = b;
      } else {
        start = Number(rangePart);
        end = stepPart ? max : start;
      }
    }
    if (val >= start && val <= end && (val - start) % step === 0) return true;
  }
  return false;
}

function CronGeneratorTool() {
  const [expr, setExpr] = useState("0 30 9 * * 1-5");
  const [baseMs, setBaseMs] = useState(() => Date.now());

  const predictions = useMemo(() => {
    const fields = expr.trim().split(/\s+/);
    if (fields.length !== 5 && fields.length !== 6) {
      return { ok: false as const, error: "请输入 5 段（Linux）或 6 段（Spring 含秒）Cron 表达式" };
    }
    const [secF, minF, hourF, domF, monF, dowF] =
      fields.length === 6 ? fields : ["0", ...fields];
    const results: string[] = [];
    const cur = new Date(baseMs);
    cur.setSeconds(0, 0);
    cur.setMinutes(cur.getMinutes() + 1);
    let guard = 0;
    while (results.length < 10 && guard < 120_000) {
      guard += 1;
      const mon = cur.getMonth() + 1;
      const dom = cur.getDate();
      const dow = cur.getDay();
      const hr = cur.getHours();
      const mn = cur.getMinutes();
      if (
        matchCronField(monF, mon, 1, 12) &&
        matchCronField(domF, dom, 1, 31) &&
        (matchCronField(dowF, dow, 0, 7) || (dow === 0 && matchCronField(dowF, 7, 0, 7))) &&
        matchCronField(hourF, hr, 0, 23) &&
        matchCronField(minF, mn, 0, 59)
      ) {
        const secDisplay = /^\d+$/.test(secF) ? secF.padStart(2, "0") : "00";
        results.push(`${formatLocalDateTime(cur.getTime()).slice(0, 17)}${secDisplay}`);
      }
      cur.setMinutes(cur.getMinutes() + 1);
    }
    return { ok: true as const, kind: fields.length === 6 ? "Spring/Quartz 6段" : "Linux 5段", results };
  }, [expr, baseMs]);

  const presets = [
    { label: "每 5 分钟", v: "*/5 * * * *" },
    { label: "每小时整点", v: "0 * * * *" },
    { label: "工作日 09:30", v: "0 30 9 * * 1-5" },
    { label: "每日 18:00", v: "0 0 18 * * *" },
    { label: "每月 1 日 02:00", v: "0 2 1 * *" },
  ];

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap gap-2">
        <input
          value={expr}
          onChange={(e) => setExpr(e.target.value)}
          className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
        />
        <button
          type="button"
          onClick={() => setBaseMs(Date.now())}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50"
        >
          以当前时间重算
        </button>
        <button
          type="button"
          onClick={() => void copyToClipboard(expr, "Cron 表达式")}
          className="rounded-xl bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-700"
        >
          复制表达式
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setExpr(p.v)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-blue-50 hover:text-blue-700"
          >
            {p.label} · <code className="font-mono">{p.v}</code>
          </button>
        ))}
      </div>
      {predictions.ok ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="mb-2 font-semibold text-slate-800">
            识别格式：{predictions.kind} · 未来 10 次触发预测
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {predictions.results.map((t, i) => (
              <div
                key={t}
                className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 font-mono text-xs"
              >
                <span className="text-slate-400">#{i + 1}</span>
                <span className="font-semibold text-slate-800">{t}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
          {predictions.error}
        </div>
      )}
    </div>
  );
}

/* ==================== 10. 2~36 任意多进制与位运算 ==================== */
function RadixConverterTool() {
  const [valStr, setValStr] = useState("255");
  const [base, setBase] = useState(10);
  const [opB, setOpB] = useState("15");

  const num = useMemo(() => {
    const cleaned = valStr.trim();
    if (!cleaned) return 0;
    const n = parseInt(cleaned, base);
    return Number.isFinite(n) ? n : 0;
  }, [valStr, base]);

  const bNum = Number.parseInt(opB.trim(), 10) || 0;
  const bits = (num >>> 0).toString(2).padStart(32, "0");

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="block sm:col-span-2">
          <span className="font-medium text-slate-700">输入数值</span>
          <input
            value={valStr}
            onChange={(e) => setValStr(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
          />
        </label>
        <label className="block">
          <span className="font-medium text-slate-700">当前输入进制 (2~36)</span>
          <input
            type="number"
            min={2}
            max={36}
            value={base}
            onChange={(e) => setBase(Math.max(2, Math.min(36, Number(e.target.value) || 10)))}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {[2, 8, 10, 16, 36].map((r) => (
          <div key={r} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="text-[10px] text-slate-400">{r} 进制</div>
            <div className="mt-1 break-all font-mono text-xs font-bold text-slate-900">
              {num.toString(r).toUpperCase()}
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-950 p-3 text-slate-100">
        <div className="mb-1.5 text-[10px] text-slate-400">32-bit 二进制位图（高位 → 低位）</div>
        <div className="grid grid-cols-8 gap-1 font-mono text-center text-[11px]">
          {bits.match(/.{4}/g)?.map((grp, i) => (
            <div key={i} className="rounded bg-slate-800 py-1 text-emerald-300">
              {grp}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-700">位运算（操作数 B，十进制）</span>
          <input
            value={opB}
            onChange={(e) => setOpB(e.target.value)}
            className="w-28 rounded-lg border border-slate-200 px-2 py-1 font-mono"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 font-mono text-[11px]">
          <div className="rounded-lg bg-slate-50 p-2">A &amp; B = {num & bNum}</div>
          <div className="rounded-lg bg-slate-50 p-2">A | B = {num | bNum}</div>
          <div className="rounded-lg bg-slate-50 p-2">A ^ B = {num ^ bNum}</div>
          <div className="rounded-lg bg-slate-50 p-2">A &lt;&lt; 1 = {num << 1}</div>
          <div className="rounded-lg bg-slate-50 p-2">A &gt;&gt; 1 = {num >> 1}</div>
        </div>
      </div>
    </div>
  );
}

/* ==================== 11. JSON 单行压缩与转义反转义 ==================== */
function JsonMinEscapeTool() {
  const [input, setInput] = useState('{\n  "title": "LifeWork \\"Portable\\"",\n  "ok": true\n}');
  const [output, setOutput] = useState("");

  const run = (mode: "min" | "escape" | "unescape") => {
    try {
      if (mode === "min") {
        setOutput(JSON.stringify(JSON.parse(input)));
      } else if (mode === "escape") {
        const min = (() => {
          try {
            return JSON.stringify(JSON.parse(input));
          } catch {
            return input;
          }
        })();
        setOutput(JSON.stringify(min));
      } else {
        const parsed = JSON.parse(input.trim().startsWith('"') ? input.trim() : `"${input.trim()}"`);
        setOutput(typeof parsed === "string" ? parsed : JSON.stringify(parsed, null, 2));
      }
    } catch (e) {
      toast.error(`处理失败: ${String(e)}`);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => run("min")} className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">
          压缩为单行
        </button>
        <button type="button" onClick={() => run("escape")} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">
          压缩并转义为字符串
        </button>
        <button type="button" onClick={() => run("unescape")} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">
          反转义还原
        </button>
        {output && (
          <button
            type="button"
            onClick={() => void copyToClipboard(output, "输出文本")}
            className="ml-auto inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>复制输出</span>
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea rows={12} value={input} onChange={(e) => setInput(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        <textarea readOnly rows={12} value={output} placeholder="点击上方按钮执行转换..." className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300" />
      </div>
    </div>
  );
}

/* ==================== 12. 批量 URL 提取与参数清洗 ==================== */
const TRACKING_PARAMS = new Set([
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
  "spm", "spm_id_from", "from", "fbclid", "gclid", "igshid", "vd_source", "share_source", "msclkid",
]);

function UrlCleanerTool() {
  const [raw, setRaw] = useState(
    "看看这个链接 https://fwpt.cn/tools?utm_source=wechat&utm_medium=share&tab=sql#top 和 https://example.com/item/123?spm=a1.b2&id=123&from=timeline",
  );
  const [extraStrip, setExtraStrip] = useState("ref,source");

  const cleaned = useMemo(() => {
    const extra = new Set(extraStrip.split(/[,，\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean));
    const matches = raw.match(/https?:\/\/[^\s"'<>，。；！）)]+/g) ?? [];
    return Array.from(new Set(matches)).map((orig) => {
      try {
        const u = new URL(orig);
        const removed: string[] = [];
        for (const k of Array.from(u.searchParams.keys())) {
          const low = k.toLowerCase();
          if (TRACKING_PARAMS.has(low) || low.startsWith("utm_") || extra.has(low)) {
            u.searchParams.delete(k);
            removed.push(k);
          }
        }
        return { orig, clean: u.toString(), removed };
      } catch {
        return { orig, clean: orig, removed: [] };
      }
    });
  }, [raw, extraStrip]);

  return (
    <div className="space-y-3 text-xs">
      <textarea
        rows={5}
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        placeholder="粘贴含多个 URL 的任意文本..."
        className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2">
          <span className="text-slate-600">额外剔除参数名（逗号分隔）：</span>
          <input
            value={extraStrip}
            onChange={(e) => setExtraStrip(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1 font-mono"
          />
        </label>
        <button
          type="button"
          onClick={() => void copyToClipboard(cleaned.map((c) => c.clean).join("\n"), "清洗后的全部 URL")}
          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white"
        >
          <Copy className="h-3.5 w-3.5" />
          <span>复制全部干净链接 ({cleaned.length})</span>
        </button>
      </div>
      <div className="space-y-2">
        {cleaned.map((item, idx) => (
          <div key={idx} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="break-all font-mono font-semibold text-emerald-700">{item.clean}</span>
              <button
                type="button"
                onClick={() => void copyToClipboard(item.clean, "干净链接")}
                className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-50"
              >
                复制
              </button>
            </div>
            {item.removed.length > 0 && (
              <div className="mt-1 text-[10px] text-slate-400">
                已剔除参数：{item.removed.join(", ")}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function FwptDataSqlTool({ toolId }: { toolId: string }) {
  switch (toolId) {
    case "sql-in-builder":
      return <SqlInBuilderTool />;
    case "json-formatter":
      return <JsonFormatterTool />;
    case "timestamp-converter":
      return <TimestampConverterTool />;
    case "color-converter-calc":
      return <ColorConverterTool />;
    case "curl-builder":
      return <CurlBuilderTool />;
    case "json-yaml-xml-converter":
      return <JsonYamlXmlTool />;
    case "csv-json-converter":
      return <CsvJsonConverterTool />;
    case "sql-ddl-to-entity":
      return <SqlDdlToEntityTool />;
    case "cron-generator":
      return <CronGeneratorTool />;
    case "radix-converter":
      return <RadixConverterTool />;
    case "json-min-escape":
      return <JsonMinEscapeTool />;
    case "url-cleaner-builder":
      return <UrlCleanerTool />;
    default:
      return null;
  }
}
