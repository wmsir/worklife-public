import { useMemo, useState } from "react";
import { Copy, Globe, Loader2, RefreshCw } from "lucide-react";
import { copyToClipboard } from "./helpers";

/* ==================== 52. 素数检验与质因数分解 ==================== */
function isPrimeNum(n: number): boolean {
  if (n < 2 || !Number.isInteger(n)) return false;
  if (n === 2 || n === 3) return true;
  if (n % 2 === 0 || n % 3 === 0) return false;
  for (let i = 5; i * i <= n; i += 6) {
    if (n % i === 0 || n % (i + 2) === 0) return false;
  }
  return true;
}

function factorize(n: number): [number, number][] {
  const out: [number, number][] = [];
  let x = Math.floor(Math.abs(n));
  if (x < 2) return out;
  for (let d = 2; d * d <= x; d += d === 2 ? 1 : 2) {
    let cnt = 0;
    while (x % d === 0) {
      x /= d;
      cnt += 1;
    }
    if (cnt > 0) out.push([d, cnt]);
  }
  if (x > 1) out.push([x, 1]);
  return out;
}

function PrimeNumberCheckerTool() {
  const [numStr, setNumStr] = useState("360");
  const [rangeStart, setRangeStart] = useState(1);
  const [rangeEnd, setRangeEnd] = useState(200);

  const check = useMemo(() => {
    const n = Number(numStr.trim());
    if (!Number.isSafeInteger(n) || n < 2) return null;
    const prime = isPrimeNum(n);
    const factors = factorize(n);
    const expr = factors.map(([p, e]) => (e > 1 ? `${p}^${e}` : String(p))).join(" × ");
    return { n, prime, expr, factors };
  }, [numStr]);

  const sieve = useMemo(() => {
    const lo = Math.max(2, Math.min(200_000, rangeStart || 2));
    const hi = Math.max(lo, Math.min(200_000, rangeEnd || 200));
    const isP = new Uint8Array(hi + 1).fill(1);
    isP[0] = 0;
    isP[1] = 0;
    for (let i = 2; i * i <= hi; i += 1) {
      if (isP[i]) {
        for (let j = i * i; j <= hi; j += i) isP[j] = 0;
      }
    }
    const list: number[] = [];
    for (let i = lo; i <= hi && list.length < 500; i += 1) {
      if (isP[i]) list.push(i);
    }
    return list;
  }, [rangeStart, rangeEnd]);

  return (
    <div className="space-y-4 text-xs">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="font-semibold text-slate-800">单数字素数判定与质因数分解</div>
        <div className="flex flex-wrap gap-2">
          <input value={numStr} onChange={(e) => setNumStr(e.target.value)} className="w-56 rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm" />
          <button type="button" onClick={() => setNumStr("2147483647")} className="rounded-xl border border-slate-200 px-3 py-1.5 hover:bg-slate-50">梅森素数 2³¹-1</button>
          <button type="button" onClick={() => setNumStr("360")} className="rounded-xl border border-slate-200 px-3 py-1.5 hover:bg-slate-50">示例 360</button>
        </div>
        {check && (
          <div className={`rounded-xl border p-3 font-mono ${check.prime ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-blue-200 bg-blue-50 text-blue-900"}`}>
            <div className="font-bold">
              {check.n} 是 {check.prime ? "✅ 素数（质数）" : "合数"}
            </div>
            <div className="mt-1 text-xs">质因数分解：{check.n} = {check.expr}</div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-800">
          <span>区间素数筛（埃拉托斯特尼）</span>
          <input type="number" value={rangeStart} onChange={(e) => setRangeStart(Number(e.target.value))} className="w-24 rounded-lg border border-slate-200 px-2 py-1 font-mono" />
          <span>~</span>
          <input type="number" value={rangeEnd} onChange={(e) => setRangeEnd(Number(e.target.value))} className="w-24 rounded-lg border border-slate-200 px-2 py-1 font-mono" />
          <span className="text-slate-400">共 {sieve.length} 个（最多展示前 500 个）</span>
        </div>
        <div className="max-h-40 overflow-auto rounded-xl bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700">
          {sieve.join(", ")}
        </div>
      </div>
    </div>
  );
}

/* ==================== 53. 欧姆定律与电路功率换算 ==================== */
function OhmsLawTool() {
  const [vStr, setVStr] = useState("220");
  const [iStr, setIStr] = useState("");
  const [rStr, setRStr] = useState("44");
  const [pStr, setPStr] = useState("");

  const solved = useMemo(() => {
    const parse = (s: string) => {
      const n = Number(s.trim());
      return s.trim() !== "" && Number.isFinite(n) && n > 0 ? n : null;
    };
    const V = parse(vStr);
    const I = parse(iStr);
    const R = parse(rStr);
    const P = parse(pStr);
    if (V !== null && I !== null) return { V, I, R: V / I, P: V * I, formula: "R = V / I, P = V × I" };
    if (V !== null && R !== null) return { V, I: V / R, R, P: (V * V) / R, formula: "I = V / R, P = V² / R" };
    if (V !== null && P !== null) return { V, I: P / V, R: (V * V) / P, P, formula: "I = P / V, R = V² / P" };
    if (I !== null && R !== null) return { V: I * R, I, R, P: I * I * R, formula: "V = I × R, P = I² × R" };
    if (I !== null && P !== null) return { V: P / I, I, R: P / (I * I), P, formula: "V = P / I, R = P / I²" };
    if (R !== null && P !== null) {
      const i = Math.sqrt(P / R);
      return { V: Math.sqrt(P * R), I: i, R, P, formula: "V = √(P×R), I = √(P/R)" };
    }
    return null;
  }, [vStr, iStr, rStr, pStr]);

  return (
    <div className="space-y-4 text-xs">
      <div className="text-slate-500">任填以下四项中的任意两项正数，自动联立求解其余两项（留空为待求解项）：</div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="block rounded-xl border border-slate-200 bg-white p-3">
          <span className="font-semibold text-slate-700">电压 V (伏特)</span>
          <input value={vStr} onChange={(e) => setVStr(e.target.value)} placeholder="留空自动求" className="mt-1.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono" />
        </label>
        <label className="block rounded-xl border border-slate-200 bg-white p-3">
          <span className="font-semibold text-slate-700">电流 I (安培)</span>
          <input value={iStr} onChange={(e) => setIStr(e.target.value)} placeholder="留空自动求" className="mt-1.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono" />
        </label>
        <label className="block rounded-xl border border-slate-200 bg-white p-3">
          <span className="font-semibold text-slate-700">电阻 R (欧姆 Ω)</span>
          <input value={rStr} onChange={(e) => setRStr(e.target.value)} placeholder="留空自动求" className="mt-1.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono" />
        </label>
        <label className="block rounded-xl border border-slate-200 bg-white p-3">
          <span className="font-semibold text-slate-700">功率 P (瓦特 W)</span>
          <input value={pStr} onChange={(e) => setPStr(e.target.value)} placeholder="留空自动求" className="mt-1.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono" />
        </label>
      </div>
      {solved ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2">
          <div className="text-[11px] font-medium text-emerald-700">推导公式：{solved.formula}</div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono">
            <div className="rounded-xl bg-white p-3"><div className="text-[10px] text-slate-400">电压 V</div><div className="text-base font-bold text-slate-900">{solved.V.toFixed(3)} V</div></div>
            <div className="rounded-xl bg-white p-3"><div className="text-[10px] text-slate-400">电流 I</div><div className="text-base font-bold text-slate-900">{solved.I.toFixed(3)} A</div></div>
            <div className="rounded-xl bg-white p-3"><div className="text-[10px] text-slate-400">电阻 R</div><div className="text-base font-bold text-slate-900">{solved.R.toFixed(3)} Ω</div></div>
            <div className="rounded-xl bg-white p-3"><div className="text-[10px] text-slate-400">电功率 P</div><div className="text-base font-bold text-slate-900">{solved.P.toFixed(3)} W</div></div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">请至少填写两项有效正数</div>
      )}
    </div>
  );
}

/* ==================== 54. 多维数据统计与指标分析 ==================== */
function StatisticsCalcTool() {
  const [raw, setRaw] = useState("78, 85, 92, 66, 88, 95, 74, 85, 90, 81, 79, 99, 62, 85");

  const stats = useMemo(() => {
    const nums = raw
      .split(/[\s,，;；\n]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (nums.length === 0) return null;
    const sorted = [...nums].sort((a, b) => a - b);
    const n = sorted.length;
    const sum = sorted.reduce((a, b) => a + b, 0);
    const mean = sum / n;
    const quantile = (q: number) => {
      const pos = (n - 1) * q;
      const base = Math.floor(pos);
      const rest = pos - base;
      return sorted[base + 1] !== undefined ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base];
    };
    const median = quantile(0.5);
    const q1 = quantile(0.25);
    const q3 = quantile(0.75);
    const iqr = q3 - q1;
    const variance = sorted.reduce((acc, x) => acc + (x - mean) ** 2, 0) / n;
    const stddev = Math.sqrt(variance);
    const freq = new Map<number, number>();
    sorted.forEach((x) => freq.set(x, (freq.get(x) ?? 0) + 1));
    const maxFreq = Math.max(...freq.values());
    const modes = Array.from(freq.entries()).filter(([, c]) => c === maxFreq).map(([v]) => v);

    const bins = 6;
    const min = sorted[0];
    const max = sorted[n - 1];
    const span = Math.max(1e-9, max - min);
    const hist = Array.from({ length: bins }, (_, i) => ({
      label: `${(min + (span * i) / bins).toFixed(1)}~${(min + (span * (i + 1)) / bins).toFixed(1)}`,
      count: 0,
    }));
    sorted.forEach((v) => {
      const idx = Math.min(bins - 1, Math.floor(((v - min) / span) * bins));
      hist[idx].count += 1;
    });
    return { n, sum, mean, median, modes, min, max, variance, stddev, q1, q3, iqr, hist };
  }, [raw]);

  return (
    <div className="space-y-4 text-xs">
      <textarea rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="粘贴数值列表（逗号、空格或换行分隔）..." className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
      {stats && (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              ["样本数 N", `${stats.n}`],
              ["总和 Sum", stats.sum.toFixed(2)],
              ["均值 Mean", stats.mean.toFixed(3)],
              ["中位数 Median", stats.median.toFixed(3)],
              ["众数 Mode", stats.modes.slice(0, 3).join(", ")],
              ["标准差 StdDev", stats.stddev.toFixed(3)],
              ["方差 Variance", stats.variance.toFixed(3)],
              ["四分位距 IQR", `${stats.iqr.toFixed(2)} (Q1=${stats.q1.toFixed(1)}, Q3=${stats.q3.toFixed(1)})`],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="text-[10px] text-slate-400">{k}</div>
                <div className="mt-1 font-mono text-xs font-bold text-slate-900">{v}</div>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="font-semibold text-slate-700">数据分布直方图（Min {stats.min} ~ Max {stats.max}）</div>
            {stats.hist.map((b) => {
              const maxCnt = Math.max(1, ...stats.hist.map((x) => x.count));
              return (
                <div key={b.label} className="flex items-center gap-2 font-mono text-[11px]">
                  <span className="w-28 shrink-0 text-slate-500">{b.label}</span>
                  <div className="h-4 flex-1 rounded bg-slate-100">
                    <div className="h-4 rounded bg-blue-500 transition-all" style={{ width: `${(b.count / maxCnt) * 100}%` }} />
                  </div>
                  <span className="w-8 text-right font-semibold text-slate-700">{b.count}</span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/* ==================== 55 & 56. VPS IP 体检 & 全球 IP 探针 ==================== */
function classifyIpv4(ip: string): string {
  const parts = ip.trim().split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return "非标准 IPv4";
  const [a, b] = parts;
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return "RFC1918 内网私有地址";
  if (a === 127) return "Loopback 本机环回地址";
  if (a === 100 && b >= 64 && b <= 127) return "CGNAT 运营商级 NAT 地址";
  if (a === 169 && b === 254) return "Link-Local 链路本地地址";
  return "公网单播 IPv4 地址";
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.trim().split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return null;
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function intToIpv4(num: number): string {
  const n = num >>> 0;
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}

function expandIpv6(raw: string): string {
  const clean = raw.trim();
  if (!clean.includes(":")) return "请输入有效 IPv6 地址";
  const [left, right] = clean.split("::");
  const lParts = left ? left.split(":").filter(Boolean) : [];
  const rParts = right ? right.split(":").filter(Boolean) : [];
  const missing = Math.max(0, 8 - lParts.length - rParts.length);
  const full = [...lParts, ...new Array(missing).fill("0"), ...rParts];
  if (full.length !== 8) return "IPv6 段数无效";
  return full.map((g) => g.padStart(4, "0").toLowerCase()).join(":");
}

function IpProbeAndVpsTool({ mode }: { mode: "vps" | "ip" }) {
  const [ip, setIp] = useState("8.8.8.8");
  const [ipv6, setIpv6] = useState("2001:db8::1");
  const [loading, setLoading] = useState(false);
  const [geo, setGeo] = useState<Record<string, unknown> | null>(null);
  const [geoErr, setGeoErr] = useState("");

  const ipInt = ipv4ToInt(ip);
  const ipClass = classifyIpv4(ip);

  const probeOnline = async (targetIp?: string) => {
    setLoading(true);
    setGeoErr("");
    try {
      const endpoint = targetIp ? `https://ipwho.is/${encodeURIComponent(targetIp.trim())}` : "https://ipwho.is/";
      const resp = await fetch(endpoint);
      const data = (await resp.json()) as Record<string, unknown>;
      if (data.success === false) {
        setGeoErr(String(data.message ?? "查询失败"));
        setGeo(null);
      } else {
        setGeo(data);
        if (!targetIp && typeof data.ip === "string") setIp(data.ip);
      }
    } catch (e) {
      setGeoErr(`离线或网络受限：${String(e)}（下方离线 IP 工程工具仍可正常使用）`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="输入 IPv4 地址（如 8.8.8.8）" className="w-56 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs" />
        <button type="button" disabled={loading} onClick={() => void probeOnline(ip)} className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 font-medium text-white disabled:opacity-50">
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
          <span>联网查询归属 / ASN</span>
        </button>
        <button type="button" disabled={loading} onClick={() => void probeOnline()} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50">
          <RefreshCw className="h-3.5 w-3.5" />
          <span>查本机出口 IP</span>
        </button>
      </div>

      {geoErr && <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">{geoErr}</div>}

      {geo && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5">
          {[
            ["目标 IP", String(geo.ip ?? ip)],
            ["国家 / 地区", `${String(geo.country ?? "-")} (${String(geo.country_code ?? "-")})`],
            ["省份 / 城市", `${String(geo.region ?? "-")} · ${String(geo.city ?? "-")}`],
            ["ASN / ISP", String((geo.connection as Record<string, unknown> | undefined)?.isp ?? "-")],
            ["自治域 ASN", `AS${String((geo.connection as Record<string, unknown> | undefined)?.asn ?? "-")}`],
            ["组织 Org", String((geo.connection as Record<string, unknown> | undefined)?.org ?? "-")],
            ["经纬度", `${String(geo.latitude ?? "-")}, ${String(geo.longitude ?? "-")}`],
            ["时区", String((geo.timezone as Record<string, unknown> | undefined)?.id ?? "-")],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-white p-2.5">
              <div className="text-[10px] text-slate-400">{k}</div>
              <div className="mt-0.5 truncate font-mono font-semibold text-slate-800" title={v}>{v}</div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
          <div className="font-semibold text-slate-800">离线 IPv4 工程换算</div>
          <div className="rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11px]">类型研判：{ipClass}</div>
          {ipInt !== null && (
            <>
              <div className="rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11px]">32位整数：{ipInt}（反向校验 {intToIpv4(ipInt)}）</div>
              <div className="rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11px]">十六进制：0x{ipInt.toString(16).padStart(8, "0").toUpperCase()}</div>
              <div className="rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11px]">二进制：{ipInt.toString(2).padStart(32, "0").match(/.{8}/g)?.join(".")}</div>
            </>
          )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
          <div className="font-semibold text-slate-800">{mode === "vps" ? "VPS 真实出站与 25 端口体检脚本" : "离线 IPv6 全展开"}</div>
          {mode === "vps" ? (
            <>
              <p className="text-[11px] text-slate-500">Web 端仅可推算 ASN 与地理归属；若需在目标 Linux VPS 上实测真实出站流媒体解锁与 SMTP 25 端口放行，可复制 FWPT 官方脚本执行：</p>
              <div className="flex items-center justify-between rounded-xl bg-slate-950 px-3 py-2.5 font-mono text-emerald-300">
                <span>curl -sL https://fwpt.cn/vps.sh | bash</span>
                <button type="button" onClick={() => void copyToClipboard("curl -sL https://fwpt.cn/vps.sh | bash", "VPS 体检命令")} className="ml-2 text-sky-400 hover:underline">复制</button>
              </div>
            </>
          ) : (
            <>
              <input value={ipv6} onChange={(e) => setIpv6(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono" />
              <div className="rounded-lg bg-slate-50 p-2.5 font-mono text-[11px] text-slate-800 break-all">展开：{expandIpv6(ipv6)}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ==================== 57. 多语言代码格式化与美化器 ==================== */
function formatSqlBasic(sql: string): string {
  const kws = ["SELECT", "FROM", "WHERE", "LEFT JOIN", "INNER JOIN", "RIGHT JOIN", "JOIN", "GROUP BY", "ORDER BY", "HAVING", "LIMIT", "UNION ALL", "UNION", "INSERT INTO", "VALUES", "UPDATE", "SET", "DELETE FROM"];
  let out = sql.replace(/\s+/g, " ").trim();
  for (const kw of kws) {
    out = out.replace(new RegExp(`\\b${kw}\\b`, "gi"), `\n${kw}`);
  }
  return out.replace(/\bAND\b/gi, "\n  AND").replace(/\bOR\b/gi, "\n  OR").trim();
}

function formatBraceCode(code: string): string {
  let indent = 0;
  let out = "";
  const tokens = code.replace(/\s+/g, " ").replace(/([{};])/g, "$1\n").split("\n");
  for (const raw of tokens) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("}")) indent = Math.max(0, indent - 1);
    out += `${"  ".repeat(indent)}${line}\n`;
    if (line.endsWith("{")) indent += 1;
  }
  return out.trim();
}

function formatHtmlBasic(html: string): string {
  let indent = 0;
  return html
    .replace(/>\s*</g, ">\n<")
    .split("\n")
    .map((line) => {
      const t = line.trim();
      if (!t) return "";
      if (t.startsWith("</")) indent = Math.max(0, indent - 1);
      const res = `${"  ".repeat(indent)}${t}`;
      if (/^<[^/!][^>]*[^/]>$/.test(t) && !t.includes("</")) indent += 1;
      return res;
    })
    .filter(Boolean)
    .join("\n");
}

function CodeBeautifierTool() {
  const [lang, setLang] = useState<"sql" | "js" | "css" | "html">("sql");
  const [input, setInput] = useState("select a.id, a.order_no, b.name from t_order a left join t_user b on a.uid = b.id where a.status = 1 and a.amount > 100 order by a.id desc limit 20;");
  const [output, setOutput] = useState("");

  const run = (minify: boolean) => {
    if (minify) {
      setOutput(input.replace(/\s+/g, " ").trim());
      return;
    }
    if (lang === "sql") setOutput(formatSqlBasic(input));
    else if (lang === "html") setOutput(formatHtmlBasic(input));
    else setOutput(formatBraceCode(input));
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        {(["sql", "js", "css", "html"] as const).map((l) => (
          <button key={l} type="button" onClick={() => setLang(l)} className={`rounded-lg px-3 py-1.5 font-mono uppercase font-medium ${lang === l ? "bg-blue-600 text-white" : "border border-slate-200 bg-white"}`}>
            {l}
          </button>
        ))}
        <button type="button" onClick={() => run(false)} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">美化格式化</button>
        <button type="button" onClick={() => run(true)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-50">压缩单行</button>
        {output && (
          <button type="button" onClick={() => void copyToClipboard(output, "格式化代码")} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5">
            <Copy className="h-3.5 w-3.5" />
            <span>复制</span>
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea rows={12} value={input} onChange={(e) => setInput(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        <textarea readOnly rows={12} value={output} placeholder="点击「美化格式化」查看结果..." className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300" />
      </div>
    </div>
  );
}

/* ==================== 58. IP 子网掩码与 CIDR 计算器 ==================== */
function SubnetMaskCalcTool() {
  const [cidr, setCidr] = useState("192.168.10.25/24");

  const parsed = useMemo(() => {
    const [ipPart, prefixRaw] = cidr.trim().split("/");
    const ipNum = ipv4ToInt(ipPart ?? "");
    const prefix = Number(prefixRaw);
    if (ipNum === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) return null;
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const wildcard = (~mask) >>> 0;
    const network = (ipNum & mask) >>> 0;
    const broadcast = (network | wildcard) >>> 0;
    const total = Math.pow(2, 32 - prefix);
    const usable = prefix >= 31 ? total : Math.max(0, total - 2);
    const first = prefix >= 31 ? network : (network + 1) >>> 0;
    const last = prefix >= 31 ? broadcast : (broadcast - 1) >>> 0;
    return {
      network: intToIpv4(network),
      broadcast: intToIpv4(broadcast),
      mask: intToIpv4(mask),
      wildcard: intToIpv4(wildcard),
      range: `${intToIpv4(first)} ~ ${intToIpv4(last)}`,
      total,
      usable,
    };
  }, [cidr]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-2">
        <input value={cidr} onChange={(e) => setCidr(e.target.value)} placeholder="例如 10.0.16.0/22" className="w-64 rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm" />
        {["192.168.1.0/24", "10.0.0.0/16", "172.16.8.12/22", "192.168.100.1/28"].map((p) => (
          <button key={p} type="button" onClick={() => setCidr(p)} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono hover:bg-blue-50">{p}</button>
        ))}
      </div>
      {parsed ? (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {[
            ["网络地址 Network", parsed.network],
            ["广播地址 Broadcast", parsed.broadcast],
            ["子网掩码 Netmask", parsed.mask],
            ["通配符掩码 Wildcard", parsed.wildcard],
            ["可用主机范围", parsed.range],
            ["总 IP / 可用主机数", `${parsed.total.toLocaleString()} / ${parsed.usable.toLocaleString()}`],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[10px] text-slate-400">{k}</div>
              <div className="mt-1 font-mono text-xs font-bold text-slate-900">{v}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">请输入合法 CIDR（如 192.168.1.0/24）</div>
      )}
    </div>
  );
}

/* ==================== 59. User-Agent 浏览器指纹解析 ==================== */
function UaInspectorTool() {
  const [ua, setUa] = useState(() => (typeof navigator !== "undefined" ? navigator.userAgent : ""));

  const info = useMemo(() => {
    const s = ua;
    const os = /Windows NT 10/.test(s)
      ? "Windows 10 / 11"
      : /Mac OS X/.test(s)
        ? "macOS"
        : /Android/.test(s)
          ? "Android"
          : /iPhone|iPad/.test(s)
            ? "iOS / iPadOS"
            : /Linux/.test(s)
              ? "Linux"
              : "未知系统";
    const browser = s.match(/(Edg|Chrome|Firefox|Safari|OPR)\/([\d.]+)/);
    const engine = /AppleWebKit/.test(s) ? "Blink / WebKit" : /Gecko\//.test(s) ? "Gecko" : "未知引擎";
    const device = /Mobile|Android|iPhone/.test(s) ? "移动设备" : "桌面端";
    return { os, browser: browser ? `${browser[1]} ${browser[2]}` : "未知浏览器", engine, device };
  }, [ua]);

  return (
    <div className="space-y-3 text-xs">
      <textarea rows={3} value={ua} onChange={(e) => setUa(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          ["操作系统", info.os],
          ["浏览器版本", info.browser],
          ["渲染内核", info.engine],
          ["设备形态", info.device],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="text-[10px] text-slate-400">{k}</div>
            <div className="mt-1 font-semibold text-slate-900">{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== 60. 常用网络端口速查手册 ==================== */
const PORTS_DB = [
  { port: 21, proto: "TCP", name: "FTP", desc: "文件传输协议控制端口" },
  { port: 22, proto: "TCP", name: "SSH / SFTP", desc: "安全外壳远程登录与文件传输" },
  { port: 25, proto: "TCP", name: "SMTP", desc: "邮件发送（云服务器常默认封禁出站）" },
  { port: 53, proto: "TCP/UDP", name: "DNS", desc: "域名系统解析" },
  { port: 80, proto: "TCP", name: "HTTP", desc: "超文本传输协议" },
  { port: 110, proto: "TCP", name: "POP3", desc: "邮局接收协议" },
  { port: 143, proto: "TCP", name: "IMAP", desc: "邮件访问协议" },
  { port: 443, proto: "TCP/UDP", name: "HTTPS / QUIC", desc: "TLS 加密 Web 服务" },
  { port: 465, proto: "TCP", name: "SMTPS", desc: "SSL 加密邮件提交" },
  { port: 1433, proto: "TCP", name: "SQL Server", desc: "Microsoft SQL Server 数据库" },
  { port: 1521, proto: "TCP", name: "Oracle DB", desc: "Oracle 数据库监听端口" },
  { port: 2181, proto: "TCP", name: "ZooKeeper", desc: "分布式协调服务" },
  { port: 3306, proto: "TCP", name: "MySQL / MariaDB", desc: "MySQL 关系型数据库" },
  { port: 3389, proto: "TCP/UDP", name: "RDP", desc: "Windows 远程桌面" },
  { port: 5432, proto: "TCP", name: "PostgreSQL", desc: "PostgreSQL 数据库" },
  { port: 5672, proto: "TCP", name: "RabbitMQ", desc: "AMQP 消息队列" },
  { port: 6379, proto: "TCP", name: "Redis", desc: "内存键值缓存数据库" },
  { port: 8080, proto: "TCP", name: "HTTP Alt / Tomcat", desc: "常用应用服务 / 代理端口" },
  { port: 8848, proto: "TCP", name: "Nacos", desc: "服务发现与配置中心" },
  { port: 9000, proto: "TCP", name: "MinIO / PHP-FPM", desc: "对象存储 / FastCGI" },
  { port: 9092, proto: "TCP", name: "Kafka", desc: "分布式流消息中间件" },
  { port: 9200, proto: "TCP", name: "Elasticsearch", desc: "ES HTTP REST 接口" },
  { port: 27017, proto: "TCP", name: "MongoDB", desc: "文档型 NoSQL 数据库" },
];

function PortLookupTool() {
  const [kw, setKw] = useState("");
  const rows = PORTS_DB.filter(
    (p) => !kw.trim() || `${p.port} ${p.name} ${p.desc}`.toLowerCase().includes(kw.toLowerCase()),
  );
  return (
    <div className="space-y-3 text-xs">
      <input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="搜索端口号或服务名（如 3306 / redis / ssh）..." className="w-full rounded-xl border border-slate-200 px-3 py-2" />
      <div className="max-h-80 overflow-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left">
          <thead className="sticky top-0 bg-slate-50 text-slate-600">
            <tr><th className="px-3 py-2">端口</th><th className="px-3 py-2">协议</th><th className="px-3 py-2">服务</th><th className="px-3 py-2">说明</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.port} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-3 py-1.5 font-mono font-bold text-blue-700">{r.port}</td>
                <td className="px-3 py-1.5 font-mono text-slate-500">{r.proto}</td>
                <td className="px-3 py-1.5 font-semibold text-slate-800">{r.name}</td>
                <td className="px-3 py-1.5 text-slate-600">{r.desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ==================== 61. HTTP 状态码与请求头字典 ==================== */
const HTTP_CODES = [
  { code: 200, name: "OK", tip: "请求成功，返回响应体" },
  { code: 201, name: "Created", tip: "资源创建成功（常见于 POST）" },
  { code: 204, name: "No Content", tip: "成功处理但无返回内容（常见于 DELETE）" },
  { code: 301, name: "Moved Permanently", tip: "永久重定向，搜索引擎会更新目标 URL" },
  { code: 302, name: "Found", tip: "临时重定向（常用于 SSO 登录跳转）" },
  { code: 304, name: "Not Modified", tip: "命中协商缓存（ETag / Last-Modified）" },
  { code: 400, name: "Bad Request", tip: "参数格式或 JSON 字段类型错误" },
  { code: 401, name: "Unauthorized", tip: "未登录或 Token/Cookie 已过期失效" },
  { code: 403, name: "Forbidden", tip: "已认证但无接口/资源访问权限" },
  { code: 404, name: "Not Found", tip: "路径不存在或资源已删除" },
  { code: 405, name: "Method Not Allowed", tip: "HTTP 方法不匹配（如 GET 调了 POST 接口）" },
  { code: 409, name: "Conflict", tip: "业务状态或唯一约束冲突" },
  { code: 422, name: "Unprocessable Entity", tip: "语义校验未通过" },
  { code: 429, name: "Too Many Requests", tip: "触发限流，检查 Retry-After 头" },
  { code: 500, name: "Internal Server Error", tip: "服务端未捕获异常，查看后端日志" },
  { code: 502, name: "Bad Gateway", tip: "上游服务挂掉或 Nginx 无法连接后端" },
  { code: 503, name: "Service Unavailable", tip: "服务过载、熔断或正在发版维护" },
  { code: 504, name: "Gateway Timeout", tip: "上游接口响应超时，检查慢 SQL 或超时阈值" },
];

function HttpStatusCodesTool() {
  const [kw, setKw] = useState("");
  const list = HTTP_CODES.filter(
    (c) => !kw.trim() || `${c.code} ${c.name} ${c.tip}`.toLowerCase().includes(kw.toLowerCase()),
  );
  return (
    <div className="space-y-3 text-xs">
      <input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="搜索状态码（如 401 / 502 / 超时 / 缓存）..." className="w-full rounded-xl border border-slate-200 px-3 py-2" />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {list.map((c) => (
          <div key={c.code} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center gap-2">
              <span
                className={`rounded-md px-2 py-0.5 font-mono font-bold ${
                  c.code < 300
                    ? "bg-emerald-100 text-emerald-700"
                    : c.code < 400
                      ? "bg-sky-100 text-sky-700"
                      : c.code < 500
                        ? "bg-amber-100 text-amber-800"
                        : "bg-rose-100 text-rose-700"
                }`}
              >
                {c.code}
              </span>
              <span className="font-mono font-semibold text-slate-800">{c.name}</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{c.tip}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FwptMathNetTool({ toolId }: { toolId: string }) {
  switch (toolId) {
    case "prime-number-checker":
      return <PrimeNumberCheckerTool />;
    case "ohms-law-calculator":
      return <OhmsLawTool />;
    case "statistics-calc":
      return <StatisticsCalcTool />;
    case "vps-ip-quality":
      return <IpProbeAndVpsTool mode="vps" />;
    case "ip-net-probe":
      return <IpProbeAndVpsTool mode="ip" />;
    case "code-beautifier":
      return <CodeBeautifierTool />;
    case "subnet-mask-calc":
      return <SubnetMaskCalcTool />;
    case "ua-inspector":
      return <UaInspectorTool />;
    case "port-lookup":
      return <PortLookupTool />;
    case "http-status-codes":
      return <HttpStatusCodesTool />;
    default:
      return null;
  }
}
