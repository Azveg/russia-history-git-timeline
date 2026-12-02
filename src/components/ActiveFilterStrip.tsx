import {
  ArrowLeftRight,
  GitCompare,
  Link2,
  MapPin,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tag,
  User,
  X,
} from 'lucide-react';
import { memo } from 'react';
import type {
  BranchDefinition,
  BranchPairFilter,
  PersonDossier,
  SyncLinkTypeFilter,
  SyncTagOption,
} from '../types/timeline';

export interface ActiveFilterStripProps {
  searchQuery: string;
  onlySynced: boolean;
  syncLinkTypeFilter: SyncLinkTypeFilter;
  selectedSyncTagMeta: SyncTagOption | null;
  selectedMacroRegionLabel: string | null;
  branchPairFilter: BranchPairFilter | null;
  thematicBranches: BranchDefinition[];
  selectedPersonDossier?: PersonDossier | null;
  showAuditTools?: boolean;
  auditUnlinkedMode: boolean;
  auditFlaggedCount: number;
  isCampaignMode?: boolean;
  onClearSearch: () => void;
  onClearLinkFilter: () => void;
  onClearSyncTag: () => void;
  onClearMacroRegion: () => void;
  onClearBranchPair: () => void;
  onClearAuditMode: () => void;
  onOpenPersonModal?: (personKey: string) => void;
  onClearPersonFilter?: () => void;
  onOpenAnalysisDrawer: () => void;
  onResetFilters: () => void;
}

const LINK_TYPE_CHIP_LABELS: Record<SyncLinkTypeFilter, string> = {
  all: 'Узловые связи',
  causal: 'Причинно-следственные связи',
  retrospective: 'Ретроспективные связи',
  sync: 'Синхронные связи',
};

export const ActiveFilterStrip = memo(function ActiveFilterStrip({
  searchQuery,
  onlySynced,
  syncLinkTypeFilter,
  selectedSyncTagMeta,
  selectedMacroRegionLabel,
  branchPairFilter,
  thematicBranches,
  selectedPersonDossier,
  showAuditTools = false,
  auditUnlinkedMode,
  auditFlaggedCount,
  isCampaignMode = false,
  onClearSearch,
  onClearLinkFilter,
  onClearSyncTag,
  onClearMacroRegion,
  onClearBranchPair,
  onClearAuditMode,
  onOpenPersonModal,
  onClearPersonFilter,
  onOpenAnalysisDrawer,
  onResetFilters,
}: ActiveFilterStripProps) {
  const hasSearch = Boolean(searchQuery.trim());
  const hasLinkFilter = onlySynced || syncLinkTypeFilter !== 'all';
  const hasTag = !isCampaignMode && Boolean(selectedSyncTagMeta);
  const hasRegion = !isCampaignMode && Boolean(selectedMacroRegionLabel);
  const hasPair = !isCampaignMode && Boolean(branchPairFilter);
  const hasPerson = Boolean(selectedPersonDossier);
  const hasAudit = Boolean(showAuditTools && auditUnlinkedMode);

  const activeCount =
    (hasSearch ? 1 : 0) +
    (hasLinkFilter ? 1 : 0) +
    (hasTag ? 1 : 0) +
    (hasRegion ? 1 : 0) +
    (hasPair ? 1 : 0) +
    (hasPerson ? 1 : 0) +
    (hasAudit ? 1 : 0);

  if (activeCount === 0) return null;

  const pairLabelA = branchPairFilter
    ? (thematicBranches.find((b) => b.id === branchPairFilter.branchA)?.short ??
      thematicBranches.find((b) => b.id === branchPairFilter.branchA)?.label ??
      branchPairFilter.branchA)
    : '';
  const pairLabelB = branchPairFilter
    ? (thematicBranches.find((b) => b.id === branchPairFilter.branchB)?.short ??
      thematicBranches.find((b) => b.id === branchPairFilter.branchB)?.label ??
      branchPairFilter.branchB)
    : '';

  return (
    <div
      role="region"
      aria-label="Активные фильтры выборки"
      className="rounded-xl bg-slate-900/75 border border-slate-800/85 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
    >
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        <span className="text-[11px] text-slate-400 shrink-0">Активные фильтры:</span>

        {hasSearch && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950/90 border border-slate-700/80 text-slate-200 max-w-[220px]">
            <Search className="w-3 h-3 text-amber-400 shrink-0" />
            <span className="truncate">«{searchQuery.trim()}»</span>
            <button
              type="button"
              onClick={onClearSearch}
              aria-label="Снять текстовый фильтр"
              className="text-slate-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        )}

        {hasPerson && selectedPersonDossier && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/12 border border-sky-500/40 text-sky-200 max-w-[260px]">
            <User className="w-3 h-3 text-sky-400 shrink-0" />
            {onOpenPersonModal ? (
              <button
                type="button"
                onClick={() => onOpenPersonModal(selectedPersonDossier.key)}
                className="truncate underline decoration-sky-400/40 hover:text-white underline-offset-2 cursor-pointer"
                title="Открыть досье деятеля"
              >
                {selectedPersonDossier.displayName}
              </button>
            ) : (
              <span className="truncate">{selectedPersonDossier.displayName}</span>
            )}
            {onClearPersonFilter && (
              <button
                type="button"
                onClick={onClearPersonFilter}
                aria-label="Снять фильтр по участнику"
                className="text-sky-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </span>
        )}

        {hasLinkFilter && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/40 text-emerald-200">
            <Link2 className="w-3 h-3 text-emerald-400 shrink-0" />
            <span>{LINK_TYPE_CHIP_LABELS[syncLinkTypeFilter]}</span>
            <button
              type="button"
              onClick={onClearLinkFilter}
              aria-label="Снять фильтр по связям"
              className="text-emerald-300 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        )}

        {hasTag && selectedSyncTagMeta && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/12 border border-sky-500/40 text-sky-200 max-w-[260px]">
            <Tag className="w-3 h-3 text-sky-400 shrink-0" />
            <span className="truncate">{selectedSyncTagMeta.label}</span>
            <button
              type="button"
              onClick={onClearSyncTag}
              aria-label="Снять фильтр по сюжету"
              className="text-sky-300 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        )}

        {hasRegion && selectedMacroRegionLabel && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/12 border border-amber-500/40 text-amber-200">
            <MapPin className="w-3 h-3 text-amber-400 shrink-0" />
            <span>{selectedMacroRegionLabel}</span>
            <button
              type="button"
              onClick={onClearMacroRegion}
              aria-label="Снять фильтр по макрорегиону"
              className="text-amber-300 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        )}

        {hasPair && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/40 text-emerald-200 max-w-[280px]">
            <ArrowLeftRight className="w-3 h-3 text-emerald-400 shrink-0" />
            <span className="truncate">
              {pairLabelA} ↔ {pairLabelB}
            </span>
            <button
              type="button"
              onClick={onClearBranchPair}
              aria-label="Снять фильтр пары веток"
              className="text-emerald-300 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        )}

        {hasAudit && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/50 text-amber-200 tabular-nums">
            <GitCompare className="w-3 h-3 text-amber-400 shrink-0" />
            <span>Аудит без связей · {auditFlaggedCount}</span>
            <button
              type="button"
              onClick={onClearAuditMode}
              aria-label="Выйти из режима аудита"
              className="text-amber-300 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenAnalysisDrawer}
          className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-white underline decoration-slate-600 underline-offset-2 cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3 h-3 text-amber-400" />
          <span>Настроить</span>
        </button>
        {activeCount >= 2 && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1 text-[11px] text-amber-300 hover:text-amber-200 underline decoration-amber-400/40 underline-offset-2 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Сбросить все</span>
          </button>
        )}
      </div>
    </div>
  );
});
