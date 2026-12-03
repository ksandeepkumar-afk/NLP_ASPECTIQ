import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Flag,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ThumbsUp,
} from 'lucide-react';
import { OPTIONAL_STATEMENT_EXAMPLES } from '../../data/sampleDataset';
import { validateSingleStatementInput } from '../../services/csvParser';
import { analyzeSingleStatement, submitPredictionFeedback } from '../../services/modelAdapter';
import { exportSingleStatementJson } from '../../services/reportExport';
import {
  DashboardSection,
  OverallSentiment,
  StatementAnalysisOutput,
} from '../../types/absa';
import { SentimentLabel } from '../common/SentimentLabel';
import { InteractiveWordExplorer } from './InteractiveWordExplorer';

interface ReviewWorkbenchProps {
  initialStatement?: StatementAnalysisOutput | null;
  draftText?: string;
  onDraftTextChange?: (text: string) => void;
  savedResult?: StatementAnalysisOutput | null;
  onSavedResultChange?: (result: StatementAnalysisOutput | null) => void;
  onNavigateSection: (section: DashboardSection) => void;
}

export function ReviewWorkbench({
  initialStatement,
  draftText,
  onDraftTextChange,
  savedResult,
  onSavedResultChange,
  onNavigateSection,
}: ReviewWorkbenchProps) {
  const [internalText, setInternalText] = useState(initialStatement?.originalText ?? '');
  const [internalResult, setInternalResult] = useState<StatementAnalysisOutput | null>(
    initialStatement ?? null
  );

  const statementText = draftText !== undefined ? draftText : internalText;
  const setStatementText = (val: string) => {
    if (onDraftTextChange) onDraftTextChange(val);
    else setInternalText(val);
  };

  const result = savedResult !== undefined ? savedResult : internalResult;
  const setResult = (val: StatementAnalysisOutput | null) => {
    if (onSavedResultChange) onSavedResultChange(val);
    else setInternalResult(val);
  };

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [processingTimeMs, setProcessingTimeMs] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedAspectEvidence, setSelectedAspectEvidence] = useState<string | null>(null);

  // Structured Human Feedback & Correction State
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [correctionType, setCorrectionType] = useState<
    'sentiment_correction' | 'aspect_correction' | 'extraction_error'
  >('sentiment_correction');
  const [originalAspect, setOriginalAspect] = useState('');
  const [correctedAspect, setCorrectedAspect] = useState('');
  const [correctedOpinion, setCorrectedOpinion] = useState('');
  const [correctedSentiment, setCorrectedSentiment] = useState<OverallSentiment>('Positive');
  const [extractionIncorrect, setExtractionIncorrect] = useState(false);
  const [correctedInterpretation, setCorrectedInterpretation] = useState('');
  const [feedbackNotes, setFeedbackNotes] = useState('');
  const [feedbackStatus, setFeedbackStatus] = useState<string | null>(null);
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);

  useEffect(() => {
    if (initialStatement) {
      if (onDraftTextChange) onDraftTextChange(initialStatement.originalText);
      else setInternalText(initialStatement.originalText);
      if (onSavedResultChange) onSavedResultChange(initialStatement);
      else setInternalResult(initialStatement);
      setErrorMessage(null);
      setFeedbackStatus(null);
      setFeedbackOpen(false);
      setSelectedAspectEvidence(null);
    }
  }, [initialStatement, onDraftTextChange, onSavedResultChange]);

  const handleTextChange = (value: string) => {
    setStatementText(value);
    if (errorMessage) setErrorMessage(null);
  };

  const handleClear = () => {
    setStatementText('');
    setResult(null);
    setErrorMessage(null);
    setProcessingTimeMs(null);
    setFeedbackStatus(null);
    setFeedbackOpen(false);
    setSelectedAspectEvidence(null);
    setFeedbackNotes('');
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateSingleStatementInput(statementText);
    if (!validation.valid) {
      setErrorMessage(validation.error);
      return;
    }

    setIsAnalyzing(true);
    setErrorMessage(null);
    setFeedbackStatus(null);
    setFeedbackOpen(false);
    setSelectedAspectEvidence(null);

    try {
      const response = await analyzeSingleStatement(statementText.trim());
      if (!response.ok || !response.result) {
        setErrorMessage(response.errorMessage ?? 'Unable to analyze statement.');
        return;
      }

      setResult(response.result);
      setProcessingTimeMs(response.processingTimeMs ?? null);
      const firstAsp = response.result.aspects[0];
      setOriginalAspect(firstAsp ? firstAsp.aspectTerm ?? firstAsp.aspectCategory : '');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSubmitFeedback = async (isCorrect: boolean) => {
    if (!result) return;
    setIsSubmittingFeedback(true);
    try {
      const resp = await submitPredictionFeedback({
        analysisId: result.analysisId ?? `ANL-LOCAL-${Date.now()}`,
        inputText: result.originalText,
        predictedSentiment: result.overallSentiment,
        isCorrect,
        reportedIssue: isCorrect
          ? null
          : extractionIncorrect || correctionType === 'extraction_error'
          ? 'Aspect Extraction Error'
          : correctionType === 'aspect_correction'
          ? 'Aspect Label Correction'
          : 'Sentiment Disagreement',
        notes: isCorrect ? null : feedbackNotes.trim() || null,
        feedbackType: isCorrect ? 'accuracy_flag' : correctionType,
        originalAspect: isCorrect ? null : originalAspect.trim() || null,
        correctedAspect: isCorrect ? null : correctedAspect.trim() || null,
        correctedOpinion: isCorrect ? null : correctedOpinion.trim() || null,
        correctedSentiment: isCorrect ? null : correctedSentiment,
        extractionIncorrect: isCorrect ? false : extractionIncorrect || correctionType === 'extraction_error',
        correctedInterpretation: isCorrect ? null : correctedInterpretation.trim() || null,
      });
      if (resp.ok) {
        setFeedbackStatus(
          isCorrect
            ? 'Feedback saved: marked accurate.'
            : 'Structured correction saved to SQLite for Feedback Analytics and Evaluation Lab.'
        );
        setFeedbackOpen(false);
        setFeedbackNotes('');
        setCorrectedAspect('');
        setCorrectedOpinion('');
        setCorrectedInterpretation('');
      }
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  const reliability = result?.reliability;

  return (
    <div className="space-y-6">
      {/* Main Statement Input Card */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EFECE6]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">
              Analyze a Statement
            </h2>
            <p className="text-xs sm:text-sm text-[#57534E] mt-0.5">
              Enter any review, message, or comment to extract aspects, sentiment, tone, intent, and
              supporting evidence.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {result && (
              <button
                type="button"
                onClick={() => onNavigateSection(DashboardSection.ExplainabilityExplorer)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F766E] bg-[#EEF6F5] hover:bg-[#E1F0EE] border border-[#CBE2DF] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Explainability</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateSection(DashboardSection.BatchIngestion)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#44403C] bg-[#FAF8F5] hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#78716C] shrink-0" aria-hidden="true" />
              <span>Switch to Batch CSV</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleAnalyze} className="space-y-4">
          <label className="block space-y-2">
            <span className="sr-only">Statement to analyze</span>
            <textarea
              rows={4}
              value={statementText}
              onChange={(e) => handleTextChange(e.target.value)}
              placeholder="Enter any sentence, statement, comment, review, or feedback to analyze..."
              className="w-full px-4 py-3 text-sm text-[#1C1917] bg-[#FAF8F5] focus:bg-white border border-[#DED8CE] rounded-xl placeholder:text-[#8C867E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] leading-relaxed transition-colors"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#78716C]">Try example:</span>
            {OPTIONAL_STATEMENT_EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setStatementText(ex.text);
                  setErrorMessage(null);
                }}
                className="px-2.5 py-1 text-xs font-medium text-[#44403C] bg-[#F4F1EA] hover:bg-[#EAE5DC] border border-[#E6E1D8] rounded-md transition-colors whitespace-nowrap"
              >
                {ex.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-[#78716C] font-mono tabular-nums">
              {statementText.length} / 4000 characters
            </span>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleClear}
                disabled={isAnalyzing && !statementText && !result}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#57534E] hover:text-[#1C1917] bg-white hover:bg-[#F4F1EA] border border-[#E6E1D8] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Clear</span>
              </button>

              <button
                type="submit"
                disabled={isAnalyzing}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shadow-[0_1px_2px_rgba(15,118,110,0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
              >
                {isAnalyzing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{isAnalyzing ? 'Analyzing...' : 'Analyze'}</span>
              </button>
            </div>
          </div>
        </form>

        {errorMessage && (
          <div
            role="alert"
            className="p-4 rounded-xl border bg-[#FDF1EE] border-[#F4D0C8] text-[#9E3520] text-xs flex items-start gap-3"
          >
            <AlertCircle className="w-4 h-4 text-[#C84B31] mt-0.5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold text-[#7F2917]">Validation or Analysis Error</p>
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
          </div>
        )}
      </section>

      {/* Structured Analysis Outputs */}
      {result && (
        <div className="space-y-6 animate-enter">
          {/* 1. Overall Summary & Pragmatic Profile */}
          <section
            aria-label="Analysis Summary"
            className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EFECE6]">
              <div className="flex flex-wrap items-center gap-3">
                <SentimentLabel polarity={result.overallSentiment} variant="badge" />
                <span className="text-xs text-[#57534E]">
                  Uncertainty:{' '}
                  <strong className="font-semibold text-[#1C1917]">
                    {result.uncertaintyLevel}
                  </strong>
                </span>
                {reliability && (
                  <span className="text-xs text-[#57534E]">
                    · Evidence:{' '}
                    <strong className="font-semibold text-[#1C1917]">
                      {reliability.evidenceStrength}
                    </strong>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs text-[#78716C] font-mono tabular-nums">
                {result.analysisId && <span>{result.analysisId}</span>}
                {processingTimeMs !== null && <span>{processingTimeMs} ms</span>}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-base font-medium text-[#1C1917] leading-relaxed">
                {result.insights.interpretation}
              </p>
              <p className="text-sm text-[#57534E] leading-relaxed">{result.explanation}</p>
            </div>

            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#EFECE6] text-xs">
              <div className="space-y-1">
                <dt className="text-[#78716C]">Comment Type</dt>
                <dd className="font-semibold text-[#1C1917]">{result.commentTypes.join(' · ')}</dd>
              </div>
              <div className="space-y-1">
                <dt className="text-[#78716C]">Tone</dt>
                <dd className="font-semibold text-[#1C1917]">{result.tone}</dd>
              </div>
              <div className="space-y-1">
                <dt className="text-[#78716C]">Emotion</dt>
                <dd className="font-semibold text-[#1C1917]">{result.emotion}</dd>
              </div>
              <div className="space-y-1">
                <dt className="text-[#78716C]">Communication Intent</dt>
                <dd className="font-semibold text-[#1C1917]">{result.communicationIntent}</dd>
              </div>
            </dl>

            {(result.uncertaintyLevel !== 'Low' || result.insights.ambiguityNote) && (
              <div className="rounded-xl bg-[#FDF6E9] border border-[#EFE0BF] p-4 flex items-start gap-3 text-xs text-[#7C4508]">
                <AlertTriangle
                  className="w-4 h-4 text-[#B46914] mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#693904]">
                    Ambiguity Notice ({result.uncertaintyLevel} uncertainty)
                  </p>
                  <p className="leading-relaxed">
                    {result.uncertaintyReason ||
                      result.insights.ambiguityNote ||
                      'This statement may carry context-dependent or ambiguous intent.'}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* 2. Aspect-Based Sentiment Table */}
          <section className="bg-white border border-[#E6E1D8] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
            <div className="px-5 sm:px-6 py-4 border-b border-[#EFECE6] flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-[#1C1917]">
                  Aspect &amp; Opinion Breakdown
                </h3>
                <p className="text-xs text-[#78716C] mt-0.5">
                  Select any row to highlight its verbatim supporting phrase in the text explorer
                  below.
                </p>
              </div>
              <span className="font-mono text-xs text-[#57534E] tabular-nums">
                {result.aspects.length} aspect{result.aspects.length === 1 ? '' : 's'}
              </span>
            </div>

            {result.aspects.length === 0 ? (
              <div className="p-6 text-xs sm:text-sm text-[#57534E]">
                No distinct target aspect identified in this statement.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F4F1EA] border-b border-[#E6E1D8] text-[#57534E] font-semibold">
                      <th className="py-3 px-5 sm:px-6 whitespace-nowrap">Aspect</th>
                      <th className="py-3 px-4 whitespace-nowrap">Sentiment</th>
                      <th className="py-3 px-4">Opinion &amp; Verbatim Evidence</th>
                      <th className="py-3 px-4 whitespace-nowrap">Evidence / Confidence</th>
                      <th className="py-3 px-5 sm:px-6">Explanation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {result.aspects.map((asp) => {
                      const evidenceKey =
                        asp.evidencePhrase || asp.opinionExpression || asp.aspectTerm;
                      const isRowActive =
                        Boolean(selectedAspectEvidence) && selectedAspectEvidence === evidenceKey;
                      const confidencePct =
                        asp.confidenceEstimate !== null && asp.confidenceEstimate !== undefined
                          ? Math.round(asp.confidenceEstimate * 100)
                          : null;

                      return (
                        <tr
                          key={asp.id}
                          onClick={() =>
                            setSelectedAspectEvidence(isRowActive ? null : evidenceKey ?? null)
                          }
                          className={`cursor-pointer transition-colors ${
                            isRowActive ? 'bg-[#EEF6F5]' : 'hover:bg-[#FAF8F5]'
                          }`}
                        >
                          <td className="py-3.5 px-5 sm:px-6 align-top whitespace-nowrap space-y-0.5">
                            <p className="font-semibold text-[#1C1917]">
                              {asp.aspectTerm ? `"${asp.aspectTerm}"` : 'Implicit'}
                            </p>
                            <p className="text-[#78716C]">
                              {asp.aspectCategory} · {asp.isImplicit ? 'Implicit' : 'Explicit'}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap align-top space-y-1">
                            <SentimentLabel polarity={asp.sentiment} />
                            {asp.abstained && (
                              <span className="block text-[11px] font-medium text-[#9A560B]">
                                Abstained
                              </span>
                            )}
                            {asp.isAmbiguous && !asp.abstained && (
                              <span className="block text-[11px] font-medium text-[#9A560B]">
                                Ambiguous
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 align-top space-y-1 max-w-xs">
                            <p className="text-[#1C1917] font-medium">{asp.opinionExpression}</p>
                            {asp.evidencePhrase && (
                              <p className="text-[#0F766E] font-mono text-[11px]">
                                &ldquo;{asp.evidencePhrase}&rdquo;
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap align-top space-y-1.5 tabular-nums">
                            <p className="text-[#1C1917] font-medium">
                              {asp.evidenceStrength ?? 'Strong'}
                            </p>
                            {confidencePct !== null ? (
                              <div className="flex items-center gap-2">
                                <div className="w-14 h-1.5 rounded-full bg-[#EAE5DC] overflow-hidden">
                                  <div
                                    className="h-full bg-[#0F766E]"
                                    style={{ width: `${confidencePct}%` }}
                                  />
                                </div>
                                <span className="text-[#57534E] font-mono text-[11px]">
                                  {confidencePct}%
                                </span>
                              </div>
                            ) : (
                              <span className="text-[#78716C] font-mono text-[11px]">--</span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 sm:px-6 align-top text-[#44403C] max-w-sm leading-relaxed">
                            {asp.explanation || asp.abstentionReason || '--'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 3. Interactive Evidence Highlighter */}
          <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
              <div>
                <h3 className="font-display text-base font-semibold text-[#1C1917]">
                  Verbatim Evidence Highlighter
                </h3>
                <p className="text-xs text-[#78716C] mt-0.5">
                  Click any highlighted phrase to see why it was tagged and which aspect it supports.
                </p>
              </div>
            </div>

            <InteractiveWordExplorer
              text={result.originalText}
              spans={result.highlightedSpans}
              highlightedPhrase={selectedAspectEvidence}
            />

            {(result.insights.positiveExpressions.length > 0 ||
              result.insights.negativeExpressions.length > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#EFECE6] text-xs">
                {result.insights.positiveExpressions.length > 0 && (
                  <div className="space-y-1">
                    <p className="font-semibold text-[#236B4B]">Positive Expressions</p>
                    <p className="text-[#44403C] leading-relaxed">
                      {result.insights.positiveExpressions.map((e) => `"${e}"`).join(', ')}
                    </p>
                  </div>
                )}
                {result.insights.negativeExpressions.length > 0 && (
                  <div className="space-y-1">
                    <p className="font-semibold text-[#B43D25]">Negative Expressions</p>
                    <p className="text-[#44403C] leading-relaxed">
                      {result.insights.negativeExpressions.map((e) => `"${e}"`).join(', ')}
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 4. Collapsible Advanced Technical Disclosures */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {reliability && (
              <details className="group bg-white border border-[#E6E1D8] rounded-xl shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
                <summary className="list-none cursor-pointer px-5 py-4 flex items-center justify-between gap-3 text-xs select-none">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {reliability.abstained || reliability.lowConfidenceWarning ? (
                      <ShieldAlert className="w-4 h-4 text-[#B46914] shrink-0" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-[#236B4B] shrink-0" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <span className="font-display text-sm font-semibold text-[#1C1917] block">
                        Prediction Reliability &amp; Modifiers
                      </span>
                      <span className="text-[#78716C]">
                        {reliability.modelConfidence !== null
                          ? `${(reliability.modelConfidence * 100).toFixed(1)}% · `
                          : ''}
                        {reliability.evidenceStrength} evidence ·{' '}
                        {reliability.abstained ? 'Abstained' : 'Active prediction'}
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    className="w-4 h-4 text-[#78716C] shrink-0 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>

                <div className="px-5 pb-5 pt-3 border-t border-[#EFECE6] space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg bg-[#FAF8F5] border border-[#EFECE6] space-y-0.5">
                      <p className="text-[#78716C]">Model Confidence</p>
                      <p className="font-mono font-semibold text-[#1C1917] tabular-nums">
                        {reliability.modelConfidence !== null
                          ? `${(reliability.modelConfidence * 100).toFixed(1)}%`
                          : 'Unavailable'}
                      </p>
                      <p className="text-[11px] text-[#78716C]">{reliability.modelConfidenceLabel}</p>
                    </div>

                    <div className="p-3 rounded-lg bg-[#FAF8F5] border border-[#EFECE6] space-y-0.5">
                      <p className="text-[#78716C]">Evidence Coverage</p>
                      <p className="font-mono font-semibold text-[#1C1917] tabular-nums">
                        {(reliability.evidenceCoverageRatio * 100).toFixed(0)}%
                      </p>
                      <p className="text-[11px] text-[#78716C]">
                        {reliability.ambiguousAspectCount} ambiguous aspect
                        {reliability.ambiguousAspectCount === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>

                  <p className="text-[#57534E] leading-relaxed">
                    {reliability.confidenceExplanation}
                  </p>

                  {reliability.abstentionReason && (
                    <p className="text-[#9A560B] bg-[#FDF6E9] border border-[#EFE0BF] rounded-lg p-2.5 leading-relaxed">
                      {reliability.abstentionReason}
                    </p>
                  )}

                  {reliability.contextualModifiers.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-[#EFECE6]">
                      <p className="font-semibold text-[#1C1917]">
                        Contextual Modifiers ({reliability.contextualModifiers.length})
                      </p>
                      <ul className="space-y-1 text-[#44403C]">
                        {reliability.contextualModifiers.map((mod, idx) => (
                          <li key={idx}>
                            <span className="font-mono text-[#0F766E]">{mod.type}</span> ·{' '}
                            <span className="font-medium text-[#1C1917]">"{mod.phrase}"</span> —{' '}
                            {mod.note}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </details>
            )}

            <details className="group bg-white border border-[#E6E1D8] rounded-xl shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
              <summary className="list-none cursor-pointer px-5 py-4 flex items-center justify-between gap-3 text-xs select-none">
                <div className="min-w-0">
                  <span className="font-display text-sm font-semibold text-[#1C1917] block">
                    Sarcasm, Negation &amp; Calibration Provenance
                  </span>
                  <span className="text-[#78716C]">
                    {result.languageAnalysis.detectedLanguage} · Sarcasm:{' '}
                    {result.languageAnalysis.sarcasmOrIrony} · Negation:{' '}
                    {result.languageAnalysis.containsNegation ? 'Present' : 'None'}
                  </span>
                </div>
                <ChevronDown
                  className="w-4 h-4 text-[#78716C] shrink-0 transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>

              <dl className="px-5 pb-5 pt-3 border-t border-[#EFECE6] space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 py-1 border-b border-[#EFECE6]">
                  <dt className="text-[#78716C]">Detected Language</dt>
                  <dd className="font-medium text-[#1C1917]">
                    {result.languageAnalysis.detectedLanguage}
                  </dd>
                </div>

                <div className="py-1 border-b border-[#EFECE6] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#78716C]">Sarcasm / Irony</dt>
                    <dd
                      className={`font-medium ${
                        result.languageAnalysis.sarcasmOrIrony === 'Detected'
                          ? 'text-[#9A560B]'
                          : 'text-[#1C1917]'
                      }`}
                    >
                      {result.languageAnalysis.sarcasmOrIrony}
                    </dd>
                  </div>
                  {result.languageAnalysis.sarcasmNote && (
                    <p className="text-[#57534E] leading-relaxed">
                      {result.languageAnalysis.sarcasmNote}
                    </p>
                  )}
                </div>

                <div className="py-1 border-b border-[#EFECE6] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#78716C]">Negation / Double Negative</dt>
                    <dd className="font-medium text-[#1C1917]">
                      {result.languageAnalysis.containsNegation ? 'Negation Present' : 'None'}
                      {result.languageAnalysis.containsDoubleNegative ? ' · Double Negative' : ''}
                    </dd>
                  </div>
                  {result.languageAnalysis.negationNote && (
                    <p className="text-[#57534E] leading-relaxed">
                      {result.languageAnalysis.negationNote}
                    </p>
                  )}
                </div>

                {result.languageAnalysis.figurativeOrImplicitNote && (
                  <div className="py-1 border-b border-[#EFECE6] space-y-1">
                    <dt className="text-[#78716C]">Figurative / Implicit Context</dt>
                    <dd className="text-[#57534E] leading-relaxed">
                      {result.languageAnalysis.figurativeOrImplicitNote}
                    </dd>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <dt className="text-[#78716C]">Calibration Policy</dt>
                  <dd className="font-medium text-[#1C1917]">
                    {result.languageAnalysis.confidenceScore !== null
                      ? `${(result.languageAnalysis.confidenceScore * 100).toFixed(1)}% · `
                      : ''}
                    {result.languageAnalysis.confidenceStatus}
                  </dd>
                </div>
              </dl>
            </details>
          </div>

          {/* 5. Human Feedback & Export Strip */}
          <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 shadow-[0_1px_2px_rgba(28,25,23,0.03)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-[#1C1917]">
                  Feedback, Corrections &amp; Export
                </p>
                <p className="text-[#78716C]">
                  Verify accuracy or log structured corrections to improve local model evaluation.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isSubmittingFeedback}
                  onClick={() => handleSubmitFeedback(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#236B4B] bg-[#EBF5EF] hover:bg-[#DCF0E4] border border-[#CBE5D6] rounded-lg transition-colors whitespace-nowrap"
                >
                  <ThumbsUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Mark Accurate</span>
                </button>

                <button
                  type="button"
                  disabled={isSubmittingFeedback}
                  onClick={() => setFeedbackOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#B43D25] bg-[#FDF1EE] hover:bg-[#FAE3DD] border border-[#F4D0C8] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Flag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Correct Prediction</span>
                </button>

                <button
                  type="button"
                  onClick={() => exportSingleStatementJson(result)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#44403C] bg-[#FAF8F5] hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Export JSON</span>
                </button>
              </div>
            </div>

            {feedbackOpen && (
              <div className="pt-4 border-t border-[#EFECE6] space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-[#57534E] font-medium">Correction Type</span>
                    <select
                      value={correctionType}
                      onChange={(e) =>
                        setCorrectionType(
                          e.target.value as
                            | 'sentiment_correction'
                            | 'aspect_correction'
                            | 'extraction_error'
                        )
                      }
                      className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    >
                      <option value="sentiment_correction">Sentiment Disagreement</option>
                      <option value="aspect_correction">Aspect / Opinion Correction</option>
                      <option value="extraction_error">Aspect Extraction Mistake</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[#57534E] font-medium">Corrected Overall Sentiment</span>
                    <select
                      value={correctedSentiment}
                      onChange={(e) => setCorrectedSentiment(e.target.value as OverallSentiment)}
                      className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    >
                      <option value="Positive">Positive</option>
                      <option value="Negative">Negative</option>
                      <option value="Neutral">Neutral</option>
                      <option value="Mixed">Mixed</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[#57534E] font-medium">Corrected Aspect Label</span>
                    <input
                      type="text"
                      value={correctedAspect}
                      onChange={(e) => setCorrectedAspect(e.target.value)}
                      placeholder="e.g. Thermal Performance"
                      className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg placeholder:text-[#8C867E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={correctedOpinion}
                    onChange={(e) => setCorrectedOpinion(e.target.value)}
                    placeholder="Corrected opinion phrase (optional)"
                    className="px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg placeholder:text-[#8C867E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  />
                  <input
                    type="text"
                    value={correctedInterpretation}
                    onChange={(e) => setCorrectedInterpretation(e.target.value)}
                    placeholder="Corrected interpretation / note (optional)"
                    className="px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg placeholder:text-[#8C867E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-[#44403C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={extractionIncorrect}
                      onChange={(e) => setExtractionIncorrect(e.target.checked)}
                      className="rounded border-[#DED8CE] text-[#0F766E] focus:ring-[#0F766E]"
                    />
                    <span>Flag missed or inaccurate aspect extraction</span>
                  </label>

                  <button
                    type="button"
                    disabled={isSubmittingFeedback}
                    onClick={() => handleSubmitFeedback(false)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#C84B31] hover:bg-[#B43D25] rounded-lg transition-colors whitespace-nowrap"
                  >
                    Save Structured Correction
                  </button>
                </div>
              </div>
            )}

            {feedbackStatus && (
              <p className="text-xs text-[#236B4B] flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{feedbackStatus}</span>
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
