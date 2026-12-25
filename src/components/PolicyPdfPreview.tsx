import { useEffect, useMemo, useRef, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  Maximize2,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../lib/api";
import { decodeBase64ToBytes, fmtBytes, inspectPdfBytes } from "../lib/policyTools";
import { isTauriRuntime } from "../lib/runtimePlatform";

interface PolicyPdfPreviewProps {
  pdfBase64: string | null;
  pdfBytesLen?: number;
  pdfSource?: string;
  suggestedFileName: string;
  emptyTitle: string;
  emptyDesc: string;
  pageCountOverride?: number | null;
  hideArchiveDir?: boolean;
}

export function PolicyPdfPreview({
  pdfBase64,
  pdfBytesLen,
  pdfSource,
  suggestedFileName,
  emptyTitle,
  emptyDesc,
  pageCountOverride,
  hideArchiveDir = false,
}: PolicyPdfPreviewProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [savingPdf, setSavingPdf] = useState(false);
  const [openingExternal, setOpeningExternal] = useState(false);
  const isDesktop = isTauriRuntime();

  const blobData = useMemo(() => {
    if (!pdfBase64) return null;
    try {
      const { bytes, normalizedBase64 } = decodeBase64ToBytes(pdfBase64);
      const inspection = inspectPdfBytes(bytes);
      const effectiveBytes =
        inspection.isPdfHeader && inspection.pdfHeaderOffset > 0
          ? bytes.subarray(inspection.pdfHeaderOffset)
          : bytes;
      const blob = new Blob([new Uint8Array(effectiveBytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      return {
        url,
        size: effectiveBytes.length,
        normalizedBase64,
        inspection,
        error: null as string | null,
      };
    } catch (e) {
      return {
        url: "",
        size: 0,
        normalizedBase64: "",
        inspection: null,
        error: String(e instanceof Error ? e.message : e),
      };
    }
  }, [pdfBase64]);

  useEffect(() => {
    const url = blobData?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [blobData]);

  const triggerBrowserDownload = () => {
    if (!blobData?.url) return;
    const a = document.createElement("a");
    a.href = blobData.url;
    a.download = suggestedFileName?.toLowerCase().endsWith(".pdf")
      ? suggestedFileName
      : `${suggestedFileName || "policy"}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast.success(`已导出 PDF：${a.download}`);
  };

  const handleSaveAs = async () => {
    if (!pdfBase64 || !blobData?.normalizedBase64) return;
    if (!isDesktop) {
      triggerBrowserDownload();
      return;
    }
    try {
      const picked = await save({
        title: "另存为 PDF",
        defaultPath: suggestedFileName || "policy.pdf",
        filters: [{ name: "PDF 文档", extensions: ["pdf"] }],
      });
      if (!picked) return;
      setSavingPdf(true);
      const savedPath = await api.savePolicyPdfFile({
        filename: suggestedFileName,
        pdfBase64: blobData.normalizedBase64,
        targetPath: picked,
      });
      toast.success(`已保存 PDF：${savedPath}`, {
        action: {
          label: "打开文件",
          onClick: () => {
            void api.openLocalPath(savedPath).catch((err) => toast.error(String(err)));
          },
        },
      });
    } catch (e) {
      toast.error(`保存 PDF 失败: ${String(e)}`);
    } finally {
      setSavingPdf(false);
    }
  };

  const handleOpenExternal = async () => {
    if (!pdfBase64 || !blobData?.normalizedBase64) return;
    if (!isDesktop) {
      if (blobData.url) {
        window.open(blobData.url, "_blank", "noopener,noreferrer");
      }
      return;
    }
    setOpeningExternal(true);
    try {
      await api.openPolicyPdfFile(suggestedFileName, blobData.normalizedBase64);
    } catch (e) {
      toast.error(`调用系统阅读器失败: ${String(e)}`);
    } finally {
      setOpeningExternal(false);
    }
  };

  const handleFullscreen = () => {
    const el = frameRef.current;
    if (!el) return;
    const req =
      el.requestFullscreen ??
      (el as unknown as { webkitRequestFullscreen?: () => Promise<void> })
        .webkitRequestFullscreen;
    if (req) {
      void Promise.resolve(req.call(el)).catch((e) => {
        toast.error(`进入全屏失败: ${String(e)}`);
      });
    }
  };

  if (!pdfBase64) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-100 text-blue-600 shadow-2xs">
          <FileText className="h-7 w-7" />
        </div>
        <div className="text-sm font-semibold text-slate-900">{emptyTitle}</div>
        <div className="max-w-sm text-xs leading-relaxed text-slate-500">{emptyDesc}</div>
      </div>
    );
  }

  if (blobData?.error || !blobData?.url) {
    return (
      <div className="m-4 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
        PDF Base64 解析失败：{blobData?.error || "未知错误"}
      </div>
    );
  }

  const sizeBytes = pdfBytesLen && pdfBytesLen > 0 ? pdfBytesLen : blobData.size;
  const pageCount = pageCountOverride ?? blobData.inspection?.pageCountEstimate ?? null;
  const pdfVersion = blobData.inspection?.pdfVersion;
  const isPdfHeader = blobData.inspection?.isPdfHeader ?? true;
  const truncatedLikely = blobData.inspection?.truncatedLikely ?? false;
  const sourceLabel =
    pdfSource === "binary"
      ? "二进制 PDF 流"
      : pdfSource === "base64_json"
        ? "JSON Base64 解码"
        : pdfSource === "raw_base64"
          ? "纯 Base64 解码"
          : pdfSource === "data_uri"
            ? "Data URI 解码"
            : "PDF 文档";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="lw-nums inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-medium text-slate-700">
            {fmtBytes(sizeBytes)}
          </span>
          {pdfVersion && (
            <span className="lw-nums inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 font-medium text-indigo-700">
              PDF {pdfVersion}
            </span>
          )}
          {pageCount && pageCount > 0 && (
            <span className="lw-nums inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-medium text-slate-700">
              {pageCount} 页
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-medium text-blue-700">
            {sourceLabel}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium ${
              !isPdfHeader || truncatedLikely
                ? "border-amber-200 bg-amber-50 text-amber-700"
                : "border-emerald-200 bg-emerald-50 text-emerald-700"
            }`}
          >
            {!isPdfHeader || truncatedLikely ? (
              <AlertTriangle className="h-3 w-3" />
            ) : (
              <CheckCircle2 className="h-3 w-3" />
            )}
            <span>
              {!isPdfHeader ? "非标准 PDF 头" : truncatedLikely ? "内容可能被截断" : "解析成功"}
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={openingExternal}
            onClick={() => void handleOpenExternal()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {openingExternal ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ExternalLink className="h-3.5 w-3.5 text-blue-600" />
            )}
            <span>{isDesktop ? "系统阅读器打开" : "新窗口打开"}</span>
          </button>

          <button
            type="button"
            onClick={handleFullscreen}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Maximize2 className="h-3.5 w-3.5 text-slate-500" />
            <span>全屏</span>
          </button>

          {isDesktop && !hideArchiveDir && (
            <button
              type="button"
              onClick={() => void api.openPolicyPdfDir().catch((e) => toast.error(String(e)))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FolderOpen className="h-3.5 w-3.5 text-slate-500" />
              <span>导出目录</span>
            </button>
          )}

          <button
            type="button"
            disabled={savingPdf}
            onClick={() => void handleSaveAs()}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {savingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>另存为 PDF</span>
          </button>
        </div>
      </div>

      {(!isPdfHeader || truncatedLikely) && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span>
            {!isPdfHeader
              ? "解码后的字节流未以 %PDF- 开头，可能不是标准 PDF 文档（请确认 base64FileData 字段内容）。"
              : "检测到 PDF 尾部缺少 %%EOF 结束标记，粘贴或导出的 Base64 字符串可能已被截断，请核对原始 JSON 是否完整。"}
          </span>
        </div>
      )}

      <div
        ref={frameRef}
        className="min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-300 bg-[#525659] shadow-sm"
      >
        <embed
          key={blobData.url}
          type="application/pdf"
          src={`${blobData.url}#toolbar=1&navpanes=0`}
          className="block h-full w-full"
        />
      </div>

      <div className="text-[11px] text-slate-400">
        提示：若浏览器内核未内嵌渲染 PDF，可点击上方「{isDesktop ? "系统阅读器打开" : "新窗口打开"}」或「另存为 PDF」直接查看。
      </div>
    </div>
  );
}
