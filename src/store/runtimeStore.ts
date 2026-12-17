import { toast } from "sonner";
import { create } from "zustand";
import { ambientAudio } from "../lib/ambientAudio";
import { api, wtCall } from "../lib/api";
import {
  type BreakLockConfig,
  DEFAULT_BREAK_LOCK_CONFIG,
  type StrictUnlockMode,
  clampDurationMins,
  normalizeBreakLockConfig,
} from "../lib/breakSchedule";
import { monthRangeYmd, todayYmd, weekRangeYmd } from "../lib/date";
import type {
  AmbientSoundKind,
  AttendanceConfig,
  AttendanceYearSnapshot,
  FocusDomain,
  FocusMode,
  LogEntry,
  WhoamiResult,
} from "../lib/types";
import { getConst } from "../lib/wtx";

const MAX_LOGS = 800;
const FLUSH_INTERVAL_MS = 100;
const BREAK_REMINDER_STORAGE_KEY = "lw.breakReminderMins";
const BREAK_CONFIG_STORAGE_KEY_V1 = "lw.breakLockConfig.v1";
const BREAK_CONFIG_STORAGE_KEY = "lw.breakLockConfig.v2";
const BREAK_COMPLETED_STORAGE_KEY = "lw.breakCompletedToday.v1";
const BREAK_SNOOZED_STORAGE_KEY = "lw.breakSnoozedToday.v1";
const POMO_PREFS_STORAGE_KEY = "lw.pomoPrefs.v1";

interface PomoPrefs {
  pomoWorkMins: number;
  pomoShortBreakMins: number;
  pomoLongBreakMins: number;
  pomoAutoBreak: boolean;
  ambientSound: AmbientSoundKind;
  ambientVolume: number;
}

const DEFAULT_POMO_PREFS: PomoPrefs = {
  pomoWorkMins: 25,
  pomoShortBreakMins: 5,
  pomoLongBreakMins: 15,
  pomoAutoBreak: false,
  ambientSound: "off",
  ambientVolume: 0.28,
};

function loadPomoPrefs(): PomoPrefs {
  try {
    const raw = window.localStorage.getItem(POMO_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_POMO_PREFS };
    const p = JSON.parse(raw) as Partial<PomoPrefs>;
    const validSounds: AmbientSoundKind[] = ["off", "rain", "cafe", "wind", "white"];
    return {
      pomoWorkMins:
        typeof p.pomoWorkMins === "number" && p.pomoWorkMins >= 5 && p.pomoWorkMins <= 120
          ? Math.round(p.pomoWorkMins)
          : DEFAULT_POMO_PREFS.pomoWorkMins,
      pomoShortBreakMins:
        typeof p.pomoShortBreakMins === "number" &&
        p.pomoShortBreakMins >= 1 &&
        p.pomoShortBreakMins <= 30
          ? Math.round(p.pomoShortBreakMins)
          : DEFAULT_POMO_PREFS.pomoShortBreakMins,
      pomoLongBreakMins:
        typeof p.pomoLongBreakMins === "number" &&
        p.pomoLongBreakMins >= 5 &&
        p.pomoLongBreakMins <= 60
          ? Math.round(p.pomoLongBreakMins)
          : DEFAULT_POMO_PREFS.pomoLongBreakMins,
      pomoAutoBreak: Boolean(p.pomoAutoBreak),
      ambientSound:
        p.ambientSound && validSounds.includes(p.ambientSound)
          ? p.ambientSound
          : DEFAULT_POMO_PREFS.ambientSound,
      ambientVolume:
        typeof p.ambientVolume === "number" && Number.isFinite(p.ambientVolume)
          ? Math.max(0.05, Math.min(1, p.ambientVolume))
          : DEFAULT_POMO_PREFS.ambientVolume,
    };
  } catch {
    return { ...DEFAULT_POMO_PREFS };
  }
}

function savePomoPrefs(prefs: PomoPrefs) {
  try {
    window.localStorage.setItem(POMO_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

function formatLocalIso(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export type BreakReminderMins = number;
export type { BreakLockConfig, StrictUnlockMode };

function extractBreakConfig(s: BreakLockConfig): BreakLockConfig {
  return {
    breakReminderMins: s.breakReminderMins,
    breakDurationMins: s.breakDurationMins,
    breakLockEnabled: s.breakLockEnabled,
    breakStrictMode: s.breakStrictMode,
    strictUnlockMode: s.strictUnlockMode,
    strictHoldSeconds: s.strictHoldSeconds,
    strictBlockEsc: s.strictBlockEsc,
    strictAllowSnooze: s.strictAllowSnooze,
    maxSnoozePerDay: s.maxSnoozePerDay,
    snoozeMinutes: s.snoozeMinutes,
    preWarnSeconds: s.preWarnSeconds,
    soundEnabled: s.soundEnabled,
    autoExitOnFinish: s.autoExitOnFinish,
    customBreakMessage: s.customBreakMessage,
    workScheduleEnabled: s.workScheduleEnabled,
    workStartTime: s.workStartTime,
    workEndTime: s.workEndTime,
    lunchBreakEnabled: s.lunchBreakEnabled,
    lunchStartTime: s.lunchStartTime,
    lunchEndTime: s.lunchEndTime,
    workDays: [...s.workDays],
  };
}

function loadBreakConfig(): BreakLockConfig {
  try {
    const rawV2 = window.localStorage.getItem(BREAK_CONFIG_STORAGE_KEY);
    if (rawV2) {
      return normalizeBreakLockConfig(JSON.parse(rawV2) as Partial<BreakLockConfig>);
    }
    const rawV1 = window.localStorage.getItem(BREAK_CONFIG_STORAGE_KEY_V1);
    if (rawV1) {
      return normalizeBreakLockConfig(JSON.parse(rawV1) as Partial<BreakLockConfig>);
    }
    const legacyRaw = Number(window.localStorage.getItem(BREAK_REMINDER_STORAGE_KEY) || "0");
    if (legacyRaw > 0) {
      return normalizeBreakLockConfig({ breakReminderMins: legacyRaw });
    }
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_BREAK_LOCK_CONFIG, workDays: [...DEFAULT_BREAK_LOCK_CONFIG.workDays] };
}

function saveBreakConfigLocal(cfg: BreakLockConfig) {
  try {
    window.localStorage.setItem(BREAK_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    window.localStorage.setItem(BREAK_CONFIG_STORAGE_KEY_V1, JSON.stringify(cfg));
    window.localStorage.setItem(BREAK_REMINDER_STORAGE_KEY, String(cfg.breakReminderMins));
  } catch {
    // Ignore storage errors
  }
}

function loadDailyCounter(key: string): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { date?: string; count?: number };
    if (parsed.date === todayYmd() && typeof parsed.count === "number" && parsed.count >= 0) {
      return Math.floor(parsed.count);
    }
  } catch {
    // Ignore storage errors
  }
  return 0;
}

function saveDailyCounter(key: string, count: number) {
  try {
    window.localStorage.setItem(key, JSON.stringify({ date: todayYmd(), count }));
  } catch {
    // Ignore storage errors
  }
}

function nowTimeStr(): string {
  const d = new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

interface LogState {
  logs: LogEntry[];
  logDrawerOpen: boolean;
  setLogDrawerOpen: (open: boolean) => void;
  pushLog: (line: string, ts?: string) => void;
  clearLogs: () => void;
}

let pendingLogs: LogEntry[] = [];
let flushTimer: number | null = null;

function flushPendingLogs() {
  flushTimer = null;
  if (pendingLogs.length === 0) return;
  const batch = pendingLogs;
  pendingLogs = [];
  useLogStore.setState((state) => {
    const combined = [...state.logs, ...batch];
    if (combined.length > MAX_LOGS) {
      combined.splice(0, combined.length - MAX_LOGS);
    }
    return { logs: combined };
  });
}

export const useLogStore = create<LogState>((set) => ({
  logs: [],
  logDrawerOpen: false,

  setLogDrawerOpen: (logDrawerOpen) => set({ logDrawerOpen }),

  pushLog: (line, ts) => {
    pendingLogs.push({
      id: crypto.randomUUID(),
      ts: ts || nowTimeStr(),
      line,
    });
    if (pendingLogs.length >= 40) {
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
      }
      flushPendingLogs();
      return;
    }
    if (flushTimer === null) {
      flushTimer = window.setTimeout(flushPendingLogs, FLUSH_INTERVAL_MS);
    }
  },

  clearLogs: () => {
    pendingLogs = [];
    if (flushTimer !== null) {
      window.clearTimeout(flushTimer);
      flushTimer = null;
    }
    set({ logs: [] });
  },
}));

interface FocusState extends BreakLockConfig, PomoPrefs {
  focusTodoId: string | null;
  focusTaskCode: string | null;
  focusTitle: string;
  focusDomain: FocusDomain;
  focusMode: FocusMode;
  focusSecondsLeft: number;
  focusTotalSeconds: number;
  focusStartedAtMs: number | null;
  focusEndAtMs: number | null;
  focusRunning: boolean;
  focusCycleIndex: number;
  lastSessionRecordedSeq: number;
  breakNextDueAt: number | null;
  breakPaused: boolean;
  breakPausedRemainMs: number;
  breakActive: boolean;
  breakSecondsLeft: number;
  breakTotalSeconds: number;
  breakEndAtMs: number | null;
  breakStatsDate: string;
  breakCompletedToday: number;
  breakSnoozedToday: number;

  startFocus: (
    todoId: string | null,
    title: string,
    minutes?: number,
    opts?: { domain?: FocusDomain; taskCode?: string | null; mode?: FocusMode },
  ) => void;
  pauseFocus: () => void;
  resumeFocus: () => void;
  stopFocus: () => void;
  tickFocus: () => boolean;
  completeAndRecordFocus: (opts?: {
    completed?: boolean;
    note?: string;
    workspaceId?: string | null;
    onTodoIncrement?: (todoId: string) => Promise<unknown>;
  }) => Promise<{
    recorded: boolean;
    mode: FocusMode;
    actualMins: number;
    title: string;
    nextBreakMode?: FocusMode;
    nextBreakMins?: number;
  }>;
  setPomoSettings: (
    patch: Partial<
      Pick<PomoPrefs, "pomoWorkMins" | "pomoShortBreakMins" | "pomoLongBreakMins" | "pomoAutoBreak">
    >,
  ) => void;
  setAmbientSound: (sound: AmbientSoundKind, preview?: boolean) => void;
  setAmbientVolume: (volume: number) => void;
  bumpFocusSessionSeq: () => void;
  setBreakReminderMins: (mins: BreakReminderMins) => void;
  setBreakConfig: (patch: Partial<BreakLockConfig>) => void;
  resetBreakConfigToDefaults: () => void;
  hydrateBreakConfigFromDisk: () => Promise<void>;
  toggleBreakPaused: () => void;
  resetBreakTimer: () => void;
  triggerBreakNow: (customSeconds?: number) => void;
  snoozeBreak: (mins?: number, countQuota?: boolean) => boolean;
  finishBreak: (completed: boolean) => void;
  tickBreak: () => boolean;
}

const initBreakCfg: BreakLockConfig =
  typeof window !== "undefined"
    ? loadBreakConfig()
    : { ...DEFAULT_BREAK_LOCK_CONFIG, workDays: [...DEFAULT_BREAK_LOCK_CONFIG.workDays] };
const initPomoPrefs: PomoPrefs =
  typeof window !== "undefined" ? loadPomoPrefs() : { ...DEFAULT_POMO_PREFS };
const initCompletedToday =
  typeof window !== "undefined" ? loadDailyCounter(BREAK_COMPLETED_STORAGE_KEY) : 0;
const initSnoozedToday =
  typeof window !== "undefined" ? loadDailyCounter(BREAK_SNOOZED_STORAGE_KEY) : 0;

export const useFocusStore = create<FocusState>((set, get) => ({
  focusTodoId: null,
  focusTaskCode: null,
  focusTitle: "",
  focusDomain: "work",
  focusMode: "focus",
  focusSecondsLeft: 0,
  focusTotalSeconds: initPomoPrefs.pomoWorkMins * 60,
  focusStartedAtMs: null,
  focusEndAtMs: null,
  focusRunning: false,
  focusCycleIndex: 0,
  lastSessionRecordedSeq: 0,
  ...initPomoPrefs,
  ...initBreakCfg,
  breakNextDueAt:
    initBreakCfg.breakReminderMins > 0
      ? Date.now() + initBreakCfg.breakReminderMins * 60_000
      : null,
  breakPaused: false,
  breakPausedRemainMs: 0,
  breakActive: false,
  breakSecondsLeft: 0,
  breakTotalSeconds: initBreakCfg.breakDurationMins * 60,
  breakEndAtMs: null,
  breakStatsDate: todayYmd(),
  breakCompletedToday: initCompletedToday,
  breakSnoozedToday: initSnoozedToday,

  startFocus: (todoId, title, minutes, opts) => {
    const s = get();
    const mode: FocusMode = opts?.mode ?? "focus";
    const defaultMins =
      mode === "short_break"
        ? s.pomoShortBreakMins
        : mode === "long_break"
          ? s.pomoLongBreakMins
          : s.pomoWorkMins;
    const total = Math.max(60, Math.round((minutes ?? defaultMins) * 60));
    const domain: FocusDomain =
      opts?.domain ?? (mode === "focus" ? "work" : "self_care");
    const now = Date.now();
    if (mode === "focus" && s.ambientSound !== "off") {
      ambientAudio.start(s.ambientSound, s.ambientVolume);
    } else if (mode !== "focus") {
      ambientAudio.stop();
    }
    set({
      focusTodoId: mode === "focus" ? todoId : null,
      focusTaskCode: mode === "focus" ? (opts?.taskCode ?? null) : null,
      focusTitle: title,
      focusDomain: domain,
      focusMode: mode,
      focusSecondsLeft: total,
      focusTotalSeconds: total,
      focusStartedAtMs: now,
      focusEndAtMs: now + total * 1000,
      focusRunning: true,
    });
  },

  pauseFocus: () => {
    const s = get();
    const remain =
      s.focusRunning && s.focusEndAtMs
        ? Math.max(0, Math.ceil((s.focusEndAtMs - Date.now()) / 1000))
        : s.focusSecondsLeft;
    ambientAudio.stop();
    set({
      focusRunning: false,
      focusSecondsLeft: remain,
      focusEndAtMs: null,
    });
  },

  resumeFocus: () => {
    const s = get();
    if (s.focusSecondsLeft > 0 && s.focusTitle) {
      if (s.focusMode === "focus" && s.ambientSound !== "off") {
        ambientAudio.start(s.ambientSound, s.ambientVolume);
      }
      set({
        focusRunning: true,
        focusEndAtMs: Date.now() + s.focusSecondsLeft * 1000,
      });
    }
  },

  stopFocus: () => {
    ambientAudio.stop();
    set({
      focusTodoId: null,
      focusTaskCode: null,
      focusTitle: "",
      focusMode: "focus",
      focusSecondsLeft: 0,
      focusStartedAtMs: null,
      focusEndAtMs: null,
      focusRunning: false,
    });
  },

  tickFocus: () => {
    const s = get();
    if (!s.focusRunning) return false;
    const remain = s.focusEndAtMs
      ? Math.max(0, Math.ceil((s.focusEndAtMs - Date.now()) / 1000))
      : Math.max(0, s.focusSecondsLeft - 1);
    if (remain <= 0) {
      set({ focusSecondsLeft: 0, focusEndAtMs: null, focusRunning: false });
      return true;
    }
    if (remain !== s.focusSecondsLeft) {
      set({ focusSecondsLeft: remain });
    }
    return false;
  },

  completeAndRecordFocus: async (opts) => {
    const s = get();
    const completed = opts?.completed !== false;
    const mode = s.focusMode;
    const title = s.focusTitle || (mode === "focus" ? "深度专注" : "番茄休息");
    const plannedMins = Math.max(1, Math.round(s.focusTotalSeconds / 60));
    const nowMs = Date.now();
    const remainSecs =
      s.focusRunning && s.focusEndAtMs
        ? Math.max(0, Math.ceil((s.focusEndAtMs - nowMs) / 1000))
        : s.focusSecondsLeft;
    const elapsedSecs = Math.max(0, s.focusTotalSeconds - remainSecs);
    const actualMins = completed && remainSecs <= 2
      ? plannedMins
      : Math.max(1, Math.round(elapsedSecs / 60));
    const startedMs = s.focusStartedAtMs ?? nowMs - actualMins * 60_000;
    const todoId = s.focusTodoId;
    const taskCode = s.focusTaskCode;
    const domain = s.focusDomain;

    ambientAudio.stop();

    let nextBreakMode: FocusMode | undefined;
    let nextBreakMins: number | undefined;
    let nextCycleIndex = s.focusCycleIndex;

    if (mode === "focus") {
      nextCycleIndex = s.focusCycleIndex + 1;
      const isLongBreak = nextCycleIndex % 4 === 0;
      nextBreakMode = isLongBreak ? "long_break" : "short_break";
      nextBreakMins = isLongBreak ? s.pomoLongBreakMins : s.pomoShortBreakMins;
    }

    set({
      focusTodoId: null,
      focusTaskCode: null,
      focusTitle: "",
      focusMode: "focus",
      focusSecondsLeft: 0,
      focusStartedAtMs: null,
      focusEndAtMs: null,
      focusRunning: false,
      focusCycleIndex: nextCycleIndex,
    });

    let recorded = false;
    if (mode === "focus") {
      try {
        await api.recordFocusSession({
          id: "",
          date: formatLocalIso(startedMs).slice(0, 10),
          startedAt: formatLocalIso(startedMs),
          endedAt: formatLocalIso(nowMs),
          plannedMins,
          actualMins,
          mode,
          domain,
          title,
          todoId,
          taskCode,
          note: opts?.note ?? "",
          completed,
          workspaceId: opts?.workspaceId ?? null,
        });
        recorded = true;
        set((prev) => ({ lastSessionRecordedSeq: prev.lastSessionRecordedSeq + 1 }));
      } catch (err) {
        console.error("Failed to record focus session:", err);
      }
      if (todoId && opts?.onTodoIncrement) {
        await opts.onTodoIncrement(todoId).catch(() => {});
      }
      if (s.pomoAutoBreak && nextBreakMode && nextBreakMins) {
        get().startFocus(
          null,
          nextBreakMode === "long_break" ? "长休放松" : "短休护眼",
          nextBreakMins,
          { mode: nextBreakMode, domain: "self_care" },
        );
      }
    }

    return { recorded, mode, actualMins, title, nextBreakMode, nextBreakMins };
  },

  setPomoSettings: (patch) => {
    const s = get();
    const next: PomoPrefs = {
      pomoWorkMins:
        typeof patch.pomoWorkMins === "number"
          ? Math.max(5, Math.min(120, Math.round(patch.pomoWorkMins)))
          : s.pomoWorkMins,
      pomoShortBreakMins:
        typeof patch.pomoShortBreakMins === "number"
          ? Math.max(1, Math.min(30, Math.round(patch.pomoShortBreakMins)))
          : s.pomoShortBreakMins,
      pomoLongBreakMins:
        typeof patch.pomoLongBreakMins === "number"
          ? Math.max(5, Math.min(60, Math.round(patch.pomoLongBreakMins)))
          : s.pomoLongBreakMins,
      pomoAutoBreak:
        typeof patch.pomoAutoBreak === "boolean" ? patch.pomoAutoBreak : s.pomoAutoBreak,
      ambientSound: s.ambientSound,
      ambientVolume: s.ambientVolume,
    };
    savePomoPrefs(next);
    set(next);
  },

  setAmbientSound: (sound, preview = false) => {
    const s = get();
    const next: PomoPrefs = {
      pomoWorkMins: s.pomoWorkMins,
      pomoShortBreakMins: s.pomoShortBreakMins,
      pomoLongBreakMins: s.pomoLongBreakMins,
      pomoAutoBreak: s.pomoAutoBreak,
      ambientSound: sound,
      ambientVolume: s.ambientVolume,
    };
    savePomoPrefs(next);
    if (sound === "off") {
      ambientAudio.stop();
    } else if (preview || (s.focusRunning && s.focusMode === "focus")) {
      ambientAudio.start(sound, s.ambientVolume);
    }
    set({ ambientSound: sound });
  },

  setAmbientVolume: (volume) => {
    const clamped = Math.max(0.05, Math.min(1, volume));
    const s = get();
    const next: PomoPrefs = {
      pomoWorkMins: s.pomoWorkMins,
      pomoShortBreakMins: s.pomoShortBreakMins,
      pomoLongBreakMins: s.pomoLongBreakMins,
      pomoAutoBreak: s.pomoAutoBreak,
      ambientSound: s.ambientSound,
      ambientVolume: clamped,
    };
    savePomoPrefs(next);
    ambientAudio.setVolume(clamped);
    set({ ambientVolume: clamped });
  },

  bumpFocusSessionSeq: () =>
    set((prev) => ({ lastSessionRecordedSeq: prev.lastSessionRecordedSeq + 1 })),

  setBreakReminderMins: (mins) => {
    get().setBreakConfig({ breakReminderMins: mins });
  },

  setBreakConfig: (patch) => {
    const s = get();
    const next = normalizeBreakLockConfig({
      ...extractBreakConfig(s),
      ...patch,
    });
    saveBreakConfigLocal(next);
    void api.saveBreakLockConfig(next).catch(() => {});
    const intervalChanged = next.breakReminderMins !== s.breakReminderMins;
    set({
      ...next,
      ...(intervalChanged
        ? {
            breakNextDueAt:
              next.breakReminderMins > 0
                ? Date.now() + next.breakReminderMins * 60_000
                : null,
            breakPaused: false,
            breakPausedRemainMs: 0,
          }
        : {}),
    });
  },

  resetBreakConfigToDefaults: () => {
    get().setBreakConfig({
      ...DEFAULT_BREAK_LOCK_CONFIG,
      workDays: [...DEFAULT_BREAK_LOCK_CONFIG.workDays],
    });
  },

  hydrateBreakConfigFromDisk: async () => {
    try {
      const diskCfg = await api.getBreakLockConfig();
      if (diskCfg) {
        const norm = normalizeBreakLockConfig(diskCfg);
        saveBreakConfigLocal(norm);
        const s = get();
        const intervalChanged = norm.breakReminderMins !== s.breakReminderMins;
        set({
          ...norm,
          ...(intervalChanged
            ? {
                breakNextDueAt:
                  norm.breakReminderMins > 0
                    ? Date.now() + norm.breakReminderMins * 60_000
                    : null,
                breakPaused: false,
                breakPausedRemainMs: 0,
              }
            : {}),
        });
      } else {
        const current = extractBreakConfig(get());
        void api.saveBreakLockConfig(current).catch(() => {});
      }
    } catch {
      // Fallback gracefully to localStorage config
    }
  },

  toggleBreakPaused: () => {
    const s = get();
    if (s.breakReminderMins <= 0) return;
    if (s.breakPaused) {
      const remain =
        s.breakPausedRemainMs > 0
          ? s.breakPausedRemainMs
          : s.breakReminderMins * 60_000;
      set({
        breakPaused: false,
        breakPausedRemainMs: 0,
        breakNextDueAt: Date.now() + remain,
      });
    } else {
      const remain = s.breakNextDueAt
        ? Math.max(0, s.breakNextDueAt - Date.now())
        : s.breakReminderMins * 60_000;
      set({
        breakPaused: true,
        breakPausedRemainMs: remain,
      });
    }
  },

  resetBreakTimer: () => {
    const s = get();
    set({
      breakPaused: false,
      breakPausedRemainMs: 0,
      breakNextDueAt:
        s.breakReminderMins > 0 ? Date.now() + s.breakReminderMins * 60_000 : null,
    });
  },

  triggerBreakNow: (customSeconds) => {
    const s = get();
    const total =
      typeof customSeconds === "number" && customSeconds > 0
        ? Math.round(customSeconds)
        : clampDurationMins(s.breakDurationMins) * 60;
    const today = todayYmd();
    set({
      breakActive: true,
      breakSecondsLeft: total,
      breakTotalSeconds: total,
      breakEndAtMs: Date.now() + total * 1000,
      ...(s.breakStatsDate !== today
        ? { breakStatsDate: today, breakCompletedToday: 0, breakSnoozedToday: 0 }
        : {}),
    });
  },

  snoozeBreak: (mins, countQuota = true) => {
    const s = get();
    const today = todayYmd();
    const curSnoozed = s.breakStatsDate === today ? s.breakSnoozedToday : 0;
    const curCompleted = s.breakStatsDate === today ? s.breakCompletedToday : 0;
    if (countQuota && s.maxSnoozePerDay > 0 && curSnoozed >= s.maxSnoozePerDay) {
      return false;
    }
    const targetMins = mins ?? s.snoozeMinutes;
    const safeMins = Math.max(1, Math.min(60, Math.round(targetMins)));
    const nextSnoozed = countQuota ? curSnoozed + 1 : curSnoozed;
    if (countQuota) {
      saveDailyCounter(BREAK_SNOOZED_STORAGE_KEY, nextSnoozed);
    }
    set({
      breakActive: false,
      breakSecondsLeft: 0,
      breakEndAtMs: null,
      breakPaused: false,
      breakPausedRemainMs: 0,
      breakStatsDate: today,
      breakCompletedToday: curCompleted,
      breakSnoozedToday: nextSnoozed,
      breakNextDueAt: Date.now() + safeMins * 60_000,
    });
    return true;
  },

  finishBreak: (completed) => {
    const s = get();
    const today = todayYmd();
    let nextCompleted = s.breakStatsDate === today ? s.breakCompletedToday : 0;
    const curSnoozed = s.breakStatsDate === today ? s.breakSnoozedToday : 0;
    if (completed) {
      nextCompleted += 1;
      saveDailyCounter(BREAK_COMPLETED_STORAGE_KEY, nextCompleted);
    }
    set({
      breakActive: false,
      breakSecondsLeft: 0,
      breakEndAtMs: null,
      breakPaused: false,
      breakPausedRemainMs: 0,
      breakStatsDate: today,
      breakCompletedToday: nextCompleted,
      breakSnoozedToday: curSnoozed,
      breakNextDueAt:
        s.breakReminderMins > 0 ? Date.now() + s.breakReminderMins * 60_000 : null,
    });
  },

  tickBreak: () => {
    const s = get();
    const today = todayYmd();
    if (s.breakStatsDate !== today) {
      set({ breakStatsDate: today, breakCompletedToday: 0, breakSnoozedToday: 0 });
    }
    if (!s.breakActive || s.breakSecondsLeft <= 0) return false;
    const next = s.breakEndAtMs
      ? Math.max(0, Math.ceil((s.breakEndAtMs - Date.now()) / 1000))
      : Math.max(0, s.breakSecondsLeft - 1);
    if (next !== s.breakSecondsLeft) {
      set({ breakSecondsLeft: next });
    }
    return next === 0;
  },
}));

export interface MissDayInfo {
  is_workday?: boolean;
  day_type?: string;
  label?: string;
  weekday_str?: string;
  holiday_name?: string;
}

export interface MonthlyMissSummary {
  monthLabel: string;
  startDate: string;
  endDate: string;
  targetName: string;
  targetErp: string;
  timeWork: number;
  dailyMap: Record<string, number>;
  underMap: Record<string, number>;
  dayInfoMap: Record<string, MissDayInfo>;
  pastMissDates: string[];
  todayNeedsReport: boolean;
  totalReportedHours: number;
  reportedWorkdays: number;
  checkedAt: string;
}

type NotReportTuple = [
  Record<string, number>,
  Record<string, number>,
  Record<string, MissDayInfo>,
];

interface MonthlyMissState {
  checkedKey: string | null;
  checking: boolean;
  summary: MonthlyMissSummary | null;
  error: string | null;
  checkCurrentMonth: (
    user: WhoamiResult,
    opts?: {
      force?: boolean;
      silent?: boolean;
      onOpenCalendar?: () => void;
    },
  ) => Promise<MonthlyMissSummary | null>;
  setSummaryFromCheck: (payload: {
    startDate: string;
    endDate: string;
    targetName: string;
    targetErp: string;
    timeWork: number;
    dailyMap: Record<string, number>;
    underMap: Record<string, number>;
    dayInfoMap: Record<string, MissDayInfo>;
  }) => void;
  resetMonthlyMiss: () => void;
}

function buildMonthlySummary(input: {
  startDate: string;
  endDate: string;
  targetName: string;
  targetErp: string;
  timeWork: number;
  dailyMap: Record<string, number>;
  underMap: Record<string, number>;
  dayInfoMap: Record<string, MissDayInfo>;
}): MonthlyMissSummary {
  const today = todayYmd();
  const underKeys = Object.keys(input.underMap).sort();
  const pastMissDates = underKeys.filter((d) => d < today);
  const todayNeedsReport = Boolean(
    input.dayInfoMap[today]?.is_workday && today in input.underMap,
  );
  let totalReportedHours = 0;
  let reportedWorkdays = 0;
  for (const [d, rawH] of Object.entries(input.dailyMap)) {
    const h = Number(rawH ?? 0);
    totalReportedHours += h;
    if (input.dayInfoMap[d]?.is_workday && h >= input.timeWork) {
      reportedWorkdays += 1;
    }
  }
  return {
    monthLabel: input.startDate.slice(0, 7),
    startDate: input.startDate,
    endDate: input.endDate,
    targetName: input.targetName,
    targetErp: input.targetErp,
    timeWork: input.timeWork,
    dailyMap: input.dailyMap,
    underMap: input.underMap,
    dayInfoMap: input.dayInfoMap,
    pastMissDates,
    todayNeedsReport,
    totalReportedHours: Math.round(totalReportedHours * 100) / 100,
    reportedWorkdays,
    checkedAt: nowTimeStr(),
  };
}

let inFlightMonthlyPromise: Promise<MonthlyMissSummary | null> | null = null;

export const useMonthlyMissStore = create<MonthlyMissState>((set, get) => ({
  checkedKey: null,
  checking: false,
  summary: null,
  error: null,

  checkCurrentMonth: async (user, opts) => {
    const today = todayYmd();
    const { start: monthStart } = monthRangeYmd();
    const erp = (user.erp || user.user.userErp || user.user.erp || "").trim();
    const targetName = (user.realName || user.user.name || user.user.userName || "当前用户").trim();
    const ident = erp || targetName;
    if (!ident) return null;

    const key = `${ident}@${today}`;
    if (!opts?.force && get().checkedKey === key && get().summary) {
      return get().summary;
    }
    if (inFlightMonthlyPromise && !opts?.force) {
      return inFlightMonthlyPromise;
    }

    const runner = (async () => {
      set({ checking: true, error: null });
      try {
        let tw = 7;
        try {
          const val = await getConst<number>("TIME_WORK");
          if (typeof val === "number" && val > 0) tw = val;
        } catch {
          // Keep default 7h
        }

        const res = await wtCall<NotReportTuple>("not_report", {
          start_date: monthStart,
          end_date: today,
          erp: ident,
        });
        const [dailyMap = {}, underMap = {}, dayInfoMap = {}] = Array.isArray(res)
          ? res
          : [{}, {}, {}];

        const summary = buildMonthlySummary({
          startDate: monthStart,
          endDate: today,
          targetName,
          targetErp: erp || ident,
          timeWork: tw,
          dailyMap,
          underMap,
          dayInfoMap,
        });

        set({
          checkedKey: key,
          checking: false,
          summary,
          error: null,
        });

        if (!opts?.silent) {
          const openAction = opts?.onOpenCalendar
            ? {
                label: "查看日历",
                onClick: opts.onOpenCalendar,
              }
            : undefined;
          const pastCnt = summary.pastMissDates.length;
          if (pastCnt > 0) {
            const recentPreview = summary.pastMissDates
              .slice(-3)
              .map((d) => d.slice(5))
              .join("、");
            const todayTip = summary.todayNeedsReport ? "，今日尚未填报" : "";
            toast.warning(
              `本月报工提醒：截至昨日有 ${pastCnt} 个工作日缺报/不足（如 ${recentPreview}）${todayTip}`,
              { duration: 9000, action: openAction },
            );
          } else if (summary.todayNeedsReport) {
            toast.info(
              `本月历史工作日已达标（累计 ${summary.totalReportedHours.toFixed(1)}h），今日记得填报工时`,
              { duration: 6000, action: openAction },
            );
          } else {
            toast.success(
              `本月工时已全部达标 ✅（累计 ${summary.totalReportedHours.toFixed(1)}h）`,
              { duration: 4500, action: openAction },
            );
          }
        }
        return summary;
      } catch (e) {
        set({ checking: false, error: String(e) });
        return null;
      } finally {
        inFlightMonthlyPromise = null;
      }
    })();

    inFlightMonthlyPromise = runner;
    return runner;
  },

  setSummaryFromCheck: (payload) => {
    const today = todayYmd();
    const { start: monthStart } = monthRangeYmd();
    if (payload.startDate !== monthStart || payload.endDate > today) {
      // Only update current-month summary cache when query covers monthStart..today (or full month)
      if (payload.startDate.slice(0, 7) !== today.slice(0, 7)) return;
    }
    const summary = buildMonthlySummary(payload);
    set({
      checkedKey: `${payload.targetErp || payload.targetName}@${today}`,
      checking: false,
      summary,
      error: null,
    });
  },

  resetMonthlyMiss: () => {
    inFlightMonthlyPromise = null;
    set({ checkedKey: null, checking: false, summary: null, error: null });
  },
}));

export type WorkCategory = "rd" | "ops";

export interface WorkCheckRowCache {
  card_id: number;
  sprint: string;
  sprint_id?: number | null;
  code: string;
  name: string;
  workitem_type?: string;
  work_category?: WorkCategory;
  declared: number;
  declared_hours?: number;
  total_card_declared_hours?: number;
  required: number;
  gap: number;
  custom_hours?: number;
  status_name?: string;
  handler_name?: string;
  developers?: string;
  standalone?: boolean;
  [k: string]: unknown;
}

export interface MonthlyWorkhoursEntry {
  date: string;
  hours: number;
  desc: string;
}

export interface MonthlyWorkhoursTask {
  card_id: number;
  code: string;
  name: string;
  sprint: string;
  sprint_id?: number | null;
  workitem_type: string;
  work_category: WorkCategory;
  status_name?: string;
  hours: number;
  days: number;
  share_pct: number;
  entry_count: number;
  dates: string[];
  entries: MonthlyWorkhoursEntry[];
}

export interface RatioMetrics {
  rd_hours: number;
  ops_hours: number;
  total_hours: number;
  rd_days: number;
  ops_days: number;
  total_days: number;
  rd_pct: number;
  ops_pct: number;
  rd_target_pct: number;
  ops_target_pct: number;
  ratio_status: "balanced" | "need_ops" | "need_rd" | "empty";
  need_rd_hours: number;
  need_ops_hours: number;
  exact_need_rd_hours?: number;
  exact_need_ops_hours?: number;
  standard_workdays: number;
  standard_hours: number;
  standard_rd_target: number;
  standard_ops_target: number;
  standard_rd_gap: number;
  standard_ops_gap: number;
}

export interface MonthlyWorkhoursMonth extends RatioMetrics {
  month: string;
  reported_days_count: number;
  task_count: number;
  entry_count: number;
  tasks: MonthlyWorkhoursTask[];
}

export interface MonthlyWorkhoursSummaryCache {
  erp: string;
  start_date: string;
  end_date: string;
  time_work: number;
  rd_target_pct: number;
  ops_target_pct: number;
  total_entries: number;
  total_cards: number;
  summary: RatioMetrics;
  months: MonthlyWorkhoursMonth[];
}

export interface DeclarePlanRowCache {
  declare_date_ms?: number;
  card_id: number | string;
  date: string;
  task_id?: number | string;
  hours: number;
  desc: string;
  status?: string;
  task_name?: string;
  exec_status?: string;
  [k: string]: unknown;
}

export interface TeamMemberStatCache {
  name: string;
  total: number;
  target: number;
  achieve: number;
  gap: number;
  sprints?: Record<string, number>;
}

export interface TeamWorkTimeResultCache {
  org: string;
  members: TeamMemberStatCache[];
  sprints: string[];
}

export type TeamSortKey = "name" | "total" | "target" | "achieve" | "gap";

export interface WorkReportQueryCache {
  activeTab: "check" | "monthly";
  startDate: string;
  endDate: string;
  roleName: string;
  sprintFilter: string;
  categoryFilter: "all" | "rd" | "ops";
  checkRows: WorkCheckRowCache[];
  selectedIds: number[];
  queriedAt: string | null;
  queriedAtMs: number | null;
  queriedRange: string;
  planMode: "dynamic" | "fixed";
  fixedHours: string;
  planStart: string;
  planEnd: string;
  planRows: DeclarePlanRowCache[];
  planGeneratedAt: string | null;
  standaloneKeyword: string;
  standaloneResults: WorkCheckRowCache[];
  standaloneTotal: number;
  standaloneDefaultHours: string;
  monthlyStartDate: string;
  monthlyEndDate: string;
  monthlySummary: MonthlyWorkhoursSummaryCache | null;
  monthlySelectedMonth: string;
  monthlyQueriedAt: string | null;
  monthlyQueriedAtMs: number | null;
}

export interface WorkTeamQueryCache {
  nameFilter: string;
  sortKey: TeamSortKey;
  sortAsc: boolean;
  result: TeamWorkTimeResultCache | null;
  queriedAt: string | null;
  queriedAtMs: number | null;
}

export interface WorkFlowQueryCache {
  codeInput: string;
  summary: Record<string, unknown> | null;
  cardChecklist: Record<string, unknown[]>;
  selectedStages: string[];
  planDate: string;
  uploadedAttachments: Record<string, unknown>;
  queriedAt: string | null;
  queriedAtMs: number | null;
}

export interface WorkMissQueryCache {
  startDate: string;
  endDate: string;
  singleResult: Record<string, unknown> | null;
  batchResults: unknown[];
  queriedAt: string | null;
  queriedAtMs: number | null;
}

interface WorkQueryCacheState {
  ownerKey: string | null;
  report: WorkReportQueryCache;
  team: WorkTeamQueryCache;
  flow: WorkFlowQueryCache;
  miss: WorkMissQueryCache;
  syncOwner: (ownerKey: string | null) => void;
  patchReport: (
    patch:
      | Partial<WorkReportQueryCache>
      | ((prev: WorkReportQueryCache) => Partial<WorkReportQueryCache>),
  ) => void;
  clearReportData: () => void;
  patchTeam: (
    patch:
      | Partial<WorkTeamQueryCache>
      | ((prev: WorkTeamQueryCache) => Partial<WorkTeamQueryCache>),
  ) => void;
  clearTeamData: () => void;
  patchFlow: (
    patch:
      | Partial<WorkFlowQueryCache>
      | ((prev: WorkFlowQueryCache) => Partial<WorkFlowQueryCache>),
  ) => void;
  clearFlowData: () => void;
  patchMiss: (
    patch:
      | Partial<WorkMissQueryCache>
      | ((prev: WorkMissQueryCache) => Partial<WorkMissQueryCache>),
  ) => void;
  clearMissData: () => void;
}

function createDefaultReportCache(): WorkReportQueryCache {
  const month = monthRangeYmd();
  const week = weekRangeYmd();
  return {
    activeTab: "check",
    startDate: month.start,
    endDate: month.end,
    roleName: "",
    sprintFilter: "all",
    categoryFilter: "all",
    checkRows: [],
    selectedIds: [],
    queriedAt: null,
    queriedAtMs: null,
    queriedRange: "",
    planMode: "dynamic",
    fixedHours: "8.0",
    planStart: week.start,
    planEnd: week.end,
    planRows: [],
    planGeneratedAt: null,
    standaloneKeyword: "",
    standaloneResults: [],
    standaloneTotal: 0,
    standaloneDefaultHours: "7",
    monthlyStartDate: month.start,
    monthlyEndDate: month.end,
    monthlySummary: null,
    monthlySelectedMonth: "",
    monthlyQueriedAt: null,
    monthlyQueriedAtMs: null,
  };
}

function createDefaultTeamCache(): WorkTeamQueryCache {
  return {
    nameFilter: "",
    sortKey: "achieve",
    sortAsc: false,
    result: null,
    queriedAt: null,
    queriedAtMs: null,
  };
}

function createDefaultFlowCache(): WorkFlowQueryCache {
  return {
    codeInput: "",
    summary: null,
    cardChecklist: {},
    selectedStages: ["review", "design", "dev", "test"],
    planDate: "",
    uploadedAttachments: {},
    queriedAt: null,
    queriedAtMs: null,
  };
}

function createDefaultMissCache(): WorkMissQueryCache {
  const month = monthRangeYmd();
  return {
    startDate: month.start,
    endDate: todayYmd(),
    singleResult: null,
    batchResults: [],
    queriedAt: null,
    queriedAtMs: null,
  };
}

export const useWorkQueryCacheStore = create<WorkQueryCacheState>((set, get) => ({
  ownerKey: null,
  report: createDefaultReportCache(),
  team: createDefaultTeamCache(),
  flow: createDefaultFlowCache(),
  miss: createDefaultMissCache(),

  syncOwner: (nextOwnerKey) => {
    const prevOwner = get().ownerKey;
    if (nextOwnerKey === null) {
      if (
        prevOwner !== null ||
        get().report.queriedAt ||
        get().team.queriedAt ||
        get().flow.queriedAt ||
        get().miss.queriedAt
      ) {
        set({
          ownerKey: null,
          report: createDefaultReportCache(),
          team: createDefaultTeamCache(),
          flow: createDefaultFlowCache(),
          miss: createDefaultMissCache(),
        });
      }
      return;
    }
    if (prevOwner !== null && prevOwner !== nextOwnerKey) {
      set({
        ownerKey: nextOwnerKey,
        report: createDefaultReportCache(),
        team: createDefaultTeamCache(),
        flow: createDefaultFlowCache(),
        miss: createDefaultMissCache(),
      });
      return;
    }
    if (prevOwner === null) {
      set({ ownerKey: nextOwnerKey });
    }
  },

  patchReport: (patch) =>
    set((state) => {
      const nextPatch = typeof patch === "function" ? patch(state.report) : patch;
      return { report: { ...state.report, ...nextPatch } };
    }),

  clearReportData: () =>
    set((state) => ({
      report: {
        ...state.report,
        sprintFilter: "all",
        categoryFilter: "all",
        checkRows: [],
        selectedIds: [],
        queriedAt: null,
        queriedAtMs: null,
        queriedRange: "",
        planRows: [],
        planGeneratedAt: null,
        standaloneResults: [],
        standaloneTotal: 0,
        monthlySummary: null,
        monthlySelectedMonth: "",
        monthlyQueriedAt: null,
        monthlyQueriedAtMs: null,
      },
    })),

  patchTeam: (patch) =>
    set((state) => {
      const nextPatch = typeof patch === "function" ? patch(state.team) : patch;
      return { team: { ...state.team, ...nextPatch } };
    }),

  clearTeamData: () =>
    set((state) => ({
      team: {
        ...state.team,
        result: null,
        queriedAt: null,
        queriedAtMs: null,
      },
    })),

  patchFlow: (patch) =>
    set((state) => {
      const nextPatch = typeof patch === "function" ? patch(state.flow) : patch;
      return { flow: { ...state.flow, ...nextPatch } };
    }),

  clearFlowData: () =>
    set((state) => ({
      flow: {
        ...createDefaultFlowCache(),
        codeInput: state.flow.codeInput,
      },
    })),

  patchMiss: (patch) =>
    set((state) => {
      const nextPatch = typeof patch === "function" ? patch(state.miss) : patch;
      return { miss: { ...state.miss, ...nextPatch } };
    }),

  clearMissData: () =>
    set((state) => ({
      miss: {
        ...createDefaultMissCache(),
        startDate: state.miss.startDate,
        endDate: state.miss.endDate,
      },
    })),
}));

interface AttendanceStoreState {
  config: AttendanceConfig | null;
  snapshot: AttendanceYearSnapshot | null;
  loading: boolean;
  loginPending: boolean;
  initialized: boolean;
  bootstrapAttendance: () => Promise<void>;
  refreshAttendance: (
    year?: number,
    jobNumber?: number,
    silent?: boolean,
  ) => Promise<AttendanceYearSnapshot | null>;
  saveAttendanceConfig: (next: AttendanceConfig) => Promise<AttendanceConfig>;
  setAttendanceSnapshot: (snap: AttendanceYearSnapshot | null) => void;
  setAttendanceConfig: (cfg: AttendanceConfig) => void;
  setLoginPending: (v: boolean) => void;
}

export const useAttendanceStore = create<AttendanceStoreState>((set, get) => ({
  config: null,
  snapshot: null,
  loading: false,
  loginPending: false,
  initialized: false,

  bootstrapAttendance: async () => {
    try {
      const cfg = await api.getAttendanceConfig();
      set({
        config: cfg,
        snapshot: cfg.cachedSnapshot ?? null,
        initialized: true,
      });
      if (
        cfg.enabled &&
        cfg.jobNumber > 0 &&
        cfg.xToken.trim() &&
        cfg.tokenStatus !== "expired" &&
        cfg.tokenStatus !== "unconfigured"
      ) {
        void get()
          .refreshAttendance(undefined, undefined, true)
          .catch(() => {});
      }
    } catch {
      set({ initialized: true });
    }
  },

  refreshAttendance: async (year, jobNumber, silent = false) => {
    set({ loading: true });
    try {
      const snap = await api.queryAttendance(year, jobNumber);
      let nextCfg = get().config;
      try {
        nextCfg = await api.getAttendanceConfig();
      } catch {
        // Ignore secondary config reload error
      }
      set({
        snapshot: snap,
        ...(nextCfg ? { config: nextCfg } : {}),
        loading: false,
      });
      return snap;
    } catch (err) {
      try {
        const nextCfg = await api.getAttendanceConfig();
        set({ config: nextCfg });
      } catch {
        // Ignore
      }
      set({ loading: false });
      if (!silent) {
        throw err;
      }
      return null;
    }
  },

  saveAttendanceConfig: async (next) => {
    const saved = await api.saveAttendanceConfig(next);
    set((s) => ({
      config: saved,
      snapshot: saved.cachedSnapshot !== undefined ? saved.cachedSnapshot ?? null : s.snapshot,
    }));
    return saved;
  },

  setAttendanceSnapshot: (snapshot) => set({ snapshot }),

  setAttendanceConfig: (config) => set({ config }),

  setLoginPending: (loginPending) => set({ loginPending }),
}));
