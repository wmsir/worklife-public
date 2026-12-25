import { useRef, useState } from "react";
import { PDFDocument } from "pdf-lib";
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Copy,
  Download,
  FileCode2,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { PolicyPdfPreview } from "../PolicyPdfPreview";
import {
  type ParsedPolicyPdfResult,
  decodeBase64ToBytes,
  formatCompactTimestamp,
  parsePolicyPdfInput,
} from "../../lib/policyTools";
import { copyToClipboard, downloadBlob, downloadTextFile, formatBytes } from "./helpers";

function parsePageSpec(spec: string, totalPages: number): number[] {
  const out: number[] = [];
  for (const seg of spec.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean)) {
    if (seg.includes("-")) {
      const [aRaw, bRaw] = seg.split("-");
      const a = Math.max(1, Number(aRaw) || 1);
      const b = Math.min(totalPages, Number(bRaw) || totalPages);
      for (let p = a; p <= b; p += 1) out.push(p - 1);
    } else {
      const p = Number(seg);
      if (Number.isInteger(p) && p >= 1 && p <= totalPages) out.push(p - 1);
    }
  }
  return Array.from(new Set(out));
}

/* ==================== 48. PDF 页面提取与拆分器 ==================== */
function PdfPageExtractorTool() {
  const [fileInfo, setFileInfo] = useState<{ name: string; pages: number; bytes: Uint8Array } | null>(null);
  const [rangeSpec, setRangeSpec] = useState("1-3");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
      const count = doc.getPageCount();
      setFileInfo({ name: file.name, pages: count, bytes: buf });
      setRangeSpec(count > 1 ? `1-${Math.min(3, count)}` : "1");
      toast.success(`已载入 ${file.name}（共 ${count} 页）`);
    } catch (e) {
      toast.error(`读取 PDF 失败: ${String(e)}`);
    }
  };

  const handleExtract = async () => {
    if (!fileInfo) return;
    const indices = parsePageSpec(rangeSpec, fileInfo.pages);
    if (indices.length === 0) {
      toast.error(`页码范围无效（文档共 ${fileInfo.pages} 页）`);
      return;
    }
    setBusy(true);
    try {
      const src = await PDFDocument.load(fileInfo.bytes, { ignoreEncryption: true });
      const dst = await PDFDocument.create();
      const copied = await dst.copyPages(src, indices);
      copied.forEach((p) => dst.addPage(p));
      const outBytes = await dst.save();
      downloadBlob(
        new Blob([outBytes.buffer as ArrayBuffer], { type: "application/pdf" }),
        `${fileInfo.name.replace(/\.pdf$/i, "")}_p${rangeSpec.replace(/[^0-9,-]/g, "")}.pdf`,
      );
      toast.success(`已本地提取 ${indices.length} 页并导出`);
    } catch (e) {
      toast.error(`提取失败: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <input ref={fileRef} type="file" accept="application/pdf" className="hidden" onChange={(e) => void onPick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-medium text-white hover:bg-blue-700">
          <Upload className="h-3.5 w-3.5" />
          <span>选择本地 PDF</span>
        </button>
        {fileInfo && (
          <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700">
            {fileInfo.name} · 共 <strong>{fileInfo.pages}</strong> 页 ({formatBytes(fileInfo.bytes.byteLength)})
          </span>
        )}
      </div>
      {fileInfo ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <label className="block">
            <span className="font-semibold text-slate-700">提取页码范围（例如：1-3, 5, 8-10）</span>
            <input value={rangeSpec} onChange={(e) => setRangeSpec(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void handleExtract()} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
              <Download className="h-3.5 w-3.5" />
              <span>提取并下载新 PDF</span>
            </button>
            <button type="button" onClick={() => setRangeSpec("1")} className="rounded-xl border border-slate-200 px-3 py-2 hover:bg-slate-50">仅首页</button>
            {fileInfo.pages > 1 && (
              <button type="button" onClick={() => setRangeSpec(Array.from({ length: fileInfo.pages }, (_, i) => i + 1).filter((p) => p % 2 === 1).join(","))} className="rounded-xl border border-slate-200 px-3 py-2 hover:bg-slate-50">
                仅奇数页
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-12 text-center text-slate-400">
          基于 pdf-lib 纯本地解析拆分，机密合同/发票零上传
        </div>
      )}
    </div>
  );
}

/* ==================== 49. 多 PDF 文档合并器 ==================== */
interface MergeItem {
  id: string;
  name: string;
  pages: number;
  bytes: Uint8Array;
}

function PdfMergerTool() {
  const [items, setItems] = useState<MergeItem[]>([]);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const onAdd = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: MergeItem[] = [];
    for (const f of Array.from(files)) {
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        added.push({ id: crypto.randomUUID(), name: f.name, pages: doc.getPageCount(), bytes });
      } catch (e) {
        toast.error(`跳过 ${f.name}: ${String(e)}`);
      }
    }
    setItems((prev) => [...prev, ...added]);
  };

  const move = (idx: number, dir: -1 | 1) => {
    setItems((prev) => {
      const next = [...prev];
      const swap = idx + dir;
      if (swap < 0 || swap >= next.length) return prev;
      [next[idx], next[swap]] = [next[swap], next[idx]];
      return next;
    });
  };

  const mergeAll = async () => {
    if (items.length < 2) {
      toast.warning("请至少添加 2 份 PDF 文件");
      return;
    }
    setBusy(true);
    try {
      const merged = await PDFDocument.create();
      for (const item of items) {
        const src = await PDFDocument.load(item.bytes, { ignoreEncryption: true });
        const pages = await merged.copyPages(src, src.getPageIndices());
        pages.forEach((p) => merged.addPage(p));
      }
      const out = await merged.save();
      downloadBlob(new Blob([out.buffer as ArrayBuffer], { type: "application/pdf" }), `merged_${items.length}_files.pdf`);
      toast.success(`已成功合并 ${items.length} 份 PDF（共 ${merged.getPageCount()} 页）`);
    } catch (e) {
      toast.error(`合并失败: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <input ref={fileRef} type="file" accept="application/pdf" multiple className="hidden" onChange={(e) => void onAdd(e.target.files)} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-medium text-white">
          <Upload className="h-3.5 w-3.5" />
          <span>添加 PDF（可多选）</span>
        </button>
        {items.length >= 2 && (
          <button type="button" disabled={busy} onClick={() => void mergeAll()} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white disabled:opacity-50">
            <Download className="h-3.5 w-3.5" />
            <span>合并导出（共 {items.reduce((s, x) => s + x.pages, 0)} 页）</span>
          </button>
        )}
        {items.length > 0 && (
          <button type="button" onClick={() => setItems([])} className="ml-auto rounded-xl border border-slate-200 px-3 py-2 text-slate-600 hover:bg-slate-50">清空列表</button>
        )}
      </div>

      {items.length > 0 ? (
        <div className="space-y-1.5">
          {items.map((item, idx) => (
            <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
              <div className="min-w-0">
                <span className="mr-2 font-mono text-slate-400">#{idx + 1}</span>
                <span className="font-semibold text-slate-800">{item.name}</span>
                <span className="ml-2 text-slate-400">{item.pages} 页 · {formatBytes(item.bytes.byteLength)}</span>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => move(idx, -1)} className="rounded-lg border border-slate-200 p-1 hover:bg-slate-50"><ArrowUp className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => move(idx, 1)} className="rounded-lg border border-slate-200 p-1 hover:bg-slate-50"><ArrowDown className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => setItems((p) => p.filter((x) => x.id !== item.id))} className="rounded-lg border border-slate-200 p-1 text-rose-600 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-12 text-center text-slate-400">
          支持多张电子发票、合同附件本地排序后一键合并
        </div>
      )}
    </div>
  );
}

/* ==================== 50. PDF 文本提取与字数统计 ==================== */
function extractReadablePdfStrings(bytes: Uint8Array): string {
  const latin = new TextDecoder("latin1").decode(bytes);
  const chunks: string[] = [];
  const regex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(latin)) !== null) {
    const cleaned = m[1]
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "")
      .replace(/\\t/g, "\t")
      .replace(/\\\(/g, "(")
      .replace(/\\\)/g, ")")
      .replace(/\\\\/g, "\\");
    if (cleaned.trim()) chunks.push(cleaned);
  }
  const tjArr = /\[([^\]]+)\]\s*TJ/g;
  while ((m = tjArr.exec(latin)) !== null) {
    const inner = Array.from(m[1].matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g))
      .map((x) => x[1].replace(/\\\(/g, "(").replace(/\\\)/g, ")"))
      .join("");
    if (inner.trim()) chunks.push(inner);
  }
  return chunks.join("\n").trim();
}

function PdfTextExtractorTool() {
  const [info, setInfo] = useState<{ name: string; pages: number; text: string; title: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const text = extractReadablePdfStrings(bytes);
      setInfo({
        name: file.name,
        pages: doc.getPageCount(),
        title: doc.getTitle() ?? "",
        text:
          text ||
          "（该 PDF 文本流采用 Flate/CID 压缩字体或为纯图片扫描件，未发现未压缩明文文本算子。可使用上方页面拆分或元数据脱敏功能。）",
      });
    } catch (e) {
      toast.error(`解析 PDF 失败: ${String(e)}`);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <input ref={fileRef} type="file" accept="application/pdf" className="hidden" onChange={(e) => void onPick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-medium text-white">
          <Upload className="h-3.5 w-3.5" />
          <span>选择 PDF 提取文本</span>
        </button>
        {info && (
          <>
            <span className="text-slate-600">{info.name} · {info.pages} 页 · 字符数 {info.text.length}</span>
            <button type="button" onClick={() => void copyToClipboard(info.text, "PDF 文本")} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <Copy className="h-3.5 w-3.5" />
              <span>复制文本</span>
            </button>
            <button type="button" onClick={() => downloadTextFile(info.text, `${info.name.replace(/\.pdf$/i, "")}.txt`)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">
              <Download className="h-3.5 w-3.5" />
              <span>导出 .txt</span>
            </button>
          </>
        )}
      </div>
      {info ? (
        <textarea readOnly rows={12} value={info.text} className="w-full rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs" />
      ) : (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-12 text-center text-slate-400">本地解析 PDF 文本流并统计字数，零云端上传</div>
      )}
    </div>
  );
}

/* ==================== 51. PDF 元数据检查与脱敏 ==================== */
function PdfMetadataSanitizerTool() {
  const [docInfo, setDocInfo] = useState<{
    name: string;
    bytes: Uint8Array;
    pages: number;
    meta: Record<string, string>;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      setDocInfo({
        name: file.name,
        bytes,
        pages: doc.getPageCount(),
        meta: {
          标题Title: doc.getTitle() ?? "(空)",
          作者Author: doc.getAuthor() ?? "(空)",
          主题Subject: doc.getSubject() ?? "(空)",
          关键词Keywords: doc.getKeywords() ?? "(空)",
          创建软件Creator: doc.getCreator() ?? "(空)",
          生成器Producer: doc.getProducer() ?? "(空)",
          创建时间: doc.getCreationDate()?.toISOString() ?? "(空)",
          修改时间: doc.getModificationDate()?.toISOString() ?? "(空)",
        },
      });
    } catch (e) {
      toast.error(`读取元数据失败: ${String(e)}`);
    }
  };

  const sanitizeAndExport = async () => {
    if (!docInfo) return;
    try {
      const doc = await PDFDocument.load(docInfo.bytes, { ignoreEncryption: true });
      doc.setTitle("");
      doc.setAuthor("");
      doc.setSubject("");
      doc.setKeywords([]);
      doc.setCreator("");
      doc.setProducer("");
      doc.setCreationDate(new Date(0));
      doc.setModificationDate(new Date(0));
      const cleaned = await doc.save();
      downloadBlob(
        new Blob([cleaned.buffer as ArrayBuffer], { type: "application/pdf" }),
        `${docInfo.name.replace(/\.pdf$/i, "")}_sanitized.pdf`,
      );
      toast.success("已彻底清空全部隐藏元数据并导出安全副本");
    } catch (e) {
      toast.error(`脱敏导出失败: ${String(e)}`);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <input ref={fileRef} type="file" accept="application/pdf" className="hidden" onChange={(e) => void onPick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-medium text-white">
          <Upload className="h-3.5 w-3.5" />
          <span>检测 PDF 隐藏元数据</span>
        </button>
        {docInfo && (
          <button type="button" onClick={() => void sanitizeAndExport()} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>一键清空元数据并另存</span>
          </button>
        )}
      </div>
      {docInfo ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 rounded-2xl border border-slate-200 bg-white p-4">
          {Object.entries(docInfo.meta).map(([k, v]) => (
            <div key={k} className="rounded-xl bg-slate-50 px-3 py-2">
              <div className="text-[10px] text-slate-400">{k}</div>
              <div className="mt-0.5 break-all font-mono font-medium text-slate-800">{v}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-12 text-center text-slate-400">
          对外发送投标文件、合同或简历前，一键清除电脑用户名/作者/制作软件等隐藏指纹
        </div>
      )}
    </div>
  );
}

/* ==================== 52. 电子保单/保函 JSON & Base64 转 PDF ==================== */
function PdfBase64ParserTool() {
  const [rawInput, setRawInput] = useState("");
  const [prefix, setPrefix] = useState<"电子保单" | "电子保函" | string>("电子保单");
  const [parsed, setParsed] = useState<ParsedPolicyPdfResult | null>(null);
  const [exactPages, setExactPages] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const runParse = async (text: string) => {
    const res = parsePolicyPdfInput(text);
    setParsed(res);
    setExactPages(null);
    if (!res.ok) {
      toast.error(res.error || "解析 PDF 失败");
      return;
    }
    try {
      const { bytes } = decodeBase64ToBytes(res.pdfBase64);
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      setExactPages(doc.getPageCount());
    } catch {
      // fallback to lightweight estimate
    }
    if (res.truncatedLikely) {
      toast.warning("已解码 PDF，但检测到尾部缺少 %%EOF，内容可能被截断");
    } else if (!res.isPdfHeader) {
      toast.warning("Base64 解码完成，但内容未以 %PDF- 开头");
    } else {
      toast.success(`已解析为 PDF（${formatBytes(res.pdfBytesLen)}）`);
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        toast.warning("剪贴板为空");
        return;
      }
      setRawInput(text);
      void runParse(text);
    } catch (e) {
      toast.error(`读取剪贴板失败: ${String(e)}`);
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      setRawInput(text);
      void runParse(text);
    } catch (e) {
      toast.error(`读取文件失败: ${String(e)}`);
    }
  };

  const suggestedName = (() => {
    const cleanPrefix = (prefix || "电子保单").trim() || "电子保单";
    const ts = formatCompactTimestamp();
    return parsed?.policyNo
      ? `${cleanPrefix}-${parsed.policyNo}-${ts}.pdf`
      : `${cleanPrefix}-${ts}.pdf`;
  })();

  return (
    <div className="space-y-3 text-xs">
      <input
        ref={fileRef}
        type="file"
        accept=".json,.txt,.log,.b64,application/json,text/plain"
        className="hidden"
        onChange={(e) => void handleImportFile(e.target.files?.[0])}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handlePasteClipboard()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-medium text-white hover:bg-blue-700"
        >
          <ClipboardPaste className="h-3.5 w-3.5" />
          <span>从剪贴板粘贴并解析</span>
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700 hover:bg-slate-50"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>导入 JSON / TXT 文件</span>
        </button>
        <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1">
          <span className="text-[11px] text-slate-500">命名前缀</span>
          {(["电子保单", "电子保函"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPrefix(p)}
              className={`rounded-lg px-2 py-0.5 text-[11px] font-medium ${
                prefix === p ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-white"
              }`}
            >
              {p}
            </button>
          ))}
          <input
            type="text"
            value={prefix}
            onChange={(e) => setPrefix(e.target.value)}
            className="w-20 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-800 focus:border-blue-500 focus:outline-none"
          />
        </div>
        {rawInput && (
          <button
            type="button"
            onClick={() => {
              setRawInput("");
              setParsed(null);
              setExactPages(null);
            }}
            className="ml-auto inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-500 hover:bg-slate-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>清空</span>
          </button>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <FileCode2 className="h-3.5 w-3.5 text-blue-600" />
            <span>粘贴电子保单 / 保函响应 JSON 或纯 Base64（支持 base64FileData / fileData / pdfBase64 / Data URI）</span>
          </span>
          <button
            type="button"
            onClick={() => void runParse(rawInput)}
            className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-700"
          >
            解析为 PDF
          </button>
        </div>
        <textarea
          rows={5}
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (pasted && pasted.trim().length >= 32) {
              window.setTimeout(() => void runParse(pasted), 0);
            }
          }}
          placeholder='例如：{"responseCode": "0000", "errorMessage": "success", "base64FileData": "JVBERi0xLjQK..."}'
          className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 font-mono text-[11px] leading-relaxed text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
        />

        {parsed && !parsed.ok && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">
            {parsed.error}
          </div>
        )}

        {parsed?.ok && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {parsed.matchedField && (
              <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono font-medium text-blue-700">
                字段: {parsed.matchedField}
              </span>
            )}
            {parsed.responseCode && (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono font-medium text-emerald-700">
                code: {parsed.responseCode}
                {parsed.errorMessage ? ` · ${parsed.errorMessage}` : ""}
              </span>
            )}
            {parsed.policyNo && (
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 font-mono font-medium text-indigo-700">
                单号: {parsed.policyNo}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex h-[560px] flex-col rounded-2xl border border-slate-200 bg-white p-3">
        <PolicyPdfPreview
          pdfBase64={parsed?.ok ? parsed.pdfBase64 : null}
          pdfBytesLen={parsed?.ok ? parsed.pdfBytesLen : undefined}
          pdfSource={parsed?.ok ? parsed.sourceType : undefined}
          pageCountOverride={exactPages}
          suggestedFileName={suggestedName}
          hideArchiveDir
          emptyTitle="粘贴 JSON 或 Base64 即刻在线渲染 PDF"
          emptyDesc="自动提取 base64FileData / fileData / pdfBase64 或纯 Base64 字符串，纯本地解码零上传，支持全屏预览、系统阅读器打开与另存为 PDF。"
        />
      </div>
    </div>
  );
}

export function FwptPdfTool({ toolId }: { toolId: string }) {
  switch (toolId) {
    case "pdf-page-extractor":
      return <PdfPageExtractorTool />;
    case "pdf-merger":
      return <PdfMergerTool />;
    case "pdf-text-extractor":
      return <PdfTextExtractorTool />;
    case "pdf-metadata-sanitizer":
      return <PdfMetadataSanitizerTool />;
    case "pdf-base64-parser":
      return <PdfBase64ParserTool />;
    default:
      return null;
  }
}
