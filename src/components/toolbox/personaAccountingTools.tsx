import { useMemo, useState } from "react";
import { Copy, Download } from "lucide-react";
import { amountToChineseUpper, copyToClipboard, downloadTextFile, formatMoney, toCsvString } from "./helpers";

/* ==================== 1. 增值税含税/不含税价税分离计算器 ==================== */
function AcctVatCalcTool() {
  const [mode, setMode] = useState<"gross2net" | "net2gross">("gross2net");
  const [amount, setAmount] = useState(11300);
  const [ratePct, setRatePct] = useState(13);

  const res = useMemo(() => {
    const r = Math.max(0, ratePct) / 100;
    const val = Math.max(0, amount);
    if (mode === "gross2net") {
      const net = val / (1 + r);
      const tax = val - net;
      return { gross: val, net, tax };
    }
    const tax = val * r;
    return { gross: val + tax, net: val, tax };
  }, [mode, amount, ratePct]);

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setMode("gross2net")} className={`rounded-xl px-3.5 py-2 font-semibold ${mode === "gross2net" ? "bg-emerald-600 text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
          含税价 → 拆不含税价 + 税额
        </button>
        <button type="button" onClick={() => setMode("net2gross")} className={`rounded-xl px-3.5 py-2 font-semibold ${mode === "net2gross" ? "bg-emerald-600 text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
          不含税价 → 算含税总额 + 税额
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block rounded-2xl border border-slate-200 bg-white p-4">
          <span className="font-semibold text-slate-700">{mode === "gross2net" ? "含税金额（价税合计，元）" : "不含税金额（元）"}</span>
          <input type="number" step={0.01} value={amount} onChange={(e) => setAmount(Number(e.target.value) || 0)} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-base font-bold" />
        </label>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-700">增值税税率 / 征收率 (%)</span>
            <input type="number" step={0.5} min={0} max={50} value={ratePct} onChange={(e) => setRatePct(Number(e.target.value) || 0)} className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-right font-mono font-bold" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[13, 9, 6, 5, 3, 1].map((r) => (
              <button key={r} type="button" onClick={() => setRatePct(r)} className={`rounded-lg px-2.5 py-1 font-mono font-medium ${ratePct === r ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                {r}%
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { label: "不含税金额（收入/成本）", val: res.net, color: "blue" },
          { label: `增值税税额 (${ratePct}%)`, val: res.tax, color: "amber" },
          { label: "价税合计（发票总额）", val: res.gross, color: "emerald" },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-1.5">
            <div className="text-[11px] text-slate-500">{card.label}</div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xl font-bold text-slate-900">¥ {formatMoney(card.val)}</span>
              <button type="button" onClick={() => void copyToClipboard(card.val.toFixed(2), card.label)} className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] hover:bg-slate-50">复制</button>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700">
              <span className="truncate">{amountToChineseUpper(card.val.toFixed(2))}</span>
              <button type="button" onClick={() => void copyToClipboard(amountToChineseUpper(card.val.toFixed(2)), "中文大写")} className="shrink-0 text-emerald-700 hover:underline">大写</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== 2. 人民币大写金额 & 票据批量汇总核对器 ==================== */
function AcctRmbInvoiceTool() {
  const [singleVal, setSingleVal] = useState("128650.45");
  const [batchRaw, setBatchRaw] = useState("差旅高铁票, 553.50\n客户招待餐饮, 1280.00\n办公耗材采购, 368.90\n差旅酒店住宿, 896.00");

  const batch = useMemo(() => {
    const rows = batchRaw
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const parts = line.split(/[,，\t]+/).map((s) => s.trim());
        const numPart = parts.length >= 2 ? parts[parts.length - 1] : parts[0];
        const label = parts.length >= 2 ? parts.slice(0, -1).join(" ") : `票据 #${idx + 1}`;
        const amount = Number(numPart.replace(/[¥￥,\s]/g, ""));
        return { idx: idx + 1, label, amount: Number.isFinite(amount) ? amount : 0, valid: Number.isFinite(amount) };
      });
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return { rows, total };
  }, [batchRaw]);

  return (
    <div className="space-y-4 text-xs">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2.5">
        <div className="font-semibold text-emerald-900">单笔金额即时转财务规范大写</div>
        <div className="flex flex-wrap items-center gap-2">
          <input value={singleVal} onChange={(e) => setSingleVal(e.target.value)} className="w-56 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-base font-bold" />
          <div className="flex-1 rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-sm font-bold text-emerald-800">
            {amountToChineseUpper(singleVal)}
          </div>
          <button type="button" onClick={() => void copyToClipboard(amountToChineseUpper(singleVal), "人民币大写")} className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 font-medium text-white">
            <Copy className="h-3.5 w-3.5" />
            <span>复制大写</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <div className="font-semibold text-slate-700">批量票据 / 报销明细粘贴（支持「摘要, 金额」或纯金额列）</div>
          <textarea rows={9} value={batchRaw} onChange={(e) => setBatchRaw(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        </div>
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="font-semibold text-slate-800">合计（{batch.rows.length} 笔）：</span>
              <span className="font-mono text-base font-bold text-emerald-700">¥ {formatMoney(batch.total)}</span>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `\uFEFF${toCsvString([["序号", "摘要", "金额", "财务大写"], ...batch.rows.map((r) => [r.idx, r.label, r.amount.toFixed(2), amountToChineseUpper(r.amount.toFixed(2))]), ["合计", "", batch.total.toFixed(2), amountToChineseUpper(batch.total.toFixed(2))]])}`,
                  "reimbursement_summary.csv",
                )
              }
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-white"
            >
              <Download className="h-3.5 w-3.5" />
              <span>导出报销汇总 CSV</span>
            </button>
          </div>
          <div className="rounded-lg bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800">
            合计大写：{amountToChineseUpper(batch.total.toFixed(2))}
          </div>
          <div className="max-h-48 overflow-auto divide-y divide-slate-100">
            {batch.rows.map((r) => (
              <div key={r.idx} className="flex items-center justify-between py-1.5">
                <span className="truncate text-slate-700">{r.idx}. {r.label}</span>
                <span className="font-mono font-semibold text-slate-900">¥ {formatMoney(r.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== 3. 固定资产折旧核算器 ==================== */
function AcctDepreciationTool() {
  const [cost, setCost] = useState(100000);
  const [salvagePct, setSalvagePct] = useState(5);
  const [years, setYears] = useState(5);
  const [method, setMethod] = useState<"straight" | "ddb" | "syd">("straight");

  const rows = useMemo(() => {
    const n = Math.max(1, Math.min(30, Math.round(years)));
    const salvage = cost * (salvagePct / 100);
    const depreciable = Math.max(0, cost - salvage);
    const list: { year: number; dep: number; acc: number; book: number }[] = [];
    let acc = 0;
    let book = cost;
    const sydDenom = (n * (n + 1)) / 2;

    for (let y = 1; y <= n; y += 1) {
      let dep = 0;
      if (method === "straight") {
        dep = depreciable / n;
      } else if (method === "syd") {
        dep = (depreciable * (n - y + 1)) / sydDenom;
      } else {
        // Double declining balance (switch to straight line in last 2 years per CAS)
        if (y > n - 2) {
          dep = Math.max(0, (book - salvage) / (n - y + 1));
        } else {
          dep = Math.min(Math.max(0, book - salvage), (book * 2) / n);
        }
      }
      acc += dep;
      book = Math.max(salvage, cost - acc);
      list.push({ year: y, dep, acc, book });
    }
    return { salvage, list };
  }, [cost, salvagePct, years, method]);

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="block"><span>资产原值 (元)</span><input type="number" value={cost} onChange={(e) => setCost(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>预计净残值率 (%)</span><input type="number" min={0} max={30} value={salvagePct} onChange={(e) => setSalvagePct(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block"><span>折旧年限 (年)</span><input type="number" min={1} max={30} value={years} onChange={(e) => setYears(Number(e.target.value) || 5)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono" /></label>
        <label className="block">
          <span>会计折旧方法</span>
          <select value={method} onChange={(e) => setMethod(e.target.value as "straight" | "ddb" | "syd")} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2">
            <option value="straight">年限平均法（直线法）</option>
            <option value="ddb">双倍余额递减法</option>
            <option value="syd">年数总和法</option>
          </select>
        </label>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-slate-600">预计净残值：<strong>¥ {formatMoney(rows.salvage)}</strong> · 首年月折旧额：<strong>¥ {formatMoney((rows.list[0]?.dep ?? 0) / 12)}</strong></span>
        <button
          type="button"
          onClick={() =>
            downloadTextFile(
              `\uFEFF${toCsvString([["年份", "年折旧额", "月折旧额", "累计折旧", "期末账面净值"], ...rows.list.map((r) => [`第${r.year}年`, r.dep.toFixed(2), (r.dep / 12).toFixed(2), r.acc.toFixed(2), r.book.toFixed(2)])])}`,
              "depreciation_schedule.csv",
            )
          }
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white"
        >
          <Download className="h-3.5 w-3.5" />
          <span>导出折旧明细 CSV</span>
        </button>
      </div>
      <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left">
          <thead className="bg-slate-50 text-slate-600">
            <tr><th className="px-3 py-2">年份</th><th className="px-3 py-2">年折旧额</th><th className="px-3 py-2">月均折旧</th><th className="px-3 py-2">累计折旧</th><th className="px-3 py-2">期末账面净值</th></tr>
          </thead>
          <tbody>
            {rows.list.map((r) => (
              <tr key={r.year} className="border-t border-slate-100 font-mono">
                <td className="px-3 py-2">第 {r.year} 年</td>
                <td className="px-3 py-2 font-semibold text-blue-700">¥ {formatMoney(r.dep)}</td>
                <td className="px-3 py-2">¥ {formatMoney(r.dep / 12)}</td>
                <td className="px-3 py-2">¥ {formatMoney(r.acc)}</td>
                <td className="px-3 py-2 font-bold text-slate-900">¥ {formatMoney(r.book)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ==================== 4. 银行流水 / 往来对账差异核对器 ==================== */
function parseLedgerLines(raw: string): { key: string; amt: number }[] {
  return raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l, idx) => {
      const parts = l.split(/[,，\t\s]+/).filter(Boolean);
      if (parts.length >= 2) {
        const amt = Number(parts[parts.length - 1].replace(/[¥￥,]/g, ""));
        return { key: parts.slice(0, -1).join(" "), amt: Number.isFinite(amt) ? Math.round(amt * 100) / 100 : 0 };
      }
      const amt = Number(parts[0].replace(/[¥￥,]/g, ""));
      return { key: Number.isFinite(amt) ? `AMT#${amt.toFixed(2)}` : `LINE#${idx + 1}`, amt: Number.isFinite(amt) ? Math.round(amt * 100) / 100 : 0 };
    });
}

function AcctReconcileTool() {
  const [bookRaw, setBookRaw] = useState("INV001 5800.00\nINV002 1260.50\nINV003 3400.00\nINV004 990.00");
  const [bankRaw, setBankRaw] = useState("INV001 5800.00\nINV002 1260.00\nINV003 3400.00\nINV005 450.00");

  const diff = useMemo(() => {
    const a = parseLedgerLines(bookRaw);
    const b = parseLedgerLines(bankRaw);
    const bMap = new Map<string, number[]>();
    b.forEach((x) => {
      const arr = bMap.get(x.key) ?? [];
      arr.push(x.amt);
      bMap.set(x.key, arr);
    });
    const matched: { key: string; amt: number }[] = [];
    const mismatch: { key: string; book: number; bank: number; delta: number }[] = [];
    const onlyBook: { key: string; amt: number }[] = [];
    for (const item of a) {
      const cands = bMap.get(item.key);
      if (!cands || cands.length === 0) {
        onlyBook.push(item);
      } else {
        const exactIdx = cands.findIndex((v) => Math.abs(v - item.amt) < 0.005);
        if (exactIdx !== -1) {
          matched.push(item);
          cands.splice(exactIdx, 1);
        } else {
          const bankVal = cands.shift()!;
          mismatch.push({ key: item.key, book: item.amt, bank: bankVal, delta: item.amt - bankVal });
        }
      }
    }
    const onlyBank: { key: string; amt: number }[] = [];
    for (const [k, vals] of bMap.entries()) {
      vals.forEach((v) => onlyBank.push({ key: k, amt: v }));
    }
    const bookSum = a.reduce((s, x) => s + x.amt, 0);
    const bankSum = b.reduce((s, x) => s + x.amt, 0);
    return { matched, mismatch, onlyBook, onlyBank, bookSum, bankSum };
  }, [bookRaw, bankRaw]);

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="block">
          <span className="font-semibold text-slate-700">我方账面明细（单号 金额，或纯金额，合计 ¥{formatMoney(diff.bookSum)}）</span>
          <textarea rows={7} value={bookRaw} onChange={(e) => setBookRaw(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        </label>
        <label className="block">
          <span className="font-semibold text-slate-700">银行 / 对方对账单（单号 金额，或纯金额，合计 ¥{formatMoney(diff.bankSum)}）</span>
          <textarea rows={7} value={bankRaw} onChange={(e) => setBankRaw(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3"><div className="text-[10px] text-emerald-700">完全核平</div><div className="font-mono text-lg font-bold text-emerald-800">{diff.matched.length} 笔</div></div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3"><div className="text-[10px] text-rose-700">同单金额不符</div><div className="font-mono text-lg font-bold text-rose-800">{diff.mismatch.length} 笔</div></div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3"><div className="text-[10px] text-amber-800">仅我方账面有</div><div className="font-mono text-lg font-bold text-amber-900">{diff.onlyBook.length} 笔</div></div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3"><div className="text-[10px] text-indigo-700">仅银行/对方有</div><div className="font-mono text-lg font-bold text-indigo-800">{diff.onlyBank.length} 笔</div></div>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-rose-200 bg-white p-3">
          <div className="mb-1.5 font-semibold text-rose-700">金额不符明细</div>
          {diff.mismatch.length ? diff.mismatch.map((m, i) => (
            <div key={i} className="rounded bg-rose-50 px-2 py-1 font-mono text-[11px] mb-1">
              {m.key}：账 {m.book} vs 银 {m.bank}（差 {m.delta >= 0 ? "+" : ""}{m.delta.toFixed(2)}）
            </div>
          )) : <div className="text-slate-400">无金额差异</div>}
        </div>
        <div className="rounded-xl border border-amber-200 bg-white p-3">
          <div className="mb-1.5 font-semibold text-amber-800">仅我方有（未达账）</div>
          {diff.onlyBook.length ? diff.onlyBook.map((x, i) => (
            <div key={i} className="rounded bg-amber-50 px-2 py-1 font-mono text-[11px] mb-1">{x.key}：¥{formatMoney(x.amt)}</div>
          )) : <div className="text-slate-400">无</div>}
        </div>
        <div className="rounded-xl border border-indigo-200 bg-white p-3">
          <div className="mb-1.5 font-semibold text-indigo-800">仅对方有（未入账）</div>
          {diff.onlyBank.length ? diff.onlyBank.map((x, i) => (
            <div key={i} className="rounded bg-indigo-50 px-2 py-1 font-mono text-[11px] mb-1">{x.key}：¥{formatMoney(x.amt)}</div>
          )) : <div className="text-slate-400">无</div>}
        </div>
      </div>
    </div>
  );
}

/* ==================== 5. 企业用工成本 & 年终奖最优计税筹划 ==================== */
function calcAnnualTax(x: number): number {
  const v = Math.max(0, x);
  if (v <= 36000) return v * 0.03;
  if (v <= 144000) return v * 0.1 - 2520;
  if (v <= 300000) return v * 0.2 - 16920;
  if (v <= 420000) return v * 0.25 - 31920;
  if (v <= 660000) return v * 0.3 - 52920;
  if (v <= 960000) return v * 0.35 - 85920;
  return v * 0.45 - 181920;
}

function calcSeparateBonusTax(bonus: number): number {
  const m = bonus / 12;
  if (m <= 3000) return bonus * 0.03;
  if (m <= 12000) return bonus * 0.1 - 210;
  if (m <= 25000) return bonus * 0.2 - 1410;
  if (m <= 35000) return bonus * 0.25 - 2660;
  if (m <= 55000) return bonus * 0.3 - 4410;
  if (m <= 80000) return bonus * 0.35 - 7160;
  return bonus * 0.45 - 15160;
}

function AcctPayrollCostTool() {
  const [salary, setSalary] = useState(18000);
  const [companySocialPct, setCompanySocialPct] = useState(26);
  const [companyFundPct, setCompanyFundPct] = useState(12);
  const [bonus, setBonus] = useState(38000);
  const [annualTaxableSalary, setAnnualTaxableSalary] = useState(110000);

  const res = useMemo(() => {
    const companyMonthlyCost = salary * (1 + (companySocialPct + companyFundPct) / 100);
    const baseTax = calcAnnualTax(annualTaxableSalary);
    const sepTax = baseTax + calcSeparateBonusTax(bonus);
    const mergedTax = calcAnnualTax(annualTaxableSalary + bonus);
    const best = sepTax <= mergedTax ? "单独计税更省" : "并入综合所得更省";
    const saving = Math.abs(sepTax - mergedTax);
    // Check bonus cliff (e.g., 36000 -> 38566.67, 144000 -> 160500)
    const inCliff =
      (bonus > 36000 && bonus < 38567) ||
      (bonus > 144000 && bonus < 160500) ||
      (bonus > 300000 && bonus < 318334);
    return { companyMonthlyCost, companyAnnualCost: companyMonthlyCost * 12 + bonus, sepTax, mergedTax, best, saving, inCliff };
  }, [salary, companySocialPct, companyFundPct, bonus, annualTaxableSalary]);

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <label className="block"><span>员工税前月薪</span><input type="number" value={salary} onChange={(e) => setSalary(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>单位社保(%)</span><input type="number" value={companySocialPct} onChange={(e) => setCompanySocialPct(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>单位公积金(%)</span><input type="number" value={companyFundPct} onChange={(e) => setCompanyFundPct(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>年终奖金额</span><input type="number" value={bonus} onChange={(e) => setBonus(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
        <label className="block"><span>年度应税工资所得</span><input type="number" value={annualTaxableSalary} onChange={(e) => setAnnualTaxableSalary(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono" /></label>
      </div>
      {res.inCliff && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 font-semibold text-rose-800">
          ⚠️ 触发「年终奖计税盲区」提醒！当前奖金 {bonus} 元若采用单独计税将出现「多发少得」，建议调整至临界点（如 36,000 / 144,000 / 300,000）或选择并入综合所得。
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="text-[11px] text-slate-500">企业月度/年度总用工成本</div><div className="mt-1 font-mono text-lg font-bold text-slate-900">¥ {formatMoney(res.companyMonthlyCost)} /月</div><div className="mt-1 text-[11px] text-slate-500">含年终奖全年：¥ {formatMoney(res.companyAnnualCost)}</div></div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4"><div className="text-[11px] text-blue-700">年终奖「单独计税」总个税</div><div className="mt-1 font-mono text-lg font-bold text-blue-800">¥ {formatMoney(res.sepTax)}</div></div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4"><div className="text-[11px] text-emerald-700">年终奖「并入综合所得」总个税</div><div className="mt-1 font-mono text-lg font-bold text-emerald-800">¥ {formatMoney(res.mergedTax)}</div><div className="mt-1 font-semibold text-emerald-700">结论：{res.best}（节税 ¥{formatMoney(res.saving)}）</div></div>
      </div>
    </div>
  );
}

export function PersonaAccountingTool({ toolId }: { toolId: string }) {
  switch (toolId) {
    case "acct-vat-calc":
      return <AcctVatCalcTool />;
    case "acct-rmb-invoice":
      return <AcctRmbInvoiceTool />;
    case "acct-depreciation":
      return <AcctDepreciationTool />;
    case "acct-reconcile":
      return <AcctReconcileTool />;
    case "acct-payroll-cost":
      return <AcctPayrollCostTool />;
    default:
      return null;
  }
}
