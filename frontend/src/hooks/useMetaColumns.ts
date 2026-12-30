import { useCallback, useState } from "react";

import {
  DEFAULT_META_COLUMN_ORDER,
  DEFAULT_META_COLUMNS,
  loadSavedMetaColumnOrder,
  loadSavedMetaColumns,
  MetaColumnKey,
  reorderMetaColumns,
  saveMetaColumnOrder,
  saveMetaColumns,
} from "../components/MetaColumnsMenu";

export function useMetaColumns() {
  const [visibleColumns, setVisibleColumns] =
    useState<Record<MetaColumnKey, boolean>>(loadSavedMetaColumns);
  const [columnOrder, setColumnOrder] = useState<MetaColumnKey[]>(loadSavedMetaColumnOrder);

  const toggleColumn = useCallback((key: MetaColumnKey) => {
    setVisibleColumns((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveMetaColumns(next);
      return next;
    });
  }, []);

  const reorderColumns = useCallback((sourceKey: MetaColumnKey, targetKey: MetaColumnKey) => {
    setColumnOrder((prev) => {
      const next = reorderMetaColumns(prev, sourceKey, targetKey);
      saveMetaColumnOrder(next);
      return next;
    });
  }, []);

  const resetColumns = useCallback(() => {
    const nextCols = { ...DEFAULT_META_COLUMNS };
    const nextOrder = [...DEFAULT_META_COLUMN_ORDER];
    setVisibleColumns(nextCols);
    setColumnOrder(nextOrder);
    saveMetaColumns(nextCols);
    saveMetaColumnOrder(nextOrder);
  }, []);

  return {
    visibleColumns,
    columnOrder,
    toggleColumn,
    reorderColumns,
    resetColumns,
  };
}
