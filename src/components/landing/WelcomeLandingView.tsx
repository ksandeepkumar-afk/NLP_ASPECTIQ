import { ArrowRight, FileSpreadsheet, Layers, MessageSquareText, ShieldCheck, TrendingUp } from 'lucide-react';

interface WelcomeLandingViewProps {
  onGetStarted: () => void;
  onStartStatement?: () => void;
  onStartBatch?: () => void;
}

const CAPABILITY_PILLARS = [
  {
    icon: ShieldCheck,
    accentClass: 'bg-[#EBF5EF] text-[#236B4B] border-[#CBE5D6]',
    title: 'Evidence-Grounded Clarity',
    description:
      'Every extracted aspect connects directly to verbatim phrases, modifiers, and honest uncertainty estimates.',
  },
  {
    icon: Layers,
    accentClass: 'bg-[#F3F0FA] text-[#5D4A96] border-[#DDD6F0]',
    title: 'Domain-Independent Themes',
    description:
      'Analyze products, support chats, hospitality reviews, or open feedback without configuring rigid templates.',
  },
  {
    icon: TrendingUp,
    accentClass: 'bg-[#FDF6E9] text-[#9A560B] border-[#EFE0BF]',
    title: 'Batch, Clustering & Temporal Trends',
    description:
      'Process CSV datasets, cluster opinion spans via embeddings, and inspect sentiment shifts across timestamps.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Add text or CSV data',
    detail: 'Paste a single statement, upload a multi-column CSV file, or import a multi-turn conversation.',
  },
  {
    step: '02',
    title: 'Inspect aspects & tone',
    detail: 'Review extracted aspect-opinion pairs, emotion, intent, sarcasm, negation, and verbatim highlights.',
  },
  {
    step: '03',
    title: 'Discover, track & export',
    detail: 'Cluster latent themes, explore temporal trends, reopen saved records, and export CSV or JSON.',
  },
];

export function WelcomeLandingView({
  onGetStarted,
  onStartStatement,
  onStartBatch,
}: WelcomeLandingViewProps) {
  const handlePrimary = onStartStatement ?? onGetStarted;
  const handleBatch = onStartBatch ?? onGetStarted;

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 sm:px-10 h-20 flex items-center justify-between gap-6 border-b border-[#E6E1D8]/70">
        <div className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#0F766E]" aria-hidden="true" />
          <span className="font-display text-lg font-bold tracking-tight text-[#1C1917]">
            AspectIQ
          </span>
        </div>

        <nav className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleBatch}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#44403C] hover:text-[#1C1917] rounded-lg hover:bg-[#F0ECE3] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#78716C]" aria-hidden="true" />
            <span>Batch CSV</span>
          </button>

          <button
            type="button"
            onClick={onGetStarted}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#1C1917] bg-white hover:bg-[#F4F1EA] border border-[#DED8CE] rounded-lg transition-colors whitespace-nowrap shadow-[0_1px_2px_rgba(28,25,23,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <span>All Workspaces</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#57534E]" aria-hidden="true" />
          </button>
        </nav>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 sm:px-10 py-10 lg:py-16 flex flex-col justify-center gap-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6 animate-enter">
            <p className="text-xs font-semibold tracking-wider uppercase text-[#0F766E]">
              Aspect-Based Opinion Intelligence
            </p>

            <div className="space-y-3">
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#1C1917] leading-[1.12] text-balance">
                Understand language, aspect by aspect.
              </h1>
              <p className="text-base sm:text-lg text-[#57534E] leading-relaxed max-w-xl">
                Turn raw reviews, feedback, and conversations into clear aspect-opinion breakdowns,
                tone and intent signals, and verifiable evidence — without complex setup.
              </p>
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handlePrimary}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-xl shadow-[0_2px_6px_rgba(15,118,110,0.22)] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF8F5]"
              >
                <MessageSquareText className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Analyze a Statement</span>
              </button>

              <button
                type="button"
                onClick={handleBatch}
                className="inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold text-[#1C1917] bg-white hover:bg-[#F4F1EA] border border-[#DED8CE] rounded-xl transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#0F766E] shrink-0" aria-hidden="true" />
                <span>Upload CSV Dataset</span>
              </button>

              <button
                type="button"
                onClick={onGetStarted}
                className="inline-flex items-center gap-1 px-2 py-2 text-xs font-medium text-[#57534E] hover:text-[#0F766E] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded"
              >
                <span>Browse 6 workspaces</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Crisp light-mode editorial preview illustration */}
          <div className="lg:col-span-6 animate-enter-delay-1" aria-hidden="true">
            <div className="rounded-2xl border border-[#E6E1D8] bg-white p-6 shadow-[0_6px_24px_rgba(28,25,23,0.05)] space-y-5">
              <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3.5">
                <div className="space-y-0.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                    Example Output Structure
                  </p>
                  <p className="text-xs font-medium text-[#44403C]">
                    Illustrative multi-aspect breakdown
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-[#FDF6E9] border border-[#EFE0BF] text-[#9A560B] text-xs font-semibold">
                  Mixed Sentiment
                </span>
              </div>

              <div className="rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] p-4 text-sm leading-relaxed text-[#292524]">
                “The{' '}
                <mark className="bg-[#EBF5EF] text-[#1D543B] border-b-2 border-[#2E7D5B] px-1 py-0.5 rounded-xs font-medium">
                  display brightness
                </mark>{' '}
                is impressive outdoors, though{' '}
                <mark className="bg-[#FDF1EE] text-[#9E3520] border-b-2 border-[#C84B31] px-1 py-0.5 rounded-xs font-medium">
                  shipping arrived late
                </mark>{' '}
                with{' '}
                <mark className="bg-[#F3F1ED] text-[#44403C] border-b-2 border-[#8C867E] px-1 py-0.5 rounded-xs font-medium">
                  standard packaging
                </mark>
                .”
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-lg border border-[#E6E1D8] bg-[#FAF8F5] p-3 space-y-1">
                  <p className="text-[11px] text-[#78716C]">Aspect</p>
                  <p className="font-semibold text-[#1C1917]">Display</p>
                  <p className="text-[#236B4B] font-medium">Positive · “impressive”</p>
                </div>
                <div className="rounded-lg border border-[#E6E1D8] bg-[#FAF8F5] p-3 space-y-1">
                  <p className="text-[11px] text-[#78716C]">Aspect</p>
                  <p className="font-semibold text-[#1C1917]">Delivery</p>
                  <p className="text-[#B43D25] font-medium">Negative · “arrived late”</p>
                </div>
                <div className="rounded-lg border border-[#E6E1D8] bg-[#FAF8F5] p-3 space-y-1">
                  <p className="text-[11px] text-[#78716C]">Aspect</p>
                  <p className="font-semibold text-[#1C1917]">Packaging</p>
                  <p className="text-[#5C5752] font-medium">Neutral · “standard”</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#EFECE6] text-xs text-[#57534E]">
                <span>
                  Tone <strong className="text-[#1C1917] font-medium">Balanced</strong> · Intent{' '}
                  <strong className="text-[#1C1917] font-medium">Product Feedback</strong>
                </span>
                <span className="font-mono text-[11px] text-[#0F766E]">
                  3 grounded evidence spans
                </span>
              </div>
            </div>
          </div>
        </div>

        <section
          aria-label="How AspectIQ Works"
          className="rounded-2xl border border-[#E6E1D8] bg-white p-6 sm:p-7 grid grid-cols-1 md:grid-cols-3 gap-6 animate-enter-delay-1"
        >
          {WORKFLOW_STEPS.map((item) => (
            <div key={item.step} className="space-y-1.5">
              <p className="font-mono text-xs font-semibold text-[#0F766E]">Step {item.step}</p>
              <h2 className="font-display text-sm font-semibold text-[#1C1917]">{item.title}</h2>
              <p className="text-xs text-[#57534E] leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </section>

        <section
          aria-label="Platform Capabilities"
          className="grid grid-cols-1 md:grid-cols-3 gap-5 animate-enter-delay-2"
        >
          {CAPABILITY_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="rounded-xl border border-[#E6E1D8] bg-white p-5 space-y-2.5 shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${pillar.accentClass}`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </span>
                  <h2 className="font-display text-sm font-semibold text-[#1C1917]">
                    {pillar.title}
                  </h2>
                </div>
                <p className="text-xs text-[#57534E] leading-relaxed">{pillar.description}</p>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
