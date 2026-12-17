import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  Check,
  Clock,
  CloudRain,
  Coffee,
  Flame,
  History,
  ListChecks,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Sparkles,
  Square,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  Wind,
} from "lucide-react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import { confirmDialog } from "../components/ConfirmDialog";
import { isPersonalOnlyMode, isPluginEnabled, PLUGIN_WORK_LEDGER } from "../core/pluginRegistry";
import { api } from "../lib/api";
import { todayYmd } from "../lib/date";
import { isTaskEffectivelyDone } from "../lib/taskFilter";
import type {
  AmbientSoundKind,
  FocusDomain,
  FocusMode,
  FocusStudioData,
} from "../lib/types";
import { useAppStore } from "../store/appStore";
import { useFocusStore } from "../store/runtimeStore";

const SOUND_OPTIONS: {
  id: AmbientSoundKind;
  label: string;
  desc: string;
  icon: typeof VolumeX;
}[] = [
  { id: "off", label: "静音", desc: "关闭背景音", icon: VolumeX },
  { id: "rain", label: "温柔雨声", desc: "滤噪雨滴", icon: CloudRain },
  { id: "cafe", label: "暖意咖啡馆", desc: "低频温暖环境", icon: Coffee },
  { id: "wind", label: "林间微风", desc: "缓慢呼吸风声", icon: Wind },
  { id: "white", label: "柔和粉噪", desc: "屏蔽环境干扰", icon: Radio },
];

const QUICK_DURATIONS = [15, 25, 45, 60] as const;

function formatMmSs(totalSecs: number): string {
  const safe = Math.max(0, Math.floor(totalSecs));
  const m = String(Math.floor(safe / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${m}:${s}`;
}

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

function domainBadgeClass(domain: FocusDomain): string {
  if (domain === "work") return "bg-blue-50 text-blue-700 ring-1 ring-blue-200/70";
  if (domain === "self_care") return "bg-violet-50 text-violet-700 ring-1 ring-violet-200/70";
  return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70";
}

function hhmmFromIso(iso: string): string {
  const m = iso.match(/T(\d{2}:\d{2})/);
  return m ? m[1] : iso.slice(11, 16) || "";
}

function addMinutesToHhmm(hhmm: string, mins: number): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "10:00";
  const total = Math.min(23 * 60 + 59, Math.max(0, h * 60 + m + mins));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function FocusPage() {
  const { projects, todos, tasks, activeWorkspace, incrementTodoPomodoro } = useAppStore(
    useShallow((s) => ({
      projects: s.projects,
      todos: s.todos,
      tasks: s.tasks,
      activeWorkspace: s.activeWorkspace,
      incrementTodoPomodoro: s.incrementTodoPomodoro,
    })),
  );

  const {
    focusTodoId,
    focusTaskCode,
    focusTitle,
    focusDomain,
    focusMode,
    focusSecondsLeft,
    focusTotalSeconds,
    focusRunning,
    focusCycleIndex,
    pomoWorkMins,
    pomoShortBreakMins,
    pomoLongBreakMins,
    pomoAutoBreak,
    ambientSound,
    ambientVolume,
    lastSessionRecordedSeq,
    startFocus,
    pauseFocus,
    resumeFocus,
    stopFocus,
    completeAndRecordFocus,
    setPomoSettings,
    setAmbientSound,
    setAmbientVolume,
    bumpFocusSessionSeq,
  } = useFocusStore(
    useShallow((s) => ({
      focusTodoId: s.focusTodoId,
      focusTaskCode: s.focusTaskCode,
      focusTitle: s.focusTitle,
      focusDomain: s.focusDomain,
      focusMode: s.focusMode,
      focusSecondsLeft: s.focusSecondsLeft,
      focusTotalSeconds: s.focusTotalSeconds,
      focusRunning: s.focusRunning,
      focusCycleIndex: s.focusCycleIndex,
      pomoWorkMins: s.pomoWorkMins,
      pomoShortBreakMins: s.pomoShortBreakMins,
      pomoLongBreakMins: s.pomoLongBreakMins,
      pomoAutoBreak: s.pomoAutoBreak,
      ambientSound: s.ambientSound,
      ambientVolume: s.ambientVolume,
      lastSessionRecordedSeq: s.lastSessionRecordedSeq,
      startFocus: s.startFocus,
      pauseFocus: s.pauseFocus,
      resumeFocus: s.resumeFocus,
      stopFocus: s.stopFocus,
      completeAndRecordFocus: s.completeAndRecordFocus,
      setPomoSettings: s.setPomoSettings,
      setAmbientSound: s.setAmbientSound,
      setAmbientVolume: s.setAmbientVolume,
      bumpFocusSessionSeq: s.bumpFocusSessionSeq,
    })),
  );

  const personalMode = isPersonalOnlyMode(activeWorkspace);
  const ledgerEnabled = isPluginEnabled(activeWorkspace, PLUGIN_WORK_LEDGER);
  const today = todayYmd();

  const [studioData, setStudioData] = useState<FocusStudioData | null>(null);
  const [selectedMode, setSelectedMode] = useState<FocusMode>("focus");
  const [customMins, setCustomMins] = useState<number>(pomoWorkMins);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDomain, setDraftDomain] = useState<FocusDomain>(() =>
    personalMode ? "life" : "work",
  );
  const [selectedTodoId, setSelectedTodoId] = useState<string>("");
  const [selectedTaskCode, setSelectedTaskCode] = useState<string>("");
  const [historyFilter, setHistoryFilter] = useState<"all" | FocusDomain>("all");

  // Manual backfill form
  const [manualOpen, setManualOpen] = useState(false);
  const [manualDate, setManualDate] = useState(today);
  const [manualStart, setManualStart] = useState("09:30");
  const [manualMins, setManualMins] = useState(25);
  const [manualDomain, setManualDomain] = useState<FocusDomain>(() =>
    personalMode ? "life" : "work",
  );
  const [manualTitle, setManualTitle] = useState("");
  const [manualNote, setManualNote] = useState("");
  const [manualSaving, setManualSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getFocusStudioData()
      .then((res) => {
        if (active) setStudioData(res);
      })
      .catch((err) => {
        if (active) toast.error(`加载专注数据失败: ${err}`);
      });
    return () => {
      active = false;
    };
  }, [lastSessionRecordedSeq, activeWorkspace?.id]);

  const projectMap = useMemo(
    () => Object.fromEntries(projects.map((p) => [p.id, p])),
    [projects],
  );

  const bindableTodos = useMemo(() => {
    return todos
      .filter((t) => {
        if (t.done) return false;
        const proj = projectMap[t.projectId];
        if (personalMode && proj?.kind === "work") return false;
        return !t.date || t.date <= today;
      })
      .sort((a, b) => {
        const aToday = a.date === today ? 0 : 1;
        const bToday = b.date === today ? 0 : 1;
        if (aToday !== bToday) return aToday - bToday;
        return a.priority - b.priority;
      })
      .slice(0, 30);
  }, [todos, projectMap, personalMode, today]);

  const activeTasks = useMemo(() => {
    if (personalMode || !ledgerEnabled) return [];
    return tasks.filter((tk) => !isTaskEffectivelyDone(tk, today)).slice(0, 20);
  }, [tasks, personalMode, ledgerEnabled, today]);

  const isTimerActive = Boolean(focusTitle || focusSecondsLeft > 0);
  const effectiveMode: FocusMode = isTimerActive ? focusMode : selectedMode;
  const effectiveDraftDomain: FocusDomain =
    personalMode && draftDomain === "work" ? "life" : draftDomain;
  const effectiveManualDomain: FocusDomain =
    personalMode && manualDomain === "work" ? "life" : manualDomain;

  const displayTotalSecs = isTimerActive
    ? Math.max(1, focusTotalSeconds)
    : Math.max(60, customMins * 60);
  const displayLeftSecs = isTimerActive ? focusSecondsLeft : displayTotalSecs;
  const progressRatio = isTimerActive
    ? Math.min(1, Math.max(0, (displayTotalSecs - displayLeftSecs) / displayTotalSecs))
    : 0;

  const ringRadius = 104;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressRatio);

  const handleSelectMode = (mode: FocusMode) => {
    setSelectedMode(mode);
    if (mode === "focus") setCustomMins(pomoWorkMins);
    else if (mode === "short_break") setCustomMins(pomoShortBreakMins);
    else setCustomMins(pomoLongBreakMins);
  };

  const handleStart = () => {
    if (effectiveMode !== "focus") {
      startFocus(
        null,
        effectiveMode === "long_break" ? "长休放松" : "短休护眼",
        customMins,
        { mode: effectiveMode, domain: "self_care" },
      );
      return;
    }
    const chosenTodo = bindableTodos.find((t) => t.id === selectedTodoId);
    const chosenTask = activeTasks.find((tk) => tk.code === selectedTaskCode);
    const title =
      draftTitle.trim() ||
      chosenTodo?.title ||
      (chosenTask ? `[${chosenTask.code}] ${chosenTask.name}` : "深度专注时间");
    const taskCode = chosenTodo?.taskCode ?? (chosenTask?.code || null);
    startFocus(chosenTodo?.id ?? null, title, customMins, {
      domain: effectiveDraftDomain,
      taskCode,
      mode: "focus",
    });
    toast.success(`🍅 开始 ${customMins} 分钟专注：${title}`);
  };

  const handleCompleteNow = async () => {
    const res = await completeAndRecordFocus({
      completed: true,
      workspaceId: activeWorkspace?.id ?? null,
      onTodoIncrement: incrementTodoPomodoro,
    });
    if (res.mode === "focus") {
      toast.success(`已归档 ${res.actualMins} 分钟专注至今日时间轴 🍅`);
    } else {
      toast.success("已结束本次休息");
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = manualTitle.trim();
    if (!title) {
      toast.error("请输入专注事项标题");
      return;
    }
    const mins = Math.max(1, Math.min(480, Math.round(manualMins)));
    const endHhmm = addMinutesToHhmm(manualStart, mins);
    setManualSaving(true);
    try {
      const updated = await api.recordFocusSession({
        id: "",
        date: manualDate,
        startedAt: `${manualDate}T${manualStart}:00`,
        endedAt: `${manualDate}T${endHhmm}:00`,
        plannedMins: mins,
        actualMins: mins,
        mode: "focus",
        domain: effectiveManualDomain,
        title,
        todoId: null,
        taskCode: null,
        note: manualNote.trim(),
        completed: true,
        workspaceId: activeWorkspace?.id ?? null,
      });
      setStudioData(updated);
      bumpFocusSessionSeq();
      setManualTitle("");
      setManualNote("");
      setManualOpen(false);
      toast.success(`已补记 ${mins} 分钟专注记录`);
    } catch (err) {
      toast.error(`补记失败: ${err}`);
    } finally {
      setManualSaving(false);
    }
  };

  const handleDeleteSession = async (id: string, title: string) => {
    const ok = await confirmDialog({
      title: "删除这条专注记录？",
      description: `将移除「${title}」的专注时长统计与时间轴记录，此操作不可撤销。`,
      confirmText: "删除记录",
      tone: "danger",
    });
    if (!ok) return;
    try {
      const updated = await api.deleteFocusSession(id);
      setStudioData(updated);
      bumpFocusSessionSeq();
      toast.success("已删除专注记录");
    } catch (err) {
      toast.error(`删除失败: ${err}`);
    }
  };

  const stats = studioData?.stats;
  const maxDayMins = useMemo(() => {
    const buckets = stats?.daily7d ?? [];
    return Math.max(30, ...buckets.map((b) => b.focusMins));
  }, [stats]);

  const filteredSessions = useMemo(() => {
    const all = studioData?.sessions ?? [];
    if (historyFilter === "all") return all.slice(0, 60);
    return all.filter((s) => s.domain === historyFilter).slice(0, 60);
  }, [studioData, historyFilter]);

  const cycleDotCompleted = focusCycleIndex % 4;
  const ringStrokeColor =
    effectiveMode === "focus"
      ? focusDomain === "life"
        ? "#059669"
        : focusDomain === "self_care"
          ? "#7c3aed"
          : "#e11d48"
      : "#0d9488";

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* 顶部标题栏 */}
      <div className="lw-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-sm">
            <Timer className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                番茄专注工作室
              </h1>
              <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-rose-200/70">
                核心引擎 · 全离线
              </span>
              {stats && stats.streakDays > 0 && (
                <span className="lw-nums inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200/70">
                  <Flame className="h-3 w-3" />
                  连续专注 {stats.streakDays} 天
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              绑定待办/任务开启心流计时，搭配零依赖程序化白噪音，结束后自动归档至每日时间轴与复盘。
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setManualOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5 text-rose-600" />
            <span>补记专注</span>
          </button>
          <Link
            to="/today?tab=timeline"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-slate-800"
          >
            <span>今日时间轴与复盘</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* 手动补记表单 */}
      {manualOpen && (
        <form
          onSubmit={handleManualSubmit}
          className="lw-card space-y-3 border-rose-200/80 bg-rose-50/25 p-4 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-800">补记一段已完成的专注时光</span>
            <button
              type="button"
              onClick={() => setManualOpen(false)}
              className="text-slate-400 hover:text-slate-700"
            >
              收起
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-6">
            <label className="sm:col-span-2">
              <span className="text-[11px] font-medium text-slate-600">专注事项</span>
              <input
                type="text"
                required
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="例如：完成接口联调 / 阅读 30 页"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-rose-400 focus:outline-none"
              />
            </label>
            <label>
              <span className="text-[11px] font-medium text-slate-600">日期</span>
              <input
                type="date"
                value={manualDate}
                onChange={(e) => setManualDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs focus:border-rose-400 focus:outline-none"
              />
            </label>
            <label>
              <span className="text-[11px] font-medium text-slate-600">开始时间</span>
              <input
                type="time"
                value={manualStart}
                onChange={(e) => setManualStart(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs focus:border-rose-400 focus:outline-none"
              />
            </label>
            <label>
              <span className="text-[11px] font-medium text-slate-600">时长 (分钟)</span>
              <input
                type="number"
                min={1}
                max={480}
                value={manualMins}
                onChange={(e) => setManualMins(Number(e.target.value) || 25)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs focus:border-rose-400 focus:outline-none"
              />
            </label>
            <label>
              <span className="text-[11px] font-medium text-slate-600">归属领域</span>
              <select
                value={effectiveManualDomain}
                onChange={(e) => setManualDomain(e.target.value as FocusDomain)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs focus:border-rose-400 focus:outline-none"
              >
                {!personalMode && <option value="work">工作</option>}
                <option value="life">生活</option>
                <option value="self_care">自我修整</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={manualNote}
              onChange={(e) => setManualNote(e.target.value)}
              placeholder="备注/产出小结（可选）"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-rose-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={manualSaving}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{manualSaving ? "保存中..." : "保存补记"}</span>
            </button>
          </div>
        </form>
      )}

      {/* 主控制台：左番茄表盘 + 右白噪音与节律 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 左 7 列：主表盘与任务绑定 */}
        <div className="lw-card flex flex-col justify-between p-6 lg:col-span-7">
          {/* 模式切换 & 番茄轮次点 */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1 text-xs">
              {(
                [
                  { id: "focus" as const, label: `专注 ${pomoWorkMins}m` },
                  { id: "short_break" as const, label: `短休 ${pomoShortBreakMins}m` },
                  { id: "long_break" as const, label: `长休 ${pomoLongBreakMins}m` },
                ] as const
              ).map((m) => {
                const active = effectiveMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={isTimerActive}
                    onClick={() => handleSelectMode(m.id)}
                    className={`rounded-lg px-3 py-1 font-medium transition disabled:cursor-not-allowed ${
                      active
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div
              className="flex items-center gap-1.5 text-[11px] text-slate-500"
              title="每完成 4 轮深度专注建议进行 1 次长休"
            >
              <span>循环轮次</span>
              <div className="flex items-center gap-1">
                {[0, 1, 2, 3].map((idx) => (
                  <span
                    key={idx}
                    className={`h-2.5 w-2.5 rounded-full transition ${
                      idx < cycleDotCompleted
                        ? "bg-rose-500"
                        : "bg-slate-200"
                    }`}
                  />
                ))}
              </div>
              <span className="lw-nums font-mono font-semibold text-slate-700">
                {focusCycleIndex}
              </span>
            </div>
          </div>

          {/* 圆形 SVG 计时环 */}
          <div className="my-6 flex flex-col items-center justify-center">
            <div className="relative flex h-60 w-60 items-center justify-center">
              <svg className="h-60 w-60 -rotate-90" viewBox="0 0 240 240">
                <circle
                  cx="120"
                  cy="120"
                  r={ringRadius}
                  fill="none"
                  stroke="#f1f5f9"
                  strokeWidth="12"
                />
                <circle
                  cx="120"
                  cy="120"
                  r={ringRadius}
                  fill="none"
                  stroke={ringStrokeColor}
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    effectiveMode === "focus"
                      ? domainBadgeClass(isTimerActive ? focusDomain : effectiveDraftDomain)
                      : "bg-teal-50 text-teal-700 ring-1 ring-teal-200/70"
                  }`}
                >
                  {effectiveMode === "focus"
                    ? `${domainLabel(isTimerActive ? focusDomain : effectiveDraftDomain)} · 专注`
                    : effectiveMode === "long_break"
                      ? "长休恢复"
                      : "短休护眼"}
                </span>
                <div className="lw-nums mt-2 font-mono text-5xl font-bold tracking-tight text-slate-900">
                  {formatMmSs(displayLeftSecs)}
                </div>
                <div
                  className="mt-2 max-w-[180px] truncate text-xs font-medium text-slate-600"
                  title={isTimerActive ? focusTitle : draftTitle || "准备就绪"}
                >
                  {isTimerActive
                    ? focusTitle
                    : draftTitle.trim() ||
                      (effectiveMode === "focus" ? "选择任务或直接开始" : "放松肩颈、远眺窗外")}
                </div>
                {isTimerActive && focusTaskCode && (
                  <span className="mt-1 rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] text-indigo-700">
                    {focusTaskCode}
                  </span>
                )}
              </div>
            </div>

            {/* 控制按钮 */}
            {!isTimerActive ? (
              <div className="mt-4 flex flex-col items-center gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleStart}
                    className="inline-flex items-center gap-2 rounded-2xl bg-rose-600 px-7 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>
                      {effectiveMode === "focus" ? "开始深度专注" : "开始倒计时休息"}
                    </span>
                  </button>
                </div>
                {effectiveMode === "focus" && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {QUICK_DURATIONS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setCustomMins(m)}
                        className={`lw-nums rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          customMins === m
                            ? "bg-slate-900 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {m} 分钟
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => (focusRunning ? pauseFocus() : resumeFocus())}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
                >
                  {focusRunning ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      <span>暂停</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      <span>继续</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleCompleteNow}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{effectiveMode === "focus" ? "提前完成并归档" : "结束休息"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopFocus();
                    toast.info("已取消本次计时（未计入统计）");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Square className="h-3 w-3" />
                  <span>放弃</span>
                </button>
              </div>
            )}
          </div>

          {/* 专注事项与任务绑定 */}
          {!isTimerActive && effectiveMode === "focus" && (
            <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <ListChecks className="h-3.5 w-3.5 text-rose-600" />
                  <span>绑定专注目标（自动归入工作 / 生活统计）</span>
                </span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      ...(personalMode ? [] : [{ id: "work" as const, label: "工作" }]),
                      { id: "life" as const, label: "生活" },
                      { id: "self_care" as const, label: "自我修整" },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDraftDomain(d.id)}
                      className={`rounded-lg px-2.5 py-0.5 text-[11px] font-medium transition ${
                        effectiveDraftDomain === d.id
                          ? d.id === "work"
                            ? "bg-blue-600 text-white"
                            : d.id === "life"
                              ? "bg-emerald-600 text-white"
                              : "bg-violet-600 text-white"
                          : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="输入专注事项，例如：重构订单模块 / 阅读《深入理解计算机系统》"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-rose-400 focus:outline-none"
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  value={selectedTodoId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedTodoId(id);
                    const td = bindableTodos.find((x) => x.id === id);
                    if (td) {
                      setDraftTitle(td.title);
                      const proj = projectMap[td.projectId];
                      setDraftDomain(proj?.kind === "work" && !personalMode ? "work" : "life");
                      if (td.taskCode) setSelectedTaskCode(td.taskCode);
                    }
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-rose-400 focus:outline-none"
                >
                  <option value="">关联待办（可选，完成后自动 +1 🍅）</option>
                  {bindableTodos.map((td) => (
                    <option key={td.id} value={td.id}>
                      {td.date === today ? "[今日] " : ""}
                      {td.title}
                    </option>
                  ))}
                </select>

                {!personalMode && ledgerEnabled && (
                  <select
                    value={selectedTaskCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      setSelectedTaskCode(code);
                      const tk = activeTasks.find((x) => x.code === code);
                      if (tk) {
                        setDraftDomain("work");
                        if (!draftTitle.trim()) {
                          setDraftTitle(`[${tk.code}] ${tk.name}`);
                        }
                      }
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-rose-400 focus:outline-none"
                  >
                    <option value="">关联台账任务单号（可选）</option>
                    {activeTasks.map((tk) => (
                      <option key={tk.code} value={tk.code}>
                        {tk.code} · {tk.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          )}

          {isTimerActive && focusTodoId && (
            <div className="flex items-center justify-between rounded-xl border border-rose-200/80 bg-rose-50/50 px-3.5 py-2 text-xs text-rose-800">
              <span>已绑定待办，本轮完成后将自动累计 +1 🍅 并写入今日时间轴</span>
            </div>
          )}
        </div>

        {/* 右 5 列：程序化白噪音 + 节律偏好 */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          {/* 白噪音混音台 */}
          <section className="lw-card p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Volume2 className="h-4 w-4 text-blue-600" />
                <span>专注氛围白噪音</span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  ambientSound === "off"
                    ? "bg-slate-100 text-slate-500"
                    : "bg-blue-50 text-blue-700"
                }`}
              >
                {ambientSound === "off" ? "已静音" : "WebAudio 实时合成"}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              零外部音频依赖、纯本地合成声场；点击即可试听，专注计时启动与暂停时自动联动。
            </p>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
              {SOUND_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = ambientSound === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAmbientSound(opt.id, true)}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? "border-blue-500 bg-blue-50/80 text-blue-800 shadow-2xs"
                        : "border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? "text-blue-600" : "text-slate-400"
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold">{opt.label}</div>
                      <div className="truncate text-[10px] text-slate-400">{opt.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-3.5 flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2 text-xs">
              <span className="shrink-0 text-[11px] font-medium text-slate-600">音量</span>
              <input
                type="range"
                min={5}
                max={100}
                value={Math.round(ambientVolume * 100)}
                onChange={(e) => setAmbientVolume(Number(e.target.value) / 100)}
                className="h-1.5 flex-1 accent-blue-600"
              />
              <span className="lw-nums w-9 text-right font-mono text-[11px] font-semibold text-slate-700">
                {Math.round(ambientVolume * 100)}%
              </span>
            </div>
          </section>

          {/* 番茄节律默认设置 */}
          <section className="lw-card p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Sparkles className="h-4 w-4 text-amber-500" />
                <span>番茄节律偏好</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPomoSettings({
                    pomoWorkMins: 25,
                    pomoShortBreakMins: 5,
                    pomoLongBreakMins: 15,
                    pomoAutoBreak: false,
                  });
                  if (!isTimerActive && selectedMode === "focus") setCustomMins(25);
                  toast.info("已恢复经典 25/5/15 番茄节律");
                }}
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-700"
              >
                <RotateCcw className="h-3 w-3" />
                <span>恢复默认</span>
              </button>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <label className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
                <span className="block text-[10px] text-slate-500">深度专注 (分)</span>
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={pomoWorkMins}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 5) {
                      setPomoSettings({ pomoWorkMins: v });
                      if (!isTimerActive && selectedMode === "focus") setCustomMins(v);
                    }
                  }}
                  className="lw-nums mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-sm font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </label>
              <label className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
                <span className="block text-[10px] text-slate-500">短休 (分)</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={pomoShortBreakMins}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 1) {
                      setPomoSettings({ pomoShortBreakMins: v });
                      if (!isTimerActive && selectedMode === "short_break") setCustomMins(v);
                    }
                  }}
                  className="lw-nums mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-sm font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </label>
              <label className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
                <span className="block text-[10px] text-slate-500">长休 (分)</span>
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={pomoLongBreakMins}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 5) {
                      setPomoSettings({ pomoLongBreakMins: v });
                      if (!isTimerActive && selectedMode === "long_break") setCustomMins(v);
                    }
                  }}
                  className="lw-nums mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-sm font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </label>
            </div>

            <label className="mt-3 flex cursor-pointer items-center justify-between rounded-xl border border-slate-200/80 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50">
              <span>专注完成后自动进入短休/长休</span>
              <input
                type="checkbox"
                checked={pomoAutoBreak}
                onChange={(e) => setPomoSettings({ pomoAutoBreak: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-rose-600"
              />
            </label>
          </section>
        </div>
      </div>

      {/* KPI 汇总卡片 */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="lw-card p-4">
          <div className="text-xs font-medium text-slate-500">今日专注时长</div>
          <div className="lw-nums mt-1.5 text-2xl font-bold text-slate-900">
            {formatMinsZh(stats?.todayFocusMins ?? 0)}
          </div>
          <div className="lw-nums mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-slate-500">
            {!personalMode && (
              <span className="text-blue-600">工作 {stats?.todayWorkMins ?? 0}m</span>
            )}
            <span className="text-emerald-600">生活 {stats?.todayLifeMins ?? 0}m</span>
            <span className="text-violet-600">修整 {stats?.todaySelfCareMins ?? 0}m</span>
          </div>
        </div>
        <div className="lw-card p-4">
          <div className="text-xs font-medium text-slate-500">今日完成番茄</div>
          <div className="lw-nums mt-1.5 text-2xl font-bold text-rose-600">
            🍅 {stats?.todayCompletedCount ?? 0}
          </div>
          <div className="mt-1.5 text-[11px] text-slate-400">
            所有完成记录自动汇入今日时间轴
          </div>
        </div>
        <div className="lw-card p-4">
          <div className="text-xs font-medium text-slate-500">近 7 天累计专注</div>
          <div className="lw-nums mt-1.5 text-2xl font-bold text-slate-900">
            {formatMinsZh(stats?.weekFocusMins ?? 0)}
          </div>
          <div className="lw-nums mt-1.5 text-[11px] text-slate-400">
            共 {stats?.weekCompletedCount ?? 0} 个专注时段
          </div>
        </div>
        <div className="lw-card p-4">
          <div className="text-xs font-medium text-slate-500">累计总专注</div>
          <div className="lw-nums mt-1.5 text-2xl font-bold text-indigo-600">
            {formatMinsZh(stats?.totalFocusMins ?? 0)}
          </div>
          <div className="lw-nums mt-1.5 text-[11px] text-slate-400">
            共 {stats?.totalCompletedCount ?? 0} 次 · 连续 {stats?.streakDays ?? 0} 天
          </div>
        </div>
      </div>

      {/* 7 日趋势 + 高频专注事项 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="lw-card p-5 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <BarChart3 className="h-4 w-4 text-blue-600" />
              <span>近 7 天专注投入分布</span>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              {!personalMode && (
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-blue-500" />
                  工作
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                生活
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-violet-500" />
                自我修整
              </span>
            </div>
          </div>

          <div className="grid h-44 grid-cols-7 items-end gap-2.5 pt-4">
            {(stats?.daily7d ?? []).map((b) => {
              const workH = Math.round((b.workMins / maxDayMins) * 124);
              const lifeH = Math.round((b.lifeMins / maxDayMins) * 124);
              const careH = Math.round((b.selfCareMins / maxDayMins) * 124);
              const isToday = b.date === today;
              return (
                <div
                  key={b.date}
                  className="flex h-full flex-col items-center justify-end gap-1.5"
                  title={`${b.date} · 总计 ${b.focusMins} 分钟（工作 ${b.workMins}m / 生活 ${b.lifeMins}m / 修整 ${b.selfCareMins}m）`}
                >
                  <span className="lw-nums text-[10px] font-medium text-slate-500">
                    {b.focusMins > 0 ? `${b.focusMins}m` : ""}
                  </span>
                  <div className="flex w-full max-w-[34px] flex-col-reverse overflow-hidden rounded-t-lg bg-slate-100/80">
                    {workH > 0 && <div style={{ height: `${workH}px` }} className="bg-blue-500" />}
                    {lifeH > 0 && (
                      <div style={{ height: `${lifeH}px` }} className="bg-emerald-500" />
                    )}
                    {careH > 0 && (
                      <div style={{ height: `${careH}px` }} className="bg-violet-500" />
                    )}
                    {b.focusMins === 0 && <div className="h-1 bg-slate-200/80" />}
                  </div>
                  <span
                    className={`lw-nums text-[11px] ${
                      isToday ? "font-bold text-rose-600" : "text-slate-400"
                    }`}
                  >
                    {isToday ? "今日" : b.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lw-card p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Clock className="h-4 w-4 text-rose-600" />
              <span>专注投入 Top 事项</span>
            </div>
            <span className="text-[11px] text-slate-400">按累计时长排序</span>
          </div>
          {(stats?.topTasks?.length ?? 0) === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              完成第 1 个番茄钟后将在此展示投入排行
            </div>
          ) : (
            <div className="space-y-2.5">
              {(stats?.topTasks ?? []).slice(0, 6).map((item) => {
                const maxTop = Math.max(1, stats?.topTasks?.[0]?.totalMins ?? 1);
                const barPct = Math.max(8, Math.round((item.totalMins / maxTop) * 100));
                return (
                  <div key={`${item.domain}-${item.title}`} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${domainBadgeClass(
                            item.domain,
                          )}`}
                        >
                          {domainLabel(item.domain)}
                        </span>
                        <span className="truncate font-medium text-slate-800" title={item.title}>
                          {item.title}
                        </span>
                      </div>
                      <span className="lw-nums shrink-0 font-mono text-[11px] font-semibold text-slate-600">
                        {formatMinsZh(item.totalMins)} · {item.count}🍅
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${
                          item.domain === "work"
                            ? "bg-blue-500"
                            : item.domain === "self_care"
                              ? "bg-violet-500"
                              : "bg-emerald-500"
                        }`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* 专注历史流水 */}
      <section className="lw-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <History className="h-4 w-4 text-slate-600" />
            <span>专注流水记录</span>
            <span className="lw-nums text-xs font-normal text-slate-400">
              ({filteredSessions.length} 条)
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
                onClick={() => setHistoryFilter(f.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                  historyFilter === f.id
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredSessions.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            暂无专注记录，点击上方「开始深度专注」或「补记专注」记录第一段心流时光
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredSessions.map((ses) => (
              <div
                key={ses.id}
                className="group flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <span className="lw-nums shrink-0 font-mono text-[11px] text-slate-500">
                    {ses.date} {hhmmFromIso(ses.startedAt)}~{hhmmFromIso(ses.endedAt)}
                  </span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${domainBadgeClass(
                      ses.domain,
                    )}`}
                  >
                    {domainLabel(ses.domain)}
                  </span>
                  <span className="truncate font-medium text-slate-900">{ses.title}</span>
                  {ses.taskCode && (
                    <Link
                      to={`/work/task/${encodeURIComponent(ses.taskCode)}`}
                      className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] text-indigo-700 hover:bg-indigo-100"
                    >
                      {ses.taskCode}
                    </Link>
                  )}
                  {ses.note && (
                    <span className="truncate text-[11px] text-slate-400">· {ses.note}</span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span className="lw-nums rounded-full bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-700">
                    🍅 {ses.actualMins} 分钟
                  </span>
                  <button
                    type="button"
                    aria-label="删除专注记录"
                    onClick={() => handleDeleteSession(ses.id, ses.title)}
                    className="rounded-lg p-1 text-slate-300 opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
                    title="删除记录"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
