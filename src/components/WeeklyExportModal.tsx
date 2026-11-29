import { useEffect, useMemo, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  HelpCircle,
  Loader2,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import { api } from "../lib/api";
import { getTaskProgress } from "../lib/taskFilter";
import type {
  TaskRecord,
  Todo,
  WeeklyExportConfig,
  WeeklyExportLayout,
  WeeklyExportPreset,
  WeeklyTaskFieldKey,
  WeeklyTaskNote,
} from "../lib/types";
import {
  BUILTIN_WEEKLY_PRESETS,
  WEEKLY_FIELD_META,
  buildConfiguredWeeklyReport,
  extractTaskMdSummary,
  getFieldLabel,
  normalizeWeeklyExportConfig,
} from "../lib/weeklyExport";

interface WeeklyExportModalProps {
  open: boolean;
  onClose: () => void;
  reportKey: string;
  startDate: string;
  endDate: string;
  tasks: TaskRecord[];
  completedTodos: Todo[];
  inProgressTodos: Todo[];
  nextPlanTodos: Todo[];
  totalPomodoros: number;
  config: WeeklyExportConfig;
  onConfigChange: (next: WeeklyExportConfig) => void;
  onSaveConfig: (next: WeeklyExportConfig) => Promise<WeeklyExportConfig>;
  onApplyToEditor: (generatedText: string) => void;
}

export function WeeklyExportModal({
  open,
  onClose,
  reportKey,
  startDate,
  endDate,
  tasks,
  completedTodos,
  inProgressTodos,
  nextPlanTodos,
  totalPomodoros,
  config,
  onConfigChange,
  onSaveConfig,
  onApplyToEditor,
}: WeeklyExportModalProps) {
  const [previewView, setPreviewView] = useState<"rendered" | "source">("rendered");
  const [creatingPreset, setCreatingPreset] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState("");
  const [savingCfg, setSavingCfg] = useState(false);
  const [exportingFmt, setExportingFmt] = useState<"csv" | "text" | null>(null);
  const [mdSummaries, setMdSummaries] = useState<Map<string, string[]>>(() => new Map());

  const cfg = useMemo(() => normalizeWeeklyExportConfig(config), [config]);
  const currentNotes = useMemo(
    () => cfg.taskNotesByReport[reportKey] ?? {},
    [cfg.taskNotesByReport, reportKey],
  );

  const needsMdSummary = cfg.fields.includes("mdSummary");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !needsMdSummary || tasks.length === 0) return;
    let cancelled = false;
    void Promise.allSettled(
      tasks.slice(0, 20).map(async (tk) => {
        const raw = await api.taskReadMd(tk.code);
        return [tk.code, extractTaskMdSummary(raw)] as const;
      }),
    ).then((results) => {
      if (cancelled) return;
      const map = new Map<string, string[]>();
      for (const r of results) {
        if (r.status === "fulfilled" && r.value[1].length > 0) {
          map.set(r.value[0], r.value[1]);
        }
      }
      setMdSummaries(map);
    });
    return () => {
      cancelled = true;
    };
  }, [open, needsMdSummary, tasks]);

  const rendered = useMemo(
    () =>
      buildConfiguredWeeklyReport({
        config: cfg,
        reportKey,
        startDate,
        endDate,
        tasks,
        taskNotes: currentNotes,
        mdSummaries,
        completedTodos,
        inProgressTodos,
        nextPlanTodos,
        totalPomodoros,
      }),
    [
      cfg,
      reportKey,
      startDate,
      endDate,
      tasks,
      currentNotes,
      mdSummaries,
      completedTodos,
      inProgressTodos,
      nextPlanTodos,
      totalPomodoros,
    ],
  );

  if (!open) return null;

  const showIssueEditor = cfg.fields.includes("issue") || cfg.fields.includes("needHelp");

  const updateCfg = (patch: Partial<WeeklyExportConfig>, clearPreset = false) => {
    onConfigChange(
      normalizeWeeklyExportConfig({
        ...cfg,
        ...patch,
        activePresetId: clearPreset ? "" : (patch.activePresetId ?? cfg.activePresetId),
      }),
    );
  };

  const applyPreset = (preset: WeeklyExportPreset) => {
    onConfigChange(
      normalizeWeeklyExportConfig({
        ...cfg,
        activePresetId: preset.id,
        fields: [...preset.fields],
        layout: preset.layout,
        sections: { ...preset.sections },
        defaultIssue: preset.defaultIssue,
        defaultNeedHelp: preset.defaultNeedHelp,
      }),
    );
  };

  const toggleField = (field: WeeklyTaskFieldKey) => {
    const exists = cfg.fields.includes(field);
    if (exists) {
      if (cfg.fields.length <= 1) {
        toast.warning("至少保留一个导出字段");
        return;
      }
      updateCfg({ fields: cfg.fields.filter((f) => f !== field) }, true);
    } else {
      updateCfg({ fields: [...cfg.fields, field] }, true);
    }
  };

  const moveField = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= cfg.fields.length) return;
    const nextFields = [...cfg.fields];
    const [item] = nextFields.splice(idx, 1);
    nextFields.splice(target, 0, item);
    updateCfg({ fields: nextFields }, true);
  };

  const updateTaskNote = (code: string, patch: Partial<WeeklyTaskNote>) => {
    const prevNote: WeeklyTaskNote = currentNotes[code] ?? {
      issue: "",
      needHelp: false,
      helpDetail: "",
    };
    const nextNote: WeeklyTaskNote = { ...prevNote, ...patch };
    const nextReportNotes = { ...currentNotes };
    if (!nextNote.issue.trim() && !nextNote.needHelp && !nextNote.helpDetail.trim()) {
      delete nextReportNotes[code];
    } else {
      nextReportNotes[code] = nextNote;
    }
    const nextByReport = { ...cfg.taskNotesByReport };
    if (Object.keys(nextReportNotes).length === 0) {
      delete nextByReport[reportKey];
    } else {
      nextByReport[reportKey] = nextReportNotes;
    }
    onConfigChange({
      ...cfg,
      taskNotesByReport: nextByReport,
    });
  };

  const handleClearReportNotes = () => {
    if (Object.keys(currentNotes).length === 0) return;
    const nextByReport = { ...cfg.taskNotesByReport };
    delete nextByReport[reportKey];
    onConfigChange({ ...cfg, taskNotesByReport: nextByReport });
    toast.success(`已清空 ${reportKey} 的问题与协助备注`);
  };

  const handleSaveNewPreset = async () => {
    const name = presetNameInput.trim();
    if (!name) {
      toast.warning("请输入方案名称");
      return;
    }
    const newPreset: WeeklyExportPreset = {
      id: `custom-${Date.now()}`,
      name,
      fields: [...cfg.fields],
      layout: cfg.layout,
      sections: { ...cfg.sections },
      defaultIssue: cfg.defaultIssue,
      defaultNeedHelp: cfg.defaultNeedHelp,
    };
    const nextCfg = normalizeWeeklyExportConfig({
      ...cfg,
      activePresetId: newPreset.id,
      customPresets: [newPreset, ...cfg.customPresets],
    });
    setCreatingPreset(false);
    setPresetNameInput("");
    try {
      await onSaveConfig(nextCfg);
      toast.success(`已保存导出方案「${name}」`);
    } catch (err) {
      toast.error(`保存方案失败: ${String(err)}`);
    }
  };

  const handleDeletePreset = async (id: string) => {
    const nextCfg = normalizeWeeklyExportConfig({
      ...cfg,
      activePresetId: cfg.activePresetId === id ? "" : cfg.activePresetId,
      customPresets: cfg.customPresets.filter((p) => p.id !== id),
    });
    try {
      await onSaveConfig(nextCfg);
      toast.success("已删除自定义导出方案");
    } catch (err) {
      toast.error(`删除方案失败: ${String(err)}`);
    }
  };

  const handlePersistOnly = async () => {
    setSavingCfg(true);
    try {
      await onSaveConfig(cfg);
      toast.success("周报导出配置与任务备注已保存");
    } catch (err) {
      toast.error(`保存配置失败: ${String(err)}`);
    } finally {
      setSavingCfg(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rendered.text);
      void onSaveConfig(cfg).catch(() => {});
      toast.success("已复制配置化周报内容到剪贴板");
    } catch (err) {
      toast.error(`复制失败: ${String(err)}`);
    }
  };

  const handleExportFile = async (format: "csv" | "md" | "txt") => {
    const baseName = (reportKey || "weekly-report").trim() || "weekly-report";
    const filterName =
      format === "csv" ? "CSV 表格 (Excel 可打开)" : format === "txt" ? "纯文本文件" : "Markdown 文档";
    try {
      const picked = await save({
        title: `导出周报 (${format.toUpperCase()})`,
        defaultPath: `${baseName}.${format}`,
        filters: [{ name: filterName, extensions: [format] }],
      });
      if (!picked) return;

      setExportingFmt(format === "csv" ? "csv" : "text");
      await onSaveConfig(cfg).catch(() => {});
      const savedPath = await api.exportWeeklyReportFile({
        key: baseName,
        format,
        content: rendered.text,
        headers: rendered.headers,
        rows: rendered.rows,
        targetPath: picked,
      });
      toast.success(`已导出至：${savedPath}`, {
        action: {
          label: "打开文件",
          onClick: () => {
            void api.openLocalPath(savedPath).catch((e) => toast.error(String(e)));
          },
        },
      });
    } catch (err) {
      toast.error(`导出失败: ${String(err)}`);
    } finally {
      setExportingFmt(null);
    }
  };

  const handleApplyToEditor = async () => {
    await onSaveConfig(cfg).catch(() => {});
    onApplyToEditor(rendered.text);
    onClose();
  };

  const textFormat: "md" | "txt" = cfg.layout === "plain" ? "txt" : "md";

  return (
    <div
      className="lw-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lw-modal-panel flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  周报导出字段配置与预览
                </h2>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                  {reportKey}
                </span>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                  已纳入 {tasks.length} 个任务
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                自由勾选导出列与排序（支持任务编号、任务名称、进度%、遇到的问题、是否需要协助等），配置与任务备注会自动记忆。
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导出配置弹窗"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body split */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-slate-100 lg:grid-cols-[440px_1fr] lg:divide-x lg:divide-y-0">
          {/* Left: Configuration & Per-task notes */}
          <div className="min-h-0 space-y-4 overflow-y-auto bg-slate-50/40 p-4 text-xs">
            {/* 1. Presets */}
            <section className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">导出方案预设</span>
                <button
                  type="button"
                  onClick={() => setCreatingPreset((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-blue-600 hover:bg-blue-50"
                >
                  <Plus className="h-3 w-3" />
                  <span>存为新方案</span>
                </button>
              </div>

              {creatingPreset && (
                <div className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/50 p-1.5">
                  <input
                    type="text"
                    value={presetNameInput}
                    onChange={(e) => setPresetNameInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleSaveNewPreset();
                    }}
                    placeholder="输入方案名称（如：部门周会汇报）"
                    className="min-w-0 flex-1 rounded-md border border-blue-200 bg-white px-2 py-1 text-[11px] focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveNewPreset()}
                    className="shrink-0 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
                  >
                    保存
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {BUILTIN_WEEKLY_PRESETS.map((preset) => {
                  const active = cfg.activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? "border-blue-500 bg-blue-600 text-white shadow-2xs"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                      <span>{preset.name}</span>
                    </button>
                  );
                })}
                {cfg.customPresets.map((preset) => {
                  const active = cfg.activePresetId === preset.id;
                  return (
                    <div
                      key={preset.id}
                      className={`inline-flex items-center rounded-lg border text-[11px] font-medium transition ${
                        active
                          ? "border-indigo-500 bg-indigo-600 text-white"
                          : "border-indigo-200 bg-indigo-50/60 text-indigo-700"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => applyPreset(preset)}
                        className="px-2 py-1"
                      >
                        {preset.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePreset(preset.id)}
                        title="删除此自定义方案"
                        className={`pr-1.5 pl-0.5 opacity-75 hover:opacity-100 ${
                          active ? "text-white" : "text-indigo-500 hover:text-red-600"
                        }`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 2. Fields & Column Order */}
            <section className="space-y-2.5 rounded-xl border border-slate-200/80 bg-white p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  选择任务字段（{cfg.fields.length}/{WEEKLY_FIELD_META.length}）
                </span>
                <span className="text-[10px] text-slate-400">可下方调整导出顺序</span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {WEEKLY_FIELD_META.map((meta) => {
                  const checked = cfg.fields.includes(meta.key);
                  return (
                    <label
                      key={meta.key}
                      title={meta.hint}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-[11px] transition ${
                        checked
                          ? "border-blue-200 bg-blue-50/60 font-medium text-blue-900"
                          : "border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleField(meta.key)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span className="truncate">{meta.label}</span>
                    </label>
                  );
                })}
              </div>

              {/* Order */}
              <div className="space-y-1 border-t border-slate-100 pt-2">
                <div className="text-[11px] font-medium text-slate-500">已选列顺序</div>
                <div className="flex flex-wrap gap-1.5">
                  {cfg.fields.map((f, idx) => (
                    <div
                      key={f}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700"
                    >
                      <span className="font-mono text-[10px] text-slate-400">{idx + 1}.</span>
                      <span className="font-medium">{getFieldLabel(f)}</span>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveField(idx, -1)}
                        title="前移一列"
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowUp className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === cfg.fields.length - 1}
                        onClick={() => moveField(idx, 1)}
                        title="后移一列"
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowDown className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {showIssueEditor && (
                <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2">
                  <label className="block">
                    <span className="text-[10px] text-slate-500">未填“问题”默认文案</span>
                    <input
                      type="text"
                      value={cfg.defaultIssue}
                      onChange={(e) => updateCfg({ defaultIssue: e.target.value })}
                      placeholder="无"
                      className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px] focus:border-blue-500 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-500">无需协助默认文案</span>
                    <input
                      type="text"
                      value={cfg.defaultNeedHelp}
                      onChange={(e) => updateCfg({ defaultNeedHelp: e.target.value })}
                      placeholder="否"
                      className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px] focus:border-blue-500 focus:outline-none"
                    />
                  </label>
                </div>
              )}
            </section>

            {/* 3. Layout & Optional Sections */}
            <section className="space-y-2.5 rounded-xl border border-slate-200/80 bg-white p-3">
              <div>
                <div className="mb-1.5 font-semibold text-slate-800">导出排版格式</div>
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                  {(
                    [
                      { id: "table", label: "Markdown 表格" },
                      { id: "list", label: "简洁列表" },
                      { id: "plain", label: "纯文本" },
                    ] as { id: WeeklyExportLayout; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateCfg({ layout: opt.id }, true)}
                      className={`rounded-md py-1 font-medium transition ${
                        cfg.layout === opt.id
                          ? "bg-white text-blue-700 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1 border-t border-slate-100 pt-2">
                <div className="mb-1 font-semibold text-slate-800">附加板块</div>
                {(
                  [
                    { key: "includeHeader", label: "标题与统计周期" },
                    { key: "includeCompletedTodos", label: "工作待办完成清单" },
                    { key: "includeNextPlan", label: "下阶段计划与跟进" },
                    { key: "includeSummaryIssue", label: "文末汇总需协调/协助事项" },
                    { key: "includePomodoro", label: "番茄专注数据统计" },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700"
                  >
                    <input
                      type="checkbox"
                      checked={cfg.sections[item.key]}
                      onChange={(e) =>
                        updateCfg(
                          {
                            sections: {
                              ...cfg.sections,
                              [item.key]: e.target.checked,
                            },
                          },
                          true,
                        )
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </section>

            {/* 4. Per-task Issues & Need Help */}
            {showIssueEditor && (
              <section className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    逐任务填写「问题 / 协助」({tasks.length})
                  </span>
                  {Object.keys(currentNotes).length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearReportNotes}
                      className="text-[10px] text-slate-500 hover:text-red-600"
                    >
                      清空本周备注
                    </button>
                  )}
                </div>

                {tasks.length === 0 ? (
                  <div className="py-3 text-center text-[11px] text-slate-400">
                    左侧任务列表当前未选中任何任务
                  </div>
                ) : (
                  <div className="space-y-2">
                    {tasks.map((tk) => {
                      const note = currentNotes[tk.code] ?? {
                        issue: "",
                        needHelp: false,
                        helpDetail: "",
                      };
                      const pct = getTaskProgress(tk);
                      return (
                        <div
                          key={tk.code}
                          className={`space-y-1.5 rounded-lg border p-2 transition ${
                            note.needHelp
                              ? "border-amber-300 bg-amber-50/40"
                              : "border-slate-200/80 bg-slate-50/40"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="shrink-0 font-mono text-[10px] font-semibold text-blue-700">
                                  {tk.code}
                                </span>
                                <span className="lw-nums shrink-0 rounded bg-slate-200/70 px-1.5 py-0 text-[10px] font-medium text-slate-700">
                                  {pct}%
                                </span>
                              </div>
                              <div
                                className="mt-0.5 truncate text-[11px] font-medium text-slate-800"
                                title={tk.name}
                              >
                                {tk.name || "（未命名任务）"}
                              </div>
                            </div>

                            {cfg.fields.includes("needHelp") && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateTaskNote(tk.code, { needHelp: !note.needHelp })
                                }
                                className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition ${
                                  note.needHelp
                                    ? "border-amber-400 bg-amber-100 text-amber-800"
                                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                }`}
                              >
                                <HelpCircle className="h-3 w-3" />
                                <span>{note.needHelp ? "需要协助" : "无需协助"}</span>
                              </button>
                            )}
                          </div>

                          {cfg.fields.includes("issue") && (
                            <input
                              type="text"
                              value={note.issue}
                              onChange={(e) =>
                                updateTaskNote(tk.code, { issue: e.target.value })
                              }
                              placeholder={`遇到的问题（留空默认「${cfg.defaultIssue.trim() || "无"}」）`}
                              className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-blue-500 focus:outline-none"
                            />
                          )}

                          {cfg.fields.includes("needHelp") && note.needHelp && (
                            <input
                              type="text"
                              value={note.helpDetail}
                              onChange={(e) =>
                                updateTaskNote(tk.code, { helpDetail: e.target.value })
                              }
                              placeholder="需要哪方面协助或对接人（选填，将显示为：是（说明））"
                              className="w-full rounded-md border border-amber-300 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-amber-500 focus:outline-none"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Right: Live Preview & Export Actions */}
          <div className="flex min-h-0 flex-col bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                <span className="font-semibold text-slate-800">实时导出预览</span>
                <span>·</span>
                <span>字段：{cfg.fields.map(getFieldLabel).join(" / ")}</span>
              </div>

              {cfg.layout !== "plain" && (
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPreviewView("rendered")}
                    className={`rounded-md px-2.5 py-0.5 font-medium ${
                      previewView === "rendered"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    效果预览
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewView("source")}
                    className={`rounded-md px-2.5 py-0.5 font-medium ${
                      previewView === "source"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Markdown 源码
                  </button>
                </div>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {cfg.layout === "plain" || previewView === "source" ? (
                <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50/70 p-4 font-mono text-xs leading-relaxed text-slate-800">
                  {rendered.text}
                </pre>
              ) : (
                <div className="text-sm leading-relaxed text-slate-800 [&_blockquote]:border-l-4 [&_blockquote]:border-amber-300 [&_blockquote]:bg-amber-50/50 [&_blockquote]:px-3 [&_blockquote]:py-1.5 [&_h1]:mb-3 [&_h1]:text-lg [&_h1]:font-bold [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:border-b [&_h2]:border-slate-100 [&_h2]:pb-1 [&_h2]:text-base [&_h2]:font-semibold [&_li]:my-0.5 [&_p]:my-2 [&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_table]:text-xs [&_td]:border [&_td]:border-slate-200 [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-semibold [&_ul]:list-disc [&_ul]:pl-5">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{rendered.text}</ReactMarkdown>
                </div>
              )}
            </div>

            {/* Footer actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingCfg}
                  onClick={() => void handlePersistOnly()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {savingCfg ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5 text-slate-500" />
                  )}
                  <span>保存配置</span>
                </button>
                <button
                  type="button"
                  onClick={() => void api.openWeeklyReportsDir().catch((e) => toast.error(String(e)))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-slate-500" />
                  <span>周报目录</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>复制内容</span>
                </button>

                <button
                  type="button"
                  disabled={exportingFmt !== null}
                  onClick={() => void handleExportFile("csv")}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                >
                  {exportingFmt === "csv" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                  )}
                  <span>导出 CSV (Excel)</span>
                </button>

                <button
                  type="button"
                  disabled={exportingFmt !== null}
                  onClick={() => void handleExportFile(textFormat)}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-50"
                >
                  {exportingFmt === "text" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : textFormat === "md" ? (
                    <Download className="h-3.5 w-3.5" />
                  ) : (
                    <FileText className="h-3.5 w-3.5" />
                  )}
                  <span>{textFormat === "md" ? "导出 .md" : "导出 .txt"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleApplyToEditor()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-2xs hover:bg-blue-700"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>写入周报编辑器</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
