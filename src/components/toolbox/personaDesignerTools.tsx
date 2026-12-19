import { useMemo, useState } from "react";
import { Copy } from "lucide-react";
import { copyToClipboard, hslToRgb, parseColorToRgba, rgbToHex, rgbToHsl, wcagContrastRatio } from "./helpers";

/* ==================== 1. 配色方案生成 & WCAG 无障碍对比度检测 ==================== */
function DesignPaletteContrastTool() {
  const [brandHex, setBrandHex] = useState("#2563eb");
  const [fgHex, setFgHex] = useState("#ffffff");
  const [bgHex, setBgHex] = useState("#2563eb");

  const palette = useMemo(() => {
    const rgb = parseColorToRgba(brandHex) ?? { r: 37, g: 99, b: 235, a: 1 };
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    const steps = [
      { name: "50", l: 96 }, { name: "100", l: 91 }, { name: "200", l: 82 },
      { name: "300", l: 71 }, { name: "400", l: 59 }, { name: "500", l: 49 },
      { name: "600", l: 41 }, { name: "700", l: 33 }, { name: "800", l: 25 }, { name: "900", l: 17 },
    ];
    const scale = steps.map((st) => {
      const c = hslToRgb(hsl.h, hsl.s, st.l);
      return { name: st.name, hex: rgbToHex(c.r, c.g, c.b).toUpperCase() };
    });
    const harmonies = [
      { label: "主色 Primary", h: hsl.h },
      { label: "互补色 Complementary", h: (hsl.h + 180) % 360 },
      { label: "类比色 Analogous -30°", h: (hsl.h + 330) % 360 },
      { label: "类比色 Analogous +30°", h: (hsl.h + 30) % 360 },
      { label: "三等分 Triadic +120°", h: (hsl.h + 120) % 360 },
      { label: "三等分 Triadic +240°", h: (hsl.h + 240) % 360 },
    ].map((x) => {
      const c = hslToRgb(x.h, hsl.s, hsl.l);
      return { label: x.label, hex: rgbToHex(c.r, c.g, c.b).toUpperCase() };
    });
    return { scale, harmonies };
  }, [brandHex]);

  const contrast = useMemo(() => {
    const fg = parseColorToRgba(fgHex) ?? { r: 255, g: 255, b: 255, a: 1 };
    const bg = parseColorToRgba(bgHex) ?? { r: 37, g: 99, b: 235, a: 1 };
    const ratio = wcagContrastRatio(fg, bg);
    return { ratio, aaNormal: ratio >= 4.5, aaaNormal: ratio >= 7, aaLarge: ratio >= 3 };
  }, [fgHex, bgHex]);

  const cssVars = `:root {\n${palette.scale.map((s) => `  --brand-${s.name}: ${s.hex};`).join("\n")}\n}`;

  return (
    <div className="space-y-4 text-xs">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800">品牌主色：</span>
            <input type="color" value={brandHex} onChange={(e) => setBrandHex(e.target.value)} className="h-8 w-10 rounded-lg border border-slate-200 bg-white p-0.5" />
            <input value={brandHex} onChange={(e) => setBrandHex(e.target.value)} className="w-28 rounded-lg border border-slate-200 px-2 py-1 font-mono" />
          </div>
          <button type="button" onClick={() => void copyToClipboard(cssVars, "CSS 色阶变量")} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">
            <Copy className="h-3.5 w-3.5" />
            <span>复制 CSS Variables</span>
          </button>
        </div>
        <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
          {palette.scale.map((s) => (
            <button key={s.name} type="button" onClick={() => void copyToClipboard(s.hex, `brand-${s.name}`)} className="rounded-xl border border-slate-200 p-1 text-center hover:ring-2 hover:ring-blue-400">
              <div className="h-10 w-full rounded-lg" style={{ backgroundColor: s.hex }} />
              <div className="mt-1 font-mono text-[10px] font-semibold">{s.name}</div>
              <div className="font-mono text-[9px] text-slate-400">{s.hex}</div>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
          {palette.harmonies.map((h) => (
            <button key={h.label} type="button" onClick={() => void copyToClipboard(h.hex, h.label)} className="flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 p-2 text-left hover:bg-slate-100">
              <span className="h-6 w-6 shrink-0 rounded-md border border-slate-200" style={{ backgroundColor: h.hex }} />
              <div className="min-w-0">
                <div className="truncate text-[10px] text-slate-500">{h.label}</div>
                <div className="font-mono text-[11px] font-bold">{h.hex}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="font-semibold text-slate-800">WCAG 2.1 无障碍可读性对比度检测</div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5"><span>文字色</span><input type="color" value={fgHex} onChange={(e) => setFgHex(e.target.value)} className="h-8 w-9 rounded border" /><input value={fgHex} onChange={(e) => setFgHex(e.target.value)} className="w-24 rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
            <label className="flex items-center gap-1.5"><span>背景色</span><input type="color" value={bgHex} onChange={(e) => setBgHex(e.target.value)} className="h-8 w-9 rounded border" /><input value={bgHex} onChange={(e) => setBgHex(e.target.value)} className="w-24 rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
            <div className="flex flex-wrap gap-2 pt-1">
              <span className="rounded-full bg-slate-900 px-3 py-1 font-mono font-bold text-white">对比度 {contrast.ratio}:1</span>
              <span className={`rounded-full px-2.5 py-1 font-semibold ${contrast.aaNormal ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"}`}>AA 正文 {contrast.aaNormal ? "通过" : "不通过"}</span>
              <span className={`rounded-full px-2.5 py-1 font-semibold ${contrast.aaaNormal ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>AAA 正文 {contrast.aaaNormal ? "通过" : "未达"}</span>
              <span className={`rounded-full px-2.5 py-1 font-semibold ${contrast.aaLarge ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"}`}>AA 大标题 {contrast.aaLarge ? "通过" : "不通过"}</span>
            </div>
          </div>
          <div className="flex flex-col justify-center rounded-xl border border-slate-200 p-4" style={{ backgroundColor: bgHex, color: fgHex }}>
            <div className="text-lg font-bold">大号标题可读性预览 Heading Preview</div>
            <div className="mt-1 text-xs">正文示例：设计不仅是外观，更关乎每一位用户的清晰阅读与无障碍体验。</div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== 2. 字号排版比例尺 & px/rem/DPI 换算 ==================== */
function DesignTypeScaleTool() {
  const [basePx, setBasePx] = useState(16);
  const [ratio, setRatio] = useState(1.25);
  const [vwWidth, setVwWidth] = useState(1440);
  const [dpi, setDpi] = useState(300);
  const [mm, setMm] = useState(210);

  const steps = [-1, 0, 1, 2, 3, 4, 5].map((exp) => {
    const px = basePx * Math.pow(ratio, exp);
    return {
      tag: exp === -1 ? "Caption" : exp === 0 ? "Body" : `H${6 - exp}`,
      px: Number(px.toFixed(1)),
      rem: (px / basePx).toFixed(3),
      vw: ((px / Math.max(320, vwWidth)) * 100).toFixed(2),
    };
  });

  const pxFromMm = Math.round((mm / 25.4) * dpi);

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <label className="inline-flex items-center gap-1.5"><span>基准字号 (px)</span><input type="number" min={10} max={24} value={basePx} onChange={(e) => setBasePx(Number(e.target.value) || 16)} className="w-16 rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
        <label className="inline-flex items-center gap-1.5">
          <span>排版比例</span>
          <select value={ratio} onChange={(e) => setRatio(Number(e.target.value))} className="rounded-lg border border-slate-200 bg-white px-2 py-1">
            <option value={1.125}>1.125 大二度</option>
            <option value={1.2}>1.200 小三度</option>
            <option value={1.25}>1.250 大三度（推荐）</option>
            <option value={1.333}>1.333 纯四度</option>
            <option value={1.618}>1.618 黄金比例</option>
          </select>
        </label>
        <label className="inline-flex items-center gap-1.5"><span>设计稿宽度 (px)</span><input type="number" value={vwWidth} onChange={(e) => setVwWidth(Number(e.target.value) || 1440)} className="w-20 rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
      </div>

      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
        {steps.map((s) => (
          <div key={s.tag} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex items-baseline gap-3">
              <span className="w-14 font-mono text-[11px] font-bold text-slate-400">{s.tag}</span>
              <span className="font-semibold text-slate-900" style={{ fontSize: `${Math.min(44, s.px)}px`, lineHeight: 1.25 }}>
                设计排版阶梯 Typography
              </span>
            </div>
            <div className="font-mono text-[11px] text-slate-500">
              {s.px}px · {s.rem}rem · {s.vw}vw
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-wrap items-center gap-4">
        <span className="font-semibold text-slate-800">印刷物理毫米 ↔ 像素 DPI 换算：</span>
        <label className="inline-flex items-center gap-1"><span>毫米(mm)</span><input type="number" value={mm} onChange={(e) => setMm(Number(e.target.value) || 0)} className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono" /></label>
        <label className="inline-flex items-center gap-1"><span>DPI</span><input type="number" value={dpi} onChange={(e) => setDpi(Number(e.target.value) || 300)} className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono" /></label>
        <span className="font-mono font-bold text-blue-700">= {pxFromMm} px（A4 300DPI 为 2480×3508 px）</span>
      </div>
    </div>
  );
}

/* ==================== 3. 画幅比例与栅格网格计算器 ==================== */
function DesignAspectGridTool() {
  const [w, setW] = useState(1920);
  const [ratioW, setRatioW] = useState(16);
  const [ratioH, setRatioH] = useState(9);
  const [containerW, setContainerW] = useState(1200);
  const [cols, setCols] = useState(12);
  const [gutter, setGutter] = useState(24);
  const [margin, setMargin] = useState(24);

  const calcH = Math.round((w * ratioH) / Math.max(1, ratioW));
  const colWidth = (containerW - margin * 2 - gutter * (cols - 1)) / Math.max(1, cols);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="font-semibold text-slate-800">画幅比例锁定推算</div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: "16:9 视频/PPT", rw: 16, rh: 9 },
            { label: "9:16 抖音竖屏", rw: 9, rh: 16 },
            { label: "3:4 小红书封面", rw: 3, rh: 4 },
            { label: "1:1 电商主图", rw: 1, rh: 1 },
            { label: "2.35:1 电影宽银幕", rw: 235, rh: 100 },
          ].map((p) => (
            <button key={p.label} type="button" onClick={() => { setRatioW(p.rw); setRatioH(p.rh); }} className="rounded-lg bg-slate-100 px-2.5 py-1 hover:bg-blue-50 hover:text-blue-700">
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <label className="block"><span>目标宽度 (px)</span><input type="number" value={w} onChange={(e) => setW(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 font-mono" /></label>
          <label className="block"><span>比例宽</span><input type="number" value={ratioW} onChange={(e) => setRatioW(Number(e.target.value) || 1)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 font-mono" /></label>
          <label className="block"><span>比例高</span><input type="number" value={ratioH} onChange={(e) => setRatioH(Number(e.target.value) || 1)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 font-mono" /></label>
        </div>
        <div className="rounded-xl border border-pink-200 bg-pink-50/50 p-3 font-mono text-base font-bold text-pink-800">
          输出分辨率：{w} × {calcH} px（2x 视网膜：{w * 2} × {calcH * 2}）
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="font-semibold text-slate-800">UI 栅格列宽与间距计算器</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="block"><span>容器宽</span><input type="number" value={containerW} onChange={(e) => setContainerW(Number(e.target.value) || 1200)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
          <label className="block"><span>列数</span><input type="number" min={1} max={24} value={cols} onChange={(e) => setCols(Number(e.target.value) || 12)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
          <label className="block"><span>槽宽 Gutter</span><input type="number" value={gutter} onChange={(e) => setGutter(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
          <label className="block"><span>左右边距</span><input type="number" value={margin} onChange={(e) => setMargin(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono" /></label>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 font-mono">
          单列宽度：<strong className="text-blue-700">{colWidth.toFixed(2)} px</strong> {Number.isInteger(colWidth) ? "✅ 整数像素对齐" : "（微调容器/槽宽可获整数像素）"}
        </div>
        <div className="flex h-10 gap-1 rounded-lg bg-slate-100 p-1.5">
          {Array.from({ length: Math.min(24, Math.max(1, cols)) }).map((_, i) => (
            <div key={i} className="flex-1 rounded bg-blue-500/25 border border-blue-400/50" />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ==================== 4. SVG 精简压缩器 & 毛玻璃 CSS 生成 ==================== */
function DesignSvgGlassTool() {
  const [svgRaw, setSvgRaw] = useState(
    `<!-- Generator: Design Tool -->\n<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">\n  <metadata>extra info</metadata>\n  <rect x="10" y="10" width="100" height="100" rx="24" fill="#2563eb" />\n  <circle cx="60" cy="60" r="28" fill="#ffffff" />\n</svg>`,
  );
  const [blur, setBlur] = useState(14);
  const [alpha, setAlpha] = useState(0.24);

  const minified = useMemo(() => {
    return svgRaw
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<metadata[\s\S]*?<\/metadata>/gi, "")
      .replace(/<\?xml[\s\S]*?\?>/gi, "")
      .replace(/\s{2,}/g, " ")
      .replace(/>\s+</g, "><")
      .trim();
  }, [svgRaw]);

  const savedPct = svgRaw.length > 0 ? Math.round(((svgRaw.length - minified.length) / svgRaw.length) * 100) : 0;
  const glassCss = `background: rgba(255, 255, 255, ${alpha});\nbackdrop-filter: blur(${blur}px);\n-webkit-backdrop-filter: blur(${blur}px);\nborder: 1px solid rgba(255, 255, 255, 0.35);\nborder-radius: 16px;`;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-xs">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-800">SVG 精简压缩（减少 {savedPct}%）</span>
          <button type="button" onClick={() => void copyToClipboard(minified, "精简 SVG")} className="rounded-lg bg-blue-600 px-2.5 py-1 text-white">复制压缩 SVG</button>
        </div>
        <textarea rows={6} value={svgRaw} onChange={(e) => setSvgRaw(e.target.value)} className="w-full rounded-xl border border-slate-200 p-2.5 font-mono text-[11px]" />
        <textarea readOnly rows={4} value={minified} className="w-full rounded-xl border border-slate-200 bg-slate-950 p-2.5 font-mono text-[11px] text-emerald-300" />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="font-semibold text-slate-800">毛玻璃 Glassmorphism CSS 实验室</div>
        <div className="flex h-36 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 p-4">
          <div
            className="px-6 py-4 text-sm font-bold text-white shadow-lg"
            style={{
              background: `rgba(255, 255, 255, ${alpha})`,
              backdropFilter: `blur(${blur}px)`,
              border: "1px solid rgba(255, 255, 255, 0.35)",
              borderRadius: "16px",
            }}
          >
            Glass Card Preview
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label>模糊度：{blur}px<input type="range" min={2} max={30} value={blur} onChange={(e) => setBlur(Number(e.target.value))} className="w-full" /></label>
          <label>透明度：{Math.round(alpha * 100)}%<input type="range" min={0.08} max={0.6} step={0.02} value={alpha} onChange={(e) => setAlpha(Number(e.target.value))} className="w-full" /></label>
        </div>
        <div className="flex items-start justify-between gap-2 rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-sky-200">
          <pre className="whitespace-pre-wrap">{glassCss}</pre>
          <button type="button" onClick={() => void copyToClipboard(glassCss, "毛玻璃 CSS")} className="shrink-0 text-emerald-400 hover:underline">复制</button>
        </div>
      </div>
    </div>
  );
}

export function PersonaDesignerTool({ toolId }: { toolId: string }) {
  switch (toolId) {
    case "design-palette-contrast":
      return <DesignPaletteContrastTool />;
    case "design-type-scale":
      return <DesignTypeScaleTool />;
    case "design-aspect-grid":
      return <DesignAspectGridTool />;
    case "design-svg-glass":
      return <DesignSvgGlassTool />;
    default:
      return null;
  }
}
