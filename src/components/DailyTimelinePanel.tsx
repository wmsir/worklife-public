import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FileText,
  Fingerprint,
  Heart,
  Layers,
  Plus,
  Sparkles,
  Timer,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import { isPersonalOnlyMode } from "../core/pluginRegistry";
import { api } from "../lib/api";
import { addDaysYmd, formatDateZh, todayYmd } from "../lib/date";
import type { DailySummaryPayload, FocusDomain, TimelineEvent } from "../lib/types";
import { useAppStore } from "../store/appStore";
import { useFocusStore } from "../store/runtimeStore";
import { confirmDialog } from "./ConfirmDialog";

const REVIEW_MARKER_START = "<!-- lifework-daily-review:start -->";
const REVIEW_MARKER_END = "<!-- lifework-daily-review:end -->";

function formatMinsZh(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h} 小时` : `${h}h ${rem}m`;
}

function domainLabel(domain: FocusDomain): string {
  if (domain === "work") return "工作";
  if (domain === "self_care") return "自我修整";
  return "生活";
}

function domainBadgeCls(domain: FocusDomain): string {
  if (domain === "work") return "bg-blue-50 text-blue-700 ring-1 ring-blue-200/70";
  if (domain === "self_care") return "bg-violet-50 text-violet-700 ring-1 ring-violet-200/70";
  return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70";
}

function dotCls(ev: TimelineEvent): string {
  if (ev.source === "focus" || ev.source === "pomodoro") return "bg-rose-500";
  if (ev.source === "self_care") return "bg-violet-500";
  if (ev.source === "attendance") return "bg-amber-500";
  if (ev.source === "habit") return "bg-emerald-500";
  if (ev.source === "journal") return "bg-indigo-500";
  if (ev.domain === "work") return "bg-blue-600";
  if (ev.domain === "self_care") return "bg-violet-600";
  return "bg-teal-600";
}

function sourceBadge(source: string): { label: string; icon: typeof Clock; cls: string } {
  switch (source) {
    case "focus":
    case "pomodoro":
      return { label: "番茄专注", icon: Timer, cls: "bg-rose-50 text-rose-700" };
    case "manual":
    case "manual_block":
      return { label: "时间块", icon: Clock, cls: "bg-slate-100 text-slate-700" };
    case "self_care":
      return { label: "身心修整", icon: Sparkles, cls: "bg-violet-50 text-violet-700" };
    case "todo":
      return { label: "待办事项", icon: CheckCircle2, cls: "bg-blue-50 text-blue-700" };
    case "habit":
      return { label: "习惯打卡", icon: Heart, cls: "bg-emerald-50 text-emerald-700" };
    case "attendance":
      return { label: "考勤打卡", icon: Fingerprint, cls: "bg-amber-50 text-amber-800" };
    case "journal":
      return { label: "每日简记", icon: BookOpen, cls: "bg-indigo-50 text-indigo-700" };
    default:
      return { label: source, icon: Layers, cls: "bg-slate-100 text-slate-600" };
  }
}

interface Props {
  refreshNonce?: number;
}

export function DailyTimelinePanel({ refreshNonce = 0 }: Props) {
  const { activeWorkspace } = useAppStore(
    useShallow((s) => ({ activeWorkspace: s.activeWorkspace })),
  );
  const lastSessionRecordedSeq = useFocusStore((s) => s.lastSessionRecordedSeq);
  const personalMode = isPersonalOnlyMode(activeWorkspace);
  const today = todayYmd();

  const [date, setDate] = useState(today);
  const [summary, setSummary] = useState<DailySummaryPayload | null>(null);
  const [domainFilter, setDomainFilter] = useState<"all" | FocusDomain>("all");
  const [reportTab, setReportTab] = useState<"work" | "full">(() =>
    personalMode ? "full" : "work",
  );
  const [customDraft, setCustomDraft] = useState<{ key: string; text: string } | null>(null);
  const [savingJournal, setSavingJournal] = useState(false);

  // Add manual time block form
  const [addOpen, setAddOpen] = useState(false);
  const [blkStart, setBlkStart] = useState("09:00");
  const [blkEnd, setBlkEnd] = useState("10:00");
  const [blkDomain, setBlkDomain] = useState<FocusDomain>(() =>
    personalMode ? "life" : "work",
  );
  const [blkTitle, setBlkTitle] = useState("");
  const [blkDetail, setBlkDetail] = useState("");
  const [blkTags, setBlkTags] = useState("");
  const [blkSaving, setBlkSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getDailySummary(date)
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch((err) => {
        if (active) toast.error(`加载每日时间轴失败: ${err}`);
      });
    return () => {
      active = false;
    };
  }, [date, refreshNonce, lastSessionRecordedSeq, activeWorkspace?.id]);

  const effectiveReportTab: "work" | "full" =
    personalMode && reportTab === "work" ? "full" : reportTab;
  const effectiveBlkDomain: FocusDomain =
    personalMode && blkDomain === "work" ? "life" : blkDomain;

  const baseReportText = useMemo(() => {
    if (!summary) return "";
    return effectiveReportTab === "work" ? summary.workReportMd : summary.fullReviewMd;
  }, [summary, effectiveReportTab]);

  const draftKey = `${date}:${effectiveReportTab}:${summary?.events.length ?? 0}:${summary?.metrics.totalTrackedMins ?? 0}`;
  const displayedReport =
    customDraft && customDraft.key === draftKey ? customDraft.text : baseReportText;

  const filteredEvents = useMemo(() => {
    const all = summary?.events ?? [];
    if (domainFilter === "all") return all;
    return all.filter((ev) => ev.domain === domainFilter);
  }, [summary, domainFilter]);

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = blkTitle.trim();
    if (!title) {
      toast.error("请输入时间块事项标题");
      return;
    }
    setBlkSaving(true);
    try {
      const tags = blkTags
        .split(/[\s,，#]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const updated = await api.upsertTimelineBlock({
        id: "",
        date,
        startTime: blkStart,
        endTime: blkEnd,
        durationMins: 0,
        domain: effectiveBlkDomain,
        source: "manual",
        title,
        detail: blkDetail.trim(),
        refId: null,
        tags,
        completed: true,
        editable: true,
        workspaceId: activeWorkspace?.id ?? null,
      });
      setSummary(updated);
      setBlkTitle("");
      setBlkDetail("");
      setBlkTags("");
      setAddOpen(false);
      toast.success(`已记录时间块：${title}`);
    } catch (err) {
      toast.error(`保存时间块失败: ${err}`);
    } finally {
      setBlkSaving(false);
    }
  };

  const handleDeleteBlock = async (ev: TimelineEvent) => {
    const ok = await confirmDialog({
      title: "删除这个手动时间块？",
      description: `将从 ${date} 的时间轴中移除「${ev.title}」。`,
      confirmText: "删除",
      tone: "danger",
    });
    if (!ok) return;
    try {
      const updated = await api.deleteTimelineBlock(date, ev.id);
      setSummary(updated);
      toast.success("已删除时间块");
    } catch (err) {
      toast.error(`删除失败: ${err}`);
    }
  };

  const handleCopyReport = () => {
    if (!displayedReport.trim()) {
      toast.warning("暂无可复制内容");
      return;
    }
    void navigator.clipboard
      .writeText(displayedReport)
      .then(() =>
        toast.success(
          effectiveReportTab === "work"
            ? "已复制纯工作日报（已自动脱敏过滤生活内容）"
            : "已复制今日完整工作与生活复盘",
        ),
      )
      .catch((err) => toast.error(`复制失败: ${String(err)}`));
  };

  const handleWriteToJournal = async () => {
    if (!displayedReport.trim()) return;
    setSavingJournal(true);
    try {
      const existing = await api.readJournal(date);
      const wrappedBlock = `${REVIEW_MARKER_START}\n${displayedReport.trim()}\n${REVIEW_MARKER_END}`;
      let nextContent: string;
      const cur = (existing.content || "").trim();
      if (!cur) {
        nextContent = wrappedBlock;
      } else if (cur.includes(REVIEW_MARKER_START) && cur.includes(REVIEW_MARKER_END)) {
        const sIdx = cur.indexOf(REVIEW_MARKER_START);
        const eIdx = cur.indexOf(REVIEW_MARKER_END) + REVIEW_MARKER_END.length;
        nextContent = `${cur.slice(0, sIdx).trimEnd()}\n\n${wrappedBlock}\n\n${cur
          .slice(eIdx)
          .trimStart()}`.trim();
      } else {
        nextContent = `${cur}\n\n---\n\n${wrappedBlock}`;
      }
      await api.saveJournal({
        ...existing,
        date,
        content: nextContent,
      });
      const updated = await api.getDailySummary(date);
      setSummary(updated);
      toast.success(`已将 ${date} 复盘写入每日简记`);
    } catch (err) {
      toast.error(`写入每日简记失败: ${err}`);
    } finally {
      setSavingJournal(false);
    }
  };

  const metrics = summary?.metrics;

  return (
    <div className="space-y-5">
      {/* 顶部日期切换 + 操作条 */}
      <div className="lw-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setDate((d) => addDaysYmd(d, -1))}
              aria-label="前一天"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:text-slate-900"
              title="前一天"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                if (e.target.value) setDate(e.target.value);
              }}
              className="lw-nums bg-transparent px-2 py-1 font-mono text-xs font-semibold text-slate-800 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setDate((d) => addDaysYmd(d, 1))}
              aria-label="后一天"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:text-slate-900"
              title="后一天"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {date !== today && (
            <button
              type="button"
              onClick={() => setDate(today)}
              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
            >
              回到今日
            </button>
          )}
          <span className="text-xs font-medium text-slate-600">
            {formatDateZh(date, { includeYear: true, showWeekday: true, weekdayStyle: "long" })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/focus"
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            <Timer className="h-3.5 w-3.5" />
            <span>开启番茄专注</span>
          </Link>
          <button
            type="button"
            onClick={() => setAddOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-2xs hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>记录时间块</span>
          </button>
        </div>
      </div>

      {/* 快速记录时间块表单 */}
      {addOpen && (
        <form
          onSubmit={handleAddBlock}
          className="lw-card space-y-3 border-blue-200/80 bg-blue-50/25 p-4 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-800">
              在 {date} 添加一段工作 / 生活 / 修整时间块
            </span>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="text-slate-400 hover:text-slate-700"
            >
              收起
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-6">
            <label className="sm:col-span-2">
              <span className="text-[11px] font-medium text-slate-600">做了什么</span>
              <input
                type="text"
                required
                value={blkTitle}
                onChange={(e) => setBlkTitle(e.target.value)}
                placeholder="例如：架构方案讨论 / 健身房跑步 / 陪伴家人"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              />
            </label>
            <label>
              <span className="text-[11px] font-medium text-slate-600">开始时间</span>
              <input
                type="time"
                value={blkStart}
                onChange={(e) => setBlkStart(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs focus:border-blue-500 focus:outline-none"
              />
            </label>
            <label>
              <span className="text-[11px] font-medium text-slate-600">结束时间</span>
              <input
                type="time"
                value={blkEnd}
                onChange={(e) => setBlkEnd(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs focus:border-blue-500 focus:outline-none"
              />
            </label>
            <label>
              <span className="text-[11px] font-medium text-slate-600">归属领域</span>
              <select
                value={effectiveBlkDomain}
                onChange={(e) => setBlkDomain(e.target.value as FocusDomain)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              >
                {!personalMode && <option value="work">工作</option>}
                <option value="life">生活</option>
                <option value="self_care">自我修整</option>
              </select>
            </label>
            <label>
              <span className="text-[11px] font-medium text-slate-600">标签（可选）</span>
              <input
                type="text"
                value={blkTags}
                onChange={(e) => setBlkTags(e.target.value)}
                placeholder="如：会议 复盘"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={blkDetail}
              onChange={(e) => setBlkDetail(e.target.value)}
              placeholder="补充详情或产出结论（可选）"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={blkSaving}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{blkSaving ? "保存中..." : "加入时间轴"}</span>
            </button>
          </div>
        </form>
      )}

      {/* 工作 / 生活 / 自我修整 时间配比卡片 */}
      <div className="lw-card p-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl bg-slate-50/80 p-3">
            <div className="text-[11px] font-medium text-slate-500">当日已记录投入</div>
            <div className="lw-nums mt-1 text-xl font-bold text-slate-900">
              {formatMinsZh(metrics?.totalTrackedMins ?? 0)}
            </div>
            <div className="lw-nums mt-1 flex flex-wrap gap-2 text-[11px]">
              {!personalMode && (
                <span className="text-blue-600">工作 {metrics?.workMins ?? 0}m</span>
              )}
              <span className="text-emerald-600">生活 {metrics?.lifeMins ?? 0}m</span>
              <span className="text-violet-600">修整 {metrics?.selfCareMins ?? 0}m</span>
            </div>
          </div>

          <div className="rounded-xl bg-rose-50/50 p-3">
            <div className="text-[11px] font-medium text-rose-700">番茄深度专注</div>
            <div className="lw-nums mt-1 text-xl font-bold text-rose-600">
              🍅 {metrics?.pomodoroCount ?? 0} 次
            </div>
            <div className="lw-nums mt-1 text-[11px] text-rose-700/80">
              累计 {formatMinsZh(metrics?.pomodoroMins ?? 0)} · 手动块 {metrics?.manualBlockCount ?? 0} 个
            </div>
          </div>

          <div className="rounded-xl bg-blue-50/50 p-3">
            <div className="text-[11px] font-medium text-blue-700">当日待办推进</div>
            <div className="lw-nums mt-1 text-xl font-bold text-blue-700">
              {metrics?.todosDone ?? 0} / {metrics?.todosTotal ?? 0}
            </div>
            <div className="lw-nums mt-1 text-[11px] text-blue-700/80">
              {!personalMode ? `工作 ${metrics?.workTodosDone ?? 0} · ` : ""}
              生活 {metrics?.lifeTodosDone ?? 0} 项已完成
            </div>
          </div>

          <div className="rounded-xl bg-emerald-50/50 p-3">
            <div className="text-[11px] font-medium text-emerald-700">生活习惯与简记</div>
            <div className="lw-nums mt-1 text-xl font-bold text-emerald-700">
              {metrics?.habitsDone ?? 0} / {metrics?.habitsTotal ?? 0}
            </div>
            <div className="mt-1 text-[11px] text-emerald-700/80">
              每日简记：{metrics?.hasJournal ? "已记录 ✅" : "待补充"}
            </div>
          </div>
        </div>

        {/* 比例分布条 */}
        <div className="mt-4 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="font-medium text-slate-700">当日时间配比（工作 · 生活 · 自我修整）</span>
            <div className="lw-nums flex flex-wrap items-center gap-3">
              {!personalMode && (
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-blue-500" />
                  工作 {(metrics?.workSharePct ?? 0).toFixed(1)}%
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                生活 {(metrics?.lifeSharePct ?? 0).toFixed(1)}%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-violet-500" />
                自我修整 {(metrics?.selfCareSharePct ?? 0).toFixed(1)}%
              </span>
            </div>
          </div>
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            {(metrics?.totalTrackedMins ?? 0) > 0 ? (
              <>
                {!personalMode && (metrics?.workSharePct ?? 0) > 0 && (
                  <div
                    className="h-full bg-blue-500 transition-all"
                    style={{ width: `${metrics?.workSharePct ?? 0}%` }}
                  />
                )}
                {(metrics?.lifeSharePct ?? 0) > 0 && (
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${metrics?.lifeSharePct ?? 0}%` }}
                  />
                )}
                {(metrics?.selfCareSharePct ?? 0) > 0 && (
                  <div
                    className="h-full bg-violet-500 transition-all"
                    style={{ width: `${metrics?.selfCareSharePct ?? 0}%` }}
                  />
                )}
              </>
            ) : (
              <div className="h-full w-full bg-slate-100" />
            )}
          </div>
        </div>
      </div>

      {/* 主体两列：左统一时间轴 + 右自动日报/完整复盘 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 左 7 列：当日统一时间轴 */}
        <section className="lw-card p-5 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Clock className="h-4 w-4 text-blue-600" />
              <span>统一时间轴（工作 + 生活全景聚合）</span>
              <span className="lw-nums text-xs font-normal text-slate-400">
                ({filteredEvents.length} 项)
              </span>
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs">
              {(
                [
                  { id: "all" as const, label: "全部" },
                  ...(personalMode ? [] : [{ id: "work" as const, label: "工作" }]),
                  { id: "life" as const, label: "生活" },
                  { id: "self_care" as const, label: "自我修整" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDomainFilter(f.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    domainFilter === f.id
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredEvents.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <Sparkles className="h-7 w-7 text-slate-300" />
              <div className="mt-2 text-sm font-medium text-slate-600">
                {date} 暂无聚合事件
              </div>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                完成番茄专注、勾选待办/习惯、撰写简记或点击右上角「记录时间块」后，都会按时间线自动汇总到这里。
              </p>
            </div>
          ) : (
            <div className="relative space-y-3 border-l-2 border-slate-200/80 pl-5">
              {filteredEvents.map((ev) => {
                const src = sourceBadge(ev.source);
                const SrcIcon = src.icon;
                const timeRange =
                  ev.startTime && ev.endTime
                    ? `${ev.startTime} ~ ${ev.endTime}`
                    : ev.startTime || "全天";
                return (
                  <div
                    key={ev.id}
                    className="group relative rounded-xl border border-slate-200/80 bg-white p-3 transition hover:border-slate-300 hover:shadow-2xs"
                  >
                    <span
                      className={`absolute -left-[27px] top-4 h-3 w-3 rounded-full border-2 border-white shadow-2xs ${dotCls(
                        ev,
                      )}`}
                    />
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="lw-nums font-mono font-semibold text-slate-700">
                            {timeRange}
                          </span>
                          {ev.durationMins > 0 && (
                            <span className="lw-nums rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                              {ev.durationMins}m
                            </span>
                          )}
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${domainBadgeCls(
                              ev.domain,
                            )}`}
                          >
                            {domainLabel(ev.domain)}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${src.cls}`}
                          >
                            <SrcIcon className="h-2.5 w-2.5" />
                            <span>{src.label}</span>
                          </span>
                        </div>

                        <div
                          className={`text-xs font-semibold ${
                            ev.source === "todo" && ev.completed
                              ? "text-slate-500 line-through"
                              : "text-slate-900"
                          }`}
                        >
                          {ev.title}
                        </div>

                        {ev.detail && (
                          <div className="text-[11px] text-slate-500">{ev.detail}</div>
                        )}

                        {ev.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {ev.tags.map((tg) => (
                              <span
                                key={tg}
                                className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500"
                              >
                                #{tg}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {ev.editable && (
                        <button
                          type="button"
                          aria-label="删除时间块"
                          onClick={() => handleDeleteBlock(ev)}
                          className="shrink-0 rounded-lg p-1 text-slate-300 opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
                          title="删除时间块"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 右 5 列：自动汇总日报 / 完整复盘输出 */}
        <section className="lw-card flex flex-col p-5 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <FileText className="h-4 w-4 text-indigo-600" />
              <span>一键自动汇总与复盘</span>
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs">
              {!personalMode && (
                <button
                  type="button"
                  onClick={() => setReportTab("work")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    effectiveReportTab === "work"
                      ? "bg-white text-blue-700 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Briefcase className="h-3 w-3" />
                  <span>工作日报</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setReportTab("full")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                  effectiveReportTab === "full"
                    ? "bg-white text-emerald-700 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Sparkles className="h-3 w-3" />
                <span>完整复盘</span>
              </button>
            </div>
          </div>

          <p className="mt-1.5 text-[11px] text-slate-400">
            {effectiveReportTab === "work"
              ? "纯工作视图：仅提炼工作领域待办、专注与工作时间块，自动屏蔽生活隐私，可直接发群/贴日报。"
              : "个人全景视图：合并工作投入、生活待办、习惯打卡、番茄专注与时间配比，适合写入每日简记沉淀。"}
          </p>

          <textarea
            rows={17}
            value={displayedReport}
            onChange={(e) => setCustomDraft({ key: draftKey, text: e.target.value })}
            className="mt-3 w-full flex-1 rounded-xl border border-slate-200 bg-slate-50/60 p-3 font-mono text-xs leading-relaxed text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <Link
              to="/life/journal"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              打开每日简记 →
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={savingJournal}
                onClick={handleWriteToJournal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                title="将当前汇总追加或更新至对应日期的每日简记 Markdown 文件"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>{savingJournal ? "写入中..." : "写入每日简记"}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyReport}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{effectiveReportTab === "work" ? "复制工作日报" : "复制完整复盘"}</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
