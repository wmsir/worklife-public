import { useCallback, useEffect, useRef, useState } from "react";
import {
  Calculator,
  CheckCircle2,
  Clock,
  Coffee,
  Eye,
  Lock,
  ShieldAlert,
  Unlock,
} from "lucide-react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import { api } from "../lib/api";
import { formatStrictPolicySummary } from "../lib/breakSchedule";
import { detectClientPlatform } from "../lib/runtimePlatform";
import { useFocusStore } from "../store/runtimeStore";

const HEALTH_TIPS = [
  "远眺 20 英尺（6 米）外景物至少 20 秒，让睫状肌彻底放松。",
  "起身活动颈肩与腰背，转动手腕和脚踝，喝一杯温水。",
  "闭目深呼吸 5 次，吸气 4 秒、呼气 6 秒，缓解用眼与久坐疲劳。",
  "检查坐姿是否端正，屏幕顶部略低于眼睛水平线约 10°。",
];

function playBreakChime(kind: "start" | "done") {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = kind === "start" ? [523.25, 659.25] : [659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = ctx.currentTime + idx * 0.14;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.06, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.45);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1200);
  } catch {
    // Ignore blocked audio context
  }
}

interface MathChallenge {
  a: number;
  b: number;
  op: "+" | "-";
  answer: number;
}

function makeMathChallenge(): MathChallenge {
  const isAdd = Math.random() >= 0.4;
  if (isAdd) {
    const a = Math.floor(Math.random() * 38) + 12;
    const b = Math.floor(Math.random() * 38) + 11;
    return { a, b, op: "+", answer: a + b };
  }
  const a = Math.floor(Math.random() * 45) + 35;
  const b = Math.floor(Math.random() * 25) + 11;
  return { a, b, op: "-", answer: a - b };
}

export function BreakLockOverlay() {
  const breakActive = useFocusStore((s) => s.breakActive);
  if (!breakActive) return null;
  return <BreakLockScreen />;
}

function BreakLockScreen() {
  const {
    breakSecondsLeft,
    breakTotalSeconds,
    breakStrictMode,
    strictUnlockMode,
    strictHoldSeconds,
    strictBlockEsc,
    strictAllowSnooze,
    maxSnoozePerDay,
    snoozeMinutes,
    soundEnabled,
    autoExitOnFinish,
    customBreakMessage,
    breakLockEnabled,
    breakCompletedToday,
    breakSnoozedToday,
    breakReminderMins,
    tickBreak,
    finishBreak,
    snoozeBreak,
  } = useFocusStore(
    useShallow((s) => ({
      breakSecondsLeft: s.breakSecondsLeft,
      breakTotalSeconds: s.breakTotalSeconds,
      breakStrictMode: s.breakStrictMode,
      strictUnlockMode: s.strictUnlockMode,
      strictHoldSeconds: s.strictHoldSeconds,
      strictBlockEsc: s.strictBlockEsc,
      strictAllowSnooze: s.strictAllowSnooze,
      maxSnoozePerDay: s.maxSnoozePerDay,
      snoozeMinutes: s.snoozeMinutes,
      soundEnabled: s.soundEnabled,
      autoExitOnFinish: s.autoExitOnFinish,
      customBreakMessage: s.customBreakMessage,
      breakLockEnabled: s.breakLockEnabled,
      breakCompletedToday: s.breakCompletedToday,
      breakSnoozedToday: s.breakSnoozedToday,
      breakReminderMins: s.breakReminderMins,
      tickBreak: s.tickBreak,
      finishBreak: s.finishBreak,
      snoozeBreak: s.snoozeBreak,
    })),
  );

  const [clockStr, setClockStr] = useState(() =>
    new Date().toLocaleTimeString("zh-CN", { hour12: false }),
  );
  const [holdPct, setHoldPct] = useState(0);
  const [holdRemainSec, setHoldRemainSec] = useState(strictHoldSeconds);
  const [mathOpen, setMathOpen] = useState(false);
  const [mathChallenge, setMathChallenge] = useState<MathChallenge | null>(null);
  const [mathAnswerInput, setMathAnswerInput] = useState("");
  const [mathError, setMathError] = useState("");
  const holdTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const autoExitTimerRef = useRef<number | null>(null);
  const exitRequestedRef = useRef(false);

  const exitLockWindowOnce = useCallback(async () => {
    if (exitRequestedRef.current) return;
    exitRequestedRef.current = true;
    if (breakLockEnabled) {
      await api.exitBreakLockWindow().catch(() => {});
    }
  }, [breakLockEnabled]);

  const handleFinishBreak = useCallback(
    (completed: boolean, infoToast?: string) => {
      void exitLockWindowOnce().finally(() => {
        finishBreak(completed);
        if (infoToast) {
          toast.info(infoToast);
        }
      });
    },
    [exitLockWindowOnce, finishBreak],
  );

  const stopHoldUnlock = () => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldPct(0);
    setHoldRemainSec(strictHoldSeconds);
  };

  useEffect(() => {
    exitRequestedRef.current = false;
    if (breakLockEnabled) {
      api.enterBreakLockWindow().catch(() => {});
    }
    if (soundEnabled) {
      playBreakChime("start");
    }

    const tickId = window.setInterval(() => {
      setClockStr(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
      const finished = tickBreak();
      if (finished) {
        const st = useFocusStore.getState();
        if (st.soundEnabled) {
          playBreakChime("done");
        }
        if (st.autoExitOnFinish) {
          autoExitTimerRef.current = window.setTimeout(() => {
            void exitLockWindowOnce().finally(() => {
              useFocusStore.getState().finishBreak(true);
              toast.success("休息结束，已自动恢复工作并重新计时");
            });
          }, 800);
        }
      }
    }, 1000);

    return () => {
      window.clearInterval(tickId);
      if (holdTimerRef.current !== null) {
        window.clearInterval(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      if (autoExitTimerRef.current !== null) {
        window.clearTimeout(autoExitTimerRef.current);
        autoExitTimerRef.current = null;
      }
      if (!exitRequestedRef.current && breakLockEnabled) {
        exitRequestedRef.current = true;
        api.exitBreakLockWindow().catch(() => {});
      }
    };
  }, [breakLockEnabled, soundEnabled, tickBreak, exitLockWindowOnce]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (breakSecondsLeft <= 0) {
          handleFinishBreak(true);
        } else if (breakStrictMode && strictBlockEsc) {
          e.preventDefault();
          e.stopPropagation();
        } else {
          handleFinishBreak(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [breakSecondsLeft, breakStrictMode, strictBlockEsc, handleFinishBreak]);

  const isFinished = breakSecondsLeft <= 0;
  const total = Math.max(1, breakTotalSeconds);
  const elapsed = Math.max(0, total - breakSecondsLeft);
  const progress = Math.min(1, elapsed / total);
  const mins = String(Math.floor(breakSecondsLeft / 60)).padStart(2, "0");
  const secs = String(breakSecondsLeft % 60).padStart(2, "0");
  const tip =
    customBreakMessage.trim() || HEALTH_TIPS[Math.floor(elapsed / 20) % HEALTH_TIPS.length];

  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const safeHoldSeconds = Math.max(1, Math.min(30, strictHoldSeconds));
  const holdDurationMs = safeHoldSeconds * 1000;
  const canSnoozeByQuota = maxSnoozePerDay === 0 || breakSnoozedToday < maxSnoozePerDay;
  const remainingSnoozeQuota =
    maxSnoozePerDay > 0 ? Math.max(0, maxSnoozePerDay - breakSnoozedToday) : null;
  const showSnoozeBtn = (!breakStrictMode || strictAllowSnooze) && canSnoozeByQuota;

  const startHoldUnlock = () => {
    if (holdTimerRef.current !== null) return;
    holdStartRef.current = Date.now();
    setHoldPct(2);
    setHoldRemainSec(safeHoldSeconds);
    holdTimerRef.current = window.setInterval(() => {
      const elapsedMs = Date.now() - holdStartRef.current;
      const pct = Math.min(100, Math.round((elapsedMs / holdDurationMs) * 100));
      const rem = Math.max(0, Math.ceil((holdDurationMs - elapsedMs) / 1000));
      setHoldPct(pct);
      setHoldRemainSec(rem);
      if (elapsedMs >= holdDurationMs) {
        stopHoldUnlock();
        handleFinishBreak(false, "已紧急跳过本次休息，工作计时器已重置");
      }
    }, 40);
  };

  const handleOpenMathUnlock = () => {
    setMathChallenge(makeMathChallenge());
    setMathAnswerInput("");
    setMathError("");
    setMathOpen(true);
  };

  const handleSubmitMathUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mathChallenge) return;
    const parsed = Number.parseInt(mathAnswerInput.trim(), 10);
    if (parsed === mathChallenge.answer) {
      setMathOpen(false);
      handleFinishBreak(false, "算术验证通过，已跳过本次休息并重置计时");
    } else {
      setMathError("结果不正确，已刷新题目，请重新计算");
      setMathChallenge(makeMathChallenge());
      setMathAnswerInput("");
    }
  };

  const handleSnoozeClick = () => {
    const st = useFocusStore.getState();
    const canSnooze = st.maxSnoozePerDay === 0 || st.breakSnoozedToday < st.maxSnoozePerDay;
    if (!canSnooze) {
      toast.warning(`今日推迟次数已达上限（${maxSnoozePerDay} 次），请完成本次休息`);
      return;
    }
    void exitLockWindowOnce().finally(() => {
      const ok = snoozeBreak(snoozeMinutes, true);
      if (ok) {
        toast.info(`已推迟 ${snoozeMinutes} 分钟后再次提醒休息`);
      } else {
        toast.warning(`今日推迟次数已达上限（${maxSnoozePerDay} 次），请完成本次休息`);
      }
    });
  };

  const handleLockOs = async () => {
    try {
      await api.lockWindowsWorkstation();
    } catch (err) {
      toast.error(`系统锁屏失败: ${String(err)}`);
    }
  };

  const policySummary = formatStrictPolicySummary({
    breakStrictMode,
    strictUnlockMode,
    strictHoldSeconds: safeHoldSeconds,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="强制定时休息锁屏"
      className="fixed inset-0 z-[9999] flex flex-col justify-between bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 p-8 text-slate-100 select-none"
    >
      {/* 顶栏状态 */}
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-2 rounded-full border border-teal-400/30 bg-teal-500/15 px-4 py-1.5 text-xs font-medium text-teal-200">
          <Eye className="h-4 w-4 text-teal-300" />
          <span>
            定时休息护眼锁屏 · 每 {breakReminderMins || 45} 分钟 · {policySummary}
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-300">
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
            今日已完成休息 <strong className="text-emerald-300">{breakCompletedToday}</strong> 次
          </span>
          {maxSnoozePerDay > 0 && (
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
              今日已推迟 <strong className="text-amber-300">{breakSnoozedToday}</strong>/
              {maxSnoozePerDay} 次
            </span>
          )}
          <span className="lw-nums font-mono text-sm font-semibold text-slate-200">
            {clockStr}
          </span>
        </div>
      </div>

      {/* 居中倒计时圆环 */}
      <div className="mx-auto flex max-w-xl flex-col items-center text-center">
        <div className="relative flex h-60 w-60 items-center justify-center">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 240 240">
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.1)"
              strokeWidth="10"
            />
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke={isFinished ? "#34d399" : "#2dd4bf"}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-[stroke-dashoffset] duration-700 ease-linear"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {isFinished ? (
              <>
                <CheckCircle2 className="mb-2 h-10 w-10 text-emerald-400" />
                <span className="text-lg font-semibold text-emerald-300">休息完成</span>
              </>
            ) : (
              <>
                <span className="text-xs tracking-widest text-teal-300/90 uppercase">
                  REST BREAK
                </span>
                <span className="lw-nums mt-1 font-mono text-5xl font-bold tracking-tight text-white">
                  {mins}:{secs}
                </span>
              </>
            )}
          </div>
        </div>

        <h1 className="mt-6 text-2xl font-bold tracking-tight text-white">
          {isFinished
            ? "本次护眼休息已结束，精神满满继续工作！"
            : "连续工作时间已到，请离开屏幕休息片刻"}
        </h1>
        <p className="mt-3 max-w-md rounded-2xl border border-white/10 bg-white/5 px-5 py-3 text-sm leading-relaxed text-slate-300">
          <Coffee className="mr-1.5 inline h-4 w-4 text-teal-300" />
          {tip}
        </p>

        {/* 算术验证紧急解锁弹窗面板 */}
        {!isFinished && mathOpen && mathChallenge && (
          <form
            onSubmit={handleSubmitMathUnlock}
            className="mt-4 w-full max-w-sm rounded-2xl border border-rose-400/35 bg-slate-900/90 p-4 text-left shadow-2xl"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-rose-200">
              <span className="inline-flex items-center gap-1.5">
                <Calculator className="h-3.5 w-3.5 text-rose-300" />
                <span>算术验证紧急解锁</span>
              </span>
              <button
                type="button"
                onClick={() => setMathOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                取消
              </button>
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <span className="lw-nums rounded-xl bg-white/10 px-3 py-2 font-mono text-base font-bold text-white">
                {mathChallenge.a} {mathChallenge.op} {mathChallenge.b} = ?
              </span>
              <input
                type="number"
                autoFocus
                value={mathAnswerInput}
                onChange={(e) => setMathAnswerInput(e.target.value)}
                placeholder="答案"
                className="w-24 rounded-xl border border-white/20 bg-slate-950 px-3 py-2 font-mono text-sm text-white focus:border-rose-400 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-400"
              >
                确认
              </button>
            </div>
            {mathError && <p className="mt-2 text-[11px] text-rose-300">{mathError}</p>}
          </form>
        )}
      </div>

      {/* 底部操作区 */}
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-center gap-3">
        {isFinished ? (
          <button
            type="button"
            onClick={() => handleFinishBreak(true)}
            className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 px-8 py-3.5 text-sm font-semibold text-slate-950 shadow-lg transition hover:bg-emerald-400"
          >
            <Unlock className="h-4 w-4" />
            <span>
              {autoExitOnFinish
                ? "休息完成，即将自动恢复工作（点击立即退出）"
                : "结束休息，恢复工作（重新计时）"}
            </span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void handleLockOs()}
              className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-5 py-2.5 text-xs font-medium text-slate-100 transition hover:bg-white/20"
            >
              <Lock className="h-3.5 w-3.5 text-teal-300" />
              <span>
                {detectClientPlatform().os === "windows" ? "锁定 Windows 电脑" : "锁定电脑屏幕"}
              </span>
            </button>

            {showSnoozeBtn && (
              <button
                type="button"
                onClick={handleSnoozeClick}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-400/35 bg-amber-500/15 px-5 py-2.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/25"
              >
                <Clock className="h-3.5 w-3.5 text-amber-300" />
                <span>
                  推迟 {snoozeMinutes} 分钟
                  {remainingSnoozeQuota !== null ? `（剩 ${remainingSnoozeQuota} 次）` : ""}
                </span>
              </button>
            )}

            {breakStrictMode ? (
              strictUnlockMode === "none" ? (
                <div className="inline-flex items-center gap-1.5 rounded-2xl border border-teal-400/30 bg-teal-500/10 px-5 py-2.5 text-xs font-medium text-teal-200">
                  <ShieldAlert className="h-3.5 w-3.5 text-teal-300" />
                  <span>纯强制护眼模式 · 倒计时结束前不可跳过</span>
                </div>
              ) : strictUnlockMode === "math" ? (
                <button
                  type="button"
                  onClick={handleOpenMathUnlock}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-rose-400/35 bg-rose-500/15 px-6 py-2.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25"
                >
                  <Calculator className="h-3.5 w-3.5 text-rose-300" />
                  <span>紧急有事？算术验证解锁</span>
                </button>
              ) : (
                <button
                  type="button"
                  onPointerDown={startHoldUnlock}
                  onPointerUp={stopHoldUnlock}
                  onPointerLeave={stopHoldUnlock}
                  onPointerCancel={stopHoldUnlock}
                  className="relative overflow-hidden rounded-2xl border border-rose-400/35 bg-rose-500/15 px-6 py-2.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25"
                  title={`强制模式下需持续按住 ${safeHoldSeconds} 秒才能紧急跳过`}
                >
                  <span
                    className="absolute inset-y-0 left-0 bg-rose-500/45 transition-[width] duration-75"
                    style={{ width: `${holdPct}%` }}
                  />
                  <span className="relative inline-flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-rose-300" />
                    <span>
                      {holdPct > 0
                        ? `正在解锁 (${holdRemainSec}s · ${holdPct}%)…`
                        : `紧急有事？长按 ${safeHoldSeconds} 秒解锁`}
                    </span>
                  </span>
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={() => handleFinishBreak(false)}
                className="rounded-2xl border border-white/15 bg-white/10 px-5 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-white/20"
              >
                提前结束休息
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
