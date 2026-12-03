import {
  Activity,
  Clock,
  Cpu,
  FileSpreadsheet,
  GitCompare,
  History,
  Layers,
  LayoutGrid,
  MessageSquareText,
  MessagesSquare,
  ShieldCheck,
  X,
} from 'lucide-react';
import { DashboardSection } from '../../types/absa';

interface SidebarProps {
  activeSection: DashboardSection;
  onSelectSection: (section: DashboardSection) => void;
  onBackToWorkspaces: () => void;
  onBackToWelcome: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  id: DashboardSection;
  label: string;
  icon: typeof MessageSquareText;
}

interface NavGroup {
  heading: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'Analyze',
    items: [
      { id: DashboardSection.Workbench, label: 'Statement Intelligence', icon: MessageSquareText },
      { id: DashboardSection.BatchIngestion, label: 'Batch Intelligence', icon: FileSpreadsheet },
      { id: DashboardSection.Conversation, label: 'Conversation Analyzer', icon: MessagesSquare },
    ],
  },
  {
    heading: 'Explore & Insights',
    items: [
      { id: DashboardSection.AspectDiscovery, label: 'Aspect Discovery', icon: Layers },
      { id: DashboardSection.TemporalIntelligence, label: 'Temporal Trends', icon: Clock },
      { id: DashboardSection.ComparativeIntelligence, label: 'Comparative View', icon: GitCompare },
      { id: DashboardSection.ExplainabilityExplorer, label: 'Explainability', icon: ShieldCheck },
    ],
  },
  {
    heading: 'Research & System',
    items: [
      { id: DashboardSection.Benchmarks, label: 'Evaluation Lab', icon: Cpu },
      { id: DashboardSection.History, label: 'Analysis History', icon: History },
      { id: DashboardSection.Diagnostics, label: 'System Diagnostics', icon: Activity },
    ],
  },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  onBackToWorkspaces,
  onBackToWelcome,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const handleSelect = (id: DashboardSection) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const handleWorkspaces = () => {
    onBackToWorkspaces();
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#1C1917]/30 backdrop-blur-[2px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#F4F1EA] border-r border-[#E6E1D8] flex flex-col transition-transform duration-150 ease-out lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Primary Sidebar Navigation"
      >
        <div className="h-16 px-5 border-b border-[#E6E1D8] flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onBackToWelcome}
            className="inline-flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-md px-1 py-0.5"
          >
            <span
              className="w-2.5 h-2.5 rounded-xs bg-[#0F766E] shrink-0"
              aria-hidden="true"
            />
            <span className="font-display text-base font-bold tracking-tight text-[#1C1917] whitespace-nowrap">
              AspectIQ
            </span>
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            className="p-2 text-[#57534E] hover:text-[#1C1917] lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-md"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3 pt-3 pb-2">
          <button
            type="button"
            onClick={handleWorkspaces}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#44403C] hover:text-[#1C1917] bg-white/80 hover:bg-white border border-[#E6E1D8] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#0F766E] shrink-0" aria-hidden="true" />
            <span>All Workspaces</span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-2 space-y-5 overflow-y-auto">
          {NAV_GROUPS.map((group) => (
            <div key={group.heading} className="space-y-1">
              <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                {group.heading}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                        isActive
                          ? 'bg-white text-[#0F766E] border border-[#DCD6CA] shadow-[0_1px_2px_rgba(28,25,23,0.04)] font-semibold'
                          : 'text-[#44403C] hover:text-[#1C1917] hover:bg-[#EAE5DC]/70 border border-transparent'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#0F766E]' : 'text-[#78716C]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="px-4 py-3.5 border-t border-[#E6E1D8] text-xs text-[#78716C]">
          <p className="font-medium text-[#44403C]">Opinion Intelligence</p>
          <p className="mt-0.5 text-[11px] leading-relaxed">
            Evidence-grounded ABSA with local SQLite persistence.
          </p>
        </div>
      </aside>
    </>
  );
}
