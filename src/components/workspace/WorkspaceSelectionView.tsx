import {
  Activity,
  ArrowLeft,
  Clock,
  Cpu,
  FileSpreadsheet,
  GitCompare,
  History,
  Layers,
  MessageSquareText,
  MessagesSquare,
  ShieldCheck,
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
    id: 'core',
    heading: 'Core Analysis Workflows',
    subtitle: 'Start here to analyze individual statements, upload CSV datasets, or inspect conversations.',
    featured: true,
    columnsClass: 'grid-cols-1 md:grid-cols-3',
    modules: [
      {
        section: DashboardSection.Workbench,
        title: 'Statement Intelligence',
        description:
          'Analyze any sentence or review with aspect-opinion extraction, emotion, intent, and clickable evidence.',
        icon: MessageSquareText,
        accentTone: 'teal',
      },
      {
        section: DashboardSection.BatchIngestion,
        title: 'Batch Intelligence',
        description:
          'Upload multi-column CSV files or paste lines for chunked analysis, topic clustering, and semantic search.',
        icon: FileSpreadsheet,
        accentTone: 'sage',
      },
      {
        section: DashboardSection.Conversation,
        title: 'Conversation Analyzer',
        description:
          'Track turn-by-turn sentiment flow, speaker shifts, and recurring discussion themes.',
        icon: MessagesSquare,
        accentTone: 'teal',
      },
    ],
  },
  {
    id: 'explore',
    heading: 'Explore & Insights',
    subtitle: 'Discover emerging themes, temporal changes, cohort differences, and prediction rationale.',
    columnsClass: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4',
    modules: [
      {
        section: DashboardSection.AspectDiscovery,
        title: 'Aspect Discovery',
        description:
          'Cluster discovered aspects and curate labels with Rename, Merge, Split, and Reject actions.',
        icon: Layers,
        accentTone: 'lavender',
      },
      {
        section: DashboardSection.TemporalIntelligence,
        title: 'Temporal Trends',
        description:
          'Spot improving or declining aspects and z-score complaint spikes across timestamps.',
        icon: Clock,
        accentTone: 'amber',
      },
      {
        section: DashboardSection.ComparativeIntelligence,
        title: 'Comparative View',
        description:
          'Compare datasets, entities, time windows, or Gemini API vs Local inference side-by-side.',
        icon: GitCompare,
        accentTone: 'lavender',
      },
      {
        section: DashboardSection.ExplainabilityExplorer,
        title: 'Explainability Explorer',
        description:
          'Audit verbatim evidence spans, contextual modifiers, uncertainty flags, and human corrections.',
        icon: ShieldCheck,
        accentTone: 'sage',
      },
    ],
  },
  {
    id: 'research',
    heading: 'Research, History & System',
    subtitle: 'Benchmark held-out models, reopen saved runs, and inspect local storage and API status.',
    columnsClass: 'grid-cols-1 md:grid-cols-3',
    modules: [
      {
        section: DashboardSection.Benchmarks,
        title: 'Evaluation Lab',
        description:
          'Run held-out evaluations across TF-IDF, Clause-Scoped NB, and live inference with aspect-pair F1.',
        icon: Cpu,
        accentTone: 'amber',
      },
      {
        section: DashboardSection.History,
        title: 'Analysis History',
        description:
          'Search, reopen, export, and manage persisted statement, batch, and conversation records.',
        icon: History,
        accentTone: 'stone',
      },
      {
        section: DashboardSection.Diagnostics,
        title: 'System Diagnostics',
        description:
          'Review active runtime pipeline, SQLite row counts, API latency logs, and calibration rules.',
        icon: Activity,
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
            Jump straight into analysis or explore discovery, trends, and evaluation tools.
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
