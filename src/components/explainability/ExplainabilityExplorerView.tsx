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
        <section className="bg-white border border-[#E6E1D8] rounded-xl p-10 text-center space-y-4 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
          <div className="w-12 h-12 rounded-xl bg-[#EBF5EF] border border-[#CBE5D6] flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6 text-[#236B4B]" aria-hidden="true" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">
              No Statement Selected for Explainability Audit
            </h2>
            <p className="text-xs sm:text-sm text-[#57534E] leading-relaxed">
              Analyze a statement in Statement Intelligence or reopen any record from Analysis
              History to inspect verbatim evidence spans, contextual modifiers, and calibration
              provenance.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection(DashboardSection.Workbench)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap"
          >
            <MessageSquareText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Open Statement Intelligence</span>
          </button>
        </section>
      ) : (
        <div className="space-y-6 animate-enter">
          {/* Reliability & Calibration Provenance Summary */}
          <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[#EFECE6]">
              <div>
                <p className="text-xs font-mono text-[#78716C]">
                  Audit ID: {activeStatement.analysisId ?? activeStatement.statementId}
                </p>
                <h2 className="font-display text-base font-semibold text-[#1C1917] mt-0.5">
                  Evidence Grounding, Contextual Scope &amp; Reliability Breakdown
                </h2>
              </div>
              <SentimentLabel polarity={activeStatement.overallSentiment} variant="badge" />
            </div>

            {reliability && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-[#78716C] block">Confidence Provenance</span>
                  <span className="font-semibold text-[#1C1917] block mt-0.5">
                    {reliability.modelConfidenceLabel}
                  </span>
                  <span className="font-mono text-[11px] text-[#78716C]">
                    {reliability.confidenceCalibrationType}
                  </span>
                </div>

                <div>
                  <span className="text-[#78716C] block">Evidence Strength</span>
                  <span
                    className={`font-semibold block mt-0.5 ${
                      reliability.evidenceStrength === 'Strong'
                        ? 'text-[#236B4B]'
                        : reliability.evidenceStrength === 'Moderate'
                        ? 'text-[#0F766E]'
                        : 'text-[#9A560B]'
                    }`}
                  >
                    {reliability.evidenceStrength} ({Math.round(reliability.evidenceCoverageRatio * 100)}
                    % coverage)
                  </span>
                </div>

                <div>
                  <span className="text-[#78716C] block">Ambiguous Aspects</span>
                  <span className="font-mono font-semibold text-[#1C1917] tabular-nums block mt-0.5">
                    {reliability.ambiguousAspectCount} / {activeStatement.aspects.length}
                  </span>
                </div>

                <div>
                  <span className="text-[#78716C] block">Abstention Status</span>
                  {reliability.abstained ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#9A560B] mt-0.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Abstained
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#236B4B] mt-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Committed
                    </span>
                  )}
                </div>
              </div>
            )}

            {reliability && (
              <p className="text-xs text-[#57534E] pt-3 border-t border-[#EFECE6] leading-relaxed">
                {reliability.abstentionReason ?? reliability.confidenceExplanation}
              </p>
            )}
          </section>

          {/* Interactive Word & Phrase Attribution Explorer */}
          <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
              <div>
                <h3 className="font-display text-base font-semibold text-[#1C1917]">
                  Interactive Phrase &amp; Span Grounding
                </h3>
                <p className="text-xs text-[#78716C] mt-0.5">
                  Click any aspect below or span token inside the statement to inspect its supporting
                  verbatim evidence.
                </p>
              </div>
              {highlightedPhrase && (
                <button
                  type="button"
                  onClick={() => setHighlightedPhrase(null)}
                  className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] whitespace-nowrap"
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
              <div className="pt-4 border-t border-[#EFECE6] space-y-3">
                <h4 className="text-xs font-semibold text-[#44403C]">
                  Per-Aspect Evidence &amp; Contextual Markers
                </h4>
                <div className="divide-y divide-[#EFECE6]">
                  {activeStatement.aspects.map((asp) => {
                    const phrase = asp.evidencePhrase || asp.opinionExpression;
                    const isFocused = highlightedPhrase === phrase;
                    return (
                      <div
                        key={asp.id}
                        onClick={() => setHighlightedPhrase(isFocused ? null : phrase)}
                        className={`py-3 px-3 rounded-lg cursor-pointer transition-colors space-y-1.5 text-xs ${
                          isFocused ? 'bg-[#EEF6F5]' : 'hover:bg-[#FAF8F5]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#1C1917]">
                            {asp.aspectTerm ?? 'Implicit Target'} ·{' '}
                            <span className="text-[#78716C] font-normal">{asp.aspectCategory}</span>
                          </span>
                          <span className="font-mono text-[#57534E] tabular-nums">
                            <span
                              className={
                                asp.sentiment === 'Positive'
                                  ? 'text-[#236B4B] font-semibold'
                                  : asp.sentiment === 'Negative'
                                  ? 'text-[#B43D25] font-semibold'
                                  : 'text-[#57534E] font-medium'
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
                        <p className="text-[#0F766E] font-mono">
                          Evidence span: &ldquo;{phrase}&rdquo;
                          {asp.evidenceStartOffset !== undefined &&
                            asp.evidenceEndOffset !== undefined &&
                            asp.evidenceEndOffset > asp.evidenceStartOffset && (
                              <span className="text-[#78716C]">
                                {' '}
                                [{asp.evidenceStartOffset}:{asp.evidenceEndOffset}]
                              </span>
                            )}
                        </p>
                        {asp.explanation && (
                          <p className="text-[#44403C] leading-relaxed">{asp.explanation}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Section 2: Human Feedback & Correction Analytics */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EFECE6]">
          <div>
            <h3 className="font-display text-base font-semibold text-[#1C1917]">
              Human Feedback &amp; Correction Analytics
            </h3>
            <p className="text-xs text-[#78716C] mt-0.5">
              Aggregates persisted user corrections across statement reviews and tracks eligible
              samples for local TF-IDF adaptive evaluation.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection(DashboardSection.Benchmarks)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F766E] bg-[#EEF6F5] hover:bg-[#E1F0EE] border border-[#CBE2DF] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Cpu className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Open Evaluation Lab</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>

        {!feedbackStats ? (
          <p className="text-xs text-[#78716C]">Loading feedback analytics...</p>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs">
              <div>
                <span className="text-[#78716C] block">Total Reviews</span>
                <span className="font-mono text-lg font-bold text-[#1C1917] tabular-nums">
                  {feedbackStats.totalFeedback}
                </span>
              </div>
              <div>
                <span className="text-[#78716C] block">Accurate</span>
                <span className="font-mono text-lg font-bold text-[#236B4B] tabular-nums">
                  {feedbackStats.accurateCount}
                </span>
              </div>
              <div>
                <span className="text-[#78716C] block">Corrections Logged</span>
                <span className="font-mono text-lg font-bold text-[#9A560B] tabular-nums">
                  {feedbackStats.totalCorrections}
                </span>
              </div>
              <div>
                <span className="text-[#78716C] block">Extraction Mistakes</span>
                <span className="font-mono text-lg font-bold text-[#B43D25] tabular-nums">
                  {feedbackStats.extractionMistakeCount}
                </span>
              </div>
              <div>
                <span className="text-[#78716C] block">Sentiment Disagreements</span>
                <span className="font-mono text-lg font-bold text-[#0F766E] tabular-nums">
                  {feedbackStats.sentimentDisagreementCount}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-[#EFECE6] text-xs">
              <div className="space-y-2">
                <p className="font-semibold text-[#1C1917]">Most Corrected Aspects</p>
                {feedbackStats.mostCorrectedAspects.length === 0 ? (
                  <p className="text-[#78716C]">No aspect-specific corrections yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {feedbackStats.mostCorrectedAspects.map((a) => (
                      <li key={a.aspect} className="flex justify-between">
                        <span className="text-[#44403C] truncate">{a.aspect}</span>
                        <span className="font-mono text-[#78716C] tabular-nums">{a.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-[#1C1917]">Common Mistake Types</p>
                {feedbackStats.commonMistakeTypes.length === 0 ? (
                  <p className="text-[#78716C]">No flagged mistake categories yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {feedbackStats.commonMistakeTypes.map((m) => (
                      <li key={m.issueType} className="flex justify-between">
                        <span className="text-[#44403C] truncate">{m.issueType}</span>
                        <span className="font-mono text-[#78716C] tabular-nums">{m.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-[#1C1917]">Sentiment Disagreement Pairs</p>
                {feedbackStats.sentimentDisagreementPairs.length === 0 ? (
                  <p className="text-[#78716C]">No label disagreements logged yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {feedbackStats.sentimentDisagreementPairs.map((p) => (
                      <li
                        key={`${p.predicted}-${p.corrected}`}
                        className="flex justify-between"
                      >
                        <span className="text-[#44403C]">
                          {p.predicted} →{' '}
                          <span className="font-semibold text-[#0F766E]">{p.corrected}</span>
                        </span>
                        <span className="font-mono text-[#78716C] tabular-nums">{p.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <p className="text-xs text-[#78716C] pt-3 border-t border-[#EFECE6]">
              {feedbackStats.adaptationNote}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
