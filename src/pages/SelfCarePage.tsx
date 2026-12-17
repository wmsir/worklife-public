import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Droplets,
  Edit3,
  Eye,
  Footprints,
  HeartPulse,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { confirmDialog } from "../components/ConfirmDialog";
import { api } from "../lib/api";
import { addDaysYmd, diffDaysYmd, todayYmd } from "../lib/date";
import type { MaintenanceItem, SelfCareOverviewPayload } from "../lib/types";
import { useFocusStore } from "../store/runtimeStore";

type SelfCareTab = "reset" | "maintenance";

interface BreathPhase {
  label: string;
  hint: string;
  secs: number;
  scale: number;
  color: string;
}

interface BreathPattern {
  id: string;
  name: string;
  subtitle: string;
  phases: BreathPhase[];
}

const BREATH_PATTERNS: BreathPattern[] = [
  {
    id: "4-7-8",
    name: "4-7-8 助眠减压",
    subtitle: "缓解紧绷焦虑，降低心率",
    phases: [
      { label: "缓慢吸气", hint: "鼻腔轻柔深吸", secs: 4, scale: 1.24, color: "#0ea5e9" },
      { label: "轻柔屏息", hint: "让氧气充分交换", secs: 7, scale: 1.24, color: "#8b5cf6" },
      { label: "匀速呼气", hint: "嘴唇微张彻底呼出", secs: 8, scale: 0.78, color: "#10b981" },
    ],
  },
  {
    id: "box",
    name: "4-4-4-4 方块呼吸",
    subtitle: "高强度工作前稳定心神",
    phases: [
      { label: "深吸气", hint: "腹部自然起伏", secs: 4, scale: 1.22, color: "#3b82f6" },
      { label: "屏息保持", hint: "肩颈保持放松", secs: 4, scale: 1.22, color: "#6366f1" },
      { label: "平稳呼气", hint: "释放胸腔压力", secs: 4, scale: 0.8, color: "#14b8a6" },
      { label: "呼后停顿", hint: "感受片刻安静", secs: 4, scale: 0.8, color: "#64748b" },
    ],
  },
  {
    id: "4-2-6",
    name: "4-2-6 轻快恢复",
    subtitle: "午后提神、平复情绪",
    phases: [
      { label: "自然吸气", hint: "舒展胸廓", secs: 4, scale: 1.2, color: "#06b6d4" },
      { label: "短暂停留", hint: "放松眉心", secs: 2, scale: 1.2, color: "#8b5cf6" },
      { label: "悠长呼气", hint: "延长呼气激活副交感", secs: 6, scale: 0.8, color: "#22c55e" },
    ],
  },
];

interface MicroRoutine {
  id: string;
  kind: "eye" | "stretch" | "walk";
  title: string;
  mins: number;
  icon: typeof Eye;
  accent: string;
  steps: { label: string; secs: number }[];
}

const MICRO_ROUTINES: MicroRoutine[] = [
  {
    id: "eye-20",
    kind: "eye",
    title: "20-20-20 护眼舒缓",
    mins: 1,
    icon: Eye,
    accent: "emerald",
    steps: [
      { label: "远眺 6 米外窗外或绿植，放松睫状肌", secs: 25 },
      { label: "轻闭双眼深呼吸，再用力眨眼润湿眼球 10 次", secs: 15 },
      { label: "眼球缓慢顺时针、逆时针各转 3 圈", secs: 20 },
    ],
  },
  {
    id: "stretch-neck",
    kind: "stretch",
    title: "久坐肩颈释放拉伸",
    mins: 2,
    icon: Activity,
    accent: "violet",
    steps: [
      { label: "双肩向耳侧耸起保持 3 秒后彻底下沉（重复 4 次）", secs: 25 },
      { label: "头部向左侧轻倾拉伸右侧斜方肌，再换右侧", secs: 35 },
      { label: "双手背后十指交叉向后展开胸廓，抬头深呼吸", secs: 30 },
    ],
  },
  {
    id: "walk-reset",
    kind: "walk",
    title: "起身走动与活血微课",
    mins: 2,
    icon: Footprints,
    accent: "sky",
    steps: [
      { label: "起身站立，双手上举伸大懒腰并轻转腰部", secs: 30 },
      { label: "原地踮脚提踵 20 次，促进小腿血液回流", secs: 30 },
      { label: "离开工位慢走接一杯温水，放松视线", secs: 60 },
    ],
  },
];

const ENERGY_LEVELS = [
  { lv: 1, label: "耗尽", emoji: "🪫" },
  { lv: 2, label: "偏低", emoji: "😮‍💨" },
  { lv: 3, label: "平稳", emoji: "🙂" },
  { lv: 4, label: "充沛", emoji: "⚡" },
  { lv: 5, label: "满电", emoji: "🔥" },
] as const;

const MOOD_TAGS = ["平静", "专注", "愉悦", "松弛", "疲惫", "紧绷"] as const;
const MAINT_CATEGORIES = ["身体与健康", "居家与家电", "数码与车辆", "证件与财务", "其他"] as const;

function playSoftChime(freq = 528) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.055, ctx.currentTime + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.58);
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // ignore
  }
}

export function SelfCarePage() {
  const bumpFocusSessionSeq = useFocusStore((s) => s.bumpFocusSessionSeq);
  const today = todayYmd();

  const [tab, setTab] = useState<SelfCareTab>("reset");
  const [data, setData] = useState<SelfCareOverviewPayload | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [goalDraft, setGoalDraft] = useState(2000);
  const [cupDraft, setCupDraft] = useState(250);

  // Breathing Pacer state
  const [patternId, setPatternId] = useState<string>("4-7-8");
  const [targetCycles, setTargetCycles] = useState<number>(4);
  const [chimeOn, setChimeOn] = useState<boolean>(true);
  const [breathActive, setBreathActive] = useState(false);
  const [breathCycle, setBreathCycle] = useState(0);
  const [breathPhaseIdx, setBreathPhaseIdx] = useState(0);
  const [breathSecLeft, setBreathSecLeft] = useState(4);
  const breathRef = useRef({ cycle: 0, phaseIdx: 0, secLeft: 4 });

  // Guided Micro-Routine state
  const [activeRoutineId, setActiveRoutineId] = useState<string | null>(null);
  const [routineStepIdx, setRoutineStepIdx] = useState(0);
  const [routineSecLeft, setRoutineSecLeft] = useState(0);

  // Maintenance ledger state
  const [maintCatFilter, setMaintCatFilter] = useState<string>("全部");
  const [maintFormOpen, setMaintFormOpen] = useState(false);
  const [editMaintId, setEditMaintId] = useState<string>("");
  const [maintName, setMaintName] = useState("");
  const [maintCategory, setMaintCategory] = useState<string>("身体与健康");
  const [maintCycleDays, setMaintCycleDays] = useState(90);
  const [maintLastDone, setMaintLastDone] = useState(today);
  const [maintNextDue, setMaintNextDue] = useState("");
  const [maintCost, setMaintCost] = useState("");
  const [maintNote, setMaintNote] = useState("");
  const [maintSaving, setMaintSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getSelfCareOverview()
      .then((res) => {
        if (active) {
          setData(res);
          setGoalDraft(res.config.waterGoalMl);
          setCupDraft(res.config.cupSizeMl);
        }
      })
      .catch((err) => {
        if (active) toast.error(`加载身心修整数据失败: ${err}`);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentPattern = useMemo(
    () => BREATH_PATTERNS.find((p) => p.id === patternId) ?? BREATH_PATTERNS[0],
    [patternId],
  );

  // Breathing timer tick
  useEffect(() => {
    if (!breathActive) return;
    const timer = window.setInterval(() => {
      const cur = breathRef.current;
      if (cur.secLeft > 1) {
        cur.secLeft -= 1;
        setBreathSecLeft(cur.secLeft);
        return;
      }
      const nextPhase = cur.phaseIdx + 1;
      if (nextPhase < currentPattern.phases.length) {
        cur.phaseIdx = nextPhase;
        cur.secLeft = currentPattern.phases[nextPhase].secs;
        setBreathPhaseIdx(cur.phaseIdx);
        setBreathSecLeft(cur.secLeft);
        if (chimeOn) playSoftChime(nextPhase === 2 ? 432 : 528);
      } else {
        const completedCycles = cur.cycle + 1;
        if (completedCycles >= targetCycles) {
          setBreathActive(false);
          if (chimeOn) playSoftChime(660);
          const totalSecs =
            currentPattern.phases.reduce((acc, p) => acc + p.secs, 0) * targetCycles;
          const mins = Math.max(1, Math.round(totalSecs / 60));
          void api
            .logSelfCareAction({
              kind: "breathe",
              title: `${currentPattern.name}（${targetCycles} 轮）`,
              mins,
            })
            .then((updated) => {
              setData(updated);
              bumpFocusSessionSeq();
              toast.success(`🌿 完成 ${currentPattern.name}（${targetCycles} 轮），已归档至今日时间轴`);
            })
            .catch(() => {});
        } else {
          cur.cycle = completedCycles;
          cur.phaseIdx = 0;
          cur.secLeft = currentPattern.phases[0].secs;
          setBreathCycle(cur.cycle);
          setBreathPhaseIdx(0);
          setBreathSecLeft(cur.secLeft);
          if (chimeOn) playSoftChime(528);
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [breathActive, currentPattern, targetCycles, chimeOn, bumpFocusSessionSeq]);

  // Micro-routine guided timer tick
  const activeRoutine = useMemo(
    () => MICRO_ROUTINES.find((r) => r.id === activeRoutineId) ?? null,
    [activeRoutineId],
  );

  useEffect(() => {
    if (!activeRoutine) return;
    const timer = window.setInterval(() => {
      setRoutineSecLeft((prev) => {
        if (prev > 1) return prev - 1;
        const nextIdx = routineStepIdx + 1;
        if (nextIdx < activeRoutine.steps.length) {
          setRoutineStepIdx(nextIdx);
          if (chimeOn) playSoftChime(528);
          return activeRoutine.steps[nextIdx].secs;
        }
        setActiveRoutineId(null);
        if (chimeOn) playSoftChime(660);
        void api
          .logSelfCareAction({
            kind: activeRoutine.kind,
            title: activeRoutine.title,
            mins: activeRoutine.mins,
          })
          .then((updated) => {
            setData(updated);
            bumpFocusSessionSeq();
            toast.success(`✨ 完成「${activeRoutine.title}」，已记录到今日修整时间轴`);
          })
          .catch(() => {});
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeRoutine, routineStepIdx, chimeOn, bumpFocusSessionSeq]);

  const startBreathing = () => {
    const firstSecs = currentPattern.phases[0].secs;
    breathRef.current = { cycle: 0, phaseIdx: 0, secLeft: firstSecs };
    setBreathCycle(0);
    setBreathPhaseIdx(0);
    setBreathSecLeft(firstSecs);
    setBreathActive(true);
    if (chimeOn) playSoftChime(528);
  };

  const stopBreathing = () => {
    setBreathActive(false);
  };

  const handleWaterDelta = async (deltaMl: number) => {
    try {
      const updated = await api.logSelfCareAction({ kind: "water", amount: deltaMl });
      setData(updated);
      bumpFocusSessionSeq();
      if (deltaMl > 0) {
        toast.success(
          `💧 已记录饮水 +${deltaMl}ml（今日累计 ${updated.todayLog.waterMl}ml）`,
        );
      } else {
        toast.info(`已撤回饮水记录（当前 ${updated.todayLog.waterMl}ml）`);
      }
    } catch (err) {
      toast.error(`记录失败: ${err}`);
    }
  };

  const handleQuickReset = async (routine: MicroRoutine) => {
    try {
      const updated = await api.logSelfCareAction({
        kind: routine.kind,
        title: routine.title,
        mins: routine.mins,
      });
      setData(updated);
      bumpFocusSessionSeq();
      toast.success(`已打卡「${routine.title}」(+${routine.mins} 分钟修整)`);
    } catch (err) {
      toast.error(`记录失败: ${err}`);
    }
  };

  const handleEnergyUpdate = async (level: number, moodTag?: string) => {
    try {
      const updated = await api.logSelfCareAction({
        kind: "energy",
        amount: level,
        title: moodTag ?? data?.todayLog.moodTag ?? "",
      });
      setData(updated);
      bumpFocusSessionSeq();
    } catch (err) {
      toast.error(`更新精力状态失败: ${err}`);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await api.saveSelfCareConfig({
        waterGoalMl: Math.max(500, Math.min(6000, Math.round(goalDraft))),
        cupSizeMl: Math.max(50, Math.min(1000, Math.round(cupDraft))),
        eyeRestGoal: data?.config.eyeRestGoal ?? 4,
      });
      setData(updated);
      setConfigOpen(false);
      toast.success("已更新每日饮水目标");
    } catch (err) {
      toast.error(`保存失败: ${err}`);
    }
  };

  const openNewMaint = () => {
    setEditMaintId("");
    setMaintName("");
    setMaintCategory("身体与健康");
    setMaintCycleDays(90);
    setMaintLastDone(today);
    setMaintNextDue("");
    setMaintCost("");
    setMaintNote("");
    setMaintFormOpen(true);
  };

  const openEditMaint = (item: MaintenanceItem) => {
    setEditMaintId(item.id);
    setMaintName(item.name);
    setMaintCategory(item.category || "其他");
    setMaintCycleDays(item.cycleDays);
    setMaintLastDone(item.lastDoneDate || today);
    setMaintNextDue(item.nextDueDate || "");
    setMaintCost(item.cost != null ? String(item.cost) : "");
    setMaintNote(item.note || "");
    setMaintFormOpen(true);
  };

  const handleMaintSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!maintName.trim()) {
      toast.error("请输入保养/修整项目名称");
      return;
    }
    setMaintSaving(true);
    try {
      const parsedCost = maintCost.trim() ? Number(maintCost) : null;
      const updated = await api.upsertMaintenanceItem({
        id: editMaintId,
        name: maintName.trim(),
        category: maintCategory,
        cycleDays: Math.max(1, Math.min(3650, Math.round(maintCycleDays))),
        lastDoneDate: maintLastDone || today,
        nextDueDate: maintNextDue.trim() || addDaysYmd(maintLastDone || today, maintCycleDays),
        note: maintNote.trim(),
        cost: parsedCost !== null && Number.isFinite(parsedCost) ? parsedCost : null,
        history: [],
      });
      setData(updated);
      setMaintFormOpen(false);
      toast.success(editMaintId ? "已更新保养项目" : "已添加周期保养项目");
    } catch (err) {
      toast.error(`保存失败: ${err}`);
    } finally {
      setMaintSaving(false);
    }
  };

  const handleCompleteMaint = async (item: MaintenanceItem) => {
    try {
      const updated = await api.completeMaintenanceItem(item.id, today);
      setData(updated);
      toast.success(`✅ 已完成「${item.name}」，下次到期已自动顺延 ${item.cycleDays} 天`);
    } catch (err) {
      toast.error(`打卡失败: ${err}`);
    }
  };

  const handleDeleteMaint = async (item: MaintenanceItem) => {
    const ok = await confirmDialog({
      title: `删除保养项「${item.name}」？`,
      description: "将从个人周期保养台账中移除此项及其历史记录。",
      confirmText: "删除",
      tone: "danger",
    });
    if (!ok) return;
    try {
      const updated = await api.deleteMaintenanceItem(item.id);
      setData(updated);
      toast.success("已删除保养项目");
    } catch (err) {
      toast.error(`删除失败: ${err}`);
    }
  };

  const todayLog = data?.todayLog;
  const config = data?.config ?? { waterGoalMl: 2000, cupSizeMl: 250, eyeRestGoal: 4 };
  const waterPct = Math.min(
    100,
    Math.round(((todayLog?.waterMl ?? 0) / Math.max(1, config.waterGoalMl)) * 100),
  );
  const activeBreathPhase = currentPattern.phases[breathPhaseIdx] ?? currentPattern.phases[0];

  const filteredMaint = useMemo(() => {
    const all = data?.maintenance ?? [];
    if (maintCatFilter === "全部") return all;
    return all.filter((m) => m.category === maintCatFilter);
  }, [data, maintCatFilter]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* 顶部标题卡片 */}
      <div className="lw-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
              <HeartPulse className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">
                  个人身心修整与周期保养
                </h1>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200/70">
                  独立生活域 · 全离线
                </span>
                {(data?.overdueMaintenanceCount ?? 0) > 0 && (
                  <span className="lw-nums inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200/70">
                    <AlertTriangle className="h-3 w-3" />
                    {data?.overdueMaintenanceCount} 项保养已逾期
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                呼吸减压、饮水追踪、护眼/肩颈微拉伸与个人物品/健康周期保养台账，自动汇入今日统一时间轴。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/today?tab=timeline"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <span>查看今日时间轴</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* 双视图标签 */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1 text-xs">
            <button
              type="button"
              onClick={() => setTab("reset")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                tab === "reset"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Wind className="h-3.5 w-3.5 text-teal-600" />
              <span>今日身心修整（呼吸 / 饮水 / 拉伸）</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("maintenance")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                tab === "maintenance"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Wrench className="h-3.5 w-3.5 text-amber-600" />
              <span>个人周期保养与续期台账</span>
              {((data?.overdueMaintenanceCount ?? 0) + (data?.dueSoonMaintenanceCount ?? 0)) > 0 && (
                <span className="lw-nums rounded-full bg-amber-100 px-1.5 py-0 text-[10px] font-semibold text-amber-800">
                  {(data?.overdueMaintenanceCount ?? 0) + (data?.dueSoonMaintenanceCount ?? 0)}
                </span>
              )}
            </button>
          </div>
          <div className="lw-nums flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>💧 {todayLog?.waterMl ?? 0}/{config.waterGoalMl} ml</span>
            <span>·</span>
            <span>🌬️ 呼吸 {todayLog?.breathingCount ?? 0} 次</span>
            <span>·</span>
            <span>👀 护眼/拉伸 {(todayLog?.eyeRestCount ?? 0) + (todayLog?.stretchCount ?? 0)} 次</span>
          </div>
        </div>
      </div>

      {tab === "reset" ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* 左 6 列：呼吸引导器 + 护眼拉伸微课 */}
          <div className="space-y-5 lg:col-span-6">
            {/* 呼吸引导器 */}
            <section className="lw-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Wind className="h-4 w-4 text-teal-600" />
                  <span>可视化呼吸减压引导器</span>
                </div>
                <button
                  type="button"
                  onClick={() => setChimeOn((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                  title="切换呼吸节拍轻提示音"
                >
                  {chimeOn ? <Volume2 className="h-3.5 w-3.5 text-teal-600" /> : <VolumeX className="h-3.5 w-3.5 text-slate-400" />}
                  <span>{chimeOn ? "节拍提示音开" : "已静音"}</span>
                </button>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                {BREATH_PATTERNS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={breathActive}
                    onClick={() => {
                      setPatternId(p.id);
                      setBreathPhaseIdx(0);
                      setBreathSecLeft(p.phases[0].secs);
                    }}
                    className={`rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed ${
                      patternId === p.id
                        ? "border-teal-500 bg-teal-50/70 text-teal-900"
                        : "border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-xs font-semibold">{p.name}</div>
                    <div className="mt-0.5 text-[10px] text-slate-500">{p.subtitle}</div>
                  </button>
                ))}
              </div>

              {/* 动态呼吸圆环 */}
              <div className="my-6 flex flex-col items-center justify-center">
                <div className="relative flex h-52 w-52 items-center justify-center">
                  <div
                    className="absolute h-40 w-40 rounded-full opacity-20 transition-all ease-in-out"
                    style={{
                      backgroundColor: activeBreathPhase.color,
                      transform: `scale(${breathActive ? activeBreathPhase.scale : 0.95})`,
                      transitionDuration: `${breathActive ? activeBreathPhase.secs : 0.5}s`,
                    }}
                  />
                  <div
                    className="flex h-36 w-36 flex-col items-center justify-center rounded-full border-4 bg-white shadow-sm transition-all ease-in-out"
                    style={{
                      borderColor: activeBreathPhase.color,
                      transform: `scale(${breathActive ? Math.max(0.86, activeBreathPhase.scale * 0.92) : 1})`,
                      transitionDuration: `${breathActive ? activeBreathPhase.secs : 0.5}s`,
                    }}
                  >
                    <span className="text-xs font-semibold text-slate-700">
                      {breathActive ? activeBreathPhase.label : "准备就绪"}
                    </span>
                    <span
                      className="lw-nums mt-1 font-mono text-4xl font-bold"
                      style={{ color: activeBreathPhase.color }}
                    >
                      {breathActive ? `${breathSecLeft}s` : `${currentPattern.phases[0].secs}s`}
                    </span>
                    <span className="mt-1 px-2 text-center text-[10px] text-slate-400">
                      {breathActive ? activeBreathPhase.hint : `共 ${targetCycles} 轮循环`}
                    </span>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                  {!breathActive ? (
                    <>
                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                        {[3, 4, 6].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setTargetCycles(c)}
                            className={`rounded-md px-2 py-1 font-medium ${
                              targetCycles === c
                                ? "bg-white text-slate-900 shadow-2xs"
                                : "text-slate-500"
                            }`}
                          >
                            {c} 轮
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={startBreathing}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-teal-700"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>开始呼吸引导</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="lw-nums rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700">
                        第 {breathCycle + 1} / {targetCycles} 轮
                      </span>
                      <button
                        type="button"
                        onClick={stopBreathing}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                      >
                        <Pause className="h-3.5 w-3.5" />
                        <span>结束练习</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* 护眼 / 肩颈拉伸 / 起身走动微课 */}
            <section className="lw-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Sparkles className="h-4 w-4 text-violet-600" />
                  <span>工间 1~2 分钟护眼与微拉伸</span>
                </div>
                <span className="text-[11px] text-slate-400">可跟练倒计时或一键打卡</span>
              </div>

              {activeRoutine && (
                <div className="mb-3 rounded-2xl border border-violet-200 bg-violet-50/70 p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-violet-900">
                      正在跟练：{activeRoutine.title}（步骤 {routineStepIdx + 1}/
                      {activeRoutine.steps.length}）
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveRoutineId(null)}
                      className="rounded-lg bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100"
                    >
                      退出
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-violet-800">
                      {activeRoutine.steps[routineStepIdx]?.label}
                    </p>
                    <span className="lw-nums shrink-0 rounded-xl bg-violet-600 px-3 py-1.5 font-mono text-lg font-bold text-white">
                      {routineSecLeft}s
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                {MICRO_ROUTINES.map((rt) => {
                  const Icon = rt.icon;
                  return (
                    <div
                      key={rt.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white p-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900">{rt.title}</div>
                          <div className="mt-0.5 truncate text-[11px] text-slate-400">
                            {rt.steps.length} 个动作 · 约 {rt.mins} 分钟
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRoutineId(rt.id);
                            setRoutineStepIdx(0);
                            setRoutineSecLeft(rt.steps[0].secs);
                            if (chimeOn) playSoftChime(528);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-medium text-violet-700 hover:bg-violet-100"
                        >
                          <Play className="h-3 w-3" />
                          <span>跟练</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickReset(rt)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                        >
                          <Check className="h-3 w-3" />
                          <span>打卡</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* 右 6 列：饮水补给站 + 精力情绪 + 今日修整日志 */}
          <div className="space-y-5 lg:col-span-6">
            {/* 饮水补给站 */}
            <section className="lw-card p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Droplets className="h-4 w-4 text-sky-500" />
                  <span>今日饮水补给站</span>
                </div>
                <button
                  type="button"
                  onClick={() => setConfigOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                >
                  <Settings2 className="h-3 w-3" />
                  <span>目标设置</span>
                </button>
              </div>

              {configOpen && (
                <form
                  onSubmit={handleSaveConfig}
                  className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-sky-200 bg-sky-50/50 p-3 text-xs"
                >
                  <label className="flex-1">
                    <span className="text-[11px] text-slate-600">每日目标 (ml)</span>
                    <input
                      type="number"
                      min={500}
                      max={6000}
                      step={50}
                      value={goalDraft}
                      onChange={(e) => setGoalDraft(Number(e.target.value) || 2000)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs"
                    />
                  </label>
                  <label className="flex-1">
                    <span className="text-[11px] text-slate-600">单杯容量 (ml)</span>
                    <input
                      type="number"
                      min={50}
                      max={1000}
                      step={25}
                      value={cupDraft}
                      onChange={(e) => setCupDraft(Number(e.target.value) || 250)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs"
                    />
                  </label>
                  <button
                    type="submit"
                    className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700"
                  >
                    保存
                  </button>
                </form>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="relative flex h-24 w-24 items-center justify-center">
                    <svg className="h-24 w-24 -rotate-90" viewBox="0 0 100 100">
                      <circle cx="50" cy="50" r="42" fill="none" stroke="#e0f2fe" strokeWidth="9" />
                      <circle
                        cx="50"
                        cy="50"
                        r="42"
                        fill="none"
                        stroke={waterPct >= 100 ? "#10b981" : "#0284c7"}
                        strokeWidth="9"
                        strokeLinecap="round"
                        strokeDasharray={2 * Math.PI * 42}
                        strokeDashoffset={2 * Math.PI * 42 * (1 - waterPct / 100)}
                        className="transition-all duration-300"
                      />
                    </svg>
                    <div className="absolute text-center">
                      <div className="lw-nums font-mono text-lg font-bold text-slate-900">
                        {waterPct}%
                      </div>
                      <div className="lw-nums text-[10px] text-slate-400">
                        {todayLog?.waterCups ?? 0} 杯
                      </div>
                    </div>
                  </div>
                  <div>
                    <div className="lw-nums text-2xl font-bold text-slate-900">
                      {todayLog?.waterMl ?? 0}{" "}
                      <span className="text-xs font-normal text-slate-400">
                        / {config.waterGoalMl} ml
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {waterPct >= 100
                        ? "🎉 今日饮水目标已达标！"
                        : `还差 ${Math.max(0, config.waterGoalMl - (todayLog?.waterMl ?? 0))} ml 达标`}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleWaterDelta(config.cupSizeMl)}
                    className="inline-flex items-center gap-1 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-sky-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>+1 杯 ({config.cupSizeMl}ml)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleWaterDelta(500)}
                    className="rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-2 text-xs font-medium text-sky-700 hover:bg-sky-100"
                  >
                    +500ml
                  </button>
                  {(todayLog?.waterMl ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => handleWaterDelta(-config.cupSizeMl)}
                      className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-100"
                      title="撤回上一杯"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* 近 7 日饮水趋势柱图 */}
              <div className="mt-4 border-t border-slate-100 pt-3">
                <div className="mb-2 text-[11px] font-medium text-slate-500">近 7 天饮水量</div>
                <div className="grid h-24 grid-cols-7 items-end gap-2">
                  {(data?.recent7d ?? []).map((d) => {
                    const maxMl = Math.max(config.waterGoalMl, ...(data?.recent7d ?? []).map((x) => x.waterMl));
                    const h = Math.max(3, Math.round((d.waterMl / Math.max(1, maxMl)) * 64));
                    const reached = d.waterMl >= config.waterGoalMl;
                    return (
                      <div
                        key={d.date}
                        className="flex flex-col items-center gap-1"
                        title={`${d.date}: ${d.waterMl}ml (${d.waterCups} 杯)`}
                      >
                        <span className="lw-nums text-[9px] text-slate-400">
                          {d.waterMl > 0 ? `${(d.waterMl / 1000).toFixed(1)}L` : ""}
                        </span>
                        <div
                          style={{ height: `${h}px` }}
                          className={`w-full max-w-[26px] rounded-t-md ${
                            d.waterMl === 0
                              ? "bg-slate-100"
                              : reached
                                ? "bg-emerald-500"
                                : "bg-sky-400"
                          }`}
                        />
                        <span
                          className={`lw-nums text-[10px] ${
                            d.date === today ? "font-bold text-sky-700" : "text-slate-400"
                          }`}
                        >
                          {d.date === today ? "今日" : d.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 精力与情绪温度计 */}
            <section className="lw-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">今日精力与状态温度</span>
                {(todayLog?.energyLevel ?? 0) > 0 && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                    精力 {todayLog?.energyLevel}/5
                    {todayLog?.moodTag ? ` · ${todayLog.moodTag}` : ""}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {ENERGY_LEVELS.map((e) => {
                  const active = todayLog?.energyLevel === e.lv;
                  return (
                    <button
                      key={e.lv}
                      type="button"
                      onClick={() => handleEnergyUpdate(e.lv)}
                      className={`flex flex-col items-center rounded-xl border py-2 text-xs transition ${
                        active
                          ? "border-amber-400 bg-amber-50 font-semibold text-amber-900"
                          : "border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <span className="text-base">{e.emoji}</span>
                      <span className="mt-0.5 text-[11px]">{e.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {MOOD_TAGS.map((tg) => {
                  const active = todayLog?.moodTag === tg;
                  return (
                    <button
                      key={tg}
                      type="button"
                      onClick={() => handleEnergyUpdate(todayLog?.energyLevel || 3, tg)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {tg}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 今日微修整记录 */}
            <section className="lw-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">今日身心修整流水</span>
                <span className="lw-nums text-xs text-slate-400">
                  {(todayLog?.resetLog.length ?? 0)} 条
                </span>
              </div>
              {(todayLog?.resetLog.length ?? 0) === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  完成呼吸练习、护眼或拉伸打卡后将在此记录并自动汇入今日时间轴
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {[...(todayLog?.resetLog ?? [])].reverse().map((r) => (
                    <div key={r.id} className="flex items-center justify-between py-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="lw-nums font-mono text-[11px] text-slate-400">
                          {r.time}
                        </span>
                        <span className="font-medium text-slate-800">{r.title}</span>
                      </div>
                      <span className="lw-nums rounded-full bg-violet-50 px-2 py-0.5 font-mono text-[11px] font-medium text-violet-700">
                        {r.mins}m
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : (
        /* Tab 2: 个人周期保养与续期台账 */
        <div className="space-y-4">
          <div className="lw-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["全部", ...MAINT_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setMaintCatFilter(cat)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    maintCatFilter === cat
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={openNewMaint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white shadow-2xs hover:bg-emerald-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>新增周期保养项</span>
            </button>
          </div>

          {maintFormOpen && (
            <form
              onSubmit={handleMaintSubmit}
              className="lw-card space-y-3 border-emerald-200 bg-emerald-50/25 p-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  {editMaintId ? "编辑周期保养/续期项目" : "新增周期保养 / 物品换新 / 证件续期项"}
                </span>
                <button
                  type="button"
                  onClick={() => setMaintFormOpen(false)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  收起
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-6">
                <label className="sm:col-span-2">
                  <span className="text-[11px] font-medium text-slate-600">项目名称</span>
                  <input
                    type="text"
                    required
                    value={maintName}
                    onChange={(e) => setMaintName(e.target.value)}
                    placeholder="如：汽车小保养 / 净水器滤芯 / 驾驶证换证"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label>
                  <span className="text-[11px] font-medium text-slate-600">分类</span>
                  <select
                    value={maintCategory}
                    onChange={(e) => setMaintCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  >
                    {MAINT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="text-[11px] font-medium text-slate-600">周期 (天)</span>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={maintCycleDays}
                    onChange={(e) => setMaintCycleDays(Number(e.target.value) || 90)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs"
                  />
                </label>
                <label>
                  <span className="text-[11px] font-medium text-slate-600">上次完成日</span>
                  <input
                    type="date"
                    value={maintLastDone}
                    onChange={(e) => setMaintLastDone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs"
                  />
                </label>
                <label>
                  <span className="text-[11px] font-medium text-slate-600">下次到期 (留空自动算)</span>
                  <input
                    type="date"
                    value={maintNextDue}
                    onChange={(e) => setMaintNextDue(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                  <span>常用周期：</span>
                  {[30, 90, 180, 365].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setMaintCycleDays(d)}
                      className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200 hover:bg-slate-50"
                    >
                      {d}天
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={maintCost}
                  onChange={(e) => setMaintCost(e.target.value)}
                  placeholder="参考费用 ¥ (可选)"
                  className="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                />
                <input
                  type="text"
                  value={maintNote}
                  onChange={(e) => setMaintNote(e.target.value)}
                  placeholder="备注/型号规格（如：滤芯型号、保养门店）"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={maintSaving}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{maintSaving ? "保存中..." : "保存项目"}</span>
                </button>
              </div>
            </form>
          )}

          {filteredMaint.length === 0 ? (
            <div className="lw-card py-12 text-center text-xs text-slate-400">
              当前分类下暂无保养记录，点击右上角「新增周期保养项」建立个人物品与健康保养周期
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {filteredMaint.map((item) => {
                const daysLeft = diffDaysYmd(item.nextDueDate, today);
                const isOverdue = daysLeft < 0;
                const isSoon = daysLeft >= 0 && daysLeft <= 14;
                return (
                  <div
                    key={item.id}
                    className={`lw-card flex flex-col justify-between p-4 ${
                      isOverdue
                        ? "border-rose-200 bg-rose-50/30"
                        : isSoon
                          ? "border-amber-200 bg-amber-50/30"
                          : ""
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-slate-900">{item.name}</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              {item.category}
                            </span>
                            <span className="lw-nums rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                              每 {item.cycleDays} 天
                            </span>
                          </div>
                          {item.note && (
                            <p className="mt-1 text-xs text-slate-500">{item.note}</p>
                          )}
                        </div>
                        <span
                          className={`lw-nums shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            isOverdue
                              ? "bg-rose-100 text-rose-700"
                              : isSoon
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {isOverdue
                            ? `已逾期 ${Math.abs(daysLeft)} 天`
                            : daysLeft === 0
                              ? "今日到期"
                              : `还有 ${daysLeft} 天`}
                        </span>
                      </div>

                      <div className="lw-nums mt-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                          下次：{item.nextDueDate}
                        </span>
                        <span>上次：{item.lastDoneDate || "-"}</span>
                        {item.cost != null && <span>参考 ¥{item.cost.toFixed(0)}</span>}
                        {item.history.length > 0 && <span>已完成 {item.history.length} 次</span>}
                      </div>
                    </div>

                    <div className="mt-3.5 flex items-center justify-between border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => handleCompleteMaint(item)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>标记今日已完成</span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditMaint(item)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          title="编辑"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMaint(item)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="删除"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
