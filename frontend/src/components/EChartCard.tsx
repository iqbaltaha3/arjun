import { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import "echarts-gl";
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

export function hasWebGLSupport(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function EChartBox({
  option,
  height = 340,
  mobileHeight,
  onBarClick,
  onChartClick,
  onBrushEnd,
}: {
  option: EChartsOption | Record<string, unknown>;
  height?: number;
  mobileHeight?: number;
  onBarClick?: (name: string) => void;
  onChartClick?: (params: Record<string, unknown>) => void;
  onBrushEnd?: (indices: number[]) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const compact = useIsCompactViewport(640);
  const effectiveHeight = compact ? mobileHeight ?? Math.min(height, 290) : height;

  const normalizedOption = useMemo<EChartsOption>(() => {
    const opt = option as EChartsOption;
    const baseTooltip = opt.tooltip && !Array.isArray(opt.tooltip) ? opt.tooltip : {};
    return {
      ...opt,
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
    chart.setOption(normalizedOption, true);

    if (onBarClick || onChartClick) {
      chart.on("click", (params) => {
        if (onBarClick && params.name) onBarClick(params.name);
        if (onChartClick) onChartClick(params as unknown as Record<string, unknown>);
      });
    }

    if (onBrushEnd) {
      chart.on("brushselected", (ev: unknown) => {
        const batch = (ev as { batch?: { selected?: { dataIndex?: number[] }[] }[] }).batch;
        const first = batch?.[0]?.selected?.[0]?.dataIndex;
        if (Array.isArray(first)) onBrushEnd(first);
      });
    }

    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);

    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [normalizedOption, onBarClick, onChartClick, onBrushEnd]);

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
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 8, right: compact ? 16 : 36, top: 14, bottom: 16, containLabel: true },
      xAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { fontSize: compact ? 10 : 11 } },
      yAxis: {
        type: "category",
        data: rev.map((d) => String(d[catKey] ?? "")),
        axisLabel: { color: "#2D201B", fontSize: compact ? 10 : 11, width: compact ? 88 : 130, overflow: "truncate" },
      },
      series: [
        {
          type: "bar",
          data: rev.map((d) => Number(d[valKey] ?? 0)),
          itemStyle: { color: "#821912", borderRadius: [0, 5, 5, 0] },
          label: { show: !compact, position: "right", fontSize: 11, color: "#4A3B32" },
        },
      ],
    };
  }

  if (spec.series_key) {
    const xs = Array.from(new Set(data.map((d) => String(d[spec.x_key] ?? ""))));
    const seriesNames = Array.from(new Set(data.map((d) => String(d[spec.series_key!] ?? ""))));
    const palette = ["#821912", "#D97706", "#0D9488", "#2563EB", "#7C3AED"];
    return {
      tooltip: { trigger: "axis" },
      legend: { bottom: 0, textStyle: { color: "#5C4E45", fontSize: compact ? 10.5 : 12 } },
      grid: { left: 10, right: 16, top: 18, bottom: 44, containLabel: true },
      xAxis: { type: "category", data: xs, axisLabel: { color: "#2D201B", fontSize: compact ? 10 : 11 } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { fontSize: compact ? 10 : 11 } },
      series: seriesNames.map((sname, idx) => ({
        name: sname,
        type: spec.chart_type === "line" ? "line" : "bar",
        smooth: true,
        itemStyle: { color: palette[idx % palette.length] },
        data: xs.map((xv) => {
          const hit = data.find((d) => String(d[spec.x_key] ?? "") === xv && String(d[spec.series_key!] ?? "") === sname);
          return hit ? Number(hit[spec.y_key] ?? 0) : 0;
        }),
      })),
    };
  }

  return {
    tooltip: { trigger: "axis" },
    grid: { left: 10, right: 16, top: 18, bottom: 26, containLabel: true },
    xAxis: {
      type: "category",
      data: data.map((d) => String(d[spec.x_key] ?? "")),
      axisLabel: { color: "#2D201B", rotate: compact || data.length > 8 ? 28 : 0, fontSize: compact ? 10 : 11 },
    },
    yAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { fontSize: compact ? 10 : 11 } },
    series: [
      {
        type: spec.chart_type === "line" ? "line" : "bar",
        smooth: true,
        itemStyle: { color: "#821912", borderRadius: [4, 4, 0, 0] },
        data: data.map((d) => Number(d[spec.y_key] ?? 0)),
      },
    ],
  };
}
