import { X } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import ViewBoundary from "@/components/view-boundary";
import type { ChartData } from "@/lib/realtime-tools";

export default function ChartPanel({
  chart,
  onClose,
}: {
  chart: ChartData;
  onClose: () => void;
}) {
  // A rejected lazy import is cached by React. Give each new chart a fresh
  // attempt without requiring a reload that would disconnect the call.
  const [Chart] = useState(() =>
    lazy(() => import("@/components/charts/chart")),
  );
  const { title, text, data } = chart;
  const values = (
    <ul>
      {data.map(({ label, value }) => (
        <li key={label} className="flex justify-between gap-2 wrap-anywhere">
          <span>{label}</span> <span>{value}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <section className="pointer-events-auto my-auto flex min-h-0 max-h-[70dvh] w-full max-w-sm flex-col rounded-2xl bg-slate-950/90 p-3 text-white portrait:max-sm:mb-0 portrait:max-sm:max-h-[34dvh] sm:p-5">
      <div className="flex shrink-0 items-start justify-between gap-3">
        <h1 className="max-h-[max(3rem,15dvh)] overflow-y-auto text-base font-bold wrap-anywhere sm:text-xl">
          {title}
        </h1>
        <button
          type="button"
          className="cursor-pointer p-1"
          aria-label="Close chart"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
        {text && <p className="shrink-0 text-sm wrap-anywhere">{text}</p>}
        <ViewBoundary
          fallback={
            <div className="mt-4 text-sm">
              <p role="status" className="mb-2">
                Chart unavailable. Showing the values instead.
              </p>
              {values}
            </div>
          }
        >
          <Suspense fallback={<p role="status">Loading chart…</p>}>
            <Chart chart={chart} />
          </Suspense>
          <div className="sr-only">{values}</div>
        </ViewBoundary>
      </div>
    </section>
  );
}
