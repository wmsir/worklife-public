import { useMemo, useState } from "react";
import { Copy, Download, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { copyToClipboard, downloadTextFile, toCsvString } from "./helpers";

/* ==================== 1. 学生成绩统计、分数段与排名分析器 ==================== */
function EduScoreAnalyzerTool() {
  const [raw, setRaw] = useState(
    "林语桐 96\n张子涵 88\n陈浩然 75\n王思琪 92\n刘一鸣 58\n周欣怡 84\n赵宇轩 100\n吴雨晴 67\n徐晨曦 79\n孙嘉豪 91",
  );
  const [fullScore, setFullScore] = useState(100);
  const [passLine, setPassLine] = useState(60);
  const [excLine, setExcLine] = useState(85);

  const report = useMemo(() => {
    const rows = raw
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => {
        const parts = line.split(/[\t,，\s]+/).filter(Boolean);
        const score = Number(parts[parts.length - 1]);
        const name = parts.length >= 2 ? parts.slice(0, -1).join(" ") : `学生#${i + 1}`;
        return { name, score };
      })
      .filter((r) => Number.isFinite(r.score));
    if (rows.length === 0) return null;
    const sorted = [...rows].sort((a, b) => b.score - a.score);
    const n = sorted.length;
    const avg = sorted.reduce((s, r) => s + r.score, 0) / n;
    const passCnt = sorted.filter((r) => r.score >= passLine).length;
    const excCnt = sorted.filter((r) => r.score >= excLine).length;
    const bands = [
      { label: `优秀 (≥${excLine})`, count: excCnt, color: "bg-emerald-500" },
      { label: `良好 (${Math.round((passLine + excLine) / 2)}~${excLine - 1})`, count: sorted.filter((r) => r.score >= Math.round((passLine + excLine) / 2) && r.score < excLine).length, color: "bg-blue-500" },
      { label: `及格 (${passLine}~${Math.round((passLine + excLine) / 2) - 1})`, count: sorted.filter((r) => r.score >= passLine && r.score < Math.round((passLine + excLine) / 2)).length, color: "bg-amber-500" },
      { label: `待提升 (<${passLine})`, count: n - passCnt, color: "bg-rose-500" },
    ];
    return { sorted, n, avg, max: sorted[0], min: sorted[n - 1], passRate: (passCnt / n) * 100, excRate: (excCnt / n) * 100, bands };
  }, [raw, passLine, excLine]);

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-1"><span>满分</span><input type="number" value={fullScore} onChange={(e) => setFullScore(Number(e.target.value) || 100)} className="w-16 rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
        <label className="inline-flex items-center gap-1"><span>及格线</span><input type="number" value={passLine} onChange={(e) => setPassLine(Number(e.target.value) || 60)} className="w-16 rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
        <label className="inline-flex items-center gap-1"><span>优秀线</span><input type="number" value={excLine} onChange={(e) => setExcLine(Number(e.target.value) || 85)} className="w-16 rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
        {report && (
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `\uFEFF${toCsvString([["名次", "姓名", "成绩", "等级"], ...report.sorted.map((r, i) => [i + 1, r.name, r.score, r.score >= excLine ? "优秀" : r.score >= passLine ? "及格" : "待提升"])])}`,
                "class_scores_ranking.csv",
              )
            }
            className="ml-auto inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 font-medium text-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span>导出排名分析 CSV</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <textarea rows={11} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="从 Excel 直接复制「姓名 成绩」两列粘贴至此..." className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        {report && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-2.5"><div className="text-[10px] text-slate-400">参考人数</div><div className="font-mono text-base font-bold">{report.n} 人</div></div>
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-2.5"><div className="text-[10px] text-blue-700">班级平均分</div><div className="font-mono text-base font-bold text-blue-800">{report.avg.toFixed(1)}</div></div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5"><div className="text-[10px] text-emerald-700">及格率</div><div className="font-mono text-base font-bold text-emerald-800">{report.passRate.toFixed(1)}%</div></div>
              <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-2.5"><div className="text-[10px] text-violet-700">优秀率</div><div className="font-mono text-base font-bold text-violet-800">{report.excRate.toFixed(1)}%</div></div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
              <div className="font-semibold text-slate-700">分数段分布（最高 {report.max.name} {report.max.score} 分 / 最低 {report.min.name} {report.min.score} 分）</div>
              {report.bands.map((b) => (
                <div key={b.label} className="flex items-center gap-2 font-mono text-[11px]">
                  <span className="w-28 shrink-0 text-slate-600">{b.label}</span>
                  <div className="h-3.5 flex-1 rounded bg-slate-100">
                    <div className={`h-3.5 rounded ${b.color}`} style={{ width: `${(b.count / Math.max(1, report.n)) * 100}%` }} />
                  </div>
                  <span className="w-10 text-right font-semibold">{b.count}人</span>
                </div>
              ))}
            </div>
            <div className="max-h-40 overflow-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-slate-50 text-slate-500"><tr><th className="px-3 py-1.5">名次</th><th className="px-3 py-1.5">姓名</th><th className="px-3 py-1.5">成绩</th></tr></thead>
                <tbody>
                  {report.sorted.map((r, i) => (
                    <tr key={`${r.name}-${i}`} className="border-t border-slate-100">
                      <td className="px-3 py-1 font-mono text-slate-400">#{i + 1}</td>
                      <td className="px-3 py-1 font-medium">{r.name}</td>
                      <td className={`px-3 py-1 font-mono font-bold ${r.score >= excLine ? "text-emerald-700" : r.score < passLine ? "text-rose-600" : "text-slate-800"}`}>{r.score} / {fullScore}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ==================== 2. 课堂随机点名器 & 公平分组 ==================== */
const ROSTER_STORAGE_KEY = "lw.edu.roster.v1";

function EduRollCallTool() {
  const [rosterText, setRosterText] = useState(() => {
    try {
      return window.localStorage.getItem(ROSTER_STORAGE_KEY) || "林语桐\n张子涵\n陈浩然\n王思琪\n刘一鸣\n周欣怡\n赵宇轩\n吴雨晴\n徐晨曦\n孙嘉豪\n高梓萱\n郑博文";
    } catch {
      return "林语桐\n张子涵\n陈浩然\n王思琪";
    }
  });
  const [pickedHistory, setPickedHistory] = useState<string[]>([]);
  const [currentPicked, setCurrentPicked] = useState<string[]>([]);
  const [pickCount, setPickCount] = useState(1);
  const [noRepeat, setNoRepeat] = useState(true);
  const [groupCount, setGroupCount] = useState(4);
  const [groups, setGroups] = useState<string[][]>([]);

  const roster = useMemo(
    () => Array.from(new Set(rosterText.split(/[\r\n,，]+/).map((s) => s.trim()).filter(Boolean))),
    [rosterText],
  );

  const saveRoster = (val: string) => {
    setRosterText(val);
    try {
      window.localStorage.setItem(ROSTER_STORAGE_KEY, val);
    } catch {
      // ignore
    }
  };

  const drawNow = () => {
    const pool = noRepeat ? roster.filter((n) => !pickedHistory.includes(n)) : roster;
    if (pool.length === 0) {
      toast.info("本轮全班均已抽完，已自动重置点名池！");
      setPickedHistory([]);
      return;
    }
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, Math.max(1, Math.min(pool.length, pickCount)));
    setCurrentPicked(chosen);
    if (noRepeat) setPickedHistory((prev) => [...prev, ...chosen]);
  };

  const makeGroups = () => {
    const k = Math.max(2, Math.min(roster.length || 2, groupCount));
    const shuffled = [...roster].sort(() => Math.random() - 0.5);
    const res: string[][] = Array.from({ length: k }, () => []);
    shuffled.forEach((name, idx) => res[idx % k].push(name));
    setGroups(res);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 text-xs">
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex justify-between font-semibold text-slate-800">
          <span>班级花名册（自动本地记忆）</span>
          <span className="text-slate-400">{roster.length} 人</span>
        </div>
        <textarea rows={11} value={rosterText} onChange={(e) => saveRoster(e.target.value)} className="w-full rounded-xl border border-slate-200 p-2.5 text-xs" />
      </div>

      <div className="lg:col-span-2 space-y-4">
        <div className="rounded-2xl border border-violet-200 bg-violet-50/40 p-5 text-center space-y-3">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <label className="inline-flex items-center gap-1"><span>每次抽取</span><input type="number" min={1} max={10} value={pickCount} onChange={(e) => setPickCount(Number(e.target.value) || 1)} className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono" /><span>人</span></label>
            <label className="inline-flex items-center gap-1"><input type="checkbox" checked={noRepeat} onChange={(e) => setNoRepeat(e.target.checked)} /><span>本轮不重复（已抽 {pickedHistory.length}/{roster.length}）</span></label>
            <button type="button" onClick={() => { setPickedHistory([]); setCurrentPicked([]); }} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 hover:bg-slate-50">重置本轮</button>
          </div>
          <div className="py-3 text-3xl font-bold text-violet-800">
            {currentPicked.length > 0 ? currentPicked.join(" · ") : "点击下方按钮开始课堂点名"}
          </div>
          <button type="button" onClick={drawNow} className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-violet-700">
            <Sparkles className="h-4 w-4" />
            <span>随机点名！</span>
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-800">公平自动分组</span>
            <input type="number" min={2} max={12} value={groupCount} onChange={(e) => setGroupCount(Number(e.target.value) || 4)} className="w-16 rounded-lg border border-slate-200 px-2 py-1 font-mono" />
            <span>组</span>
            <button type="button" onClick={makeGroups} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">
              <RefreshCw className="h-3 w-3" />
              <span>一键随机分组</span>
            </button>
            {groups.length > 0 && (
              <button type="button" onClick={() => void copyToClipboard(groups.map((g, i) => `第${i + 1}组：${g.join("、")}`).join("\n"), "分组结果")} className="ml-auto rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50">
                复制分组
              </button>
            )}
          </div>
          {groups.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {groups.map((g, i) => (
                <div key={i} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <div className="font-semibold text-blue-700">第 {i + 1} 组（{g.length} 人）</div>
                  <div className="mt-1 text-slate-700">{g.join("、")}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ==================== 3. 教室智能排座生成器 ==================== */
function EduSeatingChartTool() {
  const [namesRaw, setNamesRaw] = useState("林语桐\n张子涵\n陈浩然\n王思琪\n刘一鸣\n周欣怡\n赵宇轩\n吴雨晴\n徐晨曦\n孙嘉豪\n高梓萱\n郑博文\n何思远\n马雨辰\n罗佳琪\n谢明轩");
  const [cols, setCols] = useState(4);
  const [order, setOrder] = useState<string[]>(() =>
    "林语桐\n张子涵\n陈浩然\n王思琪\n刘一鸣\n周欣怡\n赵宇轩\n吴雨晴\n徐晨曦\n孙嘉豪\n高梓萱\n郑博文\n何思远\n马雨辰\n罗佳琪\n谢明轩".split("\n"),
  );

  const syncNames = (v: string) => {
    setNamesRaw(v);
    setOrder(v.split(/[\r\n,，]+/).map((s) => s.trim()).filter(Boolean));
  };

  const rowsCount = Math.max(1, Math.ceil(order.length / Math.max(1, cols)));

  const shuffleSeats = () => setOrder((prev) => [...prev].sort(() => Math.random() - 0.5));
  const rotateRows = () => {
    const c = Math.max(1, cols);
    if (order.length <= c) return;
    setOrder((prev) => [...prev.slice(c), ...prev.slice(0, c)]);
    toast.success("已将前排整体轮换至后排");
  };

  const exportCsv = () => {
    const gridRows: string[][] = [];
    for (let r = 0; r < rowsCount; r += 1) {
      gridRows.push([
        `第${r + 1}排`,
        ...Array.from({ length: cols }, (_, c) => order[r * cols + c] ?? ""),
      ]);
    }
    downloadTextFile(`\uFEFF${toCsvString([["排次", ...Array.from({ length: cols }, (_, i) => `第${i + 1}列`)], ...gridRows])}`, "seating_chart.csv");
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 text-xs">
      <div className="space-y-2">
        <div className="font-semibold text-slate-700">学生名单（{order.length} 人）</div>
        <textarea rows={12} value={namesRaw} onChange={(e) => syncNames(e.target.value)} className="w-full rounded-xl border border-slate-200 p-2.5 text-xs" />
      </div>
      <div className="lg:col-span-2 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1"><span>每排列数</span><input type="number" min={2} max={10} value={cols} onChange={(e) => setCols(Math.max(2, Math.min(10, Number(e.target.value) || 4)))} className="w-16 rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
          <button type="button" onClick={shuffleSeats} className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">随机重排</button>
          <button type="button" onClick={rotateRows} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-50">每周轮换一排</button>
          <button type="button" onClick={exportCsv} className="ml-auto inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">
            <Download className="h-3.5 w-3.5" />
            <span>导出座位表 CSV</span>
          </button>
        </div>
        <div className="rounded-xl bg-slate-800 py-2 text-center font-semibold text-white">讲台 · 黑板方向</div>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: rowsCount * cols }, (_, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-white px-2 py-3 text-center">
              <div className="text-[10px] text-slate-400">{Math.floor(idx / cols) + 1}排{(idx % cols) + 1}座</div>
              <div className="mt-1 font-semibold text-slate-800">{order[idx] || "空座"}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ==================== 4. 期末评语智能组合与批量生成器 ==================== */
const COMMENT_TAGS = {
  character: ["性格开朗乐观、待人真诚友善", "文静踏实、心思细腻且富有责任心", "活泼好动、思维敏捷且充满好奇心", "沉稳懂事、尊师重友且乐于助人"],
  study: ["课堂听讲专注，善于独立思考并积极发言", "学习态度端正，作业书写工整认真，稳步提升", "思维灵活有独到见解，解题常能举一反三", "动手实践能力强，小组合作中勇于担当"],
  wish: ["愿你在新学期继续保持热爱，在更细心审题中收获更大惊喜！", "期待你多一份自信与坚持，大胆展示自己的闪光点！", "希望你劳逸结合，在阅读与探索中遇见更优秀的自己！", "愿你脚踏实地、乘风破浪，书写属于自己的精彩篇章！"],
};

function EduCommentBuilderTool() {
  const [names, setNames] = useState("林语桐\n张子涵\n陈浩然\n王思琪");
  const [charIdx, setCharIdx] = useState(0);
  const [studyIdx, setStudyIdx] = useState(0);
  const [wishIdx, setWishIdx] = useState(0);
  const [batchOutput, setBatchOutput] = useState("");

  const preview = `${COMMENT_TAGS.character[charIdx]}。本学期${COMMENT_TAGS.study[studyIdx]}。${COMMENT_TAGS.wish[wishIdx]}`;

  const genBatch = () => {
    const list = names.split(/[\r\n,，]+/).map((s) => s.trim()).filter(Boolean);
    const out = list.map((name, i) => {
      const c = COMMENT_TAGS.character[i % COMMENT_TAGS.character.length];
      const s = COMMENT_TAGS.study[(i + 1) % COMMENT_TAGS.study.length];
      const w = COMMENT_TAGS.wish[(i + 2) % COMMENT_TAGS.wish.length];
      return `【${name}】${name}同学${c}。本学期${s}。${w}`;
    });
    setBatchOutput(out.join("\n\n"));
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
          <div className="font-semibold text-slate-700">1. 性格与品德</div>
          {COMMENT_TAGS.character.map((t, i) => (
            <button key={t} type="button" onClick={() => setCharIdx(i)} className={`block w-full rounded-lg px-2.5 py-1.5 text-left ${charIdx === i ? "bg-violet-600 text-white" : "bg-slate-50 text-slate-700 hover:bg-slate-100"}`}>{t}</button>
          ))}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
          <div className="font-semibold text-slate-700">2. 学业与课堂</div>
          {COMMENT_TAGS.study.map((t, i) => (
            <button key={t} type="button" onClick={() => setStudyIdx(i)} className={`block w-full rounded-lg px-2.5 py-1.5 text-left ${studyIdx === i ? "bg-violet-600 text-white" : "bg-slate-50 text-slate-700 hover:bg-slate-100"}`}>{t}</button>
          ))}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
          <div className="font-semibold text-slate-700">3. 期末寄语</div>
          {COMMENT_TAGS.wish.map((t, i) => (
            <button key={t} type="button" onClick={() => setWishIdx(i)} className={`block w-full rounded-lg px-2.5 py-1.5 text-left ${wishIdx === i ? "bg-violet-600 text-white" : "bg-slate-50 text-slate-700 hover:bg-slate-100"}`}>{t}</button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50/50 p-3.5">
        <span className="leading-relaxed text-slate-800">{preview}</span>
        <button type="button" onClick={() => void copyToClipboard(preview, "单条评语")} className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 font-medium text-white">
          <Copy className="h-3.5 w-3.5" />
          <span>复制</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="space-y-2">
          <div className="font-semibold text-slate-700">全班姓名批量生成（自动错位不重样）</div>
          <textarea rows={6} value={names} onChange={(e) => setNames(e.target.value)} className="w-full rounded-xl border border-slate-200 p-2.5" />
          <button type="button" onClick={genBatch} className="w-full rounded-xl bg-blue-600 py-2 font-semibold text-white">批量生成不重样评语</button>
        </div>
        <div className="md:col-span-2 space-y-2">
          <div className="flex justify-between font-semibold text-slate-700">
            <span>批量生成结果</span>
            {batchOutput && <button type="button" onClick={() => void copyToClipboard(batchOutput, "全班评语")} className="text-blue-600 hover:underline">复制全部</button>}
          </div>
          <textarea readOnly rows={8} value={batchOutput} placeholder="点击左侧按钮一键生成全班期末评语..." className="w-full rounded-xl border border-slate-200 bg-white p-3 leading-relaxed" />
        </div>
      </div>
    </div>
  );
}

export function PersonaTeacherTool({ toolId }: { toolId: string }) {
  switch (toolId) {
    case "edu-score-analyzer":
      return <EduScoreAnalyzerTool />;
    case "edu-roll-call":
      return <EduRollCallTool />;
    case "edu-seating-chart":
      return <EduSeatingChartTool />;
    case "edu-comment-builder":
      return <EduCommentBuilderTool />;
    default:
      return null;
  }
}
