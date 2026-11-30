import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Database,
  FileCode2,
  FolderTree,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../lib/api";
import {
  buildSqlTemplatePair,
  deriveRollbackSql,
  SQL_PRESETS,
  type SqlDialect,
  type SqlPresetId,
} from "../lib/sqlTemplates";
import type { CreateTaskSqlPairResult, TaskSqlChangeType } from "../lib/types";

interface TaskSqlCreateModalProps {
  open: boolean;
  task: { code: string; name?: string; sprint?: string } | null;
  defaultSqlType?: TaskSqlChangeType;
  onClose: () => void;
  onCreated?: (res: CreateTaskSqlPairResult, openAfterCreate: boolean) => void;
}

const DIALECTS: SqlDialect[] = ["MySQL", "Oracle", "PostgreSQL"];

export function TaskSqlCreateModal({
  open,
  task,
  defaultSqlType = "ddl",
  onClose,
  onCreated,
}: TaskSqlCreateModalProps) {
  if (!open || !task) return null;
  return (
    <TaskSqlCreateModalInner
      key={`${task.code}-${defaultSqlType}`}
      task={task}
      defaultSqlType={defaultSqlType}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}

function TaskSqlCreateModalInner({
  task,
  defaultSqlType,
  onClose,
  onCreated,
}: {
  task: { code: string; name?: string; sprint?: string };
  defaultSqlType: TaskSqlChangeType;
  onClose: () => void;
  onCreated?: (res: CreateTaskSqlPairResult, openAfterCreate: boolean) => void;
}) {
  const initPreset: SqlPresetId = defaultSqlType === "ddl" ? "ddl_add_column" : "dml_insert";
  const initPair = useMemo(
    () =>
      buildSqlTemplatePair({
        presetId: initPreset,
        dialect: "MySQL",
        tableName: "t_biz_demo",
        columnName: "biz_status",
        columnType: "VARCHAR(64)",
        comment: task.name || "",
        taskCode: task.code,
      }),
    [initPreset, task.name, task.code],
  );

  const [sqlType, setSqlType] = useState<TaskSqlChangeType>(defaultSqlType);
  const [dialect, setDialect] = useState<SqlDialect>("MySQL");
  const [presetId, setPresetId] = useState<SqlPresetId>(initPreset);
  const [tableName, setTableName] = useState("t_biz_demo");
  const [columnName, setColumnName] = useState("biz_status");
  const [columnType, setColumnType] = useState("VARCHAR(64)");
  const [comment, setComment] = useState(task.name || "");
  const [scriptName, setScriptName] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [forwardSql, setForwardSql] = useState(initPair.forwardSql);
  const [rollbackSql, setRollbackSql] = useState(initPair.rollbackSql);
  const [saving, setSaving] = useState(false);
  const [lastCreated, setLastCreated] = useState<CreateTaskSqlPairResult | null>(null);

  const presetsForType = useMemo(
    () => SQL_PRESETS.filter((p) => p.sqlType === sqlType),
    [sqlType],
  );

  const activePreset = useMemo(
    () => presetsForType.find((p) => p.id === presetId) ?? presetsForType[0],
    [presetsForType, presetId],
  );

  const applyTemplate = (
    nextPresetId: SqlPresetId,
    nextDialect: SqlDialect,
    nextTable: string,
    nextCol: string,
    nextColType: string,
    nextComment: string,
  ) => {
    const pair = buildSqlTemplatePair({
      presetId: nextPresetId,
      dialect: nextDialect,
      tableName: nextTable,
      columnName: nextCol,
      columnType: nextColType,
      comment: nextComment || task.name || "",
      taskCode: task.code,
    });
    setForwardSql(pair.forwardSql);
    setRollbackSql(pair.rollbackSql);
  };

  const handleSwitchType = (nextType: TaskSqlChangeType) => {
    setSqlType(nextType);
    const nextPreset: SqlPresetId = nextType === "ddl" ? "ddl_add_column" : "dml_insert";
    setPresetId(nextPreset);
    applyTemplate(nextPreset, dialect, tableName, columnName, columnType, comment);
  };

  const handleSwitchDialect = (nextDialect: SqlDialect) => {
    setDialect(nextDialect);
    const nextColType =
      columnType === "VARCHAR(64)" || columnType === "VARCHAR2(64)"
        ? nextDialect === "Oracle"
          ? "VARCHAR2(64)"
          : "VARCHAR(64)"
        : columnType;
    setColumnType(nextColType);
    applyTemplate(activePreset.id, nextDialect, tableName, columnName, nextColType, comment);
  };

  const handleSwitchPreset = (nextPresetId: SqlPresetId) => {
    setPresetId(nextPresetId);
    applyTemplate(nextPresetId, dialect, tableName, columnName, columnType, comment);
  };

  const handleDeriveRollback = () => {
    const derived = deriveRollbackSql(sqlType, forwardSql, dialect, tableName || "t_biz_demo");
    setRollbackSql(derived);
    toast.success("已根据正向 SQL 自动推导对应回滚脚本，请核对细节");
  };

  const previewTag = sqlType === "ddl" ? "DDL" : "DML";
  const previewTopic = (scriptName.trim() || tableName.trim() || activePreset.defaultTopicSuffix)
    .replace(/\.sql$/i, "")
    .replace(/\s+/g, "_");
  const previewCode = task.code.trim().slice(0, 32);
  const previewStem = /^\d{2,}[_-]/.test(previewTopic)
    ? previewTopic
    : `01_${previewCode}_${previewTopic}`;
  const previewForwardPath =
    sqlType === "ddl"
      ? `SQL/01_DDL/${previewStem}_${previewTag}.sql`
      : `SQL/02_DML/${previewStem}_${previewTag}.sql`;
  const previewRollbackPath =
    sqlType === "ddl"
      ? `SQL/03_回滚/DDL/${previewStem}_${previewTag}_rollback.sql`
      : `SQL/03_回滚/DML/${previewStem}_${previewTag}_rollback.sql`;

  const handleSubmit = async (openAfterCreate: boolean) => {
    if (!forwardSql.trim()) {
      toast.error(`请填写正向 ${previewTag} SQL 内容`);
      return;
    }
    if (!rollbackSql.trim()) {
      toast.error(`请填写对应的 ${previewTag} 回滚 SQL 内容`);
      return;
    }
    setSaving(true);
    try {
      const res = await api.taskCreateSqlPair({
        code: task.code,
        sqlType,
        scriptName: scriptName.trim() || `${tableName.trim() || "change"}_${activePreset.defaultTopicSuffix}`,
        tableName: tableName.trim(),
        dialect,
        forwardSql,
        rollbackSql,
        overwrite,
      });
      setLastCreated(res);
      toast.success(
        `已生成 ${previewTag} 正向与回滚 SQL：\n${res.forwardRelPath}\n${res.rollbackRelPath}`,
      );
      onCreated?.(res, openAfterCreate);
      if (openAfterCreate) {
        onClose();
      }
    } catch (err) {
      toast.error(`创建 SQL 失败: ${String(err)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="lw-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="lw-modal-panel flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* 弹窗头 */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                创建任务 SQL（DDL / DML + 对应回滚脚本）
              </h3>
              <p className="text-[11px] text-slate-500">
                当前任务：<span className="font-mono font-semibold text-blue-700">{task.code}</span>
                {task.name ? ` · ${task.name}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 主体 */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          {/* 类型切换 + 方言 + 目录结构预览 */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => handleSwitchType("ddl")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      sqlType === "ddl"
                        ? "bg-blue-600 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    DDL 结构变更（建表/加列/索引）
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchType("dml")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      sqlType === "dml"
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    DML 数据变更（增/改/删数据）
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[11px] text-slate-500">方言：</span>
                  {DIALECTS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleSwitchDialect(d)}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                        dialect === d
                          ? "border-blue-300 bg-blue-50 text-blue-700"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {presetsForType.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSwitchPreset(p.id)}
                    title={p.shortDesc}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                      activePreset.id === p.id
                        ? sqlType === "ddl"
                          ? "border-blue-300 bg-blue-100/80 text-blue-800"
                          : "border-emerald-300 bg-emerald-100/80 text-emerald-800"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">目标表名</span>
                  <input
                    type="text"
                    value={tableName}
                    onChange={(e) => setTableName(e.target.value)}
                    placeholder="例如：t_biz_order"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">
                    脚本标识名（留空按表名+操作自动命名）
                  </span>
                  <input
                    type="text"
                    value={scriptName}
                    onChange={(e) => setScriptName(e.target.value)}
                    placeholder="例如：add_order_channel"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                </label>

                {activePreset.needsColumn && (
                  <>
                    <label className="block">
                      <span className="text-[11px] font-medium text-slate-600">涉及字段名</span>
                      <input
                        type="text"
                        value={columnName}
                        onChange={(e) => setColumnName(e.target.value)}
                        placeholder="例如：channel_code"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-medium text-slate-600">字段类型</span>
                      <input
                        type="text"
                        value={columnType}
                        onChange={(e) => setColumnType(e.target.value)}
                        placeholder={dialect === "Oracle" ? "VARCHAR2(64)" : "VARCHAR(64)"}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                      />
                    </label>
                  </>
                )}

                <div className="flex items-end gap-2 sm:col-span-2">
                  <label className="min-w-0 flex-1">
                    <span className="text-[11px] font-medium text-slate-600">变更备注 / 字段注释</span>
                    <input
                      type="text"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="例如：新增渠道来源标识"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      applyTemplate(
                        activePreset.id,
                        dialect,
                        tableName,
                        columnName,
                        columnType,
                        comment,
                      );
                      toast.success("已按上方参数刷新正向与回滚 SQL 模板");
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>按参数生成模板</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 目录结构落盘预览 */}
            <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-slate-900 p-3.5 text-slate-100 lg:col-span-5">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                  <FolderTree className="h-3.5 w-3.5" />
                  <span>任务 SQL 目录规范与本次落盘路径</span>
                </div>
                <pre className="mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed text-slate-300">
{`任务目录/SQL/
├── 01_DDL/            (正向建表/改表/索引)
├── 02_DML/            (正向增/改/删数据)
└── 03_回滚/
    ├── DDL/           (DDL 逆向回滚脚本)
    └── DML/           (DML 逆向回滚脚本)`}
                </pre>
              </div>
              <div className="mt-3 space-y-1.5 rounded-lg bg-slate-800/90 p-2.5 font-mono text-[11px]">
                <div className="flex items-start gap-1.5 text-emerald-300">
                  <span className="shrink-0 rounded bg-emerald-500/20 px-1 text-[10px]">正向</span>
                  <span className="break-all">{previewForwardPath}</span>
                </div>
                <div className="flex items-start gap-1.5 text-amber-300">
                  <span className="shrink-0 rounded bg-amber-500/20 px-1 text-[10px]">回滚</span>
                  <span className="break-all">{previewRollbackPath}</span>
                </div>
                <p className="pt-0.5 font-sans text-[10px] text-slate-400">
                  自动按目录内已有脚本递增序号（01_、02_…），并写入任务头注释与互链路径。
                </p>
              </div>
            </div>
          </div>

          {/* 双栏 SQL 编辑器 */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                  <FileCode2
                    className={`h-3.5 w-3.5 ${sqlType === "ddl" ? "text-blue-600" : "text-emerald-600"}`}
                  />
                  <span>正向 {previewTag} SQL</span>
                </div>
                <span className="text-[11px] text-slate-400">支持直接粘贴真实业务 SQL</span>
              </div>
              <textarea
                value={forwardSql}
                onChange={(e) => setForwardSql(e.target.value)}
                rows={11}
                spellCheck={false}
                placeholder={`在此编写或粘贴正向 ${previewTag} SQL 语句...`}
                className="w-full flex-1 resize-y p-3 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none"
              />
            </div>

            <div className="flex flex-col overflow-hidden rounded-xl border border-amber-200/90 bg-white">
              <div className="flex items-center justify-between border-b border-amber-100 bg-amber-50/70 px-3 py-2">
                <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                  <RotateCcw className="h-3.5 w-3.5 text-amber-600" />
                  <span>对应 {previewTag} 回滚 SQL</span>
                </div>
                <button
                  type="button"
                  onClick={handleDeriveRollback}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100/70"
                >
                  <Sparkles className="h-3 w-3 text-amber-600" />
                  <span>由正向 SQL 自动推导回滚</span>
                </button>
              </div>
              <textarea
                value={rollbackSql}
                onChange={(e) => setRollbackSql(e.target.value)}
                rows={11}
                spellCheck={false}
                placeholder={`在此编写或自动推导对应的 ${previewTag} 回滚 SQL 语句...`}
                className="w-full flex-1 resize-y p-3 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none"
              />
            </div>
          </div>

          {lastCreated && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <div>
                  <div className="font-semibold">已落盘到任务 SQL 目录：</div>
                  <div className="font-mono text-[11px] text-emerald-800">
                    正向：{lastCreated.forwardRelPath} ｜ 回滚：{lastCreated.rollbackRelPath}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  api
                    .taskOpenSubpath(task.code, "SQL")
                    .catch((e) => toast.error(String(e)))
                }
                className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
              >
                打开 SQL 文件夹
              </button>
            </div>
          )}
        </div>

        {/* 底部操作条 */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={overwrite}
              onChange={(e) => setOverwrite(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
            />
            <span>若指定同名脚本已存在则覆盖</span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              关闭
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit(false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>仅创建（继续新建下一组）</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>创建并打开编辑</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
