import { useEffect, useMemo, useState } from "react";
import { Flag, Pause, Play, RotateCcw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { addDaysYmd, diffDaysYmd, todayYmd } from "../../lib/date";
import { getLunarAlmanac } from "../../lib/lunar";
import type { CnDayInfo } from "../../lib/types";
import { formatMoney } from "./helpers";

/* ==================== 62. 商业与公积金房贷计算器 ==================== */
function calcEqualPayment(principal: number, annualRatePct: number, years: number) {
  const n = Math.max(1, Math.round(years * 12));
  const r = annualRatePct / 100 / 12;
  if (principal <= 0) return { firstMonth: 0, totalPay: 0, totalInterest: 0 };
  if (r <= 0) return { firstMonth: principal / n, totalPay: principal, totalInterest: 0 };
  const pow = Math.pow(1 + r, n);
  const monthly = (principal * r * pow) / (pow - 1);
  const totalPay = monthly * n;
  return { firstMonth: monthly, totalPay, totalInterest: totalPay - principal };
}

function calcEqualPrincipal(principal: number, annualRatePct: number, years: number) {
  const n = Math.max(1, Math.round(years * 12));
  const r = annualRatePct / 100 / 12;
  if (principal <= 0) return { firstMonth: 0, lastMonth: 0, monthlyDrop: 0, totalPay: 0, totalInterest: 0 };
  const base = principal / n;
  const firstMonth = base + principal * r;
  const lastMonth = base + base * r;
  const monthlyDrop = base * r;
  const totalInterest = ((n + 1) * principal * r) / 2;
  return { firstMonth, lastMonth, monthlyDrop, totalPay: principal + totalInterest, totalInterest };
}

function MortgageCalcTool() {
  const [commWan, setCommWan] = useState(100);
  const [commRate, setCommRate] = useState(3.2);
  const [fundWan, setFundWan] = useState(60);
  const [fundRate, setFundRate] = useState(2.85);
  const [years, setYears] = useState(30);

  const res = useMemo(() => {
    const cP = Math.max(0, commWan) * 10000;
    const fP = Math.max(0, fundWan) * 10000;
    const c1 = calcEqualPayment(cP, commRate, years);
    const f1 = calcEqualPayment(fP, fundRate, years);
    const c2 = calcEqualPrincipal(cP, commRate, years);
    const f2 = calcEqualPrincipal(fP, fundRate, years);
    return {
      principal: cP + fP,
      ep: { firstMonth: c1.firstMonth + f1.firstMonth, totalPay: c1.totalPay + f1.totalPay, totalInterest: c1.totalInterest + f1.totalInterest },
      epr: {
        firstMonth: c2.firstMonth + f2.firstMonth,
        lastMonth: c2.lastMonth + f2.lastMonth,
        monthlyDrop: c2.monthlyDrop + f2.monthlyDrop,
        totalPay: c2.totalPay + f2.totalPay,
        totalInterest: c2.totalInterest + f2.totalInterest,
      },
    };
  }, [commWan, commRate, fundWan, fundRate, years]);

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <label className="block"><span>商贷金额 (万元)</span><input type="number" min={0} value={commWan} onChange={(e) => setCommWan(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>商贷年利率 (%)</span><input type="number" step={0.05} value={commRate} onChange={(e) => setCommRate(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>公积金 (万元)</span><input type="number" min={0} value={fundWan} onChange={(e) => setFundWan(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>公积金利率 (%)</span><input type="number" step={0.05} value={fundRate} onChange={(e) => setFundRate(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>贷款年限 (年)</span><input type="number" min={1} max={35} value={years} onChange={(e) => setYears(Math.max(1, Math.min(35, Number(e.target.value) || 30)))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 space-y-2">
          <div className="font-bold text-blue-900">等额本息（每月还款固定）</div>
          <div className="font-mono text-2xl font-bold text-blue-700">¥ {formatMoney(res.ep.firstMonth)} <span className="text-xs font-normal">/月</span></div>
          <div className="text-slate-600">总利息：¥ {formatMoney(res.ep.totalInterest)} · 还款总额：¥ {formatMoney(res.ep.totalPay)}</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
          <div className="font-bold text-emerald-900">等额本金（逐月递减，总利息更省 ¥ {formatMoney(res.ep.totalInterest - res.epr.totalInterest)}）</div>
          <div className="font-mono text-2xl font-bold text-emerald-700">首月 ¥ {formatMoney(res.epr.firstMonth)} <span className="text-xs font-normal">（每月递减 ¥{formatMoney(res.epr.monthlyDrop)}）</span></div>
          <div className="text-slate-600">末月：¥ {formatMoney(res.epr.lastMonth)} · 总利息：¥ {formatMoney(res.epr.totalInterest)}</div>
        </div>
      </div>
    </div>
  );
}

/* ==================== 63. 个人所得税与五险一金精算器 ==================== */
function calcAnnualIit(taxableAnnual: number): number {
  const x = Math.max(0, taxableAnnual);
  if (x <= 36000) return x * 0.03;
  if (x <= 144000) return x * 0.1 - 2520;
  if (x <= 300000) return x * 0.2 - 16920;
  if (x <= 420000) return x * 0.25 - 31920;
  if (x <= 660000) return x * 0.3 - 52920;
  if (x <= 960000) return x * 0.35 - 85920;
  return x * 0.45 - 181920;
}

function SalaryTaxCalcTool() {
  const [gross, setGross] = useState(20000);
  const [socialPct, setSocialPct] = useState(10.5);
  const [fundPct, setFundPct] = useState(12);
  const [specialDeduct, setSpecialDeduct] = useState(2000);

  const res = useMemo(() => {
    const social = gross * (socialPct / 100);
    const fund = gross * (fundPct / 100);
    const annualTaxable = Math.max(0, (gross - social - fund - 5000 - specialDeduct) * 12);
    const annualTax = calcAnnualIit(annualTaxable);
    const avgMonthlyTax = annualTax / 12;
    const netMonthly = gross - social - fund - avgMonthlyTax;
    return { social, fund, annualTaxable, annualTax, avgMonthlyTax, netMonthly, netAnnual: netMonthly * 12, fundDouble: fund * 2 };
  }, [gross, socialPct, fundPct, specialDeduct]);

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="block"><span>税前月薪 (元)</span><input type="number" value={gross} onChange={(e) => setGross(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>社保个人比例 (%)</span><input type="number" step={0.5} value={socialPct} onChange={(e) => setSocialPct(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>公积金个人比例 (%)</span><input type="number" step={1} value={fundPct} onChange={(e) => setFundPct(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>专项附加扣除 (元/月)</span><input type="number" step={500} value={specialDeduct} onChange={(e) => setSpecialDeduct(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5"><div className="text-[11px] text-emerald-700">月均税后到手</div><div className="mt-1 font-mono text-lg font-bold text-emerald-800">¥ {formatMoney(res.netMonthly)}</div></div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-3.5"><div className="text-[11px] text-blue-700">全年税后收入</div><div className="mt-1 font-mono text-lg font-bold text-blue-800">¥ {formatMoney(res.netAnnual)}</div></div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5"><div className="text-[11px] text-amber-800">月均个税 / 全年个税</div><div className="mt-1 font-mono text-sm font-bold text-amber-900">¥ {formatMoney(res.avgMonthlyTax)} / ¥ {formatMoney(res.annualTax)}</div></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5"><div className="text-[11px] text-slate-500">双边公积金入账/月</div><div className="mt-1 font-mono text-lg font-bold text-slate-800">¥ {formatMoney(res.fundDouble)}</div></div>
      </div>
    </div>
  );
}

/* ==================== 64. 复利定投与财富增长测算 ==================== */
function CompoundInterestTool() {
  const [initAmt, setInitAmt] = useState(50000);
  const [monthly, setMonthly] = useState(3000);
  const [ratePct, setRatePct] = useState(7.5);
  const [years, setYears] = useState(10);

  const schedule = useMemo(() => {
    const r = ratePct / 100 / 12;
    let bal = Math.max(0, initAmt);
    let invested = bal;
    const rows: { year: number; invested: number; balance: number; profit: number }[] = [];
    for (let y = 1; y <= Math.max(1, Math.min(40, years)); y += 1) {
      for (let m = 0; m < 12; m += 1) {
        bal = bal * (1 + r) + Math.max(0, monthly);
        invested += Math.max(0, monthly);
      }
      rows.push({ year: y, invested, balance: bal, profit: bal - invested });
    }
    return rows;
  }, [initAmt, monthly, ratePct, years]);

  const last = schedule[schedule.length - 1];

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="block"><span>初始本金 (元)</span><input type="number" value={initAmt} onChange={(e) => setInitAmt(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>每月定投 (元)</span><input type="number" value={monthly} onChange={(e) => setMonthly(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>预期年化 (%)</span><input type="number" step={0.5} value={ratePct} onChange={(e) => setRatePct(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>投资年限 (年)</span><input type="number" min={1} max={40} value={years} onChange={(e) => setYears(Number(e.target.value) || 10)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
      </div>
      {last && (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-[10px] text-slate-400">累计投入本金</div><div className="font-mono text-base font-bold">¥ {formatMoney(last.invested)}</div></div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3"><div className="text-[10px] text-emerald-700">期末总资产</div><div className="font-mono text-base font-bold text-emerald-800">¥ {formatMoney(last.balance)}</div></div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3"><div className="text-[10px] text-blue-700">复利净收益</div><div className="font-mono text-base font-bold text-blue-800">+ ¥ {formatMoney(last.profit)}</div></div>
        </div>
      )}
      <div className="max-h-56 overflow-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left">
          <thead className="sticky top-0 bg-slate-50 text-slate-500"><tr><th className="px-3 py-2">年份</th><th className="px-3 py-2">累计本金</th><th className="px-3 py-2">累计收益</th><th className="px-3 py-2">期末资产</th></tr></thead>
          <tbody>
            {schedule.map((r) => (
              <tr key={r.year} className="border-t border-slate-100 font-mono">
                <td className="px-3 py-1.5">第 {r.year} 年</td>
                <td className="px-3 py-1.5">¥ {formatMoney(r.invested)}</td>
                <td className="px-3 py-1.5 text-emerald-700">+ ¥ {formatMoney(r.profit)}</td>
                <td className="px-3 py-1.5 font-bold">¥ {formatMoney(r.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ==================== 65. 汽车分期车贷测算器 ==================== */
function CarLoanCalcTool() {
  const [price, setPrice] = useState(180000);
  const [downPct, setDownPct] = useState(30);
  const [months, setMonths] = useState(36);
  const [flatAnnualPct, setFlatAnnualPct] = useState(3.5);

  const res = useMemo(() => {
    const downPay = price * (downPct / 100);
    const loan = Math.max(0, price - downPay);
    const totalInterest = loan * (flatAnnualPct / 100) * (months / 12);
    const monthlyPay = months > 0 ? (loan + totalInterest) / months : 0;
    // Approximate true annualized IRR for flat-rate installment loan: ~ 2 * n / (n + 1) * flatRate
    const realApr = months > 0 ? flatAnnualPct * ((2 * months) / (months + 1)) : 0;
    return { downPay, loan, totalInterest, monthlyPay, totalCost: price + totalInterest, realApr };
  }, [price, downPct, months, flatAnnualPct]);

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="block"><span>车价总额 (元)</span><input type="number" step={5000} value={price} onChange={(e) => setPrice(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>首付比例 (%)</span><input type="number" min={0} max={90} value={downPct} onChange={(e) => setDownPct(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>分期期数 (月)</span><input type="number" min={6} max={60} step={6} value={months} onChange={(e) => setMonths(Math.max(1, Number(e.target.value) || 36))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>名义年费率 (%)</span><input type="number" step={0.1} value={flatAnnualPct} onChange={(e) => setFlatAnnualPct(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5"><div className="text-[10px] text-blue-700">每月月供</div><div className="mt-1 font-mono text-lg font-bold text-blue-800">¥ {formatMoney(res.monthlyPay)}</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5"><div className="text-[10px] text-slate-400">首付 / 贷款额</div><div className="mt-1 font-mono font-bold">¥ {formatMoney(res.downPay, 0)} / ¥ {formatMoney(res.loan, 0)}</div></div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5"><div className="text-[10px] text-amber-800">总利息支出</div><div className="mt-1 font-mono text-base font-bold text-amber-900">¥ {formatMoney(res.totalInterest)}</div></div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5"><div className="text-[10px] text-rose-700">真实折算年化 IRR</div><div className="mt-1 font-mono text-lg font-bold text-rose-700">≈ {res.realApr.toFixed(2)}%</div></div>
      </div>
    </div>
  );
}

/* ==================== 66. 日期推算与工作日日历 ==================== */
function isDefaultWorkday(ymd: string): boolean {
  const [y, m, d] = ymd.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return dow !== 0 && dow !== 6;
}

function DateWorkdayCalcTool() {
  const today = todayYmd();
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(() => addDaysYmd(today, 14));
  const [baseDate, setBaseDate] = useState(today);
  const [delta, setDelta] = useState(10);
  const [unit, setUnit] = useState<"workday" | "natural">("workday");
  const [cnCache, setCnCache] = useState<Record<string, CnDayInfo>>({});

  useEffect(() => {
    const months = new Set<string>([start.slice(0, 7), end.slice(0, 7), baseDate.slice(0, 7), addDaysYmd(baseDate, delta * 2 + 10).slice(0, 7)]);
    let active = true;
    void Promise.all(
      Array.from(months)
        .filter((ym) => /^\d{4}-\d{2}$/.test(ym))
        .map((ym) => {
          const [y, m] = ym.split("-").map(Number);
          return api.getCalendarMonthInfo(y, m).catch(() => ({}));
        }),
    ).then((maps) => {
      if (!active) return;
      const merged: Record<string, CnDayInfo> = {};
      maps.forEach((mp) => Object.assign(merged, mp));
      setCnCache((prev) => ({ ...prev, ...merged }));
    });
    return () => {
      active = false;
    };
  }, [start, end, baseDate, delta]);

  const interval = useMemo(() => {
    const diff = diffDaysYmd(end, start);
    const low = diff >= 0 ? start : end;
    const high = diff >= 0 ? end : start;
    let work = 0;
    let rest = 0;
    if (Math.abs(diff) <= 400) {
      let cur = low;
      while (cur <= high) {
        const cn = cnCache[cur];
        if (cn ? cn.is_workday : isDefaultWorkday(cur)) work += 1;
        else rest += 1;
        cur = addDaysYmd(cur, 1);
      }
    }
    return { diff, work, rest };
  }, [start, end, cnCache]);

  const shifted = useMemo(() => {
    if (unit === "natural") {
      const target = addDaysYmd(baseDate, delta);
      return { target, almanac: getLunarAlmanac(target) };
    }
    const step = delta >= 0 ? 1 : -1;
    let rem = Math.abs(delta);
    let cur = baseDate;
    let guard = 0;
    while (rem > 0 && guard < 800) {
      cur = addDaysYmd(cur, step);
      const cn = cnCache[cur];
      if (cn ? cn.is_workday : isDefaultWorkday(cur)) rem -= 1;
      guard += 1;
    }
    return { target: cur, almanac: getLunarAlmanac(cur) };
  }, [baseDate, delta, unit, cnCache]);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="font-semibold text-slate-800">日期间隔与法定工作日统计</div>
        <div className="grid grid-cols-2 gap-2">
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 font-mono" />
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 font-mono" />
        </div>
        <div className="grid grid-cols-3 gap-2 font-mono">
          <div className="rounded-xl bg-slate-50 p-2.5"><div className="text-[10px] text-slate-400">自然日差</div><div className="text-base font-bold">{interval.diff} 天</div></div>
          <div className="rounded-xl bg-emerald-50 p-2.5"><div className="text-[10px] text-emerald-700">含工作日</div><div className="text-base font-bold text-emerald-800">{interval.work} 天</div></div>
          <div className="rounded-xl bg-amber-50 p-2.5"><div className="text-[10px] text-amber-700">含休息日</div><div className="text-base font-bold text-amber-800">{interval.rest} 天</div></div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="font-semibold text-slate-800">日期前后推算（自动跳过节假日/调休）</div>
        <div className="flex flex-wrap gap-2">
          <input type="date" value={baseDate} onChange={(e) => setBaseDate(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 font-mono" />
          <input type="number" value={delta} onChange={(e) => setDelta(Number(e.target.value) || 0)} className="w-20 rounded-xl border border-slate-200 px-2.5 py-2 font-mono" />
          <select value={unit} onChange={(e) => setUnit(e.target.value as "workday" | "natural")} className="rounded-xl border border-slate-200 bg-white px-2.5 py-2">
            <option value="workday">工作日</option>
            <option value="natural">自然日</option>
          </select>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3">
          <div className="font-mono text-lg font-bold text-blue-800">{shifted.target}</div>
          <div className="mt-1 text-[11px] text-slate-600">
            农历 {shifted.almanac.lunarDateText} · {shifted.almanac.ganZhiYear}年
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== 67. 全能物理与计算机单位换算器 ==================== */
const UNIT_GROUPS: Record<string, { label: string; units: { id: string; label: string; toBase: number }[] }> = {
  storage: {
    label: "存储容量",
    units: [
      { id: "B", label: "Byte (B)", toBase: 1 },
      { id: "KB", label: "KB (1024 B)", toBase: 1024 },
      { id: "MB", label: "MB", toBase: 1024 ** 2 },
      { id: "GB", label: "GB", toBase: 1024 ** 3 },
      { id: "TB", label: "TB", toBase: 1024 ** 4 },
    ],
  },
  length: {
    label: "长度",
    units: [
      { id: "mm", label: "毫米 (mm)", toBase: 0.001 },
      { id: "cm", label: "厘米 (cm)", toBase: 0.01 },
      { id: "m", label: "米 (m)", toBase: 1 },
      { id: "km", label: "千米 (km)", toBase: 1000 },
      { id: "in", label: "英寸 (in)", toBase: 0.0254 },
      { id: "ft", label: "英尺 (ft)", toBase: 0.3048 },
    ],
  },
  mass: {
    label: "质量",
    units: [
      { id: "g", label: "克 (g)", toBase: 0.001 },
      { id: "kg", label: "千克 (kg)", toBase: 1 },
      { id: "jin", label: "斤", toBase: 0.5 },
      { id: "lb", label: "磅 (lb)", toBase: 0.45359237 },
      { id: "t", label: "吨 (t)", toBase: 1000 },
    ],
  },
  area: {
    label: "面积",
    units: [
      { id: "sqm", label: "平方米 (m²)", toBase: 1 },
      { id: "mu", label: "亩", toBase: 666.6667 },
      { id: "ha", label: "公顷 (ha)", toBase: 10000 },
      { id: "sqkm", label: "平方千米 (km²)", toBase: 1_000_000 },
    ],
  },
};

function UnitConverterTool() {
  const [group, setGroup] = useState("storage");
  const [val, setVal] = useState(1);
  const [fromUnit, setFromUnit] = useState("GB");
  const [celsius, setCelsius] = useState(25);

  const curGroup = UNIT_GROUPS[group];
  const baseVal = val * (curGroup.units.find((u) => u.id === fromUnit)?.toBase ?? curGroup.units[0].toBase);

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(UNIT_GROUPS).map(([k, g]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setGroup(k);
              setFromUnit(g.units[0].id);
            }}
            className={`rounded-lg px-3 py-1.5 font-medium ${group === k ? "bg-blue-600 text-white" : "border border-slate-200 bg-white"}`}
          >
            {g.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="number" value={val} onChange={(e) => setVal(Number(e.target.value) || 0)} className="w-40 rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm" />
        <select value={fromUnit} onChange={(e) => setFromUnit(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2">
          {curGroup.units.map((u) => (
            <option key={u.id} value={u.id}>{u.label}</option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {curGroup.units.map((u) => (
          <div key={u.id} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="text-[10px] text-slate-400">{u.label}</div>
            <div className="mt-1 font-mono text-sm font-bold text-slate-900">
              {Number((baseVal / u.toBase).toPrecision(8)).toString()}
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
        <div className="mb-2 font-semibold text-slate-700">温度快捷换算</div>
        <div className="flex flex-wrap items-center gap-4 font-mono">
          <label className="inline-flex items-center gap-1.5">
            <span>摄氏 °C</span>
            <input type="number" value={celsius} onChange={(e) => setCelsius(Number(e.target.value) || 0)} className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1" />
          </label>
          <span>= <strong>{((celsius * 9) / 5 + 32).toFixed(2)} °F</strong></span>
          <span>= <strong>{(celsius + 273.15).toFixed(2)} K</strong></span>
        </div>
      </div>
    </div>
  );
}

/* ==================== 68. BMI 健康指数与基础代谢 ==================== */
function BmiHealthCalcTool() {
  const [gender, setGender] = useState<"male" | "female">("male");
  const [age, setAge] = useState(30);
  const [heightCm, setHeightCm] = useState(175);
  const [weightKg, setWeightKg] = useState(70);

  const bmi = heightCm > 0 ? weightKg / ((heightCm / 100) ** 2) : 0;
  const rating = bmi < 18.5 ? "偏瘦" : bmi < 24 ? "正常标准" : bmi < 28 ? "超重" : "肥胖";
  const bmr = Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + (gender === "male" ? 5 : -161));
  const waterMl = Math.round(Math.max(1500, Math.min(3800, weightKg * 33)) / 50) * 50;

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="block"><span>性别</span><select value={gender} onChange={(e) => setGender(e.target.value as "male" | "female")} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2"><option value="male">男</option><option value="female">女</option></select></label>
        <label className="block"><span>年龄 (岁)</span><input type="number" value={age} onChange={(e) => setAge(Number(e.target.value) || 25)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>身高 (cm)</span><input type="number" value={heightCm} onChange={(e) => setHeightCm(Number(e.target.value) || 170)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>体重 (kg)</span><input type="number" value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value) || 65)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5"><div className="text-[10px] text-emerald-700">BMI（中国标准）</div><div className="mt-1 font-mono text-xl font-bold text-emerald-800">{bmi.toFixed(1)} · {rating}</div></div>
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5"><div className="text-[10px] text-blue-700">基础代谢 BMR</div><div className="mt-1 font-mono text-lg font-bold text-blue-800">{bmr} kcal/天</div></div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5"><div className="text-[10px] text-amber-800">轻办公 TDEE 消耗</div><div className="mt-1 font-mono text-lg font-bold text-amber-900">{Math.round(bmr * 1.375)} kcal</div></div>
        <div className="rounded-xl border border-cyan-200 bg-cyan-50/50 p-3.5">
          <div className="text-[10px] text-cyan-700">建议每日饮水</div>
          <div className="mt-1 font-mono text-lg font-bold text-cyan-800">{waterMl} ml</div>
          <button
            type="button"
            onClick={async () => {
              try {
                const ov = await api.getSelfCareOverview();
                await api.saveSelfCareConfig({ ...ov.config, waterGoalMl: waterMl });
                toast.success(`已同步每日饮水目标为 ${waterMl} ml`);
              } catch (e) {
                toast.error(String(e));
              }
            }}
            className="mt-1 text-[11px] font-medium text-cyan-700 underline"
          >
            一键同步至身心修整
          </button>
        </div>
      </div>
    </div>
  );
}

/* ==================== 69. 全球主流多币种常用汇率换算器 ==================== */
const DEFAULT_RATES_TO_CNY: Record<string, { label: string; flag: string; rate: number }> = {
  CNY: { label: "人民币", flag: "🇨🇳", rate: 1 },
  USD: { label: "美元", flag: "🇺🇸", rate: 7.25 },
  EUR: { label: "欧元", flag: "🇪🇺", rate: 7.85 },
  GBP: { label: "英镑", flag: "🇬🇧", rate: 9.2 },
  JPY: { label: "日元", flag: "🇯🇵", rate: 0.0475 },
  HKD: { label: "港币", flag: "🇭🇰", rate: 0.93 },
  KRW: { label: "韩元", flag: "🇰🇷", rate: 0.0052 },
  AUD: { label: "澳元", flag: "🇦🇺", rate: 4.7 },
};

function CurrencyExchangeTool() {
  const [cnyAmount, setCnyAmount] = useState(1000);
  const [rates, setRates] = useState<Record<string, number>>(() =>
    Object.fromEntries(Object.entries(DEFAULT_RATES_TO_CNY).map(([k, v]) => [k, v.rate])),
  );

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center justify-between text-slate-500">
        <span>修改任意币种金额，其余币种即时联动换算（离线参考汇率，可按当日牌价微调）</span>
        <button
          type="button"
          onClick={() => setRates(Object.fromEntries(Object.entries(DEFAULT_RATES_TO_CNY).map(([k, v]) => [k, v.rate])))}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 hover:bg-slate-50"
        >
          重置参考汇率
        </button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(DEFAULT_RATES_TO_CNY).map(([code, meta]) => {
          const r = rates[code] || 1;
          const displayVal = Number((cnyAmount / r).toFixed(2));
          return (
            <div key={code} className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">{meta.flag} {meta.label} ({code})</span>
                {code !== "CNY" && (
                  <input
                    type="number"
                    step={0.001}
                    value={r}
                    title="1 单位外币兑人民币汇率"
                    onChange={(e) => setRates((prev) => ({ ...prev, [code]: Math.max(0.0001, Number(e.target.value) || meta.rate) }))}
                    className="w-16 rounded border border-slate-200 px-1 py-0.5 text-right font-mono text-[10px] text-slate-500"
                  />
                )}
              </div>
              <input
                type="number"
                value={displayVal}
                onChange={(e) => setCnyAmount((Number(e.target.value) || 0) * r)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-bold text-slate-900"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ==================== 70. 专注倒计时与毫秒秒表 ==================== */
function CountdownStopwatchTool() {
  const [cdMins, setCdMins] = useState(25);
  const [cdLeftSec, setCdLeftSec] = useState(25 * 60);
  const [cdRun, setCdRun] = useState(false);

  const [swMs, setSwMs] = useState(0);
  const [swRun, setSwRun] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);

  useEffect(() => {
    if (!cdRun) return;
    const id = window.setInterval(() => {
      setCdLeftSec((prev) => {
        if (prev <= 1) {
          setCdRun(false);
          toast.success("⏰ 倒计时结束！");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [cdRun]);

  useEffect(() => {
    if (!swRun) return;
    const start = Date.now() - swMs;
    const id = window.setInterval(() => setSwMs(Date.now() - start), 37);
    return () => window.clearInterval(id);
  }, [swRun, swMs]);

  const fmtSw = (ms: number) => {
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const cs = Math.floor((ms % 1000) / 10);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center space-y-4">
        <div className="font-semibold text-slate-800">快捷倒计时器</div>
        <div className="font-mono text-4xl font-bold text-blue-700">
          {String(Math.floor(cdLeftSec / 60)).padStart(2, "0")}:{String(cdLeftSec % 60).padStart(2, "0")}
        </div>
        <div className="flex justify-center gap-1.5">
          {[5, 10, 15, 25, 45].map((m) => (
            <button key={m} type="button" onClick={() => { setCdRun(false); setCdMins(m); setCdLeftSec(m * 60); }} className={`rounded-lg px-2.5 py-1 ${cdMins === m ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}>{m}m</button>
          ))}
        </div>
        <div className="flex justify-center gap-2">
          <button type="button" onClick={() => setCdRun((v) => !v)} className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-4 py-2 font-medium text-white">
            {cdRun ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{cdRun ? "暂停" : "开始"}</span>
          </button>
          <button type="button" onClick={() => { setCdRun(false); setCdLeftSec(cdMins * 60); }} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2">
            <RotateCcw className="h-3.5 w-3.5" />
            <span>重置</span>
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center space-y-4">
        <div className="font-semibold text-slate-800">毫秒计次秒表</div>
        <div className="font-mono text-4xl font-bold text-emerald-700">{fmtSw(swMs)}</div>
        <div className="flex justify-center gap-2">
          <button type="button" onClick={() => setSwRun((v) => !v)} className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-4 py-2 font-medium text-white">
            {swRun ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{swRun ? "暂停" : "启动"}</span>
          </button>
          <button type="button" disabled={!swRun} onClick={() => setLaps((p) => [swMs, ...p])} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 disabled:opacity-40">
            <Flag className="h-3.5 w-3.5" />
            <span>计次</span>
          </button>
          <button type="button" onClick={() => { setSwRun(false); setSwMs(0); setLaps([]); }} className="rounded-xl border border-slate-200 px-3 py-2">归零</button>
        </div>
        {laps.length > 0 && (
          <div className="max-h-28 space-y-1 overflow-auto text-left font-mono text-[11px]">
            {laps.map((ms, i) => (
              <div key={i} className="flex justify-between rounded bg-slate-50 px-3 py-1">
                <span className="text-slate-400">Lap #{laps.length - i}</span>
                <span className="font-semibold text-slate-800">{fmtSw(ms)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ==================== 71. 随机决策转盘与团队抽签 ==================== */
function DecisionSpinnerTool() {
  const [optionsText, setOptionsText] = useState("轻食沙拉\n兰州拉面\n麻辣香锅\n日料定食\n粤式烧腊\n现炒盖饭");
  const [winner, setWinner] = useState<string | null>(null);
  const [dice, setDice] = useState<number | null>(null);
  const [coin, setCoin] = useState<string | null>(null);

  const options = optionsText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

  const spin = () => {
    if (options.length === 0) return toast.warning("请至少输入 1 个候选项");
    const picked = options[Math.floor(Math.random() * options.length)];
    setWinner(picked);
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="font-semibold text-slate-800">候选项列表（每行一个）</div>
        <textarea rows={8} value={optionsText} onChange={(e) => setOptionsText(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 text-xs" />
        <button type="button" onClick={spin} className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 py-2.5 text-sm font-semibold text-white hover:opacity-95">
          <Sparkles className="h-4 w-4" />
          <span>立即随机抽取</span>
        </button>
      </div>
      <div className="space-y-4">
        <div className="flex min-h-[140px] flex-col items-center justify-center rounded-2xl border border-blue-200 bg-blue-50/40 p-6 text-center">
          <div className="text-[11px] text-slate-500">抽签结果</div>
          <div className="mt-2 text-2xl font-bold text-blue-700">{winner ?? "点击左侧按钮开始抽签"}</div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center space-y-2">
            <div className="text-slate-500">随机骰子 (1~6)</div>
            <div className="font-mono text-3xl font-bold text-slate-900">{dice ?? "🎲"}</div>
            <button type="button" onClick={() => setDice(1 + Math.floor(Math.random() * 6))} className="rounded-lg bg-slate-900 px-3 py-1 text-white">掷骰子</button>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center space-y-2">
            <div className="text-slate-500">抛硬币决策</div>
            <div className="text-2xl font-bold text-amber-600">{coin ?? "🪙"}</div>
            <button type="button" onClick={() => setCoin(Math.random() < 0.5 ? "正面 (做!)" : "反面 (换!)")} className="rounded-lg bg-amber-600 px-3 py-1 text-white">抛硬币</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FwptFinanceLifeTool({ toolId }: { toolId: string }) {
  switch (toolId) {
    case "mortgage-calc":
      return <MortgageCalcTool />;
    case "salary-tax-calc":
      return <SalaryTaxCalcTool />;
    case "financial-compound-interest":
      return <CompoundInterestTool />;
    case "car-loan-calc":
      return <CarLoanCalcTool />;
    case "date-calc":
      return <DateWorkdayCalcTool />;
    case "unit-converter":
      return <UnitConverterTool />;
    case "bmi-health-calc":
      return <BmiHealthCalcTool />;
    case "currency-exchange-calc":
      return <CurrencyExchangeTool />;
    case "countdown-timer-stopwatch":
      return <CountdownStopwatchTool />;
    case "decision-maker-spinner":
      return <DecisionSpinnerTool />;
    default:
      return null;
  }
}
