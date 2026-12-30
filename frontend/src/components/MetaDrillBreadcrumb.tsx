import React from "react";
import { ChevronRight, X } from "lucide-react";

import { MetaLevel } from "../types/api";

interface MetaDrillBreadcrumbProps {
  level: MetaLevel;
  drillCampaign: { id: number; name: string } | null;
  drillAdSet: { id: number; name: string } | null;
  onClearCampaign: () => void;
  onClearAdSet: () => void;
}

export const MetaDrillBreadcrumb: React.FC<MetaDrillBreadcrumbProps> = ({
  level,
  drillCampaign,
  drillAdSet,
  onClearCampaign,
  onClearAdSet,
}) => {
  const hasDrill =
    ((level === "adsets" || level === "ads") && drillCampaign) || (level === "ads" && drillAdSet);
  if (!hasDrill) return null;

  return (
    <div className="px-5 py-2.5 bg-blue-50/60 border-b border-blue-100 flex flex-wrap items-center gap-2 text-xs text-blue-800">
      <span className="font-medium text-blue-600">Filtro ativo:</span>
      {drillCampaign && (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-blue-200 font-medium">
          Campanha: {drillCampaign.name}
          <button
            type="button"
            onClick={onClearCampaign}
            className="text-blue-400 hover:text-blue-700"
            aria-label="Limpar filtro de campanha"
          >
            <X className="w-3 h-3" />
          </button>
        </span>
      )}
      {level === "ads" && drillAdSet && (
        <>
          <ChevronRight className="w-3.5 h-3.5 text-blue-400" />
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-blue-200 font-medium">
            Conjunto: {drillAdSet.name}
            <button
              type="button"
              onClick={onClearAdSet}
              className="text-blue-400 hover:text-blue-700"
              aria-label="Limpar filtro de conjunto"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        </>
      )}
    </div>
  );
};
