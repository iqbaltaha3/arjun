import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";
import type { AgentChartSpec } from "../types";

export function EChartBox({
  option,
  height = 340,
  onBarClick,
}: {
  option: EChartsOption;
  height?: number;
  onBarClick?: (name: string) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current);
    chart.setOption(option);

    if (onBarClick) {
      chart.on("click", (params) => {
        if (params.name) onBarClick(params.name);
      });
    }

    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);

    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [option, onBarClick]);

  return <div ref={ref} style={{ width: "100%", height: `${height}px` }} />;
}

export function buildAgentChartOption(spec: AgentChartSpec): EChartsOption {
  const data = spec.data || [];
  if (spec.chart_type === "pie") {
    return {
      tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
      legend: { bottom: 0, textStyle: { color: "#475569", fontSize: 12 } },
      series: [
        {
          type: "pie",
          radius: ["45%", "72%"],
          center: ["50%", "44%"],
          itemStyle: { borderColor: "#ffffff", borderWidth: 2 },
          label: { formatter: "{b}: {d}%", color: "#334155", fontSize: 11 },
          data: data.map((d) => ({ name: String(d[spec.x_key] ?? ""), value: Number(d[spec.y_key] ?? 0) })),
        },
      ],
    };
  }

  if (spec.chart_type === "horizontal_bar") {
    // Auto-detect numeric vs label column
    const sample = data[0] || {};
    const xIsNum = !Number.isNaN(Number(sample[spec.x_key])) && Number.isNaN(Number(sample[spec.y_key]));
    const valKey = xIsNum ? spec.x_key : spec.y_key;
    const catKey = xIsNum ? spec.y_key : spec.x_key;
    const rev = [...data].reverse();

    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 12, right: 64, top: 16, bottom: 24, containLabel: true },
      xAxis: { type: "value", splitLine: { lineStyle: { color: "#f1f5f9" } }, axisLabel: { color: "#64748b" } },
      yAxis: {
        type: "category",
        data: rev.map((d) => String(d[catKey] ?? "").slice(0, 32)),
        axisLabel: { color: "#1e293b", fontSize: 11 },
        axisLine: { lineStyle: { color: "#e2e8f0" } },
      },
      series: [
        {
          type: "bar",
          data: rev.map((d) => Number(d[valKey] ?? 0)),
          itemStyle: { color: "#2563eb", borderRadius: [0, 5, 5, 0] },
          label: { show: true, position: "right", color: "#0f172a", fontSize: 11 },
        },
      ],
    };
  }

  if (spec.chart_type === "line") {
    const seriesNames = spec.series_key
      ? Array.from(new Set(data.map((d) => String(d[spec.series_key!] ?? ""))))
      : [spec.y_label || spec.y_key];
    const xVals = Array.from(new Set(data.map((d) => String(d[spec.x_key] ?? ""))));

    return {
      tooltip: { trigger: "axis" },
      legend: { bottom: 0, textStyle: { color: "#475569" } },
      grid: { left: 12, right: 20, top: 20, bottom: 44, containLabel: true },
      xAxis: { type: "category", data: xVals, axisLabel: { color: "#475569" } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#f1f5f9" } }, axisLabel: { color: "#64748b" } },
      series: seriesNames.map((sname) => ({
        name: sname,
        type: "line",
        smooth: true,
        symbolSize: 7,
        data: xVals.map((xv) => {
          const hit = data.find(
            (d) => String(d[spec.x_key] ?? "") === xv && (!spec.series_key || String(d[spec.series_key] ?? "") === sname),
          );
          return hit ? Number(hit[spec.y_key] ?? 0) : null;
        }),
      })),
    };
  }

  // Default vertical bar
  return {
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    grid: { left: 12, right: 16, top: 24, bottom: 32, containLabel: true },
    xAxis: {
      type: "category",
      data: data.map((d) => String(d[spec.x_key] ?? "")),
      axisLabel: { color: "#334155", interval: 0, rotate: data.length > 7 ? 20 : 0 },
    },
    yAxis: { type: "value", splitLine: { lineStyle: { color: "#f1f5f9" } }, axisLabel: { color: "#64748b" } },
    series: [
      {
        type: "bar",
        data: data.map((d) => Number(d[spec.y_key] ?? 0)),
        itemStyle: { color: "#2563eb", borderRadius: [5, 5, 0, 0] },
        label: { show: true, position: "top", color: "#0f172a", fontSize: 11 },
      },
    ],
  };
}
