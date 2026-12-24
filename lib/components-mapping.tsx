"use client";

import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { type ChartConfig, ChartContainer } from "@/components/charts/chart";
import { PieChartComponent } from "@/components/charts/pie-chart";

interface DataItem {
  label: string;
  value: string;
}

export interface ChartData {
  title: string;
  text?: string;
  chart: "bar" | "pie";
  data: DataItem[];
}

const formatKey = (key: string) =>
  key.toLowerCase().replace(/[^a-zA-Z0-9]/g, "_");

const getChartConfig = (data: DataItem[]) => {
  const config: ChartConfig = {};
  for (const item of data) {
    config[formatKey(item.label)] = {
      label: item.label,
      color: "#ffffff",
    };
  }

  return config;
};

export const getComponent = ({ chart, title, data = [] }: ChartData) => {
  switch (chart) {
    case "pie":
      return <PieChartComponent title={title} data={data} />;
    case "bar": {
      const chartData = data.map(({ label, value }) => ({
        label,
        value: Number.parseFloat(value),
      }));
      return (
        <div>
          <h1 className="text-white font-bold text-xl">{title}</h1>
          <ChartContainer config={getChartConfig(data)}>
            <BarChart accessibilityLayer data={chartData}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="label"
                tickLine={false}
                tickMargin={10}
                axisLine={false}
                tickFormatter={(value) => value.slice(0, 7)}
              />
              <Bar dataKey="value" fill="#ffffff" radius={8} />
            </BarChart>
          </ChartContainer>
        </div>
      );
    }

    default:
      return null;
  }
};
