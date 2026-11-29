import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  FolderOpen,
  History,
  Loader2,
  Play,
  RotateCcw,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { PolicyPdfPreview } from "../components/PolicyPdfPreview";
import { api } from "../lib/api";
import { defaultPolicyPipelineState, defaultPolicyToolsConfig, fmtBytes } from "../lib/policyTools";
import type { PolicyPipelineState, PolicyToolsConfig } from "../lib/types";

type StepStatus = "idle" | "running" | "success" | "error" | "skipped";

interface StepState {
  status: StepStatus;
  desc: string;
  elapsedMs?: number;
}

const INITIAL_STEPS: [StepState, StepState, StepState] = [
  { status: "idle", desc: "等待执行... (clearOrDisableHistory)" },
  { status: "idle", desc: "等待执行... (removeFromCache)" },
  { status: "idle", desc: "等待执行... (dowloadPolicyFile)" },
];

export function WorkPolicyPipelinePage() {
  const [toolsConfig, setToolsConfig] = useState<PolicyToolsConfig>(() =>
    defaultPolicyToolsConfig(),
  );
  const [form, setForm] = useState<PolicyPipelineState>(() =>
    defaultPolicyPipelineState(),
  );
  const [timeoutInput, setTimeoutInput] = useState("5");

  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<[StepState, StepState, StepState]>(INITIAL_STEPS);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pdfData, setPdfData] = useState<{
    base64: string;
    bytesLen: number;
    source: string;
    fileName: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void api
      .getPolicyToolsConfig()
      .then((cfg) => {
        if (!active) return;
        setToolsConfig(cfg);
        setForm(cfg.pipeline);
        setTimeoutInput(String(cfg.pipeline.timeoutSec));
      })
      .catch(() => {
        // ignore fallback to defaults
      });
    return () => {
      active = false;
    };
  }, []);

  const pipelineHistory = useMemo(
    () => toolsConfig.history.filter((h) => h.source === "pipeline"),
    [toolsConfig.history],
  );

  const setStepAt = (idx: 0 | 1 | 2, patch: Partial<StepState>) => {
    setSteps((prev) => {
      const next: [StepState, StepState, StepState] = [{ ...prev[0] }, { ...prev[1] }, { ...prev[2] }];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  const handleReset = () => {
    const def = defaultPolicyPipelineState();
    setForm(def);
    setTimeoutInput(String(def.timeoutSec));
    setSteps(INITIAL_STEPS);
    setErrorMsg(null);
    setPdfData(null);
    toast.success("已重置出单流水线默认参数");
  };

  const persistSnapshot = useCallback(
    async (nextForm: PolicyPipelineState, ok: boolean, note: string) => {
      const nextHistory = [
        {
          id: `pl-${Date.now()}`,
          source: "pipeline",
          policyNo: nextForm.policyNo,
          kind: nextForm.kind,
          jointBusinessCode: nextForm.jointBusinessCode,
          url: nextForm.baseUrl,
          savedAt: new Date().toLocaleString("zh-CN"),
          ok,
          note,
        },
        ...toolsConfig.history,
      ].slice(0, 20);
      const payload: PolicyToolsConfig = {
        ...toolsConfig,
        pipeline: nextForm,
        history: nextHistory,
      };
      setToolsConfig(payload);
      try {
        const saved = await api.savePolicyToolsConfig(payload);
        setToolsConfig(saved);
      } catch {
        // non-blocking persistence
      }
    },
    [toolsConfig],
  );

  const runPipeline = useCallback(async () => {
    const baseUrl = form.baseUrl.trim().replace(/\/+$/, "");
    if (!baseUrl) {
      toast.warning("请填写请求地址 (baseUrl)");
      return;
    }
    const policyNo = form.policyNo.trim();
    const kind = form.kind.trim();
    const joint = form.jointBusinessCode.trim();
    const loginName = form.loginName.trim();
    const actionType = form.actionType.trim();
    const businessType = form.businessType.trim();

    const parsedSec = Number(timeoutInput.trim());
    const timeoutSec =
      Number.isFinite(parsedSec) && parsedSec >= 1
        ? Math.min(120, Math.round(parsedSec))
        : form.timeoutSec || 5;
    setTimeoutInput(String(timeoutSec));
    const timeoutMs = timeoutSec * 1000;

    const snapshot: PolicyPipelineState = {
      ...form,
      baseUrl,
      policyNo,
      kind,
      jointBusinessCode: joint,
      loginName,
      actionType,
      businessType,
      timeoutSec,
    };
    setForm(snapshot);

    setRunning(true);
    setErrorMsg(null);
    setPdfData(null);
    setSteps([
      {
        status: snapshot.enableStep1 ? "idle" : "skipped",
        desc: snapshot.enableStep1 ? "等待执行... (clearOrDisableHistory)" : "已跳过（未勾选）",
      },
      {
        status: snapshot.enableStep2 ? "idle" : "skipped",
        desc: snapshot.enableStep2 ? "等待执行... (removeFromCache)" : "已跳过（未勾选）",
      },
      {
        status: snapshot.enableStep3 ? "idle" : "skipped",
        desc: snapshot.enableStep3 ? "等待执行... (dowloadPolicyFile)" : "已跳过（未勾选）",
      },
    ]);

    try {
      // STEP 1: clearOrDisableHistory
      if (snapshot.enableStep1) {
        setStepAt(0, { status: "running", desc: "正在调用 clearOrDisableHistory..." });
        try {
          const r1 = await api.policyHttpRequest({
            method: "POST",
            url: `${baseUrl}/policycenter/service/platform/docking/clearOrDisableHistory`,
            params: [],
            headers: [
              { on: true, key: "Content-Type", value: "text/plain" },
              { on: true, key: "Accept", value: "*/*" },
            ],
            bodyType: "raw",
            rawBody: JSON.stringify({
              loginName,
              jointBusinessCode: joint,
              actionType,
              businessNo: policyNo,
            }),
            formData: [],
            urlencoded: [],
            timeoutMs,
          });
          if (!r1.ok) {
            throw new Error(`HTTP ${r1.status} ${r1.statusText}`);
          }
          setStepAt(0, {
            status: "success",
            desc: `清理完成 (${r1.elapsedMs}ms)`,
            elapsedMs: r1.elapsedMs,
          });
        } catch (err) {
          setStepAt(0, {
            status: "error",
            desc: `失败（跳过执行下一步）：${String(err)}`,
          });
        }
      }

      // STEP 2: removeFromCache
      if (snapshot.enableStep2) {
        setStepAt(1, { status: "running", desc: "正在调用 removeFromCache..." });
        try {
          const r2 = await api.policyHttpRequest({
            method: "GET",
            url: `${baseUrl}/policycenter/controller/gui/dataReport/removeFromCache`,
            params: [{ on: true, key: "kind", value: kind }],
            headers: [{ on: true, key: "Accept", value: "*/*" }],
            bodyType: "none",
            rawBody: "",
            formData: [],
            urlencoded: [],
            timeoutMs,
          });
          if (!r2.ok) {
            throw new Error(`HTTP ${r2.status} ${r2.statusText}`);
          }
          setStepAt(1, {
            status: "success",
            desc: `清理完成 (${r2.elapsedMs}ms)`,
            elapsedMs: r2.elapsedMs,
          });
        } catch (err) {
          setStepAt(1, {
            status: "error",
            desc: `失败（跳过执行下一步）：${String(err)}`,
          });
        }
      }

      // STEP 3: dowloadPolicyFile
      if (!snapshot.enableStep3) {
        await persistSnapshot(snapshot, true, "已执行缓存清理（未启用下载预览）");
        toast.success("缓存清理完成");
        return;
      }

      setStepAt(2, { status: "running", desc: "正在调用 dowloadPolicyFile..." });
      const r3 = await api.policyHttpRequest({
        method: "GET",
        url: `${baseUrl}/policycenter/controller/policycenter/print/dowloadPolicyFile`,
        params: [
          { on: true, key: "businessType", value: businessType },
          { on: true, key: "jointBusinessCode", value: joint },
          { on: true, key: "policyNo", value: policyNo },
        ],
        headers: [{ on: true, key: "Accept", value: "application/json, application/pdf, */*" }],
        bodyType: "none",
        rawBody: "",
        formData: [],
        urlencoded: [],
        timeoutMs,
      });

      if (!r3.ok) {
        throw new Error(`[Step 3] HTTP ${r3.status} ${r3.statusText}\n${r3.bodyText.slice(0, 400)}`);
      }

      if (r3.isPdf && r3.pdfBase64) {
        const label =
          r3.pdfSource === "binary" ? "PDF 文件流获取成功" : "Base64 解析成功";
        setStepAt(2, {
          status: "success",
          desc: `${label} (${r3.elapsedMs}ms · ${fmtBytes(r3.pdfBytesLen)})`,
          elapsedMs: r3.elapsedMs,
        });
        setPdfData({
          base64: r3.pdfBase64,
          bytesLen: r3.pdfBytesLen,
          source: r3.pdfSource,
          fileName: `policy_${policyNo || "preview"}.pdf`,
        });
        await persistSnapshot(snapshot, true, `${label} (${fmtBytes(r3.pdfBytesLen)})`);
        toast.success("流水线执行完成，已加载最新保单 PDF");
      } else {
        setStepAt(2, { status: "error", desc: "未获取到 PDF 数据" });
        const detail = `[Step 3] 接口未返回 PDF，实际返回内容：\n${r3.bodyText.slice(0, 500) || "(空响应体)"}`;
        setErrorMsg(detail);
        await persistSnapshot(snapshot, false, "Step 3 未返回 PDF");
      }
    } catch (err) {
      const msg = String(err);
      setStepAt(2, { status: "error", desc: msg.split("\n")[0] || "执行失败" });
      setErrorMsg(msg);
      await persistSnapshot(snapshot, false, msg.slice(0, 120));
    } finally {
      setRunning(false);
    }
  }, [form, timeoutInput, persistSnapshot]);

  const runRef = useRef(runPipeline);
  useEffect(() => {
    runRef.current = runPipeline;
  }, [runPipeline]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        void runRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const renderStepIcon = (idx: number, st: StepStatus) => {
    if (st === "running") {
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        </span>
      );
    }
    if (st === "success") {
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
          <Check className="h-3.5 w-3.5" />
        </span>
      );
    }
    if (st === "error") {
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-white">
          <X className="h-3.5 w-3.5" />
        </span>
      );
    }
    return (
      <span
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${
          st === "skipped" ? "bg-slate-300" : "bg-slate-400"
        }`}
      >
        {idx + 1}
      </span>
    );
  };

  return (
    <div className="flex h-full min-h-[580px] flex-col gap-3">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 text-white shadow-2xs">
            <Zap className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-slate-900">一键出单工具箱（流水线）</h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                SIT 环境原生直连 · 免 CORS
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              自动顺序执行：清理保单缓存 → 清理主模板缓存 → 下载预览最新保单 PDF
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => void api.openPolicyPdfDir().catch((e) => toast.error(String(e)))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            <FolderOpen className="h-3.5 w-3.5 text-slate-500" />
            <span>导出目录</span>
          </button>
          <Link
            to="/work/policy-preview"
            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 font-medium text-blue-700 hover:bg-blue-100"
          >
            <span>保函/保单接口调试</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Main split */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-[410px_1fr]">
        {/* Left: Global params */}
        <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-4 py-2.5">
            <span className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              全局参数配置
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3 w-3" />
              <span>重置</span>
            </button>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            <label className="block">
              <span className="block text-[11px] font-semibold text-blue-600">
                请求地址 (IP 与端口)
              </span>
              <input
                type="url"
                value={form.baseUrl}
                onChange={(e) => setForm((f) => ({ ...f, baseUrl: e.target.value }))}
                placeholder="例如：http://9.23.28.27:8080"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <div className="h-px bg-slate-100" />

            <label className="block">
              <span className="block text-[11px] font-semibold text-slate-600">
                保单号 (policyNo / businessNo)
              </span>
              <input
                type="text"
                value={form.policyNo}
                onChange={(e) => setForm((f) => ({ ...f, policyNo: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="block text-[11px] font-semibold text-slate-600">
                主模板标识 (kind)
              </span>
              <input
                type="text"
                value={form.kind}
                onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="block text-[11px] font-semibold text-slate-600">
                渠道编码 (jointBusinessCode)
              </span>
              <input
                type="text"
                value={form.jointBusinessCode}
                onChange={(e) =>
                  setForm((f) => ({ ...f, jointBusinessCode: e.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
              />
              <span className="mt-1 block text-[11px] text-slate-400">
                清理缓存和下载接口均会携带此字段。
              </span>
            </label>

            <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/50 p-2.5">
              <div className="text-[11px] font-semibold text-slate-600">执行步骤</div>
              <div className="flex flex-wrap gap-3 text-[11px] text-slate-700">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={form.enableStep1}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, enableStep1: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>1. 清保单缓存</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={form.enableStep2}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, enableStep2: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>2. 清模板缓存</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={form.enableStep3}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, enableStep3: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>3. 下载预览</span>
                </label>
              </div>
            </div>

            <details open className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
              <summary className="cursor-pointer text-[11px] font-semibold text-slate-600 select-none">
                高级参数（选填）
              </summary>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                <label className="col-span-2 block">
                  <span className="text-[11px] text-slate-500">操作账号 (loginName)</span>
                  <input
                    type="text"
                    value={form.loginName}
                    onChange={(e) => setForm((f) => ({ ...f, loginName: e.target.value }))}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-blue-500 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">动作类型 (actionType)</span>
                  <input
                    type="text"
                    value={form.actionType}
                    onChange={(e) => setForm((f) => ({ ...f, actionType: e.target.value }))}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-blue-500 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">业务类型 (businessType)</span>
                  <input
                    type="text"
                    value={form.businessType}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, businessType: e.target.value }))
                    }
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-blue-500 focus:outline-none"
                  />
                </label>
                <label className="col-span-2 block">
                  <span className="text-[11px] text-slate-500">单步超时时间 (秒)</span>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={timeoutInput}
                    onChange={(e) => setTimeoutInput(e.target.value)}
                    onBlur={() => {
                      const n = Number(timeoutInput.trim());
                      if (!timeoutInput.trim() || !Number.isFinite(n)) {
                        setTimeoutInput(String(form.timeoutSec));
                        return;
                      }
                      const clamped = Math.max(1, Math.min(120, Math.round(n)));
                      setTimeoutInput(String(clamped));
                      setForm((f) => ({ ...f, timeoutSec: clamped }));
                    }}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-blue-500 focus:outline-none"
                  />
                </label>
              </div>
            </details>

            {pipelineHistory.length > 0 && (
              <details className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-2.5">
                <summary className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-600 select-none">
                  <History className="h-3.5 w-3.5" />
                  <span>最近出单记录 ({pipelineHistory.length})</span>
                </summary>
                <div className="mt-2 max-h-32 space-y-1 overflow-y-auto">
                  {pipelineHistory.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        setForm((f) => ({
                          ...f,
                          baseUrl: h.url || f.baseUrl,
                          policyNo: h.policyNo || f.policyNo,
                          kind: h.kind || f.kind,
                          jointBusinessCode: h.jointBusinessCode || f.jointBusinessCode,
                        }));
                        toast.info("已回填历史出单参数");
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200/70 bg-white px-2.5 py-1.5 text-left text-[11px] hover:border-blue-200 hover:bg-blue-50/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono font-semibold text-slate-800">
                          {h.policyNo} · {h.jointBusinessCode}
                        </div>
                        <div className="truncate text-[10px] text-slate-400">
                          {h.note} · {h.savedAt}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          h.ok
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-red-50 text-red-700"
                        }`}
                      >
                        {h.ok ? "成功" : "异常"}
                      </span>
                    </button>
                  ))}
                </div>
              </details>
            )}
          </div>

          <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3">
            <button
              type="button"
              disabled={running}
              onClick={() => void runPipeline()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {running ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>
                {running ? "正在执行流水线..." : "一键执行 (清理 + 预览) (Ctrl+Enter)"}
              </span>
            </button>
          </div>
        </div>

        {/* Right: Pipeline Steps & PDF Preview */}
        <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="space-y-2.5 border-b border-slate-200 bg-slate-50/40 px-5 py-3.5">
            {[
              { title: "清理保单缓存", idx: 0 as const },
              { title: "清理模板缓存", idx: 1 as const },
              { title: "下载预览保单", idx: 2 as const },
            ].map(({ title, idx }) => {
              const st = steps[idx];
              return (
                <div key={idx} className="flex items-center gap-3 text-xs">
                  {renderStepIcon(idx, st.status)}
                  <span className="w-28 shrink-0 font-semibold text-slate-900">{title}</span>
                  <span
                    className={`min-w-0 flex-1 truncate text-xs ${
                      st.status === "error"
                        ? "font-medium text-red-600"
                        : st.status === "success"
                          ? "font-medium text-emerald-700"
                          : "text-slate-500"
                    }`}
                    title={st.desc}
                  >
                    {st.desc}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
                <div className="mb-1.5 flex items-center justify-between gap-2 font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>执行异常</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(errorMsg)
                        .then(() => toast.success("已复制错误信息"))
                    }
                    className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50"
                  >
                    <Copy className="h-3 w-3" />
                    <span>复制错误</span>
                  </button>
                </div>
                <pre className="max-h-36 overflow-auto font-mono text-[11px] whitespace-pre-wrap break-all">
                  {errorMsg}
                </pre>
              </div>
            )}

            <PolicyPdfPreview
              pdfBase64={pdfData?.base64 ?? null}
              pdfBytesLen={pdfData?.bytesLen}
              pdfSource={pdfData?.source}
              suggestedFileName={pdfData?.fileName ?? `policy_${form.policyNo || "preview"}.pdf`}
              emptyTitle="准备就绪"
              emptyDesc="在左侧配置保单号、主模板标识与渠道编码，点击「一键执行」，将自动清理两级缓存并在下方预览最新保单 PDF（默认不自动下载）。"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
