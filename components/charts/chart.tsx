import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from "chart.js";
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
  "#67e8f9",
  "#a3e635",
];
const axis = { ticks: { color: "#fff" }, grid: { color: "#ffffff26" } };

export default function Chart({
  chart: { title, chart, data },
}: {
  chart: ChartData;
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
    <div className="relative mt-2 h-60 min-h-24">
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
  );
}
