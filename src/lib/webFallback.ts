import { DEFAULT_BREAK_LOCK_CONFIG, type BreakLockConfig } from "./breakSchedule";
import {
  GS_SUB_PLUGIN_IDS,
  isGsSubPlugin,
  PLUGIN_GS_SUITE,
  UNIVERSAL_DEFAULT_PLUGIN_IDS,
} from "../core/pluginRegistry";
import { detectClientPlatform, isHarmonyRuntime } from "./runtimePlatform";
import { APP_VERSION } from "./version";
import type {
  BackupConfig,
  CnDayInfo,
  ConnectorDefinition,
  ConnectorExecutionResult,
  ConnectorsStatePayload,
  Countdown,
  DailySummaryPayload,
  FinanceData,
  FinanceTransaction,
  FocusDailyBucket,
  FocusSession,
  FocusStudioData,
  Habit,
  JournalEntry,
  JournalSummary,
  MaintenanceItem,
  NoteItem,
  Project,
  RecurringBill,
  ReleaseUpdateInfo,
  SelfCareConfig,
  SelfCareDayLog,
  SelfCareOverviewPayload,
  Settings,
  TaskRecord,
  Template,
  TimelineEvent,
  Todo,
  ToggleTodoResult,
  WorkspaceProfile,
  WorkspaceRegistryState,
} from "./types";

const STORAGE_KEY = "lw_multiclient_store_v1";

interface LocalStoreState {
  settings: Settings;
  workspaces: WorkspaceRegistryState;
  projects: Project[];
  todos: Todo[];
  templates: Template[];
  tasks: TaskRecord[];
  habits: Habit[];
  countdowns: Countdown[];
  notes: NoteItem[];
  finance: FinanceData;
  backupConfig: BackupConfig;
  focusSessions: FocusSession[];
  manualTimeline: TimelineEvent[];
  selfCareConfig: SelfCareConfig;
  selfCareLogs: Record<string, SelfCareDayLog>;
  maintenance: MaintenanceItem[];
  journal: Record<string, JournalEntry>;
  breakLockConfig: BreakLockConfig;
  connectors: ConnectorDefinition[];
}

function nowIso(): string {
  return new Date().toISOString();
}

function todayYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function genId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function addDaysYmd(baseYmd: string, delta: number): string {
  const [y, m, d] = baseYmd.split("-").map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, (d || 1) + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate(),
  ).padStart(2, "0")}`;
}

function makeDefaultDayLog(date: string): SelfCareDayLog {
  return {
    date,
    waterMl: 0,
    waterCups: 0,
    waterEvents: [],
    eyeRestCount: 0,
    stretchCount: 0,
    breathingMins: 0,
    breathingCount: 0,
    walkCount: 0,
    energyLevel: 4,
    moodTag: "平稳",
    resetLog: [],
  };
}

function buildDefaultState(): LocalStoreState {
  const now = nowIso();
  const today = todayYmd();
  const storageRoot = isHarmonyRuntime() ? "HarmonyOS/AppSandbox/LifeWork" : "Browser/LocalStorage/LifeWork";

  const defaultWorkspaces: WorkspaceRegistryState = {
    schemaVersion: 5,
    activeWorkspaceId: "generic-work",
    profiles: [
      {
        id: "personal",
        name: "纯个人生活模式",
        companyName: "",
        description: "专注生活日程、番茄专注、身心修整、财务记账与 92 款离线百宝箱。",
        mode: "personal",
        icon: "Home",
        color: "#ec4899",
        enabledPlugins: [],
        navGroupTitle: "",
        customLinks: [],
        workStartTime: "09:00",
        workEndTime: "18:00",
        rdRatioTarget: 0.7,
        builtin: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "generic-work",
        name: "通用职场模式",
        companyName: "通用工作空间",
        description: "适用于非 GS 的全行业与跨终端（Windows / macOS / Linux / 鸿蒙）通用工作台，GS 公司专属插件默认关闭。",
        mode: "generic",
        icon: "Briefcase",
        color: "#0ea5e9",
        enabledPlugins: [...UNIVERSAL_DEFAULT_PLUGIN_IDS],
        navGroupTitle: "工作",
        customLinks: [],
        workStartTime: "09:00",
        workEndTime: "17:30",
        rdRatioTarget: 0.7,
        builtin: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
  };

  return {
    settings: {
      dataRoot: storageRoot,
      dataRootResolved: storageRoot,
      portable: false,
      cookies: [],
      lastUser: null,
      worktime: {
        ip: "devops.example.local",
        space_id: "1",
        role_name: "开发",
        branch_ref: "master",
        branch_user_tag: "meng",
        branch_default_reviewers: {},
        wechat_config: {
          enabled: false,
          mode: "webhook",
          url: "",
          sys_flag: "",
          sys_id: "",
          sys_id_pass: "",
          user_type: "2",
          target_erp: "",
          webhook_url: "",
          auto_notify_report: false,
          auto_notify_mr: false,
          template_report: "",
          template_mr: "",
          template_test: "",
          template_miss: "",
        },
        miss_check_members: [],
        branch_projects: [],
        uat_default_handler: {},
      },
    },
    workspaces: defaultWorkspaces,
    projects: [
      {
        id: "proj-work-default",
        name: "日常工作",
        kind: "work",
        icon: "Briefcase",
        color: "#2563eb",
        builtin: true,
        createdAt: now,
        parentId: null,
      },
      {
        id: "proj-life-default",
        name: "个人生活",
        kind: "life",
        icon: "Heart",
        color: "#10b981",
        builtin: true,
        createdAt: now,
        parentId: null,
      },
    ],
    todos: [],
    templates: [],
    tasks: [],
    habits: [
      {
        id: "habit-water",
        name: "每日足量饮水",
        icon: "Droplets",
        color: "#0ea5e9",
        frequency: "daily",
        targetPerWeek: 7,
        reminderTime: "10:00",
        archived: false,
        createdAt: now,
        checkins: [],
      },
    ],
    countdowns: [],
    notes: [],
    finance: {
      monthlyBudget: 5000,
      transactions: [],
      recurringBills: [],
    },
    backupConfig: {
      tasks: [],
      history: [],
    },
    focusSessions: [],
    manualTimeline: [],
    selfCareConfig: {
      waterGoalMl: 2000,
      cupSizeMl: 250,
      eyeRestGoal: 4,
    },
    selfCareLogs: {
      [today]: makeDefaultDayLog(today),
    },
    maintenance: [],
    journal: {},
    breakLockConfig: { ...DEFAULT_BREAK_LOCK_CONFIG },
    connectors: [],
  };
}

let cachedState: LocalStoreState | null = null;

function loadStore(): LocalStoreState {
  if (cachedState) return cachedState;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalStoreState>;
      const def = buildDefaultState();
      cachedState = {
        ...def,
        ...parsed,
        settings: { ...def.settings, ...(parsed.settings ?? {}) },
        finance: { ...def.finance, ...(parsed.finance ?? {}) },
        selfCareConfig: { ...def.selfCareConfig, ...(parsed.selfCareConfig ?? {}) },
        breakLockConfig: { ...def.breakLockConfig, ...(parsed.breakLockConfig ?? {}) },
      };
      return cachedState;
    }
  } catch {
    // ignore corrupted localStorage and re-init cleanly
  }
  cachedState = buildDefaultState();
  saveStore(cachedState);
  return cachedState;
}

function saveStore(state: LocalStoreState): void {
  cachedState = state;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota error
  }
}

function buildCnDayInfo(ymd: string): CnDayInfo {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  const wd = dt.getDay();
  const names = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const isWeekend = wd === 0 || wd === 6;
  return {
    is_workday: !isWeekend,
    day_type: isWeekend ? "weekend" : "workday",
    label: isWeekend ? "周末" : "班",
    weekday_str: names[wd] ?? "周一",
  };
}

function buildFocusStudioData(state: LocalStoreState, days: number): FocusStudioData {
  const today = todayYmd();
  const cutoff = addDaysYmd(today, -Math.max(1, days));
  const sessions = [...state.focusSessions]
    .filter((s) => s.date >= cutoff)
    .sort((a, b) => (b.startedAt || b.date).localeCompare(a.startedAt || a.date));

  const focusOnly = state.focusSessions.filter((s) => s.mode === "focus");
  const todayFocus = focusOnly.filter((s) => s.date === today);
  const weekCutoff = addDaysYmd(today, -6);
  const weekFocus = focusOnly.filter((s) => s.date >= weekCutoff);

  const daily7d: FocusDailyBucket[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = addDaysYmd(today, -i);
    const list = focusOnly.filter((s) => s.date === d);
    daily7d.push({
      date: d,
      focusMins: list.reduce((acc, x) => acc + x.actualMins, 0),
      workMins: list.filter((x) => x.domain === "work").reduce((a, x) => a + x.actualMins, 0),
      lifeMins: list.filter((x) => x.domain === "life").reduce((a, x) => a + x.actualMins, 0),
      selfCareMins: list
        .filter((x) => x.domain === "self_care")
        .reduce((a, x) => a + x.actualMins, 0),
      count: list.length,
    });
  }

  let streakDays = 0;
  for (let i = 0; i < 365; i += 1) {
    const d = addDaysYmd(today, -i);
    if (focusOnly.some((s) => s.date === d && s.actualMins > 0)) {
      streakDays += 1;
    } else if (i > 0) {
      break;
    }
  }

  const topMap = new Map<string, { title: string; domain: FocusSession["domain"]; taskCode?: string | null; totalMins: number; count: number }>();
  for (const s of weekFocus) {
    const key = `${s.domain}:${s.title}`;
    const prev = topMap.get(key) ?? {
      title: s.title,
      domain: s.domain,
      taskCode: s.taskCode ?? null,
      totalMins: 0,
      count: 0,
    };
    prev.totalMins += s.actualMins;
    prev.count += 1;
    topMap.set(key, prev);
  }

  return {
    sessions,
    stats: {
      today,
      todayFocusMins: todayFocus.reduce((a, x) => a + x.actualMins, 0),
      todayWorkMins: todayFocus
        .filter((x) => x.domain === "work")
        .reduce((a, x) => a + x.actualMins, 0),
      todayLifeMins: todayFocus
        .filter((x) => x.domain === "life")
        .reduce((a, x) => a + x.actualMins, 0),
      todaySelfCareMins: todayFocus
        .filter((x) => x.domain === "self_care")
        .reduce((a, x) => a + x.actualMins, 0),
      todayCompletedCount: todayFocus.filter((x) => x.completed).length,
      weekFocusMins: weekFocus.reduce((a, x) => a + x.actualMins, 0),
      weekCompletedCount: weekFocus.filter((x) => x.completed).length,
      totalFocusMins: focusOnly.reduce((a, x) => a + x.actualMins, 0),
      totalCompletedCount: focusOnly.filter((x) => x.completed).length,
      streakDays,
      daily7d,
      topTasks: [...topMap.values()].sort((a, b) => b.totalMins - a.totalMins).slice(0, 6),
    },
  };
}

function buildDailySummary(state: LocalStoreState, date: string): DailySummaryPayload {
  const focusEvents: TimelineEvent[] = state.focusSessions
    .filter((s) => s.date === date && s.mode === "focus")
    .map((s) => ({
      id: `focus-${s.id}`,
      date: s.date,
      startTime: (s.startedAt || "09:00").slice(11, 16) || "09:00",
      endTime: (s.endedAt || "09:25").slice(11, 16) || "09:25",
      durationMins: s.actualMins,
      domain: s.domain,
      source: "pomodoro",
      title: s.title,
      detail: s.note,
      refId: s.todoId ?? s.taskCode ?? null,
      tags: ["专注"],
      completed: s.completed,
      editable: false,
    }));

  const manualEvents = state.manualTimeline.filter((e) => e.date === date);
  const events = [...focusEvents, ...manualEvents].sort((a, b) =>
    a.startTime.localeCompare(b.startTime),
  );

  const workMins = events
    .filter((e) => e.domain === "work")
    .reduce((acc, e) => acc + e.durationMins, 0);
  const lifeMins = events
    .filter((e) => e.domain === "life")
    .reduce((acc, e) => acc + e.durationMins, 0);
  const selfCareMins = events
    .filter((e) => e.domain === "self_care")
    .reduce((acc, e) => acc + e.durationMins, 0);
  const totalTrackedMins = workMins + lifeMins + selfCareMins;

  const dayTodos = state.todos.filter((t) => !t.date || t.date === date);
  const todosDone = dayTodos.filter((t) => t.done).length;
  const workProjIds = new Set(
    state.projects.filter((p) => p.kind === "work").map((p) => p.id),
  );
  const workTodosDone = dayTodos.filter((t) => t.done && workProjIds.has(t.projectId)).length;
  const lifeTodosDone = todosDone - workTodosDone;
  const activeHabits = state.habits.filter((h) => !h.archived);
  const habitsDone = activeHabits.filter((h) => h.checkins.includes(date)).length;
  const hasJournal = Boolean(state.journal[date]?.content?.trim());

  const activeWs =
    state.workspaces.profiles.find((p) => p.id === state.workspaces.activeWorkspaceId) ??
    state.workspaces.profiles[0];
  const companyLabel = activeWs?.companyName || activeWs?.name || "LifeWork";

  const workLines = events
    .filter((e) => e.domain === "work")
    .map((e) => `- ${e.startTime}-${e.endTime} ${e.title}（${e.durationMins} 分钟）`);
  const doneTodoLines = dayTodos
    .filter((t) => t.done && workProjIds.has(t.projectId))
    .map((t) => `- [x] ${t.title}`);

  const workReportMd = [
    `# ${date} 工作日报 · ${companyLabel}`,
    "",
    `- 工作投入时长：${workMins} 分钟`,
    `- 完成工作待办：${workTodosDone} 项`,
    ...(workLines.length ? ["", "## 专注与时间线", ...workLines] : []),
    ...(doneTodoLines.length ? ["", "## 已完成待办", ...doneTodoLines] : []),
  ].join("\n");

  const fullReviewMd = [
    `# ${date} 每日复盘`,
    "",
    `- 总记录时长：${totalTrackedMins} 分钟（工作 ${workMins}m / 生活 ${lifeMins}m / 身心 ${selfCareMins}m）`,
    `- 待办完成：${todosDone} / ${dayTodos.length} · 习惯打卡：${habitsDone} / ${activeHabits.length}`,
    "",
    ...events.map((e) => `- [${e.domain}] ${e.startTime}-${e.endTime} ${e.title} (${e.durationMins}m)`),
  ].join("\n");

  return {
    date,
    events,
    metrics: {
      totalTrackedMins,
      workMins,
      lifeMins,
      selfCareMins,
      workSharePct: totalTrackedMins ? Math.round((workMins / totalTrackedMins) * 100) : 0,
      lifeSharePct: totalTrackedMins ? Math.round((lifeMins / totalTrackedMins) * 100) : 0,
      selfCareSharePct: totalTrackedMins ? Math.round((selfCareMins / totalTrackedMins) * 100) : 0,
      pomodoroCount: focusEvents.length,
      pomodoroMins: focusEvents.reduce((a, e) => a + e.durationMins, 0),
      manualBlockCount: manualEvents.length,
      todosDone,
      todosTotal: dayTodos.length,
      workTodosDone,
      lifeTodosDone,
      habitsDone,
      habitsTotal: activeHabits.length,
      hasJournal,
    },
    workReportMd,
    fullReviewMd,
  };
}

function buildSelfCareOverview(state: LocalStoreState): SelfCareOverviewPayload {
  const today = todayYmd();
  const todayLog = state.selfCareLogs[today] ?? makeDefaultDayLog(today);
  const recent7d: SelfCareDayLog[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = addDaysYmd(today, -i);
    recent7d.push(state.selfCareLogs[d] ?? makeDefaultDayLog(d));
  }
  const soonLimit = addDaysYmd(today, 7);
  const overdueMaintenanceCount = state.maintenance.filter(
    (m) => m.nextDueDate && m.nextDueDate < today,
  ).length;
  const dueSoonMaintenanceCount = state.maintenance.filter(
    (m) => m.nextDueDate && m.nextDueDate >= today && m.nextDueDate <= soonLimit,
  ).length;

  return {
    today,
    config: state.selfCareConfig,
    todayLog,
    recent7d,
    maintenance: state.maintenance,
    overdueMaintenanceCount,
    dueSoonMaintenanceCount,
  };
}

function compareSemver(a: string, b: string): boolean {
  const parse = (v: string) =>
    v
      .replace(/^v/i, "")
      .split(".")
      .map((x) => Number.parseInt(x, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i += 1) {
    if ((pb[i] ?? 0) !== (pa[i] ?? 0)) return (pb[i] ?? 0) > (pa[i] ?? 0);
  }
  return false;
}

export async function invokeWebFallback<T>(
  cmd: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const state = loadStore();

  switch (cmd) {
    case "get_settings":
      return state.settings as T;
    case "save_settings": {
      const next = (args.settings as Settings) ?? state.settings;
      state.settings = { ...state.settings, ...next };
      saveStore(state);
      return state.settings as T;
    }
    case "choose_data_root": {
      const path = String(args.path ?? "").trim();
      if (path) {
        state.settings.dataRoot = path;
        state.settings.dataRootResolved = path;
        saveStore(state);
      }
      return state.settings as T;
    }

    // Workspaces
    case "get_workspaces":
      return state.workspaces as T;
    case "switch_workspace": {
      const profileId = String(args.profileId ?? "");
      if (state.workspaces.profiles.some((p) => p.id === profileId)) {
        state.workspaces.activeWorkspaceId = profileId;
        saveStore(state);
      }
      return state.workspaces as T;
    }
    case "upsert_workspace": {
      const prof = args.profile as WorkspaceProfile;
      const now = nowIso();
      const id = prof.id?.trim() || genId("ws");
      const normalized: WorkspaceProfile = {
        ...prof,
        id,
        createdAt: prof.createdAt || now,
        updatedAt: now,
      };
      const idx = state.workspaces.profiles.findIndex((p) => p.id === id);
      if (idx >= 0) state.workspaces.profiles[idx] = normalized;
      else state.workspaces.profiles.push(normalized);
      saveStore(state);
      return state.workspaces as T;
    }
    case "delete_workspace": {
      const profileId = String(args.profileId ?? "");
      state.workspaces.profiles = state.workspaces.profiles.filter(
        (p) => p.id !== profileId || p.builtin,
      );
      if (!state.workspaces.profiles.some((p) => p.id === state.workspaces.activeWorkspaceId)) {
        state.workspaces.activeWorkspaceId = state.workspaces.profiles[0]?.id ?? "generic-work";
      }
      saveStore(state);
      return state.workspaces as T;
    }
    case "toggle_workspace_plugin": {
      const profileId = String(args.profileId ?? "");
      const pluginId = String(args.pluginId ?? "").trim();
      const enabled = Boolean(args.enabled);
      const prof = state.workspaces.profiles.find((p) => p.id === profileId);
      if (prof && prof.mode !== "personal") {
        const set = new Set(prof.enabledPlugins);
        if (pluginId === PLUGIN_GS_SUITE) {
          if (enabled) {
            set.add(PLUGIN_GS_SUITE);
            for (const sub of GS_SUB_PLUGIN_IDS) set.add(sub);
          } else {
            set.delete(PLUGIN_GS_SUITE);
            for (const sub of GS_SUB_PLUGIN_IDS) set.delete(sub);
          }
        } else if (isGsSubPlugin(pluginId)) {
          if (enabled) {
            set.add(PLUGIN_GS_SUITE);
            set.add(pluginId);
          } else {
            set.delete(pluginId);
            if (!GS_SUB_PLUGIN_IDS.some((sub) => set.has(sub))) {
              set.delete(PLUGIN_GS_SUITE);
            }
          }
        } else if (enabled) {
          set.add(pluginId);
        } else {
          set.delete(pluginId);
        }
        prof.enabledPlugins = [...set];
        prof.updatedAt = nowIso();
        saveStore(state);
      }
      return state.workspaces as T;
    }
    case "export_company_pack": {
      const profileId = String(args.profileId ?? state.workspaces.activeWorkspaceId);
      const prof =
        state.workspaces.profiles.find((p) => p.id === profileId) ?? state.workspaces.profiles[0];
      return JSON.stringify(
        {
          schemaVersion: 1,
          exportedAt: nowIso(),
          profile: prof,
        },
        null,
        2,
      ) as T;
    }
    case "import_company_pack": {
      const raw = String(args.packJson ?? "{}");
      const parsed = JSON.parse(raw) as { profile?: WorkspaceProfile };
      if (parsed.profile) {
        const now = nowIso();
        const id = parsed.profile.id || genId("ws");
        const next: WorkspaceProfile = {
          ...parsed.profile,
          id,
          builtin: false,
          updatedAt: now,
          createdAt: parsed.profile.createdAt || now,
        };
        const idx = state.workspaces.profiles.findIndex((p) => p.id === id);
        if (idx >= 0) state.workspaces.profiles[idx] = next;
        else state.workspaces.profiles.push(next);
        if (args.activate) state.workspaces.activeWorkspaceId = id;
        saveStore(state);
      }
      return state.workspaces as T;
    }
    case "list_installed_packs":
      return [] as T;

    // Projects
    case "list_projects":
      return state.projects as T;
    case "create_project": {
      const input = args.input as {
        name: string;
        kind: Project["kind"];
        icon?: string;
        color?: string;
        parentId?: string | null;
      };
      const proj: Project = {
        id: genId("proj"),
        name: input.name,
        kind: input.kind,
        icon: input.icon || "Folder",
        color: input.color || "#2563eb",
        builtin: false,
        createdAt: nowIso(),
        parentId: input.parentId ?? null,
      };
      state.projects.push(proj);
      saveStore(state);
      return proj as T;
    }
    case "update_project": {
      const proj = args.project as Project;
      const idx = state.projects.findIndex((p) => p.id === proj.id);
      if (idx >= 0) state.projects[idx] = proj;
      saveStore(state);
      return proj as T;
    }
    case "delete_project": {
      const id = String(args.id ?? "");
      state.projects = state.projects.filter((p) => p.id !== id || p.builtin);
      saveStore(state);
      return undefined as T;
    }

    // Todos
    case "list_todos": {
      const q = (args.query ?? null) as {
        projectId?: string | null;
        dateFrom?: string | null;
        dateTo?: string | null;
        includeDone?: boolean;
      } | null;
      let list = [...state.todos];
      if (q?.projectId) list = list.filter((t) => t.projectId === q.projectId);
      if (q?.dateFrom) list = list.filter((t) => !t.date || t.date >= q.dateFrom!);
      if (q?.dateTo) list = list.filter((t) => !t.date || t.date <= q.dateTo!);
      if (q && q.includeDone === false) list = list.filter((t) => !t.done);
      return list as T;
    }
    case "upsert_todo": {
      const todo = args.todo as Todo;
      const id = todo.id?.trim() || genId("todo");
      const next: Todo = {
        ...todo,
        id,
        createdAt: todo.createdAt || nowIso(),
      };
      const idx = state.todos.findIndex((t) => t.id === id);
      if (idx >= 0) state.todos[idx] = next;
      else state.todos.unshift(next);
      saveStore(state);
      return next as T;
    }
    case "delete_todo": {
      const id = String(args.id ?? "");
      state.todos = state.todos.filter((t) => t.id !== id);
      saveStore(state);
      return undefined as T;
    }
    case "toggle_todo": {
      const id = String(args.id ?? "");
      const found = state.todos.find((t) => t.id === id);
      if (!found) throw new Error("未找到待办事项");
      found.done = !found.done;
      found.doneAt = found.done ? nowIso() : null;
      saveStore(state);
      return { todo: found, spawned: null } as ToggleTodoResult as T;
    }
    case "toggle_subtask": {
      const todoId = String(args.todoId ?? "");
      const subtaskId = String(args.subtaskId ?? "");
      const found = state.todos.find((t) => t.id === todoId);
      if (!found) throw new Error("未找到待办事项");
      found.subtasks = found.subtasks.map((s) =>
        s.id === subtaskId ? { ...s, done: !s.done } : s,
      );
      saveStore(state);
      return found as T;
    }
    case "increment_todo_pomodoro": {
      const todoId = String(args.todoId ?? "");
      const found = state.todos.find((t) => t.id === todoId);
      if (!found) throw new Error("未找到待办事项");
      found.pomodoros = (found.pomodoros ?? 0) + 1;
      saveStore(state);
      return found as T;
    }
    case "batch_reschedule_todos": {
      const ids = new Set((args.ids as string[]) ?? []);
      const newDate = (args.newDate as string | null) ?? null;
      const updated: Todo[] = [];
      for (const t of state.todos) {
        if (ids.has(t.id)) {
          t.date = newDate;
          updated.push(t);
        }
      }
      saveStore(state);
      return updated as T;
    }
    case "clear_done_todos": {
      const projectId = (args.projectId as string | null) ?? null;
      const before = state.todos.length;
      state.todos = state.todos.filter((t) => {
        if (!t.done) return true;
        if (projectId && t.projectId !== projectId) return true;
        return false;
      });
      saveStore(state);
      return (before - state.todos.length) as T;
    }

    // Templates
    case "list_templates":
      return state.templates as T;
    case "upsert_template": {
      const tpl = args.template as Template;
      const id = tpl.id?.trim() || genId("tpl");
      const next = { ...tpl, id };
      const idx = state.templates.findIndex((t) => t.id === id);
      if (idx >= 0) state.templates[idx] = next;
      else state.templates.push(next);
      saveStore(state);
      return next as T;
    }
    case "delete_template": {
      const id = String(args.id ?? "");
      state.templates = state.templates.filter((t) => t.id !== id);
      saveStore(state);
      return undefined as T;
    }

    // Tasks Ledger
    case "tasks_list":
      return state.tasks as T;
    case "task_create": {
      const now = nowIso();
      const code = String(args.code ?? "").trim() || `TASK-${Date.now().toString().slice(-5)}`;
      const name = String(args.name ?? "").trim() || code;
      const rec: TaskRecord = {
        code,
        cardId: null,
        name,
        sprint: "",
        sprintStart: "",
        sprintEnd: "",
        startDate: todayYmd(),
        releaseDate: "",
        planTestDate: "",
        status: "进行中",
        progress: 0,
        repos: [],
        branch: "",
        branches: [],
        tags: [],
        notes: "",
        folderName: code,
        createdAt: now,
        updatedAt: now,
        history: [{ at: now, event: "创建任务" }],
      };
      state.tasks.unshift(rec);
      saveStore(state);
      return rec as T;
    }
    case "task_update": {
      const code = String(args.code ?? "");
      const patch = (args.patch as Partial<TaskRecord>) ?? {};
      const found = state.tasks.find((t) => t.code === code);
      if (!found) throw new Error(`未找到任务 ${code}`);
      Object.assign(found, patch, { updatedAt: nowIso() });
      saveStore(state);
      return found as T;
    }

    // Habits & Countdowns
    case "list_habits":
      return state.habits as T;
    case "upsert_habit": {
      const h = args.habit as Habit;
      const id = h.id?.trim() || genId("habit");
      const next: Habit = { ...h, id, createdAt: h.createdAt || nowIso() };
      const idx = state.habits.findIndex((x) => x.id === id);
      if (idx >= 0) state.habits[idx] = next;
      else state.habits.push(next);
      saveStore(state);
      return next as T;
    }
    case "delete_habit": {
      const id = String(args.id ?? "");
      state.habits = state.habits.filter((h) => h.id !== id);
      saveStore(state);
      return undefined as T;
    }
    case "toggle_habit_checkin": {
      const id = String(args.id ?? "");
      const date = String(args.date ?? todayYmd());
      const found = state.habits.find((h) => h.id === id);
      if (!found) throw new Error("未找到习惯");
      if (found.checkins.includes(date)) {
        found.checkins = found.checkins.filter((d) => d !== date);
      } else {
        found.checkins = [...found.checkins, date].sort();
      }
      saveStore(state);
      return found as T;
    }
    case "list_countdowns":
      return state.countdowns as T;
    case "upsert_countdown": {
      const item = args.item as Countdown;
      const id = item.id?.trim() || genId("cd");
      const next: Countdown = { ...item, id, createdAt: item.createdAt || nowIso() };
      const idx = state.countdowns.findIndex((x) => x.id === id);
      if (idx >= 0) state.countdowns[idx] = next;
      else state.countdowns.push(next);
      saveStore(state);
      return next as T;
    }
    case "delete_countdown": {
      const id = String(args.id ?? "");
      state.countdowns = state.countdowns.filter((c) => c.id !== id);
      saveStore(state);
      return undefined as T;
    }

    // Notes
    case "list_notes":
      return state.notes as T;
    case "upsert_note": {
      const note = args.note as NoteItem;
      const now = nowIso();
      const id = note.id?.trim() || genId("note");
      const next: NoteItem = {
        ...note,
        id,
        createdAt: note.createdAt || now,
        updatedAt: now,
      };
      const idx = state.notes.findIndex((n) => n.id === id);
      if (idx >= 0) state.notes[idx] = next;
      else state.notes.unshift(next);
      saveStore(state);
      return next as T;
    }
    case "delete_note": {
      const id = String(args.id ?? "");
      state.notes = state.notes.filter((n) => n.id !== id);
      saveStore(state);
      return undefined as T;
    }
    case "increment_note_copy": {
      const id = String(args.id ?? "");
      const found = state.notes.find((n) => n.id === id);
      if (!found) throw new Error("未找到笔记");
      found.copyCount = (found.copyCount ?? 0) + 1;
      saveStore(state);
      return found as T;
    }

    // Finance
    case "get_finance_data":
      return state.finance as T;
    case "set_monthly_budget": {
      state.finance.monthlyBudget = Number(args.budget ?? 0) || 0;
      saveStore(state);
      return state.finance as T;
    }
    case "upsert_transaction": {
      const tx = args.tx as FinanceTransaction;
      const id = tx.id?.trim() || genId("tx");
      const next: FinanceTransaction = { ...tx, id, createdAt: tx.createdAt || nowIso() };
      const idx = state.finance.transactions.findIndex((t) => t.id === id);
      if (idx >= 0) state.finance.transactions[idx] = next;
      else state.finance.transactions.unshift(next);
      saveStore(state);
      return state.finance as T;
    }
    case "delete_transaction": {
      const id = String(args.id ?? "");
      state.finance.transactions = state.finance.transactions.filter((t) => t.id !== id);
      saveStore(state);
      return state.finance as T;
    }
    case "upsert_recurring_bill": {
      const bill = args.bill as RecurringBill;
      const id = bill.id?.trim() || genId("bill");
      const next: RecurringBill = { ...bill, id };
      const idx = state.finance.recurringBills.findIndex((b) => b.id === id);
      if (idx >= 0) state.finance.recurringBills[idx] = next;
      else state.finance.recurringBills.push(next);
      saveStore(state);
      return state.finance as T;
    }
    case "delete_recurring_bill": {
      const id = String(args.id ?? "");
      state.finance.recurringBills = state.finance.recurringBills.filter((b) => b.id !== id);
      saveStore(state);
      return state.finance as T;
    }
    case "record_recurring_bill_for_month": {
      const billId = String(args.billId ?? "");
      const month = String(args.month ?? todayYmd().slice(0, 7));
      const bill = state.finance.recurringBills.find((b) => b.id === billId);
      if (bill) {
        bill.lastRecordedMonth = month;
        const dd = String(Math.min(28, Math.max(1, bill.dueDay || 1))).padStart(2, "0");
        state.finance.transactions.unshift({
          id: genId("tx"),
          date: `${month}-${dd}`,
          kind: "expense",
          amount: bill.amount,
          category: bill.category,
          account: bill.account,
          note: `${bill.name}（周期账单）`,
          createdAt: nowIso(),
        });
        saveStore(state);
      }
      return state.finance as T;
    }

    // Focus & Daily Timeline
    case "get_focus_studio_data":
      return buildFocusStudioData(state, Number(args.days ?? 30)) as T;
    case "record_focus_session": {
      const session = args.session as FocusSession;
      const id = session.id?.trim() || genId("focus");
      const next: FocusSession = {
        ...session,
        id,
        date: session.date || todayYmd(),
        createdAt: nowIso(),
      };
      state.focusSessions.unshift(next);
      saveStore(state);
      return next as T;
    }
    case "delete_focus_session": {
      const id = String(args.id ?? "");
      state.focusSessions = state.focusSessions.filter((s) => s.id !== id);
      saveStore(state);
      return undefined as T;
    }
    case "upsert_timeline_block": {
      const block = args.block as TimelineEvent;
      const id = block.id?.trim() || genId("blk");
      const next: TimelineEvent = { ...block, id, editable: true, createdAt: nowIso() };
      const idx = state.manualTimeline.findIndex((b) => b.id === id);
      if (idx >= 0) state.manualTimeline[idx] = next;
      else state.manualTimeline.push(next);
      saveStore(state);
      return next as T;
    }
    case "delete_timeline_block": {
      const id = String(args.id ?? "");
      state.manualTimeline = state.manualTimeline.filter((b) => b.id !== id);
      saveStore(state);
      return undefined as T;
    }
    case "get_daily_summary": {
      const date = String(args.date ?? "") || todayYmd();
      return buildDailySummary(state, date) as T;
    }

    // Self-care & Maintenance
    case "get_self_care_overview":
      return buildSelfCareOverview(state) as T;
    case "save_self_care_config": {
      state.selfCareConfig = {
        ...state.selfCareConfig,
        ...(args.config as SelfCareConfig),
      };
      saveStore(state);
      return buildSelfCareOverview(state) as T;
    }
    case "log_self_care_action": {
      const today = todayYmd();
      const log = state.selfCareLogs[today] ?? makeDefaultDayLog(today);
      const kind = String(args.kind ?? "");
      const amount = Number(args.amount ?? 0);
      const time = new Date().toTimeString().slice(0, 5);
      if (kind === "water") {
        const ml = amount || state.selfCareConfig.cupSizeMl || 250;
        log.waterMl = Math.max(0, log.waterMl + ml);
        log.waterCups = Math.max(0, Math.round(log.waterMl / (state.selfCareConfig.cupSizeMl || 250)));
        if (ml > 0) log.waterEvents.push(`${time} +${ml}ml`);
      } else if (kind === "eye") {
        log.eyeRestCount += 1;
        log.resetLog.unshift({ id: genId("rc"), time, kind: "eye", title: "护眼远眺", mins: 2 });
      } else if (kind === "stretch") {
        log.stretchCount += 1;
        log.resetLog.unshift({ id: genId("rc"), time, kind: "stretch", title: "肩颈拉伸", mins: 3 });
      } else if (kind === "breathe") {
        const mins = amount || 3;
        log.breathingCount += 1;
        log.breathingMins += mins;
        log.resetLog.unshift({ id: genId("rc"), time, kind: "breathe", title: "呼吸冥想", mins });
      } else if (kind === "walk") {
        log.walkCount += 1;
        log.resetLog.unshift({ id: genId("rc"), time, kind: "walk", title: "起身走动", mins: 5 });
      } else if (kind === "energy") {
        if (amount > 0) log.energyLevel = Math.min(5, Math.max(1, amount));
        if (args.note) log.moodTag = String(args.note);
      }
      state.selfCareLogs[today] = log;
      saveStore(state);
      return buildSelfCareOverview(state) as T;
    }
    case "upsert_maintenance_item": {
      const item = args.item as MaintenanceItem;
      const id = item.id?.trim() || genId("mnt");
      const lastDone = item.lastDoneDate || todayYmd();
      const nextDue = item.nextDueDate || addDaysYmd(lastDone, Math.max(1, item.cycleDays || 30));
      const next: MaintenanceItem = {
        ...item,
        id,
        lastDoneDate: lastDone,
        nextDueDate: nextDue,
        updatedAt: nowIso(),
        createdAt: item.createdAt || nowIso(),
      };
      const idx = state.maintenance.findIndex((m) => m.id === id);
      if (idx >= 0) state.maintenance[idx] = next;
      else state.maintenance.push(next);
      saveStore(state);
      return buildSelfCareOverview(state) as T;
    }
    case "complete_maintenance_item": {
      const id = String(args.id ?? "");
      const doneDate = String(args.doneDate ?? "") || todayYmd();
      const found = state.maintenance.find((m) => m.id === id);
      if (found) {
        found.lastDoneDate = doneDate;
        found.nextDueDate = addDaysYmd(doneDate, Math.max(1, found.cycleDays || 30));
        found.history = [doneDate, ...(found.history ?? [])].slice(0, 30);
        found.updatedAt = nowIso();
        saveStore(state);
      }
      return buildSelfCareOverview(state) as T;
    }
    case "delete_maintenance_item": {
      const id = String(args.id ?? "");
      state.maintenance = state.maintenance.filter((m) => m.id !== id);
      saveStore(state);
      return buildSelfCareOverview(state) as T;
    }

    // Journal
    case "list_journal_entries": {
      const list: JournalSummary[] = Object.values(state.journal)
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((j) => ({
          date: j.date,
          mood: j.mood,
          energy: j.energy,
          tags: j.tags,
          preview: j.content.slice(0, 120),
          path: j.path,
        }));
      return list as T;
    }
    case "get_journal_entry": {
      const date = String(args.date ?? todayYmd());
      const found = state.journal[date];
      if (found) return found as T;
      return {
        date,
        mood: 4,
        energy: 4,
        tags: [],
        content: "",
        exists: false,
        path: `local://journal/${date}.md`,
      } as JournalEntry as T;
    }
    case "save_journal_entry": {
      const date = String(args.date ?? todayYmd());
      const entry: JournalEntry = {
        date,
        mood: Number(args.mood ?? 4),
        energy: Number(args.energy ?? 4),
        tags: (args.tags as string[]) ?? [],
        content: String(args.content ?? ""),
        exists: true,
        path: `local://journal/${date}.md`,
      };
      state.journal[date] = entry;
      saveStore(state);
      return entry as T;
    }
    case "delete_journal_entry": {
      const date = String(args.date ?? "");
      delete state.journal[date];
      saveStore(state);
      return undefined as T;
    }

    // Backup & Break Lock
    case "get_backup_config":
      return state.backupConfig as T;
    case "get_break_lock_config":
      return state.breakLockConfig as T;
    case "save_break_lock_config": {
      state.breakLockConfig = {
        ...state.breakLockConfig,
        ...(args.config as BreakLockConfig),
      };
      saveStore(state);
      return state.breakLockConfig as T;
    }
    case "enter_break_lock_window":
    case "exit_break_lock_window":
      return undefined as T;

    // Calendar
    case "get_today_cn_info":
      return buildCnDayInfo(todayYmd()) as T;
    case "get_calendar_month_info": {
      const year = Number(args.year ?? new Date().getFullYear());
      const month = Number(args.month ?? new Date().getMonth() + 1);
      const daysInMonth = new Date(year, month, 0).getDate();
      const map: Record<string, CnDayInfo> = {};
      for (let d = 1; d <= daysInMonth; d += 1) {
        const key = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        map[key] = buildCnDayInfo(key);
      }
      return map as T;
    }

    // Connectors
    case "list_connectors":
      return {
        workspaceId: state.workspaces.activeWorkspaceId,
        connectors: state.connectors,
        presets: [],
      } as ConnectorsStatePayload as T;
    case "upsert_connector": {
      const c = args.connector as ConnectorDefinition;
      const id = c.id?.trim() || genId("conn");
      const next: ConnectorDefinition = { ...c, id, updatedAt: nowIso() };
      const idx = state.connectors.findIndex((x) => x.id === id);
      if (idx >= 0) state.connectors[idx] = next;
      else state.connectors.push(next);
      saveStore(state);
      return {
        workspaceId: state.workspaces.activeWorkspaceId,
        connectors: state.connectors,
        presets: [],
      } as ConnectorsStatePayload as T;
    }
    case "delete_connector": {
      const id = String(args.id ?? "");
      state.connectors = state.connectors.filter((c) => c.id !== id);
      saveStore(state);
      return {
        workspaceId: state.workspaces.activeWorkspaceId,
        connectors: state.connectors,
        presets: [],
      } as ConnectorsStatePayload as T;
    }
    case "execute_connector": {
      const def = args.connector as ConnectorDefinition;
      const vals = (args.fieldValues as Record<string, string>) ?? {};
      const render = (tpl: string) =>
        tpl.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (_, k: string) => vals[k] ?? "");
      const resolvedUrl = render(def.url);
      const headers: Record<string, string> = {};
      for (const h of def.headers ?? []) {
        if (h.key.trim()) headers[h.key.trim()] = render(h.value);
      }
      if (def.authType === "bearer" && def.authToken) {
        headers.Authorization = `Bearer ${def.authToken}`;
      } else if (def.authType === "api_key_header" && def.authHeader && def.authToken) {
        headers[def.authHeader] = def.authToken;
      }
      const t0 = performance.now();
      const resp = await fetch(resolvedUrl, {
        method: def.method || "GET",
        headers,
        body: ["POST", "PUT", "PATCH"].includes((def.method || "GET").toUpperCase())
          ? render(def.bodyTemplate || "")
          : undefined,
      });
      const rawBody = await resp.text();
      let prettyJson: string | null = null;
      try {
        prettyJson = JSON.stringify(JSON.parse(rawBody), null, 2);
      } catch {
        prettyJson = null;
      }
      return {
        ok: resp.ok,
        status: resp.status,
        latencyMs: Math.round(performance.now() - t0),
        resolvedUrl,
        rawBody,
        prettyJson,
        extractedJson: prettyJson,
        extractedItems: [],
        error: resp.ok ? null : `HTTP ${resp.status}`,
      } as ConnectorExecutionResult as T;
    }

    // External URL & Release update check
    case "open_external_url": {
      const url = String(args.url ?? "");
      if (url) {
        if (window.lwHarmonyBridge?.openExternalUrl) {
          window.lwHarmonyBridge.openExternalUrl(url);
        } else {
          window.open(url, "_blank", "noopener,noreferrer");
        }
      }
      return undefined as T;
    }
    case "check_latest_release": {
      const plat = detectClientPlatform();
      const resp = await fetch(
        "https://api.github.com/repos/wmsir/worklife-public/releases/latest",
        { headers: { Accept: "application/vnd.github+json" } },
      );
      if (!resp.ok) throw new Error(`GitHub API 返回状态码 ${resp.status}`);
      const data = (await resp.json()) as {
        tag_name?: string;
        html_url?: string;
        published_at?: string;
        body?: string;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      };
      const latest = (data.tag_name ?? APP_VERSION).replace(/^v/i, "");
      const assets = data.assets ?? [];
      const match =
        plat.os === "harmonyos"
          ? assets.find((a) => (a.name || "").toLowerCase().includes("harmony"))
          : plat.os === "macos"
            ? assets.find((a) => (a.name || "").toLowerCase().endsWith(".dmg"))
            : plat.os === "linux"
              ? assets.find((a) => /\.(appimage|deb|rpm)$/i.test(a.name || ""))
              : assets.find((a) => (a.name || "").toLowerCase().endsWith(".exe"));
      return {
        currentVersion: APP_VERSION,
        latestVersion: latest,
        hasUpdate: compareSemver(APP_VERSION, latest),
        releaseUrl: data.html_url || "https://github.com/wmsir/worklife-public/releases",
        downloadUrl: match?.browser_download_url ?? null,
        assetName: match?.name ?? null,
        platformOs: plat.os,
        platformArch: "web",
        publishedAt: data.published_at || "",
        notes: (data.body || "").slice(0, 600),
      } as ReleaseUpdateInfo as T;
    }

    default:
      throw new Error(
        `当前运行环境（${detectClientPlatform().label}）暂不支持桌面底层指令「${cmd}」，请在 Windows / macOS / Linux 桌面客户端中使用此功能。`,
      );
  }
}
