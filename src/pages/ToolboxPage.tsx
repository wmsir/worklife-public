import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  ExternalLink,
  LayoutGrid,
  Layers,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ToolRunner } from "../components/toolbox/ToolRunner";
import {
  ALL_TOOLS,
  FWPT_71_COUNT,
  PERSONA_DEFS,
  PERSONA_TOOL_COUNT,
  TOOL_CATEGORIES,
  getToolById,
  type PersonaId,
  type ToolCategoryId,
  type ToolDef,
} from "../components/toolbox/toolRegistry";
import { isPersonalOnlyMode, isPluginEnabled } from "../core/pluginRegistry";
import { api } from "../lib/api";
import { useAppStore } from "../store/appStore";

const FAV_STORAGE_KEY = "lw.toolbox.favorites.v1";
const RECENT_STORAGE_KEY = "lw.toolbox.recent.v1";
const HIDDEN_PERSONAS_KEY = "lw.toolbox.hiddenPersonas.v1";

function loadStringArray(key: string, fallback: string[]): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : fallback;
  } catch {
    return fallback;
  }
}

function saveStringArray(key: string, arr: string[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(arr));
  } catch {
    // ignore
  }
}

const DEFAULT_FAVS = [
  "sql-in-builder",
  "json-formatter",
  "acct-vat-calc",
  "pdf-merger",
  "qrcode-tool",
  "edu-score-analyzer",
];

type ProfessionKey = Exclude<PersonaId, "all" | "favorites" | "recent" | "life">;

const PROFESSION_KEYS: ProfessionKey[] = [
  "developer",
  "accountant",
  "designer",
  "teacher",
  "ops",
  "hr",
];

export function ToolboxPage() {
  const activeWorkspace = useAppStore((s) => s.activeWorkspace);
  const personalMode = isPersonalOnlyMode(activeWorkspace);

  const [persona, setPersona] = useState<PersonaId>("all");
  const [categoryFilter, setCategoryFilter] = useState<ToolCategoryId | "all">("all");
  const [query, setQuery] = useState("");
  const [viewMode, setViewMode] = useState<"catalog" | "tool">("catalog");
  const [activeToolId, setActiveToolId] = useState<string>("sql-in-builder");
  const [favorites, setFavorites] = useState<string[]>(() => loadStringArray(FAV_STORAGE_KEY, DEFAULT_FAVS));
  const [recentIds, setRecentIds] = useState<string[]>(() => loadStringArray(RECENT_STORAGE_KEY, []));
  const [hiddenPersonas, setHiddenPersonas] = useState<string[]>(() =>
    loadStringArray(HIDDEN_PERSONAS_KEY, []),
  );
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const isPersonaPackEnabled = (pKey: ProfessionKey): boolean => {
    if (hiddenPersonas.includes(pKey)) return false;
    if (personalMode) return true;
    const pDef = PERSONA_DEFS.find((d) => d.id === pKey);
    if (!pDef?.pluginId) return true;
    return isPluginEnabled(activeWorkspace, pDef.pluginId);
  };

  const enabledProfessions = useMemo(
    () => PROFESSION_KEYS.filter((k) => isPersonaPackEnabled(k)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hiddenPersonas, personalMode, activeWorkspace],
  );

  // Filter available tools respecting user's local persona pack toggles
  const availableTools = useMemo(() => {
    return ALL_TOOLS.filter((tool) => {
      if (tool.source === "fwpt71") return true;
      // Persona exclusive tools are visible if at least one of their target professions is enabled
      return tool.personas.some((p) => p === "life" || enabledProfessions.includes(p as ProfessionKey));
    });
  }, [enabledProfessions]);

  const visiblePersonas = useMemo(() => {
    return PERSONA_DEFS.filter((p) => {
      if (p.id === "all" || p.id === "favorites" || p.id === "recent" || p.id === "life") return true;
      return enabledProfessions.includes(p.id as ProfessionKey);
    });
  }, [enabledProfessions]);

  const effectivePersona: PersonaId = visiblePersonas.some((p) => p.id === persona)
    ? persona
    : "all";

  const filteredTools = useMemo(() => {
    const kw = query.trim().toLowerCase();
    let list: ToolDef[] = availableTools;

    if (effectivePersona === "favorites") {
      list = list.filter((t) => favorites.includes(t.id));
    } else if (effectivePersona === "recent") {
      const idxMap = new Map(recentIds.map((id, i) => [id, i]));
      list = list
        .filter((t) => idxMap.has(t.id))
        .sort((a, b) => (idxMap.get(a.id) ?? 999) - (idxMap.get(b.id) ?? 999));
    } else if (effectivePersona !== "all") {
      list = list.filter((t) => t.personas.includes(effectivePersona));
      // Put exclusive persona tools first before cross-cutting FWPT tools
      list = [...list].sort((a, b) => {
        const aEx = a.source === "persona" ? 0 : 1;
        const bEx = b.source === "persona" ? 0 : 1;
        return aEx - bEx;
      });
    }

    if (categoryFilter !== "all") {
      list = list.filter((t) => t.category === categoryFilter);
    }

    if (kw) {
      list = list.filter((t) => {
        const hay = `${t.name} ${t.shortName} ${t.id} ${t.desc} ${t.keywords.join(" ")}`.toLowerCase();
        return hay.includes(kw);
      });
    }
    return list;
  }, [availableTools, effectivePersona, favorites, recentIds, categoryFilter, query]);

  const groupedCatalog = useMemo(() => {
    const byCat = new Map<ToolCategoryId, ToolDef[]>();
    for (const t of filteredTools) {
      const arr = byCat.get(t.category) ?? [];
      arr.push(t);
      byCat.set(t.category, arr);
    }
    // When focusing a specific profession, list persona-exclusive category first!
    const orderedCats =
      effectivePersona !== "all" && effectivePersona !== "favorites" && effectivePersona !== "recent"
        ? [
            ...TOOL_CATEGORIES.filter((c) => c.group === "persona"),
            ...TOOL_CATEGORIES.filter((c) => c.group === "fwpt"),
          ]
        : TOOL_CATEGORIES;
    return orderedCats
      .map((cat) => ({ cat, items: byCat.get(cat.id) ?? [] }))
      .filter((g) => g.items.length > 0);
  }, [filteredTools, effectivePersona]);

  const activeTool = getToolById(activeToolId) ?? ALL_TOOLS[0];
  const activeCatDef = TOOL_CATEGORIES.find((c) => c.id === activeTool.category);

  const openTool = (id: string) => {
    setActiveToolId(id);
    setViewMode("tool");
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 12);
      saveStringArray(RECENT_STORAGE_KEY, next);
      return next;
    });
  };

  const toggleFav = (id: string) => {
    setFavorites((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((x) => x !== id) : [id, ...prev];
      saveStringArray(FAV_STORAGE_KEY, next);
      return next;
    });
  };

  const toggleLocalPersona = (pKey: ProfessionKey) => {
    setHiddenPersonas((prev) => {
      const next = prev.includes(pKey) ? prev.filter((x) => x !== pKey) : [...prev, pKey];
      saveStringArray(HIDDEN_PERSONAS_KEY, next);
      return next;
    });
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 pb-8">
      {/* 顶部标题、搜索与视图控制 */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-xs">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-slate-900">常用百宝箱 · 全人群离线工具中心</h1>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                  FWPT {FWPT_71_COUNT}合1 + {PERSONA_TOOL_COUNT}款职业专属 = {ALL_TOOLS.length}款
                </span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                  纯本地内存计算 · 零上传
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                完整内置 FWPT 服务平台 71 款常用工具，并针对程序员、会计、设计师、老师、运营与 HR 打造专属人群套件，支持按职业自由插拔。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[240px]">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜工具：增值税 / PDF / 二维码 / 成绩 / SQL / 配色…"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 pr-8 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setViewMode(viewMode === "catalog" ? "tool" : "catalog")}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                viewMode === "catalog"
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>{viewMode === "catalog" ? "全景大厅模式" : "返回全景大厅"}</span>
            </button>

            <button
              type="button"
              onClick={() => setCustomizeOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                customizeOpen
                  ? "border-indigo-400 bg-indigo-50 text-indigo-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>定制人群包</span>
            </button>

            <button
              type="button"
              onClick={() => void api.openExternalUrl("https://fwpt.cn/tools")}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 hover:border-blue-300 hover:text-blue-700"
              title="访问 FWPT 服务平台官网工具箱"
            >
              <span>fwpt.cn</span>
              <ExternalLink className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* 可折叠：职业人群工具包按需插拔面板 */}
        {customizeOpen && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 text-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-indigo-900">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                <span>按职业人群自由插拔工具包（取消勾选即在当前百宝箱隐藏对应专属工具）</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setHiddenPersonas([]);
                    saveStringArray(HIDDEN_PERSONAS_KEY, []);
                    toast.success("已恢复显示全部 6 大职业人群工具包");
                  }}
                  className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                >
                  全部显示
                </button>
                <Link
                  to="/workspaces"
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700"
                >
                  <Layers className="h-3 w-3" />
                  <span>工作空间级插件配置 →</span>
                </Link>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {PROFESSION_KEYS.map((pk) => {
                const def = PERSONA_DEFS.find((d) => d.id === pk)!;
                const on = !hiddenPersonas.includes(pk);
                return (
                  <button
                    key={pk}
                    type="button"
                    onClick={() => toggleLocalPersona(pk)}
                    className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition ${
                      on
                        ? "border-indigo-300 bg-white shadow-2xs"
                        : "border-slate-200 bg-slate-50/70 opacity-65"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">
                        {def.emoji} {def.label}
                      </div>
                      <div className="mt-0.5 line-clamp-1 text-[10px] text-slate-500">{def.desc}</div>
                    </div>
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                        on ? "bg-indigo-600 text-white" : "border border-slate-300 bg-white"
                      }`}
                    >
                      {on && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 人群视角快捷标签栏 */}
        <div className="flex flex-wrap items-center gap-1.5">
          {visiblePersonas.map((p) => {
            const active = effectivePersona === p.id;
            const pid = p.id;
            const count =
              pid === "all"
                ? availableTools.length
                : pid === "favorites"
                  ? favorites.filter((id) => availableTools.some((t) => t.id === id)).length
                  : pid === "recent"
                    ? recentIds.filter((id) => availableTools.some((t) => t.id === id)).length
                    : availableTools.filter((t) => t.personas.includes(pid)).length;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPersona(p.id);
                  setCategoryFilter("all");
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-blue-600 bg-blue-600 text-white shadow-2xs"
                    : "border-slate-200 bg-slate-50/80 text-slate-700 hover:border-blue-300 hover:bg-blue-50/40"
                }`}
              >
                <span>{p.emoji}</span>
                <span>{p.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                    active ? "bg-white/20 text-white" : "bg-white text-slate-500"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* 细分分类快速筛选条（仅在全景大厅模式下展示） */}
        {viewMode === "catalog" && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                categoryFilter === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              全部分类 ({filteredTools.length})
            </button>
            {TOOL_CATEGORIES.map((cat) => {
              const cnt = availableTools.filter((t) => {
                if (t.category !== cat.id) return false;
                if (effectivePersona === "all") return true;
                if (effectivePersona === "favorites") return favorites.includes(t.id);
                if (effectivePersona === "recent") return recentIds.includes(t.id);
                return t.personas.includes(effectivePersona);
              }).length;
              if (cnt === 0) return null;
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(active ? "all" : cat.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? "bg-blue-600 text-white"
                      : cat.group === "persona"
                        ? "bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  <span>{cat.emoji}</span>
                  <span>{cat.label}</span>
                  <span className="opacity-70">{cnt}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 主区域：全景工具大厅 OR 专注双栏工作台 */}
      {viewMode === "catalog" ? (
        <div className="space-y-5">
          {groupedCatalog.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center text-xs text-slate-400">
              未找到匹配「{query}」的工具，试试清空搜索词或切换至「全部工具」
            </div>
          ) : (
            groupedCatalog.map(({ cat, items }) => (
              <section key={cat.id} className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <span className="text-base">{cat.emoji}</span>
                    <h2 className="text-sm font-bold text-slate-900">{cat.label}</h2>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                      {items.length} 款
                    </span>
                    <span className="hidden text-xs text-slate-400 sm:inline">{cat.desc}</span>
                  </div>
                  {cat.group === "persona" && (
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                      职业人群专属套件
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {items.map((tool) => {
                    const isFav = favorites.includes(tool.id);
                    return (
                      <div
                        key={tool.id}
                        onClick={() => openTool(tool.id)}
                        className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3.5 transition hover:border-blue-400 hover:shadow-sm"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-50 text-base group-hover:bg-blue-50">
                                {tool.emoji}
                              </span>
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-slate-900 group-hover:text-blue-700">
                                  {tool.name}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                  <span
                                    className={`rounded px-1.5 py-0.2 text-[9px] font-semibold ${
                                      tool.source === "persona"
                                        ? "bg-indigo-50 text-indigo-700"
                                        : "bg-slate-100 text-slate-500"
                                    }`}
                                  >
                                    {tool.badge || "FWPT 71合1"}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              title={isFav ? "取消收藏" : "收藏到我的高频工具"}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFav(tool.id);
                              }}
                              className={`shrink-0 rounded-lg p-1 transition ${
                                isFav
                                  ? "text-amber-500 hover:bg-amber-50"
                                  : "text-slate-300 hover:bg-slate-100 hover:text-amber-500"
                              }`}
                            >
                              <Star className={`h-3.5 w-3.5 ${isFav ? "fill-amber-400" : ""}`} />
                            </button>
                          </div>
                          <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                            {tool.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      ) : (
        /* 专注单工具双栏工作台 */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* 左侧快速切换列表 */}
          <aside className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-2.5">
            <div className="mb-2 flex items-center justify-between px-2 text-[11px] font-semibold text-slate-500">
              <span>当前筛选列表（{filteredTools.length} 款）</span>
              <button
                type="button"
                onClick={() => setViewMode("catalog")}
                className="text-blue-600 hover:underline"
              >
                全景 92 工具
              </button>
            </div>
            <div className="max-h-[640px] space-y-1 overflow-y-auto pr-1">
              {(filteredTools.length > 0 ? filteredTools : availableTools).map((t) => {
                const isCur = t.id === activeTool.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => openTool(t.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                      isCur
                        ? "bg-blue-600 font-semibold text-white shadow-2xs"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span>{t.emoji}</span>
                      <span className="truncate">{t.shortName}</span>
                    </span>
                    {t.badge && !isCur && (
                      <span className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 text-[9px] text-indigo-700">
                        {t.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* 右侧宽敞工具画布 */}
          <main className="lg:col-span-9 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => setViewMode("catalog")}
                  title="返回全景工具大厅"
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg">{activeTool.emoji}</span>
                    <h2 className="text-base font-bold text-slate-900">{activeTool.name}</h2>
                    {activeCatDef && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {activeCatDef.label}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        activeTool.source === "persona"
                          ? "bg-indigo-50 text-indigo-700"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {activeTool.badge || "FWPT 71合1 · 纯本地"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{activeTool.desc}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => toggleFav(activeTool.id)}
                className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  favorites.includes(activeTool.id)
                    ? "border-amber-300 bg-amber-50 text-amber-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${favorites.includes(activeTool.id) ? "fill-amber-400 text-amber-500" : ""}`}
                />
                <span>{favorites.includes(activeTool.id) ? "已收藏" : "收藏"}</span>
              </button>
            </div>

            <ToolRunner key={activeTool.id} toolId={activeTool.id} category={activeTool.category} />
          </main>
        </div>
      )}
    </div>
  );
}
