import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
  ArrowUpRight,
  Check,
  Clock,
  Coffee,
  Lock,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Timer,
} from "lucide-react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import { isPersonalOnlyMode } from "../core/pluginRegistry";
import {
  type StrictUnlockMode,
  evaluateWorkSchedule,
  formatStrictPolicySummary,
  formatWorkDaysSummary,
} from "../lib/breakSchedule";
import type { FocusDomain } from "../lib/types";
import { useAppStore } from "../store/appStore";
import { useFocusStore } from "../store/runtimeStore";

function playFocusBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // Ignore audio context blocked errors
  }
}

function formatMmSs(totalSecs: number): string {
  const safe = Math.max(0, Math.floor(totalSecs));
  const m = String(Math.floor(safe / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${m}:${s}`;
}

const FOCUS_PRESETS = [
  { mins: 25, label: "25 分钟", desc: "深度专注" },
  { mins: 45, label: "45 分钟", desc: "编码冲刺" },
  { mins: 15, label: "15 分钟", desc: "快速处理" },
  { mins: 5, label: "5 分钟", desc: "护眼休息" },
] as const;

export function FocusTimerPill() {
  const navigate = useNavigate();
  const {
    focusTitle,
    focusMode,
    focusSecondsLeft,
    focusRunning,
    pomoAutoBreak,
    breakReminderMins,
    breakDurationMins,
    breakLockEnabled,
    breakStrictMode,
    strictUnlockMode,
    strictHoldSeconds,
    preWarnSeconds,
    workScheduleEnabled,
    workStartTime,
    workEndTime,
    lunchBreakEnabled,
    lunchStartTime,
    lunchEndTime,
    workDays,
    breakNextDueAt,
    breakPaused,
    breakPausedRemainMs,
    breakActive,
    startFocus,
    pauseFocus,
    resumeFocus,
    stopFocus,
    tickFocus,
    completeAndRecordFocus,
    setBreakConfig,
    toggleBreakPaused,
    resetBreakTimer,
    triggerBreakNow,
  } = useFocusStore(
    useShallow((s) => ({
      focusTitle: s.focusTitle,
      focusMode: s.focusMode,
      focusSecondsLeft: s.focusSecondsLeft,
      focusRunning: s.focusRunning,
      pomoAutoBreak: s.pomoAutoBreak,
      breakReminderMins: s.breakReminderMins,
      breakDurationMins: s.breakDurationMins,
      breakLockEnabled: s.breakLockEnabled,
      breakStrictMode: s.breakStrictMode,
      strictUnlockMode: s.strictUnlockMode,
      strictHoldSeconds: s.strictHoldSeconds,
      preWarnSeconds: s.preWarnSeconds,
      workScheduleEnabled: s.workScheduleEnabled,
      workStartTime: s.workStartTime,
      workEndTime: s.workEndTime,
      lunchBreakEnabled: s.lunchBreakEnabled,
      lunchStartTime: s.lunchStartTime,
      lunchEndTime: s.lunchEndTime,
      workDays: s.workDays,
      breakNextDueAt: s.breakNextDueAt,
      breakPaused: s.breakPaused,
      breakPausedRemainMs: s.breakPausedRemainMs,
      breakActive: s.breakActive,
      startFocus: s.startFocus,
      pauseFocus: s.pauseFocus,
      resumeFocus: s.resumeFocus,
      stopFocus: s.stopFocus,
      tickFocus: s.tickFocus,
      completeAndRecordFocus: s.completeAndRecordFocus,
      setBreakConfig: s.setBreakConfig,
      toggleBreakPaused: s.toggleBreakPaused,
      resetBreakTimer: s.resetBreakTimer,
      triggerBreakNow: s.triggerBreakNow,
    })),
  );
  const { incrementTodoPomodoro, activeWorkspace } = useAppStore(
    useShallow((s) => ({
      incrementTodoPomodoro: s.incrementTodoPomodoro,
      activeWorkspace: s.activeWorkspace,
    })),
  );
  const personalMode = isPersonalOnlyMode(activeWorkspace);

  const [menuOpen, setMenuOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({
    top: 58,
    left: 16,
  });
  const [customTitle, setCustomTitle] = useState("");
  const [quickDomain, setQuickDomain] = useState<FocusDomain>(() =>
    personalMode ? "life" : "work",
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const boxRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const warnedDueAtRef = useRef<number | null>(null);
  const wasOutOfScheduleRef = useRef<boolean>(false);

  const computePopoverPos = useCallback(() => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return { top: 58, left: 16 };
    const panelWidth = Math.min(356, Math.max(280, window.innerWidth - 16));
    const left = Math.max(8, Math.min(rect.right - panelWidth, window.innerWidth - panelWidth - 8));
    const top = Math.min(rect.bottom + 8, Math.max(8, window.innerHeight - 120));
    return { top, left };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (boxRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const onViewportChange = () => {
      setPopoverPos(computePopoverPos());
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onViewportChange);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [menuOpen, computePopoverPos]);

  // 1-second timer only active while a Pomodoro countdown is running
  useEffect(() => {
    if (!focusRunning) return;
    const timer = window.setInterval(() => {
      const done = tickFocus();
      if (done) {
        playFocusBeep();
        const st = useFocusStore.getState();
        const wsId = useAppStore.getState().activeWorkspace?.id ?? null;
        void st
          .completeAndRecordFocus({
            completed: true,
            workspaceId: wsId,
            onTodoIncrement: incrementTodoPomodoro,
          })
          .then((res) => {
            if (res.mode === "focus") {
              toast.success(`🍅 完成专注（${res.actualMins} 分钟）：${res.title}`, {
                duration: 8000,
                ...(!st.pomoAutoBreak && res.nextBreakMode && res.nextBreakMins
                  ? {
                      action: {
                        label: `开始${res.nextBreakMode === "long_break" ? "长休" : "短休"} (${res.nextBreakMins}分)`,
                        onClick: () => {
                          useFocusStore.getState().startFocus(
                            null,
                            res.nextBreakMode === "long_break" ? "长休放松" : "短休护眼",
                            res.nextBreakMins,
                            { mode: res.nextBreakMode, domain: "self_care" },
                          );
                        },
                      },
                    }
                  : {}),
              });
            } else {
              toast.success("☕ 番茄休息结束，可以进入下一轮专注啦！");
            }
          });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [focusRunning, tickFocus, incrementTodoPomodoro]);

  // Break-lock scheduler: respects configured working hours + lunch break + configurable pre-warning
  useEffect(() => {
    if (breakReminderMins <= 0 || breakPaused || breakActive) return;

    const timer = window.setInterval(() => {
      const st = useFocusStore.getState();
      if (st.breakReminderMins <= 0 || st.breakPaused || st.breakActive) return;
      const now = Date.now();
      setNowMs(now);

      const sched = evaluateWorkSchedule(st, new Date(now));
      if (!sched.active) {
        warnedDueAtRef.current = null;
        wasOutOfScheduleRef.current = true;
        return;
      }
      if (wasOutOfScheduleRef.current) {
        wasOutOfScheduleRef.current = false;
        warnedDueAtRef.current = null;
        st.resetBreakTimer();
        return;
      }

      const dueAt = st.breakNextDueAt;
      if (!dueAt) return;
      const remainMs = dueAt - now;
      const preWarnMs = Math.max(0, st.preWarnSeconds) * 1000;

      if (
        preWarnMs > 0 &&
        remainMs > 0 &&
        remainMs <= preWarnMs &&
        st.breakReminderMins * 60 > st.preWarnSeconds &&
        warnedDueAtRef.current !== dueAt
      ) {
        warnedDueAtRef.current = dueAt;
        const canSnooze = st.maxSnoozePerDay === 0 || st.breakSnoozedToday < st.maxSnoozePerDay;
        const warnLabel =
          st.preWarnSeconds >= 60 && st.preWarnSeconds % 60 === 0
            ? `${st.preWarnSeconds / 60} 分钟`
            : `${st.preWarnSeconds} 秒`;
        toast.warning(
          st.breakLockEnabled
            ? `⏳ ${warnLabel}后将进入全屏休息锁屏，请及时保存当前操作`
            : `⏳ 再过 ${warnLabel}将提醒休息`,
          {
            duration: 12000,
            ...(canSnooze
              ? {
                  action: {
                    label: `推迟 ${st.snoozeMinutes} 分钟`,
                    onClick: () => {
                      const cur = useFocusStore.getState();
                      const ok = cur.snoozeBreak(cur.snoozeMinutes, true);
                      if (ok) {
                        toast.info(`已顺延 ${cur.snoozeMinutes} 分钟后提醒休息`);
                      } else {
                        toast.warning(`今日推迟次数已达上限（${cur.maxSnoozePerDay} 次）`);
                      }
                    },
                  },
                }
              : {}),
          },
        );
      }

      if (remainMs <= 0) {
        warnedDueAtRef.current = null;
        if (st.breakLockEnabled) {
          st.triggerBreakNow();
        } else {
          st.resetBreakTimer();
          toast.info(`👀 已连续工作 ${st.breakReminderMins} 分钟，起来喝口水、远眺放松吧`, {
            duration: 10000,
            action: {
              label: `休息 ${st.breakDurationMins} 分钟`,
              onClick: () => {
                useFocusStore.getState().triggerBreakNow();
              },
            },
          });
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [breakReminderMins, breakPaused, breakActive]);

  const scheduleStatus = evaluateWorkSchedule(
    {
      workScheduleEnabled,
      workStartTime,
      workEndTime,
      lunchBreakEnabled,
      lunchStartTime,
      lunchEndTime,
      workDays,
    },
    new Date(nowMs),
  );

  const remainMs =
    breakReminderMins <= 0
      ? 0
      : breakPaused
        ? breakPausedRemainMs
        : !scheduleStatus.active
          ? breakReminderMins * 60_000
          : Math.max(0, (breakNextDueAt ?? nowMs) - nowMs);
  const remainSecs = Math.ceil(remainMs / 1000);
  const remainMinsBadge = Math.max(1, Math.ceil(remainSecs / 60));
  const isAlmostDue =
    breakReminderMins > 0 &&
    !breakPaused &&
    scheduleStatus.active &&
    preWarnSeconds > 0 &&
    remainSecs <= preWarnSeconds;

  if (focusTitle || focusSecondsLeft > 0) {
    const isBreak = focusMode !== "focus";
    return (
      <div
        className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs ${
          isBreak
            ? "border-emerald-200 bg-emerald-50/80"
            : "border-rose-200 bg-rose-50/80"
        }`}
      >
        <button
          type="button"
          onClick={() => navigate("/focus")}
          className="inline-flex items-center gap-1.5 hover:opacity-80"
          title="打开番茄专注工作室"
        >
          <span>{isBreak ? "☕" : "🍅"}</span>
          <span
            className={`lw-nums font-mono font-semibold ${
              isBreak ? "text-emerald-700" : "text-rose-700"
            }`}
          >
            {String(Math.floor(focusSecondsLeft / 60)).padStart(2, "0")}:
            {String(focusSecondsLeft % 60).padStart(2, "0")}
          </span>
          <span
            className={`max-w-28 truncate @[1040px]:max-w-36 ${
              isBreak ? "text-emerald-900" : "text-rose-900"
            }`}
            title={focusTitle}
          >
            {focusTitle}
          </span>
        </button>
        <button
          type="button"
          aria-label={focusRunning ? "暂停专注" : "继续专注"}
          onClick={() => (focusRunning ? pauseFocus() : resumeFocus())}
          className={`rounded p-0.5 ${
            isBreak ? "text-emerald-700 hover:bg-emerald-100" : "text-rose-700 hover:bg-rose-100"
          }`}
          title={focusRunning ? "暂停" : "继续"}
        >
          {focusRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={async () => {
            const res = await completeAndRecordFocus({
              completed: true,
              workspaceId: activeWorkspace?.id ?? null,
              onTodoIncrement: incrementTodoPomodoro,
            });
            if (res.mode === "focus") {
              toast.success(
                `已记录 ${res.actualMins} 分钟专注 🍅${pomoAutoBreak ? "，自动进入休息" : ""}`,
              );
            } else {
              toast.success("已结束休息");
            }
          }}
          className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-emerald-700"
          title={isBreak ? "结束休息" : "提前完成并记录到今日时间轴"}
        >
          <Check className="h-2.5 w-2.5" />
          <span>完成</span>
        </button>
        <button
          type="button"
          aria-label="结束专注计时"
          onClick={stopFocus}
          className="rounded p-0.5 text-slate-500 hover:bg-rose-100 hover:text-rose-700"
          title="取消（不记录）"
        >
          <Square className="h-3 w-3" />
        </button>
      </div>
    );
  }

  return (
    <div ref={boxRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          setNowMs(Date.now());
          if (!menuOpen) {
            setPopoverPos(computePopoverPos());
          }
          setMenuOpen((o) => !o);
        }}
        title={
          breakReminderMins > 0
            ? !scheduleStatus.active
              ? `${scheduleStatus.label}：${scheduleStatus.detail}（点击配置工作时间或立即预览）`
              : `定时${breakLockEnabled ? "强制休息锁屏" : "护眼提醒"}：每 ${breakReminderMins} 分钟（${
                  breakPaused ? "已暂停" : `剩余 ${formatMmSs(remainSecs)}`
                } · ${formatStrictPolicySummary({
                  breakStrictMode,
                  strictUnlockMode,
                  strictHoldSeconds,
                })}）`
            : "开启专注番茄钟 / 设置定时休息锁屏"
        }
        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors ${
          breakReminderMins <= 0
            ? "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            : !scheduleStatus.active
              ? "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
              : isAlmostDue
                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                : breakPaused
                  ? "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                  : "border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100/70"
        }`}
      >
        <Timer
          className={`h-3.5 w-3.5 shrink-0 ${
            breakReminderMins > 0 && !breakPaused && scheduleStatus.active
              ? "text-emerald-600"
              : "text-slate-400"
          }`}
          aria-hidden="true"
        />
        <span className="hidden @[1040px]:inline">专注</span>
        {breakReminderMins > 0 && (
          <span
            className={`lw-nums rounded px-1 py-0 text-[10px] font-semibold ${
              !scheduleStatus.active
                ? "bg-slate-200/80 text-slate-600"
                : isAlmostDue
                  ? "bg-amber-200/80 text-amber-900"
                  : breakPaused
                    ? "bg-slate-200 text-slate-600"
                    : "bg-emerald-100 text-emerald-700"
            }`}
          >
            {!scheduleStatus.active
              ? scheduleStatus.shortBadge
              : breakPaused
                ? "暂停"
                : `${remainMinsBadge}m`}
          </span>
        )}
      </button>

      {menuOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            style={{ top: popoverPos.top, left: popoverPos.left }}
            className="lw-popover-panel fixed z-40 max-h-[calc(100vh-76px)] w-[356px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xl"
          >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-900">快速开启专注计时</div>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                navigate("/focus");
              }}
              className="inline-flex items-center gap-0.5 rounded-lg bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
            >
              <span>专注工作室</span>
              <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
          <div className="mt-2 flex items-center gap-1">
            {(
              [
                ...(personalMode ? [] : [{ key: "work" as const, label: "工作" }]),
                { key: "life" as const, label: "生活" },
                { key: "self_care" as const, label: "自我修整" },
              ] as const
            ).map((d) => {
              const effDomain: FocusDomain =
                personalMode && quickDomain === "work" ? "life" : quickDomain;
              const active = effDomain === d.key;
              return (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => setQuickDomain(d.key)}
                  className={`rounded-lg px-2 py-0.5 text-[11px] font-medium transition ${
                    active
                      ? d.key === "work"
                        ? "bg-blue-600 text-white"
                        : d.key === "life"
                          ? "bg-emerald-600 text-white"
                          : "bg-violet-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="专注事项（可选，如：代码评审 / 阅读）"
            className="mt-2 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {FOCUS_PRESETS.map((p) => (
              <button
                key={p.mins}
                type="button"
                onClick={() => {
                  const effDomain: FocusDomain =
                    p.mins === 5
                      ? "self_care"
                      : personalMode && quickDomain === "work"
                        ? "life"
                        : quickDomain;
                  startFocus(null, customTitle.trim() || p.desc, p.mins, {
                    domain: effDomain,
                    mode: p.mins === 5 ? "short_break" : "focus",
                  });
                  setCustomTitle("");
                  setMenuOpen(false);
                }}
                className="flex items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 text-left text-[11px] transition hover:border-blue-300 hover:bg-blue-50"
              >
                <span className="font-semibold text-slate-800">{p.label}</span>
                <span className="text-slate-500">{p.desc}</span>
              </button>
            ))}
          </div>

          <div className="mt-3 border-t border-slate-100 pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-800">
                <Coffee className="h-3.5 w-3.5 text-emerald-600" />
                <span>强制定时休息锁屏</span>
              </div>
              {breakReminderMins > 0 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setNowMs(Date.now());
                      toggleBreakPaused();
                    }}
                    title={breakPaused ? "继续倒计时" : "暂停倒计时"}
                    className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                  >
                    {breakPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNowMs(Date.now());
                      resetBreakTimer();
                      toast.info(`已重置为 ${breakReminderMins} 分钟后提醒休息`);
                    }}
                    title="重新开始计时"
                    className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            {breakReminderMins > 0 && (
              <div
                className={`lw-nums mt-1.5 flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] ${
                  !scheduleStatus.active
                    ? "bg-amber-50 text-amber-800"
                    : "bg-slate-50 text-slate-600"
                }`}
              >
                <span>
                  {!scheduleStatus.active
                    ? scheduleStatus.label
                    : breakPaused
                      ? "计时已暂停"
                      : "距下次休息锁屏"}
                </span>
                <span className="font-mono font-semibold text-emerald-700">
                  {!scheduleStatus.active ? `${workStartTime}~${workEndTime}` : formatMmSs(remainSecs)}
                </span>
              </div>
            )}

            <div className="mt-2 grid grid-cols-4 gap-1">
              {[0, 30, 45, 60].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setNowMs(Date.now());
                    setBreakConfig({ breakReminderMins: m });
                    toast.success(
                      m === 0 ? "已关闭定时休息锁屏" : `已设置每 ${m} 分钟自动提示休息`,
                    );
                  }}
                  className={`rounded-lg py-1 text-[11px] font-medium transition ${
                    breakReminderMins === m
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {m === 0 ? "关闭" : `${m}分`}
                </button>
              ))}
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-slate-600">
              <label className="flex items-center justify-between gap-1 rounded-lg border border-slate-200/80 px-2 py-1">
                <span>工作间隔(分)</span>
                <input
                  type="number"
                  min={0}
                  max={240}
                  value={breakReminderMins}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      setNowMs(Date.now());
                      setBreakConfig({ breakReminderMins: val });
                    }
                  }}
                  className="w-12 rounded border border-slate-200 px-1 py-0.5 text-right font-mono text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </label>
              <label className="flex items-center justify-between gap-1 rounded-lg border border-slate-200/80 px-2 py-1">
                <span>休息时长(分)</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={breakDurationMins}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val > 0) {
                      setBreakConfig({ breakDurationMins: val });
                    }
                  }}
                  className="w-12 rounded border border-slate-200 px-1 py-0.5 text-right font-mono text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </label>
            </div>

            {/* 生效工作时间快配 */}
            <div className="mt-2.5 space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2 text-[11px] text-slate-600">
              <div className="flex items-center justify-between gap-1">
                <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={workScheduleEnabled}
                    onChange={(e) => setBreakConfig({ workScheduleEnabled: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <Clock className="h-3 w-3 text-blue-600" />
                  <span>仅在工作时间生效</span>
                </label>
                <span className="text-[10px] text-slate-400">
                  {formatWorkDaysSummary(workDays).replace("（周一至周五）", "")}
                </span>
              </div>
              {workScheduleEnabled && (
                <>
                  <div className="flex items-center gap-1.5">
                    <span className="shrink-0 text-[10px] text-slate-500">工作</span>
                    <input
                      type="time"
                      value={workStartTime}
                      onChange={(e) => {
                        if (e.target.value) setBreakConfig({ workStartTime: e.target.value });
                      }}
                      className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800"
                    />
                    <span className="text-slate-400">~</span>
                    <input
                      type="time"
                      value={workEndTime}
                      onChange={(e) => {
                        if (e.target.value) setBreakConfig({ workEndTime: e.target.value });
                      }}
                      className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="flex shrink-0 cursor-pointer items-center gap-1 text-[10px] text-slate-500">
                      <input
                        type="checkbox"
                        checked={lunchBreakEnabled}
                        onChange={(e) => setBreakConfig({ lunchBreakEnabled: e.target.checked })}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span>午休</span>
                    </label>
                    <input
                      type="time"
                      disabled={!lunchBreakEnabled}
                      value={lunchStartTime}
                      onChange={(e) => {
                        if (e.target.value) setBreakConfig({ lunchStartTime: e.target.value });
                      }}
                      className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800 disabled:opacity-50"
                    />
                    <span className="text-slate-400">~</span>
                    <input
                      type="time"
                      disabled={!lunchBreakEnabled}
                      value={lunchEndTime}
                      onChange={(e) => {
                        if (e.target.value) setBreakConfig({ lunchEndTime: e.target.value });
                      }}
                      className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800 disabled:opacity-50"
                    />
                  </div>
                </>
              )}
            </div>

            {/* 强制模式与解锁策略快配 */}
            <div className="mt-2 space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2 text-[11px] text-slate-600">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={breakLockEnabled}
                  onChange={(e) => setBreakConfig({ breakLockEnabled: e.target.checked })}
                  className="rounded border-slate-300 text-emerald-600"
                />
                <Lock className="h-3 w-3 text-teal-600" />
                <span>到期自动置顶全屏锁屏</span>
              </label>

              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={breakStrictMode}
                  onChange={(e) => setBreakConfig({ breakStrictMode: e.target.checked })}
                  className="rounded border-slate-300 text-rose-600"
                />
                <ShieldAlert className="h-3 w-3 text-rose-500" />
                <span>
                  {formatStrictPolicySummary({
                    breakStrictMode,
                    strictUnlockMode,
                    strictHoldSeconds,
                  })}
                </span>
              </label>

              {breakStrictMode && (
                <div className="flex items-center gap-1.5 pt-0.5">
                  <select
                    value={strictUnlockMode}
                    onChange={(e) =>
                      setBreakConfig({ strictUnlockMode: e.target.value as StrictUnlockMode })
                    }
                    className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-700 focus:border-rose-400 focus:outline-none"
                  >
                    <option value="hold">长按跳过</option>
                    <option value="math">算术验证跳过</option>
                    <option value="none">纯强制不可跳过</option>
                  </select>
                  {strictUnlockMode === "hold" && (
                    <label className="flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5">
                      <span className="text-[10px] text-slate-500">长按</span>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={strictHoldSeconds}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val) && val > 0) {
                            setBreakConfig({ strictHoldSeconds: val });
                          }
                        }}
                        className="w-10 text-right font-mono text-[11px] text-slate-800 focus:outline-none"
                      />
                      <span className="text-[10px] text-slate-500">秒</span>
                    </label>
                  )}
                </div>
              )}
            </div>

            <div className="mt-2.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  triggerBreakNow();
                }}
                className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-teal-600 py-1.5 text-[11px] font-medium text-white transition hover:bg-teal-700"
              >
                <Lock className="h-3 w-3" />
                <span>立即预览锁屏</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigate("/settings?section=break-lock");
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
                title="前往系统设置配置完整工作时间、星期、预警、推迟配额与解锁策略"
              >
                <SlidersHorizontal className="h-3 w-3 text-slate-500" />
                <span>完整设置</span>
              </button>
            </div>
          </div>
        </div>,
          document.body,
        )}
    </div>
  );
}
