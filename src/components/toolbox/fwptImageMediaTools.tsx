import { useRef, useState } from "react";
import { Copy, Download, RotateCw, Upload } from "lucide-react";
import { toast } from "sonner";
import { copyToClipboard, downloadBlob, formatBytes, rgbToHex } from "./helpers";

function loadFileAsImage(file: File): Promise<{ img: HTMLImageElement; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onerror = () => reject(new Error("解析图片失败"));
      img.onload = () => resolve({ img, dataUrl });
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/* ==================== 42. 图片格式转换与压缩 ==================== */
function ImageConverterTool() {
  const [srcInfo, setSrcInfo] = useState<{ name: string; size: number; w: number; h: number; dataUrl: string } | null>(null);
  const [mime, setMime] = useState<"image/webp" | "image/jpeg" | "image/png">("image/webp");
  const [quality, setQuality] = useState(0.82);
  const [outInfo, setOutInfo] = useState<{ url: string; size: number; blob: Blob } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const convert = async (dataUrl: string, nextMime = mime, nextQ = quality) => {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej();
      img.src = dataUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (nextMime === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setOutInfo({ url: URL.createObjectURL(blob), size: blob.size, blob });
      },
      nextMime,
      nextQ,
    );
  };

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { img, dataUrl } = await loadFileAsImage(file);
      setSrcInfo({ name: file.name, size: file.size, w: img.width, h: img.height, dataUrl });
      await convert(dataUrl, mime, quality);
    } catch (e) {
      toast.error(String(e));
    }
  };

  const ext = mime === "image/webp" ? "webp" : mime === "image/jpeg" ? "jpg" : "png";

  return (
    <div className="space-y-4 text-xs">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onPick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-medium text-white hover:bg-blue-700">
          <Upload className="h-3.5 w-3.5" />
          <span>选择本地图片</span>
        </button>
        <select
          value={mime}
          onChange={(e) => {
            const v = e.target.value as "image/webp" | "image/jpeg" | "image/png";
            setMime(v);
            if (srcInfo) void convert(srcInfo.dataUrl, v, quality);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2"
        >
          <option value="image/webp">输出 WebP（高压缩推荐）</option>
          <option value="image/jpeg">输出 JPEG (.jpg)</option>
          <option value="image/png">输出 PNG（无损）</option>
        </select>
        {mime !== "image/png" && (
          <label className="inline-flex items-center gap-2">
            <span>质量：{Math.round(quality * 100)}%</span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.02}
              value={quality}
              onChange={(e) => {
                const q = Number(e.target.value);
                setQuality(q);
                if (srcInfo) void convert(srcInfo.dataUrl, mime, q);
              }}
            />
          </label>
        )}
        {outInfo && srcInfo && (
          <button
            type="button"
            onClick={() => downloadBlob(outInfo.blob, `${srcInfo.name.replace(/\.[^.]+$/, "")}.${ext}`)}
            className="ml-auto inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 font-medium text-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span>下载 .{ext} ({formatBytes(outInfo.size)})</span>
          </button>
        )}
      </div>

      {srcInfo && outInfo ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <div className="mb-2 flex justify-between text-[11px] text-slate-500">
              <span>原图 ({srcInfo.w}×{srcInfo.h})</span>
              <span className="font-mono font-semibold text-slate-800">{formatBytes(srcInfo.size)}</span>
            </div>
            <img src={srcInfo.dataUrl} alt="Original" className="max-h-64 w-full rounded-xl object-contain bg-slate-50" />
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/30 p-3">
            <div className="mb-2 flex justify-between text-[11px] text-emerald-700">
              <span>压缩输出 (.{ext})</span>
              <span className="font-mono font-semibold">
                {formatBytes(outInfo.size)}（{outInfo.size < srcInfo.size ? `-${Math.round((1 - outInfo.size / srcInfo.size) * 100)}%` : `+${Math.round((outInfo.size / srcInfo.size - 1) * 100)}%`}）
              </span>
            </div>
            <img src={outInfo.url} alt="Output" className="max-h-64 w-full rounded-xl object-contain bg-slate-50" />
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-12 text-center text-slate-400">
          纯本地 HTML5 Canvas 转换压缩，零文件上传
        </div>
      )}
    </div>
  );
}

/* ==================== 43. 图片尺寸缩放与旋转 ==================== */
function ImageResizerTool() {
  const [src, setSrc] = useState<{ name: string; w: number; h: number; dataUrl: string } | null>(null);
  const [targetW, setTargetW] = useState(800);
  const [targetH, setTargetH] = useState(600);
  const [lockRatio, setLockRatio] = useState(true);
  const [rotate, setRotate] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    const { img, dataUrl } = await loadFileAsImage(file);
    setSrc({ name: file.name, w: img.width, h: img.height, dataUrl });
    setTargetW(img.width);
    setTargetH(img.height);
    setRotate(0);
    setFlipH(false);
    setFlipV(false);
  };

  const exportImg = async () => {
    if (!src) return;
    const img = new Image();
    await new Promise<void>((res) => {
      img.onload = () => res();
      img.src = src.dataUrl;
    });
    const swap = rotate % 180 !== 0;
    const canvas = document.createElement("canvas");
    canvas.width = swap ? targetH : targetW;
    canvas.height = swap ? targetW : targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotate * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(img, -targetW / 2, -targetH / 2, targetW, targetH);
    canvas.toBlob((blob) => {
      if (blob) downloadBlob(blob, `resized_${src.name.replace(/\.[^.]+$/, "")}.png`);
    }, "image/png");
  };

  return (
    <div className="space-y-3 text-xs">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onPick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 font-medium text-white">
          <Upload className="h-3.5 w-3.5" />
          <span>选择图片</span>
        </button>
        {src && (
          <>
            <input
              type="number"
              min={16}
              max={8000}
              value={targetW}
              onChange={(e) => {
                const w = Math.max(16, Number(e.target.value) || 16);
                setTargetW(w);
                if (lockRatio) setTargetH(Math.max(16, Math.round((w * src.h) / src.w)));
              }}
              className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 font-mono"
            />
            <span>×</span>
            <input
              type="number"
              min={16}
              max={8000}
              value={targetH}
              onChange={(e) => {
                const h = Math.max(16, Number(e.target.value) || 16);
                setTargetH(h);
                if (lockRatio) setTargetW(Math.max(16, Math.round((h * src.w) / src.h)));
              }}
              className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 font-mono"
            />
            <label className="inline-flex items-center gap-1">
              <input type="checkbox" checked={lockRatio} onChange={(e) => setLockRatio(e.target.checked)} />
              <span>锁定比例</span>
            </label>
            <button type="button" onClick={() => setRotate((r) => (r + 90) % 360)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <RotateCw className="h-3.5 w-3.5" />
              <span>旋转 {rotate}°</span>
            </button>
            <button type="button" onClick={() => setFlipH((v) => !v)} className={`rounded-lg border px-2.5 py-1.5 ${flipH ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-200 bg-white"}`}>水平镜像</button>
            <button type="button" onClick={() => setFlipV((v) => !v)} className={`rounded-lg border px-2.5 py-1.5 ${flipV ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-200 bg-white"}`}>垂直镜像</button>
            <button type="button" onClick={() => void exportImg()} className="ml-auto inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 font-medium text-white">
              <Download className="h-3.5 w-3.5" />
              <span>导出 PNG</span>
            </button>
          </>
        )}
      </div>
      {src ? (
        <div className="flex justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-6">
          <img
            src={src.dataUrl}
            alt="Preview"
            className="max-h-72 rounded-xl object-contain transition-transform"
            style={{ transform: `rotate(${rotate}deg) scaleX(${flipH ? -1 : 1}) scaleY(${flipV ? -1 : 1})` }}
          />
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-12 text-center text-slate-400">上传图片进行离线缩放、旋转与镜像翻转</div>
      )}
    </div>
  );
}

/* ==================== 44. 图片防盗水印生成器 ==================== */
function ImageWatermarkTool() {
  const [srcUrl, setSrcUrl] = useState<string | null>(null);
  const [wmText, setWmText] = useState("仅供内部审批使用 · 复印无效");
  const [fontSize, setFontSize] = useState(26);
  const [opacity, setOpacity] = useState(0.28);
  const [angle, setAngle] = useState(-28);
  const [color, setColor] = useState("#1e293b");
  const [tiled, setTiled] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const renderWm = async (
    url: string,
    opts = { wmText, fontSize, opacity, angle, color, tiled },
  ) => {
    const img = new Image();
    await new Promise<void>((res) => {
      img.onload = () => res();
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0);
    ctx.save();
    ctx.globalAlpha = opts.opacity;
    ctx.fillStyle = opts.color;
    ctx.font = `bold ${opts.fontSize}px "Microsoft YaHei", sans-serif`;
    if (opts.tiled) {
      const gapX = Math.max(180, opts.wmText.length * opts.fontSize * 0.9 + 60);
      const gapY = Math.max(120, opts.fontSize * 4);
      for (let y = -canvas.height; y < canvas.height * 2; y += gapY) {
        for (let x = -canvas.width; x < canvas.width * 2; x += gapX) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate((opts.angle * Math.PI) / 180);
          ctx.fillText(opts.wmText, 0, 0);
          ctx.restore();
        }
      }
    } else {
      ctx.textAlign = "right";
      ctx.fillText(opts.wmText, canvas.width - 24, canvas.height - 24);
    }
    ctx.restore();
    setPreviewUrl(canvas.toDataURL("image/png"));
  };

  const applyUpdate = (patch: Partial<{ wmText: string; fontSize: number; opacity: number; angle: number; color: string; tiled: boolean }>) => {
    const next = { wmText, fontSize, opacity, angle, color, tiled, ...patch };
    if (patch.wmText !== undefined) setWmText(patch.wmText);
    if (patch.fontSize !== undefined) setFontSize(patch.fontSize);
    if (patch.opacity !== undefined) setOpacity(patch.opacity);
    if (patch.angle !== undefined) setAngle(patch.angle);
    if (patch.color !== undefined) setColor(patch.color);
    if (patch.tiled !== undefined) setTiled(patch.tiled);
    if (srcUrl) void renderWm(srcUrl, next);
  };

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    const { dataUrl } = await loadFileAsImage(file);
    setSrcUrl(dataUrl);
    await renderWm(dataUrl);
  };

  return (
    <div className="space-y-3 text-xs">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onPick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 font-medium text-white">
          <Upload className="h-3.5 w-3.5" />
          <span>选择证件/图片</span>
        </button>
        <input value={wmText} onChange={(e) => applyUpdate({ wmText: e.target.value })} className="min-w-[200px] flex-1 rounded-xl border border-slate-200 px-3 py-2" />
        <label className="inline-flex items-center gap-1">
          <input type="checkbox" checked={tiled} onChange={(e) => applyUpdate({ tiled: e.target.checked })} />
          <span>全屏平铺</span>
        </label>
        <input type="color" value={color} onChange={(e) => applyUpdate({ color: e.target.value })} className="h-8 w-10 rounded-lg border border-slate-200 bg-white p-0.5" />
        {previewUrl && (
          <a href={previewUrl} download="watermarked.png" className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 font-medium text-white">
            <Download className="h-3.5 w-3.5" />
            <span>下载水印图</span>
          </a>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <label>字号：{fontSize}px<input type="range" min={12} max={72} value={fontSize} onChange={(e) => applyUpdate({ fontSize: Number(e.target.value) })} className="w-full" /></label>
        <label>透明度：{Math.round(opacity * 100)}%<input type="range" min={0.05} max={0.9} step={0.05} value={opacity} onChange={(e) => applyUpdate({ opacity: Number(e.target.value) })} className="w-full" /></label>
        <label>倾角：{angle}°<input type="range" min={-60} max={60} value={angle} onChange={(e) => applyUpdate({ angle: Number(e.target.value) })} className="w-full" /></label>
      </div>
      {previewUrl ? (
        <div className="flex justify-center rounded-2xl border border-slate-200 bg-white p-3">
          <img src={previewUrl} alt="Watermarked" className="max-h-80 rounded-xl object-contain" />
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-12 text-center text-slate-400">纯本地添加防盗/证件专用水印，零隐私泄漏</div>
      )}
    </div>
  );
}

/* ==================== 45. 九宫格与多格切图器 ==================== */
function ImageGridSplitterTool() {
  const [grid, setGrid] = useState<"3x3" | "2x2" | "3x2" | "3x1">("3x3");
  const [tiles, setTiles] = useState<string[]>([]);
  const [srcUrl, setSrcUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const sliceImage = async (url: string, g: "3x3" | "2x2" | "3x2" | "3x1") => {
    const [cols, rows] = g.split("x").map(Number);
    const img = new Image();
    await new Promise<void>((res) => {
      img.onload = () => res();
      img.src = url;
    });
    const tw = Math.floor(img.width / cols);
    const th = Math.floor(img.height / rows);
    const out: string[] = [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const canvas = document.createElement("canvas");
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, c * tw, r * th, tw, th, 0, 0, tw, th);
        out.push(canvas.toDataURL("image/png"));
      }
    }
    setTiles(out);
  };

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    const { dataUrl } = await loadFileAsImage(file);
    setSrcUrl(dataUrl);
    await sliceImage(dataUrl, grid);
  };

  const cols = Number(grid.split("x")[0]);

  return (
    <div className="space-y-3 text-xs">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onPick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 font-medium text-white">
          <Upload className="h-3.5 w-3.5" />
          <span>上传切图原图</span>
        </button>
        {(["3x3", "2x2", "3x2", "3x1"] as const).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => {
              setGrid(g);
              if (srcUrl) void sliceImage(srcUrl, g);
            }}
            className={`rounded-lg px-3 py-1.5 font-medium ${grid === g ? "bg-slate-900 text-white" : "border border-slate-200 bg-white"}`}
          >
            {g === "3x3" ? "九宫格 3×3" : g === "2x2" ? "四宫格 2×2" : g === "3x2" ? "六宫格 3×2" : "三连图 3×1"}
          </button>
        ))}
      </div>
      {tiles.length > 0 ? (
        <div className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {tiles.map((t, i) => (
            <div key={i} className="group relative overflow-hidden rounded-lg border border-slate-200">
              <img src={t} alt={`Tile ${i + 1}`} className="w-full object-cover" />
              <a
                href={t}
                download={`grid_${i + 1}.png`}
                className="absolute right-1.5 bottom-1.5 rounded-md bg-slate-900/80 px-2 py-0.5 text-[10px] font-medium text-white opacity-90 hover:bg-blue-600"
              >
                下载 #{i + 1}
              </a>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-12 text-center text-slate-400">选择图片即时生成朋友圈/小红书多宫格切片</div>
      )}
    </div>
  );
}

/* ==================== 46. 图片吸色与主色调提取 ==================== */
function ImageColorPickerTool() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [palette, setPalette] = useState<{ hex: string; pct: number }[]>([]);
  const [hasImg, setHasImg] = useState(false);

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    const { img } = await loadFileAsImage(file);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const scale = Math.min(1, 520 / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    setHasImg(true);

    // Quantize pixels into 24-step buckets to extract top 6 dominant colors
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const counts = new Map<string, number>();
    let total = 0;
    for (let i = 0; i < data.length; i += 16) {
      if (data[i + 3] < 128) continue;
      const r = Math.min(255, Math.round(data[i] / 24) * 24);
      const g = Math.min(255, Math.round(data[i + 1] / 24) * 24);
      const b = Math.min(255, Math.round(data[i + 2] / 24) * 24);
      const hex = rgbToHex(r, g, b).toUpperCase();
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
      total += 1;
    }
    const top = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([hex, c]) => ({ hex, pct: Math.round((c / Math.max(1, total)) * 100) }));
    setPalette(top);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const p = ctx.getImageData(x, y, 1, 1).data;
    const hex = rgbToHex(p[0], p[1], p[2]).toUpperCase();
    setPicked(hex);
    void copyToClipboard(hex, `吸取色值 ${hex}`);
  };

  return (
    <div className="space-y-3 text-xs">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onPick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 font-medium text-white">
          <Upload className="h-3.5 w-3.5" />
          <span>上传图片吸色</span>
        </button>
        {picked && (
          <span className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono font-semibold">
            <span className="h-4 w-4 rounded border border-slate-300" style={{ backgroundColor: picked }} />
            <span>已吸取：{picked}</span>
          </span>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 flex items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-3">
          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            className={`max-h-80 max-w-full cursor-crosshair rounded-xl ${hasImg ? "" : "hidden"}`}
          />
          {!hasImg && <div className="py-12 text-slate-400">上传图片后点击任意像素即可精准吸色</div>}
        </div>
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <div className="font-semibold text-slate-700">自动提取 Top 6 主色调</div>
          {palette.length > 0 ? (
            palette.map((c) => (
              <button
                key={c.hex}
                type="button"
                onClick={() => void copyToClipboard(c.hex, c.hex)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-100 p-2 hover:bg-slate-50"
              >
                <span className="flex items-center gap-2">
                  <span className="h-6 w-6 rounded-lg border border-slate-200" style={{ backgroundColor: c.hex }} />
                  <span className="font-mono font-semibold text-slate-800">{c.hex}</span>
                </span>
                <span className="font-mono text-[11px] text-slate-400">~{c.pct}%</span>
              </button>
            ))
          ) : (
            <div className="text-slate-400">等待上传图片...</div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ==================== 47. 图片与 Base64 双向转换 ==================== */
function ImageBase64Tool() {
  const [dataUri, setDataUri] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const onPick = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setDataUri(String(reader.result));
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-3 text-xs">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onPick(e.target.files?.[0])} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 font-medium text-white">
          <Upload className="h-3.5 w-3.5" />
          <span>图片 → Base64</span>
        </button>
        {dataUri && (
          <>
            <button type="button" onClick={() => void copyToClipboard(dataUri, "Data URI")} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <Copy className="h-3.5 w-3.5" />
              <span>复制 Data URI</span>
            </button>
            <button type="button" onClick={() => void copyToClipboard(`<img src="${dataUri}" alt="" />`, "HTML <img>")} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              复制 HTML &lt;img&gt;
            </button>
            <button type="button" onClick={() => void copyToClipboard(`background-image: url('${dataUri}');`, "CSS 背景")} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              复制 CSS
            </button>
          </>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea
          rows={10}
          value={dataUri}
          onChange={(e) => setDataUri(e.target.value)}
          placeholder="选择图片自动生成，或直接粘贴 data:image/... Base64 预览图片..."
          className="w-full rounded-xl border border-slate-200 p-3 font-mono text-[11px]"
        />
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
          {dataUri.trim().startsWith("data:image") ? (
            <>
              <img src={dataUri.trim()} alt="Decoded" className="max-h-56 rounded-lg object-contain" />
              <a href={dataUri.trim()} download="decoded_image.png" className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-white">
                <Download className="h-3 w-3" />
                <span>下载还原图片</span>
              </a>
            </>
          ) : (
            <span className="text-slate-400">图片预览区</span>
          )}
        </div>
      </div>
    </div>
  );
}

export function FwptImageMediaTool({ toolId }: { toolId: string }) {
  switch (toolId) {
    case "image-converter-compressor":
      return <ImageConverterTool />;
    case "image-resizer-cropper":
      return <ImageResizerTool />;
    case "image-watermark":
      return <ImageWatermarkTool />;
    case "image-grid-splitter":
      return <ImageGridSplitterTool />;
    case "image-color-picker":
      return <ImageColorPickerTool />;
    case "image-base64-converter":
      return <ImageBase64Tool />;
    default:
      return null;
  }
}
