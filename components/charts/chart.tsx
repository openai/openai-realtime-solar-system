import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from "chart.js";
import { X } from "lucide-react";
import { Bar, Pie } from "react-chartjs-2";
import type { ChartData } from "@/lib/realtime-tools";

ChartJS.register(
  ArcElement,
  BarElement,
  CategoryScale,
  LinearScale,
  Legend,
  Tooltip,
);

const colors = [
  "#7dd3fc",
  "#fbbf24",
  "#c4b5fd",
  "#34d399",
  "#fb7185",
  "#fda4af",
];
const axis = { ticks: { color: "#fff" }, grid: { color: "#ffffff26" } };

export default function Chart({
  chart: { title, text, chart, data },
  onClose,
}: {
  chart: ChartData;
  onClose: () => void;
}) {
  const values = {
    labels: data.map((point) => point.label),
    datasets: [
      {
        data: data.map((point) => Number(point.value)),
        backgroundColor: chart === "pie" ? colors : colors[0],
      },
    ],
  };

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
      <div className="relative mt-4 h-60">
        {chart === "pie" ? (
          <Pie
            aria-label={title}
            data={values}
            options={{
              maintainAspectRatio: false,
              plugins: { legend: { labels: { color: "#fff" } } },
            }}
          />
        ) : (
          <Bar
            aria-label={title}
            data={values}
            options={{
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: { x: axis, y: { ...axis, beginAtZero: true } },
            }}
          />
        )}
      </div>
      <ul className="sr-only">
        {data.map(({ label, value }) => (
          <li key={label}>
            {label} {value}
          </li>
        ))}
      </ul>
    </section>
  );
}
