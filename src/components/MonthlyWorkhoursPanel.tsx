import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Workflow,
} from "lucide-react";
import { toast } from "sonner";
import { DatePicker } from "./DatePicker";
import { formatYmd, monthRangeYmd } from "../lib/date";
import { formatRelativeElapsed } from "../lib/lunar";
import type {
  MonthlyWorkhoursMonth,
  MonthlyWorkhoursSummaryCache,
  MonthlyWorkhoursTask,
  RatioMetrics,
} from "../store/runtimeStore";

interface MonthlyWorkhoursPanelProps {
  userLoggedIn: boolean;
  loading: boolean;
  hoursPerDay: number;
  startDate: string;
  endDate: string;
  summaryData: MonthlyWorkhoursSummaryCache | null;
  selectedMonth: string;
  queriedAt: string | null;
  queriedAtMs: number | null;
  nowMs: number;
  onChangeRange: (start: string, end: string) => void;
  onSelectMonth: (monthKey: string) => void;
  onQuery: (overrideStart?: string, overrideEnd?: string) => void;
  onQuickJumpOpsFill: (needHours: number) => void;
  onInspectTask: (task: MonthlyWorkhoursTask) => void;
  onOpenFlow: (code: string) => void;
}

function getQuarterRange(ref = new Date()): { start: string; end: string } {
  const y = ref.getFullYear();
  const qStartMonth = Math.floor(ref.getMonth() / 3) * 3;
  const start = new Date(y, qStartMonth, 1);
  const end = new Date(y, qStartMonth + 3, 0);
  return { start: formatYmd(start), end: formatYmd(end) };
}

function getRecentMonthsRange(monthsCount: number, ref = new Date()): { start: string; end: string } {
  const start = new Date(ref.getFullYear(), ref.getMonth() - (monthsCount - 1), 1);
  const end = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
  return { start: formatYmd(start), end: formatYmd(end) };
}

function getYearRange(ref = new Date()): { start: string; end: string } {
  const y = ref.getFullYear();
  return { start: `${y}-01-01`, end: `${y}-12-31` };
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

function aggregateAllMonthsTasks(
  months: MonthlyWorkhoursMonth[],
  hoursPerDay: number,
  grandTotalHours: number,
): MonthlyWorkhoursTask[] {
  const map = new Map<string, MonthlyWorkhoursTask>();
  for (const m of months) {
    for (const t of m.tasks) {
      const key =
        t.card_id > 0
          ? `id:${t.card_id}`
          : t.code
            ? `code:${t.code}`
            : `name:${t.name}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          ...t,
          dates: [...t.dates],
          entries: [...t.entries],
        });
      } else {
        existing.hours = Math.round((existing.hours + t.hours) * 100) / 100;
        existing.entry_count += t.entry_count;
        const dateSet = new Set([...existing.dates, ...t.dates]);
        existing.dates = Array.from(dateSet).sort((a, b) => b.localeCompare(a));
        existing.entries = [...existing.entries, ...t.entries].sort((a, b) =>
          b.date.localeCompare(a.date),
        );
      }
    }
  }
  const tw = Math.max(hoursPerDay, 0.1);
  const rows = Array.from(map.values()).map((t) => ({
    ...t,
    days: Math.round((t.hours / tw) * 100) / 100,
    share_pct:
      grandTotalHours > 0.001
        ? Math.round((t.hours / grandTotalHours) * 1000) / 10
        : 0,
  }));
  rows.sort((a, b) => b.hours - a.hours || a.code.localeCompare(b.code));
  return rows;
}

function RatioStatusBadge({ metrics }: { metrics: RatioMetrics }) {
  if (metrics.ratio_status === "empty") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
        暂无报工
      </span>
    );
  }
  if (metrics.ratio_status === "balanced") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
        <CheckCircle2 className="h-3 w-3" />
        <span>达标 (≈7:3)</span>
      </span>
    );
  }
  if (metrics.ratio_status === "need_ops") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-semibold text-violet-700">
        <AlertTriangle className="h-3 w-3" />
        <span>需补运维/交办 +{metrics.need_ops_hours.toFixed(1)}h</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
      <AlertTriangle className="h-3 w-3" />
      <span>需补研发/迭代 +{metrics.need_rd_hours.toFixed(1)}h</span>
    </span>
  );
}

export function MonthlyWorkhoursPanel({
  userLoggedIn,
  loading,
  hoursPerDay,
  startDate,
  endDate,
  summaryData,
  selectedMonth,
  queriedAt,
  queriedAtMs,
  nowMs,
  onChangeRange,
  onSelectMonth,
  onQuery,
  onQuickJumpOpsFill,
  onInspectTask,
  onOpenFlow,
}: MonthlyWorkhoursPanelProps) {
  const [catFilter, setCatFilter] = useState<"all" | "rd" | "ops">("all");
  const [taskKeyword, setTaskKeyword] = useState("");
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);

  const months = useMemo(() => summaryData?.months ?? [], [summaryData]);

  const effectiveScope = useMemo(() => {
    if (months.length === 0) return "all";
    if (selectedMonth === "all") return "all";
    if (selectedMonth && months.some((m) => m.month === selectedMonth)) {
      return selectedMonth;
    }
    const firstWithData = months.find((m) => m.total_hours > 0);
    return firstWithData?.month ?? months[0].month;
  }, [months, selectedMonth]);

  const activeMonthObj = useMemo(
    () =>
      effectiveScope === "all"
        ? null
        : (months.find((m) => m.month === effectiveScope) ?? null),
    [months, effectiveScope],
  );

  const activeMetrics: RatioMetrics | null = useMemo(() => {
    if (!summaryData) return null;
    return activeMonthObj ?? summaryData.summary;
  }, [summaryData, activeMonthObj]);

  const activeTasks: MonthlyWorkhoursTask[] = useMemo(() => {
    if (!summaryData) return [];
    if (activeMonthObj) return activeMonthObj.tasks;
    return aggregateAllMonthsTasks(
      months,
      summaryData.time_work || hoursPerDay,
      summaryData.summary.total_hours,
    );
  }, [summaryData, activeMonthObj, months, hoursPerDay]);

  const filteredTasks = useMemo(() => {
    const kw = taskKeyword.trim().toLowerCase();
    return activeTasks.filter((t) => {
      if (catFilter !== "all" && t.work_category !== catFilter) return false;
      if (kw) {
        const hay = `${t.code} ${t.name} ${t.sprint} ${t.workitem_type}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [activeTasks, catFilter, taskKeyword]);

  const filteredTotals = useMemo(() => {
    let rd = 0;
    let ops = 0;
    for (const t of filteredTasks) {
      if (t.work_category === "rd") rd += t.hours;
      else ops += t.hours;
    }
    const total = rd + ops;
    const tw = Math.max(summaryData?.time_work || hoursPerDay, 0.1);
    return {
      rd: Math.round(rd * 100) / 100,
      ops: Math.round(ops * 100) / 100,
      total: Math.round(total * 100) / 100,
      days: Math.round((total / tw) * 100) / 100,
    };
  }, [filteredTasks, summaryData, hoursPerDay]);

  const applyPreset = (range: { start: string; end: string }) => {
    onChangeRange(range.start, range.end);
    if (userLoggedIn && !loading) {
      onQuery(range.start, range.end);
    }
  };

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleCopySummary = async () => {
    if (!summaryData || !activeMetrics) return;
    const scopeLabel =
      effectiveScope === "all"
        ? `${summaryData.start_date} ~ ${summaryData.end_date}（累计 ${months.length} 个月）`
        : `${effectiveScope} 月度报工汇总`;
    const statusLine =
      activeMetrics.ratio_status === "balanced"
        ? "已达标（≈7:3）"
        : activeMetrics.ratio_status === "need_ops"
          ? `运维(交办事项)偏低，建议补报运维/交办工时 +${activeMetrics.need_ops_hours.toFixed(1)}h`
          : activeMetrics.ratio_status === "need_rd"
            ? `研发(迭代)偏低，建议补报研发工时 +${activeMetrics.need_rd_hours.toFixed(1)}h`
            : "暂无报工记录";
    const lines = [
      `【${scopeLabel}】`,
      `总工时：${activeMetrics.total_hours.toFixed(1)}h (${activeMetrics.total_days.toFixed(2)}d)`,
      `研发工时（迭代任务）：${activeMetrics.rd_hours.toFixed(1)}h (${activeMetrics.rd_pct.toFixed(1)}%，目标 70%)`,
      `运维工时（交办事项）：${activeMetrics.ops_hours.toFixed(1)}h (${activeMetrics.ops_pct.toFixed(1)}%，目标 30%)`,
      `7:3 配比状态：${statusLine}`,
      "",
      `任务明细（共 ${filteredTasks.length} 项）：`,
      ...filteredTasks.map((t, i) => {
        const cat = t.work_category === "rd" ? "研发·迭代" : "运维·交办";
        const sp = t.sprint ? ` [${t.sprint}]` : "";
        return `${i + 1}. [${cat}] ${t.code} ${t.name}${sp} — ${t.hours.toFixed(1)}h (${t.days.toFixed(2)}d, ${t.share_pct.toFixed(1)}%)`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("已复制月度报工汇总文本");
    } catch (e) {
      toast.error(`复制失败: ${String(e)}`);
    }
  };

  const handleExportCsv = () => {
    if (!summaryData) return;
    const scopeTag =
      effectiveScope === "all"
        ? `${summaryData.start_date}_${summaryData.end_date}`
        : effectiveScope;
    const headers = [
      "月份",
      "工时类别",
      "任务编号",
      "任务名称",
      "所属迭代",
      "任务类型",
      "汇总工时(h)",
      "折合人天(d)",
      "占比(%)",
      "填报笔数",
      "填报日期",
    ];
    const rows: string[] = [headers.map(escapeCsvCell).join(",")];
    const targetMonths =
      effectiveScope === "all"
        ? months
        : months.filter((m) => m.month === effectiveScope);
    for (const m of targetMonths) {
      for (const t of m.tasks) {
        if (catFilter !== "all" && t.work_category !== catFilter) continue;
        rows.push(
          [
            m.month,
            t.work_category === "rd" ? "研发工时(迭代)" : "运维工时(交办事项)",
            t.code,
            t.name,
            t.sprint || "-",
            t.workitem_type || "-",
            t.hours.toFixed(2),
            t.days.toFixed(2),
            t.share_pct.toFixed(1),
            t.entry_count,
            t.dates.join(" / "),
          ]
            .map(escapeCsvCell)
            .join(","),
        );
      }
    }
    const blob = new Blob(["\uFEFF" + rows.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `月度报工汇总_${scopeTag}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("已导出月度报工汇总 CSV");
  };

  const elapsedText = formatRelativeElapsed(queriedAtMs, nowMs);
  const scopeTitle =
    effectiveScope === "all"
      ? `全部月份累计（${months.length} 个月）`
      : `${effectiveScope} 月度统计`;

  return (
    <div className="space-y-4">
      {/* 汇总查询控制栏 */}
      <section className="rounded-2xl border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <span className="mb-1 block text-[11px] font-medium text-slate-500">
                汇总开始日期
              </span>
              <DatePicker
                value={startDate}
                onChange={(val) => onChangeRange(val, endDate)}
                size="sm"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] font-medium text-slate-500">
                汇总结束日期
              </span>
              <DatePicker
                value={endDate}
                onChange={(val) => onChangeRange(startDate, val)}
                size="sm"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => applyPreset(monthRangeYmd())}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
              >
                本月
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => applyPreset(getRecentMonthsRange(3))}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
              >
                近 3 个月
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => applyPreset(getQuarterRange())}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
              >
                本季度
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => applyPreset(getYearRange())}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
              >
                今年全年
              </button>
            </div>
            <button
              type="button"
              disabled={!userLoggedIn || loading}
              onClick={() => onQuery()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <BarChart3 className="h-3.5 w-3.5" />
              )}
              <span>{loading ? "汇总统计中..." : summaryData ? "刷新月度汇总" : "查询月度汇总"}</span>
            </button>
          </div>

          {queriedAt && (
            <div className="lw-nums inline-flex items-center gap-1.5 rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-1.5 text-[11px] text-blue-700">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>
                汇总时间：<strong>{queriedAt}</strong>（{elapsedText}）
              </span>
            </div>
          )}
        </div>
        <p className="mt-2.5 text-[11px] text-slate-500">
          口径说明：属于迭代内的常规任务计为<strong className="text-blue-700">研发工时（目标 70%）</strong>，
          <strong className="text-violet-700">交办事项 / 非迭代运维任务</strong>计为
          <strong className="text-violet-700">运维工时（目标 30%）</strong>，按 <strong className="text-slate-700">7 : 3</strong> 校验配比（±3% 容差内视为达标）。
        </p>
      </section>

      {!summaryData ? (
        <section className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-14 text-center">
          <BarChart3 className="mx-auto h-9 w-9 text-slate-300" />
          <div className="mt-3 text-sm font-medium text-slate-700">
            点击上方「查询月度汇总」或快捷时间区间，一键统计每月报工任务与 7:3 研发/运维工时比例
          </div>
          <div className="mt-1 text-xs text-slate-400">
            自动拉取区间内所有报工流水并补全卡片所属迭代与任务类型，支持跨月对比与一键导出
          </div>
        </section>
      ) : (
        <>
          {/* 7:3 比例总览与可视化进度条 */}
          {activeMetrics && (
            <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>{scopeTitle}</span>
                  </span>
                  <RatioStatusBadge metrics={activeMetrics} />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeMetrics.ratio_status === "need_ops" && activeMetrics.need_ops_hours > 0 && (
                    <button
                      type="button"
                      onClick={() => onQuickJumpOpsFill(activeMetrics.need_ops_hours)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-700 transition hover:bg-violet-100"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>去查交办事项并补填 +{activeMetrics.need_ops_hours.toFixed(1)}h</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onQuery()}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
                    <span>刷新</span>
                  </button>
                </div>
              </div>

              {/* 四维 KPI 卡片 */}
              <div className="lw-nums grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">已报总工时</div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold text-slate-900">
                      {activeMetrics.total_hours.toFixed(1)}h
                    </span>
                    <span className="font-mono text-xs text-slate-500">
                      ({activeMetrics.total_days.toFixed(2)}d)
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-500">
                    共 <strong className="text-slate-700">{activeTasks.length}</strong> 个任务 ·{" "}
                    <strong className="text-slate-700">
                      {activeMonthObj ? activeMonthObj.entry_count : summaryData.total_entries}
                    </strong>{" "}
                    笔记录
                  </div>
                </div>

                <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-blue-700">
                    <span>研发工时（迭代任务）</span>
                    <span className="rounded bg-blue-100 px-1.5 py-0.5 font-mono text-[10px]">
                      目标 70%
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold text-blue-800">
                      {activeMetrics.rd_hours.toFixed(1)}h
                    </span>
                    <span className="font-mono text-sm font-semibold text-blue-600">
                      {activeMetrics.rd_pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-blue-700/80">
                    折合 {activeMetrics.rd_days.toFixed(2)}d · 月标准70%参考{" "}
                    {activeMetrics.standard_rd_target.toFixed(1)}h
                  </div>
                </div>

                <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-violet-700">
                    <span>运维工时（交办事项）</span>
                    <span className="rounded bg-violet-100 px-1.5 py-0.5 font-mono text-[10px]">
                      目标 30%
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold text-violet-800">
                      {activeMetrics.ops_hours.toFixed(1)}h
                    </span>
                    <span className="font-mono text-sm font-semibold text-violet-600">
                      {activeMetrics.ops_pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-violet-700/80">
                    折合 {activeMetrics.ops_days.toFixed(2)}d · 月标准30%参考{" "}
                    {activeMetrics.standard_ops_target.toFixed(1)}h
                  </div>
                </div>

                <div
                  className={`rounded-xl border p-3.5 ${
                    activeMetrics.ratio_status === "balanced"
                      ? "border-emerald-200 bg-emerald-50/50"
                      : activeMetrics.ratio_status === "empty"
                        ? "border-slate-200 bg-slate-50/50"
                        : "border-amber-200 bg-amber-50/60"
                  }`}
                >
                  <div className="text-[11px] font-medium text-slate-600">7:3 配比补齐建议</div>
                  <div className="mt-1 font-mono text-lg font-bold text-slate-900">
                    {activeMetrics.ratio_status === "balanced"
                      ? "比例达标 ✅"
                      : activeMetrics.ratio_status === "need_ops"
                        ? `补运维 +${activeMetrics.need_ops_hours.toFixed(1)}h`
                        : activeMetrics.ratio_status === "need_rd"
                          ? `补研发 +${activeMetrics.need_rd_hours.toFixed(1)}h`
                          : "暂无数据"}
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-600">
                    按标准工作日 ({activeMetrics.standard_workdays}d = {activeMetrics.standard_hours.toFixed(0)}h)：研发余{" "}
                    <strong className="text-blue-700">{activeMetrics.standard_rd_gap.toFixed(1)}h</strong> / 运维余{" "}
                    <strong className="text-violet-700">{activeMetrics.standard_ops_gap.toFixed(1)}h</strong>
                  </div>
                </div>
              </div>

              {/* 7:3 双色堆叠进度条 + 70% 基准刻度线 */}
              <div className="space-y-1.5">
                <div className="lw-nums flex items-center justify-between text-[11px]">
                  <span className="font-medium text-blue-700">
                    研发工时（迭代）{activeMetrics.rd_hours.toFixed(1)}h · {activeMetrics.rd_pct.toFixed(1)}%
                  </span>
                  <span className="text-slate-400">目标比例 70% : 30%（7:3 基准线）</span>
                  <span className="font-medium text-violet-700">
                    运维工时（交办事项）{activeMetrics.ops_hours.toFixed(1)}h · {activeMetrics.ops_pct.toFixed(1)}%
                  </span>
                </div>
                <div className="relative h-6 w-full overflow-hidden rounded-xl bg-slate-100">
                  {activeMetrics.total_hours > 0 ? (
                    <div className="flex h-full w-full">
                      <div
                        style={{ width: `${Math.min(100, Math.max(0, activeMetrics.rd_pct))}%` }}
                        className="flex h-full items-center justify-center bg-gradient-to-r from-blue-600 to-blue-500 text-[11px] font-semibold text-white transition-all duration-300"
                      >
                        {activeMetrics.rd_pct >= 12 ? `研发 ${activeMetrics.rd_pct.toFixed(1)}%` : ""}
                      </div>
                      <div
                        style={{ width: `${Math.min(100, Math.max(0, activeMetrics.ops_pct))}%` }}
                        className="flex h-full items-center justify-center bg-gradient-to-r from-violet-500 to-purple-500 text-[11px] font-semibold text-white transition-all duration-300"
                      >
                        {activeMetrics.ops_pct >= 12 ? `运维 ${activeMetrics.ops_pct.toFixed(1)}%` : ""}
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-full items-center justify-center text-[11px] text-slate-400">
                      当前范围内暂无工时记录
                    </div>
                  )}
                  {/* 70% 目标线 */}
                  <div
                    style={{ left: "70%" }}
                    title="7:3 目标基准线（研发 70% / 运维 30%）"
                    className="pointer-events-none absolute top-0 bottom-0 w-0.5 border-l-2 border-dashed border-slate-900/80"
                  />
                </div>
              </div>
            </section>
          )}

          {/* 月度汇总对比表 */}
          {months.length > 0 && (
            <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-gray-50/70 px-4 py-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-gray-800">
                  <Calendar className="h-4 w-4 text-blue-600" />
                  <span>按月汇总对比（点击月份切换下方任务明细）</span>
                </div>
                {months.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onSelectMonth("all")}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                      effectiveScope === "all"
                        ? "border-blue-300 bg-blue-600 text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    查看全部 {months.length} 个月累计
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="lw-nums w-full border-collapse text-left text-xs">
                  <thead className="bg-gray-50 text-[11px] font-semibold text-gray-500">
                    <tr className="border-b border-gray-200">
                      <th className="px-4 py-2">月份</th>
                      <th className="px-3 py-2 text-right text-blue-700">研发·迭代(h / d)</th>
                      <th className="px-3 py-2 text-right text-blue-700">研发占比</th>
                      <th className="px-3 py-2 text-right text-violet-700">运维·交办(h / d)</th>
                      <th className="px-3 py-2 text-right text-violet-700">运维占比</th>
                      <th className="px-3 py-2 text-right">月合计(h / d)</th>
                      <th className="px-3 py-2 text-right">月标准(h)</th>
                      <th className="px-3 py-2 text-center">任务 / 笔数</th>
                      <th className="px-3 py-2">7:3 配比状态</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {months.map((m) => {
                      const active = effectiveScope === m.month;
                      return (
                        <tr
                          key={m.month}
                          onClick={() => onSelectMonth(m.month)}
                          className={`cursor-pointer transition ${
                            active ? "bg-blue-50/85" : "hover:bg-slate-50"
                          }`}
                        >
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-slate-800">
                            <span className="inline-flex items-center gap-1.5">
                              {active && (
                                <span className="h-2 w-2 rounded-full bg-blue-600" />
                              )}
                              <span>{m.month}</span>
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-blue-700">
                            {m.rd_hours.toFixed(1)}h{" "}
                            <span className="text-[11px] text-slate-400">
                              ({m.rd_days.toFixed(2)}d)
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold text-blue-700">
                            {m.total_hours > 0 ? `${m.rd_pct.toFixed(1)}%` : "-"}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-violet-700">
                            {m.ops_hours.toFixed(1)}h{" "}
                            <span className="text-[11px] text-slate-400">
                              ({m.ops_days.toFixed(2)}d)
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold text-violet-700">
                            {m.total_hours > 0 ? `${m.ops_pct.toFixed(1)}%` : "-"}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                            {m.total_hours.toFixed(1)}h{" "}
                            <span className="text-[11px] font-normal text-slate-400">
                              ({m.total_days.toFixed(2)}d)
                            </span>
                          </td>
                          <td
                            title={`${m.standard_workdays} 个工作日 × ${summaryData.time_work}h`}
                            className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-slate-500"
                          >
                            {m.standard_hours.toFixed(0)}h
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-center font-mono text-slate-600">
                            {m.task_count} / {m.entry_count}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <RatioStatusBadge metrics={m} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {months.length > 1 && (
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50/90 font-semibold">
                      <tr
                        onClick={() => onSelectMonth("all")}
                        className={`cursor-pointer ${
                          effectiveScope === "all" ? "bg-blue-50/80" : "hover:bg-slate-100"
                        }`}
                      >
                        <td className="px-4 py-2.5 text-slate-900">累计汇总 ({months.length}月)</td>
                        <td className="px-3 py-2.5 text-right font-mono text-blue-800">
                          {summaryData.summary.rd_hours.toFixed(1)}h{" "}
                          <span className="text-[11px] font-normal text-slate-400">
                            ({summaryData.summary.rd_days.toFixed(2)}d)
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-blue-800">
                          {summaryData.summary.total_hours > 0
                            ? `${summaryData.summary.rd_pct.toFixed(1)}%`
                            : "-"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-violet-800">
                          {summaryData.summary.ops_hours.toFixed(1)}h{" "}
                          <span className="text-[11px] font-normal text-slate-400">
                            ({summaryData.summary.ops_days.toFixed(2)}d)
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-violet-800">
                          {summaryData.summary.total_hours > 0
                            ? `${summaryData.summary.ops_pct.toFixed(1)}%`
                            : "-"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-900">
                          {summaryData.summary.total_hours.toFixed(1)}h{" "}
                          <span className="text-[11px] font-normal text-slate-400">
                            ({summaryData.summary.total_days.toFixed(2)}d)
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-500">
                          {summaryData.summary.standard_hours.toFixed(0)}h
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono text-slate-700">
                          {summaryData.total_cards} / {summaryData.total_entries}
                        </td>
                        <td className="px-3 py-2.5">
                          <RatioStatusBadge metrics={summaryData.summary} />
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          )}

          {/* 当月/累计报工任务明细汇总表 */}
          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-gray-50/70 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-gray-800">
                  {scopeTitle} · 报工任务明细汇总（{filteredTasks.length} 项）
                </span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { key: "all", label: `全部 (${activeTasks.length})` },
                      {
                        key: "rd",
                        label: `研发·迭代 (${activeTasks.filter((t) => t.work_category === "rd").length})`,
                      },
                      {
                        key: "ops",
                        label: `运维·交办 (${activeTasks.filter((t) => t.work_category === "ops").length})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setCatFilter(tab.key)}
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition ${
                        catFilter === tab.key
                          ? tab.key === "ops"
                            ? "border-violet-300 bg-violet-600 text-white"
                            : "border-blue-300 bg-blue-600 text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={taskKeyword}
                    onChange={(e) => setTaskKeyword(e.target.value)}
                    placeholder="过滤任务号 / 名称 / 迭代..."
                    className="w-44 rounded-xl border border-slate-200 py-1 pr-3 pl-8 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={filteredTasks.length === 0}
                  onClick={() => void handleCopySummary()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <Copy className="h-3 w-3" />
                  <span>复制汇总</span>
                </button>
                <button
                  type="button"
                  disabled={filteredTasks.length === 0}
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <Download className="h-3 w-3" />
                  <span>导出 CSV</span>
                </button>
              </div>
            </div>

            <div className="max-h-[420px] overflow-auto">
              <table className="lw-nums w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 bg-gray-50 text-[11px] font-semibold text-gray-500">
                  <tr className="border-b border-gray-200">
                    <th className="w-8 px-2 py-2 text-center" />
                    <th className="px-3 py-2">工时类别</th>
                    <th className="px-3 py-2">任务编号</th>
                    <th className="px-3 py-2">任务名称</th>
                    <th className="px-3 py-2">所属迭代</th>
                    <th className="px-3 py-2">任务类型</th>
                    <th className="px-3 py-2 text-right">汇总工时(h)</th>
                    <th className="px-3 py-2 text-right">折合(d)</th>
                    <th className="px-3 py-2 text-right">占比</th>
                    <th className="px-3 py-2">填报日期</th>
                    <th className="px-3 py-2 text-center">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredTasks.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-slate-400">
                        {activeTasks.length === 0
                          ? "该月份暂无已报工任务记录。"
                          : "当前筛选条件下暂无匹配任务。"}
                      </td>
                    </tr>
                  ) : (
                    filteredTasks.map((t) => {
                      const rowKey = `${effectiveScope}-${t.card_id}-${t.code}`;
                      const expanded = expandedKeys.includes(rowKey);
                      const isRd = t.work_category === "rd";
                      return (
                        <tr
                          key={rowKey}
                          className="group align-top transition hover:bg-slate-50/80"
                        >
                          <td className="px-2 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => toggleExpand(rowKey)}
                              title={expanded ? "收起逐日流水" : "展开逐日填报流水"}
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                            >
                              {expanded ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                isRd
                                  ? "bg-blue-100 text-blue-700"
                                  : "bg-violet-100 text-violet-700"
                              }`}
                            >
                              {isRd ? "研发·迭代" : "运维·交办"}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono font-medium text-blue-700">
                            {t.code}
                          </td>
                          <td className="max-w-sm px-3 py-2.5 text-slate-800">
                            <div className="truncate font-medium" title={t.name}>
                              {t.name}
                            </div>
                            {expanded && t.entries.length > 0 && (
                              <div className="mt-2 space-y-1 rounded-xl border border-slate-200 bg-slate-50/90 p-2 text-[11px]">
                                <div className="font-semibold text-slate-500">
                                  逐日填报流水（共 {t.entries.length} 笔）
                                </div>
                                {t.entries.map((entry, idx) => (
                                  <div
                                    key={`${entry.date}-${idx}`}
                                    className="flex items-center justify-between gap-3 border-t border-slate-100 pt-1"
                                  >
                                    <span className="font-mono text-slate-600">{entry.date}</span>
                                    <span className="flex-1 truncate text-slate-500" title={entry.desc}>
                                      {entry.desc || "-"}
                                    </span>
                                    <span className="font-mono font-semibold text-slate-800">
                                      {entry.hours.toFixed(1)}h
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                            {t.sprint || <span className="text-slate-400">无迭代</span>}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">
                              {t.workitem_type || "-"}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                            {t.hours.toFixed(1)}h
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-slate-600">
                            {t.days.toFixed(2)}d
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-slate-600">
                            {t.share_pct.toFixed(1)}%
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                                {t.entry_count}笔
                              </span>
                              {t.dates.slice(0, 3).map((d) => (
                                <span
                                  key={d}
                                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500"
                                >
                                  {d.slice(5)}
                                </span>
                              ))}
                              {t.dates.length > 3 && (
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(rowKey)}
                                  className="text-[10px] text-blue-600 hover:underline"
                                >
                                  +{t.dates.length - 3}天
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-center">
                            <div className="inline-flex items-center gap-1">
                              {t.card_id > 0 && (
                                <button
                                  type="button"
                                  disabled={!userLoggedIn}
                                  onClick={() => onInspectTask(t)}
                                  title="查看工作量明细"
                                  className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-40"
                                >
                                  <Eye className="h-3 w-3" />
                                </button>
                              )}
                              {t.code && t.code !== "未关联卡片" && (
                                <button
                                  type="button"
                                  onClick={() => onOpenFlow(t.code)}
                                  title="跳转到任务流转"
                                  className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                                >
                                  <Workflow className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {filteredTasks.length > 0 && (
                  <tfoot className="border-t-2 border-slate-200 bg-slate-50/90 text-xs font-semibold">
                    <tr>
                      <td colSpan={6} className="px-4 py-2.5 text-slate-700">
                        筛选小计：研发{" "}
                        <span className="font-mono text-blue-700">{filteredTotals.rd.toFixed(1)}h</span>
                        {" · "}运维/交办{" "}
                        <span className="font-mono text-violet-700">{filteredTotals.ops.toFixed(1)}h</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-900">
                        {filteredTotals.total.toFixed(1)}h
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                        {filteredTotals.days.toFixed(2)}d
                      </td>
                      <td colSpan={3} className="px-3 py-2.5 text-right text-[11px] font-normal text-slate-500">
                        点击左侧箭头可展开任意任务的每日填报记录
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
