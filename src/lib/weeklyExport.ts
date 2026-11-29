import { getTaskProgress } from "./taskFilter";
import type {
  TaskRecord,
  Todo,
  WeeklyExportConfig,
  WeeklyExportLayout,
  WeeklyExportPreset,
  WeeklyReportSections,
  WeeklyTaskFieldKey,
  WeeklyTaskNote,
} from "./types";

export interface WeeklyFieldMeta {
  key: WeeklyTaskFieldKey;
  label: string;
  columnHeader: string;
  hint: string;
}

export const WEEKLY_FIELD_META: WeeklyFieldMeta[] = [
  { key: "code", label: "任务编号", columnHeader: "任务编号", hint: "如 TASK-0001" },
  { key: "name", label: "任务名称", columnHeader: "任务名称", hint: "需求/任务标题" },
  { key: "progress", label: "进度百分比", columnHeader: "进度", hint: "0% ~ 100%" },
  { key: "issue", label: "遇到的问题", columnHeader: "遇到的问题", hint: "按任务填写，默认「无」" },
  { key: "needHelp", label: "是否需要协助", columnHeader: "是否需要协助", hint: "是/否 + 协助说明" },
  { key: "status", label: "当前状态", columnHeader: "状态", hint: "未开始/进行中/已提测/已发版" },
  { key: "sprint", label: "所属迭代", columnHeader: "所属迭代", hint: "迭代名称" },
  { key: "dates", label: "提测/发版日期", columnHeader: "计划日期", hint: "计划提测与发版时间" },
  { key: "repos", label: "关联仓库", columnHeader: "关联仓库", hint: "关联的代码仓库" },
  { key: "mdSummary", label: "修改方案要点", columnHeader: "修改方案要点", hint: "读取需求描述.md要点" },
];

const FIELD_META_MAP = new Map<WeeklyTaskFieldKey, WeeklyFieldMeta>(
  WEEKLY_FIELD_META.map((m) => [m.key, m]),
);

const VALID_FIELD_KEYS = new Set<WeeklyTaskFieldKey>(WEEKLY_FIELD_META.map((m) => m.key));

export const DEFAULT_WEEKLY_FIELDS: WeeklyTaskFieldKey[] = [
  "code",
  "name",
  "progress",
  "issue",
  "needHelp",
];

export const BUILTIN_WEEKLY_PRESETS: WeeklyExportPreset[] = [
  {
    id: "compact",
    name: "精简进度汇报（含编号）",
    fields: ["code", "name", "progress", "issue", "needHelp"],
    layout: "table",
    sections: {
      includeHeader: true,
      includeCompletedTodos: false,
      includeNextPlan: false,
      includeSummaryIssue: false,
      includePomodoro: false,
    },
    defaultIssue: "无",
    defaultNeedHelp: "否",
  },
  {
    id: "minimal",
    name: "极简汇报（不含编号）",
    fields: ["name", "progress", "issue", "needHelp"],
    layout: "table",
    sections: {
      includeHeader: true,
      includeCompletedTodos: false,
      includeNextPlan: false,
      includeSummaryIssue: false,
      includePomodoro: false,
    },
    defaultIssue: "无",
    defaultNeedHelp: "否",
  },
  {
    id: "standard_table",
    name: "完整任务进度表",
    fields: ["code", "name", "status", "progress", "dates", "issue", "needHelp"],
    layout: "table",
    sections: {
      includeHeader: true,
      includeCompletedTodos: true,
      includeNextPlan: true,
      includeSummaryIssue: true,
      includePomodoro: false,
    },
    defaultIssue: "无",
    defaultNeedHelp: "否",
  },
  {
    id: "standard_list",
    name: "标准研发周报",
    fields: [
      "code",
      "status",
      "name",
      "progress",
      "dates",
      "repos",
      "mdSummary",
      "issue",
      "needHelp",
    ],
    layout: "list",
    sections: {
      includeHeader: true,
      includeCompletedTodos: true,
      includeNextPlan: true,
      includeSummaryIssue: true,
      includePomodoro: true,
    },
    defaultIssue: "无",
    defaultNeedHelp: "否",
  },
];

export function defaultWeeklySections(): WeeklyReportSections {
  return {
    includeHeader: true,
    includeCompletedTodos: false,
    includeNextPlan: false,
    includeSummaryIssue: false,
    includePomodoro: false,
  };
}

export function defaultWeeklyExportConfig(): WeeklyExportConfig {
  return {
    activePresetId: "compact",
    fields: [...DEFAULT_WEEKLY_FIELDS],
    layout: "table",
    sections: defaultWeeklySections(),
    defaultIssue: "无",
    defaultNeedHelp: "否",
    customPresets: [],
    taskNotesByReport: {},
  };
}

function normalizeFields(raw: unknown): WeeklyTaskFieldKey[] {
  if (!Array.isArray(raw)) return [...DEFAULT_WEEKLY_FIELDS];
  const seen = new Set<WeeklyTaskFieldKey>();
  const out: WeeklyTaskFieldKey[] = [];
  for (const item of raw) {
    if (
      typeof item === "string" &&
      VALID_FIELD_KEYS.has(item as WeeklyTaskFieldKey) &&
      !seen.has(item as WeeklyTaskFieldKey)
    ) {
      const k = item as WeeklyTaskFieldKey;
      seen.add(k);
      out.push(k);
    }
  }
  return out.length > 0 ? out : [...DEFAULT_WEEKLY_FIELDS];
}

function normalizeLayout(raw: unknown): WeeklyExportLayout {
  return raw === "table" || raw === "list" || raw === "plain" ? raw : "table";
}

function normalizeSections(raw?: Partial<WeeklyReportSections> | null): WeeklyReportSections {
  const def = defaultWeeklySections();
  if (!raw || typeof raw !== "object") return def;
  return {
    includeHeader: typeof raw.includeHeader === "boolean" ? raw.includeHeader : def.includeHeader,
    includeCompletedTodos: Boolean(raw.includeCompletedTodos),
    includeNextPlan: Boolean(raw.includeNextPlan),
    includeSummaryIssue: Boolean(raw.includeSummaryIssue),
    includePomodoro: Boolean(raw.includePomodoro),
  };
}

export function normalizeWeeklyExportConfig(
  raw?: Partial<WeeklyExportConfig> | null,
): WeeklyExportConfig {
  const def = defaultWeeklyExportConfig();
  if (!raw || typeof raw !== "object") return def;
  const customPresets = Array.isArray(raw.customPresets)
    ? raw.customPresets
        .filter((p): p is WeeklyExportPreset => Boolean(p && typeof p === "object" && p.id && p.name))
        .map((p) => ({
          id: String(p.id),
          name: String(p.name),
          fields: normalizeFields(p.fields),
          layout: normalizeLayout(p.layout),
          sections: normalizeSections(p.sections),
          defaultIssue: typeof p.defaultIssue === "string" ? p.defaultIssue : "无",
          defaultNeedHelp: typeof p.defaultNeedHelp === "string" ? p.defaultNeedHelp : "否",
        }))
    : [];

  return {
    activePresetId:
      typeof raw.activePresetId === "string" ? raw.activePresetId : def.activePresetId,
    fields: normalizeFields(raw.fields),
    layout: normalizeLayout(raw.layout),
    sections: normalizeSections(raw.sections),
    defaultIssue: typeof raw.defaultIssue === "string" ? raw.defaultIssue : def.defaultIssue,
    defaultNeedHelp:
      typeof raw.defaultNeedHelp === "string" ? raw.defaultNeedHelp : def.defaultNeedHelp,
    customPresets,
    taskNotesByReport:
      raw.taskNotesByReport && typeof raw.taskNotesByReport === "object"
        ? raw.taskNotesByReport
        : {},
  };
}

export function getFieldLabel(key: WeeklyTaskFieldKey): string {
  return FIELD_META_MAP.get(key)?.label ?? key;
}

export function getFieldHeader(key: WeeklyTaskFieldKey): string {
  return FIELD_META_MAP.get(key)?.columnHeader ?? key;
}

function escapeMdCell(val: string): string {
  return val.replace(/\|/g, "\\|").replace(/\r?\n/g, "<br/>");
}

function formatTaskDates(tk: TaskRecord): string {
  const parts: string[] = [];
  if (tk.planTestDate) parts.push(`提测 ${tk.planTestDate}`);
  if (tk.releaseDate) parts.push(`发版 ${tk.releaseDate}`);
  return parts.join(" / ");
}

function getTaskFieldValue(
  tk: TaskRecord,
  field: WeeklyTaskFieldKey,
  note: WeeklyTaskNote | undefined,
  mdSummaries: Map<string, string[]>,
  defaultIssue: string,
  defaultNeedHelp: string,
  emptyFallback = "-",
): string {
  switch (field) {
    case "code":
      return tk.code?.trim() || emptyFallback;
    case "name":
      return tk.name?.trim() || "（未命名任务）";
    case "progress":
      return `${getTaskProgress(tk)}%`;
    case "status":
      return tk.status?.trim() || emptyFallback;
    case "issue": {
      const txt = note?.issue?.trim();
      return txt || defaultIssue || "无";
    }
    case "needHelp": {
      if (note?.needHelp) {
        const detail = note.helpDetail?.trim();
        return detail ? `是（${detail}）` : "是";
      }
      return defaultNeedHelp || "否";
    }
    case "sprint":
      return tk.sprint?.trim() || emptyFallback;
    case "dates":
      return formatTaskDates(tk) || emptyFallback;
    case "repos":
      return tk.repos.length > 0 ? tk.repos.join(", ") : emptyFallback;
    case "mdSummary": {
      const notes = mdSummaries.get(tk.code);
      return notes && notes.length > 0 ? notes.join("；") : emptyFallback;
    }
  }
}

export interface BuildConfiguredWeeklyReportInput {
  config: WeeklyExportConfig;
  reportKey: string;
  startDate: string;
  endDate: string;
  tasks: TaskRecord[];
  taskNotes: Record<string, WeeklyTaskNote>;
  mdSummaries: Map<string, string[]>;
  completedTodos: Todo[];
  inProgressTodos: Todo[];
  nextPlanTodos: Todo[];
  totalPomodoros: number;
}

export interface ConfiguredWeeklyReportOutput {
  text: string;
  headers: string[];
  rows: string[][];
}

export function buildConfiguredWeeklyReport(
  input: BuildConfiguredWeeklyReportInput,
): ConfiguredWeeklyReportOutput {
  const cfg = normalizeWeeklyExportConfig(input.config);
  const defIssue = cfg.defaultIssue.trim() || "无";
  const defHelp = cfg.defaultNeedHelp.trim() || "否";
  const fields = cfg.fields;
  const headers = fields.map((f) => getFieldHeader(f));

  const rows = input.tasks.map((tk) => {
    const note = input.taskNotes[tk.code];
    return fields.map((f) =>
      getTaskFieldValue(tk, f, note, input.mdSummaries, defIssue, defHelp, "-"),
    );
  });

  const lines: string[] = [];
  const isPlain = cfg.layout === "plain";
  const periodTxt = `${input.startDate} ~ ${input.endDate}`;

  if (cfg.sections.includeHeader) {
    lines.push(
      isPlain
        ? `${input.reportKey} 工作周报 (${periodTxt})`
        : `# ${input.reportKey} 工作周报 (${periodTxt})`,
      "",
    );
  }

  lines.push(isPlain ? "【研发任务进展】" : "## 一、研发任务进展");

  if (input.tasks.length === 0) {
    lines.push(isPlain ? "（当前过滤条件下暂无纳入周报的研发任务）" : "- （当前过滤条件下暂无纳入周报的研发任务）");
  } else if (cfg.layout === "table") {
    lines.push(`| ${headers.map(escapeMdCell).join(" | ")} |`);
    lines.push(`| ${headers.map(() => "---").join(" | ")} |`);
    for (const row of rows) {
      lines.push(`| ${row.map(escapeMdCell).join(" | ")} |`);
    }
  } else if (cfg.layout === "list") {
    input.tasks.forEach((tk, idx) => {
      const note = input.taskNotes[tk.code];
      const leadParts: string[] = [];
      const detailLines: string[] = [];
      for (const f of fields) {
        const val = getTaskFieldValue(tk, f, note, input.mdSummaries, defIssue, defHelp, "-");
        if (f === "status") {
          leadParts.push(`[${val}]`);
        } else if (f === "code") {
          leadParts.push(val);
        } else if (f === "name") {
          leadParts.push(val);
        } else if (f === "progress") {
          leadParts.push(`（进度 ${val}）`);
        } else {
          detailLines.push(`  - ${getFieldLabel(f)}：${val}`);
        }
      }
      const head =
        leadParts.length > 0 ? `**${leadParts.join(" ")}**` : `**任务 ${idx + 1}**`;
      lines.push(`${idx + 1}. ${head}`);
      for (const dl of detailLines) {
        lines.push(dl);
      }
    });
  } else {
    input.tasks.forEach((tk, idx) => {
      const note = input.taskNotes[tk.code];
      const parts = fields.map((f) => {
        const val = getTaskFieldValue(tk, f, note, input.mdSummaries, defIssue, defHelp, "无");
        return `${getFieldLabel(f)}：${val}`;
      });
      lines.push(`${idx + 1}. ${parts.join(" ｜ ")}`);
    });
  }

  if (cfg.sections.includeCompletedTodos) {
    lines.push(
      "",
      isPlain
        ? `【工作待办完成清单 (${input.completedTodos.length} 项)】`
        : `## 工作待办完成清单 (${input.completedTodos.length} 项)`,
    );
    if (input.completedTodos.length === 0) {
      lines.push(isPlain ? "（本周期暂未勾选完成的工作待办）" : "- （本周期暂未勾选完成的工作待办）");
    } else {
      for (const td of input.completedTodos) {
        const meta: string[] = [];
        if (td.taskCode) meta.push(td.taskCode);
        if (td.tags.length > 0) meta.push(td.tags.map((g) => `#${g}`).join(" "));
        const suffix = meta.length > 0 ? `（${meta.join(" · ")}）` : "";
        lines.push(isPlain ? `- [已完成] ${td.title}${suffix}` : `- [x] ${td.title}${suffix}`);
      }
    }
  }

  if (cfg.sections.includeNextPlan) {
    const planCount = input.inProgressTodos.length + input.nextPlanTodos.length;
    lines.push(
      "",
      isPlain ? `【下阶段计划与跟进 (${planCount} 项)】` : `## 下阶段计划与跟进 (${planCount} 项)`,
    );
    if (planCount === 0) {
      lines.push(isPlain ? "- 继续跟进迭代开发与测试验证工作" : "- 继续跟进迭代开发与测试验证工作");
    } else {
      for (const td of input.nextPlanTodos) {
        lines.push(isPlain ? `- ${td.date} · ${td.title}` : `- [ ] ${td.date} · ${td.title}`);
      }
      for (const td of input.inProgressTodos.slice(0, 10)) {
        lines.push(
          isPlain
            ? `- ${td.date || "待排期"} · ${td.title}`
            : `- [ ] ${td.date || "待排期"} · ${td.title}`,
        );
      }
    }
  }

  if (cfg.sections.includeSummaryIssue) {
    lines.push("", isPlain ? "【整体问题总结与需协调事项】" : "## 整体问题总结与需协调事项");
    const needHelpItems = input.tasks.filter((tk) => input.taskNotes[tk.code]?.needHelp);
    if (needHelpItems.length === 0) {
      lines.push(isPlain ? "- 本周期整体进度正常，暂无需额外协调事项" : "- 本周期整体进度正常，暂无需额外协调事项");
    } else {
      for (const tk of needHelpItems) {
        const note = input.taskNotes[tk.code];
        const helpTxt = note?.helpDetail?.trim() || note?.issue?.trim() || "需协助跟进";
        lines.push(`- ${tk.code} ${tk.name}：${helpTxt}`);
      }
    }
  }

  if (cfg.sections.includePomodoro && input.totalPomodoros > 0) {
    const hours = Math.round(((input.totalPomodoros * 25) / 60) * 10) / 10;
    lines.push(
      "",
      isPlain
        ? `专注数据：本周期工作事项共投入 ${input.totalPomodoros} 个番茄钟（约 ${hours} 小时）。`
        : `> 🍅 专注数据：本周期工作事项共投入 **${input.totalPomodoros}** 个番茄钟（约 ${hours} 小时）。`,
    );
  }

  return {
    text: `${lines.join("\n")}\n`,
    headers,
    rows,
  };
}

export function extractTaskMdSummary(mdText: string): string[] {
  const lines = mdText.split(/\r?\n/);
  let inSection = false;
  const out: string[] = [];
  for (const raw of lines) {
    const t = raw.trim();
    if (/^##\s+/.test(t)) {
      inSection = /修改方案|解决方案|改动内容/.test(t);
      continue;
    }
    if (!inSection) continue;
    if (/^#{1,6}\s*/.test(t)) continue;
    if (!t || t.startsWith("<!--") || /^[-*]\s*$/.test(t)) continue;
    if (/^[-*_]{3,}$/.test(t) || /^\|[-\s|:]+\|$/.test(t)) continue;
    if (/^-\s*\[\s*[xX ]?\s*\]\s*$/.test(t)) continue;
    if (
      /^(待填写|暂无|请填写|1\.\s*$|-\s*涉?及模块[:：]?\s*$|背景[:：]?$|目标[:：]?$|验收标准[:：]?$|按实际修改填写)/.test(
        t,
      )
    ) {
      continue;
    }
    const clean = t.replace(/^[-*•]\s*/, "").trim();
    if (clean.length > 2) {
      out.push(clean);
      if (out.length >= 3) break;
    }
  }
  return out;
}
