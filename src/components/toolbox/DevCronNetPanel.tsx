import { useMemo, useState } from "react";
import { Braces, Clock, Copy, Network, Search } from "lucide-react";
import { toast } from "sonner";

type CronNetTab = "cron" | "codegen" | "net";

const CRON_PRESETS = [
  { label: "每天 09:00", expr: "0 9 * * *" },
  { label: "工作日 09:30", expr: "30 9 * * 1-5" },
  { label: "每 15 分钟", expr: "*/15 * * * *" },
  { label: "每周一 10:00", expr: "0 10 * * 1" },
  { label: "每月 1 号 08:00", expr: "0 8 1 * *" },
  { label: "Spring 6位: 每小时整点", expr: "0 0 * * * *" },
] as const;

function parseCronField(field: string, min: number, max: number): Set<number> | null {
  const out = new Set<number>();
  const cleaned = field.trim().replace(/\?/g, "*");
  for (const part of cleaned.split(",")) {
    const [rangePart, stepPart] = part.split("/");
    const step = stepPart ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step <= 0) return null;
    if (rangePart === "*") {
      for (let v = min; v <= max; v += step) out.add(v);
    } else if (rangePart.includes("-")) {
      const [sStr, eStr] = rangePart.split("-");
      const s = Number(sStr);
      const e = Number(eStr);
      if (!Number.isInteger(s) || !Number.isInteger(e) || s < min || e > max || s > e) {
        return null;
      }
      for (let v = s; v <= e; v += step) out.add(v);
    } else {
      const v = Number(rangePart);
      if (!Number.isInteger(v) || v < min || v > max) return null;
      if (stepPart) {
        for (let x = v; x <= max; x += step) out.add(x);
      } else {
        out.add(v);
      }
    }
  }
  return out.size > 0 ? out : null;
}

function predictCronRuns(expr: string, count = 10): { error: string | null; runs: string[] } {
  const parts = expr.trim().split(/\s+/).filter(Boolean);
  if (parts.length !== 5 && parts.length !== 6) {
    return { error: "请输入 5 位（分 时 日 月 周）或 6 位（秒 分 时 日 月 周）Cron 表达式", runs: [] };
  }
  const hasSec = parts.length === 6;
  const secSet = hasSec ? parseCronField(parts[0], 0, 59) : new Set([0]);
  const minSet = parseCronField(parts[hasSec ? 1 : 0], 0, 59);
  const hourSet = parseCronField(parts[hasSec ? 2 : 1], 0, 23);
  const domSet = parseCronField(parts[hasSec ? 3 : 2], 1, 31);
  const monSet = parseCronField(parts[hasSec ? 4 : 3], 1, 12);
  const dowSet = parseCronField(parts[hasSec ? 5 : 4], 0, 7);
  if (!secSet || !minSet || !hourSet || !domSet || !monSet || !dowSet) {
    return { error: "Cron 字段语法无效，请检查数字范围或步长", runs: [] };
  }
  if (dowSet.has(7)) dowSet.add(0);

  const runs: string[] = [];
  const cur = new Date();
  cur.setMilliseconds(0);
  cur.setSeconds(hasSec ? cur.getSeconds() + 1 : 0);
  if (!hasSec) cur.setMinutes(cur.getMinutes() + 1);

  const maxIter = 200_000;
  let iter = 0;
  while (runs.length < count && iter < maxIter) {
    iter += 1;
    const mon = cur.getMonth() + 1;
    if (!monSet.has(mon)) {
      cur.setMonth(cur.getMonth() + 1, 1);
      cur.setHours(0, 0, 0, 0);
      continue;
    }
    if (!domSet.has(cur.getDate()) || !dowSet.has(cur.getDay())) {
      cur.setDate(cur.getDate() + 1);
      cur.setHours(0, 0, 0, 0);
      continue;
    }
    if (!hourSet.has(cur.getHours())) {
      cur.setHours(cur.getHours() + 1, 0, 0, 0);
      continue;
    }
    if (!minSet.has(cur.getMinutes())) {
      cur.setMinutes(cur.getMinutes() + 1, 0, 0);
      continue;
    }
    if (hasSec && !secSet.has(cur.getSeconds())) {
      cur.setSeconds(cur.getSeconds() + 1, 0);
      continue;
    }
    const pad = (n: number) => String(n).padStart(2, "0");
    const wk = ["日", "一", "二", "三", "四", "五", "六"][cur.getDay()];
    runs.push(
      `${cur.getFullYear()}-${pad(mon)}-${pad(cur.getDate())} ${pad(cur.getHours())}:${pad(
        cur.getMinutes(),
      )}:${pad(cur.getSeconds())} (周${wk})`,
    );
    if (hasSec) cur.setSeconds(cur.getSeconds() + 1);
    else cur.setMinutes(cur.getMinutes() + 1);
  }
  return { error: null, runs };
}

function toPascal(s: string): string {
  return s
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("") || "Entity";
}

function toCamel(s: string): string {
  const p = toPascal(s);
  return p.charAt(0).toLowerCase() + p.slice(1);
}

function jsonToEntity(raw: string, lang: "ts" | "java" | "go"): string {
  const parsed = JSON.parse(raw) as unknown;
  const obj: Record<string, unknown> = Array.isArray(parsed)
    ? ((parsed[0] as Record<string, unknown>) ?? {})
    : typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {};
  const entries = Object.entries(obj);
  if (lang === "ts") {
    const lines = entries.map(([k, v]) => {
      const t =
        v === null
          ? "unknown | null"
          : Array.isArray(v)
            ? "unknown[]"
            : typeof v === "object"
              ? "Record<string, unknown>"
              : typeof v;
      return `  ${k}: ${t};`;
    });
    return `export interface RootEntity {\n${lines.join("\n")}\n}`;
  }
  if (lang === "java") {
    const lines = entries.map(([k, v]) => {
      const t =
        typeof v === "boolean"
          ? "Boolean"
          : typeof v === "number"
            ? Number.isInteger(v)
              ? "Long"
              : "BigDecimal"
            : Array.isArray(v)
              ? "List<Object>"
              : typeof v === "object" && v !== null
                ? "Map<String, Object>"
                : "String";
      return `    private ${t} ${toCamel(k)};`;
    });
    return `public class RootEntity {\n${lines.join("\n")}\n}`;
  }
  const lines = entries.map(([k, v]) => {
    const t =
      typeof v === "boolean"
        ? "bool"
        : typeof v === "number"
          ? Number.isInteger(v)
            ? "int64"
            : "float64"
          : Array.isArray(v)
            ? "[]any"
            : typeof v === "object" && v !== null
              ? "map[string]any"
              : "string";
    return `\t${toPascal(k)} ${t} \`json:"${k}"\``;
  });
  return `type RootEntity struct {\n${lines.join("\n")}\n}`;
}

function parseCidr(input: string) {
  const m = input.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/);
  if (!m) return null;
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  const prefix = Number(m[5]);
  if (octets.some((o) => o > 255) || prefix < 0 || prefix > 32) return null;
  const ipNum =
    (((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0);
  const maskNum = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const wildNum = (~maskNum) >>> 0;
  const netNum = (ipNum & maskNum) >>> 0;
  const bcastNum = (netNum | wildNum) >>> 0;
  const fmt = (n: number) =>
    `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
  const totalHosts = Math.pow(2, 32 - prefix);
  const usableHosts = prefix >= 31 ? totalHosts : Math.max(0, totalHosts - 2);
  const firstHost = prefix >= 31 ? netNum : (netNum + 1) >>> 0;
  const lastHost = prefix >= 31 ? bcastNum : (bcastNum - 1) >>> 0;
  const isPrivate =
    octets[0] === 10 ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168);
  return {
    mask: fmt(maskNum),
    wildcard: fmt(wildNum),
    network: fmt(netNum),
    broadcast: fmt(bcastNum),
    range: `${fmt(firstHost)} ~ ${fmt(lastHost)}`,
    usableHosts,
    scope: isPrivate ? "RFC1918 内网私网" : "公网 / 特殊网段",
  };
}

const COMMON_PORTS = [
  { port: "22", proto: "SSH / SFTP", desc: "远程安全登录与文件传输" },
  { port: "53", proto: "DNS", desc: "域名解析服务" },
  { port: "80", proto: "HTTP", desc: "明文 Web 服务" },
  { port: "443", proto: "HTTPS", desc: "TLS 加密 Web 服务" },
  { port: "1433", proto: "SQL Server", desc: "Microsoft SQL Server 数据库" },
  { port: "1521", proto: "Oracle", desc: "Oracle 数据库监听端口" },
  { port: "2181", proto: "ZooKeeper", desc: "分布式协调服务" },
  { port: "3306", proto: "MySQL", desc: "MySQL / MariaDB 默认端口" },
  { port: "3389", proto: "RDP", desc: "Windows 远程桌面" },
  { port: "5432", proto: "PostgreSQL", desc: "PostgreSQL 数据库" },
  { port: "5672", proto: "RabbitMQ", desc: "AMQP 消息队列协议" },
  { port: "6379", proto: "Redis", desc: "内存键值缓存数据库" },
  { port: "8080", proto: "HTTP-Alt", desc: "Tomcat / Spring Boot 常用端口" },
  { port: "8848", proto: "Nacos", desc: "服务发现与配置中心" },
  { port: "9092", proto: "Kafka", desc: "Kafka Broker 消息代理" },
  { port: "9200", proto: "Elasticsearch", desc: "ES RESTful HTTP API" },
  { port: "27017", proto: "MongoDB", desc: "文档型数据库" },
] as const;

const HTTP_CODES = [
  { code: "200", name: "OK", desc: "请求成功" },
  { code: "201", name: "Created", desc: "已创建新资源" },
  { code: "204", name: "No Content", desc: "成功处理但无返回体" },
  { code: "301", name: "Moved Permanently", desc: "永久重定向" },
  { code: "302", name: "Found", desc: "临时重定向（常用于 SSO 登录跳转）" },
  { code: "304", name: "Not Modified", desc: "协商缓存命中未修改" },
  { code: "400", name: "Bad Request", desc: "请求参数或 JSON 语法错误" },
  { code: "401", name: "Unauthorized", desc: "未登录或 Token / Cookie 已失效" },
  { code: "403", name: "Forbidden", desc: "已认证但无权限访问" },
  { code: "404", name: "Not Found", desc: "接口路径或资源不存在" },
  { code: "405", name: "Method Not Allowed", desc: "HTTP 方法（GET/POST）不被允许" },
  { code: "409", name: "Conflict", desc: "资源状态冲突（如重复提交）" },
  { code: "429", name: "Too Many Requests", desc: "触发限流熔断" },
  { code: "500", name: "Internal Server Error", desc: "服务端内部未捕获异常" },
  { code: "502", name: "Bad Gateway", desc: "上游网关返回无效响应（服务重启/宕机）" },
  { code: "503", name: "Service Unavailable", desc: "服务暂不可用或维护中" },
  { code: "504", name: "Gateway Timeout", desc: "网关等待上游接口超时" },
] as const;

export function DevCronNetPanel() {
  const [sub, setSub] = useState<CronNetTab>("cron");

  // 1. Cron
  const [cronExpr, setCronExpr] = useState("30 9 * * 1-5");

  // 2. JSON -> Entity
  const [entityLang, setEntityLang] = useState<"ts" | "java" | "go">("ts");
  const [jsonInput, setJsonInput] = useState(
    '{\n  "policy_no": "PA20261218001",\n  "insured_name": "示例科技",\n  "premium": 1280.5,\n  "is_active": true,\n  "tags": ["企财险"]\n}',
  );

  // 3. CIDR & Port/HTTP
  const [cidrInput, setCidrInput] = useState("192.168.10.25/24");
  const [netQuery, setNetQuery] = useState("");

  const cronEval = useMemo(() => predictCronRuns(cronExpr, 10), [cronExpr]);

  const entityEval = useMemo(() => {
    try {
      return { code: jsonToEntity(jsonInput, entityLang), error: null as string | null };
    } catch (err) {
      return { code: "", error: `JSON 语法错误: ${err}` };
    }
  }, [jsonInput, entityLang]);

  const cidrEval = useMemo(() => parseCidr(cidrInput), [cidrInput]);

  const filteredPorts = useMemo(() => {
    const q = netQuery.trim().toLowerCase();
    if (!q) return COMMON_PORTS;
    return COMMON_PORTS.filter(
      (p) =>
        p.port.includes(q) ||
        p.proto.toLowerCase().includes(q) ||
        p.desc.toLowerCase().includes(q),
    );
  }, [netQuery]);

  const filteredHttp = useMemo(() => {
    const q = netQuery.trim().toLowerCase();
    if (!q) return HTTP_CODES;
    return HTTP_CODES.filter(
      (c) =>
        c.code.includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.desc.toLowerCase().includes(q),
    );
  }, [netQuery]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: "cron" as const, label: "Cron 表达式与触发预测", icon: Clock },
            { id: "codegen" as const, label: "JSON 转 TS / Java / Go 实体", icon: Braces },
            { id: "net" as const, label: "CIDR 子网计算 & 端口/HTTP 字典", icon: Network },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = sub === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSub(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "border-indigo-500 bg-indigo-600 text-white shadow-2xs"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {sub === "cron" && (
        <div className="lw-card space-y-4 p-5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-500">常用模板：</span>
            {CRON_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setCronExpr(p.expr)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
              >
                {p.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={cronExpr}
            onChange={(e) => setCronExpr(e.target.value)}
            placeholder="输入 5 位（分 时 日 月 周）或 6 位（秒 分 时 日 月 周）Cron"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
          />

          {cronEval.error ? (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-rose-700">{cronEval.error}</div>
          ) : (
            <div>
              <div className="mb-2 font-semibold text-slate-700">未来 10 次触发时间预测</div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {cronEval.runs.map((r, i) => (
                  <div
                    key={r}
                    className="lw-nums flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-800"
                  >
                    <span className="w-5 text-[10px] font-bold text-indigo-500">#{i + 1}</span>
                    <span>{r}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {sub === "codegen" && (
        <div className="lw-card space-y-3 p-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
              {(
                [
                  { id: "ts" as const, label: "TypeScript" },
                  { id: "java" as const, label: "Java Class" },
                  { id: "go" as const, label: "Go Struct" },
                ] as const
              ).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setEntityLang(l.id)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium ${
                    entityLang === l.id
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!entityEval.code}
              onClick={() => {
                void navigator.clipboard
                  .writeText(entityEval.code)
                  .then(() => toast.success("已复制实体代码"))
                  .catch(() => {});
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>复制生成代码</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <textarea
              rows={10}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-3 font-mono text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
            {entityEval.error ? (
              <div className="rounded-xl bg-rose-50 p-3 text-rose-700">{entityEval.error}</div>
            ) : (
              <pre className="overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-xs text-emerald-300">
                {entityEval.code}
              </pre>
            )}
          </div>
        </div>
      )}

      {sub === "net" && (
        <div className="space-y-4 text-xs">
          {/* CIDR Calculator */}
          <div className="lw-card space-y-3 p-5">
            <div className="font-semibold text-slate-900">CIDR 子网掩码计算器（离线）</div>
            <input
              type="text"
              value={cidrInput}
              onChange={(e) => setCidrInput(e.target.value)}
              placeholder="例如：192.168.10.25/24 或 10.0.0.1/16"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm font-semibold"
            />
            {cidrEval ? (
              <div className="lw-nums grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-[10px] text-slate-500">子网掩码</div>
                  <div className="mt-0.5 font-mono font-bold text-slate-900">{cidrEval.mask}</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-[10px] text-slate-500">网络地址</div>
                  <div className="mt-0.5 font-mono font-bold text-slate-900">{cidrEval.network}</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-[10px] text-slate-500">广播地址</div>
                  <div className="mt-0.5 font-mono font-bold text-slate-900">
                    {cidrEval.broadcast}
                  </div>
                </div>
                <div className="rounded-xl bg-blue-50/60 p-2.5 sm:col-span-2">
                  <div className="text-[10px] text-blue-700">可用主机 IP 范围</div>
                  <div className="mt-0.5 font-mono font-bold text-blue-900">{cidrEval.range}</div>
                </div>
                <div className="rounded-xl bg-emerald-50/60 p-2.5">
                  <div className="text-[10px] text-emerald-700">可用主机数 / 类型</div>
                  <div className="mt-0.5 font-mono font-bold text-emerald-900">
                    {cidrEval.usableHosts.toLocaleString()} · {cidrEval.scope}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
                请输入合法 IPv4/CIDR 格式（如 192.168.1.0/24）
              </div>
            )}
          </div>

          {/* Ports & HTTP Status Dictionary */}
          <div className="lw-card space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">高频端口 & HTTP 状态码离线速查</span>
              <div className="relative">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={netQuery}
                  onChange={(e) => setNetQuery(e.target.value)}
                  placeholder="搜端口 / 协议 / 状态码…"
                  className="rounded-xl border border-slate-200 py-1.5 pr-3 pl-8 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-slate-500">常见服务端口</div>
                <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200/80">
                  {filteredPorts.map((p) => (
                    <div key={p.port} className="flex items-center gap-2 px-3 py-1.5">
                      <span className="lw-nums w-12 shrink-0 font-mono font-bold text-indigo-700">
                        {p.port}
                      </span>
                      <span className="w-24 shrink-0 font-medium text-slate-800">{p.proto}</span>
                      <span className="truncate text-[11px] text-slate-500">{p.desc}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-slate-500">HTTP 状态码</div>
                <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200/80">
                  {filteredHttp.map((c) => (
                    <div key={c.code} className="flex items-center gap-2 px-3 py-1.5">
                      <span
                        className={`lw-nums w-10 shrink-0 font-mono font-bold ${
                          c.code.startsWith("2")
                            ? "text-emerald-600"
                            : c.code.startsWith("3")
                              ? "text-sky-600"
                              : c.code.startsWith("4")
                                ? "text-amber-600"
                                : "text-rose-600"
                        }`}
                      >
                        {c.code}
                      </span>
                      <span className="w-32 shrink-0 truncate font-mono text-[11px] text-slate-700">
                        {c.name}
                      </span>
                      <span className="truncate text-[11px] text-slate-500">{c.desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
