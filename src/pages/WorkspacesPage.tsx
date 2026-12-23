import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Briefcase,
  Building2,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Globe,
  Heart,
  Layers,
  Loader2,
  Package,
  Pencil,
  Play,
  Plus,
  Plug,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import { confirmDialog } from "../components/ConfirmDialog";
import { OnboardingWizardModal } from "../components/OnboardingWizardModal";
import {
  BUILTIN_PLUGINS,
  FWPT_PRESET_LINKS,
  GS_ALL_PLUGIN_IDS,
  GS_SUB_PLUGINS,
  GS_SUITE_PLUGIN,
  PLUGIN_GS_SUITE,
  UNIVERSAL_BUILTIN_PLUGINS,
  UNIVERSAL_DEFAULT_PLUGIN_IDS,
  countEnabledGsSubPlugins,
  countEnabledTopLevelPlugins,
  isGsPluginEnabled,
  isPluginEnabled,
} from "../core/pluginRegistry";
import { api } from "../lib/api";
import type {
  CustomWorkspaceLink,
  ExternalScriptRunResult,
  InstalledExternalPack,
  WorkspaceMode,
  WorkspaceProfile,
} from "../lib/types";
import { useAppStore } from "../store/appStore";

function ModeBadge({ mode }: { mode: WorkspaceMode }) {
  if (mode === "personal") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-pink-100 px-2 py-0.5 text-[10px] font-semibold text-pink-700">
        <Heart className="h-3 w-3" />
        <span>纯个人生活</span>
      </span>
    );
  }
  if (mode === "generic") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
        <Briefcase className="h-3 w-3" />
        <span>通用职场</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
      <Building2 className="h-3 w-3" />
      <span>公司配置化</span>
    </span>
  );
}

const MODE_PRESET_PLUGINS: Record<WorkspaceMode, string[]> = {
  personal: [],
  generic: [...UNIVERSAL_DEFAULT_PLUGIN_IDS],
  // 新建其他公司档案时默认仅挂载跨行业通用插件，不自动启用 GS 公司专属插件
  company: [...UNIVERSAL_DEFAULT_PLUGIN_IDS],
};

export function WorkspacesPage() {
  const {
    workspaceState,
    activeWorkspace,
    switchWorkspace,
    upsertWorkspace,
    deleteWorkspace,
    toggleWorkspacePlugin,
    importCompanyPack,
  } = useAppStore(
    useShallow((s) => ({
      workspaceState: s.workspaceState,
      activeWorkspace: s.activeWorkspace,
      switchWorkspace: s.switchWorkspace,
      upsertWorkspace: s.upsertWorkspace,
      deleteWorkspace: s.deleteWorkspace,
      toggleWorkspacePlugin: s.toggleWorkspacePlugin,
      importCompanyPack: s.importCompanyPack,
    })),
  );

  const profiles = useMemo(() => workspaceState?.profiles ?? [], [workspaceState]);
  const [selectedId, setSelectedId] = useState<string>("");
  const inspectedProfile = useMemo(() => {
    if (selectedId && profiles.some((p) => p.id === selectedId)) {
      return profiles.find((p) => p.id === selectedId) ?? activeWorkspace;
    }
    return activeWorkspace ?? profiles[0] ?? null;
  }, [profiles, selectedId, activeWorkspace]);

  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [togglingPlugin, setTogglingPlugin] = useState<string | null>(null);

  // Create / Edit Profile Modal
  const [editOpen, setEditOpen] = useState(false);
  const [editDraft, setEditDraft] = useState<WorkspaceProfile | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Add custom link form
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkDesc, setLinkDesc] = useState("");

  // Export / Import .lwpack.json
  const [exportOpen, setExportOpen] = useState(false);
  const [exportIncludeSecrets, setExportIncludeSecrets] = useState(false);
  const [exportedJson, setExportedJson] = useState("");
  const [exporting, setExporting] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState("");
  const [importActivate, setImportActivate] = useState(true);
  const [importing, setImporting] = useState(false);

  // L3 External Plugins Directory Scanner & Runtime
  const [externalPacks, setExternalPacks] = useState<InstalledExternalPack[]>([]);
  const [scanningExternal, setScanningExternal] = useState(false);
  const [runningPackPath, setRunningPackPath] = useState<string | null>(null);
  const [scriptResult, setScriptResult] = useState<{
    name: string;
    res: ExternalScriptRunResult;
  } | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  const loadExternalPacks = useCallback(async () => {
    setScanningExternal(true);
    try {
      const list = await api.listInstalledPacks();
      setExternalPacks(Array.isArray(list) ? list : []);
    } catch {
      setExternalPacks([]);
    } finally {
      setScanningExternal(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .listInstalledPacks()
      .then((list) => {
        if (active) setExternalPacks(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (active) setExternalPacks([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSwitch = async (profileId: string) => {
    if (activeWorkspace?.id === profileId) return;
    setSwitchingId(profileId);
    try {
      await switchWorkspace(profileId);
      setSelectedId(profileId);
      const target = profiles.find((p) => p.id === profileId);
      toast.success(`已切换工作空间至「${target?.name || profileId}」`);
    } catch (e) {
      toast.error(`切换工作空间失败: ${String(e)}`);
    } finally {
      setSwitchingId(null);
    }
  };

  const handleTogglePlugin = async (pluginId: string, nextEnabled: boolean) => {
    if (!inspectedProfile) return;
    setTogglingPlugin(pluginId);
    try {
      await toggleWorkspacePlugin(inspectedProfile.id, pluginId, nextEnabled);
      if (pluginId === PLUGIN_GS_SUITE) {
        toast.success(
          nextEnabled
            ? "GS 公司专属插件套件已启用（已挂载 DevOps / 考勤 / 保单 / 企微 / 腾讯文档）"
            : "GS 公司专属插件套件已停用，已卸载全部 GS 菜单与后台保活",
        );
      } else {
        const def = BUILTIN_PLUGINS.find((p) => p.id === pluginId);
        toast.success(`${def?.shortName || pluginId} 已${nextEnabled ? "启用" : "停用"}`);
      }
    } catch (e) {
      toast.error(String(e));
    } finally {
      setTogglingPlugin(null);
    }
  };

  const openCreateProfileModal = (presetMode: WorkspaceMode = "company") => {
    setEditDraft({
      id: "",
      name:
        presetMode === "generic"
          ? "我的通用工作台"
          : presetMode === "personal"
            ? "我的个人生活空间"
            : "",
      companyName: "",
      description: "",
      mode: presetMode,
      icon: presetMode === "personal" ? "heart" : presetMode === "generic" ? "briefcase" : "building",
      color: presetMode === "personal" ? "#ec4899" : presetMode === "generic" ? "#0ea5e9" : "#2563eb",
      enabledPlugins: [...MODE_PRESET_PLUGINS[presetMode]],
      navGroupTitle: presetMode === "personal" ? "" : "工作",
      customLinks: [],
      workStartTime: "09:00",
      workEndTime: "18:00",
      rdRatioTarget: 0.7,
      builtin: false,
      createdAt: "",
      updatedAt: "",
    });
    setEditOpen(true);
  };

  const openEditProfileModal = (profile: WorkspaceProfile) => {
    setEditDraft({ ...profile, customLinks: [...(profile.customLinks ?? [])] });
    setEditOpen(true);
  };

  const handleSaveProfile = async () => {
    if (!editDraft) return;
    if (!editDraft.name.trim()) {
      toast.error("请输入工作空间名称");
      return;
    }
    setSavingProfile(true);
    try {
      const isNew = !editDraft.id;
      const saved = await upsertWorkspace({
        ...editDraft,
        name: editDraft.name.trim(),
        companyName: editDraft.companyName.trim(),
        navGroupTitle: editDraft.navGroupTitle.trim() || (editDraft.mode === "personal" ? "" : "工作"),
      });
      setEditOpen(false);
      if (isNew) {
        const newest = saved.profiles[saved.profiles.length - 1];
        if (newest) setSelectedId(newest.id);
      }
      toast.success(isNew ? "已新建工作空间档案" : "工作空间档案已保存");
    } catch (e) {
      toast.error(`保存工作空间失败: ${String(e)}`);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteProfile = async (profile: WorkspaceProfile) => {
    const ok = await confirmDialog({
      title: `删除工作空间「${profile.name}」`,
      description:
        "删除后将清除该工作空间独立保存的接口快照与 Cookie（不会影响公共生活数据或本地任务文件）。确认删除？",
      confirmText: "确认删除",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await deleteWorkspace(profile.id);
      if (selectedId === profile.id) setSelectedId("");
      toast.success(`已删除工作空间「${profile.name}」`);
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleAddCustomLink = async () => {
    if (!inspectedProfile) return;
    const label = linkLabel.trim();
    const url = linkUrl.trim();
    if (!label || !url) {
      toast.error("请填写入口名称与访问链接（如 https://...）");
      return;
    }
    if (!/^https?:\/\//i.test(url)) {
      toast.error("链接必须以 http:// 或 https:// 开头");
      return;
    }
    const nextLinks: CustomWorkspaceLink[] = [
      ...(inspectedProfile.customLinks ?? []),
      {
        id: `link-${Date.now()}`,
        label,
        url,
        description: linkDesc.trim(),
        group: "企业工具",
      },
    ];
    try {
      await upsertWorkspace({ ...inspectedProfile, customLinks: nextLinks });
      setLinkLabel("");
      setLinkUrl("");
      setLinkDesc("");
      toast.success(`已添加快捷入口「${label}」`);
    } catch (e) {
      toast.error(`添加快捷入口失败: ${String(e)}`);
    }
  };

  const handleMountFwptPresets = async () => {
    if (!inspectedProfile) return;
    const existingUrls = new Set((inspectedProfile.customLinks ?? []).map((l) => l.url));
    const toAdd = FWPT_PRESET_LINKS.filter((l) => !existingUrls.has(l.url));
    if (toAdd.length === 0) {
      toast.info("当前工作空间已挂载全部 FWPT 平台快捷入口");
      return;
    }
    try {
      await upsertWorkspace({
        ...inspectedProfile,
        customLinks: [...(inspectedProfile.customLinks ?? []), ...toAdd],
      });
      toast.success(`已一键挂载 ${toAdd.length} 个 FWPT 平台快捷工具入口`);
    } catch (e) {
      toast.error(`挂载失败: ${String(e)}`);
    }
  };

  const handleRemoveCustomLink = async (linkId: string) => {
    if (!inspectedProfile) return;
    const nextLinks = (inspectedProfile.customLinks ?? []).filter((l) => l.id !== linkId);
    try {
      await upsertWorkspace({ ...inspectedProfile, customLinks: nextLinks });
      toast.success("已移除快捷入口");
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleOpenExport = async (profileId: string, includeSecrets: boolean) => {
    setExporting(true);
    setExportIncludeSecrets(includeSecrets);
    setExportOpen(true);
    try {
      const txt = await api.exportCompanyPack(profileId, includeSecrets);
      setExportedJson(txt);
    } catch (e) {
      toast.error(`导出配置包失败: ${String(e)}`);
      setExportOpen(false);
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadExportedPack = () => {
    if (!exportedJson || !inspectedProfile) return;
    const blob = new Blob([exportedJson], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${inspectedProfile.id}.lwpack.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`已下载 ${inspectedProfile.id}.lwpack.json`);
  };

  const handleImportPackSubmit = async () => {
    const raw = importJsonText.trim();
    if (!raw) {
      toast.error("请粘贴或选择 .lwpack.json 公司配置包内容");
      return;
    }
    setImporting(true);
    try {
      const ws = await importCompanyPack(raw, importActivate);
      setImportOpen(false);
      setImportJsonText("");
      setSelectedId(ws.activeWorkspaceId);
      toast.success(
        importActivate
          ? "公司配置包已导入并自动切换启用"
          : "公司配置包已导入到工作空间列表",
      );
    } catch (e) {
      toast.error(`导入失败: ${String(e)}`);
    } finally {
      setImporting(false);
    }
  };

  const handleImportFilePick = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportJsonText(String(reader.result ?? ""));
    };
    reader.readAsText(file);
  };

  const handleImportFromExternalPack = async (pack: InstalledExternalPack) => {
    try {
      const raw = await api.readExternalPackContent(pack.filePath);
      await importCompanyPack(raw, true);
      toast.success(`已加载并启用本地配置包「${pack.name}」`);
    } catch (e) {
      toast.error(`加载本地配置包失败: ${String(e)}`);
    }
  };

  const handleScaffoldSamplePlugins = async () => {
    try {
      const files = await api.scaffoldSampleExternalPlugins();
      await loadExternalPacks();
      toast.success(`已生成 ${files.length} 个示例插件（.lwplugin.json 与 .xyplugin.json）`);
    } catch (e) {
      toast.error(`生成示例失败: ${String(e)}`);
    }
  };

  const handleRunExternalScript = async (pack: InstalledExternalPack) => {
    const ok = await confirmDialog({
      title: `运行本地脚本插件「${pack.name}」？`,
      description: `将在本地执行清单配置的命令：${pack.command || "(未配置)"}。请确保该插件来源可信。`,
      confirmText: "确认执行",
    });
    if (!ok) return;
    setRunningPackPath(pack.filePath);
    try {
      const res = await api.runExternalPluginScript(pack.filePath, "{}");
      setScriptResult({ name: pack.name, res });
      if (res.ok) {
        toast.success(`脚本「${pack.name}」执行完成（${res.durationMs}ms）`);
      } else {
        toast.warning(res.error || `脚本退出码 ${res.exitCode}`);
      }
    } catch (e) {
      toast.error(`执行脚本插件失败: ${String(e)}`);
    } finally {
      setRunningPackPath(null);
    }
  };

  const handleLaunchExternalWeb = async (pack: InstalledExternalPack) => {
    try {
      await api.launchExternalPluginWeb(pack.filePath);
      toast.success(`已启动外部插件「${pack.name}」`);
    } catch (e) {
      toast.error(`启动失败: ${String(e)}`);
    }
  };

  const groupedUniversalPlugins = useMemo(
    () => [
      {
        key: "work-core",
        title: "通用工作底座与跨公司连接器（全行业适用）",
        items: UNIVERSAL_BUILTIN_PLUGINS.filter(
          (p) => p.category === "work-core" || p.category === "integration",
        ),
      },
      {
        key: "persona-pack",
        title: "职业人群百宝箱套件（程序员 / 会计 / 设计师 / 老师 / 运营 / HR 按需插拔）",
        items: UNIVERSAL_BUILTIN_PLUGINS.filter((p) => p.category === "persona-pack"),
      },
    ],
    [],
  );

  return (
    <div className="space-y-6 pb-8">
      {/* 顶部标题与核心操作 */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <Layers className="h-5 w-5 text-blue-600" />
            <span>工作空间与插件中心</span>
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            生活域永久独立纯净，工作域按公司档案与三级插拔机制（L1 内置模块开关 · L2 零代码 `.lwpack.json` 配置包 · L3 本地插件目录）灵活组装；停用插件即刻卸载界面菜单与后台保活心跳。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>行业场景向导</span>
          </button>
          <Link
            to="/connectors"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plug className="h-3.5 w-3.5 text-emerald-600" />
            <span>通用连接器</span>
          </Link>
          <button
            type="button"
            onClick={() => openCreateProfileModal("company")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新建公司档案</span>
          </button>
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-3.5 w-3.5 text-blue-600" />
            <span>导入 .lwpack.json</span>
          </button>
        </div>
      </div>

      {/* 1. 工作空间档案切换区 */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800">
            公司与个人工作空间档案（点击卡片查看插件配置，多公司凭据与接口物理隔离）
          </h2>
          <span className="text-[11px] text-slate-400">共 {profiles.length} 个档案</span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {profiles.map((prof) => {
            const isActive = activeWorkspace?.id === prof.id;
            const isSelected = inspectedProfile?.id === prof.id;
            const busy = switchingId === prof.id;
            return (
              <div
                key={prof.id}
                onClick={() => setSelectedId(prof.id)}
                className={`cursor-pointer rounded-2xl border p-4 transition ${
                  isSelected
                    ? "border-blue-400 bg-blue-50/35 ring-1 ring-blue-200"
                    : isActive
                      ? "border-emerald-300 bg-emerald-50/25 hover:border-emerald-400"
                      : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: prof.color || "#2563eb" }}
                      />
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {prof.name}
                      </span>
                      <ModeBadge mode={prof.mode} />
                    </div>
                    {prof.companyName && (
                      <div className="mt-0.5 truncate text-[11px] text-slate-500">
                        {prof.companyName}
                      </div>
                    )}
                  </div>
                  {isActive && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      <Check className="h-3 w-3" />
                      <span>当前激活</span>
                    </span>
                  )}
                </div>

                <p className="mt-2 line-clamp-2 min-h-[32px] text-[11px] leading-relaxed text-slate-500">
                  {prof.description || "自定义公司/个人工作空间配置。"}
                </p>

                <div className="lw-nums mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  {prof.mode === "personal" ? (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      纯生活 · 零工作插件
                    </span>
                  ) : (
                    <>
                      {isGsPluginEnabled(prof) && (
                        <span className="rounded-md bg-blue-100 px-2 py-0.5 font-semibold text-blue-700">
                          GS 专属插件 ({countEnabledGsSubPlugins(prof)}/{GS_SUB_PLUGINS.length})
                        </span>
                      )}
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                        通用插件 {countEnabledTopLevelPlugins(prof) - (isGsPluginEnabled(prof) ? 1 : 0)} 项
                      </span>
                    </>
                  )}
                  {(prof.customLinks?.length ?? 0) > 0 && (
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-indigo-700">
                      {prof.customLinks.length} 个快捷入口
                    </span>
                  )}
                  <span className="ml-auto font-mono text-[10px] text-slate-400">
                    {prof.workStartTime}~{prof.workEndTime}
                  </span>
                </div>

                <div
                  className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={isActive || busy}
                    onClick={() => void handleSwitch(prof.id)}
                    className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                      isActive
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-900 text-white hover:bg-blue-600 disabled:opacity-50"
                    }`}
                  >
                    {busy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : isActive ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    <span>{isActive ? "正在使用" : busy ? "切换中..." : "切换至此空间"}</span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditProfileModal(prof)}
                      title="编辑公司名称、空间名、作息与主题色"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>编辑名称</span>
                    </button>
                    {prof.mode !== "personal" && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(prof.id);
                          void handleOpenExport(prof.id, false);
                        }}
                        title="导出为 .lwpack.json 共享配置包"
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {!prof.builtin && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteProfile(prof)}
                        title="删除自定义工作空间"
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. 当前选中工作空间的 L1 插件插拔矩阵 */}
      {inspectedProfile && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Plug className="h-4 w-4 text-blue-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  L1 插拔式能力模块 — 「{inspectedProfile.name}」
                </h2>
                <ModeBadge mode={inspectedProfile.mode} />
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                按需开关内置功能包：关闭后立即从侧栏、顶栏、命令面板卸载，并彻底停止对应后台网络保活。
              </p>
            </div>
            {inspectedProfile.mode !== "personal" && (
              <div className="flex flex-wrap items-center gap-2">
                {UNIVERSAL_DEFAULT_PLUGIN_IDS.some(
                  (id) => !isPluginEnabled(inspectedProfile, id),
                ) && (
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={async () => {
                      setSavingProfile(true);
                      try {
                        const merged = Array.from(
                          new Set([
                            ...inspectedProfile.enabledPlugins,
                            ...UNIVERSAL_DEFAULT_PLUGIN_IDS,
                          ]),
                        );
                        await upsertWorkspace({
                          ...inspectedProfile,
                          enabledPlugins: merged,
                        });
                        toast.success(
                          `已为「${inspectedProfile.companyName || inspectedProfile.name}」启用全部通用办公与职业套件`,
                        );
                      } catch (e) {
                        toast.error(String(e));
                      } finally {
                        setSavingProfile(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>启用全部通用插件</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleOpenExport(inspectedProfile.id, false)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>导出此公司配置包</span>
                </button>
              </div>
            )}
          </div>

          {inspectedProfile.mode === "personal" ? (
            <div className="rounded-xl border border-pink-200 bg-pink-50/60 px-4 py-4 text-xs text-pink-800">
              当前查看的是<strong>纯个人生活模式</strong>：所有工作菜单、DevOps 登录卡、考勤/缺报顶栏徽章与后台企业接口保活均已彻底隐藏停用。如需启用工作模块，请切换或新建「通用职场」/「公司配置化」档案。
            </div>
          ) : (
            <div className="space-y-5">
              {/* 公司专属插件总开关：GS 企业插件套件 */}
              {(() => {
                const gsEnabled = isGsPluginEnabled(inspectedProfile);
                const gsSubCount = countEnabledGsSubPlugins(inspectedProfile);
                const gsBusy = togglingPlugin === PLUGIN_GS_SUITE;
                return (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-600">
                        公司专属插件（按公司决定是否启用，其他公司可保持关闭）
                      </span>
                      <span className="text-[11px] text-slate-400">
                        总开关控制全部 GS 定制菜单、设置项与后台心跳
                      </span>
                    </div>

                    <div
                      className={`rounded-2xl border p-4 transition ${
                        gsEnabled
                          ? "border-blue-300 bg-gradient-to-br from-blue-50/60 via-white to-indigo-50/30 shadow-2xs"
                          : "border-slate-200 bg-slate-50/50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex min-w-0 items-start gap-3">
                          <div
                            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-bold text-xs ${
                              gsEnabled
                                ? "bg-blue-600 text-white shadow-xs"
                                : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            GS
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-slate-900">
                                {GS_SUITE_PLUGIN.name}
                              </span>
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                仅 GS 公司专属
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  gsEnabled
                                    ? "bg-emerald-100 text-emerald-700"
                                    : "bg-slate-200 text-slate-600"
                                }`}
                              >
                                {gsEnabled
                                  ? `已启用 (${gsSubCount}/${GS_SUB_PLUGINS.length} 子模块)`
                                  : "已停用（零侵入）"}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                              {GS_SUITE_PLUGIN.description}
                            </p>
                            {!gsEnabled && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-medium text-slate-400">
                                  包含模块：
                                </span>
                                {GS_SUB_PLUGINS.map((sub) => (
                                  <span
                                    key={sub.id}
                                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-500"
                                  >
                                    {sub.shortName}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={gsBusy}
                          onClick={() => void handleTogglePlugin(PLUGIN_GS_SUITE, !gsEnabled)}
                          aria-pressed={gsEnabled}
                          aria-label="切换 GS 公司专属插件套件总开关"
                          className={`relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                            gsEnabled ? "bg-blue-600" : "bg-slate-300"
                          } disabled:opacity-50`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              gsEnabled ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>

                      {gsEnabled && (
                        <div className="mt-4 border-t border-blue-100 pt-3.5">
                          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="font-semibold text-slate-700">
                              GS 专属子模块细粒度开关（关闭全部子模块将自动停用 GS 插件）
                            </span>
                            {gsSubCount < GS_SUB_PLUGINS.length && (
                              <button
                                type="button"
                                disabled={gsBusy}
                                onClick={() => void handleTogglePlugin(PLUGIN_GS_SUITE, true)}
                                className="font-medium text-blue-600 hover:underline disabled:opacity-50"
                              >
                                一键开启全部 5 项 GS 模块
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                            {GS_SUB_PLUGINS.map((def) => {
                              const subEnabled = isPluginEnabled(inspectedProfile, def.id);
                              const subBusy = togglingPlugin === def.id;
                              const SubIcon = def.icon;
                              return (
                                <div
                                  key={def.id}
                                  className={`flex items-start justify-between gap-3 rounded-xl border p-3 transition ${
                                    subEnabled
                                      ? "border-blue-200 bg-white"
                                      : "border-slate-200 bg-slate-50/70 opacity-75"
                                  }`}
                                >
                                  <div className="flex min-w-0 items-start gap-2.5">
                                    <div
                                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                        subEnabled
                                          ? "bg-blue-50 text-blue-600"
                                          : "bg-slate-200/80 text-slate-500"
                                      }`}
                                    >
                                      <SubIcon className="h-4 w-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-xs font-semibold text-slate-900">
                                        {def.name}
                                      </div>
                                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                                        {def.description}
                                      </p>
                                      <div className="mt-1.5 flex flex-wrap gap-1">
                                        {def.slots.map((slot) => (
                                          <span
                                            key={slot}
                                            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-500"
                                          >
                                            {slot}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={subBusy}
                                    onClick={() => void handleTogglePlugin(def.id, !subEnabled)}
                                    aria-pressed={subEnabled}
                                    className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                                      subEnabled ? "bg-blue-600" : "bg-slate-300"
                                    } disabled:opacity-50`}
                                  >
                                    <span
                                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                                        subEnabled ? "translate-x-5" : "translate-x-0.5"
                                      }`}
                                    />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* 跨行业通用插件与职业百宝箱套件 */}
              {groupedUniversalPlugins.map((grp) => (
                <div key={grp.key} className="space-y-2.5">
                  <div className="text-xs font-semibold text-slate-600">{grp.title}</div>
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                    {grp.items.map((def) => {
                      const enabled = isPluginEnabled(inspectedProfile, def.id);
                      const busy = togglingPlugin === def.id;
                      const Icon = def.icon;
                      return (
                        <div
                          key={def.id}
                          className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                            enabled
                              ? "border-blue-200 bg-blue-50/25"
                              : "border-slate-200 bg-slate-50/40 opacity-80"
                          }`}
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <div
                              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                enabled
                                  ? "bg-blue-600 text-white shadow-xs"
                                  : "bg-slate-200/80 text-slate-500"
                              }`}
                            >
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-semibold text-slate-900">
                                  {def.name}
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                                {def.description}
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1">
                                {def.slots.map((slot) => (
                                  <span
                                    key={slot}
                                    className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-500"
                                  >
                                    {slot}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleTogglePlugin(def.id, !enabled)}
                            aria-pressed={enabled}
                            className={`relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                              enabled ? "bg-blue-600" : "bg-slate-300"
                            } disabled:opacity-50`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                enabled ? "translate-x-6" : "translate-x-1"
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. L2 自定义企业与外部工具快捷入口（含 FWPT 平台工具一键挂载） */}
      {inspectedProfile && inspectedProfile.mode !== "personal" && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Globe className="h-4 w-4 text-indigo-600" />
                <span>L2 自定义工作台与工具快捷入口（自动挂载至侧栏工作区）</span>
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                可挂载本公司 OA、Jira、GitLab、监控看板，或一键接入您的 <strong>fwpt.cn</strong> 平台工具箱（71 合 1 工具箱 / IP 雷达 / 磐石密码本）。
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleMountFwptPresets()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>一键挂载 FWPT 平台工具</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="入口名称（如 公司 GitLab / Jira）"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none sm:col-span-3"
            />
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="访问地址（https://...）"
              className="rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none sm:col-span-4"
            />
            <input
              type="text"
              value={linkDesc}
              onChange={(e) => setLinkDesc(e.target.value)}
              placeholder="用途备注（可选）"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none sm:col-span-3"
            />
            <button
              type="button"
              onClick={() => void handleAddCustomLink()}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-600 sm:col-span-2"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>添加入口</span>
            </button>
          </div>

          {(inspectedProfile.customLinks?.length ?? 0) === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-5 text-center text-xs text-slate-400">
              当前档案暂未配置自定义外部入口，可上方添加企业系统链接或点击「一键挂载 FWPT 平台工具」。
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {inspectedProfile.customLinks.map((lnk) => (
                <div
                  key={lnk.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-medium text-slate-800">
                      <span className="truncate">{lnk.label}</span>
                      {lnk.group && (
                        <span className="rounded bg-indigo-100 px-1.5 py-0.2 text-[10px] text-indigo-700">
                          {lnk.group}
                        </span>
                      )}
                    </div>
                    <div className="truncate font-mono text-[10px] text-slate-400">{lnk.url}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void api.openExternalUrl(lnk.url)}
                      title="打开链接"
                      className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500 hover:text-blue-600"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveCustomLink(lnk.id)}
                      title="移除入口"
                      className="rounded-lg border border-slate-200 bg-white p-1 text-slate-400 hover:border-rose-200 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 4. L3 本地插件与扩展包目录 */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Package className="h-4 w-4 text-emerald-600" />
              <span>L3 本地插件目录（`.lifework/plugins/`）</span>
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              支持 `.lwpack.json` 公司配置包、`.lwplugin.json` 本地脚本插件（PowerShell/Python/Node JSON-RPC）与 `fwpt.cn` 兼容的 `.xyplugin.json` Web 工具清单。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleScaffoldSamplePlugins()}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>生成示例插件</span>
            </button>
            <button
              type="button"
              onClick={() => void loadExternalPacks()}
              disabled={scanningExternal}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanningExternal ? "animate-spin" : ""}`} />
              <span>重新扫描</span>
            </button>
            <button
              type="button"
              onClick={() => void api.openPluginsDir()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FolderOpen className="h-3.5 w-3.5 text-amber-600" />
              <span>打开插件目录</span>
            </button>
          </div>
        </div>

        {externalPacks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
            本地 `.lifework/plugins/` 目录暂未发现外部配置包或插件清单，可点击右上角「生成示例插件」快速体验。
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {externalPacks.map((pack) => (
              <div
                key={pack.filePath}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-800">
                    <span className="truncate">{pack.name}</span>
                    <span className="rounded bg-slate-200/80 px-1.5 py-0.2 font-mono text-[10px] text-slate-600">
                      v{pack.version}
                    </span>
                    <span className="rounded bg-emerald-100 px-1.5 py-0.2 text-[10px] text-emerald-700">
                      {pack.packType}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-500">
                    {pack.error || pack.description || pack.filePath}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {pack.valid && pack.packType === "lifework-company-pack" && (
                    <button
                      type="button"
                      onClick={() => void handleImportFromExternalPack(pack)}
                      className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
                    >
                      装载启用
                    </button>
                  )}
                  {pack.valid && pack.command && (
                    <button
                      type="button"
                      disabled={runningPackPath === pack.filePath}
                      onClick={() => void handleRunExternalScript(pack)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      {runningPackPath === pack.filePath ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Play className="h-3 w-3" />
                      )}
                      <span>运行脚本</span>
                    </button>
                  )}
                  {pack.valid && (pack.url || pack.entry) && (
                    <button
                      type="button"
                      onClick={() => void handleLaunchExternalWeb(pack)}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>启动工具</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {scriptResult && (
          <div className="rounded-xl border border-slate-200 bg-slate-900 p-3.5 text-xs text-slate-100">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                <span>脚本输出：{scriptResult.name}</span>
                <span
                  className={`rounded px-1.5 py-0 text-[10px] ${
                    scriptResult.res.ok
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-rose-500/20 text-rose-300"
                  }`}
                >
                  exit {scriptResult.res.exitCode} · {scriptResult.res.durationMs}ms
                </span>
              </div>
              <button
                type="button"
                onClick={() => setScriptResult(null)}
                className="text-slate-400 hover:text-white"
              >
                关闭
              </button>
            </div>
            <pre className="max-h-56 overflow-auto font-mono text-[11px] text-emerald-300 whitespace-pre-wrap break-all">
              {scriptResult.res.stdout || scriptResult.res.stderr || scriptResult.res.error || "(无输出)"}
            </pre>
          </div>
        )}
      </section>

      <OnboardingWizardModal open={wizardOpen} onClose={() => setWizardOpen(false)} />

      {/* 新建/编辑工作空间弹窗 */}
      {editOpen && editDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {editDraft.id ? `编辑工作空间「${editDraft.name}」` : "新建公司/个人工作空间档案"}
              </h3>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="font-medium text-slate-700">空间名称 *</span>
                  <input
                    type="text"
                    value={editDraft.name}
                    onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                    placeholder="如 XX科技研发工作台"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">空间模式</span>
                  <select
                    disabled={editDraft.builtin}
                    value={editDraft.mode}
                    onChange={(e) => {
                      const nextMode = e.target.value as WorkspaceMode;
                      setEditDraft({
                        ...editDraft,
                        mode: nextMode,
                        enabledPlugins: editDraft.id
                          ? nextMode === "personal"
                            ? []
                            : editDraft.enabledPlugins
                          : [...MODE_PRESET_PLUGINS[nextMode]],
                      });
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none disabled:bg-slate-50"
                  >
                    <option value="company">公司配置化（按需挂载企业插件）</option>
                    <option value="generic">通用职场（仅离线台账与周报）</option>
                    <option value="personal">纯个人生活（零工作模块）</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="font-medium text-slate-700">公司 / 组织名称</span>
                  <input
                    type="text"
                    value={editDraft.companyName}
                    onChange={(e) => setEditDraft({ ...editDraft, companyName: e.target.value })}
                    placeholder="如 XX科技有限公司 / 财险研发部"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                  <span className="mt-1 block text-[10px] text-slate-400">
                    将自动显示在左侧栏工作空间卡片、日报标题与窗口标题中
                  </span>
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">侧栏工作分组标题</span>
                  <input
                    type="text"
                    value={editDraft.navGroupTitle}
                    onChange={(e) => setEditDraft({ ...editDraft, navGroupTitle: e.target.value })}
                    placeholder="默认：工作"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                  <span className="mt-1 block text-[10px] text-slate-400">
                    自定义侧边栏「我的项目空间」中工作菜单的折叠分组名
                  </span>
                </label>
              </div>

              {editDraft.mode !== "personal" && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <input
                    type="checkbox"
                    checked={editDraft.enabledPlugins.includes(PLUGIN_GS_SUITE)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      const nextPlugins = checked
                        ? Array.from(new Set([...editDraft.enabledPlugins, ...GS_ALL_PLUGIN_IDS]))
                        : editDraft.enabledPlugins.filter((id) => !GS_ALL_PLUGIN_IDS.includes(id));
                      setEditDraft({ ...editDraft, enabledPlugins: nextPlugins });
                    }}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                      <span>启用 GS 公司专属插件套件</span>
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                        仅 GS 公司使用
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      包含 GS DevOps 研发工时/MR、考勤加班费、保险保单工具、企微内网推送与腾讯文档；非 GS 公司建议保持关闭。
                    </div>
                  </div>
                </label>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="block">
                  <span className="font-medium text-slate-700">上班时间</span>
                  <input
                    type="time"
                    value={editDraft.workStartTime}
                    onChange={(e) => setEditDraft({ ...editDraft, workStartTime: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">下班时间</span>
                  <input
                    type="time"
                    value={editDraft.workEndTime}
                    onChange={(e) => setEditDraft({ ...editDraft, workEndTime: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>
                {editDraft.enabledPlugins.includes(PLUGIN_GS_SUITE) && (
                  <label className="block">
                    <span className="font-medium text-slate-700">研发工时目标%</span>
                    <input
                      type="number"
                      min={10}
                      max={90}
                      step={5}
                      value={Math.round((editDraft.rdRatioTarget ?? 0.7) * 100)}
                      onChange={(e) => {
                        const pct = Math.max(10, Math.min(90, Number(e.target.value) || 70));
                        setEditDraft({ ...editDraft, rdRatioTarget: pct / 100 });
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                )}
                <label className="block">
                  <span className="font-medium text-slate-700">主题色</span>
                  <input
                    type="color"
                    value={editDraft.color || "#2563eb"}
                    onChange={(e) => setEditDraft({ ...editDraft, color: e.target.value })}
                    className="mt-1 h-[34px] w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-1"
                  />
                </label>
              </div>

              <label className="block">
                <span className="font-medium text-slate-700">说明备注</span>
                <textarea
                  rows={2}
                  value={editDraft.description}
                  onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })}
                  placeholder="简要描述该工作空间用途或适用团队..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={savingProfile}
                onClick={() => void handleSaveProfile()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>保存档案</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 导出配置包弹窗 */}
      {exportOpen && inspectedProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Download className="h-4 w-4 text-blue-600" />
                <span>导出公司配置包（{inspectedProfile.name}.lwpack.json）</span>
              </h3>
              <button
                type="button"
                onClick={() => setExportOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={exportIncludeSecrets}
                  onChange={(e) =>
                    void handleOpenExport(inspectedProfile.id, e.target.checked)
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                />
                <span>包含 Cookie 与企微密钥（默认自动脱敏，团队共享请勿勾选）</span>
              </label>
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{exportIncludeSecrets ? "含个人凭据" : "已安全脱敏"}</span>
              </span>
            </div>

            <textarea
              readOnly
              rows={12}
              value={exporting ? "正在生成配置包..." : exportedJson}
              className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-slate-100 focus:outline-none"
            />

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={!exportedJson}
                onClick={async () => {
                  await navigator.clipboard.writeText(exportedJson);
                  toast.success("已复制配置包 JSON");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>复制 JSON</span>
              </button>
              <button
                type="button"
                disabled={!exportedJson}
                onClick={handleDownloadExportedPack}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>下载 .lwpack.json</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 导入配置包弹窗 */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Upload className="h-4 w-4 text-blue-600" />
                <span>导入公司配置包（.lwpack.json）</span>
              </h3>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5 text-blue-600" />
                <span>选择本地 .lwpack.json 文件</span>
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => handleImportFilePick(e.target.files?.[0] ?? null)}
                />
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={importActivate}
                  onChange={(e) => setImportActivate(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                />
                <span>导入后立即切换启用</span>
              </label>
            </div>

            <textarea
              rows={11}
              value={importJsonText}
              onChange={(e) => setImportJsonText(e.target.value)}
              placeholder="在此粘贴同事分享的 .lwpack.json 公司配置包内容，或点击上方按钮选择文件..."
              className="mt-3 w-full rounded-xl border border-slate-200 p-3 font-mono text-[11px] text-slate-800 focus:border-blue-500 focus:outline-none"
            />

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleImportPackSubmit()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>确认导入</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
