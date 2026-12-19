import { Suspense, lazy } from "react";
import { Loader2 } from "lucide-react";

const LazyDataSql = lazy(() =>
  import("./fwptDataSqlTools").then((m) => ({ default: m.FwptDataSqlTool })),
);
const LazyEncodeSec = lazy(() =>
  import("./fwptEncodeSecurityTools").then((m) => ({ default: m.FwptEncodeSecurityTool })),
);
const LazyTextRegex = lazy(() =>
  import("./fwptTextRegexTools").then((m) => ({ default: m.FwptTextRegexTool })),
);
const LazyImageMedia = lazy(() =>
  import("./fwptImageMediaTools").then((m) => ({ default: m.FwptImageMediaTool })),
);
const LazyPdf = lazy(() =>
  import("./fwptPdfTools").then((m) => ({ default: m.FwptPdfTool })),
);
const LazyMathNet = lazy(() =>
  import("./fwptMathNetTools").then((m) => ({ default: m.FwptMathNetTool })),
);
const LazyFinanceLife = lazy(() =>
  import("./fwptFinanceLifeTools").then((m) => ({ default: m.FwptFinanceLifeTool })),
);
const LazyAccounting = lazy(() =>
  import("./personaAccountingTools").then((m) => ({ default: m.PersonaAccountingTool })),
);
const LazyDesigner = lazy(() =>
  import("./personaDesignerTools").then((m) => ({ default: m.PersonaDesignerTool })),
);
const LazyTeacher = lazy(() =>
  import("./personaTeacherTools").then((m) => ({ default: m.PersonaTeacherTool })),
);
const LazyDevOpsHr = lazy(() =>
  import("./personaDevOpsHrTools").then((m) => ({ default: m.PersonaDevOpsHrTool })),
);

function ToolLoadingFallback() {
  return (
    <div className="flex h-40 items-center justify-center gap-2 text-xs text-slate-400">
      <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
      <span>正在按需加载本地离线工具引擎…</span>
    </div>
  );
}

export function ToolRunner({ toolId, category }: { toolId: string; category: string }) {
  return (
    <Suspense fallback={<ToolLoadingFallback />}>
      {category === "data-sql" && <LazyDataSql toolId={toolId} />}
      {category === "encode-security" && <LazyEncodeSec toolId={toolId} />}
      {category === "text-regex" && <LazyTextRegex toolId={toolId} />}
      {category === "image-media" && <LazyImageMedia toolId={toolId} />}
      {category === "doc-pdf" && <LazyPdf toolId={toolId} />}
      {(category === "math-eng" || category === "net-probe") && <LazyMathNet toolId={toolId} />}
      {(category === "finance" || category === "life") && <LazyFinanceLife toolId={toolId} />}
      {category === "persona-accounting" && <LazyAccounting toolId={toolId} />}
      {category === "persona-designer" && <LazyDesigner toolId={toolId} />}
      {category === "persona-teacher" && <LazyTeacher toolId={toolId} />}
      {(category === "persona-dev" || category === "persona-ops" || category === "persona-hr") && (
        <LazyDevOpsHr toolId={toolId} />
      )}
    </Suspense>
  );
}
