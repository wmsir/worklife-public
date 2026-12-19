import { useEffect, useMemo, useRef, useState } from "react";
import jsQR from "jsqr";
import QRCode from "qrcode";
import { Copy, Download, RefreshCw, Upload, Volume2 } from "lucide-react";
import { toast } from "sonner";
import {
  base64ToUtf8,
  copyToClipboard,
  digestWebCrypto,
  downloadTextFile,
  md5Hex,
  toCsvString,
  utf8ToBase64,
} from "./helpers";

/* ==================== 13. Base64 & URL 编解码 ==================== */
function Base64UrlCodecTool() {
  const [text, setText] = useState("LifeWork Studio · 工作与生活管理");
  const [urlSafe, setUrlSafe] = useState(false);
  const [output, setOutput] = useState("");

  const exec = (op: "b64e" | "b64d" | "urle" | "urld") => {
    try {
      if (op === "b64e") setOutput(utf8ToBase64(text, urlSafe));
      else if (op === "b64d") setOutput(base64ToUtf8(text));
      else if (op === "urle") setOutput(encodeURIComponent(text));
      else setOutput(decodeURIComponent(text));
    } catch (e) {
      toast.error(`转换失败: ${String(e)}`);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => exec("b64e")} className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">Base64 编码</button>
        <button type="button" onClick={() => exec("b64d")} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">Base64 解码</button>
        <button type="button" onClick={() => exec("urle")} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">URL 编码</button>
        <button type="button" onClick={() => exec("urld")} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">URL 解码</button>
        <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
          <input type="checkbox" checked={urlSafe} onChange={(e) => setUrlSafe(e.target.checked)} />
          <span>URL-Safe Base64</span>
        </label>
        {output && (
          <button type="button" onClick={() => void copyToClipboard(output, "编解码结果")} className="ml-auto inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">
            <Copy className="h-3.5 w-3.5" />
            <span>复制结果</span>
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        <textarea readOnly rows={10} value={output} placeholder="点击上方按钮执行编解码..." className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300" />
      </div>
    </div>
  );
}

/* ==================== 14. JWT 令牌解析器 ==================== */
function JwtInspectorTool() {
  const [token, setToken] = useState(
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzEwMDEiLCJuYW1lIjoiTGlmZVdvcmsiLCJyb2xlIjoiYWRtaW4iLCJpYXQiOjE3MzAwMDAwMDAsImV4cCI6MTg5MzQ1NjAwMH0.signature_sample",
  );
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  const decoded = useMemo(() => {
    const parts = token.trim().split(".");
    if (parts.length < 2) return { ok: false as const, error: "JWT 至少包含 Header.Payload 两段" };
    try {
      const header = JSON.parse(base64ToUtf8(parts[0])) as Record<string, unknown>;
      const payload = JSON.parse(base64ToUtf8(parts[1])) as Record<string, unknown>;
      const exp = typeof payload.exp === "number" ? payload.exp : null;
      const iat = typeof payload.iat === "number" ? payload.iat : null;
      return { ok: true as const, header, payload, signature: parts[2] ?? "", exp, iat };
    } catch (e) {
      return { ok: false as const, error: `解析失败: ${String(e)}` };
    }
  }, [token]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-medium text-slate-700">粘贴 JWT Token（纯本地内存解析，绝不上传）</span>
        <button type="button" onClick={() => setNowSec(Math.floor(Date.now() / 1000))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 hover:bg-slate-50">
          刷新过期判定
        </button>
      </div>
      <textarea rows={3} value={token} onChange={(e) => setToken(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
      {decoded.ok ? (
        <>
          {decoded.exp !== null && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 font-medium ${
                decoded.exp > nowSec
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              {decoded.exp > nowSec
                ? `✅ 有效期内：将于 ${new Date(decoded.exp * 1000).toLocaleString()} 过期（剩余约 ${Math.round((decoded.exp - nowSec) / 3600)} 小时）`
                : `⚠️ 已过期：过期时间 ${new Date(decoded.exp * 1000).toLocaleString()}`}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-950 p-3 text-amber-300">
              <div className="mb-1 text-[10px] text-slate-400">HEADER</div>
              <pre className="overflow-auto font-mono text-xs">{JSON.stringify(decoded.header, null, 2)}</pre>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-950 p-3 text-emerald-300">
              <div className="mb-1 text-[10px] text-slate-400">PAYLOAD</div>
              <pre className="overflow-auto font-mono text-xs">{JSON.stringify(decoded.payload, null, 2)}</pre>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600">
            SIGNATURE: {decoded.signature || "(无签名段)"}
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{decoded.error}</div>
      )}
    </div>
  );
}

/* ==================== 15. 哈希散列计算 ==================== */
function CryptoHasherTool() {
  const [input, setInput] = useState("LifeWork Studio");
  const [verifyHash, setVerifyHash] = useState("");
  const [hashes, setHashes] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    const md5 = md5Hex(input);
    void Promise.all([
      digestWebCrypto("SHA-1", input),
      digestWebCrypto("SHA-256", input),
      digestWebCrypto("SHA-384", input),
      digestWebCrypto("SHA-512", input),
    ]).then(([s1, s256, s384, s512]) => {
      if (active) setHashes({ MD5: md5, "SHA-1": s1, "SHA-256": s256, "SHA-384": s384, "SHA-512": s512 });
    });
    return () => {
      active = false;
    };
  }, [input]);

  const matchedAlg = useMemo(() => {
    const target = verifyHash.trim().toLowerCase();
    if (!target) return null;
    for (const [k, v] of Object.entries(hashes)) {
      if (v.toLowerCase() === target) return k;
    }
    return "NONE";
  }, [verifyHash, hashes]);

  return (
    <div className="space-y-3 text-xs">
      <textarea
        rows={4}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="输入待计算哈希的明文..."
        className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs"
      />
      <div className="flex items-center gap-2">
        <input
          value={verifyHash}
          onChange={(e) => setVerifyHash(e.target.value)}
          placeholder="可选：粘贴预期哈希值以自动校验是否匹配..."
          className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
        />
        {matchedAlg && matchedAlg !== "NONE" && (
          <span className="rounded-lg bg-emerald-100 px-3 py-1.5 font-semibold text-emerald-800">
            ✅ 匹配 {matchedAlg}
          </span>
        )}
        {matchedAlg === "NONE" && (
          <span className="rounded-lg bg-rose-100 px-3 py-1.5 font-semibold text-rose-700">
            ❌ 不匹配任何摘要
          </span>
        )}
      </div>
      <div className="space-y-2">
        {Object.entries(hashes).map(([alg, val]) => (
          <div key={alg} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-slate-400">{alg}</div>
              <div className="break-all font-mono text-xs text-slate-800">{val}</div>
            </div>
            <button
              type="button"
              onClick={() => void copyToClipboard(val, `${alg} 哈希`)}
              className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50"
            >
              复制
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== 16. 密码与 UUID 批量生成 ==================== */
function generateSecurePassword(len: number, opts: { up: boolean; low: boolean; num: boolean; sym: boolean }): string {
  let pool = "";
  if (opts.up) pool += "ABCDEFGHJKLMNPQRSTUVWXYZ";
  if (opts.low) pool += "abcdefghijkmnopqrstuvwxyz";
  if (opts.num) pool += "23456789";
  if (opts.sym) pool += "!@#$%^&*_-+=";
  if (!pool) pool = "abcdefghijkmnopqrstuvwxyz23456789";
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (x) => pool[x % pool.length]).join("");
}

function PasswordUuidGeneratorTool() {
  const [len, setLen] = useState(16);
  const [count, setCount] = useState(8);
  const [opts, setOpts] = useState({ up: true, low: true, num: true, sym: true });
  const [passwords, setPasswords] = useState<string[]>(() =>
    Array.from({ length: 8 }, () => generateSecurePassword(16, { up: true, low: true, num: true, sym: true })),
  );
  const [uuids, setUuids] = useState<string[]>(() => Array.from({ length: 8 }, () => crypto.randomUUID()));

  const regenPw = () => {
    const n = Math.max(1, Math.min(30, count));
    const l = Math.max(6, Math.min(64, len));
    setPasswords(Array.from({ length: n }, () => generateSecurePassword(l, opts)));
  };

  const regenUuid = () => {
    const n = Math.max(1, Math.min(50, count));
    setUuids(Array.from({ length: n }, () => crypto.randomUUID()));
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-xs">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900">CSPRNG 高熵随机密码</span>
          <div className="flex gap-1.5">
            <button type="button" onClick={regenPw} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-white">
              <RefreshCw className="h-3 w-3" />
              <span>生成</span>
            </button>
            <button type="button" onClick={() => void copyToClipboard(passwords.join("\n"), "全部密码")} className="rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50">
              复制全部
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1">
            <span>长度</span>
            <input type="number" min={6} max={64} value={len} onChange={(e) => setLen(Number(e.target.value) || 16)} className="w-16 rounded-lg border border-slate-200 px-2 py-1 font-mono" />
          </label>
          <label className="inline-flex items-center gap-1">
            <span>数量</span>
            <input type="number" min={1} max={30} value={count} onChange={(e) => setCount(Number(e.target.value) || 8)} className="w-16 rounded-lg border border-slate-200 px-2 py-1 font-mono" />
          </label>
          {(["up", "low", "num", "sym"] as const).map((k) => (
            <label key={k} className="inline-flex items-center gap-1">
              <input type="checkbox" checked={opts[k]} onChange={(e) => setOpts({ ...opts, [k]: e.target.checked })} />
              <span>{{ up: "大写", low: "小写", num: "数字", sym: "符号" }[k]}</span>
            </label>
          ))}
        </div>
        <div className="space-y-1.5">
          {passwords.map((pw, i) => (
            <div key={i} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 font-mono">
              <span className="break-all text-slate-800">{pw}</span>
              <button type="button" onClick={() => void copyToClipboard(pw, "密码")} className="ml-2 shrink-0 text-blue-600 hover:underline">
                复制
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900">批量 UUID v4 生成</span>
          <div className="flex gap-1.5">
            <button type="button" onClick={regenUuid} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-white">
              <RefreshCw className="h-3 w-3" />
              <span>换一批</span>
            </button>
            <button type="button" onClick={() => void copyToClipboard(uuids.join("\n"), "全部 UUID")} className="rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50">
              复制全部
            </button>
          </div>
        </div>
        <div className="space-y-1.5">
          {uuids.map((u, i) => (
            <div key={i} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 font-mono">
              <span className="text-slate-800">{u}</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => void copyToClipboard(u, "UUID")} className="text-blue-600 hover:underline">
                  标准
                </button>
                <button type="button" onClick={() => void copyToClipboard(u.replace(/-/g, ""), "无横杠 UUID")} className="text-slate-500 hover:underline">
                  无横杠
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ==================== 17. 测试数据与 Mock 生成器 ==================== */
const SURNAMES = ["王", "李", "张", "刘", "陈", "杨", "黄", "赵", "周", "吴", "徐", "孙", "马", "朱", "胡", "林"];
const GIVEN = ["明", "伟", "芳", "敏", "静", "磊", "洋", "勇", "艳", "杰", "晨", "宇", "欣", "悦", "浩", "涵"];
const AREA_CODES = ["110101", "310101", "440103", "440304", "330102", "510104", "610103", "320102"];

function randomInt(min: number, max: number) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function genCnIdCard(): string {
  const area = AREA_CODES[randomInt(0, AREA_CODES.length - 1)];
  const year = randomInt(1975, 2002);
  const month = String(randomInt(1, 12)).padStart(2, "0");
  const day = String(randomInt(1, 28)).padStart(2, "0");
  const seq = String(randomInt(100, 999));
  const body = `${area}${year}${month}${day}${seq}`;
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const codes = ["1", "0", "X", "9", "8", "7", "6", "5", "4", "3", "2"];
  let sum = 0;
  for (let i = 0; i < 17; i += 1) sum += Number(body[i]) * weights[i];
  return body + codes[sum % 11];
}

function genLuhnCard(): string {
  const prefix = ["622202", "622848", "621700", "622588"][randomInt(0, 3)];
  const digits = prefix.split("").map(Number);
  while (digits.length < 18) digits.push(randomInt(0, 9));
  let sum = 0;
  for (let i = digits.length - 1, alt = true; i >= 0; i -= 1, alt = !alt) {
    let n = digits[i];
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  const check = (10 - (sum % 10)) % 10;
  return [...digits, check].join("");
}

function generateMockRows(n: number) {
  const prefixes = ["138", "139", "150", "158", "186", "188", "199", "177"];
  return Array.from({ length: n }, (_, i) => {
    const name = SURNAMES[randomInt(0, SURNAMES.length - 1)] + GIVEN[randomInt(0, GIVEN.length - 1)] + (Math.random() > 0.45 ? GIVEN[randomInt(0, GIVEN.length - 1)] : "");
    const phone = prefixes[randomInt(0, prefixes.length - 1)] + String(randomInt(10000000, 99999999));
    return {
      id: i + 1,
      name,
      phone,
      idCard: genCnIdCard(),
      bankCard: genLuhnCard(),
      email: `user${randomInt(1000, 99999)}@example.test`,
    };
  });
}

function MockDataGeneratorTool() {
  const [count, setCount] = useState(10);
  const [rows, setRows] = useState(() => generateMockRows(10));

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5">
          <span>生成条数</span>
          <input
            type="number"
            min={1}
            max={200}
            value={count}
            onChange={(e) => setCount(Math.max(1, Math.min(200, Number(e.target.value) || 10)))}
            className="w-20 rounded-lg border border-slate-200 px-2 py-1 font-mono"
          />
        </label>
        <button type="button" onClick={() => setRows(generateMockRows(count))} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">
          <RefreshCw className="h-3.5 w-3.5" />
          <span>重新生成</span>
        </button>
        <button type="button" onClick={() => void copyToClipboard(JSON.stringify(rows, null, 2), "Mock JSON")} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-50">
          复制 JSON
        </button>
        <button
          type="button"
          onClick={() =>
            downloadTextFile(
              `\uFEFF${toCsvString([["序号", "姓名", "手机号", "身份证号", "银行卡号", "邮箱"], ...rows.map((r) => [r.id, r.name, r.phone, r.idCard, r.bankCard, r.email])])}`,
              "mock_test_data.csv",
            )
          }
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white"
        >
          <Download className="h-3.5 w-3.5" />
          <span>导出 CSV</span>
        </button>
        <span className="text-[11px] text-slate-400">仅用于开发测试，身份证与银行卡均符合校验位算法</span>
      </div>
      <div className="max-h-[380px] overflow-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">姓名</th>
              <th className="px-3 py-2">手机号</th>
              <th className="px-3 py-2">身份证号</th>
              <th className="px-3 py-2">银行卡号 (Luhn)</th>
              <th className="px-3 py-2">邮箱</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-3 py-1.5 text-slate-400">{r.id}</td>
                <td className="px-3 py-1.5 font-medium">{r.name}</td>
                <td className="px-3 py-1.5 font-mono">{r.phone}</td>
                <td className="px-3 py-1.5 font-mono">{r.idCard}</td>
                <td className="px-3 py-1.5 font-mono">{r.bankCard}</td>
                <td className="px-3 py-1.5 font-mono text-slate-600">{r.email}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ==================== 18. 二维码生成与识读器 ==================== */
function QrCodeTool() {
  const [content, setContent] = useState("https://fwpt.cn");
  const [size, setSize] = useState(240);
  const [dark, setDark] = useState("#0f172a");
  const [light, setLight] = useState("#ffffff");
  const [ecLevel, setEcLevel] = useState<"L" | "M" | "Q" | "H">("M");
  const [dataUrl, setDataUrl] = useState("");
  const [svgStr, setSvgStr] = useState("");
  const [decodedText, setDecodedText] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    const val = content.trim() || " ";
    void Promise.all([
      QRCode.toDataURL(val, { width: size, margin: 2, errorCorrectionLevel: ecLevel, color: { dark, light } }),
      QRCode.toString(val, { type: "svg", width: size, margin: 2, errorCorrectionLevel: ecLevel, color: { dark, light } }),
    ])
      .then(([png, svg]) => {
        if (active) {
          setDataUrl(png);
          setSvgStr(svg);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [content, size, dark, light, ecLevel]);

  const handleDecodeImage = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const qr = jsQR(imgData.data, imgData.width, imgData.height);
        if (qr?.data) {
          setDecodedText(qr.data);
          toast.success("二维码识别成功");
        } else {
          setDecodedText("");
          toast.error("未在图片中检测到有效二维码");
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-xs">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="font-semibold text-slate-900">离线生成二维码</div>
        <textarea
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="输入网址、文本、Wi-Fi 配置或名片信息..."
          className="w-full rounded-xl border border-slate-200 p-2.5 font-mono text-xs"
        />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="block">
            <span className="text-[11px] text-slate-500">尺寸(px)</span>
            <input type="number" min={120} max={600} step={20} value={size} onChange={(e) => setSize(Math.max(120, Math.min(600, Number(e.target.value) || 240)))} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 font-mono" />
          </label>
          <label className="block">
            <span className="text-[11px] text-slate-500">容错率</span>
            <select value={ecLevel} onChange={(e) => setEcLevel(e.target.value as "L" | "M" | "Q" | "H")} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1">
              <option value="L">L (7%)</option>
              <option value="M">M (15%)</option>
              <option value="Q">Q (25%)</option>
              <option value="H">H (30%)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] text-slate-500">前景色</span>
            <input type="color" value={dark} onChange={(e) => setDark(e.target.value)} className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white p-0.5" />
          </label>
          <label className="block">
            <span className="text-[11px] text-slate-500">背景色</span>
            <input type="color" value={light} onChange={(e) => setLight(e.target.value)} className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white p-0.5" />
          </label>
        </div>
        <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4">
          {dataUrl && <img src={dataUrl} alt="QR Code" className="rounded-xl border border-slate-200 shadow-xs" />}
          <div className="flex gap-2">
            {dataUrl && (
              <a href={dataUrl} download="qrcode.png" className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700">
                <Download className="h-3.5 w-3.5" />
                <span>下载 PNG</span>
              </a>
            )}
            {svgStr && (
              <button type="button" onClick={() => downloadTextFile(svgStr, "qrcode.svg", "image/svg+xml")} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-50">
                下载 SVG
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="font-semibold text-slate-900">离线识读本地二维码图片</div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleDecodeImage(e.target.files?.[0])} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 py-10 text-slate-600 hover:border-blue-400 hover:bg-blue-50/30"
        >
          <Upload className="h-6 w-6 text-blue-600" />
          <span className="font-medium">点击选择二维码截图 / 图片文件（纯本地解析）</span>
        </button>
        {decodedText && (
          <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
            <div className="flex items-center justify-between font-semibold text-emerald-800">
              <span>识别结果</span>
              <button type="button" onClick={() => void copyToClipboard(decodedText, "二维码内容")} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-white">
                复制
              </button>
            </div>
            <div className="break-all font-mono text-xs text-slate-800">{decodedText}</div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ==================== 19. HTML/XML 实体编解码 ==================== */
function HtmlEntityCodecTool() {
  const [input, setInput] = useState('<div class="card">5 > 3 & "OK"</div>');
  const [output, setOutput] = useState("");

  const encode = () => {
    setOutput(
      input
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;"),
    );
  };

  const decode = () => {
    const ta = document.createElement("textarea");
    ta.innerHTML = input;
    setOutput(ta.value);
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex gap-2">
        <button type="button" onClick={encode} className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">转义为 HTML 实体</button>
        <button type="button" onClick={decode} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">还原 HTML 实体</button>
        {output && (
          <button type="button" onClick={() => void copyToClipboard(output, "实体转换结果")} className="ml-auto rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">复制输出</button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea rows={9} value={input} onChange={(e) => setInput(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        <textarea readOnly rows={9} value={output} className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300" />
      </div>
    </div>
  );
}

/* ==================== 20. Unicode 与中文互转 ==================== */
function UnicodeChineseTool() {
  const [input, setInput] = useState("你好，LifeWork 百宝箱！");
  const [output, setOutput] = useState("");

  const toUni = () => {
    setOutput(
      Array.from(input)
        .map((ch) => {
          const code = ch.charCodeAt(0);
          return code > 127 ? `\\u${code.toString(16).padStart(4, "0")}` : ch;
        })
        .join(""),
    );
  };

  const fromUni = () => {
    setOutput(input.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex gap-2">
        <button type="button" onClick={toUni} className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">中文 → \uXXXX</button>
        <button type="button" onClick={fromUni} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">\uXXXX → 中文</button>
        {output && (
          <button type="button" onClick={() => void copyToClipboard(output, "Unicode 结果")} className="ml-auto rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">复制输出</button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea rows={9} value={input} onChange={(e) => setInput(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        <textarea readOnly rows={9} value={output} className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300" />
      </div>
    </div>
  );
}

/* ==================== 21. Hex 16进制与字符串互转 ==================== */
function HexStringTool() {
  const [input, setInput] = useState("LifeWork 中文");
  const [fmt, setFmt] = useState<"space" | "0x" | "\\x" | "plain">("space");
  const [output, setOutput] = useState("");

  const encode = () => {
    const bytes = new TextEncoder().encode(input);
    const arr = Array.from(bytes).map((b) => b.toString(16).padStart(2, "0"));
    if (fmt === "space") setOutput(arr.join(" "));
    else if (fmt === "0x") setOutput(arr.map((h) => `0x${h}`).join(" "));
    else if (fmt === "\\x") setOutput(arr.map((h) => `\\x${h}`).join(""));
    else setOutput(arr.join(""));
  };

  const decode = () => {
    const hexOnly = input.replace(/0x|\\x|[^0-9a-fA-F]/gi, "");
    if (hexOnly.length % 2 !== 0) {
      toast.error("Hex 字符串长度须为偶数");
      return;
    }
    const bytes = new Uint8Array(hexOnly.length / 2);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = parseInt(hexOnly.slice(i * 2, i * 2 + 2), 16);
    }
    setOutput(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
  };

  const byteLen = new TextEncoder().encode(input).length;

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <select value={fmt} onChange={(e) => setFmt(e.target.value as "space" | "0x" | "\\x" | "plain")} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
          <option value="space">空格分隔 (4c 69 ...)</option>
          <option value="0x">0x 前缀 (0x4c 0x69 ...)</option>
          <option value="\x">\x 转义 (\x4c\x69...)</option>
          <option value="plain">连续纯 Hex</option>
        </select>
        <button type="button" onClick={encode} className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">字符串 → Hex</button>
        <button type="button" onClick={decode} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">Hex → 字符串</button>
        <span className="text-slate-400">UTF-8 字节数：{byteLen} B</span>
        {output && (
          <button type="button" onClick={() => void copyToClipboard(output, "Hex 结果")} className="ml-auto rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">复制输出</button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea rows={9} value={input} onChange={(e) => setInput(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        <textarea readOnly rows={9} value={output} className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-sky-200" />
      </div>
    </div>
  );
}

/* ==================== 22. 摩斯密码编解码与发声器 ==================== */
const MORSE_MAP: Record<string, string> = {
  A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....",
  I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.",
  Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-",
  Y: "-.--", Z: "--..",
  "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-",
  "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
  ".": ".-.-.-", ",": "--..--", "?": "..--..", "/": "-..-.", "-": "-....-",
};
const MORSE_REV = Object.fromEntries(Object.entries(MORSE_MAP).map(([k, v]) => [v, k]));

function MorseCodecTool() {
  const [text, setText] = useState("SOS LIFEWORK");
  const [morse, setMorse] = useState("... --- ... / .-.. .. ..-. . .-- --- .-. -.-");

  const encode = (s: string) => {
    setText(s);
    setMorse(
      s
        .toUpperCase()
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => Array.from(word).map((c) => MORSE_MAP[c] ?? "").filter(Boolean).join(" "))
        .join(" / "),
    );
  };

  const decode = (m: string) => {
    setMorse(m);
    setText(
      m
        .trim()
        .split(/\s*\/\s*/)
        .map((w) => w.trim().split(/\s+/).map((tok) => MORSE_REV[tok] ?? "").join(""))
        .join(" "),
    );
  };

  const playSound = () => {
    try {
      const ctx = new AudioContext();
      let t = ctx.currentTime + 0.05;
      const unit = 0.075;
      for (const ch of morse) {
        if (ch === "." || ch === "-") {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.value = 680;
          gain.gain.value = 0.12;
          osc.connect(gain);
          gain.connect(ctx.destination);
          const dur = ch === "." ? unit : unit * 3;
          osc.start(t);
          osc.stop(t + dur);
          t += dur + unit;
        } else if (ch === " ") {
          t += unit * 2;
        } else if (ch === "/") {
          t += unit * 4;
        }
      }
      toast.info("正在播放摩斯电码音频...");
    } catch {
      toast.error("浏览器音频初始化失败");
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={playSound} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">
          <Volume2 className="h-3.5 w-3.5" />
          <span>播放滴答蜂鸣声</span>
        </button>
        <button type="button" onClick={() => void copyToClipboard(morse, "摩斯电码")} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-50">
          复制电码
        </button>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="block">
          <span className="font-medium text-slate-600">英数明文</span>
          <textarea rows={7} value={text} onChange={(e) => encode(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        </label>
        <label className="block">
          <span className="font-medium text-slate-600">摩斯电码（词间以 / 分隔）</span>
          <textarea rows={7} value={morse} onChange={(e) => decode(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-sm text-amber-300" />
        </label>
      </div>
    </div>
  );
}

/* ==================== 23. 凯撒密码与 ROT13 ==================== */
function shiftCaesar(text: string, shift: number): string {
  const s = ((shift % 26) + 26) % 26;
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch >= "a" ? 97 : 65;
    return String.fromCharCode(((ch.charCodeAt(0) - base + s) % 26) + base);
  });
}

function CaesarRot13Tool() {
  const [input, setInput] = useState("Hello LifeWork Studio!");
  const [shift, setShift] = useState(13);
  const encoded = useMemo(() => shiftCaesar(input, shift), [input, shift]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2">
          <span>位移量 Shift：{shift}</span>
          <input type="range" min={1} max={25} value={shift} onChange={(e) => setShift(Number(e.target.value))} />
        </label>
        <button type="button" onClick={() => setShift(13)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 hover:bg-slate-50">
          ROT13
        </button>
        <button type="button" onClick={() => void copyToClipboard(encoded, "凯撒密文")} className="ml-auto rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white">
          复制结果
        </button>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <textarea rows={5} value={input} onChange={(e) => setInput(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        <textarea readOnly rows={5} value={encoded} className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300" />
      </div>
      <div className="max-h-56 overflow-auto rounded-xl border border-slate-200 bg-white p-3">
        <div className="mb-2 font-semibold text-slate-700">全 25 组偏移暴力破解对照表</div>
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 font-mono text-[11px]">
          {Array.from({ length: 25 }, (_, i) => i + 1).map((k) => (
            <div key={k} className="flex gap-2 rounded bg-slate-50 px-2 py-1">
              <span className="w-10 text-slate-400">+{k}</span>
              <span className="truncate text-slate-800">{shiftCaesar(input, k)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ==================== 24. AES-256-GCM 客户端加密 ==================== */
function AesCryptoStudioTool() {
  const [algo, setAlgo] = useState<"AES-GCM" | "AES-CBC">("AES-GCM");
  const [passphrase, setPassphrase] = useState("MyStrongSecretKey#2026");
  const [plain, setPlain] = useState("需要本地加密保护的敏感配置或备忘信息");
  const [cipher, setCipher] = useState("");
  const [busy, setBusy] = useState(false);

  const deriveKey = async (pass: string, salt: Uint8Array) => {
    const keyMat = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt as BufferSource, iterations: 100_000, hash: "SHA-256" },
      keyMat,
      { name: algo, length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  };

  const encrypt = async () => {
    if (!passphrase) return toast.error("请输入加密口令");
    setBusy(true);
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(algo === "AES-GCM" ? 12 : 16));
      const key = await deriveKey(passphrase, salt);
      const enc = await crypto.subtle.encrypt({ name: algo, iv }, key, new TextEncoder().encode(plain));
      const payload = {
        alg: algo,
        salt: btoa(String.fromCharCode(...salt)),
        iv: btoa(String.fromCharCode(...iv)),
        ct: btoa(String.fromCharCode(...new Uint8Array(enc))),
      };
      setCipher(btoa(JSON.stringify(payload)));
      toast.success(`已使用 ${algo}-256 本地加密`);
    } catch (e) {
      toast.error(`加密失败: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const decrypt = async () => {
    if (!passphrase || !cipher.trim()) return toast.error("请输入口令与密文");
    setBusy(true);
    try {
      const payload = JSON.parse(atob(cipher.trim())) as { alg: "AES-GCM" | "AES-CBC"; salt: string; iv: string; ct: string };
      const toBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const salt = toBytes(payload.salt);
      const iv = toBytes(payload.iv);
      const ct = toBytes(payload.ct);
      const keyMat = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
      const key = await crypto.subtle.deriveKey(
        { name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" },
        keyMat,
        { name: payload.alg, length: 256 },
        false,
        ["decrypt"],
      );
      const dec = await crypto.subtle.decrypt({ name: payload.alg, iv }, key, ct);
      setPlain(new TextDecoder().decode(dec));
      toast.success("解密成功");
    } catch {
      toast.error("解密失败：口令错误或密文已损坏");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <select value={algo} onChange={(e) => setAlgo(e.target.value as "AES-GCM" | "AES-CBC")} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold">
          <option value="AES-GCM">AES-256-GCM（认证加密，推荐）</option>
          <option value="AES-CBC">AES-256-CBC</option>
        </select>
        <input
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          placeholder="输入主口令（PBKDF2 10万次派生）"
          className="min-w-[220px] flex-1 rounded-lg border border-slate-200 px-3 py-1.5 font-mono"
        />
        <button type="button" disabled={busy} onClick={() => void encrypt()} className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white disabled:opacity-50">
          加密 →
        </button>
        <button type="button" disabled={busy} onClick={() => void decrypt()} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white disabled:opacity-50">
          ← 解密
        </button>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="block">
          <span className="font-medium text-slate-600">明文</span>
          <textarea rows={9} value={plain} onChange={(e) => setPlain(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
        </label>
        <label className="block">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-600">密文（自包含 Salt + IV）</span>
            {cipher && (
              <button type="button" onClick={() => void copyToClipboard(cipher, "AES 密文")} className="text-blue-600 hover:underline">
                复制密文
              </button>
            )}
          </div>
          <textarea rows={9} value={cipher} onChange={(e) => setCipher(e.target.value)} placeholder="点击「加密 →」生成 Base64 密文包..." className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300" />
        </label>
      </div>
    </div>
  );
}

export function FwptEncodeSecurityTool({ toolId }: { toolId: string }) {
  switch (toolId) {
    case "base64-codec":
      return <Base64UrlCodecTool />;
    case "jwt-inspector":
      return <JwtInspectorTool />;
    case "crypto-hasher":
      return <CryptoHasherTool />;
    case "password-batch-generator":
      return <PasswordUuidGeneratorTool />;
    case "mock-data-generator":
      return <MockDataGeneratorTool />;
    case "qrcode-tool":
      return <QrCodeTool />;
    case "html-entity-codec":
      return <HtmlEntityCodecTool />;
    case "unicode-chinese-codec":
      return <UnicodeChineseTool />;
    case "hex-string-codec":
      return <HexStringTool />;
    case "morse-codec":
      return <MorseCodecTool />;
    case "caesar-rot13-cipher":
      return <CaesarRot13Tool />;
    case "aes-crypto-studio":
      return <AesCryptoStudioTool />;
    default:
      return null;
  }
}
