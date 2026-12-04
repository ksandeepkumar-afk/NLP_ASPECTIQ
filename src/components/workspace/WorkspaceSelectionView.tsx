import {
  ArrowLeft,
  Clock,
  FileSpreadsheet,
  History,
  Layers,
  MessageSquareText,
  MessagesSquare,
} from 'lucide-react';
import { DashboardSection } from '../../types/absa';
import { WorkspaceCard } from './WorkspaceCard';

interface WorkspaceSelectionViewProps {
  onSelectModule: (section: DashboardSection) => void;
  onBackToWelcome: () => void;
}

interface WorkspaceGroup {
  id: string;
  heading: string;
  subtitle: string;
  featured?: boolean;
  columnsClass: string;
  modules: Array<{
    section: DashboardSection;
    title: string;
    description: string;
    icon: typeof MessageSquareText;
    accentTone: 'teal' | 'lavender' | 'amber' | 'sage' | 'stone';
  }>;
}

const WORKSPACE_GROUPS: WorkspaceGroup[] = [
  {
    id: 'primary',
    heading: 'Primary Analysis',
    subtitle: 'Analyze individual statements, process CSV or pasted batches, and inspect multi-turn conversations.',
    featured: true,
    columnsClass: 'grid-cols-1 md:grid-cols-3',
    modules: [
      {
        section: DashboardSection.Workbench,
        title: 'Statement Analyzer',
        description:
          'Extract aspects, opinion terms, tone, emotion, intent, sarcasm, negation, and verbatim evidence.',
        icon: MessageSquareText,
        accentTone: 'teal',
      },
      {
        section: DashboardSection.BatchIngestion,
        title: 'Batch Intelligence',
        description:
          'Upload CSV files or paste multiple lines for validation, aspect aggregation, sentiment distribution, and CSV export.',
        icon: FileSpreadsheet,
        accentTone: 'sage',
      },
      {
        section: DashboardSection.Conversation,
        title: 'Conversation Analyzer',
        description:
          'Analyze chronological dialogue turn by turn with speaker attribution, sentiment flow, and thread synthesis.',
        icon: MessagesSquare,
        accentTone: 'teal',
      },
    ],
  },
  {
    id: 'intelligence',
    heading: 'Aspect and Trend Intelligence',
    subtitle: 'Discover latent aspect themes with embeddings and explore timestamped sentiment shifts.',
    columnsClass: 'grid-cols-1 md:grid-cols-2',
    modules: [
      {
        section: DashboardSection.AspectDiscovery,
        title: 'Aspect Discovery',
        description:
          'Cluster opinion expressions with semantic embeddings and cosine similarity, then rename, merge, split, or reject themes.',
        icon: Layers,
        accentTone: 'lavender',
      },
      {
        section: DashboardSection.TemporalIntelligence,
        title: 'Temporal Intelligence (Exploratory)',
        description:
          'Inspect timestamped sentiment trends, improving or deteriorating aspects, and emerging negative themes.',
        icon: Clock,
        accentTone: 'amber',
      },
    ],
  },
  {
    id: 'records',
    heading: 'Records',
    subtitle: 'Search, reopen, export, and manage persisted statement, batch, and conversation analyses.',
    columnsClass: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3',
    modules: [
      {
        section: DashboardSection.History,
        title: 'Analysis History',
        description:
          'Retrieve saved records from local SQLite storage, reopen previous results, export reports, or delete entries.',
        icon: History,
        accentTone: 'stone',
      },
    ],
  },
];

export function WorkspaceSelectionView({
  onSelectModule,
  onBackToWelcome,
}: WorkspaceSelectionViewProps) {
  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] flex flex-col">
      <header className="h-16 border-b border-[#E6E1D8] bg-[#FAF8F5]/95 backdrop-blur-sm px-6 sm:px-10 flex items-center justify-between gap-6 sticky top-0 z-20">
        <button
          type="button"
          onClick={onBackToWelcome}
          className="inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded px-1 py-0.5"
        >
          <span className="w-2.5 h-2.5 rounded-xs bg-[#0F766E]" aria-hidden="true" />
          <span className="font-display text-base font-bold tracking-tight text-[#1C1917]">
            AspectIQ
          </span>
        </button>

        <button
          type="button"
          onClick={onBackToWelcome}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#44403C] hover:text-[#1C1917] bg-white hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Overview</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 sm:px-10 py-10 sm:py-12 space-y-10">
        <div className="space-y-2 animate-enter">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917]">
            Choose a Workspace
          </h1>
          <p className="text-sm sm:text-base text-[#57534E]">
            Select one of the six analysis, aspect discovery, temporal trend, or history workspaces.
          </p>
        </div>

        <div className="space-y-10 animate-enter-delay-1">
          {WORKSPACE_GROUPS.map((group) => (
            <section key={group.id} aria-labelledby={`group-${group.id}`} className="space-y-4">
              <div className="space-y-1">
                <h2
                  id={`group-${group.id}`}
                  className="font-display text-base font-semibold text-[#1C1917]"
                >
                  {group.heading}
                </h2>
                <p className="text-xs sm:text-sm text-[#78716C]">{group.subtitle}</p>
              </div>

              <div className={`grid ${group.columnsClass} gap-4`}>
                {group.modules.map((mod) => (
                  <WorkspaceCard
                    key={mod.section}
                    title={mod.title}
                    description={mod.description}
                    icon={mod.icon}
                    accentTone={mod.accentTone}
                    featured={group.featured}
                    onSelect={() => onSelectModule(mod.section)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
