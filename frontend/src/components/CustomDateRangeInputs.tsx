import React from "react";
import { Calendar } from "lucide-react";

interface CustomDateRangeInputsProps {
  startDate: string;
  endDate: string;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  compact?: boolean;
}

export function getDefaultCustomRange(): { startDate: string; endDate: string } {
  const now = new Date();
  const toIsoLocal = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };
  const end = toIsoLocal(now);
  const startDt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  return { startDate: toIsoLocal(startDt), endDate: end };
}

export const CustomDateRangeInputs: React.FC<CustomDateRangeInputsProps> = ({
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  compact = false,
}) => {
  return (
    <div
      className={`inline-flex flex-wrap items-center gap-2 ${
        compact
          ? "rounded-lg border border-blue-200/80 bg-blue-50/40 px-2.5 py-1"
          : "rounded-lg border border-blue-200/80 bg-blue-50/40 px-3 py-2"
      }`}
    >
      <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
        <span className="font-medium">De</span>
        <input
          type="date"
          aria-label="Data inicial"
          autoComplete="off"
          value={startDate}
          max={endDate || undefined}
          onChange={(e) => onStartDateChange(e.target.value)}
          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none focus:border-blue-500 cursor-pointer"
        />
      </label>
      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
        <span className="font-medium">Até</span>
        <input
          type="date"
          aria-label="Data final"
          autoComplete="off"
          value={endDate}
          min={startDate || undefined}
          onChange={(e) => onEndDateChange(e.target.value)}
          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none focus:border-blue-500 cursor-pointer"
        />
      </label>
    </div>
  );
};
