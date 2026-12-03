import { ArrowLeft, Download, FileSpreadsheet, Menu, MessageSquareText } from 'lucide-react';
import { DashboardSection } from '../../types/absa';

interface TopBarProps {
  activeSection: DashboardSection;
  hasBatchResults: boolean;
  onOpenMobileMenu: () => void;
  onBackToWorkspaces: () => void;
  onPrimaryAction: () => void;
}

const SECTION_TITLES: Record<DashboardSection, string> = {
  [DashboardSection.Workbench]: 'Statement Intelligence',
  [DashboardSection.BatchIngestion]: 'Batch Intelligence',
  [DashboardSection.Conversation]: 'Conversation Analyzer',
  [DashboardSection.AspectDiscovery]: 'Aspect Discovery',
  [DashboardSection.TemporalIntelligence]: 'Temporal Trends',
  [DashboardSection.ComparativeIntelligence]: 'Comparative View',
  [DashboardSection.ExplainabilityExplorer]: 'Explainability & Reliability',
  [DashboardSection.Benchmarks]: 'Evaluation Lab',
  [DashboardSection.History]: 'Analysis History',
  [DashboardSection.Diagnostics]: 'System Diagnostics',
};

export function TopBar({
  activeSection,
  hasBatchResults,
  onOpenMobileMenu,
  onBackToWorkspaces,
  onPrimaryAction,
}: TopBarProps) {
  const showStatementQuickAction =
    !hasBatchResults && activeSection === DashboardSection.BatchIngestion;

  return (
    <header className="h-16 bg-[#FAF8F5]/95 backdrop-blur-sm border-b border-[#E6E1D8] px-4 sm:px-8 flex items-center justify-between gap-6 shrink-0 sticky top-0 z-20">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="p-2 -ml-2 text-[#57534E] hover:text-[#1C1917] lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-md"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <button
            type="button"
            onClick={onBackToWorkspaces}
            className="hidden sm:inline-flex items-center gap-1.5 text-[#57534E] hover:text-[#1C1917] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded px-1 py-0.5"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Workspaces</span>
          </button>
          <span className="text-[#C7C0B5] hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-display font-semibold text-[#1C1917] truncate">
            {SECTION_TITLES[activeSection]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onPrimaryAction}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-[0_1px_2px_rgba(15,118,110,0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF8F5]"
        >
          {hasBatchResults ? (
            <>
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Export Batch CSV</span>
            </>
          ) : showStatementQuickAction ? (
            <>
              <MessageSquareText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Analyze Statement</span>
            </>
          ) : (
            <>
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Upload Batch CSV</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
