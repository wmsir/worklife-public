import { AlertTriangle, CheckCircle2, Clock, Fingerprint, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useShallow } from "zustand/react/shallow";
import { useAttendanceStore } from "../store/runtimeStore";

export function AttendanceBadge() {
  const navigate = useNavigate();
  const { config, snapshot, loading } = useAttendanceStore(
    useShallow((s) => ({
      config: s.config,
      snapshot: s.snapshot,
      loading: s.loading,
    })),
  );

  const configured = Boolean(config && config.jobNumber > 0 && config.xToken.trim());
  const expired = config?.tokenStatus === "expired";
  const missCount = snapshot
    ? snapshot.currentMonthMissDates.length || snapshot.pastMissDates.length
    : 0;
  const todayRec = snapshot?.todayRecord;
  const pendingOff = Boolean(
    snapshot?.todayNeedsAttention || todayRec?.isTodayPendingOff || todayRec?.status === "pending_off",
  );

  let toneCls =
    "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100";
  let label = "考勤未绑定";
  let title = "点击配置工号与扫码登录考勤";
  let Icon = Fingerprint;

  if (loading) {
    toneCls = "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100";
    label = "考勤同步中";
    title = "正在同步考勤打卡记录…";
    Icon = RefreshCw;
  } else if (expired) {
    toneCls =
      "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 animate-pulse";
    label = "考勤Token失效";
    title = "考勤 X-token 已失效或过期，点击前往重新扫码登录";
    Icon = AlertTriangle;
  } else if (!configured) {
    toneCls = "border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100";
    label = "考勤未绑定";
    title = "点击前往绑定员工工号并扫码登录考勤";
    Icon = Fingerprint;
  } else if (missCount > 0) {
    toneCls = "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100";
    label = `漏打卡 ${missCount} 天`;
    title = `检测到本月/近期有 ${missCount} 个工作日存在漏打卡，点击查看详情`;
    Icon = AlertTriangle;
  } else if (pendingOff) {
    toneCls = "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100";
    label = todayRec?.clockIn ? "下班待打卡" : "今日待打卡";
    title = todayRec?.anomalyReason || "今日下班尚未打卡，点击查看详情";
    Icon = Clock;
  } else if (snapshot) {
    toneCls = "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100";
    label = "考勤正常";
    title = `工号 ${snapshot.jobNumber} · 最近更新 ${snapshot.fetchedAt.replace("T", " ").slice(0, 16)}`;
    Icon = CheckCircle2;
  }

  return (
    <button
      type="button"
      onClick={() => navigate("/work/attendance")}
      title={title}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${toneCls}`}
    >
      <Icon className={`h-3.5 w-3.5 shrink-0 ${loading ? "animate-spin" : ""}`} />
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}
