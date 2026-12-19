import { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";
import type { AgentChartSpec } from "../types";

export function useIsCompactViewport(breakpoint = 640): boolean {
  const [compact, setCompact] = useState(() => (typeof window !== "undefined" ? window.innerWidth < breakpoint : false));

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
    const update = () => setCompact(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [breakpoint]);

  return compact;
}

export function EChartBox({
  option,
  height = 340,
  mobileHeight,
  onBarClick,
}: {
  option: EChartsOption;
  height?: number;
  mobileHeight?: number;
  onBarClick?: (name: string) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const compact = useIsCompactViewport(640);
  const effectiveHeight = compact ? mobileHeight ?? Math.min(height, 280) : height;

  const normalizedOption = useMemo<EChartsOption>(() => {
    const baseTooltip = option.tooltip && !Array.isArray(option.tooltip) ? option.tooltip : {};
    return {
      ...option,
      tooltip: {
        confine: true,
        backgroundColor: "#1F1815",
        borderColor: "#6E5C4F",
        textStyle: { color: "#FFFDF8", fontSize: compact ? 11 : 12 },
        ...baseTooltip,
      },
    };
  }, [option, compact]);

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current);
    chart.setOption(normalizedOption);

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
  }, [normalizedOption, onBarClick]);

  return <div ref={ref} style={{ width: "100%", height: `${effectiveHeight}px` }} />;
}

export function buildAgentChartOption(spec: AgentChartSpec): EChartsOption {
  const data = spec.data || [];
  const compact = typeof window !== "undefined" && window.innerWidth < 640;

  if (spec.chart_type === "pie") {
    return {
      tooltip: { trigger: "item", confine: true, formatter: "{b}: {c} ({d}%)" },
      legend: { bottom: 0, textStyle: { color: "#5C4E45", fontSize: compact ? 10.5 : 12 } },
      series: [
        {
          type: "pie",
          radius: compact ? ["42%", "68%"] : ["45%", "72%"],
          center: ["50%", compact ? "42%" : "44%"],
          itemStyle: { borderColor: "#ffffff", borderWidth: 2 },
          label: compact ? { show: false } : { formatter: "{b}: {d}%", color: "#2D201B", fontSize: 11 },
          data: data.map((d) => ({ name: String(d[spec.x_key] ?? ""), value: Number(d[spec.y_key] ?? 0) })),
        },
      ],
    };
  }

  if (spec.chart_type === "horizontal_bar") {
    const sample = data[0] || {};
    const xIsNum = !Number.isNaN(Number(sample[spec.x_key])) && Number.isNaN(Number(sample[spec.y_key]));
    const valKey = xIsNum ? spec.x_key : spec.y_key;
    const catKey = xIsNum ? spec.y_key : spec.x_key;
    const rev = [...data].reverse();

    return {
      tooltip: { trigger: "axis", confine: true, axisPointer: { type: "shadow" } },
      grid: { left: 8, right: compact ? 42 : 64, top: 12, bottom: 20, containLabel: true },
      xAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11 } },
      yAxis: {
        type: "category",
        data: rev.map((d) => {
          const s = String(d[catKey] ?? "");
          return compact && s.length > 15 ? `${s.slice(0, 14)}…` : s.slice(0, 32);
        }),
        axisLabel: { color: "#1F1815", fontSize: compact ? 10.5 : 11.5 },
        axisLine: { lineStyle: { color: "#E8DBC2" } },
      },
      series: [
        {
          type: "bar",
          data: rev.map((d) => Number(d[valKey] ?? 0)),
          itemStyle: { color: "#821912", borderRadius: [0, 5, 5, 0] },
          label: { show: true, position: "right", color: "#1F1815", fontSize: compact ? 10 : 11 },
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
      tooltip: { trigger: "axis", confine: true },
      legend: { bottom: 0, textStyle: { color: "#5C4E45", fontSize: compact ? 10.5 : 12 } },
      grid: { left: 8, right: 14, top: 18, bottom: 44, containLabel: true },
      xAxis: { type: "category", data: xVals, axisLabel: { color: "#5C4E45", fontSize: compact ? 10 : 11 } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11 } },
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

  return {
    tooltip: { trigger: "axis", confine: true, axisPointer: { type: "shadow" } },
    grid: { left: 8, right: 12, top: 22, bottom: 32, containLabel: true },
    xAxis: {
      type: "category",
      data: data.map((d) => {
        const s = String(d[spec.x_key] ?? "");
        return compact && s.length > 10 ? `${s.slice(0, 9)}…` : s;
      }),
      axisLabel: { color: "#2D201B", interval: 0, fontSize: compact ? 10 : 11, rotate: data.length > (compact ? 4 : 7) ? 28 : 0 },
    },
    yAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11 } },
    series: [
      {
        type: "bar",
        data: data.map((d) => Number(d[spec.y_key] ?? 0)),
        itemStyle: { color: "#821912", borderRadius: [5, 5, 0, 0] },
        label: { show: !compact || data.length <= 6, position: "top", color: "#1F1815", fontSize: 11 },
      },
    ],
  };
}
