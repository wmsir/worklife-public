import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Copy, Download, RefreshCw } from "lucide-react";
import { copyToClipboard, downloadTextFile, toCaseVariants } from "./helpers";

/* ==================== 25. 文本代码差异对比 (Diff) ==================== */
interface DiffLine {
  type: "same" | "add" | "del";
  text: string;
}

function computeLineDiff(left: string, right: string): DiffLine[] {
  const a = left.replace(/\r\n/g, "\n").split("\n");
  const b = right.replace(/\r\n/g, "\n").split("\n");
  const m = a.length;
  const n = b.length;
  if (m * n > 250_000) {
    const out: DiffLine[] = [];
    const max = Math.max(m, n);
    for (let i = 0; i < max; i += 1) {
      if (a[i] === b[i]) out.push({ type: "same", text: a[i] ?? "" });
      else {
        if (i < m) out.push({ type: "del", text: a[i] });
        if (i < n) out.push({ type: "add", text: b[i] });
      }
    }
    return out;
  }
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ type: "same", text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: "del", text: a[i] });
      i += 1;
    } else {
      out.push({ type: "add", text: b[j] });
      j += 1;
    }
  }
  while (i < m) out.push({ type: "del", text: a[i++] });
  while (j < n) out.push({ type: "add", text: b[j++] });
  return out;
}

function TextDiffTool() {
  const [left, setLeft] = useState("host: 127.0.0.1\nport: 8080\ndebug: true\nregion: cn-north");
  const [right, setRight] = useState("host: 0.0.0.0\nport: 8080\ndebug: false\nregion: cn-north\ntimeout: 30s");

  const lines = useMemo(() => computeLineDiff(left, right), [left, right]);
  const added = lines.filter((l) => l.type === "add").length;
  const removed = lines.filter((l) => l.type === "del").length;

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="block">
          <span className="font-medium text-slate-600">原始文本 A</span>
          <textarea rows={8} value={left} onChange={(e) => setLeft(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 font-mono text-xs" />
        </label>
        <label className="block">
          <span className="font-medium text-slate-600">目标文本 B</span>
          <textarea rows={8} value={right} onChange={(e) => setRight(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 font-mono text-xs" />
        </label>
      </div>
      <div className="flex items-center gap-3 text-[11px]">
        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-700">+{added} 新增</span>
        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-semibold text-rose-700">-{removed} 删除</span>
      </div>
      <div className="max-h-72 overflow-auto rounded-xl border border-slate-200 bg-white font-mono text-xs">
        {lines.map((l, idx) => (
          <div
            key={idx}
            className={`px-3 py-1 ${
              l.type === "add"
                ? "bg-emerald-50 text-emerald-900"
                : l.type === "del"
                  ? "bg-rose-50 text-rose-900 line-through"
                  : "text-slate-700"
            }`}
          >
            <span className="mr-2 inline-block w-3 font-bold">
              {l.type === "add" ? "+" : l.type === "del" ? "-" : " "}
            </span>
            <span>{l.text || " "}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== 26. 文本清洗与批处理 ==================== */
function TextCleanerTool() {
  const [text, setText] = useState("  apple  \n\nbanana\napple\n  cherry \nbanana");
  const [prefix, setPrefix] = useState("");
  const [suffix, setSuffix] = useState("");

  const apply = (fn: (lines: string[]) => string[]) => {
    setText(fn(text.replace(/\r\n/g, "\n").split("\n")).join("\n"));
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => apply((ls) => ls.map((l) => l.trim()))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:bg-slate-50">去首尾空格</button>
        <button type="button" onClick={() => apply((ls) => ls.filter((l) => l.trim() !== ""))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:bg-slate-50">去空行</button>
        <button type="button" onClick={() => apply((ls) => Array.from(new Set(ls)))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:bg-slate-50">按行去重</button>
        <button type="button" onClick={() => apply((ls) => [...ls].sort((a, b) => a.localeCompare(b, "zh-CN")))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:bg-slate-50">A→Z 排序</button>
        <button type="button" onClick={() => apply((ls) => ls.map((l) => l.toUpperCase()))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:bg-slate-50">全大写</button>
        <button type="button" onClick={() => apply((ls) => ls.map((l) => l.toLowerCase()))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:bg-slate-50">全小写</button>
        <button type="button" onClick={() => apply((ls) => ls.map((l, i) => `${i + 1}. ${l}`))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:bg-slate-50">添加行号</button>
        <button type="button" onClick={() => void copyToClipboard(text, "清洗后文本")} className="ml-auto rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">复制结果</button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="批量前缀" className="w-36 rounded-lg border border-slate-200 px-2.5 py-1 font-mono" />
        <input value={suffix} onChange={(e) => setSuffix(e.target.value)} placeholder="批量后缀" className="w-36 rounded-lg border border-slate-200 px-2.5 py-1 font-mono" />
        <button type="button" onClick={() => apply((ls) => ls.map((l) => `${prefix}${l}${suffix}`))} className="rounded-lg bg-slate-800 px-3 py-1 text-white">应用前后缀</button>
      </div>
      <textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
    </div>
  );
}

/* ==================== 27. 正则表达式测试工作室 ==================== */
function RegexTesterTool() {
  const [pattern, setPattern] = useState("(\\d{4})-(\\d{2})-(\\d{2})");
  const [flags, setFlags] = useState("g");
  const [sample, setSample] = useState("发布日期：2026-12-18，下次迭代：2027-01-05，截止：2027-02-10");
  const [replaceWith, setReplaceWith] = useState("$1/$2/$3");

  const res = useMemo(() => {
    try {
      const safeFlags = flags.includes("g") ? flags : `${flags}g`;
      const re = new RegExp(pattern, safeFlags);
      const matches = Array.from(sample.matchAll(re)).slice(0, 200);
      const replaced = sample.replace(new RegExp(pattern, flags), replaceWith);
      return { ok: true as const, matches, replaced };
    } catch (e) {
      return { ok: false as const, error: String(e) };
    }
  }, [pattern, flags, sample, replaceWith]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-2">
        <input value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder="正则表达式" className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs" />
        <input value={flags} onChange={(e) => setFlags(e.target.value)} placeholder="flags: gim" className="w-24 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs" />
        <input value={replaceWith} onChange={(e) => setReplaceWith(e.target.value)} placeholder="替换模板" className="w-40 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs" />
      </div>
      <textarea rows={5} value={sample} onChange={(e) => setSample(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
      {res.ok ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="mb-2 font-semibold text-slate-700">命中结果（{res.matches.length} 处）</div>
            <div className="max-h-48 space-y-1.5 overflow-auto font-mono text-[11px]">
              {res.matches.map((m, idx) => (
                <div key={idx} className="rounded-lg bg-blue-50/70 px-2.5 py-1.5">
                  <div className="font-semibold text-blue-900">#{idx + 1}: {m[0]}</div>
                  {m.length > 1 && (
                    <div className="text-[10px] text-slate-500">
                      分组：{m.slice(1).map((g, gi) => `$${gi + 1}=${g ?? ""}`).join(" · ")}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-950 p-3 text-emerald-300">
            <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
              <span>替换结果预览</span>
              <button type="button" onClick={() => void copyToClipboard(res.replaced, "替换结果")} className="text-sky-400 hover:underline">复制</button>
            </div>
            <pre className="whitespace-pre-wrap font-mono text-xs">{res.replaced}</pre>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{res.error}</div>
      )}
    </div>
  );
}

/* ==================== 28. URL 链接与参数解析 ==================== */
function UrlParamsInspectorTool() {
  const [urlStr, setUrlStr] = useState("https://fwpt.cn/tools?category=data&lang=zh-CN&page=1#top");

  const parsed = useMemo(() => {
    try {
      const u = new URL(urlStr.trim());
      return { ok: true as const, u, params: Array.from(u.searchParams.entries()) };
    } catch {
      return { ok: false as const };
    }
  }, [urlStr]);

  const updateParam = (idx: number, key: string, val: string) => {
    if (!parsed.ok) return;
    const u = new URL(parsed.u.toString());
    const next = [...parsed.params];
    next[idx] = [key, val];
    u.search = "";
    next.forEach(([k, v]) => {
      if (k) u.searchParams.append(k, v);
    });
    setUrlStr(u.toString());
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex gap-2">
        <input value={urlStr} onChange={(e) => setUrlStr(e.target.value)} className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs" />
        <button type="button" onClick={() => void copyToClipboard(urlStr, "URL")} className="rounded-xl bg-blue-600 px-3 py-2 font-medium text-white">复制 URL</button>
      </div>
      {parsed.ok ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["协议 Protocol", parsed.u.protocol],
              ["主机 Host", parsed.u.host],
              ["路径 Pathname", parsed.u.pathname],
              ["锚点 Hash", parsed.u.hash || "(无)"],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-slate-200 bg-white p-2.5">
                <div className="text-[10px] text-slate-400">{k}</div>
                <div className="mt-0.5 truncate font-mono font-semibold text-slate-800">{v}</div>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
            <div className="flex items-center justify-between font-semibold text-slate-700">
              <span>Query 参数（实时编辑即时同步上方 URL）</span>
              <button
                type="button"
                onClick={() => {
                  const u = new URL(parsed.u.toString());
                  u.searchParams.append("key", "value");
                  setUrlStr(u.toString());
                }}
                className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] hover:bg-slate-200"
              >
                + 新增参数
              </button>
            </div>
            {parsed.params.map(([k, v], i) => (
              <div key={i} className="flex gap-2">
                <input value={k} onChange={(e) => updateParam(i, e.target.value, v)} className="w-1/3 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono" />
                <input value={v} onChange={(e) => updateParam(i, k, e.target.value)} className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono" />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">请输入包含 http:// 或 https:// 的完整 URL</div>
      )}
    </div>
  );
}

/* ==================== 29. Markdown 实时双向编辑器 ==================== */
function simpleMdToHtml(md: string): string {
  return md
    .replace(/^### (.*)$/gm, "<h3>$1</h3>")
    .replace(/^## (.*)$/gm, "<h2>$1</h2>")
    .replace(/^# (.*)$/gm, "<h1>$1</h1>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/^- (.*)$/gm, "<li>$1</li>")
    .replace(/\n\n/g, "</p><p>");
}

function MarkdownPreviewTool() {
  const [md, setMd] = useState("# LifeWork Markdown 工作台\n\n- [x] 支持 **GFM 表格** 与任务清单\n- [x] 实时双栏预览与导出\n\n| 模块 | 数量 |\n| --- | --- |\n| FWPT 工具 | 71 款 |\n| 职业专属套件 | 21 款 |\n");

  return (
    <div className="space-y-3 text-xs">
      <div className="flex gap-2">
        <button type="button" onClick={() => void copyToClipboard(md, "Markdown 原文")} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-50">复制 Markdown</button>
        <button type="button" onClick={() => void copyToClipboard(simpleMdToHtml(md), "HTML 代码")} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-50">复制 HTML</button>
        <button type="button" onClick={() => downloadTextFile(md, "document.md", "text/markdown")} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">
          <Download className="h-3.5 w-3.5" />
          <span>导出 .md</span>
        </button>
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <textarea rows={14} value={md} onChange={(e) => setMd(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        <div className="prose prose-sm max-h-[340px] max-w-none overflow-auto rounded-xl border border-slate-200 bg-white p-4">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{md}</ReactMarkdown>
        </div>
      </div>
    </div>
  );
}

/* ==================== 30. 变量命名法互转器 ==================== */
function CaseNamingConverterTool() {
  const [input, setInput] = useState("user_order_status\ncreateTimeStamp\nmax-retry-count");
  const [target, setTarget] = useState<"camelCase" | "PascalCase" | "snake_case" | "kebab-case" | "CONSTANT_CASE">("camelCase");

  const output = useMemo(
    () =>
      input
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((line) => (line.trim() ? toCaseVariants(line)[target] : ""))
        .join("\n"),
    [input, target],
  );

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-1.5">
        {(["camelCase", "PascalCase", "snake_case", "kebab-case", "CONSTANT_CASE"] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTarget(t)} className={`rounded-lg px-3 py-1.5 font-mono font-medium ${target === t ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
            {t}
          </button>
        ))}
        <button type="button" onClick={() => void copyToClipboard(output, "批量命名结果")} className="ml-auto rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">复制结果</button>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea rows={10} value={input} onChange={(e) => setInput(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        <textarea readOnly rows={10} value={output} className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300" />
      </div>
    </div>
  );
}

/* ==================== 31. 字数统计与排版分析器 ==================== */
function WordCounterStatsTool() {
  const [text, setText] = useState("LifeWork Studio 是一款跨行业插拔式桌面工作台。支持 71 款纯本地离线工具，零敏感数据上传！\nEnglish words are also counted accurately: 12345.");

  const stats = useMemo(() => {
    const cjk = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length;
    const enWords = (text.match(/[a-zA-Z]+(?:'[a-zA-Z]+)?/g) ?? []).length;
    const digits = (text.match(/\d/g) ?? []).length;
    const lines = text ? text.replace(/\r\n/g, "\n").split("\n").length : 0;
    const nonSpace = text.replace(/\s/g, "").length;
    const totalChars = text.length;
    const readMins = Math.max(1, Math.ceil((cjk + enWords) / 350));
    const speakMins = Math.max(1, Math.ceil((cjk + enWords) / 200));
    return { cjk, enWords, digits, lines, nonSpace, totalChars, readMins, speakMins };
  }, [text]);

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          ["总字符（含空格）", `${stats.totalChars}`],
          ["中文字数", `${stats.cjk}`],
          ["英文单词", `${stats.enWords}`],
          ["非空字符 / 行数", `${stats.nonSpace} / ${stats.lines} 行`],
          ["数字字符", `${stats.digits}`],
          ["默读预计耗时", `约 ${stats.readMins} 分钟`],
          ["演讲朗读耗时", `约 ${stats.speakMins} 分钟`],
          ["UTF-8 大小", `${new TextEncoder().encode(text).length} B`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="text-[10px] text-slate-400">{k}</div>
            <div className="mt-1 font-mono text-sm font-bold text-slate-900">{v}</div>
          </div>
        ))}
      </div>
      <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder="粘贴文章、稿件或演讲词..." className="w-full rounded-xl border border-slate-200 p-3 text-xs leading-relaxed" />
    </div>
  );
}

/* ==================== 32. Lorem Ipsum 假文与中文占位符 ==================== */
const ZH_SENTENCES = [
  "在信息快速迭代的时代，清晰的结构与克制的留白往往比繁复的装饰更能传递核心价值。",
  "通过模块化拆解与本地优先的数据架构，团队可以在保障隐私安全的同时大幅提升日常协作效率。",
  "好的工具应当安静地融入工作节奏，在需要时即刻响应，在专注时绝不打扰。",
  "无论是财务对账、课堂排座还是视觉排版，统一的工作台都能帮助人们更快抵达结果。",
];
const EN_SENTENCES = [
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.",
  "Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
  "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.",
  "Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
];

function LoremIpsumTool() {
  const [lang, setLang] = useState<"zh" | "en">("zh");
  const [paras, setParas] = useState(3);
  const [sentencesPerPara, setSentencesPerPara] = useState(3);

  const output = useMemo(() => {
    const pool = lang === "zh" ? ZH_SENTENCES : EN_SENTENCES;
    return Array.from({ length: Math.max(1, Math.min(20, paras)) }, (_, p) =>
      Array.from({ length: Math.max(1, Math.min(10, sentencesPerPara)) }, (__, s) => pool[(p + s) % pool.length]).join(lang === "zh" ? "" : " "),
    ).join("\n\n");
  }, [lang, paras, sentencesPerPara]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setLang("zh")} className={`rounded-lg px-3 py-1.5 font-medium ${lang === "zh" ? "bg-blue-600 text-white" : "border border-slate-200 bg-white"}`}>中文排版占位符</button>
        <button type="button" onClick={() => setLang("en")} className={`rounded-lg px-3 py-1.5 font-medium ${lang === "en" ? "bg-blue-600 text-white" : "border border-slate-200 bg-white"}`}>英文 Lorem Ipsum</button>
        <label className="inline-flex items-center gap-1">
          <span>段数</span>
          <input type="number" min={1} max={20} value={paras} onChange={(e) => setParas(Number(e.target.value) || 3)} className="w-16 rounded-lg border border-slate-200 px-2 py-1 font-mono" />
        </label>
        <label className="inline-flex items-center gap-1">
          <span>每段句数</span>
          <input type="number" min={1} max={10} value={sentencesPerPara} onChange={(e) => setSentencesPerPara(Number(e.target.value) || 3)} className="w-16 rounded-lg border border-slate-200 px-2 py-1 font-mono" />
        </label>
        <button type="button" onClick={() => void copyToClipboard(output, "占位文本")} className="ml-auto rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">复制文本</button>
      </div>
      <textarea readOnly rows={10} value={output} className="w-full rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-700" />
    </div>
  );
}

/* ==================== 33. CSS 渐变与微质感阴影生成器 ==================== */
function CssGradientShadowTool() {
  const [angle, setAngle] = useState(135);
  const [c1, setC1] = useState("#2563eb");
  const [c2, setC2] = useState("#7c3aed");
  const [yOffset, setYOffset] = useState(14);
  const [blur, setBlur] = useState(32);
  const [shadowOpacity, setShadowOpacity] = useState(0.22);

  const gradCss = `linear-gradient(${angle}deg, ${c1} 0%, ${c2} 100%)`;
  const shadowCss = `0 ${yOffset}px ${blur}px -6px rgba(15, 23, 42, ${shadowOpacity}), 0 4px 12px -2px rgba(15, 23, 42, ${(shadowOpacity * 0.45).toFixed(2)})`;
  const fullCss = `background: ${gradCss};\nbox-shadow: ${shadowCss};\nborder-radius: 20px;`;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span>起始色</span>
            <input type="color" value={c1} onChange={(e) => setC1(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white p-0.5" />
          </label>
          <label className="block">
            <span>结束色</span>
            <input type="color" value={c2} onChange={(e) => setC2(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white p-0.5" />
          </label>
        </div>
        <label className="block">
          <span>渐变角度：{angle}°</span>
          <input type="range" min={0} max={360} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="w-full" />
        </label>
        <label className="block">
          <span>阴影纵向偏移：{yOffset}px</span>
          <input type="range" min={0} max={48} value={yOffset} onChange={(e) => setYOffset(Number(e.target.value))} className="w-full" />
        </label>
        <label className="block">
          <span>阴影模糊半径：{blur}px</span>
          <input type="range" min={4} max={80} value={blur} onChange={(e) => setBlur(Number(e.target.value))} className="w-full" />
        </label>
        <label className="block">
          <span>阴影浓度：{Math.round(shadowOpacity * 100)}%</span>
          <input type="range" min={0.04} max={0.5} step={0.02} value={shadowOpacity} onChange={(e) => setShadowOpacity(Number(e.target.value))} className="w-full" />
        </label>
      </div>
      <div className="space-y-3">
        <div className="flex h-48 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-6">
          <div className="flex h-28 w-56 items-center justify-center rounded-2xl text-sm font-bold text-white" style={{ background: gradCss, boxShadow: shadowCss }}>
            Live Preview Card
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-950 p-3 text-emerald-300">
          <div className="mb-1.5 flex justify-between text-[10px] text-slate-400">
            <span>CSS 代码</span>
            <button type="button" onClick={() => void copyToClipboard(fullCss, "CSS 代码")} className="text-sky-400 hover:underline">复制</button>
          </div>
          <pre className="whitespace-pre-wrap font-mono text-xs">{fullCss}</pre>
        </div>
      </div>
    </div>
  );
}

/* ==================== 34. HTML 与 Markdown 双向转换 ==================== */
function htmlToMd(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inner = Array.from(el.childNodes).map(walk).join("");
    if (tag === "h1") return `\n# ${inner.trim()}\n\n`;
    if (tag === "h2") return `\n## ${inner.trim()}\n\n`;
    if (tag === "h3") return `\n### ${inner.trim()}\n\n`;
    if (tag === "strong" || tag === "b") return `**${inner}**`;
    if (tag === "em" || tag === "i") return `*${inner}*`;
    if (tag === "code") return `\`${inner}\``;
    if (tag === "a") return `[${inner}](${el.getAttribute("href") ?? ""})`;
    if (tag === "li") return `- ${inner.trim()}\n`;
    if (tag === "br") return "\n";
    if (tag === "p" || tag === "div") return `${inner.trim()}\n\n`;
    return inner;
  };
  return walk(doc.body).replace(/\n{3,}/g, "\n\n").trim();
}

function HtmlMarkdownTool() {
  const [mode, setMode] = useState<"h2m" | "m2h">("h2m");
  const [input, setInput] = useState('<h2>发布公告</h2><p>欢迎使用 <strong>LifeWork</strong>，访问 <a href="https://fwpt.cn">FWPT</a>。</p><ul><li>本地优先</li><li>零数据上传</li></ul>');

  const output = useMemo(() => (mode === "h2m" ? htmlToMd(input) : simpleMdToHtml(input)), [input, mode]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex gap-2">
        <button type="button" onClick={() => setMode("h2m")} className={`rounded-lg px-3 py-1.5 font-medium ${mode === "h2m" ? "bg-blue-600 text-white" : "border border-slate-200 bg-white"}`}>HTML → Markdown</button>
        <button type="button" onClick={() => setMode("m2h")} className={`rounded-lg px-3 py-1.5 font-medium ${mode === "m2h" ? "bg-blue-600 text-white" : "border border-slate-200 bg-white"}`}>Markdown → HTML</button>
        <button type="button" onClick={() => void copyToClipboard(output, "转换结果")} className="ml-auto rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">复制输出</button>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea rows={11} value={input} onChange={(e) => setInput(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        <textarea readOnly rows={11} value={output} className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300" />
      </div>
    </div>
  );
}

/* ==================== 35. 常用正则表达式大全 ==================== */
const REGEX_LIBRARY = [
  { name: "中国大陆手机号", re: "1[3-9]\\d{9}", sample: "13800138000" },
  { name: "电子邮箱 Email", re: "[\\w.+-]+@[\\w-]+\\.[\\w.-]+", sample: "admin@fwpt.cn" },
  { name: "18位身份证号", re: "[1-9]\\d{5}(?:19|20)\\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\\d|3[01])\\d{3}[\\dXx]", sample: "11010119900101123X" },
  { name: "统一社会信用代码/税号", re: "[0-9A-HJ-NPQRTUWXY]{2}\\d{6}[0-9A-HJ-NPQRTUWXY]{10}", sample: "91110000100000001A" },
  { name: "IPv4 地址", re: "\\b(?:(?:25[0-5]|2[0-4]\\d|[01]?\\d\\d?)\\.){3}(?:25[0-5]|2[0-4]\\d|[01]?\\d\\d?)\\b", sample: "192.168.1.10" },
  { name: "HTTP/HTTPS 链接", re: "https?:\\/\\/[^\\s\"'<>]+", sample: "https://fwpt.cn/tools" },
  { name: "日期 YYYY-MM-DD", re: "\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])", sample: "2026-12-19" },
  { name: "金额（最多两位小数）", re: "(?:0|[1-9]\\d*)(?:\\.\\d{1,2})?", sample: "12345.67" },
  { name: "中文汉字", re: "[\\u4e00-\\u9fa5]+", sample: "百宝箱工具" },
  { name: "强密码（大小写+数字8位+）", re: "(?=.*[a-z])(?=.*[A-Z])(?=.*\\d).{8,}", sample: "Pass2026!" },
  { name: "中国车牌号", re: "[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼][A-Z][A-HJ-NP-Z0-9]{4,5}[A-HJ-NP-Z0-9挂学警港澳]", sample: "京A88888" },
  { name: "HEX 颜色代码", re: "#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\\b", sample: "#2563eb" },
];

function RegexCheatsheetTool() {
  const [kw, setKw] = useState("");
  const [activeRe, setActiveRe] = useState(REGEX_LIBRARY[0].re);
  const [testText, setTestText] = useState("联系邮箱 admin@fwpt.cn，手机 13800138000 / 18612345678，服务器 10.0.0.12");

  const hits = useMemo(() => {
    try {
      return Array.from(testText.matchAll(new RegExp(activeRe, "g"))).map((m) => m[0]);
    } catch {
      return [];
    }
  }, [activeRe, testText]);

  const list = REGEX_LIBRARY.filter((x) => !kw.trim() || `${x.name} ${x.re}`.toLowerCase().includes(kw.toLowerCase()));

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="space-y-2">
          <input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="搜索常用正则..." className="w-full rounded-xl border border-slate-200 px-3 py-2" />
          <div className="max-h-72 space-y-1.5 overflow-auto">
            {list.map((item) => (
              <div key={item.name} className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${activeRe === item.re ? "border-blue-400 bg-blue-50/60" : "border-slate-200 bg-white"}`}>
                <button type="button" onClick={() => setActiveRe(item.re)} className="min-w-0 flex-1 text-left">
                  <div className="font-semibold text-slate-800">{item.name}</div>
                  <div className="truncate font-mono text-[11px] text-slate-500">{item.re}</div>
                </button>
                <button type="button" onClick={() => void copyToClipboard(item.re, item.name)} className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] hover:bg-slate-50">复制</button>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
          <div className="font-semibold text-slate-700">即点即测提取器</div>
          <input value={activeRe} onChange={(e) => setActiveRe(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono" />
          <textarea rows={5} value={testText} onChange={(e) => setTestText(e.target.value)} className="w-full rounded-lg border border-slate-200 p-2.5 font-mono" />
          <div className="text-[11px] font-medium text-emerald-700">提取命中（{hits.length} 条）：{hits.join(" ， ") || "暂无命中"}</div>
        </div>
      </div>
    </div>
  );
}

/* ==================== 36. 列表排序乱序与去重 ==================== */
function ListSortDedupeTool() {
  const [text, setText] = useState("第10项\n第2项\n第1项\n第2项\napple\nApple\nbanana");
  const apply = (fn: (ls: string[]) => string[]) =>
    setText(fn(text.replace(/\r\n/g, "\n").split("\n").filter((x) => x.trim() !== "")).join("\n"));

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => apply((l) => [...l].sort((a, b) => a.localeCompare(b, "zh-CN", { numeric: true })))} className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-white">自然升序</button>
        <button type="button" onClick={() => apply((l) => [...l].sort((a, b) => b.localeCompare(a, "zh-CN", { numeric: true })))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">自然降序</button>
        <button type="button" onClick={() => apply((l) => [...l].sort((a, b) => a.length - b.length))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">按长度排序</button>
        <button
          type="button"
          onClick={() =>
            apply((l) => {
              const arr = [...l];
              for (let i = arr.length - 1; i > 0; i -= 1) {
                const j = Math.floor(Math.random() * (i + 1));
                [arr[i], arr[j]] = [arr[j], arr[i]];
              }
              return arr;
            })
          }
          className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-800"
        >
          <RefreshCw className="h-3 w-3" />
          <span>随机洗牌</span>
        </button>
        <button type="button" onClick={() => apply((l) => Array.from(new Set(l)))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">区分大小写去重</button>
        <button
          type="button"
          onClick={() =>
            apply((l) => {
              const seen = new Set<string>();
              return l.filter((x) => {
                const k = x.toLowerCase();
                if (seen.has(k)) return false;
                seen.add(k);
                return true;
              });
            })
          }
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
        >
          忽略大小写去重
        </button>
        <button type="button" onClick={() => void copyToClipboard(text, "列表结果")} className="ml-auto rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">复制</button>
      </div>
      <textarea rows={11} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
    </div>
  );
}

/* ==================== 37. URL Slug 语义别名生成 ==================== */
const PINYIN_HINT: Record<string, string> = {
  工: "gong", 作: "zuo", 生: "sheng", 活: "huo", 管: "guan", 理: "li", 平: "ping", 台: "tai",
  具: "ju", 箱: "xiang", 财: "cai", 务: "wu", 会: "kuai", 计: "ji", 设: "she", 师: "shi",
  老: "lao", 程: "cheng", 序: "xu", 员: "yuan", 指: "zhi", 南: "nan", 教: "jiao", 发: "fa",
  布: "bu", 新: "xin", 版: "ban", 本: "ben", 开: "kai", 源: "yuan", 系: "xi", 统: "tong",
  产: "chan", 品: "pin", 文: "wen", 档: "dang", 报: "bao", 表: "biao", 分: "fen", 析: "xi",
};

function SlugGeneratorTool() {
  const [title, setTitle] = useState("LifeWork Studio 2026 新版本 发布指南!");
  const [sep, setSep] = useState("-");
  const slug = useMemo(() => {
    const mapped = Array.from(title)
      .map((ch) => (PINYIN_HINT[ch] ? ` ${PINYIN_HINT[ch]} ` : ch))
      .join("");
    return mapped
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, sep)
      .replace(new RegExp(`^\\${sep}+|\\${sep}+$`, "g"), "");
  }, [title, sep]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        <select value={sep} onChange={(e) => setSep(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono">
          <option value="-">横杠 -</option>
          <option value="_">下划线 _</option>
        </select>
      </div>
      <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 font-mono text-sm font-bold text-emerald-900">
        <span>{slug || "(请输入标题)"}</span>
        <button type="button" onClick={() => void copyToClipboard(slug, "URL Slug")} className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white">复制 Slug</button>
      </div>
    </div>
  );
}

/* ==================== 38. 零宽字符与隐形水印清洗 ==================== */
const ZW_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

function ZeroWidthCleanerTool() {
  const [text, setText] = useState("这是一段\u200B藏有\u200C零宽隐形\u200D水印\uFEFF的测试文本");

  const stats = useMemo(() => {
    const matches = text.match(ZW_REGEX) ?? [];
    const highlighted = text.replace(ZW_REGEX, (ch) => `[U+${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}]`);
    const cleaned = text.replace(ZW_REGEX, "");
    return { count: matches.length, highlighted, cleaned };
  }, [text]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`rounded-full px-3 py-1 font-semibold ${stats.count > 0 ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>
          {stats.count > 0 ? `⚠️ 检测到 ${stats.count} 个隐藏零宽/控制字符` : "✅ 未检测到隐藏零宽字符"}
        </span>
        <div className="flex gap-2">
          <button type="button" onClick={() => setText(stats.cleaned)} className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">一键净化原文本</button>
          <button type="button" onClick={() => void copyToClipboard(stats.cleaned, "净化后文本")} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">复制干净文本</button>
        </div>
      </div>
      <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
      <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
        <div className="mb-1 text-[11px] font-semibold text-amber-900">隐藏字符显影视图</div>
        <div className="break-all font-mono text-xs text-slate-800">{stats.highlighted}</div>
      </div>
    </div>
  );
}

/* ==================== 39. 邮箱/URL/电话/IP 提取 ==================== */
function EntityExtractorTool() {
  const [raw, setRaw] = useState("客户联系：admin@fwpt.cn / ops@company.com，手机 13800138000 和 18699998888，节点 10.20.30.40，访问 https://fwpt.cn/tools");

  const extracted = useMemo(() => {
    const uniq = (m: RegExpMatchArray | null) => Array.from(new Set(m ?? []));
    return {
      emails: uniq(raw.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g)),
      urls: uniq(raw.match(/https?:\/\/[^\s"'<>，。；！）)]+/g)),
      phones: uniq(raw.match(/(?<!\d)1[3-9]\d{9}(?!\d)/g)),
      ips: uniq(raw.match(/\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g)),
    };
  }, [raw]);

  return (
    <div className="space-y-3 text-xs">
      <textarea rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(
          [
            ["电子邮箱", extracted.emails],
            ["URL 链接", extracted.urls],
            ["中国手机号", extracted.phones],
            ["IPv4 地址", extracted.ips],
          ] as const
        ).map(([title, list]) => (
          <div key={title} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="mb-2 flex items-center justify-between font-semibold text-slate-700">
              <span>{title}（{list.length}）</span>
              {list.length > 0 && (
                <button type="button" onClick={() => void copyToClipboard(list.join("\n"), title)} className="text-blue-600 hover:underline">复制</button>
              )}
            </div>
            <div className="space-y-1 font-mono text-[11px] text-slate-700">
              {list.length > 0 ? list.map((x) => <div key={x} className="truncate rounded bg-slate-50 px-2 py-1">{x}</div>) : <div className="text-slate-400">无命中</div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== 40. 列表分块与批量包装器 ==================== */
function ListChunkWrapperTool() {
  const [raw, setRaw] = useState("A001\nA002\nA003\nA004\nA005\nA006\nA007");
  const [chunkSize, setChunkSize] = useState(3);
  const [itemWrap, setItemWrap] = useState('"');
  const [joiner, setJoiner] = useState(", ");
  const [batchOpen, setBatchOpen] = useState("[");
  const [batchClose, setBatchClose] = useState("]");

  const output = useMemo(() => {
    const items = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const sz = Math.max(1, chunkSize || 3);
    const batches: string[] = [];
    for (let i = 0; i < items.length; i += sz) {
      const inner = items.slice(i, i + sz).map((x) => `${itemWrap}${x}${itemWrap}`).join(joiner);
      batches.push(`${batchOpen}${inner}${batchClose}`);
    }
    return batches.join("\n");
  }, [raw, chunkSize, itemWrap, joiner, batchOpen, batchClose]);

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <label className="block"><span>每批条数</span><input type="number" min={1} value={chunkSize} onChange={(e) => setChunkSize(Number(e.target.value) || 3)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
        <label className="block"><span>单条引号</span><input value={itemWrap} onChange={(e) => setItemWrap(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
        <label className="block"><span>分隔符</span><input value={joiner} onChange={(e) => setJoiner(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
        <label className="block"><span>批次前缀</span><input value={batchOpen} onChange={(e) => setBatchOpen(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
        <label className="block"><span>批次后缀</span><input value={batchClose} onChange={(e) => setBatchClose(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea rows={9} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        <div className="space-y-1.5">
          <div className="flex justify-end">
            <button type="button" onClick={() => void copyToClipboard(output, "分块结果")} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-white">
              <Copy className="h-3.5 w-3.5" />
              <span>复制结果</span>
            </button>
          </div>
          <textarea readOnly rows={8} value={output} className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300" />
        </div>
      </div>
    </div>
  );
}

/* ==================== 41. 12种开发命名法转换矩阵 ==================== */
function TextCaseMatrixTool() {
  const [input, setInput] = useState("user order payment status");
  const variants = useMemo(() => toCaseVariants(input), [input]);

  return (
    <div className="space-y-3 text-xs">
      <input
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="输入任意英文短语或变量名，实时生成 12 种命名规范..."
        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm"
      />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(variants).map(([label, val]) => (
          <div key={label} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
            <div className="min-w-0">
              <div className="text-[10px] font-medium text-slate-400">{label}</div>
              <div className="truncate font-mono text-xs font-bold text-slate-900">{val || "-"}</div>
            </div>
            <button type="button" onClick={() => void copyToClipboard(val, label)} className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-50">
              复制
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FwptTextRegexTool({ toolId }: { toolId: string }) {
  switch (toolId) {
    case "text-diff":
      return <TextDiffTool />;
    case "text-cleaner":
      return <TextCleanerTool />;
    case "regex-tester":
      return <RegexTesterTool />;
    case "url-params-inspector":
      return <UrlParamsInspectorTool />;
    case "markdown-preview":
      return <MarkdownPreviewTool />;
    case "case-naming-converter":
      return <CaseNamingConverterTool />;
    case "word-counter-stats":
      return <WordCounterStatsTool />;
    case "lorem-ipsum-generator":
      return <LoremIpsumTool />;
    case "css-gradient-shadow":
      return <CssGradientShadowTool />;
    case "html-markdown-converter":
      return <HtmlMarkdownTool />;
    case "regex-cheatsheet":
      return <RegexCheatsheetTool />;
    case "list-sort-dedupe":
      return <ListSortDedupeTool />;
    case "slug-generator":
      return <SlugGeneratorTool />;
    case "zero-width-cleaner":
      return <ZeroWidthCleanerTool />;
    case "entity-extractor":
      return <EntityExtractorTool />;
    case "list-chunk-wrapper":
      return <ListChunkWrapperTool />;
    case "text-case-matrix":
      return <TextCaseMatrixTool />;
    default:
      return null;
  }
}
