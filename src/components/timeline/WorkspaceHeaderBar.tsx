import { GitBranch, Layers, List } from 'lucide-react';
import { memo, type KeyboardEvent, type ReactNode } from 'react';
import {
  WORKSPACE_MODE_META,
  WORKSPACE_MODE_ORDER,
  type TimelineDisplayMode,
} from './timelineChronicleModel';

interface WorkspaceHeaderBarProps {
  displayMode: TimelineDisplayMode;
  onChangeDisplayMode: (mode: TimelineDisplayMode) => void;
  contextContent?: ReactNode;
  rightContent?: ReactNode;
  subBarContent?: ReactNode;
}

const MODE_ICONS: Record<TimelineDisplayMode, typeof GitBranch> = {
  graph: GitBranch,
  bands: Layers,
  chronicle: List,
};

export const WorkspaceHeaderBar = memo(function WorkspaceHeaderBar({
  displayMode,
  onChangeDisplayMode,
  contextContent,
  rightContent,
  subBarContent,
}: WorkspaceHeaderBarProps) {
  const activeMeta = WORKSPACE_MODE_META[displayMode];

  const handleTabListKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const currentIdx = WORKSPACE_MODE_ORDER.indexOf(displayMode);
    if (currentIdx === -1) return;

    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (currentIdx + 1) % WORKSPACE_MODE_ORDER.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (currentIdx - 1 + WORKSPACE_MODE_ORDER.length) % WORKSPACE_MODE_ORDER.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = WORKSPACE_MODE_ORDER.length - 1;
    }

    if (nextIdx === null) return;
    e.preventDefault();
    const nextMode = WORKSPACE_MODE_ORDER[nextIdx];
    onChangeDisplayMode(nextMode);
    const nextTab = e.currentTarget.querySelector<HTMLButtonElement>(
      `[data-workspace-tab="${nextMode}"]`,
    );
    nextTab?.focus();
  };

  return (
    <div className="sticky top-[var(--top-bar-height,49px)] z-30 bg-[#050811]/95 backdrop-blur-md border border-slate-800/90 rounded-t-2xl shadow-md">
      <div className="px-3 sm:px-5 py-2 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar min-w-0">
          <div
            className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-xs font-sans shrink-0"
            role="tablist"
            aria-label="Режим рабочего пространства"
            onKeyDown={handleTabListKeyDown}
          >
            {WORKSPACE_MODE_ORDER.map((modeId) => {
              const meta = WORKSPACE_MODE_META[modeId];
              const Icon = MODE_ICONS[modeId];
              const isSelected = displayMode === modeId;
              return (
                <button
                  key={modeId}
                  type="button"
                  role="tab"
                  id={`workspace-tab-${modeId}`}
                  data-workspace-tab={modeId}
                  aria-selected={isSelected}
                  aria-controls={`workspace-panel-${modeId}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => onChangeDisplayMode(modeId)}
                  title={`${meta.label} (клавиша ${meta.hotkey}) — ${meta.subtitle}`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                    isSelected
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{meta.label}</span>
                  <kbd
                    className={`hidden md:inline font-mono text-[10px] leading-none px-1 py-0.5 rounded ${
                      isSelected
                        ? 'bg-slate-950/20 text-slate-950/80'
                        : 'text-slate-500'
                    }`}
                  >
                    {meta.hotkey}
                  </kbd>
                </button>
              );
            })}
          </div>

          <span
            className="hidden 2xl:inline text-xs font-sans text-slate-400 truncate"
            title={activeMeta.subtitle}
          >
            {activeMeta.subtitle}
          </span>

          {contextContent}
        </div>

        {rightContent}
      </div>

      {subBarContent}
    </div>
  );
});
