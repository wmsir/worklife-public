import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  FileCode2,
  FileSearch,
  FolderOpen,
  History,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  Upload,
  WrapText,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PolicyPdfPreview } from "../components/PolicyPdfPreview";
import { api } from "../lib/api";
import {
  RAW_SUBTYPE_OPTIONS,
  defaultPolicyPreviewState,
  defaultPolicyToolsConfig,
  extractPolicyNoFromRaw,
  fmtBytes,
  foldBase64InJson,
  formatCompactTimestamp,
  getRawSubContentType,
  normalizePolicyPresetKey,
  parsePolicyPdfInput,
  resetCurrentPresetDraft,
  switchPolicyPreviewPreset,
  syncActivePresetDraft,
} from "../lib/policyTools";
import type {
  PolicyBodyType,
  PolicyHistoryItem,
  PolicyHttpResponse,
  PolicyKvEntry,
  PolicyPreviewState,
  PolicyRawSubLabel,
  PolicyToolsConfig,
} from "../lib/types";

export function WorkPolicyPreviewPage() {
  const [toolsConfig, setToolsConfig] = useState<PolicyToolsConfig>(() =>
    defaultPolicyToolsConfig(),
  );
  const [preview, setPreview] = useState<PolicyPreviewState>(() =>
    defaultPolicyPreviewState(),
  );
  const [timeoutInput, setTimeoutInput] = useState("30000");

  const [workMode, setWorkMode] = useState<"api" | "parse">("api");
  const [reqTab, setReqTab] = useState<"params" | "headers" | "body">("body");
  const [resTab, setResTab] = useState<"response" | "preview">("response");
  const [binaryFilePath, setBinaryFilePath] = useState("");
  const [pasteInput, setPasteInput] = useState("");
  const [parseAutoRun, setParseAutoRun] = useState(true);
  const [parseAutoSave, setParseAutoSave] = useState(false);
  const [parseMeta, setParseMeta] = useState<{
    matchedField: string | null;
    responseCode: string | null;
    errorMessage: string | null;
    policyNo: string | null;
    pageCountEstimate: number | null;
  } | null>(null);
  const parseFileInputRef = useRef<HTMLInputElement | null>(null);

  const [sending, setSending] = useState(false);
  const [response, setResponse] = useState<PolicyHttpResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<{ msg: string; elapsedMs: number } | null>(null);
  const [suggestedFileName, setSuggestedFileName] = useState("电子保函.pdf");
  const [resWrap, setResWrap] = useState(true);

  const hydratedRef = useRef(false);
  const dirtyRef = useRef(false);
  const toolsConfigRef = useRef(toolsConfig);
  const previewRef = useRef(preview);

  useEffect(() => {
    toolsConfigRef.current = toolsConfig;
  }, [toolsConfig]);

  useEffect(() => {
    previewRef.current = preview;
  }, [preview]);

  useEffect(() => {
    let active = true;
    void api
      .getPolicyToolsConfig()
      .then((cfg) => {
        if (!active) return;
        const syncedPreview = syncActivePresetDraft(cfg.preview);
        const syncedCfg: PolicyToolsConfig = { ...cfg, preview: syncedPreview };
        toolsConfigRef.current = syncedCfg;
        previewRef.current = syncedPreview;
        setToolsConfig(syncedCfg);
        setPreview(syncedPreview);
        setTimeoutInput(String(syncedPreview.timeoutMs));
        hydratedRef.current = true;
      })
      .catch(() => {
        if (active) {
          hydratedRef.current = true;
        }
      });
    return () => {
      active = false;
      if (hydratedRef.current && dirtyRef.current) {
        dirtyRef.current = false;
        const latestPreview = syncActivePresetDraft(previewRef.current);
        void api
          .savePolicyToolsConfig({
            ...toolsConfigRef.current,
            preview: latestPreview,
          })
          .catch(() => {});
      }
    };
  }, []);

  const updatePreview = useCallback(
    (updater: (prev: PolicyPreviewState) => PolicyPreviewState) => {
      dirtyRef.current = true;
      setPreview((prev) => syncActivePresetDraft(updater(prev)));
    },
    [],
  );

  // 自动防抖持久化最新修改值，切换页面或重启应用后仍以最新修改值为准
  useEffect(() => {
    if (!hydratedRef.current || !dirtyRef.current) return;
    const timer = window.setTimeout(() => {
      if (!dirtyRef.current) return;
      dirtyRef.current = false;
      const latestPreview = syncActivePresetDraft(previewRef.current);
      const payload: PolicyToolsConfig = {
        ...toolsConfigRef.current,
        preview: latestPreview,
      };
      toolsConfigRef.current = payload;
      void api
        .savePolicyToolsConfig(payload)
        .then((saved) => {
          toolsConfigRef.current = saved;
          setToolsConfig(saved);
        })
        .catch(() => {});
    }, 500);
    return () => window.clearTimeout(timer);
  }, [preview]);

  const enabledHeaderCount = useMemo(
    () => preview.headers.filter((h) => h.on && h.key.trim()).length,
    [preview.headers],
  );

  const enabledParamCount = useMemo(
    () => preview.params.filter((p) => p.on && p.key.trim()).length,
    [preview.params],
  );

  const rawJsonStatus = useMemo(() => {
    const trimmed = preview.rawBody.trim();
    if (!trimmed) return null;
    if (preview.rawSubLabel === "JSON") {
      try {
        JSON.parse(trimmed);
        return "valid" as const;
      } catch {
        return "invalid" as const;
      }
    }
    return "text" as const;
  }, [preview.rawBody, preview.rawSubLabel]);

  const foldedBody = useMemo(() => {
    if (!response?.bodyText) return { display: "", folded: false };
    return foldBase64InJson(response.bodyText);
  }, [response]);

  const previewHistory = useMemo(
    () => toolsConfig.history.filter((h) => h.source === "preview"),
    [toolsConfig.history],
  );

  const updateHeadersContentType = (
    headers: PolicyKvEntry[],
    ct: string | null,
  ): PolicyKvEntry[] => {
    const next = [...headers];
    const idx = next.findIndex((h) => h.key.trim().toLowerCase() === "content-type");
    if (ct === null) {
      if (idx >= 0) next.splice(idx, 1);
      return next;
    }
    if (idx >= 0) {
      next[idx] = { ...next[idx], value: ct };
      return next;
    }
    return [{ on: true, key: "Content-Type", value: ct }, ...next];
  };

  const persistSnapshot = useCallback(
    async (nextPreview: PolicyPreviewState, histItem?: PolicyHistoryItem) => {
      const syncedPreview = syncActivePresetDraft(nextPreview);
      const baseCfg = toolsConfigRef.current;
      const nextHistory = histItem
        ? [histItem, ...baseCfg.history.filter((h) => h.id !== histItem.id)].slice(0, 20)
        : baseCfg.history;
      const payload: PolicyToolsConfig = {
        ...baseCfg,
        preview: syncedPreview,
        history: nextHistory,
      };
      dirtyRef.current = false;
      toolsConfigRef.current = payload;
      setToolsConfig(payload);
      try {
        const saved = await api.savePolicyToolsConfig(payload);
        toolsConfigRef.current = saved;
        setToolsConfig(saved);
      } catch {
        // non-blocking persistence
      }
    },
    [],
  );

  const handleSwitchBusinessPreset = (preset: "guarantee" | "policy") => {
    const nextPreview = switchPolicyPreviewPreset(previewRef.current, preset);
    previewRef.current = nextPreview;
    setPreview(nextPreview);
    if (hydratedRef.current) {
      void persistSnapshot(nextPreview);
    }
  };

  const handleBodyTypeChange = (nextType: PolicyBodyType) => {
    let ct: string | null = null;
    if (nextType === "form-data") ct = "multipart/form-data";
    else if (nextType === "urlencoded") ct = "application/x-www-form-urlencoded";
    else if (nextType === "raw") ct = getRawSubContentType(preview.rawSubLabel);
    else if (nextType === "binary") ct = "application/octet-stream";
    else if (nextType === "graphql") ct = "application/json";

    updatePreview((prev) => ({
      ...prev,
      bodyType: nextType,
      headers: updateHeadersContentType(prev.headers, ct),
    }));
  };

  const handleRawSubChange = (label: PolicyRawSubLabel) => {
    const ct = getRawSubContentType(label);
    updatePreview((prev) => ({
      ...prev,
      rawSubLabel: label,
      headers: updateHeadersContentType(prev.headers, ct),
    }));
  };

  const handleFormatRawBody = () => {
    try {
      const formatted = JSON.stringify(JSON.parse(preview.rawBody), null, 4);
      updatePreview((prev) => ({ ...prev, rawBody: formatted }));
    } catch {
      toast.warning("当前 Body 不是合法 JSON，无法格式化");
    }
  };

  const handlePickBinaryFile = async () => {
    try {
      const picked = await open({
        multiple: false,
        title: "选择要上传的二进制文件",
      });
      if (typeof picked === "string" && picked) {
        setBinaryFilePath(picked);
      }
    } catch (e) {
      toast.error(`选择文件失败: ${String(e)}`);
    }
  };

  const handleReset = () => {
    const curKey = normalizePolicyPresetKey(previewRef.current.preset);
    const nextPreview = resetCurrentPresetDraft(previewRef.current);
    previewRef.current = nextPreview;
    setPreview(nextPreview);
    setTimeoutInput(String(nextPreview.timeoutMs));
    setBinaryFilePath("");
    setResponse(null);
    setErrorMsg(null);
    if (hydratedRef.current) {
      void persistSnapshot(nextPreview);
    }
    toast.success(
      `已重置当前「${curKey === "policy" ? "电子保单" : "电子保函"}」为默认调试参数`,
    );
  };

  const handleClearResult = () => {
    setResponse(null);
    setErrorMsg(null);
    setParseMeta(null);
  };

  const handleParseLocalJsonOrBase64 = useCallback(
    (sourceText?: string) => {
      const raw = typeof sourceText === "string" ? sourceText : pasteInput;
      const t0 = performance.now();
      const result = parsePolicyPdfInput(raw);
      const elapsedMs = Math.max(1, Math.round(performance.now() - t0));

      if (!result.ok) {
        setResponse(null);
        setParseMeta(null);
        setErrorMsg({ msg: result.error || "解析 PDF 失败", elapsedMs });
        setResTab("response");
        toast.error(result.error || "解析 PDF 失败");
        return;
      }

      const curPreview = previewRef.current;
      const prefix =
        (curPreview.filePrefix || (curPreview.preset === "policy" ? "电子保单" : "电子保函")).trim() ||
        "电子保单";
      const ts = formatCompactTimestamp();
      const fname = result.policyNo
        ? `${prefix}-${result.policyNo}-${ts}.pdf`
        : `${prefix}-${ts}.pdf`;
      setSuggestedFileName(fname);
      setParseMeta({
        matchedField: result.matchedField,
        responseCode: result.responseCode,
        errorMessage: result.errorMessage,
        policyNo: result.policyNo,
        pageCountEstimate: result.pageCountEstimate,
      });
      setErrorMsg(null);
      setResponse({
        status: 200,
        statusText: result.responseCode ? `LOCAL · ${result.responseCode}` : "LOCAL PARSE",
        ok: true,
        elapsedMs,
        contentType:
          result.sourceType === "base64_json" ? "application/json (本地解析)" : "application/pdf (本地解码)",
        sizeBytes: result.pdfBytesLen,
        headers: [],
        bodyText: result.displayJson ?? raw,
        isPdf: true,
        pdfSource: result.sourceType,
        pdfBase64: result.pdfBase64,
        pdfBytesLen: result.pdfBytesLen,
        extractedPolicyNo: result.policyNo,
      });

      if (curPreview.autoSwitch) {
        setResTab("preview");
      }

      if (parseAutoSave) {
        void api
          .savePolicyPdfFile({
            filename: fname,
            pdfBase64: result.pdfBase64,
          })
          .then((savedPath) => {
            toast.success(`已解析并保存 PDF：${fname}`, {
              action: {
                label: "打开文件",
                onClick: () => {
                  void api.openLocalPath(savedPath).catch((e) => toast.error(String(e)));
                },
              },
            });
          })
          .catch((err) => {
            toast.error(`自动保存 PDF 失败: ${String(err)}`);
          });
      } else if (result.truncatedLikely) {
        toast.warning("已解码 PDF，但尾部缺少 %%EOF，原始 JSON / Base64 可能被截断");
      } else if (!result.isPdfHeader) {
        toast.warning("Base64 解码完成，但内容不以 %PDF- 开头");
      } else {
        toast.success(`解析成功：${fmtBytes(result.pdfBytesLen)}${result.pdfVersion ? ` · PDF ${result.pdfVersion}` : ""}`);
      }
    },
    [pasteInput, parseAutoSave],
  );

  const handlePasteFromClipboardAndParse = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        toast.warning("剪贴板为空");
        return;
      }
      setPasteInput(text);
      handleParseLocalJsonOrBase64(text);
    } catch (e) {
      toast.error(`读取剪贴板失败: ${String(e)}`);
    }
  };

  const handleImportParseFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      setPasteInput(text);
      handleParseLocalJsonOrBase64(text);
    } catch (e) {
      toast.error(`读取文件失败: ${String(e)}`);
    }
  };

  const handleSend = useCallback(async () => {
    const url = preview.url.trim();
    if (!url) {
      toast.warning("请输入接口地址");
      return;
    }
    const parsedTimeout = Number(timeoutInput.trim());
    const effectiveTimeoutMs =
      Number.isFinite(parsedTimeout) && parsedTimeout >= 1000
        ? Math.min(120000, Math.round(parsedTimeout))
        : preview.timeoutMs || 30000;
    setTimeoutInput(String(effectiveTimeoutMs));
    const snapshotPreview: PolicyPreviewState = syncActivePresetDraft({
      ...preview,
      timeoutMs: effectiveTimeoutMs,
    });
    previewRef.current = snapshotPreview;
    setPreview(snapshotPreview);

    setSending(true);
    setResponse(null);
    setErrorMsg(null);
    setParseMeta(null);

    const t0 = performance.now();
    try {
      const res = await api.policyHttpRequest({
        method: snapshotPreview.method,
        url,
        params: snapshotPreview.params,
        headers: snapshotPreview.headers,
        bodyType: snapshotPreview.bodyType,
        rawBody:
          snapshotPreview.bodyType === "graphql"
            ? snapshotPreview.graphqlBody
            : snapshotPreview.rawBody,
        formData: snapshotPreview.formData,
        urlencoded: snapshotPreview.urlencoded,
        binaryFilePath: snapshotPreview.bodyType === "binary" ? binaryFilePath || null : null,
        binaryBase64: null,
        timeoutMs: effectiveTimeoutMs,
      });

      setResponse(res);
      const reqPolicyNo =
        res.extractedPolicyNo || extractPolicyNoFromRaw(snapshotPreview.rawBody);

      if (res.isPdf && res.pdfBase64) {
        const ts = formatCompactTimestamp();
        const prefix = (snapshotPreview.filePrefix || "电子保函").trim() || "电子保函";
        const fname = reqPolicyNo
          ? `${prefix}-${reqPolicyNo}-${ts}.pdf`
          : `${prefix}-${ts}.pdf`;
        setSuggestedFileName(fname);

        if (snapshotPreview.autoSwitch) {
          setResTab("preview");
        }
        if (snapshotPreview.autoDownload) {
          void api
            .savePolicyPdfFile({
              filename: fname,
              pdfBase64: res.pdfBase64,
            })
            .then((savedPath) => {
              toast.success(`已自动下载 PDF：${fname}`, {
                action: {
                  label: "打开文件",
                  onClick: () => {
                    void api.openLocalPath(savedPath).catch((e) => toast.error(String(e)));
                  },
                },
              });
            })
            .catch((err) => {
              toast.error(`自动保存 PDF 失败: ${String(err)}`);
            });
        }
      }

      await persistSnapshot(snapshotPreview, {
        id: `pv-${Date.now()}`,
        source: "preview",
        policyNo: reqPolicyNo,
        kind: snapshotPreview.preset,
        jointBusinessCode: "",
        url,
        savedAt: new Date().toLocaleString("zh-CN"),
        ok: res.isPdf || res.ok,
        note: res.isPdf
          ? `HTTP ${res.status} · PDF (${fmtBytes(res.pdfBytesLen)})`
          : `HTTP ${res.status} · ${fmtBytes(res.sizeBytes)}`,
      });
    } catch (err) {
      const elapsedMs = Math.round(performance.now() - t0);
      setErrorMsg({ msg: String(err), elapsedMs });
      setResTab("response");
      await persistSnapshot(snapshotPreview, {
        id: `pv-${Date.now()}`,
        source: "preview",
        policyNo: extractPolicyNoFromRaw(snapshotPreview.rawBody),
        kind: snapshotPreview.preset,
        jointBusinessCode: "",
        url,
        savedAt: new Date().toLocaleString("zh-CN"),
        ok: false,
        note: String(err),
      });
    } finally {
      setSending(false);
    }
  }, [preview, timeoutInput, binaryFilePath, persistSnapshot]);

  const sendRef = useRef(handleSend);
  useEffect(() => {
    sendRef.current = handleSend;
  }, [handleSend]);

  const parseRef = useRef(handleParseLocalJsonOrBase64);
  useEffect(() => {
    parseRef.current = handleParseLocalJsonOrBase64;
  }, [handleParseLocalJsonOrBase64]);

  const workModeRef = useRef(workMode);
  useEffect(() => {
    workModeRef.current = workMode;
  }, [workMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (workModeRef.current === "parse") {
          parseRef.current();
        } else {
          void sendRef.current();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const updateKvList = (
    listKey: "params" | "headers" | "formData" | "urlencoded",
    idx: number,
    patch: Partial<PolicyKvEntry>,
  ) => {
    updatePreview((prev) => {
      const next = [...prev[listKey]];
      if (!next[idx]) return prev;
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, [listKey]: next };
    });
  };

  const addKvRow = (listKey: "params" | "headers" | "formData" | "urlencoded") => {
    updatePreview((prev) => ({
      ...prev,
      [listKey]: [...prev[listKey], { on: true, key: "", value: "" }],
    }));
  };

  const removeKvRow = (
    listKey: "params" | "headers" | "formData" | "urlencoded",
    idx: number,
  ) => {
    updatePreview((prev) => ({
      ...prev,
      [listKey]: prev[listKey].filter((_, i) => i !== idx),
    }));
  };

  const renderKvTable = (
    listKey: "params" | "headers" | "formData" | "urlencoded",
    keyPh: string,
    valPh: string,
  ) => {
    const rows = preview[listKey];
    return (
      <div className="space-y-2">
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <div className="grid grid-cols-[32px_1fr_1fr_28px] border-b border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-400">
            <span />
            <span>KEY</span>
            <span>VALUE</span>
            <span />
          </div>
          {rows.length === 0 ? (
            <div className="py-3 text-center text-[11px] text-slate-400">暂无条目</div>
          ) : (
            rows.map((row, idx) => (
              <div
                key={idx}
                className="grid grid-cols-[32px_1fr_1fr_28px] items-center border-b border-slate-100 last:border-b-0"
              >
                <div className="flex justify-center border-r border-slate-100 py-1.5">
                  <input
                    type="checkbox"
                    checked={row.on}
                    onChange={(e) => updateKvList(listKey, idx, { on: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600"
                  />
                </div>
                <input
                  type="text"
                  value={row.key}
                  onChange={(e) => updateKvList(listKey, idx, { key: e.target.value })}
                  placeholder={keyPh}
                  className="w-full border-r border-slate-100 px-2 py-1.5 font-mono text-[11px] text-slate-800 focus:bg-blue-50/30 focus:outline-none"
                />
                <input
                  type="text"
                  value={row.value}
                  onChange={(e) => updateKvList(listKey, idx, { value: e.target.value })}
                  placeholder={valPh}
                  className="w-full border-r border-slate-100 px-2 py-1.5 font-mono text-[11px] text-slate-800 focus:bg-blue-50/30 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => removeKvRow(listKey, idx)}
                  className="flex h-full items-center justify-center text-slate-300 hover:text-red-500"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
        <button
          type="button"
          onClick={() => addKvRow(listKey)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
        >
          <Plus className="h-3 w-3" />
          <span>添加行</span>
        </button>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-[580px] flex-col gap-3">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-2xs">
            <FileSearch className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-slate-900">保函/保单预览工具</h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                原生直连 · 免 CORS · 完整支持 Cookie
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              电子保函 / 电子保单接口调试、Base64 与 PDF 流自动解析预览及本地归档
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
            to="/work/policy-pipeline"
            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 font-medium text-blue-700 hover:bg-blue-100"
          >
            <span>一键出单流水线</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Main split */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-[440px_1fr]">
        {/* Left: API Request Config / Local JSON & Base64 PDF Parser */}
        <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-3 py-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setWorkMode("api")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                  workMode === "api"
                    ? "bg-blue-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Send className="h-3 w-3" />
                <span>API 接口调试</span>
              </button>
              <button
                type="button"
                onClick={() => setWorkMode("parse")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                  workMode === "parse"
                    ? "bg-blue-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <FileCode2 className="h-3 w-3" />
                <span>JSON / Base64 解析 PDF</span>
              </button>
            </div>
            {workMode === "api" ? (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3 w-3" />
                <span>重置</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPasteInput("");
                  handleClearResult();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                <Trash2 className="h-3 w-3" />
                <span>清空</span>
              </button>
            )}
          </div>

          {workMode === "parse" ? (
            <>
              <input
                ref={parseFileInputRef}
                type="file"
                accept=".json,.txt,.log,.b64,application/json,text/plain"
                className="hidden"
                onChange={(e) => void handleImportParseFile(e.target.files?.[0])}
              />
              <div
                className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleImportParseFile(file);
                }}
              >
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-blue-700">
                      业务类型与导出命名前缀
                    </span>
                    <div className="flex items-center gap-3 text-xs font-semibold text-slate-800">
                      <label className="flex cursor-pointer items-center gap-1">
                        <input
                          type="radio"
                          name="parsePresetPrefix"
                          checked={preview.preset !== "policy"}
                          onChange={() => handleSwitchBusinessPreset("guarantee")}
                          className="text-blue-600"
                        />
                        <span>电子保函</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-1">
                        <input
                          type="radio"
                          name="parsePresetPrefix"
                          checked={preview.preset === "policy"}
                          onChange={() => handleSwitchBusinessPreset("policy")}
                          className="text-blue-600"
                        />
                        <span>电子保单</span>
                      </label>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={preview.filePrefix}
                    onChange={(e) =>
                      updatePreview((p) => ({ ...p, filePrefix: e.target.value }))
                    }
                    placeholder="下载文件名前缀（如：电子保单 / 电子保函）"
                    className="w-full rounded-lg border border-blue-200/80 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handlePasteFromClipboardAndParse()}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    <span>剪贴板粘贴并解析</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => parseFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Upload className="h-3.5 w-3.5 text-slate-500" />
                    <span>导入 JSON / TXT 文件</span>
                  </button>
                </div>

                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-2.5 py-1.5">
                    <span className="text-[10px] font-bold tracking-wider text-slate-500">
                      粘贴接口返回 JSON 或纯 Base64（支持拖拽 .json / .txt）
                    </span>
                    {pasteInput.length > 0 && (
                      <span className="lw-nums text-[10px] text-slate-400">
                        {fmtBytes(pasteInput.length)}
                      </span>
                    )}
                  </div>
                  <textarea
                    rows={12}
                    value={pasteInput}
                    onChange={(e) => setPasteInput(e.target.value)}
                    onPaste={(e) => {
                      if (!parseAutoRun) return;
                      const pasted = e.clipboardData.getData("text");
                      if (pasted && pasted.trim().length >= 32) {
                        window.setTimeout(() => handleParseLocalJsonOrBase64(pasted), 0);
                      }
                    }}
                    placeholder={'支持直接粘贴完整响应 JSON，例如：\n{\n  "responseCode": "0000",\n  "errorMessage": "success",\n  "base64FileData": "JVBERi0xLjQK..."\n}\n\n也支持纯 Base64 字符串或 data:application/pdf;base64,...'}
                    className="w-full resize-y bg-slate-50/70 p-2.5 font-mono text-[11px] leading-relaxed text-slate-800 focus:bg-white focus:outline-none"
                  />
                </div>

                {parseMeta && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 text-[11px]">
                    {parseMeta.matchedField && (
                      <span className="rounded-md bg-white px-2 py-0.5 font-mono font-medium text-blue-700 shadow-2xs">
                        字段: {parseMeta.matchedField}
                      </span>
                    )}
                    {parseMeta.responseCode && (
                      <span className="rounded-md bg-white px-2 py-0.5 font-mono font-medium text-emerald-700 shadow-2xs">
                        code: {parseMeta.responseCode}
                        {parseMeta.errorMessage ? ` · ${parseMeta.errorMessage}` : ""}
                      </span>
                    )}
                    {parseMeta.policyNo && (
                      <span className="rounded-md bg-white px-2 py-0.5 font-mono font-medium text-indigo-700 shadow-2xs">
                        单号: {parseMeta.policyNo}
                      </span>
                    )}
                  </div>
                )}

                <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/50 p-2.5">
                  <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700">
                    <input
                      type="checkbox"
                      checked={parseAutoRun}
                      onChange={(e) => setParseAutoRun(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>粘贴后自动解析并渲染 PDF</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700">
                    <input
                      type="checkbox"
                      checked={preview.autoSwitch}
                      onChange={(e) =>
                        updatePreview((p) => ({ ...p, autoSwitch: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>解析成功后自动切换至「PDF 预览」标签</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700">
                    <input
                      type="checkbox"
                      checked={parseAutoSave}
                      onChange={(e) => setParseAutoSave(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>解析后自动保存至「工作/保单预览」归档目录</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => handleParseLocalJsonOrBase64()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>解析并预览 PDF (Ctrl+Enter)</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearResult}
                  title="清空右侧预览"
                  className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 text-xs">
            {/* Business Preset */}
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-2.5">
              <div className="mb-1.5 text-[11px] font-semibold text-blue-700">
                快捷切换业务类型
              </div>
              <div className="flex items-center gap-5 text-xs font-semibold text-slate-800">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="policyPreset"
                    checked={preview.preset !== "policy"}
                    onChange={() => handleSwitchBusinessPreset("guarantee")}
                    className="text-blue-600"
                  />
                  <span>电子保函</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="policyPreset"
                    checked={preview.preset === "policy"}
                    onChange={() => handleSwitchBusinessPreset("policy")}
                    className="text-blue-600"
                  />
                  <span>电子保单</span>
                </label>
              </div>
            </div>

            {/* Method + URL */}
            <div className="space-y-1">
              <span className="block text-[11px] font-semibold text-slate-600">请求地址</span>
              <div className="flex gap-1.5">
                <select
                  value={preview.method}
                  onChange={(e) => updatePreview((p) => ({ ...p, method: e.target.value }))}
                  className="w-24 shrink-0 rounded-lg border border-slate-200 bg-orange-50 px-2 py-2 text-center font-mono text-xs font-bold text-orange-700 focus:border-blue-500 focus:outline-none"
                >
                  {["POST", "GET", "PUT", "PATCH", "DELETE"].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <input
                  type="url"
                  value={preview.url}
                  onChange={(e) => updatePreview((p) => ({ ...p, url: e.target.value }))}
                  placeholder="http://9.23.28.27:8080/..."
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-2 font-mono text-[11px] text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Params / Headers / Body Tabs */}
            <div>
              <div className="flex border-b border-slate-200">
                <button
                  type="button"
                  onClick={() => setReqTab("params")}
                  className={`border-b-2 px-3 py-1.5 text-xs font-medium transition ${
                    reqTab === "params"
                      ? "border-blue-600 font-semibold text-blue-600"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Params
                  {enabledParamCount > 0 && (
                    <span className="ml-1 rounded-full bg-blue-100 px-1.5 text-[10px] font-bold text-blue-700">
                      {enabledParamCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setReqTab("headers")}
                  className={`border-b-2 px-3 py-1.5 text-xs font-medium transition ${
                    reqTab === "headers"
                      ? "border-blue-600 font-semibold text-blue-600"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Headers
                  <span className="ml-1 rounded-full bg-blue-100 px-1.5 text-[10px] font-bold text-blue-700">
                    {enabledHeaderCount}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setReqTab("body")}
                  className={`flex items-center gap-1.5 border-b-2 px-3 py-1.5 text-xs font-medium transition ${
                    reqTab === "body"
                      ? "border-blue-600 font-semibold text-blue-600"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <span>Body</span>
                  {preview.bodyType !== "none" && (
                    <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                  )}
                </button>
              </div>

              <div className="pt-2.5">
                {reqTab === "params" && renderKvTable("params", "Query Key", "Value")}
                {reqTab === "headers" && renderKvTable("headers", "Header Key", "Header Value")}
                {reqTab === "body" && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          "none",
                          "form-data",
                          "urlencoded",
                          "raw",
                          "binary",
                          "graphql",
                        ] as PolicyBodyType[]
                      ).map((bt) => (
                        <button
                          key={bt}
                          type="button"
                          onClick={() => handleBodyTypeChange(bt)}
                          className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                            preview.bodyType === bt
                              ? "bg-orange-100 font-bold text-orange-800"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {bt === "urlencoded" ? "x-www-form-urlencoded" : bt}
                        </button>
                      ))}

                      {preview.bodyType === "raw" && (
                        <select
                          value={preview.rawSubLabel}
                          onChange={(e) =>
                            handleRawSubChange(e.target.value as PolicyRawSubLabel)
                          }
                          className="ml-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-blue-600 focus:outline-none"
                        >
                          {RAW_SUBTYPE_OPTIONS.map((opt) => (
                            <option key={opt.label} value={opt.label}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {preview.bodyType === "none" && (
                      <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-[11px] text-slate-400">
                        此请求不包含 Body。
                      </div>
                    )}

                    {preview.bodyType === "form-data" &&
                      renderKvTable("formData", "Field Key", "Value")}

                    {preview.bodyType === "urlencoded" &&
                      renderKvTable("urlencoded", "Key", "Value")}

                    {preview.bodyType === "raw" && (
                      <div className="overflow-hidden rounded-lg border border-slate-200">
                        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-2.5 py-1">
                          <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                            {preview.rawSubLabel} · {getRawSubContentType(preview.rawSubLabel)}
                          </span>
                          <div className="flex items-center gap-2">
                            {rawJsonStatus === "valid" && (
                              <span className="text-[10px] font-semibold text-emerald-600">
                                JSON 合法
                              </span>
                            )}
                            {rawJsonStatus === "invalid" && (
                              <span className="text-[10px] font-semibold text-red-600">
                                JSON 语法错误
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={handleFormatRawBody}
                              className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
                            >
                              格式化
                            </button>
                          </div>
                        </div>
                        <textarea
                          rows={9}
                          value={preview.rawBody}
                          onChange={(e) =>
                            updatePreview((p) => ({ ...p, rawBody: e.target.value }))
                          }
                          className="w-full resize-y bg-slate-50/70 p-2.5 font-mono text-[11.5px] leading-relaxed text-slate-800 focus:bg-white focus:outline-none"
                        />
                      </div>
                    )}

                    {preview.bodyType === "binary" && (
                      <div className="space-y-2 rounded-lg border-2 border-dashed border-slate-200 p-4 text-center">
                        <div className="text-[11px] text-slate-500">
                          {binaryFilePath ? (
                            <span className="font-mono text-slate-800">{binaryFilePath}</span>
                          ) : (
                            "选择要以二进制上传的本地文件"
                          )}
                        </div>
                        <div className="flex justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handlePickBinaryFile()}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Upload className="h-3 w-3" />
                            <span>选择文件</span>
                          </button>
                          {binaryFilePath && (
                            <button
                              type="button"
                              onClick={() => setBinaryFilePath("")}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-500 hover:bg-slate-50"
                            >
                              清除
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {preview.bodyType === "graphql" && (
                      <div className="overflow-hidden rounded-lg border border-slate-200">
                        <div className="border-b border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-bold tracking-wider text-slate-400">
                          GRAPHQL
                        </div>
                        <textarea
                          rows={7}
                          value={preview.graphqlBody}
                          onChange={(e) =>
                            updatePreview((p) => ({ ...p, graphqlBody: e.target.value }))
                          }
                          placeholder="query { }"
                          className="w-full resize-y bg-slate-50/70 p-2.5 font-mono text-[11.5px] leading-relaxed text-slate-800 focus:bg-white focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Advanced settings */}
            <details className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-2.5">
              <summary className="cursor-pointer text-[11px] font-semibold text-slate-600 select-none">
                高级设置
              </summary>
              <div className="mt-2.5 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] text-slate-500">超时 (ms)</span>
                    <input
                      type="number"
                      min={1000}
                      max={120000}
                      value={timeoutInput}
                      onChange={(e) => setTimeoutInput(e.target.value)}
                      onBlur={() => {
                        const n = Number(timeoutInput.trim());
                        if (!timeoutInput.trim() || !Number.isFinite(n)) {
                          setTimeoutInput(String(preview.timeoutMs));
                          return;
                        }
                        const clamped = Math.max(1000, Math.min(120000, Math.round(n)));
                        setTimeoutInput(String(clamped));
                        updatePreview((p) => ({ ...p, timeoutMs: clamped }));
                      }}
                      className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] focus:border-blue-500 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">下载文件名前缀</span>
                    <input
                      type="text"
                      value={preview.filePrefix}
                      onChange={(e) =>
                        updatePreview((p) => ({ ...p, filePrefix: e.target.value }))
                      }
                      placeholder="电子保函"
                      className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] focus:border-blue-500 focus:outline-none"
                    />
                  </label>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={preview.autoDownload}
                    onChange={(e) =>
                      updatePreview((p) => ({ ...p, autoDownload: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>接收到 PDF 后自动保存至「工作/保单预览」目录</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={preview.autoSwitch}
                    onChange={(e) =>
                      updatePreview((p) => ({ ...p, autoSwitch: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>自动切换至 PDF 预览标签</span>
                </label>
              </div>
            </details>

            {/* Recent History */}
            {previewHistory.length > 0 && (
              <details className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-2.5">
                <summary className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-600 select-none">
                  <History className="h-3.5 w-3.5" />
                  <span>最近调试记录 ({previewHistory.length})</span>
                </summary>
                <div className="mt-2 max-h-32 space-y-1 overflow-y-auto">
                  {previewHistory.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        updatePreview((p) => ({
                          ...p,
                          url: h.url || p.url,
                        }));
                        toast.info("已回填历史请求地址");
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200/70 bg-white px-2.5 py-1.5 text-left text-[11px] hover:border-blue-200 hover:bg-blue-50/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono font-semibold text-slate-800">
                          {h.policyNo || h.url}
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

          <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
            <button
              type="button"
              disabled={sending}
              onClick={() => void handleSend()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {sending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>{sending ? "请求中..." : "发送请求 (Ctrl+Enter)"}</span>
            </button>
            <button
              type="button"
              onClick={handleClearResult}
              title="清空响应"
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
            </>
          )}
        </div>

        {/* Right: Response & PDF Preview */}
        <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center border-b border-slate-200 px-4">
            <button
              type="button"
              onClick={() => setResTab("response")}
              className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition ${
                resTab === "response"
                  ? "border-blue-600 font-semibold text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <span>响应结果</span>
              {(response || errorMsg) && (
                <span
                  className={`rounded-full px-1.5 py-0 text-[10px] font-bold ${
                    errorMsg || (response && !response.ok)
                      ? "bg-red-100 text-red-700"
                      : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  {errorMsg ? "ERR" : response?.status}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setResTab("preview")}
              className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition ${
                resTab === "preview"
                  ? "border-blue-600 font-semibold text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <span>PDF 预览</span>
              {response?.isPdf && (
                <span className="rounded-full bg-emerald-100 px-1.5 py-0 text-[10px] font-bold text-emerald-700">
                  PDF
                </span>
              )}
            </button>
          </div>

          {resTab === "response" && (
            <div className="flex min-h-0 flex-1 flex-col p-4">
              {!response && !errorMsg ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-100 text-blue-600">
                    <Send className="h-6 w-6" />
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    {workMode === "parse" ? "尚未解析 PDF 数据" : "尚未发送请求"}
                  </div>
                  <div className="max-w-xs text-xs text-slate-500">
                    {workMode === "parse"
                      ? "在左侧粘贴包含 base64FileData 的 JSON 响应或纯 Base64 字符串，即可本地解码渲染并下载 PDF。"
                      : "在左侧选择「电子保函」或「电子保单」，确认 Headers 与 Body 后点击发送，或切换至「JSON / Base64 解析 PDF」直接离线解析。"}
                  </div>
                </div>
              ) : errorMsg ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
                      请求异常
                    </span>
                    <span className="lw-nums rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                      {errorMsg.elapsedMs} ms
                    </span>
                  </div>
                  <div className="rounded-xl border border-red-200 bg-red-50 p-4 font-mono text-xs text-red-700 whitespace-pre-wrap break-all">
                    {errorMsg.msg}
                  </div>
                </div>
              ) : (
                response && (
                  <div className="flex min-h-0 flex-1 flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`rounded-full border px-3 py-0.5 font-semibold ${
                            response.ok
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-red-200 bg-red-50 text-red-700"
                          }`}
                        >
                          {response.status} {response.statusText}
                        </span>
                        <span className="lw-nums rounded-full border border-blue-200 bg-blue-50 px-3 py-0.5 font-semibold text-blue-700">
                          {response.elapsedMs} ms
                        </span>
                        <span className="lw-nums rounded-full border border-blue-200 bg-blue-50 px-3 py-0.5 font-semibold text-blue-700">
                          {fmtBytes(response.sizeBytes)}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] text-slate-600">
                          {response.contentType.split(";")[0] || "—"}
                        </span>
                      </div>

                      {response.isPdf && (
                        <button
                          type="button"
                          onClick={() => setResTab("preview")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>查看 PDF 预览</span>
                        </button>
                      )}
                    </div>

                    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200">
                      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-1.5">
                        <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                          Response Body
                          {foldedBody.folded && "（已自动折叠 Base64）"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const raw =
                                response.bodyText ||
                                `[二进制 PDF 数据，共 ${response.pdfBytesLen} 字节]`;
                              void navigator.clipboard
                                .writeText(raw)
                                .then(() => toast.success("已复制响应内容"));
                            }}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100"
                          >
                            <Copy className="h-3 w-3" />
                            <span>复制</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setResWrap((w) => !w)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100"
                          >
                            <WrapText className="h-3 w-3" />
                            <span>{resWrap ? "不换行" : "自动换行"}</span>
                          </button>
                        </div>
                      </div>
                      <pre
                        className={`min-h-0 flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed text-slate-800 ${
                          resWrap ? "whitespace-pre-wrap break-all" : "whitespace-pre"
                        }`}
                      >
                        {response.isPdf && !response.bodyText
                          ? `✅ 接口直接返回了二进制 PDF 文件流（${fmtBytes(response.pdfBytesLen)}），请切换至「PDF 预览」标签查看或下载。`
                          : foldedBody.display || "(空响应体)"}
                      </pre>
                    </div>
                  </div>
                )
              )}
            </div>
          )}

          {resTab === "preview" && (
            <div className="flex min-h-0 flex-1 flex-col p-4">
              <PolicyPdfPreview
                pdfBase64={response?.isPdf ? response.pdfBase64 : null}
                pdfBytesLen={response?.pdfBytesLen}
                pdfSource={response?.pdfSource}
                pageCountOverride={parseMeta?.pageCountEstimate ?? undefined}
                suggestedFileName={suggestedFileName}
                emptyTitle="暂无 PDF 预览"
                emptyDesc="接口返回 PDF 流或包含 base64FileData 字段后，系统将自动解码并在此渲染 PDF。"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
