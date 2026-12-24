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
    <section className="absolute top-1/2 right-4 max-h-[70dvh] w-[calc(100%-2rem)] max-w-sm -translate-y-1/2 overflow-y-auto rounded-2xl bg-slate-950/90 p-5 text-white sm:right-16">
      <div className="flex items-start justify-between gap-3">
        <h1 className="text-xl font-bold wrap-anywhere">{title}</h1>
        <button
          type="button"
          className="cursor-pointer p-1"
          aria-label="Close chart"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {text && <p className="mt-2 text-sm wrap-anywhere">{text}</p>}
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
    </section>
  );
}
