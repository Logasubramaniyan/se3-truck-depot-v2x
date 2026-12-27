import { useEffect, useRef } from "react";
import * as ec from "echarts/core";
import { LineChart, BarChart, HeatmapChart } from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
  DataZoomComponent,
  MarkAreaComponent,
  MarkLineComponent,
  VisualMapComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { Series } from "./types";
ec.use([
  LineChart,
  BarChart,
  HeatmapChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  DataZoomComponent,
  MarkAreaComponent,
  MarkLineComponent,
  VisualMapComponent,
  CanvasRenderer,
]);
type Config = Record<string, any>;
export function Chart({
  option,
  height = 325,
  group,
  title,
}: {
  option: Config;
  height?: number;
  group?: string;
  title: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chart = ec.init(ref.current!);
    if (group) {
      chart.group = group;
      ec.connect(group);
    }
    chart.setOption({
      animation: false,
      textStyle: { fontFamily: "Inter Variable, sans-serif", color: "#536579" },
      tooltip: {
        trigger: "axis",
        confine: true,
        valueFormatter: (v: number) => Number(v).toFixed(2),
      },
      grid: { top: 55, left: 58, right: 24, bottom: 40 },
      legend: {
        type: "scroll",
        top: 4,
        left: 0,
        itemHeight: 9,
        itemWidth: 16,
        ...(option.legend || {}),
      },
      ...option,
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(ref.current!);
    return () => {
      observer.disconnect();
      chart.dispose();
    };
  }, [option, group]);
  return (
    <div
      aria-label={title}
      role="img"
      ref={ref}
      style={{ width: "100%", height }}
    />
  );
}
export const line = (
  name: string,
  data: Series,
  color: string,
  extra: Config = {},
) => ({
  name,
  data,
  type: "line",
  symbol: "none",
  step: "end",
  itemStyle: { color },
  lineStyle: { width: 1.75 },
  ...extra,
});
export const axis = (data: string[]) => ({
  type: "category",
  boundaryGap: false,
  data,
  axisTick: { show: false },
  axisLine: { show: false },
  axisLabel: {
    hideOverlap: true,
    margin: 14,
    formatter: (s: string) => (s.endsWith("00:00") ? s.slice(0, 3) : s),
  },
});
export const y = (name: string) => ({
  type: "value",
  name,
  nameLocation: "end",
  nameGap: 8,
  splitLine: { lineStyle: { color: "#e5ebee", type: "dashed" } },
});
export const zoom = (day: number) => [
  {
    type: "inside",
    zoomOnMouseWheel: "ctrl",
    startValue: day < 0 ? 0 : 96 * day,
    endValue: day < 0 ? 671 : 96 * day + 95,
  },
  {
    type: "slider",
    height: 20,
    bottom: 8,
    brushSelect: true,
    borderColor: "#e1e9e9",
    fillerColor: "#00847519",
  },
];
export const shade = {
  silent: true,
  itemStyle: { color: "#e67b3822" },
  data: [[{ xAxis: 220 }, { xAxis: 236 }]],
};
