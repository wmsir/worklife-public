import {
  AlertTriangle,
  Archive,
  BellRing,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  FolderOpen,
  History,
  KeyRound,
  ListTodo,
  LogOut,
  QrCode,
  RefreshCw,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import { confirmDialog } from "../components/ConfirmDialog";
import {
  api,
  onAttendanceLoginClosed,
  onAttendanceLoginSucceeded,
} from "../lib/api";
import { todayYmd } from "../lib/date";
import type {
  AttendanceConfig,
  AttendanceDayRecord,
  AttendanceHistorySummary,
} from "../lib/types";
import { useAppStore } from "../store/appStore";
import { useAttendanceStore, useLogStore } from "../store/runtimeStore";

const WEEKDAY_HEADERS = ["一", "二", "三", "四", "五", "六", "日"];

function formatRmb(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function parseHmsToSecs(raw: string): number | null {
  const t = (raw || "").trim();
  if (!t) return null;
  const parts = t.split(":");
  if (parts.length < 2 || parts.length > 3) return null;
  const hh = Number.parseInt(parts[0], 10);
  const mm = Number.parseInt(parts[1], 10);
  const ss = parts.length === 3 ? Number.parseInt(parts[2], 10) : 0;
  if (
    !Number.isFinite(hh) ||
    !Number.isFinite(mm) ||
    !Number.isFinite(ss) ||
    hh < 0 ||
    hh > 23 ||
    mm < 0 ||
    mm > 59 ||
    ss < 0 ||
    ss > 59
  ) {
    return null;
  }
  return hh * 3600 + mm * 60 + ss;
}

function calcDayOvertimeHours(
  day: AttendanceDayRecord,
  workStart: string,
  workEnd: string,
  mode: string,
): number {
  if (
    day.leaveType ||
    day.status === "future" ||
    day.status === "rest" ||
    day.status === "untracked"
  ) {
    return 0;
  }
  const inS = parseHmsToSecs(day.clockIn);
  const outRaw = parseHmsToSecs(day.clockOut);
  const startS = parseHmsToSecs(workStart) ?? 9 * 3600;
  const endS = parseHmsToSecs(workEnd) ?? 17 * 3600 + 30 * 60;

  if (!day.isWorkday) {
    if (inS === null || outRaw === null) return 0;
    const effOut = outRaw < inS && outRaw < 6 * 3600 ? outRaw + 24 * 3600 : outRaw;
    return Math.max(0, effOut - inS) / 3600;
  }

  if (outRaw === null) return 0;
  const effOut = inS !== null && outRaw < inS && outRaw < 6 * 3600 ? outRaw + 24 * 3600 : outRaw;
  const stdSpan = Math.max(0, endS - startS);

  let secs = 0;
  if (mode === "after_end_raw") {
    secs = inS !== null && inS > endS ? Math.max(0, effOut - inS) : Math.max(0, effOut - endS);
  } else if (mode === "span_excess") {
    secs =
      inS !== null
        ? Math.max(0, effOut - inS - stdSpan)
        : Math.max(0, effOut - endS);
  } else {
    if (inS !== null) {
      if (inS > endS) {
        secs = Math.max(0, effOut - inS);
      } else {
        const afterEnd = Math.max(0, effOut - endS);
        const late = Math.max(0, inS - startS);
        secs = Math.max(0, afterEnd - late);
      }
    } else {
      secs = Math.max(0, effOut - endS);
    }
  }
  return Math.round((secs / 3600) * 100) / 100;
}

function buildDefaultConfig(): AttendanceConfig {
  return {
    enabled: true,
    apiUrl: "http://9.0.16.149:18081/diop/screenAuth/api/attendance-detail",
    loginUrl: "http://9.0.16.149:18081/#/dynamic/screem/attendance-out",
    jobNumber: 0,
    xToken: "",
    tokenStatus: "unconfigured",
    tokenUpdatedAt: "",
    heartbeatIntervalSecs: 300,
    lastHeartbeatAt: "",
    autoRemindEnabled: true,
    eveningRemindTime: "18:30",
    workStartTime: "09:00",
    workEndTime: "17:30",
    overtimeHourlyRate: 400,
    overtimeCalcMode: "after_end_net",
    soap: {
      pushEnabled: false,
      soapUrl:
        "http://9.0.17.53:8081/wechatBase-service/services/ExternalMessageService/sendTextMsg",
      soapNamespace: "http://service.message.webservice.chinaLife.cn",
      sysId: "FKZXTEST",
      sysIdPass: "7599859",
      sysFlag: "FKZXTESTFLAG",
      userType: "1",
      userNum: "",
      autoPushOnMiss: false,
      lastAutoPushKey: "",
    },
    cachedSnapshot: null,
  };
}

function statusMeta(status: AttendanceDayRecord["status"]) {
  switch (status) {
    case "normal":
      return {
        label: "正常",
        badgeCls: "bg-emerald-100 text-emerald-700 border-emerald-200",
        cellCls: "bg-emerald-50/70 border-emerald-200/80 hover:border-emerald-400",
      };
    case "supplement":
      return {
        label: "补卡",
        badgeCls: "bg-indigo-100 text-indigo-700 border-indigo-200",
        cellCls: "bg-indigo-50/70 border-indigo-200/80 hover:border-indigo-400",
      };
    case "missing":
      return {
        label: "漏打卡",
        badgeCls: "bg-rose-100 text-rose-700 border-rose-200",
        cellCls: "bg-rose-50/85 border-rose-300 hover:border-rose-500",
      };
    case "pending_off":
    case "pending_today":
      return {
        label: "待打卡",
        badgeCls: "bg-amber-100 text-amber-700 border-amber-200",
        cellCls: "bg-amber-50/80 border-amber-200 hover:border-amber-400",
      };
    case "leave":
      return {
        label: "请假",
        badgeCls: "bg-violet-100 text-violet-700 border-violet-200",
        cellCls: "bg-violet-50/70 border-violet-200 hover:border-violet-400",
      };
    case "overtime":
      return {
        label: "加班打卡",
        badgeCls: "bg-sky-100 text-sky-700 border-sky-200",
        cellCls: "bg-sky-50/70 border-sky-200 hover:border-sky-400",
      };
    case "rest":
      return {
        label: "休息",
        badgeCls: "bg-slate-100 text-slate-500 border-slate-200",
        cellCls: "bg-slate-50/80 border-slate-200/70 hover:border-slate-300",
      };
    case "future":
      return {
        label: "待开始",
        badgeCls: "bg-gray-100 text-gray-400 border-gray-200",
        cellCls: "bg-white border-gray-100 hover:border-gray-300",
      };
    default:
      return {
        label: "未统计",
        badgeCls: "bg-gray-100 text-gray-400 border-gray-200",
        cellCls: "bg-gray-50/40 border-gray-100 hover:border-gray-300",
      };
  }
}

function getMondayWeekdayIndex(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return (dt.getDay() + 6) % 7;
}

export function WorkAttendancePage() {
  const [currentYear] = useState(() => new Date().getFullYear());
  const [currentMonth] = useState(() => new Date().getMonth() + 1);

  const {
    config,
    snapshot,
    loading,
    loginPending,
    bootstrapAttendance,
    refreshAttendance,
    saveAttendanceConfig,
    setAttendanceConfig,
    setAttendanceSnapshot,
    setLoginPending,
  } = useAttendanceStore(
    useShallow((s) => ({
      config: s.config,
      snapshot: s.snapshot,
      loading: s.loading,
      loginPending: s.loginPending,
      bootstrapAttendance: s.bootstrapAttendance,
      refreshAttendance: s.refreshAttendance,
      saveAttendanceConfig: s.saveAttendanceConfig,
      setAttendanceConfig: s.setAttendanceConfig,
      setAttendanceSnapshot: s.setAttendanceSnapshot,
      setLoginPending: s.setLoginPending,
    })),
  );

  const upsertTodo = useAppStore((s) => s.upsertTodo);
  const pushLog = useLogStore((s) => s.pushLog);

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number | "all">(currentMonth);
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd());
  const [showSettings, setShowSettings] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [draft, setDraft] = useState<AttendanceConfig>(() => config ?? buildDefaultConfig());
  const [draftDirty, setDraftDirty] = useState(false);
  const [jobNumberInput, setJobNumberInput] = useState<string>(() =>
    config?.jobNumber && config.jobNumber > 0 && config.jobNumber <= 2147483647
      ? String(config.jobNumber)
      : "",
  );
  const [heartbeatInput, setHeartbeatInput] = useState<string>(() =>
    String(config?.heartbeatIntervalSecs ?? 300),
  );
  const draftHydratedRef = useRef(false);
  const [savingCfg, setSavingCfg] = useState(false);
  const [capturingToken, setCapturingToken] = useState(false);
  const [sendingPush, setSendingPush] = useState(false);
  const [customNoticeText, setCustomNoticeText] = useState("");
  const [noticeDirty, setNoticeDirty] = useState(false);

  // Historical attendance archive & overtime pay summary state
  const [historySummary, setHistorySummary] = useState<AttendanceHistorySummary | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [syncingHistory, setSyncingHistory] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [savingOvertimeRule, setSavingOvertimeRule] = useState(false);
  const [syncStartYear, setSyncStartYear] = useState<number>(() => Math.max(2018, currentYear - 4));
  const [syncEndYear, setSyncEndYear] = useState<number>(() => currentYear);
  const [expandedYears, setExpandedYears] = useState<Record<number, boolean>>({});
  const [ruleEdits, setRuleEdits] = useState<{
    workStart?: string;
    workEnd?: string;
    hourlyRate?: string;
    calcMode?: string;
  }>({});

  const workStartTime = ruleEdits.workStart ?? config?.workStartTime ?? "09:00";
  const workEndTime = ruleEdits.workEnd ?? config?.workEndTime ?? "17:30";
  const overtimeCalcMode = ruleEdits.calcMode ?? config?.overtimeCalcMode ?? "after_end_net";
  const hourlyRateInput =
    ruleEdits.hourlyRate ?? String(config?.overtimeHourlyRate ?? 400);
  const parsedHourlyRate = Number.parseFloat(hourlyRateInput);
  const effectiveHourlyRate =
    Number.isFinite(parsedHourlyRate) && parsedHourlyRate >= 0 ? parsedHourlyRate : 400;
  const hasUnsavedRuleEdits =
    ruleEdits.workStart !== undefined ||
    ruleEdits.workEnd !== undefined ||
    ruleEdits.hourlyRate !== undefined ||
    ruleEdits.calcMode !== undefined;

  const configJobNumber = config?.jobNumber || null;

  const reloadHistorySummary = useCallback(
    async (opts?: {
      hourlyRate?: number;
      workStartTime?: string;
      workEndTime?: string;
      calcMode?: string;
    }) => {
      setHistoryLoading(true);
      try {
        const res = await api.getAttendanceHistorySummary({
          jobNumber: configJobNumber,
          hourlyRate: opts?.hourlyRate ?? effectiveHourlyRate,
          workStartTime: opts?.workStartTime ?? workStartTime,
          workEndTime: opts?.workEndTime ?? workEndTime,
          calcMode: opts?.calcMode ?? overtimeCalcMode,
        });
        setHistorySummary(res);
      } catch {
        // Ignore transient history summary error when workspace not ready
      } finally {
        setHistoryLoading(false);
      }
    },
    [configJobNumber, effectiveHourlyRate, workStartTime, workEndTime, overtimeCalcMode],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void reloadHistorySummary();
    }, 160);
    return () => window.clearTimeout(timer);
  }, [reloadHistorySummary, snapshot?.fetchedAt]);

  const selectableYears = useMemo(() => {
    const set = new Set<number>();
    for (let y = currentYear + 1; y >= currentYear - 10; y--) {
      set.add(y);
    }
    for (const yRec of historySummary?.years ?? []) {
      set.add(yRec.year);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [currentYear, historySummary]);

  const archivedYearSet = useMemo(() => {
    return new Set((historySummary?.years ?? []).map((y) => y.year));
  }, [historySummary]);

  const handleSelectYear = async (year: number) => {
    setSelectedYear(year);
    try {
      const archived = await api.loadAttendanceArchiveYear(year, config?.jobNumber || null);
      if (archived) {
        setAttendanceSnapshot(archived);
        toast.info(`已从本地存档加载 ${year} 年考勤记录`);
        return;
      }
    } catch {
      // Fallback to online refresh
    }
    if (config?.jobNumber && config?.xToken && config?.tokenStatus !== "expired") {
      void handleRefresh(year);
    }
  };

  const handleSaveOvertimeRule = async () => {
    if (!config) return;
    if (!Number.isFinite(parsedHourlyRate) || parsedHourlyRate < 0) {
      toast.warning("请输入有效的每小时加班费金额（>= 0）");
      return;
    }
    setSavingOvertimeRule(true);
    try {
      const saved = await saveAttendanceConfig({
        ...config,
        workStartTime,
        workEndTime,
        overtimeHourlyRate: Math.round(parsedHourlyRate * 100) / 100,
        overtimeCalcMode,
      });
      setRuleEdits({});
      setDraft(saved);
      await reloadHistorySummary({
        hourlyRate: saved.overtimeHourlyRate ?? 400,
        workStartTime: saved.workStartTime ?? "09:00",
        workEndTime: saved.workEndTime ?? "17:30",
        calcMode: saved.overtimeCalcMode ?? "after_end_net",
      });
      toast.success(
        `已保存加班核算规则（${saved.workStartTime ?? "09:00"}~${saved.workEndTime ?? "17:30"}，¥${saved.overtimeHourlyRate ?? 400}/时）`,
      );
    } catch (err) {
      toast.error(`保存加班规则失败: ${err}`);
    } finally {
      setSavingOvertimeRule(false);
    }
  };

  const handleBatchSyncHistory = async () => {
    const start = Math.min(syncStartYear, syncEndYear);
    const end = Math.max(syncStartYear, syncEndYear);
    const jobNum = jobNumCheck.value || config?.jobNumber || 0;
    if (!jobNum || jobNum > 2147483647) {
      setShowSettings(true);
      toast.warning("请先填写有效的数字员工工号 (jobNumber)");
      return;
    }
    if (!(draft.xToken || config?.xToken || "").trim()) {
      setShowSettings(true);
      toast.warning("请先扫码登录获取或手动粘贴考勤 X-token");
      return;
    }
    setSyncingHistory(true);
    try {
      const res = await api.syncAttendanceHistoryYears(start, end, jobNum);
      setHistorySummary(res.summary);
      if (hasUnsavedRuleEdits) {
        await reloadHistorySummary();
      }
      const syncedCount = res.syncedYears.length;
      const skippedCount = res.skippedEmptyYears.length;
      if (res.failedYears.length > 0) {
        toast.warning(
          `归档完成：成功 ${syncedCount} 年，跳过空年份 ${skippedCount} 年，失败 ${res.failedYears.length} 年`,
        );
      } else {
        toast.success(
          `已归档 ${syncedCount} 个年份至固定目录（跳过 ${skippedCount} 个无记录年份），累计加班 ${res.summary.cumulativeOvertimeHours.toFixed(2)} 小时`,
        );
      }
    } catch (err) {
      toast.error(`批量同步历史考勤失败: ${err}`);
    } finally {
      setSyncingHistory(false);
    }
  };

  const handleOpenArchiveDir = async () => {
    try {
      await api.openAttendanceHistoryDir();
    } catch (err) {
      toast.error(`打开存档文件夹失败: ${err}`);
    }
  };

  const handleExportOvertimeCsv = async () => {
    setExportingCsv(true);
    try {
      const path = await api.exportAttendanceOvertimeCsv({
        jobNumber: config?.jobNumber || null,
        hourlyRate: effectiveHourlyRate,
        workStartTime,
        workEndTime,
        calcMode: overtimeCalcMode,
      });
      toast.success(`已导出历史加班费汇总 CSV：${path}`);
    } catch (err) {
      toast.error(`导出 CSV 失败: ${err}`);
    } finally {
      setExportingCsv(false);
    }
  };

  const handleDeleteArchiveYear = async (year: number) => {
    const ok = await confirmDialog({
      title: `删除 ${year} 年考勤存档`,
      description: `确定删除固定目录下 ${year} 年的本地考勤存档 JSON 文件吗？（后续可随时重新拉取）`,
      confirmText: "删除存档",
      tone: "danger",
    });
    if (!ok) return;
    try {
      const next = await api.deleteAttendanceArchiveYear(year, config?.jobNumber || null);
      setHistorySummary(next);
      toast.success(`已删除 ${year} 年本地考勤存档`);
    } catch (err) {
      toast.error(`删除存档失败: ${err}`);
    }
  };

  const editDraft = (updater: (prev: AttendanceConfig) => AttendanceConfig) => {
    setDraftDirty(true);
    setDraft(updater);
  };

  useEffect(() => {
    if (!config) {
      void bootstrapAttendance();
    }
  }, [config, bootstrapAttendance]);

  useEffect(() => {
    if (!config) return;
    if (!draftDirty || !draftHydratedRef.current) {
      draftHydratedRef.current = true;
      setDraft(config);
      setJobNumberInput(
        config.jobNumber > 0 && config.jobNumber <= 2147483647 ? String(config.jobNumber) : "",
      );
      setHeartbeatInput(String(config.heartbeatIntervalSecs ?? 300));
      if (!config.jobNumber || config.jobNumber > 2147483647 || !config.xToken.trim()) {
        setShowSettings(true);
      }
    } else {
      setDraft((prev) => ({
        ...prev,
        tokenStatus: config.tokenStatus,
        lastHeartbeatAt: config.lastHeartbeatAt,
        tokenUpdatedAt: config.tokenUpdatedAt,
      }));
    }
  }, [config, draftDirty]);

  useEffect(() => {
    if (snapshot && !noticeDirty) {
      setCustomNoticeText(snapshot.recentThreeDaysText || "");
    }
  }, [snapshot, noticeDirty]);

  useEffect(() => {
    let active = true;
    let unlistenOk: (() => void) | undefined;
    let unlistenClosed: (() => void) | undefined;

    onAttendanceLoginSucceeded((nextCfg) => {
      if (!active) return;
      setAttendanceConfig(nextCfg);
      setDraftDirty(false);
      setLoginPending(false);
      toast.success("考勤扫码登录成功，已自动捕获 X-token！");
      pushLog(`✅ 已自动捕获考勤 X-token (工号 ${nextCfg.jobNumber || "待填"})`);
      if (nextCfg.jobNumber > 0) {
        // 仅当查看非当年时主动补刷一次；当年由后端登录协程直接查询并推送 attendance-updated
        if (selectedYear !== currentYear) {
          void refreshAttendance(selectedYear, nextCfg.jobNumber, false).catch((err) => {
            toast.error(`刷新考勤失败: ${err}`);
          });
        }
      } else {
        setShowSettings(true);
        toast.info("请补充填写员工工号 (jobNumber) 后点击保存并刷新");
      }
    })
      .then((fn) => {
        if (!active) fn();
        else unlistenOk = fn;
      })
      .catch(() => {});

    onAttendanceLoginClosed(() => {
      if (!active) return;
      setLoginPending(false);
    })
      .then((fn) => {
        if (!active) fn();
        else unlistenClosed = fn;
      })
      .catch(() => {});

    return () => {
      active = false;
      if (unlistenOk) unlistenOk();
      if (unlistenClosed) unlistenClosed();
    };
  }, [
    currentYear,
    pushLog,
    refreshAttendance,
    selectedYear,
    setAttendanceConfig,
    setLoginPending,
  ]);

  const monthGroups = useMemo(() => {
    const groups = new Map<number, AttendanceDayRecord[]>();
    for (let m = 1; m <= 12; m++) {
      groups.set(m, []);
    }
    if (snapshot?.days) {
      for (const day of snapshot.days) {
        const list = groups.get(day.month);
        if (list) list.push(day);
      }
    }
    return groups;
  }, [snapshot]);

  const dayMap = useMemo(() => {
    const map = new Map<string, AttendanceDayRecord>();
    for (const d of snapshot?.days ?? []) {
      map.set(d.date, d);
    }
    return map;
  }, [snapshot]);

  const selectedDay = dayMap.get(selectedDate) ?? snapshot?.todayRecord ?? null;

  const kpis = useMemo(() => {
    const days = snapshot?.days ?? [];
    const targetMonth = selectedMonth === "all" ? currentMonth : selectedMonth;
    const monthDays = days.filter((d) => d.month === targetMonth);
    const normalCount = monthDays.filter((d) => d.status === "normal").length;
    const supplementCount = monthDays.filter((d) => d.status === "supplement").length;
    const monthMissCount = monthDays.filter((d) => d.status === "missing").length;
    const leaveDaysCount = monthDays.filter((d) => d.status === "leave").length;
    const overtimeCount = monthDays.filter((d) => d.status === "overtime").length;
    return {
      targetMonth,
      normalCount,
      supplementCount,
      monthMissCount,
      leaveDaysCount,
      overtimeCount,
      yearMissCount: snapshot?.pastMissDates.length ?? 0,
    };
  }, [snapshot, selectedMonth, currentMonth]);

  const parseJobNumberInput = (raw: string): { value: number; overflow: boolean; invalid: boolean } => {
    const trimmed = raw.trim();
    if (!trimmed) return { value: 0, overflow: false, invalid: false };
    if (!/^\d+$/.test(trimmed)) return { value: 0, overflow: false, invalid: true };
    if (trimmed.length > 10) return { value: 0, overflow: true, invalid: true };
    const n = Number.parseInt(trimmed, 10);
    if (!Number.isSafeInteger(n) || n <= 0) return { value: 0, overflow: false, invalid: true };
    if (n > 2147483647) return { value: 0, overflow: true, invalid: true };
    return { value: n, overflow: false, invalid: false };
  };

  const jobNumCheck = parseJobNumberInput(jobNumberInput);

  const handleRefresh = async (year = selectedYear) => {
    if (jobNumberInput.trim() && jobNumCheck.invalid) {
      setShowSettings(true);
      toast.warning(
        "员工工号 (jobNumber) 必须为 1~2147483647 范围内的数字工号（如 30001398），请勿填写身份证号或手机号",
      );
      return;
    }
    const jobNum = jobNumCheck.value || config?.jobNumber || 0;
    if (!jobNum || jobNum > 2147483647) {
      setShowSettings(true);
      toast.warning("请先填写有效的数字员工工号 (jobNumber，如 30001398)");
      return;
    }
    if (!(draft.xToken || config?.xToken || "").trim()) {
      setShowSettings(true);
      toast.warning("请先扫码登录获取或手动粘贴 X-token");
      return;
    }
    try {
      const snap = await refreshAttendance(year, jobNum, false);
      if (snap) {
        toast.success(`已同步 ${snap.year} 年考勤记录`);
      }
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleOpenQrLogin = async () => {
    setLoginPending(true);
    try {
      const res = await api.openAttendanceLoginWindow(false);
      if (res.opened) {
        toast.info("请在弹出的考勤页面完成扫码登录，登录成功后将自动提取 X-token");
        return;
      }
      setLoginPending(false);
      const forceOpen = await confirmDialog({
        title: "考勤内网连接探测未通过",
        description: `${res.probe.message}。若您已连入内网/VPN 或确认页面可用，可点击「强制打开」，否则也可在下方配置栏手动粘贴 X-token。`,
        confirmText: "强制打开",
        cancelText: "取消",
        tone: "warning",
      });
      if (forceOpen) {
        setLoginPending(true);
        await api.openAttendanceLoginWindow(true);
        toast.info("已强制打开扫码窗口，请完成登录");
      }
    } catch (err) {
      setLoginPending(false);
      toast.error(`打开考勤登录窗口失败: ${err}`);
    }
  };

  const handleManualCaptureToken = async () => {
    setCapturingToken(true);
    try {
      const next = await api.captureAttendanceLoginToken();
      setAttendanceConfig(next);
      setDraftDirty(false);
      setLoginPending(false);
      toast.success("已提取当前窗口 X-token！");
      if (next.jobNumber > 0) {
        await refreshAttendance(selectedYear, next.jobNumber, false);
      }
    } catch (err) {
      toast.error(String(err));
    } finally {
      setCapturingToken(false);
    }
  };

  const handleSaveConfig = async () => {
    if (jobNumberInput.trim() && jobNumCheck.invalid) {
      toast.warning(
        "员工工号 (jobNumber) 必须为 1~2147483647 范围内的数字工号（如 30001398），请勿填写身份证号或手机号",
      );
      return;
    }
    setSavingCfg(true);
    try {
      const parsedInterval = Number.parseInt(heartbeatInput.trim(), 10);
      const safeInterval = Number.isFinite(parsedInterval)
        ? Math.max(60, Math.min(3600, parsedInterval))
        : 300;
      const saved = await saveAttendanceConfig({
        ...draft,
        jobNumber: jobNumCheck.value,
        heartbeatIntervalSecs: safeInterval,
      });
      setDraft(saved);
      setJobNumberInput(saved.jobNumber > 0 ? String(saved.jobNumber) : "");
      setHeartbeatInput(String(saved.heartbeatIntervalSecs));
      setDraftDirty(false);
      toast.success("考勤与提醒配置已保存");
      if (saved.enabled && saved.jobNumber > 0 && saved.xToken.trim()) {
        await refreshAttendance(selectedYear, saved.jobNumber, false);
      }
    } catch (err) {
      toast.error(`保存失败: ${err}`);
    } finally {
      setSavingCfg(false);
    }
  };

  const handleLogoutToken = async () => {
    const ok = await confirmDialog({
      title: "清空考勤凭据",
      description: "确定清空当前已保存的考勤 X-token 吗？",
      confirmText: "清空 Token",
      tone: "danger",
    });
    if (!ok) return;
    try {
      const next = await api.logoutAttendance();
      setAttendanceConfig(next);
      setDraft(next);
      setHeartbeatInput(String(next.heartbeatIntervalSecs ?? 300));
      setDraftDirty(false);
      toast.success("已清空考勤 X-token");
    } catch (err) {
      toast.error(`清空失败: ${err}`);
    }
  };

  const handleCreateFixTodo = async (day: AttendanceDayRecord) => {
    try {
      await upsertTodo({
        title: `考勤补卡核实：${day.date}（${day.anomalyReason || "打卡异常"}）`,
        note: `原始打卡记录：${day.clock || "空"}\n工号：${snapshot?.jobNumber || draft.jobNumber}`,
        projectId: "work",
        date: todayYmd(),
        priority: 1,
        tags: ["考勤补卡"],
      });
      toast.success(`已为 ${day.date} 生成补卡核实待办`);
    } catch (err) {
      toast.error(`生成待办失败: ${err}`);
    }
  };

  const handleSendSoapPush = async () => {
    setSendingPush(true);
    try {
      const res = await api.sendAttendanceReminder(customNoticeText.trim() || null);
      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.warning(res.message);
      }
      pushLog(`📨 考勤提醒下发结果：${res.message}`);
    } catch (err) {
      toast.error(`下发失败: ${err}`);
    } finally {
      setSendingPush(false);
    }
  };

  const visibleMonths =
    selectedMonth === "all"
      ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
      : [selectedMonth];

  const tokenBadge = (() => {
    const st = config?.tokenStatus ?? "unconfigured";
    if (st === "valid") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 border border-emerald-200">
          <ShieldCheck className="h-3.5 w-3.5" />
          Token 有效（每 {config?.heartbeatIntervalSecs ?? 300}s 保活）
        </span>
      );
    }
    if (st === "expired") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 border border-rose-200">
          <AlertTriangle className="h-3.5 w-3.5" />
          Token 已失效，请重新扫码
        </span>
      );
    }
    if (st === "offline") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 border border-amber-200">
          <Clock className="h-3.5 w-3.5" />
          内网暂不可达（显示缓存）
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 border border-slate-200">
        <KeyRound className="h-3.5 w-3.5" />
        未绑定 X-token
      </span>
    );
  })();

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Fingerprint className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">考勤打卡查看与忘打卡提醒</h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>工号：{config?.jobNumber ? config.jobNumber : "未配置"}</span>
                {config?.lastHeartbeatAt && (
                  <span>· 上次保活：{config.lastHeartbeatAt.replace("T", " ").slice(0, 19)}</span>
                )}
              </div>
            </div>
            <div className="ml-2">{tokenBadge}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedYear}
            onChange={(e) => {
              const y = Number(e.target.value);
              void handleSelectYear(y);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-400 focus:outline-none"
          >
            {selectableYears.map((y) => (
              <option key={y} value={y}>
                {y} 年{archivedYearSet.has(y) ? " (已存档)" : ""}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleOpenQrLogin()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
          >
            <QrCode className="h-3.5 w-3.5" />
            {loginPending ? "考勤登录窗口已打开…" : "扫码登录获取 Token"}
          </button>

          {loginPending && (
            <button
              type="button"
              onClick={() => void handleManualCaptureToken()}
              disabled={capturingToken}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {capturingToken ? "提取中…" : "立即提取 Token"}
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleRefresh(selectedYear)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? "同步中…" : "立即刷新考勤"}
          </button>

          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              showSettings
                ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            配置与提醒设置
          </button>
        </div>
      </div>

      {/* Token Expired Alert Banner */}
      {config?.tokenStatus === "expired" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-xs text-rose-800 shadow-xs">
          <div className="flex min-w-0 items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <div className="font-semibold text-rose-900">
                考勤登录凭据 (X-token) 已失效，后台保活已自动暂停
              </div>
              <div className="mt-0.5 text-[11px] text-rose-700">
                请重新扫码获取最新 X-token，或在配置栏手动粘贴新凭据以恢复考勤同步与漏打卡提醒。
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void handleOpenQrLogin()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>立即重新扫码登录</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogoutToken()}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>退出/清空凭据</span>
            </button>
          </div>
        </div>
      )}

      {/* Config & SOAP Settings Panel */}
      {showSettings && (
        <div className="grid grid-cols-1 gap-4 rounded-2xl border border-indigo-200/80 bg-white p-4 shadow-sm lg:grid-cols-2">
          {/* Left: Basic Attendance & Heartbeat Config */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                <SlidersHorizontal className="h-4 w-4 text-blue-600" />
                接口凭据与 300s 保活配置
              </h2>
              <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) => editDraft((d) => ({ ...d, enabled: e.target.checked }))}
                  className="rounded border-slate-300 text-blue-600"
                />
                启用后台保活与定时巡检
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="mb-1 block font-medium text-slate-600">员工工号 (jobNumber)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={jobNumberInput}
                  onChange={(e) => {
                    const nextStr = e.target.value;
                    setJobNumberInput(nextStr);
                    const chk = parseJobNumberInput(nextStr);
                    editDraft((d) => ({ ...d, jobNumber: chk.value }));
                  }}
                  placeholder="例如：30001398（勿填身份证号）"
                  className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs focus:outline-none ${
                    jobNumberInput.trim() && jobNumCheck.invalid
                      ? "border-red-400 bg-red-50/40 focus:border-red-500"
                      : "border-slate-200 focus:border-blue-400"
                  }`}
                />
                {jobNumberInput.trim() && jobNumCheck.invalid ? (
                  <span className="mt-1 block text-[11px] text-red-600">
                    工号需为 1~2147483647 的数字（如 30001398），请勿填入身份证号或手机号
                  </span>
                ) : (
                  <span className="mt-1 block text-[11px] text-slate-400">
                    填写考勤系统数字工号（如 30001398），不要填写 18 位身份证号
                  </span>
                )}
              </label>

              <label className="block text-xs">
                <span className="mb-1 block font-medium text-slate-600">
                  Token 保活心跳间隔（秒）
                </span>
                <input
                  type="number"
                  min={60}
                  max={3600}
                  value={heartbeatInput}
                  onChange={(e) => {
                    setDraftDirty(true);
                    setHeartbeatInput(e.target.value);
                  }}
                  onBlur={() => {
                    const n = Number.parseInt(heartbeatInput.trim(), 10);
                    const safe = Number.isFinite(n) ? Math.max(60, Math.min(3600, n)) : 300;
                    setHeartbeatInput(String(safe));
                    editDraft((d) => ({ ...d, heartbeatIntervalSecs: safe }));
                  }}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-blue-400 focus:outline-none"
                />
              </label>
            </div>

            <label className="block text-xs">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-medium text-slate-600">X-token 凭据（支持手动粘贴或扫码自动捕获）</span>
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-700"
                >
                  {showToken ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {showToken ? "隐藏" : "明文"}
                </button>
              </div>
              <input
                type={showToken ? "text" : "password"}
                value={draft.xToken}
                onChange={(e) =>
                  editDraft((d) => ({
                    ...d,
                    xToken: e.target.value,
                    tokenStatus: e.target.value.trim() ? "valid" : "unconfigured",
                  }))
                }
                placeholder="eyJhbGciOi..."
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs focus:border-blue-400 focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="mb-1 block font-medium text-slate-600">晚间下班漏打卡提醒时间</span>
                <input
                  type="time"
                  value={draft.eveningRemindTime}
                  onChange={(e) =>
                    editDraft((d) => ({ ...d, eveningRemindTime: e.target.value || "18:30" }))
                  }
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-blue-400 focus:outline-none"
                />
              </label>

              <label className="flex items-end gap-2 pb-1.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.autoRemindEnabled}
                  onChange={(e) =>
                    editDraft((d) => ({ ...d, autoRemindEnabled: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
                超过提醒时间仍“待打卡”时桌面弹窗提醒
              </label>
            </div>

            <label className="block text-xs">
              <span className="mb-1 block font-medium text-slate-600">考勤查询接口地址</span>
              <input
                type="text"
                value={draft.apiUrl}
                onChange={(e) => editDraft((d) => ({ ...d, apiUrl: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] focus:border-blue-400 focus:outline-none"
              />
            </label>

            <label className="block text-xs">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-medium text-slate-600">前端扫码登录入口地址</span>
                <button
                  type="button"
                  onClick={() => void api.openExternalUrl(draft.loginUrl)}
                  className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  在系统浏览器打开
                </button>
              </div>
              <input
                type="text"
                value={draft.loginUrl}
                onChange={(e) => editDraft((d) => ({ ...d, loginUrl: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] focus:border-blue-400 focus:outline-none"
              />
            </label>
          </div>

          {/* Right: SOAP WebService Config */}
          <div className="flex flex-col justify-between space-y-3 border-t border-slate-100 pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                  <BellRing className="h-4 w-4 text-amber-600" />
                  消息提醒下发 (SOAP WebService)
                </h2>
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.soap.pushEnabled}
                      onChange={(e) =>
                        editDraft((d) => ({
                          ...d,
                          soap: { ...d.soap, pushEnabled: e.target.checked },
                        }))
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    启用下发
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.soap.autoPushOnMiss}
                      onChange={(e) =>
                        editDraft((d) => ({
                          ...d,
                          soap: { ...d.soap, autoPushOnMiss: e.target.checked },
                        }))
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    检测到漏打卡自动推送
                  </label>
                </div>
              </div>

              <label className="block text-xs">
                <span className="mb-1 block font-medium text-slate-600">SOAP 接口地址</span>
                <input
                  type="text"
                  value={draft.soap.soapUrl}
                  onChange={(e) =>
                    editDraft((d) => ({
                      ...d,
                      soap: { ...d.soap, soapUrl: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] focus:border-blue-400 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="mb-1 block font-medium text-slate-600">账号类型 (userType)</span>
                  <select
                    value={draft.soap.userType}
                    onChange={(e) =>
                      editDraft((d) => ({
                        ...d,
                        soap: { ...d.soap, userType: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-400 focus:outline-none"
                  >
                    <option value="1">1 - 手机号</option>
                    <option value="2">2 - 身份证号</option>
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="mb-1 block font-medium text-slate-600">接收人账号 (userNum)</span>
                  <input
                    type="text"
                    value={draft.soap.userNum}
                    onChange={(e) =>
                      editDraft((d) => ({
                        ...d,
                        soap: { ...d.soap, userNum: e.target.value },
                      }))
                    }
                    placeholder="例如：15529238060"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-blue-400 focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="block text-xs">
                  <span className="mb-1 block font-medium text-slate-600">sys_id</span>
                  <input
                    type="text"
                    value={draft.soap.sysId}
                    onChange={(e) =>
                      editDraft((d) => ({
                        ...d,
                        soap: { ...d.soap, sysId: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:border-blue-400 focus:outline-none"
                  />
                </label>
                <label className="block text-xs">
                  <span className="mb-1 block font-medium text-slate-600">sys_id_pass</span>
                  <input
                    type="password"
                    value={draft.soap.sysIdPass}
                    onChange={(e) =>
                      editDraft((d) => ({
                        ...d,
                        soap: { ...d.soap, sysIdPass: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:border-blue-400 focus:outline-none"
                  />
                </label>
                <label className="block text-xs">
                  <span className="mb-1 block font-medium text-slate-600">sys_flag</span>
                  <input
                    type="text"
                    value={draft.soap.sysFlag}
                    onChange={(e) =>
                      editDraft((d) => ({
                        ...d,
                        soap: { ...d.soap, sysFlag: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:border-blue-400 focus:outline-none"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              {config?.xToken && (
                <button
                  type="button"
                  onClick={() => void handleLogoutToken()}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  清空 Token
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSaveConfig()}
                disabled={savingCfg}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {savingCfg ? "保存中…" : "保存配置并刷新"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] text-slate-500">{kpis.targetMonth} 月正常出勤</div>
          <div className="mt-1 text-xl font-bold text-emerald-600">{kpis.normalCount} 天</div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] text-slate-500">{kpis.targetMonth} 月补卡记录</div>
          <div className="mt-1 text-xl font-bold text-indigo-600">{kpis.supplementCount} 天</div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] text-slate-500">{kpis.targetMonth} 月漏打卡 / 全年</div>
          <div className="mt-1 text-xl font-bold text-rose-600">
            {kpis.monthMissCount} 天
            <span className="ml-1.5 text-xs font-normal text-slate-400">
              / {kpis.yearMissCount} 天
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] text-slate-500">{kpis.targetMonth} 月请假 / 加班</div>
          <div className="mt-1 text-xl font-bold text-violet-600">
            {kpis.leaveDaysCount} / {kpis.overtimeCount} 天
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] text-slate-500">今日打卡状态</div>
          <div className="mt-1 text-sm font-semibold text-slate-800 truncate">
            {snapshot?.todayRecord?.clock || (snapshot ? "暂无记录" : "尚未查询")}
          </div>
          {snapshot?.todayRecord?.anomalyReason && (
            <div className="mt-0.5 text-[11px] text-amber-600 truncate">
              {snapshot.todayRecord.anomalyReason}
            </div>
          )}
        </div>
      </div>

      {/* Historical Attendance Archive & Overtime Pay Summary Panel */}
      <div className="rounded-2xl border border-amber-200/80 bg-white p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
                <Coins className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  历史考勤固定存档 · 年度加班时长与加班费汇总
                </h2>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  <Archive className="h-3 w-3 text-amber-600" />
                  <span>存档目录：</span>
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                    {historySummary?.archiveDir || "数据目录\\工作\\考勤记录"}
                  </code>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs">
              <History className="h-3.5 w-3.5 text-slate-500" />
              <select
                value={syncStartYear}
                onChange={(e) => setSyncStartYear(Number(e.target.value))}
                className="bg-transparent font-medium text-slate-700 focus:outline-none"
              >
                {Array.from({ length: 12 }, (_, idx) => currentYear - idx).map((y) => (
                  <option key={y} value={y}>
                    {y}年
                  </option>
                ))}
              </select>
              <span className="text-slate-400">至</span>
              <select
                value={syncEndYear}
                onChange={(e) => setSyncEndYear(Number(e.target.value))}
                className="bg-transparent font-medium text-slate-700 focus:outline-none"
              >
                {Array.from({ length: 12 }, (_, idx) => currentYear - idx).map((y) => (
                  <option key={y} value={y}>
                    {y}年
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={syncingHistory || loading}
              onClick={() => void handleBatchSyncHistory()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingHistory ? "animate-spin" : ""}`} />
              <span>{syncingHistory ? "正在批量归档…" : "批量拉取历史年份"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleOpenArchiveDir()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FolderOpen className="h-3.5 w-3.5 text-amber-600" />
              <span>打开存档文件夹</span>
            </button>

            <button
              type="button"
              disabled={exportingCsv || !(historySummary?.years.length)}
              onClick={() => void handleExportOvertimeCsv()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-emerald-600" />
              <span>{exportingCsv ? "导出中…" : "导出 CSV"}</span>
            </button>
          </div>
        </div>

        {/* Standard Work Hours & Hourly Rate Controls */}
        <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 md:grid-cols-12 md:items-end">
          <label className="block text-xs md:col-span-2">
            <span className="mb-1 block font-medium text-slate-600">标准上班时间</span>
            <input
              type="time"
              value={workStartTime}
              onChange={(e) =>
                setRuleEdits((prev) => ({ ...prev, workStart: e.target.value || "09:00" }))
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-amber-400 focus:outline-none"
            />
          </label>

          <label className="block text-xs md:col-span-2">
            <span className="mb-1 block font-medium text-slate-600">标准下班时间</span>
            <input
              type="time"
              value={workEndTime}
              onChange={(e) =>
                setRuleEdits((prev) => ({ ...prev, workEnd: e.target.value || "17:30" }))
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-amber-400 focus:outline-none"
            />
          </label>

          <label className="block text-xs md:col-span-3">
            <span className="mb-1 block font-medium text-slate-600">
              每小时加班费（元/小时，默认 400）
            </span>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 font-mono text-xs font-semibold text-amber-700">
                ¥
              </span>
              <input
                type="number"
                min={0}
                max={1000000}
                step={10}
                value={hourlyRateInput}
                onChange={(e) =>
                  setRuleEdits((prev) => ({ ...prev, hourlyRate: e.target.value }))
                }
                placeholder="400"
                className="w-full rounded-lg border border-amber-300 bg-white py-1.5 pr-12 pl-6 font-mono text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none"
              />
              <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[11px] text-slate-400">
                元/时
              </span>
            </div>
          </label>

          <label className="block text-xs md:col-span-3">
            <span className="mb-1 block font-medium text-slate-600">加班计算口径</span>
            <select
              value={overtimeCalcMode}
              onChange={(e) =>
                setRuleEdits((prev) => ({ ...prev, calcMode: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-amber-400 focus:outline-none"
            >
              <option value="after_end_net">
                17:30 后净加班（晚于 09:00 抵扣迟到，周末全计）
              </option>
              <option value="after_end_raw">
                仅按 17:30 后计加班（不扣迟到，周末全计）
              </option>
              <option value="span_excess">
                按日总跨度超出 8.5h 计算（含 09:00 前早到）
              </option>
            </select>
          </label>

          <div className="flex items-center justify-end gap-1.5 md:col-span-2">
            <button
              type="button"
              disabled={savingOvertimeRule || !hasUnsavedRuleEdits}
              onClick={() => void handleSaveOvertimeRule()}
              className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-45"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{savingOvertimeRule ? "保存中…" : "保存规则"}</span>
            </button>
          </div>
        </div>

        {/* Cumulative Grand Total Cards */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50/70 p-3.5">
            <div className="text-[11px] font-medium text-amber-800">
              累计应得加班费汇总（{historySummary?.years.length ?? 0} 个存档年份）
            </div>
            <div className="lw-nums mt-1 text-2xl font-extrabold text-amber-700">
              ¥ {formatRmb(historySummary?.cumulativeOvertimePay ?? 0)}
            </div>
            <div className="mt-1 text-[11px] text-amber-700/80">
              按 ¥{formatRmb(effectiveHourlyRate)}/小时 核算 · 标准班次 {workStartTime} ~ {workEndTime}
            </div>
          </div>

          <div className="rounded-xl border border-blue-200/80 bg-blue-50/50 p-3.5">
            <div className="text-[11px] font-medium text-blue-800">
              历史累计加班总时长
            </div>
            <div className="lw-nums mt-1 text-2xl font-extrabold text-blue-700">
              {(historySummary?.cumulativeOvertimeHours ?? 0).toFixed(2)}{" "}
              <span className="text-sm font-semibold">小时</span>
            </div>
            <div className="mt-1 text-[11px] text-blue-700/80">
              工作日 {(historySummary?.cumulativeWorkdayHours ?? 0).toFixed(2)}h · 周末/节假日{" "}
              {(historySummary?.cumulativeWeekendHours ?? 0).toFixed(2)}h
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="text-[11px] font-medium text-slate-600">
              历史加班总天数 / 归档状态
            </div>
            <div className="lw-nums mt-1 text-2xl font-extrabold text-slate-800">
              {historySummary?.cumulativeOvertimeDays ?? 0}{" "}
              <span className="text-sm font-semibold text-slate-500">天</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {historyLoading
                ? "正在重算历史归档数据…"
                : historySummary?.years.length
                  ? `已存档年份：${historySummary.years.map((y) => y.year).join("、")}`
                  : "暂无历史年份存档，点击「批量拉取历史年份」或刷新考勤自动存档"}
            </div>
          </div>
        </div>

        {/* Yearly Breakdown Table */}
        {historySummary && historySummary.years.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-slate-200/80">
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="px-3 py-2">年份</th>
                  <th className="px-3 py-2 text-right">打卡天数</th>
                  <th className="px-3 py-2 text-right">工作日加班</th>
                  <th className="px-3 py-2 text-right">周末/节假日加班</th>
                  <th className="px-3 py-2 text-right">全年总加班时长</th>
                  <th className="px-3 py-2 text-right">应得加班费 (¥)</th>
                  <th className="px-3 py-2 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historySummary.years.map((row) => {
                  const isExpanded = Boolean(expandedYears[row.year]);
                  const isViewing = snapshot?.year === row.year;
                  return (
                    <tr key={row.year} className="group hover:bg-amber-50/30">
                      <td className="px-3 py-2.5 align-top">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                          <span>{row.year} 年</span>
                          {isViewing && (
                            <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                              当前日历
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                          {row.fileName}
                        </div>
                        {isExpanded && (
                          <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6">
                            {row.monthly.map((m) => (
                              <div
                                key={m.month}
                                className={`rounded-lg border px-2 py-1 text-[10px] ${
                                  m.totalOvertimeHours > 0
                                    ? "border-amber-200 bg-amber-50/70 text-amber-900"
                                    : "border-slate-100 bg-slate-50/50 text-slate-400"
                                }`}
                              >
                                <div className="font-semibold">{m.month}月</div>
                                <div className="lw-nums font-mono">
                                  {m.totalOvertimeHours.toFixed(1)}h
                                </div>
                                <div className="lw-nums text-[9px] opacity-80">
                                  ¥{formatRmb(m.overtimePay)}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="lw-nums px-3 py-2.5 text-right align-top text-slate-600">
                        {row.clockedDays} 天
                      </td>
                      <td className="lw-nums px-3 py-2.5 text-right align-top text-slate-700">
                        <div>{row.workdayOvertimeHours.toFixed(2)} 小时</div>
                        <div className="text-[10px] text-slate-400">
                          {row.workdayOvertimeDays} 天
                        </div>
                      </td>
                      <td className="lw-nums px-3 py-2.5 text-right align-top text-sky-700">
                        <div>{row.weekendOvertimeHours.toFixed(2)} 小时</div>
                        <div className="text-[10px] text-slate-400">
                          {row.weekendOvertimeDays} 天
                        </div>
                      </td>
                      <td className="lw-nums px-3 py-2.5 text-right align-top font-semibold text-blue-700">
                        <div>{row.totalOvertimeHours.toFixed(2)} 小时</div>
                        <div className="text-[10px] font-normal text-slate-400">
                          共 {row.overtimeDays} 个加班日
                        </div>
                      </td>
                      <td className="lw-nums px-3 py-2.5 text-right align-top font-bold text-amber-700">
                        ¥ {formatRmb(row.overtimePay)}
                      </td>
                      <td className="px-3 py-2.5 text-right align-top">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => void handleSelectYear(row.year)}
                            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                          >
                            查看日历
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedYears((prev) => ({
                                ...prev,
                                [row.year]: !prev[row.year],
                              }))
                            }
                            className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                            <span>月度</span>
                          </button>
                          <button
                            type="button"
                            title={`删除 ${row.year} 年本地存档`}
                            onClick={() => void handleDeleteArchiveYear(row.year)}
                            className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-amber-200 bg-amber-50/70 font-bold text-slate-900">
                  <td className="px-3 py-2.5">
                    累计汇总（{historySummary.years.length} 年）
                  </td>
                  <td className="lw-nums px-3 py-2.5 text-right text-slate-600">
                    {historySummary.years.reduce((acc, y) => acc + y.clockedDays, 0)} 天
                  </td>
                  <td className="lw-nums px-3 py-2.5 text-right text-slate-800">
                    {historySummary.cumulativeWorkdayHours.toFixed(2)} 小时
                  </td>
                  <td className="lw-nums px-3 py-2.5 text-right text-sky-700">
                    {historySummary.cumulativeWeekendHours.toFixed(2)} 小时
                  </td>
                  <td className="lw-nums px-3 py-2.5 text-right text-blue-700">
                    {historySummary.cumulativeOvertimeHours.toFixed(2)} 小时
                  </td>
                  <td className="lw-nums px-3 py-2.5 text-right text-base text-amber-700">
                    ¥ {formatRmb(historySummary.cumulativeOvertimePay)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-[11px] font-normal text-amber-700">
                    共 {historySummary.cumulativeOvertimeDays} 天
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Main Content: Calendar Grid + Right Inspector/Push Panel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Left 2 cols: Calendar View */}
        <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <Calendar className="h-4 w-4 text-blue-600" />
              <span>{snapshot?.year ?? selectedYear} 年考勤日历（已联动法定节假日与调休）</span>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setSelectedMonth("all")}
                className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                  selectedMonth === "all"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                全年
              </button>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedMonth(m)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                    selectedMonth === m
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {m}月
                </button>
              ))}
            </div>
          </div>

          {!snapshot ? (
            <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-center text-xs text-slate-500">
              <Fingerprint className="h-8 w-8 text-slate-300" />
              <p>暂无考勤数据。请点击上方「扫码登录获取 Token」或配置工号与 X-token 后「立即刷新考勤」。</p>
            </div>
          ) : (
            <div className="space-y-5">
              {visibleMonths.map((month) => {
                const days = monthGroups.get(month) ?? [];
                if (days.length === 0) return null;
                const leadBlanks = getMondayWeekdayIndex(days[0].date);
                return (
                  <div key={month} className="space-y-2">
                    {selectedMonth === "all" && (
                      <div className="flex items-center justify-between border-b border-slate-100 pb-1 text-xs font-semibold text-slate-700">
                        <span>{month} 月</span>
                        <span className="text-[11px] font-normal text-slate-400">
                          漏打卡 {days.filter((d) => d.status === "missing").length} 天 · 补卡{" "}
                          {days.filter((d) => d.status === "supplement").length} 天
                        </span>
                      </div>
                    )}
                    <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-slate-400">
                      {WEEKDAY_HEADERS.map((w) => (
                        <div key={w} className="py-1">
                          周{w}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {Array.from({ length: leadBlanks }).map((_, idx) => (
                        <div key={`blank-${month}-${idx}`} className="h-20 rounded-lg bg-transparent" />
                      ))}
                      {days.map((day) => {
                        const meta = statusMeta(day.status);
                        const isSelected = day.date === selectedDate;
                        const dayNum = Number(day.date.slice(-2));
                        const isToday = day.date === snapshot.today;
                        const dayOtHours = calcDayOvertimeHours(
                          day,
                          workStartTime,
                          workEndTime,
                          overtimeCalcMode,
                        );
                        return (
                          <button
                            key={day.date}
                            type="button"
                            onClick={() => setSelectedDate(day.date)}
                            className={`flex h-20 flex-col justify-between rounded-xl border p-1.5 text-left transition-all ${meta.cellCls} ${
                              isSelected ? "ring-2 ring-blue-500 ring-offset-1" : ""
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className={`text-xs font-bold ${
                                  isToday ? "text-blue-600" : "text-slate-700"
                                }`}
                              >
                                {dayNum}
                                {isToday && (
                                  <span className="ml-1 rounded bg-blue-600 px-1 text-[9px] font-medium text-white">
                                    今
                                  </span>
                                )}
                              </span>
                              <div className="flex items-center gap-0.5">
                                {dayOtHours > 0 && (
                                  <span
                                    title={`当日加班 ${dayOtHours.toFixed(2)} 小时（约 ¥${formatRmb(dayOtHours * effectiveHourlyRate)}）`}
                                    className="lw-nums rounded bg-amber-100 px-1 py-0.2 font-mono text-[9px] font-semibold text-amber-800"
                                  >
                                    +{dayOtHours.toFixed(1)}h
                                  </span>
                                )}
                                <span
                                  className={`rounded border px-1 py-0.2 text-[9px] font-medium ${meta.badgeCls}`}
                                >
                                  {day.leaveType ? day.leaveType : meta.label}
                                </span>
                              </div>
                            </div>

                            <div className="space-y-0.5 overflow-hidden">
                              {day.dayType === "holiday" || day.dayType === "in_lieu" ? (
                                <div className="truncate text-[10px] font-medium text-slate-500">
                                  {day.dayLabel}
                                </div>
                              ) : null}
                              <div className="truncate font-mono text-[10px] text-slate-600">
                                {day.clockIn ? `上 ${day.clockIn.slice(0, 5)}` : day.isWorkday && day.status === "missing" ? "未打卡" : ""}
                              </div>
                              <div className="truncate font-mono text-[10px] text-slate-600">
                                {day.clockOut ? `下 ${day.clockOut.slice(0, 5)}` : day.isTodayPendingOff ? "待打下班卡" : ""}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right 1 col: Selected Day Detail + Recent 3 Days SOAP Push + Leave Summary */}
        <div className="space-y-4">
          {/* Selected Day Inspector */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800">
                当日打卡详情
              </h2>
              {selectedDay && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    statusMeta(selectedDay.status).badgeCls
                  }`}
                >
                  {selectedDay.leaveType || statusMeta(selectedDay.status).label}
                </span>
              )}
            </div>

            {selectedDay ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span className="font-semibold text-slate-800">
                    {selectedDay.date} ({selectedDay.weekdayStr})
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                    {selectedDay.dayLabel}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">原始打卡串：</span>
                    <span className="font-mono font-medium text-slate-800">
                      {selectedDay.clock || "（空）"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">上班打卡：</span>
                    <span className="font-mono text-slate-800">
                      {selectedDay.clockIn || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">下班打卡：</span>
                    <span className="font-mono text-slate-800">
                      {selectedDay.clockOut || (selectedDay.isTodayPendingOff ? "待打卡" : "—")}
                    </span>
                  </div>
                  {selectedDay.leaveType && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">请假类型：</span>
                      <span className="font-medium text-violet-700">{selectedDay.leaveType}</span>
                    </div>
                  )}
                  {(() => {
                    const otH = calcDayOvertimeHours(
                      selectedDay,
                      workStartTime,
                      workEndTime,
                      overtimeCalcMode,
                    );
                    if (otH <= 0) return null;
                    return (
                      <div className="flex items-center justify-between border-t border-slate-200/70 pt-1.5 text-amber-700">
                        <span className="font-medium">当日加班 / 折算加班费：</span>
                        <span className="lw-nums font-mono font-semibold">
                          {otH.toFixed(2)} 小时 · ¥{formatRmb(otH * effectiveHourlyRate)}
                        </span>
                      </div>
                    );
                  })()}
                  {selectedDay.anomalyReason && (
                    <div className="mt-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                      异常提示：{selectedDay.anomalyReason}
                    </div>
                  )}
                </div>

                {(selectedDay.status === "missing" ||
                  selectedDay.status === "pending_off" ||
                  selectedDay.status === "pending_today") && (
                  <button
                    type="button"
                    onClick={() => void handleCreateFixTodo(selectedDay)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-100"
                  >
                    <ListTodo className="h-3.5 w-3.5" />
                    一键生成「补卡核实待办」
                  </button>
                )}
              </div>
            ) : (
              <div className="text-xs text-slate-400">点击左侧日历中的任意日期查看详情</div>
            )}
          </div>

          {/* Recent 3 Days & SOAP Push Card */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                <Send className="h-4 w-4 text-blue-600" />
                最近三天汇报与提醒下发
              </h2>
              {snapshot && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomNoticeText(snapshot.recentThreeDaysText);
                    setNoticeDirty(false);
                  }}
                  className="text-[11px] text-blue-600 hover:underline"
                >
                  重置默认文案
                </button>
              )}
            </div>

            <textarea
              rows={6}
              value={customNoticeText}
              onChange={(e) => {
                setCustomNoticeText(e.target.value);
                setNoticeDirty(true);
              }}
              placeholder="刷新考勤后将自动生成【最近三天打卡情况】摘要与漏打卡提醒文案…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 font-mono text-xs text-slate-700 focus:border-blue-400 focus:bg-white focus:outline-none"
            />

            <button
              type="button"
              onClick={() => void handleSendSoapPush()}
              disabled={sendingPush || !customNoticeText.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <BellRing className="h-3.5 w-3.5" />
              {sendingPush ? "下发中…" : "立即发送短信/微信提醒 (SOAP)"}
            </button>
          </div>

          {/* Leave Records */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-800">
              本年请假记录（自动排除漏打卡）
            </h2>
            {snapshot && snapshot.leaves.length > 0 ? (
              <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {snapshot.leaves.map((lv, idx) => (
                  <div
                    key={`${lv.rawDate}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-violet-100 bg-violet-50/50 px-2.5 py-1.5 text-xs"
                  >
                    <span className="font-mono text-slate-700">{lv.rawDate}</span>
                    <span className="rounded bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-700">
                      {lv.leaveType} · {lv.days} 天
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-400">暂无请假记录</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
