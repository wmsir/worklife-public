import { useState } from "react";
import {
  Briefcase,
  Building2,
  Check,
  Code2,
  Heart,
  Loader2,
  Palette,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import {
  ALL_PLUGIN_IDS,
  PLUGIN_CONNECTORS,
  PLUGIN_DEVTOOLS,
  PLUGIN_PERSONA_ACCOUNTING,
  PLUGIN_PERSONA_DESIGNER,
  PLUGIN_PERSONA_HR,
  PLUGIN_PERSONA_OPS,
  PLUGIN_PERSONA_TEACHER,
  PLUGIN_WORK_LEDGER,
  PLUGIN_WORK_WEEKLY,
} from "../core/pluginRegistry";
import {
  FONT_SCALE_OPTIONS,
  THEME_OPTIONS,
  loadAppearancePrefs,
  saveAppearancePrefs,
  type LwAppearancePrefs,
} from "../lib/appearance";
import { useAppStore } from "../store/appStore";

export const ONBOARDING_DONE_KEY = "lw.onboardingDone.v1";

interface IndustryPreset {
  id: string;
  title: string;
  audience: string;
  desc: string;
  icon: typeof Heart;
  accent: string;
  mode: "personal" | "generic" | "company";
  targetProfileId: string;
  profileName: string;
  companyName: string;
  navGroupTitle: string;
  color: string;
  plugins: string[];
  workStart: string;
  workEnd: string;
}

const INDUSTRY_PRESETS: IndustryPreset[] = [
  {
    id: "personal",
    title: "纯个人生活与自我成长",
    audience: "学生 / 自由自律 / 居家生活",
    desc: "隐藏全部企业工作模块，聚焦今日清单、番茄专注、身心修整与周期保养、习惯简记、轻记账与生活财务计算器。",
    icon: Heart,
    accent: "pink",
    mode: "personal",
    targetProfileId: "personal",
    profileName: "纯个人生活模式",
    companyName: "",
    navGroupTitle: "",
    color: "#ec4899",
    plugins: [],
    workStart: "09:00",
    workEnd: "18:00",
  },
  {
    id: "general-office",
    title: "通用职场（全行业办公）",
    audience: "运营 / 销售 / 财务 / 行政 / 产品 / 教培",
    desc: "无代码术语干扰：启用项目空间、各行业排期模板、通用周报、飞书/钉钉连接器、统一每日复盘与完整生活域。",
    icon: Briefcase,
    accent: "sky",
    mode: "generic",
    targetProfileId: "generic-work",
    profileName: "通用职场空间",
    companyName: "日常工作",
    navGroupTitle: "工作",
    color: "#0ea5e9",
    plugins: [
      PLUGIN_WORK_WEEKLY,
      PLUGIN_CONNECTORS,
      PLUGIN_PERSONA_ACCOUNTING,
      PLUGIN_PERSONA_TEACHER,
      PLUGIN_PERSONA_OPS,
      PLUGIN_PERSONA_HR,
    ],
    workStart: "09:00",
    workEnd: "18:00",
  },
  {
    id: "software-dev",
    title: "互联网 / 软件研发工程师",
    audience: "前后端 / 测试 / 架构 / 运维",
    desc: "启用离线任务台账与 DDL/DML/回滚 SQL 脚手架、通用周报、fwpt.cn 开发者工具包（Diff/正则/JWT/Cron/CIDR）及 GitLab/GitHub/Jira 连接器。",
    icon: Code2,
    accent: "violet",
    mode: "company",
    targetProfileId: "dev-workspace",
    profileName: "研发工程工作空间",
    companyName: "研发团队",
    navGroupTitle: "研发工作",
    color: "#7c3aed",
    plugins: [PLUGIN_WORK_LEDGER, PLUGIN_WORK_WEEKLY, PLUGIN_DEVTOOLS, PLUGIN_CONNECTORS],
    workStart: "09:30",
    workEnd: "18:30",
  },
  {
    id: "creator",
    title: "独立创作者 / 设计 / 咨询",
    audience: "自媒体 / 设计师 / 律师 / 独立顾问",
    desc: "按客户/选题组织项目文件夹与发布排期，搭配番茄心流、周期保养、房贷/个税/定投测算与轻记账复盘。",
    icon: Palette,
    accent: "emerald",
    mode: "company",
    targetProfileId: "creator-workspace",
    profileName: "创作与咨询工作台",
    companyName: "个人工作室",
    navGroupTitle: "项目交付",
    color: "#10b981",
    plugins: [PLUGIN_WORK_WEEKLY, PLUGIN_CONNECTORS, PLUGIN_PERSONA_DESIGNER, PLUGIN_PERSONA_OPS],
    workStart: "10:00",
    workEnd: "19:00",
  },
  {
    id: "enterprise-full",
    title: "GS 公司专属全功能版",
    audience: "GS 内部团队 · DevOps / 考勤 / 保单 / 企微 / 腾讯文档",
    desc: "一键启用「GS 公司专属插件」（内网 DevOps 工时/7:3研运比/MR、考勤加班费、保险保单工具、企微通知与腾讯文档），其他公司建议选择上方通用方案。",
    icon: Building2,
    accent: "blue",
    mode: "company",
    targetProfileId: "enterprise-default",
    profileName: "GS 企业工作空间",
    companyName: "GS",
    navGroupTitle: "工作",
    color: "#2563eb",
    plugins: [...ALL_PLUGIN_IDS],
    workStart: "09:00",
    workEnd: "17:30",
  },
];

interface Props {
  open: boolean;
  onClose: () => void;
}

export function OnboardingWizardModal({ open, onClose }: Props) {
  const { workspaceState, switchWorkspace, upsertWorkspace } = useAppStore(
    useShallow((s) => ({
      workspaceState: s.workspaceState,
      switchWorkspace: s.switchWorkspace,
      upsertWorkspace: s.upsertWorkspace,
    })),
  );

  const [selectedId, setSelectedId] = useState<string>("general-office");
  const [companyNameInput, setCompanyNameInput] = useState<string>("");
  const [appearance, setAppearance] = useState<LwAppearancePrefs>(() => loadAppearancePrefs());
  const [applying, setApplying] = useState(false);

  if (!open) return null;

  const selectedPreset =
    INDUSTRY_PRESETS.find((p) => p.id === selectedId) ?? INDUSTRY_PRESETS[1];

  const markDone = () => {
    try {
      window.localStorage.setItem(ONBOARDING_DONE_KEY, "1");
    } catch {
      // ignore
    }
  };

  const handleApply = async () => {
    const preset = selectedPreset;
    const customCompany = companyNameInput.trim();
    setApplying(true);
    try {
      saveAppearancePrefs(appearance);
      const profiles = workspaceState?.profiles ?? [];
      const existing = profiles.find((p) => p.id === preset.targetProfileId);

      if (preset.mode === "personal") {
        await switchWorkspace(preset.targetProfileId);
      } else if (preset.targetProfileId === "enterprise-default") {
        if (existing) {
          const mergedPlugins = Array.from(
            new Set([...existing.enabledPlugins, ...preset.plugins]),
          );
          const needsUpdate =
            Boolean(customCompany) || mergedPlugins.length !== existing.enabledPlugins.length;
          if (needsUpdate) {
            await upsertWorkspace({
              ...existing,
              companyName: customCompany || existing.companyName,
              enabledPlugins: mergedPlugins,
            });
          }
        }
        await switchWorkspace(preset.targetProfileId);
      } else if (existing) {
        await upsertWorkspace({
          ...existing,
          name: preset.profileName,
          companyName: customCompany || preset.companyName,
          navGroupTitle: preset.navGroupTitle,
          enabledPlugins: preset.plugins,
          workStartTime: preset.workStart,
          workEndTime: preset.workEnd,
        });
        await switchWorkspace(existing.id);
      } else {
        await upsertWorkspace({
          id: preset.targetProfileId,
          name: customCompany ? `${customCompany} · 工作空间` : preset.profileName,
          companyName: customCompany || preset.companyName,
          description: preset.desc,
          mode: preset.mode,
          icon: preset.id,
          color: preset.color,
          enabledPlugins: preset.plugins,
          navGroupTitle: preset.navGroupTitle,
          customLinks: [],
          workStartTime: preset.workStart,
          workEndTime: preset.workEnd,
          rdRatioTarget: 0.7,
          builtin: false,
          createdAt: "",
          updatedAt: "",
        });
        await switchWorkspace(preset.targetProfileId);
      }

      markDone();
      toast.success(`已为您配置「${preset.title}」，随时可在「工作空间与插件」中自由调整`);
      onClose();
    } catch (err) {
      toast.error(`应用场景配置失败: ${err}`);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="lw-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          markDone();
          onClose();
        }
      }}
    >
      <div className="lw-modal-panel flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-blue-50/70 via-white to-emerald-50/60 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-sm font-bold text-white shadow-sm">
              LW
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  欢迎使用 LifeWork · 选择您的行业与日常使用场景
                </h2>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                  插拔式按需装配
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                生活独立纯净、工作按行业与公司自由插拔；全部数据本地优先保存，随时可切换或导出分享。
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭向导"
            onClick={() => {
              markDone();
              onClose();
            }}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* 1. 行业与角色场景 */}
          <div>
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              <span>第一步：选择最贴合您的身份与工作方式</span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {INDUSTRY_PRESETS.map((p) => {
                const Icon = p.icon;
                const active = selectedId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? "border-blue-500 bg-blue-50/50 ring-2 ring-blue-500/20"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-2xs"
                      style={{ backgroundColor: p.color }}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">{p.title}</span>
                        {active && (
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] font-medium text-blue-700">
                        {p.audience}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{p.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
            {selectedPreset.mode !== "personal" && (
              <div className="mt-3 rounded-xl border border-blue-200/80 bg-blue-50/40 px-3.5 py-2.5">
                <label className="block text-xs">
                  <span className="font-semibold text-slate-700">
                    您的公司 / 组织名称（可选，随时可在设置中修改）
                  </span>
                  <input
                    type="text"
                    value={companyNameInput}
                    onChange={(e) => setCompanyNameInput(e.target.value)}
                    placeholder="例如：XX科技有限公司 / 财险研发部（留空则保持默认）"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                  />
                </label>
              </div>
            )}
          </div>

          {/* 2. 护眼配色与舒适字号 */}
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-2">
            <div>
              <div className="mb-2 text-xs font-semibold text-slate-700">
                第二步：视觉护眼底色（可实时预览）
              </div>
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
                      }}
                      className={`rounded-xl border p-2 text-left text-[11px] transition ${
                        active
                          ? "border-blue-500 bg-white font-semibold text-blue-700 shadow-2xs"
                          : "border-slate-200 bg-white/80 text-slate-600 hover:bg-white"
                      }`}
                    >
                      <span
                        className="mb-1.5 block h-5 w-full rounded-lg border"
                        style={{ backgroundColor: t.swatch, borderColor: t.border }}
                      />
                      <span className="block truncate">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-semibold text-slate-700">
                界面字号舒适度（适配高分屏）
              </div>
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
                      }}
                      className={`rounded-xl border px-2 py-3 text-center text-xs transition ${
                        active
                          ? "border-blue-500 bg-blue-600 font-semibold text-white shadow-2xs"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <div>{f.label}</div>
                      <div className={`mt-0.5 text-[10px] ${active ? "text-blue-100" : "text-slate-400"}`}>
                        {f.pct}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <span className="text-[11px] text-slate-400">
            以后可随时在「工作空间与插件」或「系统设置」重新切换行业方案。
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                markDone();
                onClose();
              }}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              先跳过
            </button>
            <button
              type="button"
              disabled={applying}
              onClick={handleApply}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
            >
              {applying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              <span>启用该场景配置</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
