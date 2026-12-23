import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Building2,
  Calculator,
  Check,
  Clock,
  Coffee,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  FolderSearch,
  Import,
  Layers,
  Loader2,
  Lock,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import { confirmDialog } from "../components/ConfirmDialog";
import { OnboardingWizardModal } from "../components/OnboardingWizardModal";
import { WechatPreviewCard } from "../components/WechatPreviewCard";
import {
  GS_SUB_PLUGINS,
  GS_SUITE_PLUGIN,
  PLUGIN_ATTENDANCE,
  PLUGIN_DEVOPS,
  PLUGIN_GS_SUITE,
  PLUGIN_WECHAT_NOTIFY,
  UNIVERSAL_BUILTIN_PLUGINS,
  UNIVERSAL_DEFAULT_PLUGIN_IDS,
  countEnabledGsSubPlugins,
  isGsPluginEnabled,
  isPersonalOnlyMode,
  isPluginEnabled,
} from "../core/pluginRegistry";
import {
  FONT_SCALE_OPTIONS,
  THEME_OPTIONS,
  loadAppearancePrefs,
  saveAppearancePrefs,
  type LwAppearancePrefs,
} from "../lib/appearance";
import { api, wtCall } from "../lib/api";
import {
  type StrictUnlockMode,
  WEEKDAY_OPTIONS,
  evaluateWorkSchedule,
  formatStrictPolicySummary,
  formatWorkDaysSummary,
} from "../lib/breakSchedule";
import type {
  CookieRec,
  ReleaseUpdateInfo,
  Settings,
  WechatConfig,
  WorkspaceProfile,
} from "../lib/types";
import { APP_RELEASE_DATE, APP_VERSION } from "../lib/version";
import { detectClientPlatform } from "../lib/runtimePlatform";
import {
  WECHAT_TEMPLATE_FIELDS,
  WECHAT_TEMPLATE_PRESETS,
  type WechatTemplateKey,
  type WechatTemplatePreset,
  fillMissingWechatTemplates,
  formatWechatSampleText,
} from "../lib/wechatTemplates";
import { useAppStore } from "../store/appStore";
import { useAttendanceStore, useFocusStore, useLogStore } from "../store/runtimeStore";

function cloneSettings(s: Settings): Settings {
  return JSON.parse(JSON.stringify(s)) as Settings;
}

export function SettingsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const breakLockSectionRef = useRef<HTMLElement | null>(null);
  const {
    settings,
    workspaceState,
    activeWorkspace,
    saveSettings,
    chooseDataRoot,
    switchWorkspace,
    upsertWorkspace,
    toggleWorkspacePlugin,
    setUser,
    pushLog,
  } = useAppStore(
    useShallow((s) => ({
      settings: s.settings,
      workspaceState: s.workspaceState,
      activeWorkspace: s.activeWorkspace,
      saveSettings: s.saveSettings,
      chooseDataRoot: s.chooseDataRoot,
      switchWorkspace: s.switchWorkspace,
      upsertWorkspace: s.upsertWorkspace,
      toggleWorkspacePlugin: s.toggleWorkspacePlugin,
      setUser: s.setUser,
      pushLog: s.pushLog,
    })),
  );

  const [prefilledTplBanner, setPrefilledTplBanner] = useState(() =>
    Boolean(settings && fillMissingWechatTemplates(settings.worktime.wechat_config).filledAny),
  );
  const [draft, setDraft] = useState<Settings | null>(() => {
    if (!settings) return null;
    const cloned = cloneSettings(settings);
    const { next } = fillMissingWechatTemplates(cloned.worktime.wechat_config);
    cloned.worktime.wechat_config = next;
    return cloned;
  });
  const [reviewersJson, setReviewersJson] = useState<string>(() =>
    settings
      ? JSON.stringify(settings.worktime.branch_default_reviewers ?? {}, null, 2)
      : "{}",
  );
  const [projectsText, setProjectsText] = useState<string>(() =>
    settings ? (settings.worktime.branch_projects ?? []).join("\n") : "",
  );
  const draftDirtyRef = useRef(false);
  const markDraftDirty = (dirty: boolean) => {
    draftDirtyRef.current = dirty;
  };
  const [saving, setSaving] = useState(false);
  const [resettingTpl, setResettingTpl] = useState(false);
  const [showSysIdPass, setShowSysIdPass] = useState(false);
  const [tplPreviewMode, setTplPreviewMode] = useState(true);
  const [appearance, setAppearance] = useState<LwAppearancePrefs>(() => loadAppearancePrefs());
  const [wizardOpen, setWizardOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<ReleaseUpdateInfo | null>(null);
  const [companyEditState, setCompanyEditState] = useState<{
    wsKey: string;
    draft: WorkspaceProfile;
  } | null>(null);
  const [savingCompany, setSavingCompany] = useState(false);
  const [switchingWs, setSwitchingWs] = useState(false);
  const [togglingPluginId, setTogglingPluginId] = useState<string | null>(null);

  const activeWsKey = activeWorkspace ? `${activeWorkspace.id}:${activeWorkspace.updatedAt}` : "";
  const companyDraft: WorkspaceProfile | null = activeWorkspace
    ? companyEditState && companyEditState.wsKey === activeWsKey
      ? companyEditState.draft
      : activeWorkspace
    : null;
  const setCompanyDraft = (next: WorkspaceProfile) => {
    if (!activeWsKey) return;
    setCompanyEditState({ wsKey: activeWsKey, draft: next });
  };

  const {
    breakReminderMins,
    breakDurationMins,
    breakLockEnabled,
    breakStrictMode,
    strictUnlockMode,
    strictHoldSeconds,
    strictBlockEsc,
    strictAllowSnooze,
    maxSnoozePerDay,
    snoozeMinutes,
    preWarnSeconds,
    soundEnabled,
    autoExitOnFinish,
    customBreakMessage,
    workScheduleEnabled,
    workStartTime,
    workEndTime,
    lunchBreakEnabled,
    lunchStartTime,
    lunchEndTime,
    workDays,
    breakCompletedToday,
    breakSnoozedToday,
    setBreakConfig,
    resetBreakConfigToDefaults,
    resetBreakTimer,
    triggerBreakNow,
  } = useFocusStore(
    useShallow((s) => ({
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
      workDays: s.workDays,
      breakCompletedToday: s.breakCompletedToday,
      breakSnoozedToday: s.breakSnoozedToday,
      setBreakConfig: s.setBreakConfig,
      resetBreakConfigToDefaults: s.resetBreakConfigToDefaults,
      resetBreakTimer: s.resetBreakTimer,
      triggerBreakNow: s.triggerBreakNow,
    })),
  );

  const [reminderMinsInput, setReminderMinsInput] = useState(() => String(breakReminderMins));
  const [durationMinsInput, setDurationMinsInput] = useState(() => String(breakDurationMins));
  const [breakInputs, setBreakInputs] = useState<{
    holdSecs?: string;
    snoozeMins?: string;
    maxSnooze?: string;
    preWarnSecs?: string;
    customMsg?: string;
  }>({});

  const holdSecsInput = breakInputs.holdSecs ?? String(strictHoldSeconds);
  const snoozeMinsInput = breakInputs.snoozeMins ?? String(snoozeMinutes);
  const maxSnoozeInput = breakInputs.maxSnooze ?? String(maxSnoozePerDay);
  const preWarnSecsInput = breakInputs.preWarnSecs ?? String(preWarnSeconds);
  const customMsgInput = breakInputs.customMsg ?? customBreakMessage;

  useEffect(() => {
    setReminderMinsInput(String(breakReminderMins));
  }, [breakReminderMins]);

  useEffect(() => {
    setDurationMinsInput(String(breakDurationMins));
  }, [breakDurationMins]);

  useEffect(() => {
    if (location.search.includes("section=break-lock") && breakLockSectionRef.current) {
      breakLockSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [location.search]);

  const liveWorkSchedule = evaluateWorkSchedule({
    workScheduleEnabled,
    workStartTime,
    workEndTime,
    lunchBreakEnabled,
    lunchStartTime,
    lunchEndTime,
    workDays,
  });

  const toggleWorkDay = (day: number) => {
    const exists = workDays.includes(day);
    if (exists && workDays.length <= 1) {
      toast.warning("至少保留 1 个生效星期");
      return;
    }
    const next = exists ? workDays.filter((d) => d !== day) : [...workDays, day].sort((a, b) => a - b);
    setBreakConfig({ workDays: next });
  };

  useEffect(() => {
    if (!settings) return;
    if (draftDirtyRef.current) {
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              dataRoot: settings.dataRoot,
              portable: settings.portable,
              cookies: settings.cookies,
            }
          : prev,
      );
      return;
    }
    const cloned = cloneSettings(settings);
    const { next, filledAny } = fillMissingWechatTemplates(cloned.worktime.wechat_config);
    cloned.worktime.wechat_config = next;
    setDraft(cloned);
    setPrefilledTplBanner(filledAny);
    setReviewersJson(
      JSON.stringify(settings.worktime.branch_default_reviewers ?? {}, null, 2),
    );
    setProjectsText((settings.worktime.branch_projects ?? []).join("\n"));
  }, [settings]);

  if (!draft) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-gray-500">
        正在读取系统配置...
      </div>
    );
  }

  const wt = draft.worktime;
  const wx = wt.wechat_config;

  const updateWt = <K extends keyof typeof wt>(key: K, val: (typeof wt)[K]) => {
    markDraftDirty(true);
    setDraft((prev) =>
      prev ? { ...prev, worktime: { ...prev.worktime, [key]: val } } : prev,
    );
  };

  const updateWx = <K extends keyof WechatConfig>(key: K, val: WechatConfig[K]) => {
    markDraftDirty(true);
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            worktime: {
              ...prev.worktime,
              wechat_config: { ...prev.worktime.wechat_config, [key]: val },
            },
          }
        : prev,
    );
  };

  const handleChooseDataRoot = async () => {
    if (draftDirtyRef.current) {
      const ok = await confirmDialog({
        title: "存在未保存的设置更改",
        description:
          "切换数据根目录会重新加载新目录的系统配置，当前未保存的修改将会丢失，确定继续吗？",
        confirmText: "继续切换",
        cancelText: "取消",
        tone: "warning",
      });
      if (!ok) return;
    }
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "选择 LifeWork 本地数据根目录",
      });
      if (typeof selected === "string" && selected.trim()) {
        const updated = await chooseDataRoot(selected);
        const cloned = cloneSettings(updated);
        const { next, filledAny } = fillMissingWechatTemplates(cloned.worktime.wechat_config);
        cloned.worktime.wechat_config = next;
        markDraftDirty(false);
        setDraft(cloned);
        setPrefilledTplBanner(filledAny);
        setReviewersJson(
          JSON.stringify(updated.worktime.branch_default_reviewers ?? {}, null, 2),
        );
        setProjectsText((updated.worktime.branch_projects ?? []).join("\n"));
        toast.success(`数据根目录已切换为: ${updated.dataRoot}`);
      }
    } catch (e) {
      toast.error(`切换目录失败: ${String(e)}`);
    }
  };

  const handleImportOldConfig = async () => {
    try {
      const picked = await open({
        multiple: false,
        title: "选择旧版 worktime 的 config.json",
        filters: [{ name: "JSON 配置文件", extensions: ["json"] }],
      });
      if (typeof picked !== "string" || !picked) return;

      const raw = await api.readTextFile(picked);
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("config.json 格式不是合法的 JSON 对象");
      }

      // Support both flat legacy config.json and nested worktime key
      const src =
        parsed.worktime && typeof parsed.worktime === "object"
          ? (parsed.worktime as Record<string, unknown>)
          : parsed;

      const nextWt = { ...draft.worktime };
      if (typeof src.ip === "string") nextWt.ip = src.ip.trim();
      if (src.space_id !== undefined && src.space_id !== null) {
        nextWt.space_id = String(src.space_id);
      }
      if (typeof src.role_name === "string") nextWt.role_name = src.role_name;
      if (typeof src.branch_ref === "string") nextWt.branch_ref = src.branch_ref;
      if (typeof src.branch_user_tag === "string") {
        nextWt.branch_user_tag = src.branch_user_tag;
      }

      let importedProjectsText: string | null = null;
      if (Array.isArray(src.branch_projects)) {
        nextWt.branch_projects = src.branch_projects.map((p) => String(p)).filter(Boolean);
        importedProjectsText = nextWt.branch_projects.join("\n");
      }
      let nextReviewersJson: string | null = null;
      if (
        src.branch_default_reviewers &&
        typeof src.branch_default_reviewers === "object" &&
        !Array.isArray(src.branch_default_reviewers)
      ) {
        const revMap: Record<string, string> = {};
        for (const [k, v] of Object.entries(
          src.branch_default_reviewers as Record<string, unknown>,
        )) {
          revMap[k] = String(v ?? "");
        }
        nextWt.branch_default_reviewers = revMap;
        nextReviewersJson = JSON.stringify(revMap, null, 2);
      }
      if (Array.isArray(src.miss_check_members)) {
        nextWt.miss_check_members = src.miss_check_members
          .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
          .map((m) => ({
            name: String(m.name ?? ""),
            erp: String(m.erp ?? ""),
          }));
      }
      if (
        src.uat_default_handler &&
        typeof src.uat_default_handler === "object" &&
        !Array.isArray(src.uat_default_handler)
      ) {
        nextWt.uat_default_handler = src.uat_default_handler as Record<string, unknown>;
      }
      if (
        src.wechat_config &&
        typeof src.wechat_config === "object" &&
        !Array.isArray(src.wechat_config)
      ) {
        nextWt.wechat_config = {
          ...nextWt.wechat_config,
          ...(src.wechat_config as Partial<WechatConfig>),
        };
      }

      const defaultDomain = nextWt.ip.split(":")[0] || nextWt.ip || "devops.example.local";
      let nextCookies: CookieRec[] = draft.cookies;
      const rawCookies = parsed.saved_cookies ?? parsed.cookies;
      if (Array.isArray(rawCookies)) {
        nextCookies = rawCookies
          .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
          .map((c) => ({
            name: String(c.name ?? "").trim(),
            value: String(c.value ?? ""),
            domain: String(c.domain ?? "").trim() || defaultDomain,
            path: String(c.path ?? "/").trim() || "/",
          }))
          .filter((c) => c.name.length > 0);
      } else if (rawCookies && typeof rawCookies === "object") {
        nextCookies = Object.entries(rawCookies as Record<string, unknown>)
          .map(([name, value]) => ({
            name: name.trim(),
            value: String(value ?? ""),
            domain: defaultDomain,
            path: "/",
          }))
          .filter((c) => c.name.length > 0);
      }

      if (draftDirtyRef.current) {
        const ok = await confirmDialog({
          title: "覆盖未保存的设置草稿",
          description: "当前编辑区有尚未保存的更改，导入 config.json 将覆盖对应字段，确定继续吗？",
          confirmText: "继续导入",
          cancelText: "取消",
          tone: "warning",
        });
        if (!ok) return;
      }

      if (importedProjectsText !== null) {
        setProjectsText(importedProjectsText);
      }
      if (nextReviewersJson !== null) {
        setReviewersJson(nextReviewersJson);
      }
      markDraftDirty(true);
      setDraft({
        ...draft,
        cookies: nextCookies,
        worktime: nextWt,
      });
      toast.success("已导入旧版 config.json 到编辑区，请确认后点击「保存设置」生效");
    } catch (e) {
      toast.error(`导入 config.json 失败: ${String(e)}`);
    }
  };

  const handleResetTemplates = async () => {
    const ok = await confirmDialog({
      title: "恢复默认企微模板",
      description:
        "确定要将 4 个企业微信消息模板恢复为系统默认值吗？（重置后需点击「保存设置」生效）",
      confirmText: "恢复默认",
      cancelText: "取消",
      tone: "warning",
    });
    if (!ok) return;
    setResettingTpl(true);
    try {
      const [rep, mr, test, miss] = await Promise.all([
        wtCall<string>("__const", { name: "DEFAULT_TEMPLATE_REPORT" }),
        wtCall<string>("__const", { name: "DEFAULT_TEMPLATE_MR" }),
        wtCall<string>("__const", { name: "DEFAULT_TEMPLATE_TEST" }),
        wtCall<string>("__const", { name: "DEFAULT_TEMPLATE_MISS" }),
      ]);
      markDraftDirty(true);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              worktime: {
                ...prev.worktime,
                wechat_config: {
                  ...prev.worktime.wechat_config,
                  template_report: rep ?? prev.worktime.wechat_config.template_report,
                  template_mr: mr ?? prev.worktime.wechat_config.template_mr,
                  template_test: test ?? prev.worktime.wechat_config.template_test,
                  template_miss: miss ?? prev.worktime.wechat_config.template_miss,
                },
              },
            }
          : prev,
      );
      toast.success("已恢复 4 个默认企微模板（记得保存设置）");
    } catch (e) {
      toast.error(`读取默认模板失败: ${String(e)}`);
    } finally {
      setResettingTpl(false);
    }
  };

  const handleSave = async () => {
    let parsedReviewers: Record<string, string> = {};
    try {
      const rawRev = JSON.parse(reviewersJson.trim() || "{}") as unknown;
      if (!rawRev || typeof rawRev !== "object" || Array.isArray(rawRev)) {
        throw new Error("默认评审人映射必须是 JSON 对象，例如 {\"repo\": \"姓名\"}");
      }
      for (const [k, v] of Object.entries(rawRev as Record<string, unknown>)) {
        parsedReviewers[k] = String(v ?? "");
      }
    } catch (e) {
      toast.error(`默认评审人 JSON 无效: ${String(e)}`);
      return;
    }

    const parsedProjects = projectsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const toSave: Settings = {
      ...draft,
      worktime: {
        ...draft.worktime,
        branch_user_tag: (draft.worktime.branch_user_tag ?? "meng").trim(),
        branch_projects: parsedProjects,
        branch_default_reviewers: parsedReviewers,
      },
    };

    setSaving(true);
    try {
      if (
        activeWorkspace &&
        companyDraft &&
        !isPersonalOnlyMode(activeWorkspace) &&
        companyDraft.name.trim() &&
        (companyDraft.name.trim() !== activeWorkspace.name ||
          companyDraft.companyName.trim() !== activeWorkspace.companyName ||
          (companyDraft.navGroupTitle.trim() || "工作") !== activeWorkspace.navGroupTitle ||
          companyDraft.workStartTime !== activeWorkspace.workStartTime ||
          companyDraft.workEndTime !== activeWorkspace.workEndTime ||
          companyDraft.rdRatioTarget !== activeWorkspace.rdRatioTarget ||
          companyDraft.color !== activeWorkspace.color ||
          companyDraft.description.trim() !== activeWorkspace.description)
      ) {
        await upsertWorkspace({
          ...companyDraft,
          name: companyDraft.name.trim(),
          companyName: companyDraft.companyName.trim(),
          navGroupTitle: companyDraft.navGroupTitle.trim() || "工作",
          description: companyDraft.description.trim(),
        });
      }
      const saved = await saveSettings(toSave);
      markDraftDirty(false);
      const cloned = cloneSettings(saved);
      const { next, filledAny } = fillMissingWechatTemplates(cloned.worktime.wechat_config);
      cloned.worktime.wechat_config = next;
      setDraft(cloned);
      setPrefilledTplBanner(filledAny);
      setReviewersJson(
        JSON.stringify(saved.worktime.branch_default_reviewers ?? {}, null, 2),
      );
      setProjectsText((saved.worktime.branch_projects ?? []).join("\n"));
      if (devopsEnabled) {
        await api.wtRestart();
        if (saved.cookies.length > 0) {
          try {
            const who = await api.whoami();
            setUser(who);
          } catch (err) {
            pushLog(`⚠️ 重启后校验登录态失败（Cookie 可能已过期）: ${String(err)}`);
          }
        }
      }

      if (wechatEnabled) {
        try {
          await wtCall("__set_wechat_config", { cfg: saved.worktime.wechat_config });
        } catch {
          // Ignore if sidecar isn't ready for optional push config sync
        }
      }

      toast.success("设置已保存并已立即生效");
    } catch (e) {
      toast.error(`保存设置失败: ${String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const applyPreset = async (preset: WechatTemplatePreset) => {
    const hasCustomTpl = [
      wx.template_report,
      wx.template_mr,
      wx.template_test,
      wx.template_miss,
    ].some((t) => Boolean(t?.trim()));
    if (hasCustomTpl) {
      const ok = await confirmDialog({
        title: `应用「${preset.name}」模板`,
        description: "这将覆盖当前编辑区的 4 个企业微信消息模板内容，确定继续吗？",
        confirmText: "应用模板",
        cancelText: "取消",
        tone: "warning",
      });
      if (!ok) return;
    }
    markDraftDirty(true);
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            worktime: {
              ...prev.worktime,
              wechat_config: {
                ...prev.worktime.wechat_config,
                ...preset.templates,
              },
            },
          }
        : prev,
    );
    setPrefilledTplBanner(true);
    toast.success(`已应用「${preset.name}」通知模板（记得点击顶部「保存设置」）`);
  };

  const appendTemplateVar = (key: WechatTemplateKey, token: string) => {
    const cur = wx[key] || "";
    const sep = cur && !cur.endsWith(" ") && !cur.endsWith("\n") ? " " : "";
    updateWx(key, `${cur}${sep}${token}`);
  };

  const handleSaveCompanyProfile = async (syncSchedule = false) => {
    if (!companyDraft) return;
    if (!companyDraft.name.trim()) {
      toast.error("工作空间名称不能为空");
      return;
    }
    setSavingCompany(true);
    try {
      await upsertWorkspace({
        ...companyDraft,
        name: companyDraft.name.trim(),
        companyName: companyDraft.companyName.trim(),
        navGroupTitle: companyDraft.navGroupTitle.trim() || "工作",
        description: companyDraft.description.trim(),
      });
      if (syncSchedule) {
        setBreakConfig({
          workStartTime: companyDraft.workStartTime,
          workEndTime: companyDraft.workEndTime,
        });
        if (isPluginEnabled(companyDraft, PLUGIN_ATTENDANCE)) {
          try {
            const attStore = useAttendanceStore.getState();
            const curAtt = attStore.config ?? (await api.getAttendanceConfig());
            await attStore.saveAttendanceConfig({
              ...curAtt,
              workStartTime: companyDraft.workStartTime,
              workEndTime: companyDraft.workEndTime,
            });
          } catch {
            // Attendance sync is best-effort
          }
        }
      }
      toast.success(
        syncSchedule
          ? `已保存「${companyDraft.companyName.trim() || companyDraft.name.trim()}」公司配置，并同步作息至定时休息与考勤`
          : `已保存「${companyDraft.companyName.trim() || companyDraft.name.trim()}」公司配置`,
      );
    } catch (e) {
      toast.error(`保存公司配置失败: ${String(e)}`);
    } finally {
      setSavingCompany(false);
    }
  };

  const gsEnabled = isGsPluginEnabled(activeWorkspace);
  const gsSubCount = countEnabledGsSubPlugins(activeWorkspace);
  const devopsEnabled = isPluginEnabled(activeWorkspace, PLUGIN_DEVOPS);
  const attendanceEnabled = isPluginEnabled(activeWorkspace, PLUGIN_ATTENDANCE);
  const wechatEnabled = isPluginEnabled(activeWorkspace, PLUGIN_WECHAT_NOTIFY);

  const handleEnableAllUniversalPlugins = async () => {
    if (!activeWorkspace) return;
    setSavingCompany(true);
    try {
      const merged = Array.from(
        new Set([...activeWorkspace.enabledPlugins, ...UNIVERSAL_DEFAULT_PLUGIN_IDS]),
      );
      await upsertWorkspace({
        ...activeWorkspace,
        enabledPlugins: merged,
      });
      toast.success("已启用全部跨行业通用工作与职业百宝箱插件");
    } catch (e) {
      toast.error(`启用失败: ${String(e)}`);
    } finally {
      setSavingCompany(false);
    }
  };

  const handleExportSanitizedConfig = async () => {
    const sanitized = {
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      dataRoot: draft.dataRoot,
      worktime: {
        ...draft.worktime,
        wechat_config: {
          ...draft.worktime.wechat_config,
          sys_id_pass: draft.worktime.wechat_config.sys_id_pass ? "***" : "",
          webhook_url: draft.worktime.wechat_config.webhook_url ? "***" : "",
        },
      },
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(sanitized, null, 2));
      toast.success("已复制脱敏后的系统配置 JSON（不含 Cookie 与密钥）");
    } catch (e) {
      toast.error(`导出失败: ${String(e)}`);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-8">
      {/* 系统版本、更新检测与商业授权信息卡 */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-xs font-bold text-white shadow-2xs">
              LW
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-slate-900">LifeWork Studio v{APP_VERSION}</span>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                  {draft.portable ? "单文件便携版" : detectClientPlatform().shortBadge}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                  {detectClientPlatform().label}
                </span>
                <span className="text-[11px] text-slate-400">发布日期 {APP_RELEASE_DATE}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                本地数据主权优先 · 所有任务、专注、身心修整、财务与工作空间配置均保存于您的本地数据根目录。
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>行业场景向导</span>
            </button>
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={async () => {
                setCheckingUpdate(true);
                try {
                  const res = await api.checkLatestRelease();
                  setUpdateInfo(res);
                  if (res.hasUpdate) {
                    toast.success(`发现新版本 v${res.latestVersion}（当前 v${res.currentVersion}）`);
                  } else {
                    toast.success(`当前已是最新版本 v${res.currentVersion}`);
                  }
                } catch (err) {
                  toast.error(String(err));
                } finally {
                  setCheckingUpdate(false);
                }
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? "animate-spin" : ""}`} />
              <span>{checkingUpdate ? "检查中..." : "检查新版本"}</span>
            </button>
            <button
              type="button"
              onClick={() => useLogStore.getState().setLogDrawerOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <ScrollText className="h-3.5 w-3.5 text-slate-500" />
              <span>运行日志</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportSanitizedConfig()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-blue-600" />
              <span>脱敏配置</span>
            </button>
          </div>
        </div>

        {updateInfo && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
              updateInfo.hasUpdate
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                : "border-slate-200 bg-slate-50 text-slate-700"
            }`}
          >
            <div>
              <span className="font-semibold">
                {updateInfo.hasUpdate
                  ? `🎉 检测到新版本 v${updateInfo.latestVersion}（当前 v${updateInfo.currentVersion}）`
                  : `✅ 当前 v${updateInfo.currentVersion} 已是最新正式版本`}
              </span>
              {updateInfo.publishedAt && (
                <span className="ml-2 text-[11px] opacity-75">
                  发布于 {updateInfo.publishedAt.slice(0, 10)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {updateInfo.downloadUrl && updateInfo.hasUpdate && (
                <button
                  type="button"
                  onClick={() => {
                    void api.openExternalUrl(updateInfo.downloadUrl!).catch(() => {});
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
                >
                  <Download className="h-3 w-3" />
                  <span>
                    {updateInfo.assetName
                      ? `下载 ${updateInfo.assetName}`
                      : detectClientPlatform().downloadButtonLabel}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  void api.openExternalUrl(updateInfo.releaseUrl).catch(() => {});
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>更新说明</span>
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2 text-[11px] text-slate-600">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-700">全平台客户端支持：</span>
            <span className="rounded-md bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">
              Windows (.exe 便携版)
            </span>
            <span className="rounded-md bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">
              macOS (Apple Silicon / Intel .dmg)
            </span>
            <span className="rounded-md bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">
              Linux (.AppImage / .deb / .rpm)
            </span>
            <span className="rounded-md bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">
              HarmonyOS NEXT (鸿蒙 PC/平板/手机工程)
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              void api
                .openExternalUrl("https://github.com/wmsir/worklife-public/releases")
                .catch(() => {});
            }}
            className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
          >
            <span>下载多端客户端</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
            <span>
              Copyright © 2026 FWPT.CN (wmsir) · 个人非商用免费（PolyForm Noncommercial 1.0.0）· 企业/商业授权联系{" "}
              <code className="font-mono text-slate-700">admin@fwpt.cn</code>
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              void api.openExternalUrl("https://fwpt.cn").catch(() => {});
            }}
            className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
          >
            <span>访问 fwpt.cn 官网</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* 外观护眼底色与界面字号缩放 */}
      <section className="lw-card p-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Palette className="h-4 w-4 text-emerald-600" />
            <span>外观护眼底色与字号舒适度</span>
          </div>
          <span className="text-[11px] text-slate-400">即时生效，自动本地记忆</span>
        </div>

        <div className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <div className="mb-2 font-medium text-slate-700">护眼画布主题</div>
            <div className="grid grid-cols-3 gap-2">
              {THEME_OPTIONS.map((t) => {
                const active = appearance.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      const next = { ...appearance, theme: t.id };
                      setAppearance(next);
                      saveAppearancePrefs(next);
                      toast.success(`已切换为「${t.label}」`);
                    }}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      active
                        ? "border-blue-500 bg-blue-50/40 ring-1 ring-blue-300"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className="mb-1.5 block h-5 w-full rounded-lg border"
                      style={{ backgroundColor: t.swatch, borderColor: t.border }}
                    />
                    <div className="font-semibold text-slate-800">{t.label}</div>
                    <div className="mt-0.5 text-[10px] text-slate-400">{t.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 font-medium text-slate-700">全局字号缩放（适配 2K/4K 高分屏）</div>
            <div className="grid grid-cols-3 gap-2">
              {FONT_SCALE_OPTIONS.map((f) => {
                const active = appearance.fontScale === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      const next = { ...appearance, fontScale: f.id };
                      setAppearance(next);
                      saveAppearancePrefs(next);
                      toast.success(`已切换字号为「${f.label} (${f.pct})」`);
                    }}
                    className={`rounded-xl border p-3 text-center transition ${
                      active
                        ? "border-blue-500 bg-blue-600 font-semibold text-white shadow-2xs"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-xs">{f.label}</div>
                    <div
                      className={`mt-1 font-mono text-[11px] ${
                        active ? "text-blue-100" : "text-slate-400"
                      }`}
                    >
                      {f.pct}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <OnboardingWizardModal open={wizardOpen} onClose={() => setWizardOpen(false)} />

      {/* 当前公司与工作空间配置（存量公司配置直达编辑） */}
      {activeWorkspace && companyDraft && (
        <section className="rounded-2xl border border-blue-200/80 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-2xs"
                style={{ backgroundColor: companyDraft.color || "#2563eb" }}
              >
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    当前公司与工作空间配置
                  </h2>
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                    {companyDraft.companyName.trim() || companyDraft.name}
                  </span>
                  {activeWorkspace.id === "enterprise-default" && (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                      兼容全部历史公司配置
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  自由配置公司名称、工作空间显示名、侧栏菜单分组名与标准作息；通过下方「GS 公司专属插件」开关决定是否挂载 GS 内部业务功能，其他公司关闭即可纯净使用。
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="切换当前工作空间"
                disabled={switchingWs}
                value={activeWorkspace.id}
                onChange={async (e) => {
                  const nextId = e.target.value;
                  if (!nextId || nextId === activeWorkspace.id) return;
                  setSwitchingWs(true);
                  try {
                    await switchWorkspace(nextId);
                    const target = workspaceState?.profiles.find((p) => p.id === nextId);
                    toast.success(`已切换至「${target?.companyName || target?.name || nextId}」`);
                  } catch (err) {
                    toast.error(String(err));
                  } finally {
                    setSwitchingWs(false);
                  }
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                {(workspaceState?.profiles ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.mode !== "personal" && p.companyName.trim()
                      ? `${p.companyName.trim()} (${p.name})`
                      : p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => navigate("/workspaces")}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Layers className="h-3.5 w-3.5 text-blue-600" />
                <span>多公司 / 插件中心</span>
              </button>
            </div>
          </div>

          {isPersonalOnlyMode(activeWorkspace) ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-pink-200 bg-pink-50/60 px-4 py-3 text-xs text-pink-900">
              <div>
                <div className="font-semibold">当前处于「纯个人生活模式」，所有公司功能已暂时隐藏</div>
                <div className="mt-0.5 text-[11px] text-pink-700">
                  您之前配置的公司 DevOps、考勤、保单工具、企微与腾讯文档数据均完整保存在企业工作空间中，随时一键切回即可恢复全部功能。
                </div>
              </div>
              <button
                type="button"
                disabled={switchingWs}
                onClick={async () => {
                  setSwitchingWs(true);
                  try {
                    await switchWorkspace("enterprise-default");
                    toast.success("已切回企业工作空间，原有公司功能与配置已全部恢复");
                  } catch (err) {
                    toast.error(String(err));
                  } finally {
                    setSwitchingWs(false);
                  }
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>切回企业工作空间</span>
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">公司 / 组织名称</span>
                  <input
                    type="text"
                    value={companyDraft.companyName}
                    onChange={(e) =>
                      setCompanyDraft({ ...companyDraft, companyName: e.target.value })
                    }
                    placeholder="如 XX科技有限公司 / 财险研发部"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                  <span className="mt-1 block text-[10px] text-slate-400">
                    显示于左侧栏顶部卡片、窗口标题与每日工作日报抬头
                  </span>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">工作空间档案名 *</span>
                  <input
                    type="text"
                    value={companyDraft.name}
                    onChange={(e) => setCompanyDraft({ ...companyDraft, name: e.target.value })}
                    placeholder="如 默认企业工作空间"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                  <span className="mt-1 block text-[10px] text-slate-400">
                    多公司切换时的档案名称标识
                  </span>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">侧栏工作分组标题</span>
                  <input
                    type="text"
                    value={companyDraft.navGroupTitle}
                    onChange={(e) =>
                      setCompanyDraft({ ...companyDraft, navGroupTitle: e.target.value })
                    }
                    placeholder="默认：工作"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                  <span className="mt-1 block text-[10px] text-slate-400">
                    左侧「我的项目空间」中工作树节点的自定义名称
                  </span>
                </label>
              </div>

              <div
                className={`grid grid-cols-2 gap-3.5 ${
                  devopsEnabled ? "md:grid-cols-4" : "md:grid-cols-3"
                }`}
              >
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">标准上班时间</span>
                  <input
                    type="time"
                    value={companyDraft.workStartTime}
                    onChange={(e) =>
                      setCompanyDraft({ ...companyDraft, workStartTime: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">标准下班时间</span>
                  <input
                    type="time"
                    value={companyDraft.workEndTime}
                    onChange={(e) =>
                      setCompanyDraft({ ...companyDraft, workEndTime: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                </label>
                {devopsEnabled && (
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">
                      研发工时目标比（当前 {Math.round((companyDraft.rdRatioTarget ?? 0.7) * 100)}%:
                      {100 - Math.round((companyDraft.rdRatioTarget ?? 0.7) * 100)}%）
                    </span>
                    <input
                      type="number"
                      min={10}
                      max={90}
                      step={5}
                      value={Math.round((companyDraft.rdRatioTarget ?? 0.7) * 100)}
                      onChange={(e) => {
                        const pct = Math.max(10, Math.min(90, Number(e.target.value) || 70));
                        setCompanyDraft({ ...companyDraft, rdRatioTarget: pct / 100 });
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                    />
                  </label>
                )}
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">空间标识色</span>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="color"
                      value={companyDraft.color || "#2563eb"}
                      onChange={(e) => setCompanyDraft({ ...companyDraft, color: e.target.value })}
                      className="h-[34px] w-12 cursor-pointer rounded-xl border border-slate-200 bg-white p-1"
                    />
                    <span className="font-mono text-[11px] text-slate-500">
                      {companyDraft.color || "#2563eb"}
                    </span>
                  </div>
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">公司 / 部门说明备注</span>
                <input
                  type="text"
                  value={companyDraft.description}
                  onChange={(e) =>
                    setCompanyDraft({ ...companyDraft, description: e.target.value })
                  }
                  placeholder="选填：如 财产险研发团队 · 内网 DevOps + 考勤 + 保单流水线"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </label>

              {/* GS 公司专属插件独立总开关 + 通用插件快速开关 */}
              <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition ${
                    gsEnabled
                      ? "border-blue-200 bg-blue-50/60"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${
                        gsEnabled
                          ? "bg-blue-600 text-white"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      GS
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <span>{GS_SUITE_PLUGIN.name}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            gsEnabled
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {gsEnabled
                            ? `已启用 (${gsSubCount}/${GS_SUB_PLUGINS.length} 子模块)`
                            : "已关闭 · 适合其他公司"}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        一键控制 GS 专属 DevOps、考勤加班费、保险保单工具、企微推送与腾讯文档
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={togglingPluginId === PLUGIN_GS_SUITE}
                    onClick={async () => {
                      setTogglingPluginId(PLUGIN_GS_SUITE);
                      try {
                        await toggleWorkspacePlugin(
                          activeWorkspace.id,
                          PLUGIN_GS_SUITE,
                          !gsEnabled,
                        );
                        toast.success(
                          !gsEnabled
                            ? "GS 公司专属插件已启用"
                            : "GS 公司专属插件已关闭，相关菜单与配置已隐藏",
                        );
                      } catch (err) {
                        toast.error(String(err));
                      } finally {
                        setTogglingPluginId(null);
                      }
                    }}
                    aria-pressed={gsEnabled}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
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

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-700">
                    跨行业通用模块与职业套件（
                    {
                      UNIVERSAL_BUILTIN_PLUGINS.filter((p) =>
                        isPluginEnabled(activeWorkspace, p.id),
                      ).length
                    }
                    /{UNIVERSAL_BUILTIN_PLUGINS.length}，点击即可开关）
                  </span>
                  {UNIVERSAL_DEFAULT_PLUGIN_IDS.some(
                    (id) => !isPluginEnabled(activeWorkspace, id),
                  ) && (
                    <button
                      type="button"
                      disabled={savingCompany}
                      onClick={() => void handleEnableAllUniversalPlugins()}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <ShieldCheck className="h-3 w-3" />
                      <span>启用全部通用模块</span>
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {UNIVERSAL_BUILTIN_PLUGINS.map((plug) => {
                    const enabled = isPluginEnabled(activeWorkspace, plug.id);
                    const busy = togglingPluginId === plug.id;
                    return (
                      <button
                        key={plug.id}
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setTogglingPluginId(plug.id);
                          try {
                            await toggleWorkspacePlugin(activeWorkspace.id, plug.id, !enabled);
                            toast.success(`${plug.shortName} 已${!enabled ? "启用" : "停用"}`);
                          } catch (err) {
                            toast.error(String(err));
                          } finally {
                            setTogglingPluginId(null);
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                          enabled
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                            : "border-slate-200 bg-white text-slate-400 hover:border-blue-300 hover:text-blue-600"
                        }`}
                      >
                        {busy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : enabled ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
                        )}
                        <span>{plug.shortName}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingCompany}
                  onClick={() => void handleSaveCompanyProfile(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>
                    {attendanceEnabled
                      ? "保存并同步作息到休息锁屏/考勤"
                      : "保存并同步作息到休息锁屏"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={savingCompany}
                  onClick={() => void handleSaveCompanyProfile(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingCompany ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>保存公司配置</span>
                </button>
              </div>
            </>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">系统设置</h1>
          <p className="mt-0.5 text-xs text-gray-500">
            {devopsEnabled || wechatEnabled
              ? "配置离线台账存储目录、GS DevOps 服务参数、Git 默认仓库及企业微信通知。"
              : "配置离线数据根目录、护眼休息锁屏与本地工作区基础参数。"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {(devopsEnabled || wechatEnabled) && (
            <button
              type="button"
              onClick={handleImportOldConfig}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              <Import className="h-3.5 w-3.5 text-blue-600" />
              <span>从旧 worktime config.json 导入</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>{saving ? "保存中..." : "保存设置"}</span>
          </button>
        </div>
      </div>

      {/* 强制定时休息与工作时间完整配置 */}
      <section
        id="break-lock-section"
        ref={breakLockSectionRef}
        className="rounded-2xl border border-teal-200/80 bg-white p-5 shadow-2xs space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
              <Coffee className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-gray-900">
                  强制定时休息与工作时间配置
                </h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    breakReminderMins <= 0
                      ? "bg-slate-100 text-slate-500"
                      : liveWorkSchedule.active
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {breakReminderMins <= 0 ? "已关闭" : liveWorkSchedule.label}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-gray-500">
                所有规则即时生效并同步至本地配置（`.lifework/break_lock.json`）。今日已完成休息{" "}
                <strong className="text-teal-700">{breakCompletedToday}</strong> 次
                {maxSnoozePerDay > 0 ? (
                  <>
                    ，已推迟 <strong className="text-amber-700">{breakSnoozedToday}</strong>/
                    {maxSnoozePerDay} 次
                  </>
                ) : null}
                。
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                resetBreakConfigToDefaults();
                setBreakInputs({});
                toast.success("已恢复默认休息与工作时间规则");
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
            >
              <span>恢复默认</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetBreakTimer();
                toast.info(
                  breakReminderMins > 0
                    ? `已重置计时：${breakReminderMins} 分钟后进入休息锁屏`
                    : "当前未开启定时休息提醒",
                );
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>重置计时</span>
            </button>
            <button
              type="button"
              onClick={() => triggerBreakNow()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-700"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>立即预览休息锁屏</span>
            </button>
          </div>
        </div>

        {/* 1. 基础计时与预警节奏 */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-slate-800">1. 基础计时与预警节奏</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3">
              <span className="block text-[11px] font-medium text-gray-700">
                工作提醒周期（0=关闭，分）
              </span>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={240}
                  value={reminderMinsInput}
                  onChange={(e) => setReminderMinsInput(e.target.value)}
                  onBlur={() => {
                    const trimmed = reminderMinsInput.trim();
                    const val = trimmed === "" ? NaN : Number(trimmed);
                    if (!Number.isFinite(val)) {
                      setReminderMinsInput(String(breakReminderMins));
                      return;
                    }
                    const clamped = Math.max(0, Math.min(240, Math.round(val)));
                    setReminderMinsInput(String(clamped));
                    if (clamped !== breakReminderMins) {
                      setBreakConfig({ breakReminderMins: clamped });
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                  }}
                  className="w-16 rounded-lg border border-gray-200 bg-white px-2 py-1 font-mono text-xs text-gray-800 focus:border-teal-500 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1">
                  {[30, 45, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setBreakConfig({ breakReminderMins: m })}
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                        breakReminderMins === m
                          ? "bg-teal-600 text-white"
                          : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3">
              <span className="block text-[11px] font-medium text-gray-700">
                每次休息时长（1~30 分）
              </span>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={durationMinsInput}
                  onChange={(e) => setDurationMinsInput(e.target.value)}
                  onBlur={() => {
                    const trimmed = durationMinsInput.trim();
                    const val = trimmed === "" ? NaN : Number(trimmed);
                    if (!Number.isFinite(val)) {
                      setDurationMinsInput(String(breakDurationMins));
                      return;
                    }
                    const clamped = Math.max(1, Math.min(30, Math.round(val)));
                    setDurationMinsInput(String(clamped));
                    if (clamped !== breakDurationMins) {
                      setBreakConfig({ breakDurationMins: clamped });
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                  }}
                  className="w-16 rounded-lg border border-gray-200 bg-white px-2 py-1 font-mono text-xs text-gray-800 focus:border-teal-500 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1">
                  {[3, 5, 10].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setBreakConfig({ breakDurationMins: m })}
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                        breakDurationMins === m
                          ? "bg-teal-600 text-white"
                          : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3">
              <span className="block text-[11px] font-medium text-gray-700">
                锁屏前预警时间（0=关闭，秒）
              </span>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={preWarnSecsInput}
                  onChange={(e) =>
                    setBreakInputs((p) => ({ ...p, preWarnSecs: e.target.value }))
                  }
                  onBlur={() => {
                    const val = Number(preWarnSecsInput.trim());
                    setBreakInputs((p) => ({ ...p, preWarnSecs: undefined }));
                    if (Number.isFinite(val)) {
                      setBreakConfig({ preWarnSeconds: Math.max(0, Math.min(300, Math.round(val))) });
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                  }}
                  className="w-16 rounded-lg border border-gray-200 bg-white px-2 py-1 font-mono text-xs text-gray-800 focus:border-teal-500 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1">
                  {[0, 30, 60, 120].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        setBreakInputs((p) => ({ ...p, preWarnSecs: undefined }));
                        setBreakConfig({ preWarnSeconds: sec });
                      }}
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                        preWarnSeconds === sec
                          ? "bg-teal-600 text-white"
                          : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {sec === 0 ? "关" : `${sec}s`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3">
              <span className="block text-[11px] font-medium text-gray-700">
                单次推迟顺延（1~60 分）
              </span>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={snoozeMinsInput}
                  onChange={(e) =>
                    setBreakInputs((p) => ({ ...p, snoozeMins: e.target.value }))
                  }
                  onBlur={() => {
                    const val = Number(snoozeMinsInput.trim());
                    setBreakInputs((p) => ({ ...p, snoozeMins: undefined }));
                    if (Number.isFinite(val) && val > 0) {
                      setBreakConfig({ snoozeMinutes: Math.max(1, Math.min(60, Math.round(val))) });
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                  }}
                  className="w-16 rounded-lg border border-gray-200 bg-white px-2 py-1 font-mono text-xs text-gray-800 focus:border-teal-500 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1">
                  {[3, 5, 10, 15].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setBreakInputs((p) => ({ ...p, snoozeMins: undefined }));
                        setBreakConfig({ snoozeMinutes: m });
                      }}
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                        snoozeMinutes === m
                          ? "bg-teal-600 text-white"
                          : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 2. 生效工作时间与免打扰时段 */}
        <div className="space-y-3 rounded-xl border border-blue-200/70 bg-blue-50/35 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={workScheduleEnabled}
                onChange={(e) => setBreakConfig({ workScheduleEnabled: e.target.checked })}
                className="rounded border-gray-300 text-blue-600"
              />
              <Clock className="h-3.5 w-3.5 text-blue-600" />
              <span>2. 生效工作时间控制（非工作时段 / 午休 / 周末自动静默不打扰）</span>
            </label>
            <span className="text-[11px] text-slate-500">{liveWorkSchedule.detail}</span>
          </div>

          <div
            className={`grid grid-cols-1 gap-3 md:grid-cols-2 ${
              !workScheduleEnabled ? "pointer-events-none opacity-50" : ""
            }`}
          >
            <div className="space-y-2 rounded-xl border border-white bg-white/90 p-3">
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-medium text-slate-700">
                <span>每日工作时间段</span>
                <div className="flex gap-1">
                  {[
                    { label: "09:00~17:30", s: "09:00", e: "17:30" },
                    { label: "09:00~18:00", s: "09:00", e: "18:00" },
                    { label: "09:30~18:30", s: "09:30", e: "18:30" },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() =>
                        setBreakConfig({ workStartTime: p.s, workEndTime: p.e })
                      }
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        workStartTime === p.s && workEndTime === p.e
                          ? "bg-blue-600 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={workStartTime}
                  onChange={(e) => {
                    if (e.target.value) setBreakConfig({ workStartTime: e.target.value });
                  }}
                  className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                />
                <span className="text-xs text-slate-400">至</span>
                <input
                  type="time"
                  value={workEndTime}
                  onChange={(e) => {
                    if (e.target.value) setBreakConfig({ workEndTime: e.target.value });
                  }}
                  className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <p className="text-[10px] text-slate-400">
                进入上班时间自动开启新一轮计时，超过下班时间自动停止提醒（亦支持跨零点班次）。
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-white bg-white/90 p-3">
              <label className="flex cursor-pointer items-center justify-between text-[11px] font-medium text-slate-700">
                <span className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={lunchBreakEnabled}
                    onChange={(e) => setBreakConfig({ lunchBreakEnabled: e.target.checked })}
                    className="rounded border-gray-300 text-blue-600"
                  />
                  <span>午休免打扰时段</span>
                </span>
                <span className="text-[10px] text-slate-400">午休结束后重新计时</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  disabled={!lunchBreakEnabled}
                  value={lunchStartTime}
                  onChange={(e) => {
                    if (e.target.value) setBreakConfig({ lunchStartTime: e.target.value });
                  }}
                  className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none disabled:opacity-50"
                />
                <span className="text-xs text-slate-400">至</span>
                <input
                  type="time"
                  disabled={!lunchBreakEnabled}
                  value={lunchEndTime}
                  onChange={(e) => {
                    if (e.target.value) setBreakConfig({ lunchEndTime: e.target.value });
                  }}
                  className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none disabled:opacity-50"
                />
              </div>
              <p className="text-[10px] text-slate-400">
                午休期间暂停倒计时不弹锁屏，复工时刻自动重新开始一个完整工作周期。
              </p>
            </div>
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white bg-white/90 px-3 py-2.5 ${
              !workScheduleEnabled ? "pointer-events-none opacity-50" : ""
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-slate-700">生效星期：</span>
              {WEEKDAY_OPTIONS.map((w) => {
                const active = workDays.includes(w.day);
                return (
                  <button
                    key={w.day}
                    type="button"
                    onClick={() => toggleWorkDay(w.day)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? "bg-blue-600 text-white shadow-2xs"
                        : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                    }`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5 text-[10px]">
              <span className="text-slate-400">{formatWorkDaysSummary(workDays)}</span>
              <button
                type="button"
                onClick={() => setBreakConfig({ workDays: [1, 2, 3, 4, 5] })}
                className="rounded border border-slate-200 px-1.5 py-0.5 text-slate-600 hover:bg-slate-100"
              >
                工作日
              </button>
              <button
                type="button"
                onClick={() => setBreakConfig({ workDays: [1, 2, 3, 4, 5, 6] })}
                className="rounded border border-slate-200 px-1.5 py-0.5 text-slate-600 hover:bg-slate-100"
              >
                单休
              </button>
              <button
                type="button"
                onClick={() => setBreakConfig({ workDays: [1, 2, 3, 4, 5, 6, 7] })}
                className="rounded border border-slate-200 px-1.5 py-0.5 text-slate-600 hover:bg-slate-100"
              >
                每天
              </button>
            </div>
          </div>
        </div>

        {/* 3. 强制模式与解锁策略全配置 */}
        <div className="space-y-3 rounded-xl border border-rose-200/70 bg-rose-50/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />
              <span>3. 强制模式与跳过解锁策略</span>
            </div>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-rose-200/80">
              当前：{formatStrictPolicySummary({ breakStrictMode, strictUnlockMode, strictHoldSeconds })}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-white bg-white/95 p-3 text-xs">
              <input
                type="checkbox"
                checked={breakLockEnabled}
                onChange={(e) => setBreakConfig({ breakLockEnabled: e.target.checked })}
                className="mt-0.5 rounded border-gray-300 text-teal-600"
              />
              <div>
                <div className="flex items-center gap-1 font-medium text-gray-800">
                  <Lock className="h-3.5 w-3.5 text-teal-600" />
                  <span>到期置顶全屏锁屏</span>
                </div>
                <p className="mt-0.5 text-[10px] text-gray-500">
                  关闭后仅右上角气泡提醒，不强制全屏覆盖。
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-white bg-white/95 p-3 text-xs">
              <input
                type="checkbox"
                checked={breakStrictMode}
                onChange={(e) => setBreakConfig({ breakStrictMode: e.target.checked })}
                className="mt-0.5 rounded border-gray-300 text-rose-600"
              />
              <div>
                <div className="flex items-center gap-1 font-medium text-gray-800">
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />
                  <span>开启强制防跳过模式</span>
                </div>
                <p className="mt-0.5 text-[10px] text-gray-500">
                  关闭为宽松模式（可一键跳过或推迟休息）。
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-white bg-white/95 p-3 text-xs">
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setBreakConfig({ soundEnabled: e.target.checked })}
                className="mt-0.5 rounded border-gray-300 text-teal-600"
              />
              <div>
                <div className="flex items-center gap-1 font-medium text-gray-800">
                  <Volume2 className="h-3.5 w-3.5 text-indigo-600" />
                  <span>休息开始/结束提示音</span>
                </div>
                <p className="mt-0.5 text-[10px] text-gray-500">
                  办公室静音场景可关闭轻柔提示音。
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-white bg-white/95 p-3 text-xs">
              <input
                type="checkbox"
                checked={autoExitOnFinish}
                onChange={(e) => setBreakConfig({ autoExitOnFinish: e.target.checked })}
                className="mt-0.5 rounded border-gray-300 text-teal-600"
              />
              <div>
                <div className="font-medium text-gray-800">倒计时归零自动解锁</div>
                <p className="mt-0.5 text-[10px] text-gray-500">
                  开启后休息满时长自动退出锁屏并开始下一轮计时。
                </p>
              </div>
            </label>
          </div>

          {breakStrictMode && (
            <div className="space-y-3 rounded-xl border border-rose-200/70 bg-white/95 p-3.5">
              <div className="text-[11px] font-semibold text-slate-800">
                强制模式下的紧急跳过方式
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                {(
                  [
                    {
                      mode: "hold" as StrictUnlockMode,
                      title: `长按解锁（${strictHoldSeconds} 秒）`,
                      desc: "需持续按住紧急解锁按钮达到设定秒数才能跳过，防止无意识手滑。",
                      icon: ShieldAlert,
                    },
                    {
                      mode: "math" as StrictUnlockMode,
                      title: "算术验证解锁",
                      desc: "跳过前需计算并输入一道随机加减法题，确保清醒决策。",
                      icon: Calculator,
                    },
                    {
                      mode: "none" as StrictUnlockMode,
                      title: "纯强制不可跳过",
                      desc: "倒计时归零前隐藏跳过按钮，仅保留 Windows 系统锁屏。",
                      icon: Lock,
                    },
                  ] as const
                ).map((item) => {
                  const active = strictUnlockMode === item.mode;
                  const ItemIcon = item.icon;
                  return (
                    <button
                      key={item.mode}
                      type="button"
                      onClick={() => setBreakConfig({ strictUnlockMode: item.mode })}
                      className={`rounded-xl border p-3 text-left transition ${
                        active
                          ? "border-rose-400 bg-rose-50/70 ring-1 ring-rose-300"
                          : "border-slate-200 bg-slate-50/40 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <ItemIcon
                          className={`h-3.5 w-3.5 ${active ? "text-rose-600" : "text-slate-400"}`}
                        />
                        <span>{item.title}</span>
                      </div>
                      <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                        {item.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 md:grid-cols-3">
                {strictUnlockMode === "hold" && (
                  <div>
                    <span className="block text-[11px] font-medium text-slate-700">
                      长按跳过所需秒数（1~30 秒）
                    </span>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={holdSecsInput}
                        onChange={(e) =>
                          setBreakInputs((p) => ({ ...p, holdSecs: e.target.value }))
                        }
                        onBlur={() => {
                          const val = Number(holdSecsInput.trim());
                          setBreakInputs((p) => ({ ...p, holdSecs: undefined }));
                          if (Number.isFinite(val) && val > 0) {
                            setBreakConfig({
                              strictHoldSeconds: Math.max(1, Math.min(30, Math.round(val))),
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                        }}
                        className="w-16 rounded-lg border border-rose-200 px-2 py-1 font-mono text-xs text-slate-800 focus:border-rose-400 focus:outline-none"
                      />
                      <div className="flex gap-1">
                        {[3, 5, 10, 15].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => {
                              setBreakInputs((p) => ({ ...p, holdSecs: undefined }));
                              setBreakConfig({ strictHoldSeconds: sec });
                            }}
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                              strictHoldSeconds === sec
                                ? "bg-rose-600 text-white"
                                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            }`}
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={strictBlockEsc}
                    onChange={(e) => setBreakConfig({ strictBlockEsc: e.target.checked })}
                    className="mt-0.5 rounded border-gray-300 text-rose-600"
                  />
                  <div>
                    <div className="font-medium text-slate-800">拦截 Esc 键退出锁屏</div>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      防止习惯性按 Esc 键误关休息锁屏界面。
                    </p>
                  </div>
                </label>

                <div className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5 text-xs space-y-1.5">
                  <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-800">
                    <input
                      type="checkbox"
                      checked={strictAllowSnooze}
                      onChange={(e) => setBreakConfig({ strictAllowSnooze: e.target.checked })}
                      className="rounded border-gray-300 text-amber-600"
                    />
                    <span>强制模式下仍允许推迟</span>
                  </label>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span>每日推迟上限（0=不限）</span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={maxSnoozeInput}
                      onChange={(e) =>
                        setBreakInputs((p) => ({ ...p, maxSnooze: e.target.value }))
                      }
                      onBlur={() => {
                        const val = Number(maxSnoozeInput.trim());
                        setBreakInputs((p) => ({ ...p, maxSnooze: undefined }));
                        if (Number.isFinite(val)) {
                          setBreakConfig({
                            maxSnoozePerDay: Math.max(0, Math.min(20, Math.round(val))),
                          });
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                      }}
                      className="w-14 rounded border border-slate-200 bg-white px-2 py-0.5 text-right font-mono text-xs text-slate-800 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 自定义锁屏标语 */}
          <label className="block text-xs">
            <span className="mb-1 block text-[11px] font-medium text-slate-700">
              自定义锁屏护眼提醒标语（可选，留空自动轮播内置健康小贴士）
            </span>
            <input
              type="text"
              maxLength={200}
              value={customMsgInput}
              onChange={(e) => setBreakInputs((p) => ({ ...p, customMsg: e.target.value }))}
              onBlur={() => {
                const nextMsg = customMsgInput.trim();
                setBreakInputs((p) => ({ ...p, customMsg: undefined }));
                if (nextMsg !== customBreakMessage) {
                  setBreakConfig({ customBreakMessage: nextMsg });
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
              }}
              placeholder="例如：起身接杯水、活动颈椎、远眺窗外 5 分钟，代码跑不掉！"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none"
            />
          </label>
        </div>
      </section>

      {/* 本地数据根目录 */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-gray-900">本地数据根目录</h2>
              {draft.portable && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                  便携模式
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-gray-500">
              工作任务离线文件夹、需求描述 Markdown、项目与排期模板均保存在此目录下。
            </p>
            {draft.portable && (
              <p className="mt-1 text-[11px] text-emerald-700">
                配置与数据默认保存在程序目录 LifeWorkData 下，可整体拷贝迁移
              </p>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="text"
            readOnly
            value={draft.dataRoot}
            className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-xs text-gray-700"
          />
          <button
            type="button"
            onClick={handleChooseDataRoot}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            <FolderSearch className="h-3.5 w-3.5 text-blue-600" />
            <span>选择目录</span>
          </button>
          <button
            type="button"
            onClick={() => api.openDataRoot().catch((e) => toast.error(String(e)))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            <FolderOpen className="h-3.5 w-3.5 text-amber-600" />
            <span>打开目录</span>
          </button>
        </div>
        {draft.dataRootResolved && draft.dataRootResolved !== draft.dataRoot && (
          <div className="mt-1.5 font-mono text-[11px] text-gray-500">
            实际路径：{draft.dataRootResolved}
          </div>
        )}
        {devopsEnabled && (
          <div className="mt-2 text-[11px] text-gray-400">
            当前已缓存 GS DevOps Cookie 数量：{draft.cookies.length} 条
          </div>
        )}
      </section>

      {/* GS DevOps 与 Git 分支配置（仅启用 GS DevOps 子模块时展示） */}
      {devopsEnabled && (
      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-gray-900">GS DevOps 与 Git 默认配置</h2>
            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
              GS 插件
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate("/api-config")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>查看 / 编辑全部接口与参数规则 →</span>
          </button>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-gray-700">DevOps 地址 / IP:Port</span>
            <input
              type="text"
              value={wt.ip}
              onChange={(e) => updateWt("ip", e.target.value)}
              placeholder="devops.example.local:8880"
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-700">Space ID (项目空间 ID)</span>
            <input
              type="text"
              value={wt.space_id}
              onChange={(e) => updateWt("space_id", e.target.value)}
              placeholder="26"
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-700">默认填报角色</span>
            <select
              value={wt.role_name || "开发"}
              onChange={(e) => updateWt("role_name", e.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            >
              <option value="开发">开发</option>
              <option value="测试">测试</option>
              <option value="产品">产品</option>
              <option value="运维">运维</option>
              {!["开发", "测试", "产品", "运维"].includes(wt.role_name) && wt.role_name && (
                <option value={wt.role_name}>{wt.role_name}</option>
              )}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-700">默认基准分支 (branch_ref)</span>
            <input
              type="text"
              value={wt.branch_ref}
              onChange={(e) => updateWt("branch_ref", e.target.value)}
              placeholder="UAT"
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-700">
              默认分支个人标识 (branch_user_tag)
            </span>
            <input
              type="text"
              value={wt.branch_user_tag ?? "meng"}
              onChange={(e) => updateWt("branch_user_tag", e.target.value)}
              placeholder="meng"
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            />
            <span className="mt-1 block text-[11px] text-gray-400">
              创建分支自动拼接「任务号-个人标识-源分支」时默认使用，留空则不拼接标识。
            </span>
          </label>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-gray-700">
              常用代码库列表（branch_projects，每行一个）
            </span>
            <textarea
              rows={6}
              value={projectsText}
              onChange={(e) => {
                setProjectsText(e.target.value);
                markDraftDirty(true);
              }}
              placeholder={"GROUP!TEAM/repo-name\n"}
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-700">
              默认代码评审人映射（branch_default_reviewers, JSON）
            </span>
            <textarea
              rows={6}
              value={reviewersJson}
              onChange={(e) => {
                setReviewersJson(e.target.value);
                markDraftDirty(true);
              }}
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            />
          </label>
        </div>
      </section>
      )}

      {/* GS 企业微信通知配置（仅启用 GS 企微通知子模块时展示） */}
      {wechatEnabled && (
      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-gray-900">GS 企业微信推送配置</h2>
              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                GS 插件
              </span>
            </div>
            <p className="mt-0.5 text-xs text-gray-500">
              支持内网 WebService 私聊通知与群机器人 Webhook 两种模式。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTplPreviewMode((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                tplPreviewMode
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{tplPreviewMode ? "隐藏预览" : "显示企微效果预览"}</span>
            </button>
            <button
              type="button"
              disabled={resettingTpl}
              onClick={handleResetTemplates}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-60"
            >
              {resettingTpl ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              <span>恢复默认模板</span>
            </button>
          </div>
        </div>

        {/* 预设样式选择 */}
        <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              <span>通知模板样式预设（点击一键套用 4 套精美 Markdown 卡片）</span>
            </div>
            {prefilledTplBanner && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                已预填样式模板，记得点击页面右上角「保存设置」
              </span>
            )}
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-2 md:grid-cols-3">
            {WECHAT_TEMPLATE_PRESETS.map((preset) => {
              const isActive =
                wx.template_report.trim() === preset.templates.template_report.trim() &&
                wx.template_miss.trim() === preset.templates.template_miss.trim();
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    isActive
                      ? "border-blue-400 bg-blue-50/80 ring-1 ring-blue-200"
                      : "border-gray-200 bg-white hover:border-blue-300 hover:bg-blue-50/30"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-gray-900">{preset.name}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                        isActive
                          ? "bg-blue-600 text-white"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {isActive ? "当前使用" : preset.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-gray-500">{preset.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-6 text-xs text-gray-700">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={wx.enabled}
              onChange={(e) => updateWx("enabled", e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-blue-600"
            />
            <span className="font-medium">启用企业微信通知</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={wx.auto_notify_report}
              onChange={(e) => updateWx("auto_notify_report", e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-blue-600"
            />
            <span>工时提报完成后自动推送</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={wx.auto_notify_mr}
              onChange={(e) => updateWx("auto_notify_mr", e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-blue-600"
            />
            <span>MR 创建/合并后自动推送</span>
          </label>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <label className="block">
            <span className="text-xs font-medium text-gray-700">推送模式 (mode)</span>
            <select
              value={wx.mode}
              onChange={(e) =>
                updateWx("mode", e.target.value as "webservice" | "webhook")
              }
              className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            >
              <option value="webservice">webservice (内网私聊)</option>
              <option value="webhook">webhook (群机器人)</option>
            </select>
          </label>
          <label className="block md:col-span-2">
            <span className="text-xs font-medium text-gray-700">WebService URL</span>
            <input
              type="text"
              value={wx.url}
              onChange={(e) => updateWx("url", e.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-700">sys_flag</span>
            <input
              type="text"
              value={wx.sys_flag}
              onChange={(e) => updateWx("sys_flag", e.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-700">sys_id</span>
            <input
              type="text"
              value={wx.sys_id}
              onChange={(e) => updateWx("sys_id", e.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-700">sys_id_pass</span>
            <div className="relative mt-1">
              <input
                type={showSysIdPass ? "text" : "password"}
                value={wx.sys_id_pass}
                onChange={(e) => updateWx("sys_id_pass", e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 pr-9 font-mono text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowSysIdPass((v) => !v)}
                aria-label={showSysIdPass ? "隐藏 sys_id_pass" : "显示 sys_id_pass"}
                title={showSysIdPass ? "隐藏密码" : "显示密码"}
                className="absolute inset-y-0 right-1.5 flex items-center rounded-md px-1.5 text-gray-400 hover:text-gray-700"
              >
                {showSysIdPass ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-700">user_type</span>
            <input
              type="text"
              value={wx.user_type}
              onChange={(e) => updateWx("user_type", e.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-700">
              默认接收人 (target_erp，留空发当前账号)
            </span>
            <input
              type="text"
              value={wx.target_erp}
              onChange={(e) => updateWx("target_erp", e.target.value)}
              placeholder="姓名或 ERP 工号"
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="block md:col-span-3">
            <span className="text-xs font-medium text-gray-700">Webhook URL</span>
            <input
              type="text"
              value={wx.webhook_url}
              onChange={(e) => updateWx("webhook_url", e.target.value)}
              placeholder="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..."
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-xs text-gray-800 focus:border-blue-500 focus:outline-none"
            />
          </label>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {WECHAT_TEMPLATE_FIELDS.map((field) => {
            const val = wx[field.key] || "";
            return (
              <div
                key={field.key}
                className="flex flex-col rounded-xl border border-gray-200/90 bg-gray-50/30 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-gray-800">{field.title}</span>
                  <span className="text-[10px] text-gray-400">支持企微 Markdown</span>
                </div>
                <textarea
                  rows={6}
                  value={val}
                  onChange={(e) => updateWx(field.key, e.target.value)}
                  className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 font-mono text-xs leading-relaxed text-gray-800 focus:border-blue-500 focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <span className="text-[10px] text-gray-400">变量：</span>
                  {field.vars.map((v) => (
                    <button
                      key={v.token}
                      type="button"
                      onClick={() => appendTemplateVar(field.key, v.token)}
                      title={`点击追加 ${v.token} (${v.desc})`}
                      className="rounded border border-gray-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      {v.token}
                    </button>
                  ))}
                </div>
                {tplPreviewMode && (
                  <div className="mt-2.5">
                    <div className="mb-1 text-[10px] font-medium text-emerald-700">
                      企微渲染效果预览
                    </div>
                    <WechatPreviewCard
                      content={formatWechatSampleText(val, field.sampleVars)}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      )}

      {!gsEnabled && activeWorkspace && !isPersonalOnlyMode(activeWorkspace) && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-5 py-4 text-xs">
          <div className="flex items-center gap-2.5 text-slate-600">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-[11px] font-bold text-slate-600">
              GS
            </span>
            <div>
              <div className="font-semibold text-slate-800">
                GS 公司专属配置项（DevOps / Git / 企业微信内网推送）已自动隐藏
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                当前工作空间未启用「GS 公司专属插件」，其他公司可保持关闭以享受纯净通用配置。
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={togglingPluginId === PLUGIN_GS_SUITE}
            onClick={async () => {
              setTogglingPluginId(PLUGIN_GS_SUITE);
              try {
                await toggleWorkspacePlugin(activeWorkspace.id, PLUGIN_GS_SUITE, true);
                toast.success("已启用 GS 公司专属插件，相关配置项已展开");
              } catch (err) {
                toast.error(String(err));
              } finally {
                setTogglingPluginId(null);
              }
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>启用 GS 专属插件</span>
          </button>
        </section>
      )}
    </div>
  );
}
