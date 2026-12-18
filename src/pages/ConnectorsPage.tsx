import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Layers,
  Loader2,
  Play,
  Plug,
  Plus,
  Save,
  Settings2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import { confirmDialog } from "../components/ConfirmDialog";
import { api } from "../lib/api";
import { todayYmd } from "../lib/date";
import type {
  ConnectorDefinition,
  ConnectorExecutionResult,
  ConnectorField,
  ConnectorHeader,
  ConnectorsStatePayload,
  ExtractedConnectorItem,
} from "../lib/types";
import { useAppStore } from "../store/appStore";

function emptyConnector(): ConnectorDefinition {
  return {
    id: "",
    name: "新建企业连接器",
    category: "自定义接口",
    description: "",
    method: "GET",
    url: "https://",
    authType: "none",
    authHeader: "X-API-Key",
    authToken: "",
    headers: [{ key: "Accept", value: "application/json" }],
    bodyTemplate: "",
    responseExtractPath: "$",
    itemTitleField: "title",
    itemSubtitleField: "",
    itemUrlField: "url",
    fields: [],
    timeoutSecs: 15,
  };
}

function methodBadgeCls(method: string): string {
  switch (method.toUpperCase()) {
    case "POST":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70";
    case "PUT":
    case "PATCH":
      return "bg-amber-50 text-amber-800 ring-1 ring-amber-200/70";
    case "DELETE":
      return "bg-rose-50 text-rose-700 ring-1 ring-rose-200/70";
    default:
      return "bg-blue-50 text-blue-700 ring-1 ring-blue-200/70";
  }
}

export function ConnectorsPage() {
  const { activeWorkspace, projects, upsertTodo } = useAppStore(
    useShallow((s) => ({
      activeWorkspace: s.activeWorkspace,
      projects: s.projects,
      upsertTodo: s.upsertTodo,
    })),
  );

  const [payload, setPayload] = useState<ConnectorsStatePayload | null>(null);
  const [selectedId, setSelectedId] = useState<string>("");
  const [draft, setDraft] = useState<ConnectorDefinition>(emptyConnector());
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [editorOpen, setEditorOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [execResult, setExecResult] = useState<ConnectorExecutionResult | null>(null);
  const [resultTab, setResultTab] = useState<"items" | "extracted" | "raw">("items");

  useEffect(() => {
    let active = true;
    api
      .listConnectors()
      .then((res) => {
        if (!active) return;
        setPayload(res);
        if (res.connectors.length > 0) {
          const first = res.connectors[0];
          setSelectedId(first.id);
          setDraft(structuredClone(first));
          const initVals: Record<string, string> = {};
          for (const f of first.fields) initVals[f.key] = f.defaultValue;
          setFieldValues(initVals);
        } else if (res.presets.length > 0) {
          const firstPreset = { ...structuredClone(res.presets[0]), id: "" };
          setSelectedId("");
          setDraft(firstPreset);
          const initVals: Record<string, string> = {};
          for (const f of firstPreset.fields) initVals[f.key] = f.defaultValue;
          setFieldValues(initVals);
          setEditorOpen(true);
        }
      })
      .catch((err) => {
        if (active) toast.error(`加载连接器失败: ${err}`);
      });
    return () => {
      active = false;
    };
  }, [activeWorkspace?.id]);

  const selectConnector = (c: ConnectorDefinition, openEditor = false) => {
    setSelectedId(c.id);
    setDraft(structuredClone(c));
    const initVals: Record<string, string> = {};
    for (const f of c.fields) initVals[f.key] = f.defaultValue;
    setFieldValues(initVals);
    setExecResult(null);
    setEditorOpen(openEditor);
  };

  const handleInstallPreset = async (preset: ConnectorDefinition) => {
    try {
      const cloned: ConnectorDefinition = {
        ...structuredClone(preset),
        id: "",
      };
      const updated = await api.upsertConnector(cloned);
      setPayload(updated);
      const created = updated.connectors[0];
      if (created) {
        selectConnector(created, false);
      }
      toast.success(`已将「${preset.name}」安装到当前工作空间`);
    } catch (err) {
      toast.error(`安装预设失败: ${err}`);
    }
  };

  const handleSave = async () => {
    if (!draft.name.trim() || !draft.url.trim()) {
      toast.error("连接器名称与请求 URL 不能为空");
      return;
    }
    setSaving(true);
    try {
      const updated = await api.upsertConnector(draft);
      setPayload(updated);
      const matched =
        updated.connectors.find((c) => c.id === draft.id) ?? updated.connectors[0];
      if (matched) {
        setSelectedId(matched.id);
        setDraft(structuredClone(matched));
      }
      toast.success("连接器配置已保存（按工作空间独立隔离）");
    } catch (err) {
      toast.error(`保存失败: ${err}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: ConnectorDefinition) => {
    const ok = await confirmDialog({
      title: `删除连接器「${c.name}」？`,
      description: "将从当前工作空间移除此连接器配置，不影响其他公司工作空间。",
      confirmText: "删除",
      tone: "danger",
    });
    if (!ok) return;
    try {
      const updated = await api.deleteConnector(c.id);
      setPayload(updated);
      if (updated.connectors.length > 0) {
        selectConnector(updated.connectors[0], false);
      } else {
        selectConnector(emptyConnector(), true);
      }
      toast.success("已删除连接器");
    } catch (err) {
      toast.error(`删除失败: ${err}`);
    }
  };

  const handleExecute = async () => {
    if (!draft.url.trim()) {
      toast.error("请先填写请求 URL");
      return;
    }
    setRunning(true);
    try {
      const res = await api.executeConnector(draft, fieldValues);
      setExecResult(res);
      setResultTab(res.extractedItems.length > 0 ? "items" : res.extractedJson ? "extracted" : "raw");
      if (res.ok) {
        toast.success(`请求成功 (${res.status} · ${res.latencyMs}ms)`);
      } else {
        toast.warning(res.error || `请求返回状态码 ${res.status}`);
      }
    } catch (err) {
      toast.error(`执行失败: ${err}`);
    } finally {
      setRunning(false);
    }
  };

  const handleImportTodo = async (item: ExtractedConnectorItem) => {
    const targetProjectId =
      projects.find((p) => p.id === "work")?.id ?? projects[0]?.id ?? "life";
    try {
      await upsertTodo({
        projectId: targetProjectId,
        title: item.title,
        date: todayYmd(),
        note: [item.subtitle, item.url].filter(Boolean).join(" | "),
        tags: [draft.category || "连接器"],
        priority: 2,
      });
      toast.success(`已导入到今日待办：${item.title}`);
    } catch (err) {
      toast.error(`导入失败: ${err}`);
    }
  };

  const updateHeader = (idx: number, patch: Partial<ConnectorHeader>) => {
    setDraft((prev) => ({
      ...prev,
      headers: prev.headers.map((h, i) => (i === idx ? { ...h, ...patch } : h)),
    }));
  };

  const updateField = (idx: number, patch: Partial<ConnectorField>) => {
    setDraft((prev) => ({
      ...prev,
      fields: prev.fields.map((f, i) => (i === idx ? { ...f, ...patch } : f)),
    }));
  };

  const savedConnectors = useMemo(() => payload?.connectors ?? [], [payload]);
  const presets = useMemo(() => payload?.presets ?? [], [payload]);

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-8">
      {/* 顶部栏 */}
      <div className="lw-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
            <Plug className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                跨公司零代码连接器
              </h1>
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 ring-1 ring-blue-200/70">
                当前空间：{activeWorkspace?.name || "默认工作空间"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              无需写代码即可对接任意公司/行业的飞书、钉钉、企微、GitLab、GitHub、Jira 或 ERP/OA 接口，支持{" "}
              <code className="lw-kbd">{"{{work_report}}"}</code> 一键发日报与 JSONPath 提取转待办。
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/workspaces"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Layers className="h-3.5 w-3.5 text-indigo-600" />
            <span>外部脚本 / .xyplugin 插件</span>
          </Link>
          <button
            type="button"
            onClick={() => selectConnector(emptyConnector(), true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-2xs hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新建连接器</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 左 4 列：已配置连接器 + 行业预设模板 */}
        <div className="space-y-5 lg:col-span-4">
          <section className="lw-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">
                当前空间连接器 ({savedConnectors.length})
              </span>
              <span className="text-[11px] text-slate-400">切换公司自动隔离</span>
            </div>
            {savedConnectors.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                暂未保存连接器，可点击下方行业预设一键安装
              </div>
            ) : (
              <div className="space-y-2">
                {savedConnectors.map((c) => {
                  const active = selectedId === c.id;
                  return (
                    <div
                      key={c.id}
                      onClick={() => selectConnector(c, false)}
                      className={`group flex cursor-pointer items-start justify-between gap-2 rounded-xl border p-3 transition ${
                        active
                          ? "border-blue-500 bg-blue-50/60 shadow-2xs"
                          : "border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0 text-[10px] font-bold ${methodBadgeCls(
                              c.method,
                            )}`}
                          >
                            {c.method}
                          </span>
                          <span className="truncate text-xs font-semibold text-slate-900">
                            {c.name}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-[11px] text-slate-400">
                          {c.category} · {c.url}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="删除连接器"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(c);
                        }}
                        className="shrink-0 rounded-lg p-1 text-slate-300 opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="lw-card p-4">
            <div className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Sparkles className="h-4 w-4 text-amber-500" />
              <span>各行业即插即用预设库</span>
            </div>
            <div className="space-y-2">
              {presets.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0 text-[10px] font-bold ${methodBadgeCls(
                            p.method,
                          )}`}
                        >
                          {p.method}
                        </span>
                        <span className="font-semibold text-slate-800">{p.name}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">{p.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleInstallPreset(p)}
                      className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 ring-1 ring-blue-200 hover:bg-blue-50"
                    >
                      + 安装
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* 右 8 列：执行台 + 提取结果 + 声明式规则编辑器 */}
        <div className="space-y-5 lg:col-span-8">
          {/* 执行面板 */}
          <section className="lw-card space-y-4 p-5 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-bold ${methodBadgeCls(
                      draft.method,
                    )}`}
                  >
                    {draft.method}
                  </span>
                  <h2 className="text-base font-bold text-slate-900">{draft.name || "未命名连接器"}</h2>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                    {draft.category}
                  </span>
                </div>
                <div className="mt-1 truncate font-mono text-[11px] text-slate-500" title={draft.url}>
                  {draft.url}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span>{editorOpen ? "收起规则编辑" : "配置接口规则"}</span>
                  {editorOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={running}
                  onClick={handleExecute}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-50"
                >
                  {running ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" />
                  )}
                  <span>{running ? "执行中..." : "立即运行"}</span>
                </button>
              </div>
            </div>

            {/* 动态输入参数 */}
            {draft.fields.length > 0 && (
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-2">
                {draft.fields.map((f) => (
                  <label key={f.key} className={f.multiline ? "sm:col-span-2" : ""}>
                    <span className="font-medium text-slate-700">
                      {f.label}{" "}
                      <code className="font-mono text-[10px] text-slate-400">
                        {`{{${f.key}}}`}
                      </code>
                    </span>
                    {f.multiline ? (
                      <textarea
                        rows={3}
                        value={fieldValues[f.key] ?? ""}
                        onChange={(e) =>
                          setFieldValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                        }
                        placeholder={f.placeholder}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs focus:border-blue-500 focus:outline-none"
                      />
                    ) : (
                      <input
                        type={f.secret ? "password" : "text"}
                        value={fieldValues[f.key] ?? ""}
                        onChange={(e) =>
                          setFieldValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                        }
                        placeholder={f.placeholder}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs focus:border-blue-500 focus:outline-none"
                      />
                    )}
                  </label>
                ))}
              </div>
            )}

            {/* 声明式配置编辑器 */}
            {editorOpen && (
              <div className="space-y-4 rounded-2xl border border-blue-200/80 bg-blue-50/20 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <label className="sm:col-span-2">
                    <span className="text-[11px] font-medium text-slate-700">连接器名称</span>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                    />
                  </label>
                  <label>
                    <span className="text-[11px] font-medium text-slate-700">行业/用途分类</span>
                    <select
                      value={draft.category}
                      onChange={(e) => setDraft((p) => ({ ...p, category: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="通知推送">通知推送</option>
                      <option value="研发协同">研发协同</option>
                      <option value="办公/ERP">办公/ERP</option>
                      <option value="自定义接口">自定义接口</option>
                    </select>
                  </label>
                  <label>
                    <span className="text-[11px] font-medium text-slate-700">HTTP 方法</span>
                    <select
                      value={draft.method}
                      onChange={(e) => setDraft((p) => ({ ...p, method: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                    >
                      {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="block">
                  <span className="text-[11px] font-medium text-slate-700">
                    请求 URL 模板（支持 {"{{变量名}}"} 与 {"{{today}}"}）
                  </span>
                  <input
                    type="text"
                    value={draft.url}
                    onChange={(e) => setDraft((p) => ({ ...p, url: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs"
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label>
                    <span className="text-[11px] font-medium text-slate-700">鉴权方式</span>
                    <select
                      value={draft.authType}
                      onChange={(e) => setDraft((p) => ({ ...p, authType: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="none">无鉴权</option>
                      <option value="bearer">Bearer Token</option>
                      <option value="api_key_header">自定义 Header Key</option>
                      <option value="basic">Basic Auth (user:pass)</option>
                    </select>
                  </label>
                  {draft.authType === "api_key_header" && (
                    <label>
                      <span className="text-[11px] font-medium text-slate-700">Header 名称</span>
                      <input
                        type="text"
                        value={draft.authHeader}
                        onChange={(e) => setDraft((p) => ({ ...p, authHeader: e.target.value }))}
                        placeholder="PRIVATE-TOKEN / X-API-Key"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs"
                      />
                    </label>
                  )}
                  {draft.authType !== "none" && (
                    <label className={draft.authType === "api_key_header" ? "" : "sm:col-span-2"}>
                      <span className="text-[11px] font-medium text-slate-700">
                        凭据 Token / user:pass（仅本地存储）
                      </span>
                      <input
                        type="password"
                        value={draft.authToken}
                        onChange={(e) => setDraft((p) => ({ ...p, authToken: e.target.value }))}
                        placeholder="填入 Token 或 {{变量}}"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs"
                      />
                    </label>
                  )}
                </div>

                {/* 请求体模板 */}
                {draft.method !== "GET" && (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-700">
                        请求体模板（JSON 自动转义多行内容）
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {["{{work_report}}", "{{full_review}}", "{{today}}"].map((tok) => (
                          <button
                            key={tok}
                            type="button"
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                bodyTemplate: `${p.bodyTemplate}${tok}`,
                              }))
                            }
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-blue-700 hover:bg-blue-50"
                          >
                            +{tok}
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      rows={4}
                      value={draft.bodyTemplate}
                      onChange={(e) => setDraft((p) => ({ ...p, bodyTemplate: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 font-mono text-xs"
                    />
                  </div>
                )}

                {/* JSONPath 提取与字段映射 */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <label>
                    <span className="text-[11px] font-medium text-slate-700">JSONPath 提取路径</span>
                    <input
                      type="text"
                      value={draft.responseExtractPath}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, responseExtractPath: e.target.value }))
                      }
                      placeholder="$.data.items"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                  <label>
                    <span className="text-[11px] font-medium text-slate-700">卡片标题字段</span>
                    <input
                      type="text"
                      value={draft.itemTitleField}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, itemTitleField: e.target.value }))
                      }
                      placeholder="title / fields.summary"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                  <label>
                    <span className="text-[11px] font-medium text-slate-700">副标题字段</span>
                    <input
                      type="text"
                      value={draft.itemSubtitleField}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, itemSubtitleField: e.target.value }))
                      }
                      placeholder="state / key"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                  <label>
                    <span className="text-[11px] font-medium text-slate-700">链接字段</span>
                    <input
                      type="text"
                      value={draft.itemUrlField}
                      onChange={(e) => setDraft((p) => ({ ...p, itemUrlField: e.target.value }))}
                      placeholder="html_url / web_url"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                </div>

                {/* Headers & Fields 快速增删 */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700">自定义请求头</span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            headers: [...p.headers, { key: "", value: "" }],
                          }))
                        }
                        className="text-[11px] font-medium text-blue-600 hover:underline"
                      >
                        + 添加 Header
                      </button>
                    </div>
                    {draft.headers.map((h, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={h.key}
                          onChange={(e) => updateHeader(idx, { key: e.target.value })}
                          placeholder="Header Key"
                          className="w-1/3 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px]"
                        />
                        <input
                          type="text"
                          value={h.value}
                          onChange={(e) => updateHeader(idx, { value: e.target.value })}
                          placeholder="Value"
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              headers: p.headers.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700">表单参数变量</span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            fields: [
                              ...p.fields,
                              {
                                key: `param_${p.fields.length + 1}`,
                                label: "参数名",
                                defaultValue: "",
                                placeholder: "",
                                secret: false,
                                multiline: false,
                              },
                            ],
                          }))
                        }
                        className="text-[11px] font-medium text-blue-600 hover:underline"
                      >
                        + 添加参数
                      </button>
                    </div>
                    {draft.fields.map((f, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={f.key}
                          onChange={(e) => updateField(idx, { key: e.target.value })}
                          placeholder="变量 key"
                          className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px]"
                        />
                        <input
                          type="text"
                          value={f.label}
                          onChange={(e) => updateField(idx, { label: e.target.value })}
                          placeholder="显示标签"
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              fields: p.fields.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSave}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? "保存中..." : "保存连接器配置"}</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 响应与提取结果区 */}
          {execResult && (
            <section className="lw-card space-y-3 p-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`lw-nums rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                      execResult.ok
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    HTTP {execResult.status || "ERR"}
                  </span>
                  <span className="lw-nums text-[11px] text-slate-500">
                    耗时 {execResult.latencyMs}ms
                  </span>
                  {execResult.error && (
                    <span className="text-rose-600">{execResult.error}</span>
                  )}
                </div>

                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setResultTab("items")}
                    className={`rounded-lg px-2.5 py-1 font-medium ${
                      resultTab === "items" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                    }`}
                  >
                    提取列表 ({execResult.extractedItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setResultTab("extracted")}
                    className={`rounded-lg px-2.5 py-1 font-medium ${
                      resultTab === "extracted"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500"
                    }`}
                  >
                    JSONPath 结果
                  </button>
                  <button
                    type="button"
                    onClick={() => setResultTab("raw")}
                    className={`rounded-lg px-2.5 py-1 font-medium ${
                      resultTab === "raw" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                    }`}
                  >
                    原始响应
                  </button>
                </div>
              </div>

              {resultTab === "items" &&
                (execResult.extractedItems.length === 0 ? (
                  <div className="rounded-xl bg-slate-50 py-6 text-center text-slate-400">
                    当前响应非列表或未命中卡片映射字段，可切换至「JSONPath 结果」或「原始响应」查看
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
                    {execResult.extractedItems.map((it, i) => (
                      <div
                        key={i}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-slate-900">{it.title}</div>
                          {it.subtitle && (
                            <div className="mt-0.5 truncate text-[11px] text-slate-500">
                              {it.subtitle}
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {it.url && (it.url.startsWith("http://") || it.url.startsWith("https://")) && (
                            <button
                              type="button"
                              onClick={() => {
                                void api.openExternalUrl(it.url).catch(() => {});
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                            >
                              <ExternalLink className="h-3 w-3" />
                              <span>打开</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleImportTodo(it)}
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
                          >
                            <Check className="h-3 w-3" />
                            <span>转今日待办</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}

              {resultTab === "extracted" && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(execResult.extractedJson || execResult.rawBody)
                        .then(() => toast.success("已复制提取结果"))
                        .catch(() => {});
                    }}
                    className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[10px] text-slate-200 hover:bg-slate-700"
                  >
                    <Copy className="h-3 w-3" />
                    <span>复制</span>
                  </button>
                  <pre className="max-h-96 overflow-auto rounded-xl bg-slate-900 p-3.5 font-mono text-[11px] text-emerald-300">
                    {execResult.extractedJson || execResult.rawBody || "(空响应)"}
                  </pre>
                </div>
              )}

              {resultTab === "raw" && (
                <pre className="max-h-96 overflow-auto rounded-xl bg-slate-900 p-3.5 font-mono text-[11px] text-sky-200">
                  {execResult.prettyJson || execResult.rawBody || "(空响应)"}
                </pre>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
