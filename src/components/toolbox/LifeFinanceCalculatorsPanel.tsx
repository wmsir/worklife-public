import { useMemo, useState } from "react";
import {
  Activity,
  Calculator,
  Dices,
  Droplets,
  Home,
  Landmark,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";

type LifeCalcTab = "mortgage" | "tax" | "compound" | "health" | "dice";

function fmtMoney(n: number): string {
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// China individual income tax annual brackets (comprehensive income)
function calcAnnualTax(taxableAnnual: number): { tax: number; rate: number; quickDed: number } {
  if (taxableAnnual <= 0) return { tax: 0, rate: 0, quickDed: 0 };
  const brackets = [
    { limit: 36_000, rate: 0.03, ded: 0 },
    { limit: 144_000, rate: 0.1, ded: 2_520 },
    { limit: 300_000, rate: 0.2, ded: 16_920 },
    { limit: 420_000, rate: 0.25, ded: 31_920 },
    { limit: 660_000, rate: 0.3, ded: 52_920 },
    { limit: 960_000, rate: 0.35, ded: 85_920 },
    { limit: Infinity, rate: 0.45, ded: 181_920 },
  ];
  const b = brackets.find((x) => taxableAnnual <= x.limit) ?? brackets[brackets.length - 1];
  return {
    tax: Math.max(0, taxableAnnual * b.rate - b.ded),
    rate: b.rate,
    quickDed: b.ded,
  };
}

export function LifeFinanceCalculatorsPanel() {
  const [sub, setSub] = useState<LifeCalcTab>("mortgage");

  // 1. Mortgage
  const [loanWan, setLoanWan] = useState("100");
  const [loanYears, setLoanYears] = useState("30");
  const [loanRatePct, setLoanRatePct] = useState("3.20");

  // 2. China Income Tax
  const [grossMonth, setGrossMonth] = useState("20000");
  const [socialMonth, setSocialMonth] = useState("3500");
  const [specialMonth, setSpecialMonth] = useState("2000");

  // 3. Compound Investment
  const [initCap, setInitCap] = useState("50000");
  const [monthlyAdd, setMonthlyAdd] = useState("3000");
  const [annualYield, setAnnualYield] = useState("6.5");
  const [investYears, setInvestYears] = useState("15");

  // 4. BMI & BMR & Hydration
  const [gender, setGender] = useState<"male" | "female">("male");
  const [age, setAge] = useState("30");
  const [heightCm, setHeightCm] = useState("175");
  const [weightKg, setWeightKg] = useState("70");
  const [activityFactor, setActivityFactor] = useState("1.375");
  const [syncingWater, setSyncingWater] = useState(false);

  // 5. Random Decision Wheel
  const [optionsText, setOptionsText] = useState(
    "黄焖鸡米饭\n牛肉拉面\n轻食沙拉\n麻辣烫\n隆江猪脚饭\n烤肉拌饭",
  );
  const [pickedOption, setPickedOption] = useState<string>("");

  const mortgageResult = useMemo(() => {
    const principal = Math.max(0, Number(loanWan) || 0) * 10_000;
    const months = Math.max(1, Math.min(480, Math.round((Number(loanYears) || 0) * 12)));
    const r = Math.max(0, Number(loanRatePct) || 0) / 100 / 12;
    if (principal <= 0) return null;

    // 等额本息
    const eqPay =
      r === 0
        ? principal / months
        : (principal * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
    const eqTotal = eqPay * months;
    const eqInterest = eqTotal - principal;

    // 等额本金
    const monthPrincipal = principal / months;
    const firstPay = monthPrincipal + principal * r;
    const lastPay = monthPrincipal + monthPrincipal * r;
    const decPerMonth = monthPrincipal * r;
    const capInterest = ((months + 1) * principal * r) / 2;
    const capTotal = principal + capInterest;

    return {
      principal,
      months,
      eqPay,
      eqInterest,
      eqTotal,
      firstPay,
      lastPay,
      decPerMonth,
      capInterest,
      capTotal,
      interestSaved: Math.max(0, eqInterest - capInterest),
    };
  }, [loanWan, loanYears, loanRatePct]);

  const taxResult = useMemo(() => {
    const gross = Math.max(0, Number(grossMonth) || 0);
    const social = Math.max(0, Number(socialMonth) || 0);
    const special = Math.max(0, Number(specialMonth) || 0);
    const monthlyBase = Math.max(0, gross - social - special - 5000);
    const annualTaxable = monthlyBase * 12;
    const { tax: annualTax, rate } = calcAnnualTax(annualTaxable);
    const avgMonthTax = annualTax / 12;
    const avgNetMonth = Math.max(0, gross - social - avgMonthTax);
    const annualNet = avgNetMonth * 12;

    // Monthly cumulative withholding schedule
    const months: { month: number; tax: number; net: number }[] = [];
    let prevCumTax = 0;
    for (let m = 1; m <= 12; m += 1) {
      const cumTaxable = monthlyBase * m;
      const cumTax = calcAnnualTax(cumTaxable).tax;
      const curTax = Math.max(0, cumTax - prevCumTax);
      prevCumTax = cumTax;
      months.push({ month: m, tax: curTax, net: Math.max(0, gross - social - curTax) });
    }
    return {
      gross,
      social,
      annualTaxable,
      annualTax,
      marginalRatePct: Math.round(rate * 100),
      effectiveRatePct: gross > 0 ? (annualTax / (gross * 12)) * 100 : 0,
      avgMonthTax,
      avgNetMonth,
      annualNet,
      months,
    };
  }, [grossMonth, socialMonth, specialMonth]);

  const compoundResult = useMemo(() => {
    const init = Math.max(0, Number(initCap) || 0);
    const mAdd = Math.max(0, Number(monthlyAdd) || 0);
    const rate = Math.max(0, Number(annualYield) || 0) / 100;
    const years = Math.max(1, Math.min(50, Math.round(Number(investYears) || 1)));
    const monthlyR = rate / 12;

    let balance = init;
    let totalInvested = init;
    const yearly: { year: number; invested: number; balance: number }[] = [];
    for (let y = 1; y <= years; y += 1) {
      for (let m = 0; m < 12; m += 1) {
        balance = (balance + mAdd) * (1 + monthlyR);
        totalInvested += mAdd;
      }
      yearly.push({ year: y, invested: totalInvested, balance });
    }
    const profit = Math.max(0, balance - totalInvested);
    return {
      totalInvested,
      finalBalance: balance,
      profit,
      multiple: totalInvested > 0 ? balance / totalInvested : 0,
      yearly,
    };
  }, [initCap, monthlyAdd, annualYield, investYears]);

  const healthResult = useMemo(() => {
    const h = Math.max(100, Number(heightCm) || 170);
    const w = Math.max(25, Number(weightKg) || 65);
    const a = Math.max(10, Number(age) || 30);
    const act = Number(activityFactor) || 1.375;
    const hm = h / 100;
    const bmi = w / (hm * hm);
    const bmiLabel =
      bmi < 18.5
        ? { text: "偏瘦", cls: "bg-sky-50 text-sky-700" }
        : bmi < 24
          ? { text: "标准健康", cls: "bg-emerald-50 text-emerald-700" }
          : bmi < 28
            ? { text: "超重注意", cls: "bg-amber-50 text-amber-800" }
            : { text: "肥胖警戒", cls: "bg-rose-50 text-rose-700" };
    // Mifflin-St Jeor equation
    const bmr =
      gender === "male"
        ? 10 * w + 6.25 * h - 5 * a + 5
        : 10 * w + 6.25 * h - 5 * a - 161;
    const tdee = bmr * act;
    const recWaterMl = Math.round((w * 33) / 50) * 50;
    return { bmi, bmiLabel, bmr: Math.round(bmr), tdee: Math.round(tdee), recWaterMl };
  }, [gender, age, heightCm, weightKg, activityFactor]);

  const handleSyncWaterGoal = async () => {
    setSyncingWater(true);
    try {
      await api.saveSelfCareConfig({
        waterGoalMl: Math.max(1000, Math.min(5000, healthResult.recWaterMl)),
        cupSizeMl: 250,
        eyeRestGoal: 4,
      });
      toast.success(`已将推荐每日饮水目标 ${healthResult.recWaterMl}ml 同步至「身心修整」`);
    } catch (err) {
      toast.error(`同步失败: ${err}`);
    } finally {
      setSyncingWater(false);
    }
  };

  const handleRollDecision = () => {
    const list = optionsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.length === 0) {
      toast.warning("请先输入至少 1 个候选项");
      return;
    }
    const chosen = list[Math.floor(Math.random() * list.length)];
    setPickedOption(chosen);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-emerald-900">
          <Calculator className="h-4 w-4 text-emerald-600" />
          <span className="font-semibold">生活财务与实用测算（融合 fwpt.cn 精选工具）</span>
          <span className="text-emerald-700/80">纯本地离线计算，工作与纯生活模式均可随时使用</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: "mortgage" as const, label: "房贷月供对比", icon: Home },
            { id: "tax" as const, label: "个税与税后工资", icon: Landmark },
            { id: "compound" as const, label: "复利定投测算", icon: TrendingUp },
            { id: "health" as const, label: "BMI / 代谢与饮水", icon: Activity },
            { id: "dice" as const, label: "随机决策助手", icon: Dices },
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
                  ? "border-emerald-500 bg-emerald-600 text-white shadow-2xs"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {sub === "mortgage" && (
        <div className="lw-card space-y-4 p-5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label>
              <span className="font-medium text-slate-700">贷款总额（万元）</span>
              <input
                type="number"
                min={1}
                step={1}
                value={loanWan}
                onChange={(e) => setLoanWan(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
              />
            </label>
            <label>
              <span className="font-medium text-slate-700">贷款期限（年）</span>
              <input
                type="number"
                min={1}
                max={40}
                value={loanYears}
                onChange={(e) => setLoanYears(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
              />
            </label>
            <label>
              <span className="font-medium text-slate-700">年利率（%）</span>
              <input
                type="number"
                min={0}
                max={15}
                step={0.05}
                value={loanRatePct}
                onChange={(e) => setLoanRatePct(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
              />
            </label>
          </div>

          {mortgageResult && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-4">
                <div className="font-semibold text-blue-900">等额本息（每月固定月供）</div>
                <div className="lw-nums mt-2 font-mono text-2xl font-bold text-blue-700">
                  ¥{fmtMoney(mortgageResult.eqPay)}
                  <span className="ml-1 text-xs font-normal text-blue-600">/ 月</span>
                </div>
                <div className="lw-nums mt-3 space-y-1 text-slate-600">
                  <div>总期数：{mortgageResult.months} 期</div>
                  <div>支付利息：¥{fmtMoney(mortgageResult.eqInterest)}</div>
                  <div>还款总额：¥{fmtMoney(mortgageResult.eqTotal)}</div>
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-emerald-900">等额本金（月供逐月递减）</span>
                  <span className="lw-nums rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                    少付利息 ¥{fmtMoney(mortgageResult.interestSaved)}
                  </span>
                </div>
                <div className="lw-nums mt-2 font-mono text-2xl font-bold text-emerald-700">
                  ¥{fmtMoney(mortgageResult.firstPay)}
                  <span className="ml-1 text-xs font-normal text-emerald-600">首月</span>
                </div>
                <div className="lw-nums mt-3 space-y-1 text-slate-600">
                  <div>
                    每月递减 ¥{fmtMoney(mortgageResult.decPerMonth)} · 末月 ¥
                    {fmtMoney(mortgageResult.lastPay)}
                  </div>
                  <div>支付利息：¥{fmtMoney(mortgageResult.capInterest)}</div>
                  <div>还款总额：¥{fmtMoney(mortgageResult.capTotal)}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {sub === "tax" && (
        <div className="lw-card space-y-4 p-5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label>
              <span className="font-medium text-slate-700">月税前工资（元）</span>
              <input
                type="number"
                min={0}
                step={500}
                value={grossMonth}
                onChange={(e) => setGrossMonth(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
              />
            </label>
            <label>
              <span className="font-medium text-slate-700">五险一金个人月缴（元）</span>
              <input
                type="number"
                min={0}
                step={100}
                value={socialMonth}
                onChange={(e) => setSocialMonth(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
              />
            </label>
            <label>
              <span className="font-medium text-slate-700">专项附加扣除月额（元）</span>
              <input
                type="number"
                min={0}
                step={500}
                value={specialMonth}
                onChange={(e) => setSpecialMonth(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl bg-emerald-50/70 p-3">
              <div className="text-[11px] text-emerald-700">月均税后到手</div>
              <div className="lw-nums mt-1 font-mono text-xl font-bold text-emerald-800">
                ¥{fmtMoney(taxResult.avgNetMonth)}
              </div>
            </div>
            <div className="rounded-xl bg-rose-50/70 p-3">
              <div className="text-[11px] text-rose-700">全年累计个税</div>
              <div className="lw-nums mt-1 font-mono text-xl font-bold text-rose-700">
                ¥{fmtMoney(taxResult.annualTax)}
              </div>
            </div>
            <div className="rounded-xl bg-blue-50/70 p-3">
              <div className="text-[11px] text-blue-700">全年税后净收入</div>
              <div className="lw-nums mt-1 font-mono text-xl font-bold text-blue-800">
                ¥{fmtMoney(taxResult.annualNet)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-100/80 p-3">
              <div className="text-[11px] text-slate-600">适用边际 / 综合税率</div>
              <div className="lw-nums mt-1 font-mono text-xl font-bold text-slate-800">
                {taxResult.marginalRatePct}%{" "}
                <span className="text-xs font-normal text-slate-500">
                  (实 {taxResult.effectiveRatePct.toFixed(1)}%)
                </span>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-2 text-[11px] font-semibold text-slate-600">
              全年 12 个月累计预扣法逐月明细（起征点 5,000 元/月）
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {taxResult.months.map((m) => (
                <div
                  key={m.month}
                  className="lw-nums rounded-xl border border-slate-200/80 bg-slate-50/70 p-2 text-center"
                >
                  <div className="text-[10px] font-semibold text-slate-500">{m.month} 月</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-emerald-700">
                    ¥{Math.round(m.net).toLocaleString()}
                  </div>
                  <div className="font-mono text-[10px] text-rose-600">
                    税 ¥{Math.round(m.tax).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {sub === "compound" && (
        <div className="lw-card space-y-4 p-5 text-xs">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label>
              <span className="font-medium text-slate-700">初始本金（元）</span>
              <input
                type="number"
                min={0}
                step={5000}
                value={initCap}
                onChange={(e) => setInitCap(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
              />
            </label>
            <label>
              <span className="font-medium text-slate-700">每月定投（元）</span>
              <input
                type="number"
                min={0}
                step={500}
                value={monthlyAdd}
                onChange={(e) => setMonthlyAdd(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
              />
            </label>
            <label>
              <span className="font-medium text-slate-700">年化收益率（%）</span>
              <input
                type="number"
                min={0}
                max={40}
                step={0.5}
                value={annualYield}
                onChange={(e) => setAnnualYield(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
              />
            </label>
            <label>
              <span className="font-medium text-slate-700">投资年限（年）</span>
              <input
                type="number"
                min={1}
                max={50}
                value={investYears}
                onChange={(e) => setInvestYears(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-100/80 p-3">
              <div className="text-[11px] text-slate-600">累计投入本金</div>
              <div className="lw-nums mt-1 font-mono text-xl font-bold text-slate-800">
                ¥{fmtMoney(compoundResult.totalInvested)}
              </div>
            </div>
            <div className="rounded-xl bg-emerald-50/70 p-3">
              <div className="text-[11px] text-emerald-700">复利净收益</div>
              <div className="lw-nums mt-1 font-mono text-xl font-bold text-emerald-700">
                +¥{fmtMoney(compoundResult.profit)}
              </div>
            </div>
            <div className="rounded-xl bg-blue-50/70 p-3">
              <div className="text-[11px] text-blue-700">期末资产终值（{compoundResult.multiple.toFixed(2)}x）</div>
              <div className="lw-nums mt-1 font-mono text-xl font-bold text-blue-800">
                ¥{fmtMoney(compoundResult.finalBalance)}
              </div>
            </div>
          </div>

          <div className="flex h-36 items-end gap-1.5 overflow-x-auto pt-4">
            {compoundResult.yearly.map((pt) => {
              const maxV = Math.max(1, compoundResult.finalBalance);
              const invH = Math.round((pt.invested / maxV) * 100);
              const profH = Math.round(((pt.balance - pt.invested) / maxV) * 100);
              return (
                <div
                  key={pt.year}
                  className="flex min-w-[24px] flex-1 flex-col items-center gap-1"
                  title={`第 ${pt.year} 年：总计 ¥${fmtMoney(pt.balance)}（本金 ¥${fmtMoney(pt.invested)}）`}
                >
                  <div className="flex w-full max-w-[26px] flex-col-reverse overflow-hidden rounded-t-md bg-slate-100">
                    <div style={{ height: `${invH}px` }} className="bg-blue-400" />
                    <div style={{ height: `${profH}px` }} className="bg-emerald-500" />
                  </div>
                  <span className="lw-nums text-[9px] text-slate-400">{pt.year}年</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {sub === "health" && (
        <div className="lw-card space-y-4 p-5 text-xs">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <label>
              <span className="font-medium text-slate-700">性别</span>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as "male" | "female")}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
              >
                <option value="male">男</option>
                <option value="female">女</option>
              </select>
            </label>
            <label>
              <span className="font-medium text-slate-700">年龄（岁）</span>
              <input
                type="number"
                min={10}
                max={100}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-xs"
              />
            </label>
            <label>
              <span className="font-medium text-slate-700">身高（cm）</span>
              <input
                type="number"
                min={100}
                max={230}
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-xs"
              />
            </label>
            <label>
              <span className="font-medium text-slate-700">体重（kg）</span>
              <input
                type="number"
                min={25}
                max={200}
                step={0.5}
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="lw-nums mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-xs"
              />
            </label>
            <label>
              <span className="font-medium text-slate-700">日常活动量</span>
              <select
                value={activityFactor}
                onChange={(e) => setActivityFactor(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs"
              >
                <option value="1.2">久坐办公 (1.2)</option>
                <option value="1.375">每周轻运动 (1.375)</option>
                <option value="1.55">中等规律运动 (1.55)</option>
                <option value="1.725">高强度训练 (1.725)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">BMI 身体质量指数</div>
              <div className="mt-1 flex items-center gap-2">
                <span className="lw-nums font-mono text-2xl font-bold text-slate-900">
                  {healthResult.bmi.toFixed(1)}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${healthResult.bmiLabel.cls}`}>
                  {healthResult.bmiLabel.text}
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">基础代谢 BMR</div>
              <div className="lw-nums mt-1 font-mono text-2xl font-bold text-slate-900">
                {healthResult.bmr} <span className="text-xs font-normal text-slate-400">kcal</span>
              </div>
            </div>
            <div className="rounded-xl bg-amber-50/70 p-3">
              <div className="text-[11px] text-amber-800">每日总消耗 TDEE</div>
              <div className="lw-nums mt-1 font-mono text-2xl font-bold text-amber-900">
                {healthResult.tdee} <span className="text-xs font-normal text-amber-700">kcal</span>
              </div>
            </div>
            <div className="flex flex-col justify-between rounded-xl bg-sky-50/70 p-3">
              <div>
                <div className="text-[11px] text-sky-700">推荐每日饮水</div>
                <div className="lw-nums mt-1 font-mono text-2xl font-bold text-sky-800">
                  {healthResult.recWaterMl} <span className="text-xs font-normal">ml</span>
                </div>
              </div>
              <button
                type="button"
                disabled={syncingWater}
                onClick={handleSyncWaterGoal}
                className="mt-2 inline-flex items-center justify-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <Droplets className="h-3 w-3" />
                <span>同步到身心修整目标</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {sub === "dice" && (
        <div className="lw-card grid grid-cols-1 gap-4 p-5 text-xs md:grid-cols-2">
          <div>
            <div className="mb-1.5 font-semibold text-slate-800">候选项列表（每行一个）</div>
            <textarea
              rows={7}
              value={optionsText}
              onChange={(e) => setOptionsText(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex flex-col items-center justify-center rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-6 text-center">
            <div className="text-xs font-medium text-emerald-700">随机决策结果</div>
            <div className="my-4 min-h-[36px] text-2xl font-bold text-slate-900">
              {pickedOption || "点击下方按钮抽签"}
            </div>
            <button
              type="button"
              onClick={handleRollDecision}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <Dices className="h-4 w-4" />
              <span>帮我选一个</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
