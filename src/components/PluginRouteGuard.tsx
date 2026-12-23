import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Building2, Home, Layers, Loader2, Plug, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import {
  BUILTIN_PLUGINS,
  GS_SUITE_PLUGIN,
  isGsSubPlugin,
  isPersonalOnlyMode,
  isPluginEnabled,
  PLUGIN_GS_SUITE,
} from "../core/pluginRegistry";
import { useAppStore } from "../store/appStore";

interface PluginRouteGuardProps {
  pluginId: string;
  children: ReactNode;
}

export function PluginRouteGuard({ pluginId, children }: PluginRouteGuardProps) {
  const navigate = useNavigate();
  const { activeWorkspace, toggleWorkspacePlugin } = useAppStore(
    useShallow((s) => ({
      activeWorkspace: s.activeWorkspace,
      toggleWorkspacePlugin: s.toggleWorkspacePlugin,
    })),
  );
  const [enabling, setEnabling] = useState(false);

  if (isPluginEnabled(activeWorkspace, pluginId)) {
    return <>{children}</>;
  }

  const personal = isPersonalOnlyMode(activeWorkspace);
  const isGsFeature = pluginId === PLUGIN_GS_SUITE || isGsSubPlugin(pluginId);
  const def =
    pluginId === PLUGIN_GS_SUITE
      ? GS_SUITE_PLUGIN
      : BUILTIN_PLUGINS.find((p) => p.id === pluginId);

  const handleEnable = async () => {
    if (!activeWorkspace || personal) return;
    setEnabling(true);
    try {
      const targetId = isGsFeature ? PLUGIN_GS_SUITE : pluginId;
      await toggleWorkspacePlugin(activeWorkspace.id, targetId, true);
      toast.success(
        isGsFeature
          ? "已启用 GS 公司专属插件套件"
          : `已启用「${def?.shortName || pluginId}」模块`,
      );
    } catch (e) {
      toast.error(String(e));
    } finally {
      setEnabling(false);
    }
  };

  return (
    <div className="mx-auto my-12 max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xs">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
        {isGsFeature ? (
          <Building2 className="h-6 w-6 text-blue-600" />
        ) : (
          <ShieldOff className="h-6 w-6 text-slate-500" />
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <h1 className="text-base font-bold text-slate-900">
          {isGsFeature
            ? "GS 公司专属插件未启用"
            : `「${def?.name || "该功能模块"}」未启用`}
        </h1>
        {isGsFeature && (
          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
            GS 专属插件
          </span>
        )}
      </div>

      <p className="mt-2 text-xs leading-relaxed text-slate-500">
        {personal
          ? "当前处于「纯个人生活模式」，所有工作与企业插件均已隐藏。如需使用此功能，请先切换至通用职场或公司工作空间。"
          : isGsFeature
            ? `「${def?.name || "此页面"}」属于 GS 公司专属定制插件（涵盖 GS DevOps、考勤加班费、保险保单工具、企微内网推送与腾讯文档）。其他公司保持关闭即可享受纯净通用工作台，不产生任何内网请求与后台保活。`
            : `当前工作空间（${activeWorkspace?.companyName || activeWorkspace?.name || "默认空间"}）未挂载该模块，您可以按需一键开启。`}
      </p>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {!personal && activeWorkspace && (
          <button
            type="button"
            disabled={enabling}
            onClick={() => void handleEnable()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-blue-700 disabled:opacity-50"
          >
            {enabling ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plug className="h-3.5 w-3.5" />
            )}
            <span>
              {isGsFeature ? "在当前空间启用 GS 专属插件" : `启用「${def?.shortName || "该模块"}」`}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={() => navigate("/workspaces")}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Layers className="h-3.5 w-3.5 text-blue-600" />
          <span>前往插件中心</span>
        </button>
        <button
          type="button"
          onClick={() => navigate("/today")}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
        >
          <Home className="h-3.5 w-3.5" />
          <span>返回今日</span>
        </button>
      </div>
    </div>
  );
}
