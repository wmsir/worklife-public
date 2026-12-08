export type StrictUnlockMode = "hold" | "math" | "none";

export interface BreakLockConfig {
  breakReminderMins: number;
  breakDurationMins: number;
  breakLockEnabled: boolean;
  breakStrictMode: boolean;
  strictUnlockMode: StrictUnlockMode;
  strictHoldSeconds: number;
  strictBlockEsc: boolean;
  strictAllowSnooze: boolean;
  maxSnoozePerDay: number;
  snoozeMinutes: number;
  preWarnSeconds: number;
  soundEnabled: boolean;
  autoExitOnFinish: boolean;
  customBreakMessage: string;
  workScheduleEnabled: boolean;
  workStartTime: string;
  workEndTime: string;
  lunchBreakEnabled: boolean;
  lunchStartTime: string;
  lunchEndTime: string;
  workDays: number[]; // ISO weekdays: 1=周一 .. 7=周日
}

export const DEFAULT_BREAK_LOCK_CONFIG: BreakLockConfig = {
  breakReminderMins: 45,
  breakDurationMins: 5,
  breakLockEnabled: true,
  breakStrictMode: true,
  strictUnlockMode: "hold",
  strictHoldSeconds: 3,
  strictBlockEsc: true,
  strictAllowSnooze: false,
  maxSnoozePerDay: 2,
  snoozeMinutes: 5,
  preWarnSeconds: 60,
  soundEnabled: true,
  autoExitOnFinish: false,
  customBreakMessage: "",
  workScheduleEnabled: true,
  workStartTime: "09:00",
  workEndTime: "17:30",
  lunchBreakEnabled: true,
  lunchStartTime: "12:00",
  lunchEndTime: "13:30",
  workDays: [1, 2, 3, 4, 5],
};

export const WEEKDAY_OPTIONS: ReadonlyArray<{ day: number; short: string; label: string }> = [
  { day: 1, short: "一", label: "周一" },
  { day: 2, short: "二", label: "周二" },
  { day: 3, short: "三", label: "周三" },
  { day: 4, short: "四", label: "周四" },
  { day: 5, short: "五", label: "周五" },
  { day: 6, short: "六", label: "周六" },
  { day: 7, short: "日", label: "周日" },
];

export function isValidHhmm(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const t = raw.trim();
  if (!/^\d{2}:\d{2}$/.test(t)) return false;
  const [hh, mm] = t.split(":").map(Number);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

export function hhmmToMins(raw: string, fallbackMins: number): number {
  if (!isValidHhmm(raw)) return fallbackMins;
  const [hh, mm] = raw.trim().split(":").map(Number);
  return hh * 60 + mm;
}

export function clampReminderMins(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 0;
  return Math.max(1, Math.min(240, Math.round(v)));
}

export function clampDurationMins(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return DEFAULT_BREAK_LOCK_CONFIG.breakDurationMins;
  return Math.max(1, Math.min(30, Math.round(v)));
}

export function normalizeBreakLockConfig(
  raw?: Partial<BreakLockConfig> | null,
): BreakLockConfig {
  const src = raw ?? {};
  const unlockMode: StrictUnlockMode =
    src.strictUnlockMode === "math" || src.strictUnlockMode === "none"
      ? src.strictUnlockMode
      : "hold";
  const rawDays = Array.isArray(src.workDays)
    ? Array.from(
        new Set(
          src.workDays
            .map((d) => Number(d))
            .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7),
        ),
      ).sort((a, b) => a - b)
    : [];

  return {
    breakReminderMins:
      typeof src.breakReminderMins === "number"
        ? clampReminderMins(src.breakReminderMins)
        : DEFAULT_BREAK_LOCK_CONFIG.breakReminderMins,
    breakDurationMins:
      typeof src.breakDurationMins === "number"
        ? clampDurationMins(src.breakDurationMins)
        : DEFAULT_BREAK_LOCK_CONFIG.breakDurationMins,
    breakLockEnabled:
      typeof src.breakLockEnabled === "boolean"
        ? src.breakLockEnabled
        : DEFAULT_BREAK_LOCK_CONFIG.breakLockEnabled,
    breakStrictMode:
      typeof src.breakStrictMode === "boolean"
        ? src.breakStrictMode
        : DEFAULT_BREAK_LOCK_CONFIG.breakStrictMode,
    strictUnlockMode: unlockMode,
    strictHoldSeconds:
      typeof src.strictHoldSeconds === "number" && Number.isFinite(src.strictHoldSeconds)
        ? Math.max(1, Math.min(30, Math.round(src.strictHoldSeconds)))
        : DEFAULT_BREAK_LOCK_CONFIG.strictHoldSeconds,
    strictBlockEsc:
      typeof src.strictBlockEsc === "boolean"
        ? src.strictBlockEsc
        : DEFAULT_BREAK_LOCK_CONFIG.strictBlockEsc,
    strictAllowSnooze:
      typeof src.strictAllowSnooze === "boolean"
        ? src.strictAllowSnooze
        : DEFAULT_BREAK_LOCK_CONFIG.strictAllowSnooze,
    maxSnoozePerDay:
      typeof src.maxSnoozePerDay === "number" && Number.isFinite(src.maxSnoozePerDay)
        ? Math.max(0, Math.min(20, Math.round(src.maxSnoozePerDay)))
        : DEFAULT_BREAK_LOCK_CONFIG.maxSnoozePerDay,
    snoozeMinutes:
      typeof src.snoozeMinutes === "number" && Number.isFinite(src.snoozeMinutes)
        ? Math.max(1, Math.min(60, Math.round(src.snoozeMinutes)))
        : DEFAULT_BREAK_LOCK_CONFIG.snoozeMinutes,
    preWarnSeconds:
      typeof src.preWarnSeconds === "number" && Number.isFinite(src.preWarnSeconds)
        ? Math.max(0, Math.min(300, Math.round(src.preWarnSeconds)))
        : DEFAULT_BREAK_LOCK_CONFIG.preWarnSeconds,
    soundEnabled:
      typeof src.soundEnabled === "boolean"
        ? src.soundEnabled
        : DEFAULT_BREAK_LOCK_CONFIG.soundEnabled,
    autoExitOnFinish:
      typeof src.autoExitOnFinish === "boolean"
        ? src.autoExitOnFinish
        : DEFAULT_BREAK_LOCK_CONFIG.autoExitOnFinish,
    customBreakMessage:
      typeof src.customBreakMessage === "string"
        ? src.customBreakMessage.trim().slice(0, 200)
        : DEFAULT_BREAK_LOCK_CONFIG.customBreakMessage,
    workScheduleEnabled:
      typeof src.workScheduleEnabled === "boolean"
        ? src.workScheduleEnabled
        : DEFAULT_BREAK_LOCK_CONFIG.workScheduleEnabled,
    workStartTime: isValidHhmm(src.workStartTime)
      ? src.workStartTime.trim()
      : DEFAULT_BREAK_LOCK_CONFIG.workStartTime,
    workEndTime: isValidHhmm(src.workEndTime)
      ? src.workEndTime.trim()
      : DEFAULT_BREAK_LOCK_CONFIG.workEndTime,
    lunchBreakEnabled:
      typeof src.lunchBreakEnabled === "boolean"
        ? src.lunchBreakEnabled
        : DEFAULT_BREAK_LOCK_CONFIG.lunchBreakEnabled,
    lunchStartTime: isValidHhmm(src.lunchStartTime)
      ? src.lunchStartTime.trim()
      : DEFAULT_BREAK_LOCK_CONFIG.lunchStartTime,
    lunchEndTime: isValidHhmm(src.lunchEndTime)
      ? src.lunchEndTime.trim()
      : DEFAULT_BREAK_LOCK_CONFIG.lunchEndTime,
    workDays: rawDays.length > 0 ? rawDays : [...DEFAULT_BREAK_LOCK_CONFIG.workDays],
  };
}

export interface WorkScheduleStatus {
  active: boolean;
  reason:
    | "in_work_hours"
    | "schedule_disabled"
    | "non_workday"
    | "before_work"
    | "after_work"
    | "lunch_break";
  shortBadge: string;
  label: string;
  detail: string;
}

export function evaluateWorkSchedule(
  cfg: Pick<
    BreakLockConfig,
    | "workScheduleEnabled"
    | "workStartTime"
    | "workEndTime"
    | "lunchBreakEnabled"
    | "lunchStartTime"
    | "lunchEndTime"
    | "workDays"
  >,
  now: Date = new Date(),
): WorkScheduleStatus {
  if (!cfg.workScheduleEnabled) {
    return {
      active: true,
      reason: "schedule_disabled",
      shortBadge: "全天",
      label: "全天生效",
      detail: "已关闭工作时段限制，全天候按周期触发休息提醒",
    };
  }

  const isoDay = now.getDay() === 0 ? 7 : now.getDay();
  const days = cfg.workDays.length > 0 ? cfg.workDays : [1, 2, 3, 4, 5];
  if (!days.includes(isoDay)) {
    const dayLabel = WEEKDAY_OPTIONS.find((w) => w.day === isoDay)?.label ?? "休息日";
    return {
      active: false,
      reason: "non_workday",
      shortBadge: "休",
      label: `非工作日 (${dayLabel})`,
      detail: `今日 ${dayLabel} 不在生效星期内，已自动静默暂停`,
    };
  }

  const nowMins = now.getHours() * 60 + now.getMinutes();
  const startMins = hhmmToMins(cfg.workStartTime, 9 * 60);
  const endMins = hhmmToMins(cfg.workEndTime, 17 * 60 + 30);

  if (startMins < endMins) {
    if (nowMins < startMins) {
      return {
        active: false,
        reason: "before_work",
        shortBadge: "未班",
        label: "未到上班时间",
        detail: `工作时段 ${cfg.workStartTime} ~ ${cfg.workEndTime}，将于 ${cfg.workStartTime} 自动启动计时`,
      };
    }
    if (nowMins >= endMins) {
      return {
        active: false,
        reason: "after_work",
        shortBadge: "下班",
        label: "已过下班时间",
        detail: `今日工作时段（${cfg.workStartTime} ~ ${cfg.workEndTime}）已结束，已自动停止打扰`,
      };
    }
  } else if (startMins > endMins) {
    // Overnight shift (e.g. 22:00 ~ 06:00)
    const inNightShift = nowMins >= startMins || nowMins < endMins;
    if (!inNightShift) {
      return {
        active: false,
        reason: "after_work",
        shortBadge: "非班",
        label: "非班次时段",
        detail: `当前不在班次 ${cfg.workStartTime} ~ 次日 ${cfg.workEndTime} 内`,
      };
    }
  }

  if (cfg.lunchBreakEnabled) {
    const lunchStart = hhmmToMins(cfg.lunchStartTime, 12 * 60);
    const lunchEnd = hhmmToMins(cfg.lunchEndTime, 13 * 60 + 30);
    if (lunchStart < lunchEnd && nowMins >= lunchStart && nowMins < lunchEnd) {
      return {
        active: false,
        reason: "lunch_break",
        shortBadge: "午休",
        label: "午休免打扰",
        detail: `午休时段 ${cfg.lunchStartTime} ~ ${cfg.lunchEndTime}，将于 ${cfg.lunchEndTime} 恢复计时`,
      };
    }
  }

  return {
    active: true,
    reason: "in_work_hours",
    shortBadge: "工作中",
    label: "工作时段内",
    detail: cfg.lunchBreakEnabled
      ? `生效时段 ${cfg.workStartTime}~${cfg.workEndTime}（午休 ${cfg.lunchStartTime}~${cfg.lunchEndTime} 免打扰）`
      : `生效时段 ${cfg.workStartTime}~${cfg.workEndTime}`,
  };
}

export function formatWorkDaysSummary(workDays: number[]): string {
  const sorted = Array.from(new Set(workDays)).sort((a, b) => a - b);
  const key = sorted.join(",");
  if (key === "1,2,3,4,5") return "工作日（周一至周五）";
  if (key === "1,2,3,4,5,6") return "周一至周六";
  if (key === "1,2,3,4,5,6,7") return "每天（周一至周日）";
  return sorted
    .map((d) => WEEKDAY_OPTIONS.find((w) => w.day === d)?.label ?? "")
    .filter(Boolean)
    .join("、");
}

export function formatStrictPolicySummary(
  cfg: Pick<BreakLockConfig, "breakStrictMode" | "strictUnlockMode" | "strictHoldSeconds">,
): string {
  if (!cfg.breakStrictMode) return "宽松模式（可一键跳过或推迟）";
  if (cfg.strictUnlockMode === "none") return "纯强制模式（倒计时内不可跳过）";
  if (cfg.strictUnlockMode === "math") return "强制模式（算术验证才可跳过）";
  return `强制模式（长按 ${cfg.strictHoldSeconds} 秒才可跳过）`;
}
