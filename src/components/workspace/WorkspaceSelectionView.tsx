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

const WORKSPACE_MODULES: Array<{
  section: DashboardSection;
  title: string;
  description: string;
  icon: typeof MessageSquareText;
}> = [
  {
    section: DashboardSection.Workbench,
    title: 'Statement Intelligence',
    description:
      'Analyze statements with verbatim evidence phrases, contextual markers, prediction reliability, and structured feedback corrections.',
    icon: MessageSquareText,
  },
  {
    section: DashboardSection.BatchIngestion,
    title: 'Batch Intelligence',
    description:
      'Ingest CSV datasets with optional speaker, timestamp, and entity columns for chunked ABSA processing and semantic search.',
    icon: FileSpreadsheet,
  },
  {
    section: DashboardSection.Conversation,
    title: 'Conversation Intelligence',
    description:
      'Track chronological multi-turn sentiment timelines, speaker dynamics, tone shifts, and repeated topics.',
    icon: MessagesSquare,
  },
  {
    section: DashboardSection.AspectDiscovery,
    title: 'Aspect Discovery',
    description:
      'Discover domain-agnostic aspect themes via dense embeddings and silhouette-tuned clustering with Rename, Merge, Split, and Reject curation.',
    icon: Layers,
  },
  {
    section: DashboardSection.TemporalIntelligence,
    title: 'Temporal Intelligence',
    description:
      'Detect improving, deteriorating, and emerging negative aspects plus z-score complaint spikes using actual timestamps.',
    icon: Clock,
  },
  {
    section: DashboardSection.ComparativeIntelligence,
    title: 'Comparative Intelligence',
    description:
      'Compare two datasets, entities/products, time periods, or Gemini API vs Local deterministic configurations side-by-side.',
    icon: GitCompare,
  },
  {
    section: DashboardSection.ExplainabilityExplorer,
    title: 'Explainability Explorer',
    description:
      'Inspect evidence grounding, contextual modifiers, uncertainty abstention telemetry, and human feedback correction analytics.',
    icon: ShieldCheck,
  },
  {
    section: DashboardSection.Benchmarks,
    title: 'Evaluation Lab',
    description:
      'Run zero-leakage held-out evaluations across TF-IDF, Clause-Scoped NB, and Gemini API with aspect-pair F1 and adaptive before-vs-after checks.',
    icon: Cpu,
  },
  {
    section: DashboardSection.History,
    title: 'Analysis History',
    description:
      'Search, reopen, export, and manage persisted statement, batch, conversation, and structured correction records.',
    icon: History,
  },
  {
    section: DashboardSection.Diagnostics,
    title: 'Model & System Diagnostics',
    description:
      'Inspect active runtime architecture, SQLite storage counts, API latency/token logs, privacy, and calibration policies.',
    icon: Activity,
  },
];

export function WorkspaceSelectionView({
  onSelectModule,
  onBackToWelcome,
}: WorkspaceSelectionViewProps) {
  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 relative overflow-hidden flex flex-col">
      <div
        className="pointer-events-none absolute -top-32 right-0 w-[480px] h-[480px] rounded-full bg-violet-600/10 blur-[120px]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute bottom-0 -left-24 w-[440px] h-[440px] rounded-full bg-blue-600/10 blur-[120px]"
        aria-hidden="true"
      />

      <header className="relative z-10 h-16 border-b border-slate-800/80 bg-[#0A0F1C]/90 backdrop-blur-sm px-6 sm:px-10 flex items-center justify-between gap-6">
        <button
          type="button"
          onClick={onBackToWelcome}
          className="font-display text-base font-bold tracking-wider text-slate-100 hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        >
          ASPECTIQ <span className="text-blue-400 font-mono text-xs">3.0</span>
        </button>

        <button
          type="button"
          onClick={onBackToWelcome}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Back to Welcome</span>
        </button>
      </header>

      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-6 sm:px-10 py-10 sm:py-12 space-y-8">
        <div className="space-y-2 animate-enter">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            AspectIQ 3.0 Workspaces
          </h1>
          <p className="text-sm sm:text-base text-slate-400">
            Select an intelligence module for evidence-grounded, context-aware opinion analysis.
          </p>
        </div>

        <section
          aria-label="Intelligence Workspaces"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-enter-delay-1"
        >
          {WORKSPACE_MODULES.map((mod) => (
            <WorkspaceCard
              key={mod.section}
              title={mod.title}
              description={mod.description}
              icon={mod.icon}
              onSelect={() => onSelectModule(mod.section)}
            />
          ))}
        </section>
      </main>
    </div>
  );
}
