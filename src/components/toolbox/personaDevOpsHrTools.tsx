import { useMemo, useState } from "react";
import { Copy, Download } from "lucide-react";
import { addDaysYmd, diffDaysYmd, todayYmd } from "../../lib/date";
import { copyToClipboard, downloadTextFile, formatMoney, toCsvString } from "./helpers";

/* ==================== 1. Linux Chmod 权限计算与常用运维命令 ==================== */
function DevChmodCalcTool() {
  const [bits, setBits] = useState([true, true, true, true, false, true, true, false, true]); // 755
  const toggle = (i: number) => setBits((p) => p.map((v, idx) => (idx === i ? !v : v)));

  const octal = [0, 3, 6]
    .map((s) => (bits[s] ? 4 : 0) + (bits[s + 1] ? 2 : 0) + (bits[s + 2] ? 1 : 0))
    .join("");
  const sym = bits.map((v, i) => (v ? ["r", "w", "x"][i % 3] : "-")).join("");

  const setOctalPreset = (code: string) => {
    const arr: boolean[] = [];
    for (const ch of code.slice(-3)) {
      const n = Number(ch) || 0;
      arr.push(Boolean(n & 4), Boolean(n & 2), Boolean(n & 1));
    }
    if (arr.length === 9) setBits(arr);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        {[
          { code: "755", label: "755 可执行/目录" },
          { code: "644", label: "644 常规文件" },
          { code: "600", label: "600 私钥/敏感配置" },
          { code: "777", label: "777 全部开放" },
        ].map((p) => (
          <button key={p.code} type="button" onClick={() => setOctalPreset(p.code)} className={`rounded-lg px-3 py-1.5 font-mono font-medium ${octal === p.code ? "bg-blue-600 text-white" : "border border-slate-200 bg-white"}`}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {["所有者 Owner", "所属组 Group", "其他用户 Public"].map((role, ri) => (
          <div key={role} className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2">
            <div className="font-semibold text-slate-800">{role}</div>
            {["读取 Read (4)", "写入 Write (2)", "执行 Exec (1)"].map((lbl, ci) => (
              <label key={lbl} className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={bits[ri * 3 + ci]} onChange={() => toggle(ri * 3 + ci)} />
                <span>{lbl}</span>
              </label>
            ))}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950 px-4 py-3 font-mono text-sm text-emerald-300">
        <span>chmod {octal} target_file &nbsp; | &nbsp; -{sym}</span>
        <button type="button" onClick={() => void copyToClipboard(`chmod ${octal} `, "chmod 命令")} className="rounded-lg bg-blue-600 px-3 py-1 text-xs text-white">复制命令</button>
      </div>
    </div>
  );
}

/* ==================== 2. JSON 样本转 TS/Java/Go/Python 模型 ==================== */
function inferCodeFromJson(val: unknown, lang: "ts" | "java" | "go" | "py", rootName = "RootModel"): string {
  const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : "Item");
  const blocks: string[] = [];
  const visit = (obj: Record<string, unknown>, name: string) => {
    const entries = Object.entries(obj);
    if (lang === "ts") {
      const fields = entries.map(([k, v]) => `  ${k}: ${typeOf(v, cap(k))};`).join("\n");
      blocks.push(`export interface ${name} {\n${fields}\n}`);
    } else if (lang === "java") {
      const fields = entries.map(([k, v]) => `    private ${typeOf(v, cap(k))} ${k};`).join("\n");
      blocks.push(`@Data\npublic class ${name} {\n${fields}\n}`);
    } else if (lang === "go") {
      const fields = entries.map(([k, v]) => `\t${cap(k)} ${typeOf(v, cap(k))} \`json:"${k}"\``).join("\n");
      blocks.push(`type ${name} struct {\n${fields}\n}`);
    } else {
      const fields = entries.map(([k, v]) => `    ${k}: ${typeOf(v, cap(k))}`).join("\n");
      blocks.push(`@dataclass\nclass ${name}:\n${fields || "    pass"}`);
    }
  };
  const typeOf = (v: unknown, hint: string): string => {
    if (v === null || v === undefined) return lang === "ts" ? "unknown" : lang === "go" ? "any" : lang === "py" ? "Any" : "Object";
    if (typeof v === "boolean") return lang === "go" || lang === "py" ? "bool" : lang === "java" ? "Boolean" : "boolean";
    if (typeof v === "number") {
      const isInt = Number.isInteger(v);
      if (lang === "ts") return "number";
      if (lang === "java") return isInt ? "Long" : "Double";
      if (lang === "go") return isInt ? "int64" : "float64";
      return isInt ? "int" : "float";
    }
    if (typeof v === "string") return lang === "ts" || lang === "go" ? "string" : lang === "py" ? "str" : "String";
    if (Array.isArray(v)) {
      const inner = v.length > 0 ? typeOf(v[0], `${hint}Item`) : lang === "ts" ? "unknown" : "Object";
      if (lang === "ts") return `${inner}[]`;
      if (lang === "go") return `[]${inner}`;
      if (lang === "py") return `list[${inner}]`;
      return `List<${inner}>`;
    }
    visit(v as Record<string, unknown>, hint);
    return hint;
  };
  if (val && typeof val === "object" && !Array.isArray(val)) visit(val as Record<string, unknown>, rootName);
  else if (Array.isArray(val) && val[0] && typeof val[0] === "object") visit(val[0] as Record<string, unknown>, rootName);
  return blocks.reverse().join("\n\n");
}

function DevJsonToEntityTool() {
  const [jsonRaw, setJsonRaw] = useState('{\n  "orderId": 10086,\n  "amount": 299.5,\n  "paid": true,\n  "customer": { "name": "张三", "vip": true },\n  "tags": ["urgent", "online"]\n}');
  const [lang, setLang] = useState<"ts" | "java" | "go" | "py">("ts");

  const output = useMemo(() => {
    try {
      return inferCodeFromJson(JSON.parse(jsonRaw), lang);
    } catch (e) {
      return `// JSON 解析错误: ${String(e)}`;
    }
  }, [jsonRaw, lang]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "ts", label: "TypeScript" },
            { id: "java", label: "Java POJO" },
            { id: "go", label: "Go Struct" },
            { id: "py", label: "Python Dataclass" },
          ] as const
        ).map((x) => (
          <button key={x.id} type="button" onClick={() => setLang(x.id)} className={`rounded-lg px-3 py-1.5 font-medium ${lang === x.id ? "bg-blue-600 text-white" : "border border-slate-200 bg-white"}`}>{x.label}</button>
        ))}
        <button type="button" onClick={() => void copyToClipboard(output, "实体代码")} className="ml-auto inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">
          <Copy className="h-3.5 w-3.5" />
          <span>复制代码</span>
        </button>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea rows={12} value={jsonRaw} onChange={(e) => setJsonRaw(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        <pre className="overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300">{output}</pre>
      </div>
    </div>
  );
}

/* ==================== 3. 投放 ROI / 毛利率 / 盈亏平衡测算器 ==================== */
function OpsRoiFunnelTool() {
  const [price, setPrice] = useState(199);
  const [cost, setCost] = useState(65);
  const [logisticsFee, setLogisticsFee] = useState(12);
  const [platformPct, setPlatformPct] = useState(5);
  const [returnPct, setReturnPct] = useState(8);
  const [adRoi, setAdRoi] = useState(3.2);

  const res = useMemo(() => {
    const netFactor = Math.max(0.01, 1 - returnPct / 100);
    const grossProfit = price * (1 - platformPct / 100) - cost - logisticsFee;
    const grossMargin = price > 0 ? (grossProfit / price) * 100 : 0;
    const effMargin = grossMargin * netFactor;
    const breakevenRoi = effMargin > 0 ? 100 / effMargin : 0;
    const adCostPerOrder = adRoi > 0 ? price / adRoi : 0;
    const netProfitPerOrder = grossProfit * netFactor - adCostPerOrder;
    return { grossProfit, grossMargin, breakevenRoi, adCostPerOrder, netProfitPerOrder };
  }, [price, cost, logisticsFee, platformPct, returnPct, adRoi]);

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <label className="block"><span>商品售价 (元)</span><input type="number" value={price} onChange={(e) => setPrice(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>采购成本 (元)</span><input type="number" value={cost} onChange={(e) => setCost(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>快递包装 (元)</span><input type="number" value={logisticsFee} onChange={(e) => setLogisticsFee(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>平台扣点 (%)</span><input type="number" value={platformPct} onChange={(e) => setPlatformPct(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>退货率 (%)</span><input type="number" value={returnPct} onChange={(e) => setReturnPct(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>当前投放 ROI</span><input type="number" step={0.1} value={adRoi} onChange={(e) => setAdRoi(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="text-[10px] text-slate-400">单笔毛利 / 毛利率</div><div className="mt-1 font-mono text-base font-bold">¥{formatMoney(res.grossProfit)} · {res.grossMargin.toFixed(1)}%</div></div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4"><div className="text-[10px] text-amber-800">含退货保本 ROI 线</div><div className="mt-1 font-mono text-xl font-bold text-amber-900">{res.breakevenRoi.toFixed(2)}</div></div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4"><div className="text-[10px] text-blue-700">当前单均广告成本</div><div className="mt-1 font-mono text-base font-bold text-blue-800">¥ {formatMoney(res.adCostPerOrder)}</div></div>
        <div className={`rounded-2xl border p-4 ${res.netProfitPerOrder >= 0 ? "border-emerald-200 bg-emerald-50/50 text-emerald-800" : "border-rose-200 bg-rose-50/50 text-rose-800"}`}>
          <div className="text-[10px]">扣除广告后单笔净利</div>
          <div className="mt-1 font-mono text-xl font-bold">{res.netProfitPerOrder >= 0 ? "+" : ""}¥ {formatMoney(res.netProfitPerOrder)}</div>
        </div>
      </div>
    </div>
  );
}

/* ==================== 4. A/B 测试统计显著性检验器 ==================== */
function erfApprox(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-ax * ax);
  return sign * y;
}

function OpsAbSignificanceTool() {
  const [nA, setNA] = useState(5000);
  const [cA, setCA] = useState(210);
  const [nB, setNB] = useState(5000);
  const [cB, setCB] = useState(265);

  const res = useMemo(() => {
    const pA = nA > 0 ? cA / nA : 0;
    const pB = nB > 0 ? cB / nB : 0;
    const pPool = nA + nB > 0 ? (cA + cB) / (nA + nB) : 0;
    const se = Math.sqrt(pPool * (1 - pPool) * (1 / Math.max(1, nA) + 1 / Math.max(1, nB)));
    const z = se > 0 ? (pB - pA) / se : 0;
    const pVal = 1 - erfApprox(Math.abs(z) / Math.SQRT2);
    const lift = pA > 0 ? ((pB - pA) / pA) * 100 : 0;
    return { pA, pB, z, pVal, lift, significant: pVal < 0.05 };
  }, [nA, cA, nB, cB]);

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
          <div className="font-semibold text-slate-800">对照组 A（原版本）</div>
          <div className="grid grid-cols-2 gap-2">
            <label>曝光/流量<input type="number" value={nA} onChange={(e) => setNA(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono" /></label>
            <label>转化数<input type="number" value={cA} onChange={(e) => setCA(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono" /></label>
          </div>
          <div className="font-mono text-slate-600">转化率：<strong>{(res.pA * 100).toFixed(2)}%</strong></div>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/30 p-4 space-y-2">
          <div className="font-semibold text-blue-900">实验组 B（新方案）</div>
          <div className="grid grid-cols-2 gap-2">
            <label>曝光/流量<input type="number" value={nB} onChange={(e) => setNB(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono" /></label>
            <label>转化数<input type="number" value={cB} onChange={(e) => setCB(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono" /></label>
          </div>
          <div className="font-mono text-blue-800">转化率：<strong>{(res.pB * 100).toFixed(2)}%</strong>（相对提升 {res.lift >= 0 ? "+" : ""}{res.lift.toFixed(1)}%）</div>
        </div>
      </div>
      <div className={`rounded-2xl border p-4 font-semibold ${res.significant ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
        {res.significant ? "✅ 具有 95% 统计显著性（p < 0.05），可放量上线！" : "⏳ 暂未达到 95% 显著性阈值，建议继续积累样本量。"}
        <span className="ml-3 font-mono text-xs font-normal">Z = {res.z.toFixed(3)} · 双尾 p-value = {res.pVal.toFixed(4)}</span>
      </div>
    </div>
  );
}

/* ==================== 5. 推广链接 UTM 批量生成器 ==================== */
function OpsUtmBuilderTool() {
  const [baseUrl, setBaseUrl] = useState("https://fwpt.cn/tools");
  const [campaign, setCampaign] = useState("2026_winter_launch");
  const [channelsRaw, setChannelsRaw] = useState("wechat, social, banner_top\nzhihu, content, article_01\nbilibili, video, desc_link");

  const links = useMemo(() => {
    return channelsRaw
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [source = "", medium = "", content = ""] = line.split(/[,，\t]+/).map((s) => s.trim());
        try {
          const u = new URL(baseUrl.trim());
          if (source) u.searchParams.set("utm_source", source);
          if (medium) u.searchParams.set("utm_medium", medium);
          if (campaign.trim()) u.searchParams.set("utm_campaign", campaign.trim());
          if (content) u.searchParams.set("utm_content", content);
          return { source, medium, content, url: u.toString() };
        } catch {
          return { source, medium, content, url: "基础 URL 格式无效" };
        }
      });
  }, [baseUrl, campaign, channelsRaw]);

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block"><span>落地页基础 URL</span><input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>活动标识 utm_campaign</span><input value={campaign} onChange={(e) => setCampaign(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
      </div>
      <label className="block">
        <span className="font-medium text-slate-700">渠道配置列表（每行：source, medium, content）</span>
        <textarea rows={4} value={channelsRaw} onChange={(e) => setChannelsRaw(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 font-mono" />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => void copyToClipboard(links.map((l) => l.url).join("\n"), "全部 UTM 链接")} className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">复制全部链接</button>
        <button type="button" onClick={() => downloadTextFile(`\uFEFF${toCsvString([["source", "medium", "content", "UTM链接"], ...links.map((l) => [l.source, l.medium, l.content, l.url])])}`, "utm_links.csv")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">
          <Download className="h-3.5 w-3.5" />
          <span>导出 CSV</span>
        </button>
      </div>
      <div className="space-y-1.5">
        {links.map((l, i) => (
          <div key={i} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
            <span className="truncate font-mono text-[11px] text-slate-800">{l.url}</span>
            <button type="button" onClick={() => void copyToClipboard(l.url, "UTM 链接")} className="shrink-0 text-blue-600 hover:underline">复制</button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== 6. N / N+1 / 2N 离职补偿金 & 法定年假计算器 ==================== */
function HrCompensationCalcTool() {
  const [joinDate, setJoinDate] = useState("2022-04-01");
  const [leaveDate, setLeaveDate] = useState(() => todayYmd());
  const [avgSalary, setAvgSalary] = useState(20000);
  const [cityCap, setCityCap] = useState(36000);
  const [totalWorkYears, setTotalWorkYears] = useState(8);

  const res = useMemo(() => {
    const days = Math.max(0, diffDaysYmd(leaveDate, joinDate));
    const exactYears = days / 365.25;
    const fullYears = Math.floor(exactYears);
    const remMonths = (exactYears - fullYears) * 12;
    const nMonths = remMonths === 0 ? fullYears : remMonths < 6 ? fullYears + 0.5 : fullYears + 1;
    const cappedSalary = avgSalary > cityCap ? cityCap : avgSalary;
    const cappedN = avgSalary > cityCap ? Math.min(12, nMonths) : nMonths;
    const nPay = cappedN * cappedSalary;
    const n1Pay = nPay + avgSalary;
    const n2Pay = nPay * 2;
    const legalAnnualLeave = totalWorkYears < 1 ? 0 : totalWorkYears < 10 ? 5 : totalWorkYears < 20 ? 10 : 15;
    return { exactYears, nMonths: cappedN, nPay, n1Pay, n2Pay, legalAnnualLeave, isCapped: avgSalary > cityCap };
  }, [joinDate, leaveDate, avgSalary, cityCap, totalWorkYears]);

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <label className="block"><span>入职日期</span><input type="date" value={joinDate} onChange={(e) => setJoinDate(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>离职日期</span><input type="date" value={leaveDate} onChange={(e) => setLeaveDate(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>近12月均薪 (元)</span><input type="number" value={avgSalary} onChange={(e) => setAvgSalary(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>当地3倍社平封顶</span><input type="number" value={cityCap} onChange={(e) => setCityCap(Number(e.target.value) || 36000)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>累计社会工龄(年)</span><input type="number" min={0} max={45} value={totalWorkYears} onChange={(e) => setTotalWorkYears(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5"><div className="text-[10px] text-slate-400">司龄 / 折算月数 N</div><div className="mt-1 font-mono text-base font-bold">{res.exactYears.toFixed(1)}年 · N = {res.nMonths}</div></div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-3.5"><div className="text-[10px] text-blue-700">经济补偿金 N</div><div className="mt-1 font-mono text-lg font-bold text-blue-800">¥ {formatMoney(res.nPay)}</div></div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5"><div className="text-[10px] text-emerald-700">N+1（含代通知金）</div><div className="mt-1 font-mono text-lg font-bold text-emerald-800">¥ {formatMoney(res.n1Pay)}</div></div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5"><div className="text-[10px] text-amber-800">2N / 法定年假</div><div className="mt-1 font-mono text-sm font-bold text-amber-900">¥ {formatMoney(res.n2Pay)} · {res.legalAnnualLeave} 天/年</div></div>
      </div>
      <div className="text-[11px] text-slate-400">依据《劳动合同法》第47条测算（{res.isCapped ? "已触发当地三倍社平封顶与12年上限" : "未触发社平封顶"}），仅供参考。</div>
    </div>
  );
}

/* ==================== 7. 劳动合同试用期上限与续签推算器 ==================== */
function HrContractDeadlineTool() {
  const [startDate, setStartDate] = useState(() => todayYmd());
  const [months, setMonths] = useState(36);

  const res = useMemo(() => {
    const [y, m, d] = startDate.split("-").map(Number);
    const endDt = new Date(y, m - 1 + months, d - 1);
    const pad = (n: number) => String(n).padStart(2, "0");
    const endYmd = `${endDt.getFullYear()}-${pad(endDt.getMonth() + 1)}-${pad(endDt.getDate())}`;
    const maxProbMonths = months < 3 ? 0 : months < 12 ? 1 : months < 36 ? 2 : 6;
    const probDt = new Date(y, m - 1 + maxProbMonths, d - 1);
    const probEndYmd = maxProbMonths > 0 ? `${probDt.getFullYear()}-${pad(probDt.getMonth() + 1)}-${pad(probDt.getDate())}` : "不得约定试用期";
    const renewRemindYmd = addDaysYmd(endYmd, -30);
    return { endYmd, maxProbMonths, probEndYmd, renewRemindYmd };
  }, [startDate, months]);

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2"><span>合同起始日</span><input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="inline-flex items-center gap-2">
          <span>合同期限</span>
          <select value={months} onChange={(e) => setMonths(Number(e.target.value))} className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <option value={6}>6 个月</option>
            <option value={12}>1 年（12 个月）</option>
            <option value={24}>2 年（24 个月）</option>
            <option value={36}>3 年（36 个月）</option>
            <option value={60}>5 年（60 个月）</option>
          </select>
        </label>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4"><div className="text-[10px] text-blue-700">法定试用期上限</div><div className="mt-1 font-mono text-base font-bold text-blue-900">最多 {res.maxProbMonths} 个月</div><div className="mt-1 text-[11px] text-slate-600">最晚转正日：{res.probEndYmd}</div></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="text-[10px] text-slate-400">合同到期终止日</div><div className="mt-1 font-mono text-lg font-bold text-slate-900">{res.endYmd}</div></div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4"><div className="text-[10px] text-amber-800">提前 30 日续签提醒日</div><div className="mt-1 font-mono text-lg font-bold text-amber-900">{res.renewRemindYmd}</div></div>
      </div>
    </div>
  );
}

/* ==================== 8. 团队值班排班表 & 会议成本估算 ==================== */
function HrMeetingRosterTool() {
  const [membersRaw, setMembersRaw] = useState("张三\n李四\n王五\n赵六\n钱七");
  const [startDate, setStartDate] = useState(() => todayYmd());
  const [days, setDays] = useState(14);
  const [skipWeekend, setSkipWeekend] = useState(true);

  const [attendees, setAttendees] = useState(8);
  const [mins, setMins] = useState(60);
  const [hourlyRate, setHourlyRate] = useState(150);

  const schedule = useMemo(() => {
    const members = membersRaw.split(/[\r\n,，]+/).map((s) => s.trim()).filter(Boolean);
    if (members.length === 0) return [];
    const out: { date: string; weekday: string; person: string }[] = [];
    const wk = ["日", "一", "二", "三", "四", "五", "六"];
    let cur = startDate;
    let idx = 0;
    let guard = 0;
    while (out.length < Math.max(1, Math.min(60, days)) && guard < 120) {
      guard += 1;
      const [y, m, d] = cur.split("-").map(Number);
      const dow = new Date(y, m - 1, d).getDay();
      if (!skipWeekend || (dow !== 0 && dow !== 6)) {
        out.push({ date: cur, weekday: `周${wk[dow]}`, person: members[idx % members.length] });
        idx += 1;
      }
      cur = addDaysYmd(cur, 1);
    }
    return out;
  }, [membersRaw, startDate, days, skipWeekend]);

  const meetingCost = attendees * (mins / 60) * hourlyRate;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 text-xs">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="font-semibold text-slate-800">排班成员名单</div>
        <textarea rows={6} value={membersRaw} onChange={(e) => setMembersRaw(e.target.value)} className="w-full rounded-xl border border-slate-200 p-2.5" />
        <div className="grid grid-cols-2 gap-2">
          <label>起始日<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
          <label>排班天数<input type="number" min={1} max={60} value={days} onChange={(e) => setDays(Number(e.target.value) || 14)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
        </div>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={skipWeekend} onChange={(e) => setSkipWeekend(e.target.checked)} /><span>自动跳过周六日</span></label>
        <div className="border-t border-slate-100 pt-3 space-y-2">
          <div className="font-semibold text-slate-800">会议时间成本估算器</div>
          <div className="grid grid-cols-3 gap-1.5">
            <label>人数<input type="number" value={attendees} onChange={(e) => setAttendees(Number(e.target.value) || 1)} className="mt-1 w-full rounded border border-slate-200 px-1.5 py-1 font-mono" /></label>
            <label>分钟<input type="number" value={mins} onChange={(e) => setMins(Number(e.target.value) || 30)} className="mt-1 w-full rounded border border-slate-200 px-1.5 py-1 font-mono" /></label>
            <label>均时薪<input type="number" value={hourlyRate} onChange={(e) => setHourlyRate(Number(e.target.value) || 100)} className="mt-1 w-full rounded border border-slate-200 px-1.5 py-1 font-mono" /></label>
          </div>
          <div className="rounded-lg bg-amber-50 px-3 py-2 font-mono font-bold text-amber-900">
            本场会议显性人力成本：¥ {formatMoney(meetingCost)}
          </div>
        </div>
      </div>

      <div className="lg:col-span-2 space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-800">自动生成公平轮值排班表（{schedule.length} 班）</span>
          <button
            type="button"
            onClick={() => downloadTextFile(`\uFEFF${toCsvString([["日期", "星期", "值班人"], ...schedule.map((s) => [s.date, s.weekday, s.person])])}`, "duty_roster.csv")}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span>导出排班表 CSV</span>
          </button>
        </div>
        <div className="max-h-80 overflow-auto rounded-xl border border-slate-100">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-slate-50 text-slate-500"><tr><th className="px-3 py-2">日期</th><th className="px-3 py-2">星期</th><th className="px-3 py-2">当班人员</th></tr></thead>
            <tbody>
              {schedule.map((s) => (
                <tr key={s.date} className="border-t border-slate-100">
                  <td className="px-3 py-1.5 font-mono">{s.date}</td>
                  <td className="px-3 py-1.5 text-slate-500">{s.weekday}</td>
                  <td className="px-3 py-1.5 font-semibold text-blue-700">{s.person}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function PersonaDevOpsHrTool({ toolId }: { toolId: string }) {
  switch (toolId) {
    case "dev-chmod-calc":
      return <DevChmodCalcTool />;
    case "dev-json-to-entity":
      return <DevJsonToEntityTool />;
    case "ops-roi-funnel":
      return <OpsRoiFunnelTool />;
    case "ops-ab-significance":
      return <OpsAbSignificanceTool />;
    case "ops-utm-builder":
      return <OpsUtmBuilderTool />;
    case "hr-compensation-calc":
      return <HrCompensationCalcTool />;
    case "hr-contract-deadline":
      return <HrContractDeadlineTool />;
    case "hr-meeting-cost":
      return <HrMeetingRosterTool />;
    default:
      return null;
  }
}
