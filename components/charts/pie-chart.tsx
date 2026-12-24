"use client";

import { ArcElement, Chart as ChartJS, Legend, Tooltip } from "chart.js";
import { Pie } from "react-chartjs-2";
import type { ChartData } from "@/lib/components-mapping";

ChartJS.register(ArcElement, Tooltip, Legend);

const chartColors = ["#00BFFF", "#e1a95f", "#FF4500", "#FFE66D"];

export function PieChartComponent({
  title,
  data,
}: Pick<ChartData, "title" | "data">) {
  const chartData = {
    labels: data.map((item) => item.label),
    datasets: [
      {
        data: data.map((item) => Number.parseFloat(item.value)),
        backgroundColor: chartColors,
      },
    ],
  };

  return (
    <div className="flex flex-col justify-center items-center">
      <h1 className="text-white mb-2 font-medium text-xl">{title}</h1>
      <Pie data={chartData} />
    </div>
  );
}
