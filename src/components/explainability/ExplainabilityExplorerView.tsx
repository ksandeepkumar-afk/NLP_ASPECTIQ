import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  MessageSquareText,
  ShieldCheck,
} from 'lucide-react';
import { fetchFeedbackAnalytics } from '../../services/modelAdapter';
import {
  DashboardSection,
  FeedbackAnalyticsSummary,
  StatementAnalysisOutput,
} from '../../types/absa';
import { SentimentLabel } from '../common/SentimentLabel';
import { InteractiveWordExplorer } from '../workbench/InteractiveWordExplorer';

interface ExplainabilityExplorerViewProps {
  activeStatement: StatementAnalysisOutput | null;
  onNavigateSection: (section: DashboardSection) => void;
}

export function ExplainabilityExplorerView({
  activeStatement,
  onNavigateSection,
}: ExplainabilityExplorerViewProps) {
  const [highlightedPhrase, setHighlightedPhrase] = useState<string | null>(null);
  const [feedbackStats, setFeedbackStats] = useState<FeedbackAnalyticsSummary | null>(null);

  useEffect(() => {
    fetchFeedbackAnalytics().then(setFeedbackStats);
  }, []);

  useEffect(() => {
    setHighlightedPhrase(null);
  }, [activeStatement?.analysisId]);

  const reliability = activeStatement?.reliability;

  return (
    <div className="space-y-6">
      {/* Section 1: Deep Explainability & Reliability Inspector */}
      {!activeStatement ? (
        <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#131B2E] border border-slate-800 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6 text-blue-400" aria-hidden="true" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="font-display text-lg font-semibold text-white">
              No Statement Selected for Explainability Audit
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Analyze a statement in Statement Intelligence or reopen any record from Analysis
              History to inspect verbatim evidence spans, contextual modifiers, and calibration
              provenance.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection(DashboardSection.Workbench)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 rounded-lg transition-colors whitespace-nowrap"
          >
            <MessageSquareText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Open Statement Intelligence</span>
          </button>
        </section>
      ) : (
        <>
          {/* Reliability & Calibration Provenance Summary */}
          <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
              <div>
                <p className="text-xs font-mono text-slate-400">
                  Audit ID: {activeStatement.analysisId ?? activeStatement.statementId}
                </p>
                <h2 className="font-display text-base font-semibold text-white mt-0.5">
                  Evidence Grounding, Contextual Scope & Reliability Breakdown
                </h2>
              </div>
              <SentimentLabel polarity={activeStatement.overallSentiment} />
            </div>

            {reliability && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block">Confidence Provenance</span>
                  <span className="font-semibold text-slate-100 block mt-0.5">
                    {reliability.modelConfidenceLabel}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {reliability.confidenceCalibrationType}
                  </span>
                </div>

                <div>
                  <span className="text-slate-400 block">Evidence Strength</span>
                  <span
                    className={`font-semibold block mt-0.5 ${
                      reliability.evidenceStrength === 'Strong'
                        ? 'text-emerald-400'
                        : reliability.evidenceStrength === 'Moderate'
                        ? 'text-blue-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {reliability.evidenceStrength} ({Math.round(reliability.evidenceCoverageRatio * 100)}
                    % coverage)
                  </span>
                </div>

                <div>
                  <span className="text-slate-400 block">Ambiguous Aspects</span>
                  <span className="font-mono font-semibold text-white tabular-nums block mt-0.5">
                    {reliability.ambiguousAspectCount} / {activeStatement.aspects.length}
                  </span>
                </div>

                <div>
                  <span className="text-slate-400 block">Abstention Status</span>
                  {reliability.abstained ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-300 mt-0.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Abstained
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-400 mt-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Committed
                    </span>
                  )}
                </div>
              </div>
            )}

            {reliability && (
              <p className="text-xs text-slate-400 pt-3 border-t border-slate-800/80 leading-relaxed">
                {reliability.abstentionReason ?? reliability.confidenceExplanation}
              </p>
            )}
          </section>

          {/* Interactive Word & Phrase Attribution Explorer */}
          <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  Interactive Phrase & Span Grounding
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Click any aspect below or span token inside the statement to inspect its supporting
                  verbatim evidence
                </p>
              </div>
              {highlightedPhrase && (
                <button
                  type="button"
                  onClick={() => setHighlightedPhrase(null)}
                  className="text-xs text-blue-400 hover:text-blue-300 whitespace-nowrap"
                >
                  Clear highlight
                </button>
              )}
            </div>

            <InteractiveWordExplorer
              text={activeStatement.originalText}
              spans={activeStatement.highlightedSpans}
              highlightedPhrase={highlightedPhrase}
            />

            {activeStatement.aspects.length > 0 && (
              <div className="pt-4 border-t border-slate-800/80 space-y-3">
                <h4 className="text-xs font-semibold text-slate-300">
                  Per-Aspect Evidence & Contextual Markers
                </h4>
                <div className="divide-y divide-slate-800/70">
                  {activeStatement.aspects.map((asp) => {
                    const phrase = asp.evidencePhrase || asp.opinionExpression;
                    const isFocused = highlightedPhrase === phrase;
                    return (
                      <div
                        key={asp.id}
                        onClick={() => setHighlightedPhrase(isFocused ? null : phrase)}
                        className={`py-3 px-2 rounded-lg cursor-pointer transition-colors space-y-1.5 text-xs ${
                          isFocused ? 'bg-blue-500/10' : 'hover:bg-[#11192D]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-white">
                            {asp.aspectTerm ?? 'Implicit Target'} ·{' '}
                            <span className="text-slate-400 font-normal">{asp.aspectCategory}</span>
                          </span>
                          <span className="font-mono text-slate-300 tabular-nums">
                            <span
                              className={
                                asp.sentiment === 'Positive'
                                  ? 'text-emerald-400'
                                  : asp.sentiment === 'Negative'
                                  ? 'text-rose-400'
                                  : 'text-slate-300'
                              }
                            >
                              {asp.sentiment}
                            </span>
                            {' · '}
                            Evidence: {asp.evidenceStrength ?? 'Moderate'}
                            {asp.confidenceEstimate !== null && asp.confidenceEstimate !== undefined
                              ? ` · Est ~${Math.round(asp.confidenceEstimate * 100)}%`
                              : ''}
                          </span>
                        </div>
                        <p className="text-blue-200 font-mono">
                          Evidence span: "{phrase}"
                          {asp.evidenceStartOffset !== undefined &&
                            asp.evidenceEndOffset !== undefined &&
                            asp.evidenceEndOffset > asp.evidenceStartOffset && (
                              <span className="text-slate-500">
                                {' '}
                                [{asp.evidenceStartOffset}:{asp.evidenceEndOffset}]
                              </span>
                            )}
                        </p>
                        {asp.explanation && (
                          <p className="text-slate-300 leading-relaxed">{asp.explanation}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {/* Section 2: Human Feedback & Correction Analytics */}
      <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Human Feedback & Correction Analytics
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Aggregates persisted user corrections across statement reviews and tracks eligible
              samples for local TF-IDF adaptive evaluation
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection(DashboardSection.Benchmarks)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Cpu className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Open Evaluation Lab</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>

        {!feedbackStats ? (
          <p className="text-xs text-slate-400">Loading feedback analytics...</p>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs">
              <div>
                <span className="text-slate-400 block">Total Reviews</span>
                <span className="font-mono text-lg font-bold text-white tabular-nums">
                  {feedbackStats.totalFeedback}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Accurate</span>
                <span className="font-mono text-lg font-bold text-emerald-400 tabular-nums">
                  {feedbackStats.accurateCount}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Corrections Logged</span>
                <span className="font-mono text-lg font-bold text-amber-300 tabular-nums">
                  {feedbackStats.totalCorrections}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Extraction Mistakes</span>
                <span className="font-mono text-lg font-bold text-rose-400 tabular-nums">
                  {feedbackStats.extractionMistakeCount}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Sentiment Disagreements</span>
                <span className="font-mono text-lg font-bold text-blue-300 tabular-nums">
                  {feedbackStats.sentimentDisagreementCount}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-800/80 text-xs">
              <div className="space-y-2">
                <p className="font-semibold text-slate-200">Most Corrected Aspects</p>
                {feedbackStats.mostCorrectedAspects.length === 0 ? (
                  <p className="text-slate-500">No aspect-specific corrections yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {feedbackStats.mostCorrectedAspects.map((a) => (
                      <li key={a.aspect} className="flex justify-between">
                        <span className="text-slate-300 truncate">{a.aspect}</span>
                        <span className="font-mono text-slate-400 tabular-nums">{a.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-slate-200">Common Mistake Types</p>
                {feedbackStats.commonMistakeTypes.length === 0 ? (
                  <p className="text-slate-500">No flagged mistake categories yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {feedbackStats.commonMistakeTypes.map((m) => (
                      <li key={m.issueType} className="flex justify-between">
                        <span className="text-slate-300 truncate">{m.issueType}</span>
                        <span className="font-mono text-slate-400 tabular-nums">{m.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-slate-200">Sentiment Disagreement Pairs</p>
                {feedbackStats.sentimentDisagreementPairs.length === 0 ? (
                  <p className="text-slate-500">No label disagreements logged yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {feedbackStats.sentimentDisagreementPairs.map((p) => (
                      <li
                        key={`${p.predicted}-${p.corrected}`}
                        className="flex justify-between"
                      >
                        <span className="text-slate-300">
                          {p.predicted} → <span className="text-blue-300">{p.corrected}</span>
                        </span>
                        <span className="font-mono text-slate-400 tabular-nums">{p.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <p className="text-xs text-slate-400 pt-3 border-t border-slate-800/80">
              {feedbackStats.adaptationNote}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
