import {
  BarChart3,
  BellRing,
  Building2,
  Calculator,
  CheckSquare,
  ClipboardCheck,
  Code2,
  FileSearch,
  FileSpreadsheet,
  FileText,
  FileUp,
  Fingerprint,
  FolderArchive,
  GitBranch,
  GitMerge,
  GraduationCap,
  LayoutDashboard,
  MessageSquare,
  Palette,
  Plug,
  Scale,
  Workflow,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { CustomWorkspaceLink, WorkspaceProfile } from "../lib/types";

export const PLUGIN_WORK_LEDGER = "builtin.work.ledger";
export const PLUGIN_WORK_WEEKLY = "builtin.work.weekly";
export const PLUGIN_DEVTOOLS = "builtin.pack.devtools";
export const PLUGIN_CONNECTORS = "builtin.pack.connectors";
export const PLUGIN_PERSONA_ACCOUNTING = "builtin.pack.persona_accounting";
export const PLUGIN_PERSONA_DESIGNER = "builtin.pack.persona_designer";
export const PLUGIN_PERSONA_TEACHER = "builtin.pack.persona_teacher";
export const PLUGIN_PERSONA_OPS = "builtin.pack.persona_ops";
export const PLUGIN_PERSONA_HR = "builtin.pack.persona_hr";
export const PLUGIN_DEVOPS = "builtin.pack.devops";
export const PLUGIN_ATTENDANCE = "builtin.pack.attendance";
export const PLUGIN_INSURANCE_POLICY = "builtin.pack.insurance_policy";
export const PLUGIN_TENCENT_DOCS = "builtin.pack.tencent_docs";
export const PLUGIN_WECHAT_NOTIFY = "builtin.pack.wechat";

export interface PluginNavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  pluginId?: string;
}

export type PluginCategory = "work-core" | "persona-pack" | "company-pack" | "integration";

export interface PluginDefinition {
  id: string;
  name: string;
  shortName: string;
  category: PluginCategory;
  categoryLabel: string;
  description: string;
  icon: LucideIcon;
  badgeColor: string;
  companySpecific: boolean;
  slots: string[];
  routes: string[];
  workNavItems: PluginNavItem[];
}

export const BUILTIN_PLUGINS: PluginDefinition[] = [
  {
    id: PLUGIN_WORK_LEDGER,
    name: "通用离线任务台账 & SQL 脚手架",
    shortName: "任务台账",
    category: "work-core",
    categoryLabel: "通用工作底座",
    description:
      "跨公司通用的本地任务文件夹、需求说明 Markdown、DDL/DML/回滚 SQL 生成器与上线追踪，纯离线可用。",
    icon: FolderArchive,
    badgeColor: "blue",
    companySpecific: false,
    slots: ["侧栏工作菜单", "左轨快捷入口", "全局搜索"],
    routes: ["/work/ledger", "/work/task/"],
    workNavItems: [
      {
        label: "任务台账(离线)",
        path: "/work/ledger",
        icon: FolderArchive,
        pluginId: PLUGIN_WORK_LEDGER,
      },
    ],
  },
  {
    id: PLUGIN_WORK_WEEKLY,
    name: "通用工作周报生成器",
    shortName: "工作周报",
    category: "work-core",
    categoryLabel: "通用工作底座",
    description:
      "汇总本周完成的待办与台账任务，一键生成 Markdown/CSV 周报并自动归档，适用于任意公司岗位。",
    icon: FileText,
    badgeColor: "sky",
    companySpecific: false,
    slots: ["侧栏工作菜单"],
    routes: ["/work/weekly"],
    workNavItems: [
      {
        label: "工作周报",
        path: "/work/weekly",
        icon: FileText,
        pluginId: PLUGIN_WORK_WEEKLY,
      },
    ],
  },
  {
    id: PLUGIN_DEVTOOLS,
    name: "程序员 / 研发工具包（含 FWPT 71合1 + Chmod/模型生成）",
    shortName: "程序员套件",
    category: "persona-pack",
    categoryLabel: "职业人群工具包",
    description:
      "面向前后端/测试/运维：含 SQL IN、DDL/JSON 转多语言实体、Diff、正则、JWT、AES-256、Cron、CIDR、Chmod 权限与代码美化。",
    icon: Code2,
    badgeColor: "violet",
    companySpecific: false,
    slots: ["常用百宝箱「程序员 / 研发」人群分区"],
    routes: [],
    workNavItems: [],
  },
  {
    id: PLUGIN_PERSONA_ACCOUNTING,
    name: "会计 / 财务专属工具套件",
    shortName: "会计财务套件",
    category: "persona-pack",
    categoryLabel: "职业人群工具包",
    description:
      "面向会计与出纳：增值税含税/不含税价税分离、财务人民币大写与票据批量汇总、四大准则固定资产折旧、银企往来对账差异核对、企业用工成本与年终奖避盲区筹划。",
    icon: Calculator,
    badgeColor: "emerald",
    companySpecific: false,
    slots: ["常用百宝箱「会计 / 财务」人群分区"],
    routes: [],
    workNavItems: [],
  },
  {
    id: PLUGIN_PERSONA_DESIGNER,
    name: "设计师 / 新媒体专属工具套件",
    shortName: "设计师套件",
    category: "persona-pack",
    categoryLabel: "职业人群工具包",
    description:
      "面向 UI/平面/新媒体：品牌 50~900 色阶生成与 WCAG 无障碍对比度检测、黄金字阶与 300DPI 毫米/像素换算、画幅栅格计算器、SVG 压缩与毛玻璃 CSS 实验室。",
    icon: Palette,
    badgeColor: "pink",
    companySpecific: false,
    slots: ["常用百宝箱「设计师 / 新媒体」人群分区"],
    routes: [],
    workNavItems: [],
  },
  {
    id: PLUGIN_PERSONA_TEACHER,
    name: "老师 / 教培专属工具套件",
    shortName: "老师教培套件",
    category: "persona-pack",
    categoryLabel: "职业人群工具包",
    description:
      "面向班主任与讲师：成绩分数段统计与排名分析、课堂不重复随机点名与均衡分组、教室智能排座与每周轮换、多维度期末评语批量生成。",
    icon: GraduationCap,
    badgeColor: "purple",
    companySpecific: false,
    slots: ["常用百宝箱「老师 / 教培」人群分区"],
    routes: [],
    workNavItems: [],
  },
  {
    id: PLUGIN_PERSONA_OPS,
    name: "运营 / 产品 / 商务增长套件",
    shortName: "运营商务套件",
    category: "persona-pack",
    categoryLabel: "职业人群工具包",
    description:
      "面向运营与产品：含退货率保本 ROI 与毛利测算、A/B 测试统计显著性 p-value 检验器、多渠道 UTM 推广链接批量生成器。",
    icon: BarChart3,
    badgeColor: "orange",
    companySpecific: false,
    slots: ["常用百宝箱「运营 / 产品 / 商务」人群分区"],
    routes: [],
    workNavItems: [],
  },
  {
    id: PLUGIN_PERSONA_HR,
    name: "行政 / HR / 法务助手套件",
    shortName: "行政 HR 套件",
    category: "persona-pack",
    categoryLabel: "职业人群工具包",
    description:
      "面向 HR 与行政：N / N+1 / 2N 经济补偿金与法定年假测算、劳动合同试用期上限与提前 30 日续签提醒、团队公平轮值排班表与会议成本估算。",
    icon: Scale,
    badgeColor: "cyan",
    companySpecific: false,
    slots: ["常用百宝箱「行政 / HR / 法务」人群分区"],
    routes: [],
    workNavItems: [],
  },
  {
    id: PLUGIN_CONNECTORS,
    name: "通用跨公司 HTTP/JSONPath 连接器",
    shortName: "通用连接器",
    category: "integration",
    categoryLabel: "跨行业零代码引擎",
    description:
      "零代码接入任意公司的飞书/钉钉/企微机器人、GitLab、GitHub、Jira 或 ERP/OA 接口，支持 {{work_report}} 日报直发与 JSONPath 提取一键转今日待办。",
    icon: Plug,
    badgeColor: "blue",
    companySpecific: false,
    slots: ["固定侧栏入口", "工作菜单入口"],
    routes: ["/connectors"],
    workNavItems: [
      {
        label: "通用连接器",
        path: "/connectors",
        icon: Plug,
        pluginId: PLUGIN_CONNECTORS,
      },
    ],
  },
  {
    id: PLUGIN_DEVOPS,
    name: "企业 DevOps 研发全流程套件",
    shortName: "DevOps 套件",
    category: "company-pack",
    categoryLabel: "企业适配器包",
    description:
      "包含 DevOps 扫码登录与保活、工时填报与 7:3 研运比月度汇总、状态流转检查单、缺报提醒、团队统计、Git 分支/MR 及接口规则配置。",
    icon: Building2,
    badgeColor: "indigo",
    companySpecific: true,
    slots: ["侧栏工作菜单", "侧栏登录卡片", "顶栏缺报徽章", "后台会话保活", "接口与规则页"],
    routes: [
      "/work/overview",
      "/work/report",
      "/work/flow",
      "/work/miss",
      "/work/team",
      "/work/branch",
      "/work/mr",
      "/api-config",
    ],
    workNavItems: [
      { label: "概览", path: "/work/overview", icon: LayoutDashboard, pluginId: PLUGIN_DEVOPS },
      { label: "填报与检查", path: "/work/report", icon: FileSpreadsheet, pluginId: PLUGIN_DEVOPS },
      { label: "任务流转与检查单", path: "/work/flow", icon: Workflow, pluginId: PLUGIN_DEVOPS },
      { label: "缺报提醒", path: "/work/miss", icon: BellRing, pluginId: PLUGIN_DEVOPS },
      { label: "团队统计", path: "/work/team", icon: ClipboardCheck, pluginId: PLUGIN_DEVOPS },
      { label: "创建分支", path: "/work/branch", icon: GitBranch, pluginId: PLUGIN_DEVOPS },
      { label: "提交 MR", path: "/work/mr", icon: GitMerge, pluginId: PLUGIN_DEVOPS },
    ],
  },
  {
    id: PLUGIN_ATTENDANCE,
    name: "企业考勤打卡与加班费核算",
    shortName: "考勤打卡",
    category: "company-pack",
    categoryLabel: "企业适配器包",
    description:
      "连接企业考勤接口进行打卡核查、漏打卡提醒、多年度历史考勤存档及按工时/时薪自动汇总加班费。",
    icon: Fingerprint,
    badgeColor: "emerald",
    companySpecific: true,
    slots: ["侧栏工作菜单", "顶栏考勤胶囊", "后台心跳与漏卡提醒"],
    routes: ["/work/attendance"],
    workNavItems: [
      {
        label: "考勤打卡",
        path: "/work/attendance",
        icon: Fingerprint,
        pluginId: PLUGIN_ATTENDANCE,
      },
    ],
  },
  {
    id: PLUGIN_INSURANCE_POLICY,
    name: "保险业务保函与出单流水线",
    shortName: "保单出单",
    category: "company-pack",
    categoryLabel: "企业适配器包",
    description:
      "保险行业专属：保函/保单模板预览、PDF 生成存档与一键出单多步接口流水线工具。",
    icon: Zap,
    badgeColor: "amber",
    companySpecific: true,
    slots: ["侧栏工作菜单"],
    routes: ["/work/policy-preview", "/work/policy-pipeline"],
    workNavItems: [
      {
        label: "保函/保单预览",
        path: "/work/policy-preview",
        icon: FileSearch,
        pluginId: PLUGIN_INSURANCE_POLICY,
      },
      {
        label: "一键出单流水线",
        path: "/work/policy-pipeline",
        icon: Zap,
        pluginId: PLUGIN_INSURANCE_POLICY,
      },
    ],
  },
  {
    id: PLUGIN_TENCENT_DOCS,
    name: "腾讯文档与智能表格同步",
    shortName: "腾讯文档",
    category: "integration",
    categoryLabel: "协作连接器",
    description:
      "将任务进度、周报或复盘文档推送至腾讯文档 MCP 或智能表格 Webhook，支持历史记录追踪。",
    icon: FileUp,
    badgeColor: "cyan",
    companySpecific: false,
    slots: ["固定侧栏入口", "左轨快捷入口"],
    routes: ["/tencent-docs"],
    workNavItems: [],
  },
  {
    id: PLUGIN_WECHAT_NOTIFY,
    name: "企业微信通知推送适配器",
    shortName: "企微通知",
    category: "integration",
    categoryLabel: "协作连接器",
    description:
      "支持企业微信 Webhook 机器人与内网 WebService 私聊，在工时提报、MR 提交或漏打卡时自动发送消息。",
    icon: MessageSquare,
    badgeColor: "teal",
    companySpecific: false,
    slots: ["报工/MR/考勤推送通知"],
    routes: [],
    workNavItems: [],
  },
];

/** Recommended quick-mount external tool links (including user's fwpt.cn platform). */
export const FWPT_PRESET_LINKS: CustomWorkspaceLink[] = [
  {
    id: "fwpt-tools",
    label: "FWPT 71合1工具箱",
    url: "https://fwpt.cn/tools",
    description: "71 款纯本地开发者/金融/生活工具（SQL、JSON、Diff、PDF、图片、房贷个税等）",
    group: "FWPT 平台",
  },
  {
    id: "fwpt-ip",
    label: "全球 IP 雷达 & 探针",
    url: "https://fwpt.cn/ip",
    description: "IP 归属、ASN、CIDR 子网计算与网络延迟探针",
    group: "FWPT 平台",
  },
  {
    id: "fwpt-rockvault",
    label: "磐石密码本 RockVault",
    url: "https://fwpt.cn/rockvault",
    description: "零知识本地加密密码本与 2FA TOTP 令牌",
    group: "FWPT 平台",
  },
  {
    id: "fwpt-portal",
    label: "FWPT 统一服务门户",
    url: "https://fwpt.cn/",
    description: "统一工作台与全部自研软件下载中心",
    group: "FWPT 平台",
  },
];

export function isPersonalOnlyMode(profile: WorkspaceProfile | null | undefined): boolean {
  return profile?.mode === "personal";
}

export function isPluginEnabled(
  profile: WorkspaceProfile | null | undefined,
  pluginId: string,
): boolean {
  if (!profile) return true;
  if (profile.mode === "personal") return false;
  return profile.enabledPlugins.includes(pluginId);
}

/**
 * Computes the ordered Work sidebar sub-navigation from enabled plugins + universal work folder.
 */
export function getVisibleWorkNavItems(
  profile: WorkspaceProfile | null | undefined,
): PluginNavItem[] {
  if (isPersonalOnlyMode(profile)) return [];

  const orderedPluginIds = [
    PLUGIN_DEVOPS,
    PLUGIN_ATTENDANCE,
    PLUGIN_WORK_LEDGER,
    PLUGIN_WORK_WEEKLY,
    PLUGIN_CONNECTORS,
    PLUGIN_INSURANCE_POLICY,
  ];
  const byId = new Map(BUILTIN_PLUGINS.map((p) => [p.id, p]));
  const raw: PluginNavItem[] = [];

  for (const pid of orderedPluginIds) {
    if (!isPluginEnabled(profile, pid)) continue;
    const def = byId.get(pid);
    if (!def) continue;
    raw.push(...def.workNavItems);
  }

  // Keep familiar ordering when both DevOps & Attendance are enabled: Overview -> Attendance -> Report...
  const overviewIdx = raw.findIndex((x) => x.path === "/work/overview");
  const attIdx = raw.findIndex((x) => x.path === "/work/attendance");
  if (overviewIdx === 0 && attIdx > 1) {
    const [attItem] = raw.splice(attIdx, 1);
    raw.splice(1, 0, attItem);
  }

  raw.push({
    label: "工作待办与文件夹",
    path: "/project/work",
    icon: CheckSquare,
  });
  return raw;
}

export function getPluginForPath(pathname: string): PluginDefinition | null {
  for (const def of BUILTIN_PLUGINS) {
    if (
      def.routes.some((r) =>
        r.endsWith("/") ? pathname.startsWith(r) : pathname === r,
      )
    ) {
      return def;
    }
  }
  return null;
}
