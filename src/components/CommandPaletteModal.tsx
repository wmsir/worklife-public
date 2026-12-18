import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookOpen,
  Briefcase,
  Calendar,
  CalendarCheck2,
  CalendarClock,
  CheckSquare,
  CloudUpload,
  Command,
  Copy,
  FileSearch,
  FileText,
  FileUp,
  Fingerprint,
  Folder,
  FolderArchive,
  Heart,
  HeartPulse,
  Layers,
  NotebookPen,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  StickyNote,
  Timer,
  Wallet,
  Wrench,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import {
  getPluginForPath,
  isPluginEnabled,
  PLUGIN_ATTENDANCE,
  PLUGIN_CONNECTORS,
  PLUGIN_TENCENT_DOCS,
  PLUGIN_WORK_WEEKLY,
} from "../core/pluginRegistry";
import { useAppStore } from "../store/appStore";
import { useAttendanceStore, useFocusStore } from "../store/runtimeStore";

interface Props {
  open: boolean;
  onClose: () => void;
  onOpenQuickCapture: () => void;
  onOpenScratchpad: () => void;
}

interface PaletteItem {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  keywords: string;
  icon: typeof Search;
  badge?: string;
  action: () => void | Promise<void>;
}

export function CommandPaletteModal({
  open,
  onClose,
  onOpenQuickCapture,
  onOpenScratchpad,
}: Props) {
  const navigate = useNavigate();
  const { tasks, todos, notes, projects, activeWorkspace, incrementNoteCopy } = useAppStore(
    useShallow((s) => ({
      tasks: s.tasks,
      todos: s.todos,
      notes: s.notes,
      projects: s.projects,
      activeWorkspace: s.activeWorkspace,
      incrementNoteCopy: s.incrementNoteCopy,
    })),
  );
  const refreshAttendance = useAttendanceStore((s) => s.refreshAttendance);
  const startFocus = useFocusStore((s) => s.startFocus);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    setTimeout(() => inputRef.current?.focus(), 20);
    const onWinKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onWinKeyDown);
    return () => window.removeEventListener("keydown", onWinKeyDown);
  }, [open, onClose]);

  const items = useMemo<PaletteItem[]>(() => {
    if (!open) return [];
    const q = query.trim().toLowerCase();

    const actions: PaletteItem[] = [
      {
        id: "act-quick",
        group: "快捷操作",
        title: "速记一条待办 (Alt+N)",
        subtitle: "支持 @时间 !优先级 #标签 /重复 自然语法",
        keywords: "suji quick todo add 速记 新建待办",
        icon: Plus,
        action: () => {
          onClose();
          onOpenQuickCapture();
        },
      },
      {
        id: "act-scratchpad",
        group: "快捷操作",
        title: "打开全局随手草稿板 (Alt+S)",
        subtitle: "本地自动保存，支持多标签暂存、去空行、逐行转待办",
        keywords: "scratchpad suishoutie caogaoban 随手贴 草稿板 临时记录",
        icon: NotebookPen,
        action: () => {
          onClose();
          onOpenScratchpad();
        },
      },
      {
        id: "act-toolbox",
        group: "快捷操作",
        title: "常用百宝箱：时间戳 / SQL 拼接 / JSON / 工作日推算",
        subtitle: "日常开发高频工具：时间戳互转、单号去重 SQL IN、大写金额",
        keywords: "tools toolbox timestamp sql json uuid base64 工具箱 时间戳 拼接 大写金额",
        icon: Wrench,
        action: () => {
          onClose();
          navigate("/tools");
        },
      },
      {
        id: "act-focus-studio",
        group: "快捷操作",
        title: "打开番茄专注工作室（白噪音 + 统计 + 补记）",
        subtitle: "圆形番茄表盘、任务绑定、WebAudio 白噪音与 7 日投入趋势",
        keywords: "focus pomodoro studio noise 专注 番茄 工作室 白噪音",
        icon: Timer,
        action: () => {
          onClose();
          navigate("/focus");
        },
      },
      {
        id: "act-timeline",
        group: "快捷操作",
        title: "查看统一每日时间轴与自动复盘",
        subtitle: "聚合番茄专注、时间块、待办、习惯与简记，一键生成工作日报",
        keywords: "timeline daily review report 时间轴 每日复盘 日报 时间配比",
        icon: CalendarClock,
        action: () => {
          onClose();
          navigate("/today?tab=timeline");
        },
      },
      {
        id: "act-focus",
        group: "快捷操作",
        title: "开始 25 分钟深度专注番茄钟",
        subtitle: "顶部实时计时并在结束后响铃提示",
        keywords: "focus pomodoro 专注 番茄钟 计时",
        icon: Play,
        action: () => {
          startFocus(null, "深度专注时间", 25);
          onClose();
          toast.success("已开启 25 分钟深度专注 🍅");
        },
      },
      ...(isPluginEnabled(activeWorkspace, PLUGIN_CONNECTORS)
        ? [
            {
              id: "act-connectors",
              group: "快捷操作",
              title: "跨公司通用连接器（飞书/钉钉/GitLab/GitHub/Jira/ERP）",
              subtitle: "零代码 HTTP + JSONPath 提取转待办，支持一键推送今日工作日报",
              keywords: "connector webhook feishu dingtalk gitlab github jira erp 连接器 飞书 钉钉",
              icon: Plug,
              action: () => {
                onClose();
                navigate("/connectors");
              },
            },
          ]
        : []),
      {
        id: "act-workspaces",
        group: "快捷操作",
        title: "切换工作空间 / 插拔式插件中心",
        subtitle: "纯个人生活模式、通用职场、公司配置包 (.lwpack.json) 导出与导入",
        keywords: "workspace plugin pack company mode 工作空间 插件 公司 纯生活 模式",
        icon: Layers,
        action: () => {
          onClose();
          navigate("/workspaces");
        },
      },
      {
        id: "act-self-care",
        group: "快捷操作",
        title: "身心修整与周期保养（呼吸 / 饮水 / 护眼 / 保养台账）",
        subtitle: "4-7-8/方块呼吸引导、今日饮水打卡、护眼拉伸与物品/健康周期续期",
        keywords: "self care breathe water eye stretch maintenance 呼吸 饮水 护眼 拉伸 保养 修整",
        icon: HeartPulse,
        action: () => {
          onClose();
          navigate("/life/self-care");
        },
      },
      {
        id: "act-journal",
        group: "快捷操作",
        title: "撰写今日生活日记与复盘",
        subtitle: "支持一键导入今日已完成待办",
        keywords: "journal diary riji 日记 复盘",
        icon: BookOpen,
        action: () => {
          onClose();
          navigate("/life/journal");
        },
      },
      ...(isPluginEnabled(activeWorkspace, PLUGIN_WORK_WEEKLY)
        ? [
            {
              id: "act-weekly",
              group: "快捷操作",
              title: "一键生成本周工作周报",
              subtitle: "自动聚合离线任务台账、需求修改方案与完成待办",
              keywords: "weekly report zhoubao 周报 月报 站会",
              icon: FileText,
              action: () => {
                onClose();
                navigate("/work/weekly");
              },
            },
          ]
        : []),
      {
        id: "act-finance",
        group: "快捷操作",
        title: "记一笔收支 / 查看月度预算",
        subtitle: "个人轻记账与固定周期账单",
        keywords: "finance money budget jizhang 记账 账单 预算",
        icon: Wallet,
        action: () => {
          onClose();
          navigate("/life/finance");
        },
      },
      {
        id: "act-notes",
        group: "快捷操作",
        title: "打开便签与代码片段库",
        subtitle: "常用 SQL / Git 命令 / 测试账号一键复制",
        keywords: "notes snippet bianqian 便签 片段 复制",
        icon: StickyNote,
        action: () => {
          onClose();
          navigate("/notes");
        },
      },
      ...(isPluginEnabled(activeWorkspace, PLUGIN_ATTENDANCE)
        ? [
            {
              id: "act-attendance",
              group: "快捷操作",
              title: "刷新考勤打卡与漏打卡检查",
              subtitle: "查看年度考勤日历、保活 X-token 与发送忘打卡提醒",
              keywords: "attendance kaoqin daka 考勤 打卡 补卡 忘打卡",
              icon: RefreshCw,
              action: () => {
                onClose();
                navigate("/work/attendance");
                void refreshAttendance(undefined, undefined, false).catch((err) => {
                  toast.error(String(err));
                });
              },
            },
          ]
        : []),
      {
        id: "act-backup",
        group: "快捷操作",
        title: "前往网盘备份指定文件夹",
        subtitle: "本地同步盘与 WebDAV 直连压缩快照/增量镜像",
        keywords: "backup cloud webdav beifen 网盘 备份",
        icon: CloudUpload,
        action: () => {
          onClose();
          navigate("/backup");
        },
      },
      ...(isPluginEnabled(activeWorkspace, PLUGIN_TENCENT_DOCS)
        ? [
            {
              id: "act-tencent-docs",
              group: "快捷操作",
              title: "腾讯文档自动填报与发布 (MCP / 智能表格)",
              subtitle: "周报/需求文档一键转腾讯在线文档，任务台账写入智能表格",
              keywords: "tencent docs qq mcp smartsheet webhook 腾讯文档 智能表格 分享",
              icon: FileUp,
              action: () => {
                onClose();
                navigate("/tencent-docs");
              },
            },
          ]
        : []),
    ];

    const allPages: (PaletteItem & { path?: string })[] = [
      { id: "pg-today", path: "/today", group: "页面跳转", title: "今日工作台", keywords: "today jinri 今日", icon: CalendarCheck2, action: () => { onClose(); navigate("/today"); } },
      { id: "pg-focus", path: "/focus", group: "页面跳转", title: "番茄专注工作室", keywords: "focus pomodoro 番茄 专注 白噪音", icon: Timer, action: () => { onClose(); navigate("/focus"); } },
      { id: "pg-calendar", path: "/calendar", group: "页面跳转", title: "全景月历视图", keywords: "calendar yueli 日历 月历 节假日", icon: Calendar, action: () => { onClose(); navigate("/calendar"); } },
      { id: "pg-todos", path: "/todos", group: "页面跳转", title: "全部待办 / 收集箱 / 看板", keywords: "todos kanban inbox 待办 看板", icon: CheckSquare, action: () => { onClose(); navigate("/todos"); } },
      { id: "pg-templates", path: "/templates", group: "页面跳转", title: "排期模板管理", keywords: "templates paiqi 排期 模板", icon: CalendarClock, action: () => { onClose(); navigate("/templates"); } },
      { id: "pg-workspaces", path: "/workspaces", group: "页面跳转", title: "工作空间与插件中心", keywords: "workspace plugin company 工作空间 插件 档案", icon: Layers, action: () => { onClose(); navigate("/workspaces"); } },
      { id: "pg-connectors", path: "/connectors", group: "页面跳转", title: "跨公司通用连接器", keywords: "connector webhook feishu dingtalk jira gitlab github 连接器", icon: Plug, action: () => { onClose(); navigate("/connectors"); } },
      { id: "pg-work-ov", path: "/work/overview", group: "页面跳转", title: "工作区概览", keywords: "work overview 工作", icon: Briefcase, action: () => { onClose(); navigate("/work/overview"); } },
      { id: "pg-work-att", path: "/work/attendance", group: "页面跳转", title: "考勤打卡与忘打卡提醒", keywords: "work attendance kaoqin daka 考勤 打卡 补卡", icon: Fingerprint, action: () => { onClose(); navigate("/work/attendance"); } },
      { id: "pg-work-rep", path: "/work/report", group: "页面跳转", title: "工时填报与检查", keywords: "work report gongshi 工时 填报 检查", icon: Briefcase, action: () => { onClose(); navigate("/work/report"); } },
      { id: "pg-work-flow", path: "/work/flow", group: "页面跳转", title: "任务流转与检查单", keywords: "work flow checklist 流转 检查单", icon: Briefcase, action: () => { onClose(); navigate("/work/flow"); } },
      { id: "pg-work-mr", path: "/work/mr", group: "页面跳转", title: "批量提交 MR / 审批合并", keywords: "work mr merge 合并", icon: Briefcase, action: () => { onClose(); navigate("/work/mr"); } },
      { id: "pg-work-br", path: "/work/branch", group: "页面跳转", title: "批量创建代码分支", keywords: "work branch 分支", icon: Briefcase, action: () => { onClose(); navigate("/work/branch"); } },
      { id: "pg-work-miss", path: "/work/miss", group: "页面跳转", title: "个人与团队缺报提醒", keywords: "work miss 缺报", icon: Briefcase, action: () => { onClose(); navigate("/work/miss"); } },
      { id: "pg-work-team", path: "/work/team", group: "页面跳转", title: "团队工作量统计", keywords: "work team 团队", icon: Briefcase, action: () => { onClose(); navigate("/work/team"); } },
      { id: "pg-ledger", path: "/work/ledger", group: "页面跳转", title: "离线任务台账", keywords: "work ledger taizhang 台账", icon: FolderArchive, action: () => { onClose(); navigate("/work/ledger"); } },
      { id: "pg-policy-preview", path: "/work/policy-preview", group: "页面跳转", title: "保函/保单预览（接口调试 & PDF 预览）", keywords: "policy guarantee pdf preview 保函 保单 预览", icon: FileSearch, action: () => { onClose(); navigate("/work/policy-preview"); } },
      { id: "pg-policy-pipeline", path: "/work/policy-pipeline", group: "页面跳转", title: "一键出单流水线（清缓存 + 预览保单）", keywords: "policy pipeline chudan cache 出单 流水线 缓存", icon: Zap, action: () => { onClose(); navigate("/work/policy-pipeline"); } },
      { id: "pg-life-ov", path: "/life/overview", group: "页面跳转", title: "生活概览与习惯打卡", keywords: "life habits countdowns 生活 习惯 倒数日", icon: Heart, action: () => { onClose(); navigate("/life/overview"); } },
      { id: "pg-life-care", path: "/life/self-care", group: "页面跳转", title: "身心修整与周期保养", keywords: "self care breathe water maintenance 呼吸 饮水 保养 修整", icon: HeartPulse, action: () => { onClose(); navigate("/life/self-care"); } },
      { id: "pg-api-cfg", path: "/api-config", group: "页面跳转", title: "接口配置与参数规则（修改 IP / 路径 / 参数即时生效）", keywords: "api ip port url config rules 接口 配置 规则 端口 参数", icon: SlidersHorizontal, action: () => { onClose(); navigate("/api-config"); } },
      { id: "pg-settings", path: "/settings", group: "页面跳转", title: "系统设置与本地目录", keywords: "settings shezhi 设置 企微 配置", icon: Settings, action: () => { onClose(); navigate("/settings"); } },
    ];
    const pages: PaletteItem[] = allPages.filter((p) => {
      if (!p.path) return true;
      const owner = getPluginForPath(p.path);
      return !owner || isPluginEnabled(activeWorkspace, owner.id);
    });

    const matchedNotes: PaletteItem[] = notes
      .filter((n) =>
        !q
          ? n.pinned
          : n.title.toLowerCase().includes(q) ||
            n.content.toLowerCase().includes(q) ||
            n.tags.some((t) => t.toLowerCase().includes(q)),
      )
      .slice(0, 6)
      .map((n) => ({
        id: `note-${n.id}`,
        group: "便签片段（回车直接复制内容）",
        title: n.title,
        subtitle: n.content.split("\n")[0]?.slice(0, 60) || "",
        keywords: `${n.title} ${n.content} ${n.tags.join(" ")}`,
        icon: Copy,
        badge: n.kind === "snippet" ? n.language : "便签",
        action: async () => {
          try {
            await navigator.clipboard.writeText(n.content);
            await incrementNoteCopy(n.id).catch(() => {});
            toast.success(`已复制片段「${n.title}」`);
          } catch {
            navigate(q ? `/notes?q=${encodeURIComponent(q)}` : "/notes");
          }
          onClose();
        },
      }));

    const matchedTasks: PaletteItem[] = q
      ? tasks
          .filter((t) => {
            const branchHit =
              t.branch.toLowerCase().includes(q) ||
              (t.branches?.some((b) => b.branch.toLowerCase().includes(q)) ?? false);
            const repoHit = t.repos.some((r) => r.toLowerCase().includes(q));
            return (
              t.code.toLowerCase().includes(q) ||
              t.name.toLowerCase().includes(q) ||
              t.sprint.toLowerCase().includes(q) ||
              branchHit ||
              repoHit
            );
          })
          .slice(0, 6)
          .map((t) => {
            const branchList = [
              t.branch,
              ...(t.branches?.map((b) => b.branch) ?? []),
            ].filter(Boolean);
            const primaryBranch = t.branches?.[0]?.branch || t.branch;
            return {
              id: `task-${t.code}`,
              group: "离线任务台账（打开需求描述.md）",
              title: `${t.code} · ${t.name}`,
              subtitle: `${t.status}${primaryBranch ? ` · 分支 ${primaryBranch}` : ""}${
                t.planTestDate ? ` · 提测 ${t.planTestDate}` : ""
              }`,
              keywords: `${t.code} ${t.name} ${t.sprint} ${branchList.join(" ")} ${t.repos.join(" ")}`,
              icon: FolderArchive,
              badge: t.status,
              action: () => {
                onClose();
                navigate(`/work/task/${encodeURIComponent(t.code)}`);
              },
            };
          })
      : [];

    const matchedTodos: PaletteItem[] = q
      ? todos
          .filter(
            (td) =>
              td.title.toLowerCase().includes(q) ||
              td.tags.some((t) => t.toLowerCase().includes(q)),
          )
          .slice(0, 6)
          .map((td) => ({
            id: `todo-${td.id}`,
            group: "待办事项",
            title: td.title,
            subtitle: `${td.date || "收集箱"}${td.done ? " · 已完成" : ""}`,
            keywords: `${td.title} ${td.tags.join(" ")}`,
            icon: CheckSquare,
            badge: td.done ? "已完成" : `P${td.priority}`,
            action: () => {
              onClose();
              navigate(q ? `/todos?q=${encodeURIComponent(q)}` : "/todos");
            },
          }))
      : [];

    const matchedProjects: PaletteItem[] = q
      ? projects
          .filter((p) => p.name.toLowerCase().includes(q))
          .slice(0, 5)
          .map((p) => ({
            id: `proj-${p.id}`,
            group: "项目文件夹",
            title: p.name,
            subtitle: `${p.kind === "life" ? "生活区" : "工作区"} · ${p.folderName || "根目录"}`,
            keywords: `${p.name} ${p.folderName}`,
            icon: Folder,
            action: () => {
              onClose();
              navigate(`/project/${encodeURIComponent(p.id)}`);
            },
          }))
      : [];

    const baseList = [...actions, ...pages];
    const filteredBase = !q
      ? actions
      : baseList.filter(
          (it) =>
            it.title.toLowerCase().includes(q) ||
            (it.subtitle || "").toLowerCase().includes(q) ||
            it.keywords.toLowerCase().includes(q),
        );

    return [...filteredBase, ...matchedProjects, ...matchedNotes, ...matchedTasks, ...matchedTodos].slice(0, 18);
  }, [
    open,
    query,
    projects,
    tasks,
    todos,
    notes,
    activeWorkspace,
    onClose,
    onOpenQuickCapture,
    onOpenScratchpad,
    refreshAttendance,
    startFocus,
    navigate,
    incrementNoteCopy,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (items.length === 0 ? 0 : (prev + 1) % items.length));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        items.length === 0 ? 0 : (prev - 1 + items.length) % items.length,
      );
      return;
    }
    if (e.key === "Enter" && items[activeIndex]) {
      e.preventDefault();
      void items[activeIndex].action();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-20 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl"
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-gray-100 px-4 py-3">
          <Command className="h-4 w-4 text-blue-600" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="输入命令、页面名称、任务号、待办或便签片段关键词..."
            className="min-w-0 flex-1 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none"
          />
          <span className="rounded border border-gray-200 px-1.5 py-0.5 font-mono text-[10px] text-gray-400">
            ESC
          </span>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-gray-400">
              未找到匹配的命令、页面或记录
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIndex;
              const prevGroup = idx > 0 ? items[idx - 1].group : "";
              return (
                <div key={item.id}>
                  {item.group !== prevGroup && (
                    <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-wider text-gray-400 uppercase">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => void item.action()}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition ${
                      active ? "bg-blue-50 text-blue-900" : "text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? "text-blue-600" : "text-gray-400"
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{item.title}</div>
                        {item.subtitle && (
                          <div className="truncate text-[11px] text-gray-400">
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                    </div>
                    {item.badge && (
                      <span className="shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-gray-500 ring-1 ring-gray-200">
                        {item.badge}
                      </span>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-gray-100 bg-gray-50 px-4 py-2 text-[11px] text-gray-400">
          <span>↑↓ 选择 · Enter 执行</span>
          <span>Ctrl+K 全局呼出 · Alt+N 极速记待办</span>
        </div>
      </div>
    </div>
  );
}
