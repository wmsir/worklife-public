import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { useShallow } from "zustand/react/shallow";
import { toast } from "sonner";
import { ConfirmDialogHost } from "./components/ConfirmDialog";
import { BreakLockOverlay } from "./components/BreakLockOverlay";
import { Layout } from "./components/Layout";
import { ONBOARDING_DONE_KEY, OnboardingWizardModal } from "./components/OnboardingWizardModal";
import { PluginRouteGuard } from "./components/PluginRouteGuard";
import {
  api,
  onAttendanceMissAlert,
  onAttendanceTokenExpired,
  onAttendanceUpdated,
  onBackupDone,
  onDevopsSessionExpired,
  onLog,
  onWorkspaceChanged,
} from "./lib/api";
import {
  isPluginEnabled,
  PLUGIN_ATTENDANCE,
  PLUGIN_CONNECTORS,
  PLUGIN_DEVOPS,
  PLUGIN_INSURANCE_POLICY,
  PLUGIN_TENCENT_DOCS,
  PLUGIN_WORK_LEDGER,
  PLUGIN_WORK_WEEKLY,
} from "./core/pluginRegistry";
import { TodayPage } from "./pages/TodayPage";
import { useAppStore } from "./store/appStore";
import { useAttendanceStore, useFocusStore, useLogStore } from "./store/runtimeStore";

const ApiConfigPage = lazy(() =>
  import("./pages/ApiConfigPage").then((m) => ({ default: m.ApiConfigPage })),
);
const BackupPage = lazy(() =>
  import("./pages/BackupPage").then((m) => ({ default: m.BackupPage })),
);
const CalendarPage = lazy(() =>
  import("./pages/CalendarPage").then((m) => ({ default: m.CalendarPage })),
);
const ConnectorsPage = lazy(() =>
  import("./pages/ConnectorsPage").then((m) => ({ default: m.ConnectorsPage })),
);
const FocusPage = lazy(() =>
  import("./pages/FocusPage").then((m) => ({ default: m.FocusPage })),
);
const LifeFinancePage = lazy(() =>
  import("./pages/LifeFinancePage").then((m) => ({ default: m.LifeFinancePage })),
);
const LifeJournalPage = lazy(() =>
  import("./pages/LifeJournalPage").then((m) => ({ default: m.LifeJournalPage })),
);
const LifeOverviewPage = lazy(() =>
  import("./pages/LifeOverviewPage").then((m) => ({ default: m.LifeOverviewPage })),
);
const SelfCarePage = lazy(() =>
  import("./pages/SelfCarePage").then((m) => ({ default: m.SelfCarePage })),
);
const NotesPage = lazy(() =>
  import("./pages/NotesPage").then((m) => ({ default: m.NotesPage })),
);
const ProjectPage = lazy(() =>
  import("./pages/ProjectPage").then((m) => ({ default: m.ProjectPage })),
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const TaskMdPage = lazy(() =>
  import("./pages/TaskMdPage").then((m) => ({ default: m.TaskMdPage })),
);
const TemplatesPage = lazy(() =>
  import("./pages/TemplatesPage").then((m) => ({ default: m.TemplatesPage })),
);
const TencentDocsPage = lazy(() =>
  import("./pages/TencentDocsPage").then((m) => ({ default: m.TencentDocsPage })),
);
const TodosPage = lazy(() =>
  import("./pages/TodosPage").then((m) => ({ default: m.TodosPage })),
);
const ToolboxPage = lazy(() =>
  import("./pages/ToolboxPage").then((m) => ({ default: m.ToolboxPage })),
);
const WorkBranchPage = lazy(() =>
  import("./pages/WorkBranchPage").then((m) => ({ default: m.WorkBranchPage })),
);
const WorkAttendancePage = lazy(() =>
  import("./pages/WorkAttendancePage").then((m) => ({ default: m.WorkAttendancePage })),
);
const WorkFlowPage = lazy(() =>
  import("./pages/WorkFlowPage").then((m) => ({ default: m.WorkFlowPage })),
);
const WorkLedgerPage = lazy(() =>
  import("./pages/WorkLedgerPage").then((m) => ({ default: m.WorkLedgerPage })),
);
const WorkMissPage = lazy(() =>
  import("./pages/WorkMissPage").then((m) => ({ default: m.WorkMissPage })),
);
const WorkMrPage = lazy(() =>
  import("./pages/WorkMrPage").then((m) => ({ default: m.WorkMrPage })),
);
const WorkOverviewPage = lazy(() =>
  import("./pages/WorkOverviewPage").then((m) => ({ default: m.WorkOverviewPage })),
);
const WorkPolicyPipelinePage = lazy(() =>
  import("./pages/WorkPolicyPipelinePage").then((m) => ({
    default: m.WorkPolicyPipelinePage,
  })),
);
const WorkPolicyPreviewPage = lazy(() =>
  import("./pages/WorkPolicyPreviewPage").then((m) => ({
    default: m.WorkPolicyPreviewPage,
  })),
);
const WorkReportPage = lazy(() =>
  import("./pages/WorkReportPage").then((m) => ({ default: m.WorkReportPage })),
);
const WorkTeamPage = lazy(() =>
  import("./pages/WorkTeamPage").then((m) => ({ default: m.WorkTeamPage })),
);
const WorkWeeklyPage = lazy(() =>
  import("./pages/WorkWeeklyPage").then((m) => ({ default: m.WorkWeeklyPage })),
);
const WorkspacesPage = lazy(() =>
  import("./pages/WorkspacesPage").then((m) => ({ default: m.WorkspacesPage })),
);

function RouteLoadingFallback() {
  return (
    <div className="flex h-48 items-center justify-center text-xs text-slate-400">
      正在加载页面模块…
    </div>
  );
}

export default function App() {
  const navigate = useNavigate();
  const {
    bootstrap,
    initialized,
    settings,
    todos,
    tasks,
    notes,
    habits,
    countdowns,
    finance,
    workspaceState,
    activeWorkspace,
    setUser,
    setWorkspaceState,
    refreshBackupConfig,
  } = useAppStore(
    useShallow((s) => ({
      bootstrap: s.bootstrap,
      initialized: s.initialized,
      settings: s.settings,
      todos: s.todos,
      tasks: s.tasks,
      notes: s.notes,
      habits: s.habits,
      countdowns: s.countdowns,
      finance: s.finance,
      workspaceState: s.workspaceState,
      activeWorkspace: s.activeWorkspace,
      setUser: s.setUser,
      setWorkspaceState: s.setWorkspaceState,
      refreshBackupConfig: s.refreshBackupConfig,
    })),
  );
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    try {
      return Boolean(window.localStorage.getItem(ONBOARDING_DONE_KEY));
    } catch {
      return true;
    }
  });
  const checkedStartupAuth = useRef(false);

  useEffect(() => {
    bootstrap().catch((err) => {
      console.error("Bootstrap failed:", err);
    });
  }, [bootstrap]);

  useEffect(() => {
    let active = true;
    let unlistenFn: (() => void) | undefined;
    onLog((ev) => {
      if (active) useLogStore.getState().pushLog(ev.line, ev.ts);
    })
      .then((fn) => {
        if (!active) {
          fn();
        } else {
          unlistenFn = fn;
        }
      })
      .catch((err) => {
        console.error("Failed to attach wt-log listener:", err);
      });
    return () => {
      active = false;
      if (unlistenFn) unlistenFn();
    };
  }, []);

  useEffect(() => {
    let active = true;
    let unlistenFn: (() => void) | undefined;
    onBackupDone(() => {
      if (active) {
        void refreshBackupConfig().catch(() => {});
      }
    })
      .then((fn) => {
        if (!active) {
          fn();
        } else {
          unlistenFn = fn;
        }
      })
      .catch((err) => {
        console.error("Failed to attach backup-done listener:", err);
      });
    return () => {
      active = false;
      if (unlistenFn) unlistenFn();
    };
  }, [refreshBackupConfig]);

  useEffect(() => {
    let active = true;
    const unlisteners: (() => void)[] = [];

    onAttendanceUpdated((snap) => {
      if (!active) return;
      const store = useAttendanceStore.getState();
      store.setAttendanceSnapshot(snap);
      if (store.config) {
        store.setAttendanceConfig({
          ...store.config,
          tokenStatus: "valid",
          lastHeartbeatAt: snap.fetchedAt,
          cachedSnapshot: snap,
        });
      }
    })
      .then((fn) => {
        if (!active) fn();
        else unlisteners.push(fn);
      })
      .catch(() => {});

    onAttendanceTokenExpired((ev) => {
      if (!active) return;
      const store = useAttendanceStore.getState();
      if (store.config) {
        store.setAttendanceConfig({ ...store.config, tokenStatus: "expired" });
      }
      useLogStore.getState().pushLog(`⚠️ 考勤 Token 失效：${ev.message}`);
      toast.warning("考勤登录凭据已失效，请重新扫码登录", {
        id: "attendance-token-expired",
        description: ev.message,
        duration: 12000,
        action: {
          label: "去重新登录",
          onClick: () => navigate("/work/attendance"),
        },
      });
    })
      .then((fn) => {
        if (!active) fn();
        else unlisteners.push(fn);
      })
      .catch(() => {});

    onDevopsSessionExpired((ev) => {
      if (!active) return;
      const appState = useAppStore.getState();
      const prevName = appState.user?.realName || "";
      const userName = ev.userName || prevName;
      appState.markSessionExpired({
        reason: ev.reason,
        message: ev.message,
        userName,
        expiredAt: ev.expiredAt,
      });
      void appState.refreshSettings().catch(() => {});
      toast.error(
        userName
          ? `${userName} 的 DevOps 登录已失效，已自动退出`
          : "DevOps 登录凭据已失效，已自动退出",
        {
          id: "devops-session-expired",
          description: `${ev.reason || "Token 或会话已过期"}，请重新登录。`,
          duration: 12000,
          action: {
            label: "立即重新登录",
            onClick: () => useAppStore.getState().requestDevopsLogin(),
          },
        },
      );
    })
      .then((fn) => {
        if (!active) fn();
        else unlisteners.push(fn);
      })
      .catch(() => {});

    onAttendanceMissAlert((ev) => {
      if (!active) return;
      if (!isPluginEnabled(useAppStore.getState().activeWorkspace, PLUGIN_ATTENDANCE)) return;
      useLogStore.getState().pushLog(`⏰ 考勤漏打卡提醒：${ev.message}`);
      toast.warning(ev.message, { duration: 10000 });
    })
      .then((fn) => {
        if (!active) fn();
        else unlisteners.push(fn);
      })
      .catch(() => {});

    onWorkspaceChanged((ws) => {
      if (!active) return;
      setWorkspaceState(ws);
    })
      .then((fn) => {
        if (!active) fn();
        else unlisteners.push(fn);
      })
      .catch(() => {});

    return () => {
      active = false;
      for (const fn of unlisteners) fn();
    };
  }, [navigate, setWorkspaceState]);

  useEffect(() => {
    if (!initialized || checkedStartupAuth.current) return;
    checkedStartupAuth.current = true;
    void useFocusStore.getState().hydrateBreakConfigFromDisk();
    if (isPluginEnabled(activeWorkspace, PLUGIN_ATTENDANCE)) {
      void useAttendanceStore.getState().bootstrapAttendance();
    }
    if (isPluginEnabled(activeWorkspace, PLUGIN_DEVOPS) && settings?.cookies?.length) {
      api
        .whoami()
        .then((res) => {
          setUser(res);
        })
        .catch((err) => {
          const msg = String(err);
          const low = msg.toLowerCase();
          const pushLog = useLogStore.getState().pushLog;
          if (
            low.includes("timed out") ||
            low.includes("connect") ||
            low.includes("refused") ||
            low.includes("error sending request")
          ) {
            pushLog(`ℹ️ 当前暂未接入 DevOps 内网（已自动进入离线模式，本地功能可正常使用）`);
          } else {
            pushLog(`⚠️ 登录状态校验未通过：${msg}`);
          }
        });
    }
  }, [initialized, settings, activeWorkspace, setUser]);

  const hasExistingUserData = Boolean(
    settings &&
      (settings.cookies.length > 0 ||
        Boolean(settings.lastUser) ||
        todos.length > 0 ||
        tasks.length > 0 ||
        notes.length > 0 ||
        habits.length > 0 ||
        countdowns.length > 0 ||
        (finance?.transactions?.length ?? 0) > 0 ||
        (settings.worktime.ip.trim() !== "" &&
          settings.worktime.ip.trim() !== "devops.example.local") ||
        (settings.worktime.space_id.trim() !== "" && settings.worktime.space_id.trim() !== "1") ||
        (settings.worktime.branch_projects?.length ?? 0) > 0 ||
        (settings.worktime.miss_check_members?.length ?? 0) > 0 ||
        Object.keys(settings.worktime.branch_default_reviewers ?? {}).length > 0 ||
        settings.worktime.wechat_config?.enabled ||
        Boolean(settings.worktime.wechat_config?.url?.trim()) ||
        Boolean(settings.worktime.wechat_config?.webhook_url?.trim()) ||
        Boolean(settings.worktime.wechat_config?.sys_id?.trim()) ||
        (workspaceState?.profiles ?? []).some(
          (p) =>
            !p.builtin ||
            (p.id === "enterprise-default" &&
              (!["企业研发工作台", "GS"].includes(p.companyName) ||
                !["默认企业工作空间", "GS 企业工作空间"].includes(p.name) ||
                (p.customLinks?.length ?? 0) > 0)),
        )),
  );

  useEffect(() => {
    if (initialized && hasExistingUserData && !onboardingDismissed) {
      try {
        window.localStorage.setItem(ONBOARDING_DONE_KEY, "1");
      } catch {
        // ignore
      }
    }
  }, [initialized, hasExistingUserData, onboardingDismissed]);

  if (!initialized) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[#f5f7fa] text-sm text-slate-500">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-sm font-bold text-white shadow-sm">
          LW
        </div>
        <span>正在加载 LifeWork 工作与生活管理工作区…</span>
      </div>
    );
  }

  return (
    <>
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Navigate to="/today" replace />} />
            <Route path="today" element={<TodayPage />} />
            <Route path="focus" element={<FocusPage />} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="todos" element={<TodosPage />} />
            <Route path="notes" element={<NotesPage />} />
            <Route path="templates" element={<TemplatesPage />} />
            <Route path="tools" element={<ToolboxPage />} />
            <Route path="project/:id" element={<ProjectPage />} />
            <Route
              path="work/overview"
              element={
                <PluginRouteGuard pluginId={PLUGIN_DEVOPS}>
                  <WorkOverviewPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="work/attendance"
              element={
                <PluginRouteGuard pluginId={PLUGIN_ATTENDANCE}>
                  <WorkAttendancePage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="work/ledger"
              element={
                <PluginRouteGuard pluginId={PLUGIN_WORK_LEDGER}>
                  <WorkLedgerPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="work/task/:code"
              element={
                <PluginRouteGuard pluginId={PLUGIN_WORK_LEDGER}>
                  <TaskMdPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="work/report"
              element={
                <PluginRouteGuard pluginId={PLUGIN_DEVOPS}>
                  <WorkReportPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="work/flow"
              element={
                <PluginRouteGuard pluginId={PLUGIN_DEVOPS}>
                  <WorkFlowPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="work/miss"
              element={
                <PluginRouteGuard pluginId={PLUGIN_DEVOPS}>
                  <WorkMissPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="work/team"
              element={
                <PluginRouteGuard pluginId={PLUGIN_DEVOPS}>
                  <WorkTeamPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="work/branch"
              element={
                <PluginRouteGuard pluginId={PLUGIN_DEVOPS}>
                  <WorkBranchPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="work/mr"
              element={
                <PluginRouteGuard pluginId={PLUGIN_DEVOPS}>
                  <WorkMrPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="work/weekly"
              element={
                <PluginRouteGuard pluginId={PLUGIN_WORK_WEEKLY}>
                  <WorkWeeklyPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="work/policy-preview"
              element={
                <PluginRouteGuard pluginId={PLUGIN_INSURANCE_POLICY}>
                  <WorkPolicyPreviewPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="work/policy-pipeline"
              element={
                <PluginRouteGuard pluginId={PLUGIN_INSURANCE_POLICY}>
                  <WorkPolicyPipelinePage />
                </PluginRouteGuard>
              }
            />
            <Route path="life/overview" element={<LifeOverviewPage />} />
            <Route path="life/self-care" element={<SelfCarePage />} />
            <Route path="life/journal" element={<LifeJournalPage />} />
            <Route path="life/finance" element={<LifeFinancePage />} />
            <Route path="backup" element={<BackupPage />} />
            <Route
              path="connectors"
              element={
                <PluginRouteGuard pluginId={PLUGIN_CONNECTORS}>
                  <ConnectorsPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="tencent-docs"
              element={
                <PluginRouteGuard pluginId={PLUGIN_TENCENT_DOCS}>
                  <TencentDocsPage />
                </PluginRouteGuard>
              }
            />
            <Route
              path="api-config"
              element={
                <PluginRouteGuard pluginId={PLUGIN_DEVOPS}>
                  <ApiConfigPage />
                </PluginRouteGuard>
              }
            />
            <Route path="workspaces" element={<WorkspacesPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/today" replace />} />
          </Route>
        </Routes>
      </Suspense>
      <ConfirmDialogHost />
      <BreakLockOverlay />
      <OnboardingWizardModal
        open={initialized && !onboardingDismissed && !hasExistingUserData}
        onClose={() => setOnboardingDismissed(true)}
      />
    </>
  );
}
