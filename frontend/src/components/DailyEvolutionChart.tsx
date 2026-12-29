import React, { useMemo, useState } from "react";
import { TrendingUp } from "lucide-react";

import { formatBRL } from "../lib/api";

export interface DailySeriesPoint {
  date: string;
  label: string;
  spend_cents: number;
  revenue_cents: number;
  profit_cents: number;
}

interface DailyEvolutionChartProps {
  series: DailySeriesPoint[];
}

export const DailyEvolutionChart: React.FC<DailyEvolutionChartProps> = ({ series }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [showRevenue, setShowRevenue] = useState(true);
  const [showSpend, setShowSpend] = useState(true);
  const [showProfit, setShowProfit] = useState(true);

  const width = 820;
  const height = 220;
  const padLeft = 64;
  const padRight = 20;
  const padTop = 16;
  const padBottom = 30;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const hasData = useMemo(
    () =>
      series.some(
        (d) => d.spend_cents !== 0 || d.revenue_cents !== 0 || d.profit_cents !== 0
      ),
    [series]
  );

  const { minVal, maxVal, yTicks } = useMemo(() => {
    const vals: number[] = [0];
    series.forEach((d) => {
      if (showRevenue) vals.push(d.revenue_cents);
      if (showSpend) vals.push(d.spend_cents);
      if (showProfit) vals.push(d.profit_cents);
    });
    let mn = Math.min(...vals);
    let mx = Math.max(...vals);
    if (mn === mx) {
      mx = mn + 10000;
    } else {
      const margin = Math.round((mx - mn) * 0.12);
      mx += margin;
      if (mn < 0) mn -= margin;
    }
    const ticks = [0, 1, 2, 3, 4].map((i) => Math.round(mn + ((mx - mn) * i) / 4));
    return { minVal: mn, maxVal: mx, yTicks: ticks };
  }, [series, showRevenue, showSpend, showProfit]);

  const xPos = (idx: number) => {
    if (series.length <= 1) return padLeft + innerW / 2;
    return padLeft + (idx / (series.length - 1)) * innerW;
  };

  const yPos = (val: number) => {
    const ratio = (val - minVal) / (maxVal - minVal || 1);
    return padTop + innerH - ratio * innerH;
  };

  const buildPath = (getter: (d: DailySeriesPoint) => number) =>
    series
      .map((d, i) => `${i === 0 ? "M" : "L"} ${xPos(i).toFixed(1)} ${yPos(getter(d)).toFixed(1)}`)
      .join(" ");

  const labelStep = Math.max(1, Math.ceil(series.length / 8));
  const hovered = hoveredIdx !== null ? series[hoveredIdx] : null;

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-blue-600" />
          <h2 className="text-sm font-semibold text-slate-800">
            Evolução Diária (Faturamento × Gastos × Lucro)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setShowRevenue((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-colors ${
              showRevenue
                ? "bg-blue-50 border-blue-200 text-blue-700 font-medium"
                : "bg-slate-50 border-slate-200 text-slate-400"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-blue-600" />
            Faturamento
          </button>
          <button
            type="button"
            onClick={() => setShowSpend((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-colors ${
              showSpend
                ? "bg-amber-50 border-amber-200 text-amber-700 font-medium"
                : "bg-slate-50 border-slate-200 text-slate-400"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            Gastos
          </button>
          <button
            type="button"
            onClick={() => setShowProfit((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-colors ${
              showProfit
                ? "bg-emerald-50 border-emerald-200 text-emerald-700 font-medium"
                : "bg-slate-50 border-slate-200 text-slate-400"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Lucro
          </button>
        </div>
      </div>

      {!hasData ? (
        <div className="py-10 text-center text-sm text-slate-400">
          Sem movimentação financeira registrada neste período.
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-56 overflow-visible"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {yTicks.map((tick) => {
              const y = yPos(tick);
              return (
                <g key={tick}>
                  <line
                    x1={padLeft}
                    x2={width - padRight}
                    y1={y}
                    y2={y}
                    stroke={tick === 0 ? "#cbd5e1" : "#f1f5f9"}
                    strokeDasharray={tick === 0 ? undefined : "3 3"}
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px]"
                  >
                    {formatBRL(tick)}
                  </text>
                </g>
              );
            })}

            {showRevenue && (
              <path
                d={buildPath((d) => d.revenue_cents)}
                fill="none"
                stroke="#2563eb"
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {showSpend && (
              <path
                d={buildPath((d) => d.spend_cents)}
                fill="none"
                stroke="#f59e0b"
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {showProfit && (
              <path
                d={buildPath((d) => d.profit_cents)}
                fill="none"
                stroke="#10b981"
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}

            {series.map((d, i) => {
              const cx = xPos(i);
              const isHover = hoveredIdx === i;
              const colW = series.length > 1 ? innerW / (series.length - 1) : innerW;
              return (
                <g key={d.date}>
                  {isHover && (
                    <line
                      x1={cx}
                      x2={cx}
                      y1={padTop}
                      y2={height - padBottom}
                      stroke="#94a3b8"
                      strokeDasharray="3 3"
                    />
                  )}
                  {showRevenue && (series.length <= 15 || isHover) && (
                    <circle cx={cx} cy={yPos(d.revenue_cents)} r={isHover ? 4.5 : 3} fill="#2563eb" />
                  )}
                  {showSpend && (series.length <= 15 || isHover) && (
                    <circle cx={cx} cy={yPos(d.spend_cents)} r={isHover ? 4.5 : 3} fill="#f59e0b" />
                  )}
                  {showProfit && (series.length <= 15 || isHover) && (
                    <circle cx={cx} cy={yPos(d.profit_cents)} r={isHover ? 4.5 : 3} fill="#10b981" />
                  )}
                  {(i % labelStep === 0 || i === series.length - 1) && (
                    <text
                      x={cx}
                      y={height - 8}
                      textAnchor="middle"
                      className="fill-slate-400 text-[10px]"
                    >
                      {d.label}
                    </text>
                  )}
                  <rect
                    x={Math.max(padLeft, cx - colW / 2)}
                    y={padTop}
                    width={Math.max(16, colW)}
                    height={innerH}
                    fill="transparent"
                    onMouseEnter={() => setHoveredIdx(i)}
                  />
                </g>
              );
            })}
          </svg>

          {hovered && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2 text-xs">
              <span className="font-semibold text-slate-700">Dia {hovered.label}</span>
              <div className="flex flex-wrap items-center gap-4">
                <span className="text-blue-700 font-medium">
                  Faturamento: {formatBRL(hovered.revenue_cents)}
                </span>
                <span className="text-amber-700 font-medium">
                  Gastos: {formatBRL(hovered.spend_cents)}
                </span>
                <span
                  className={`font-semibold ${
                    hovered.profit_cents >= 0 ? "text-emerald-700" : "text-red-600"
                  }`}
                >
                  Lucro: {formatBRL(hovered.profit_cents)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
