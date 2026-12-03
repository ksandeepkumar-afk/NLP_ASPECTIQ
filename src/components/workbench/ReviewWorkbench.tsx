import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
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
            ? 'Feedback recorded: Marked accurate.'
            : 'Structured correction saved to SQLite. Available for Feedback Analytics and Evaluation Lab adaptive retraining.'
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
      <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              What does this statement actually mean?
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Domain-independent analysis with verbatim evidence grounding, contextual modifier
              detection, and prediction reliability scoring.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {result && (
              <button
                type="button"
                onClick={() => onNavigateSection(DashboardSection.ExplainabilityExplorer)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Explainability Explorer</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateSection(DashboardSection.BatchIngestion)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#131B2E] hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>Open Batch Intelligence</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleAnalyze} className="space-y-4">
          <label className="block space-y-2">
            <span className="sr-only">Statement to analyze</span>
            <textarea
              rows={5}
              value={statementText}
              onChange={(e) => handleTextChange(e.target.value)}
              placeholder="Enter any sentence, statement, comment, review, or feedback to analyze..."
              className="w-full px-4 py-3 text-sm text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 leading-relaxed"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400">Try example:</span>
            {OPTIONAL_STATEMENT_EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setStatementText(ex.text);
                  setErrorMessage(null);
                }}
                className="px-2.5 py-1 text-xs font-medium text-slate-300 bg-[#131B2E] hover:bg-slate-800 border border-slate-800 hover:border-slate-700 rounded-md transition-colors whitespace-nowrap"
              >
                {ex.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              {statementText.length} / 4000 characters
            </span>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleClear}
                disabled={isAnalyzing && !statementText && !result}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-300 bg-[#131B2E] hover:bg-slate-800 border border-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Clear</span>
              </button>

              <button
                type="submit"
                disabled={isAnalyzing}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-medium text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D1322]"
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
            className="p-4 rounded-lg border bg-rose-950/40 border-rose-500/30 text-rose-200 text-xs flex items-start gap-3"
          >
            <AlertCircle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold text-rose-100">Validation / Analysis Error</p>
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
          </div>
        )}
      </section>

      {/* Structured Analysis Outputs */}
      {result && (
        <div className="space-y-6">
          {/* 5 Independent Classification Dimensions */}
          <section
            aria-label="Independent Classification Dimensions"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4"
          >
            <div className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-4 space-y-1.5">
              <p className="text-xs font-medium text-slate-400">A. Overall Sentiment</p>
              <div className="pt-0.5">
                <SentimentLabel polarity={result.overallSentiment} />
              </div>
              <p className="text-xs text-slate-400">
                Uncertainty:{' '}
                <span className="font-medium text-slate-200">{result.uncertaintyLevel}</span>
              </p>
            </div>

            <div className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-4 space-y-1.5">
              <p className="text-xs font-medium text-slate-400">B. Comment Type</p>
              <p className="text-sm font-semibold text-white leading-snug">
                {result.commentTypes.join(' · ')}
              </p>
              <p className="text-xs text-slate-400">Pragmatic classification</p>
            </div>

            <div className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-4 space-y-1.5">
              <p className="text-xs font-medium text-slate-400">C. Tone</p>
              <p className="text-sm font-semibold text-white">{result.tone}</p>
              <p className="text-xs text-slate-400">Delivery &amp; attitude</p>
            </div>

            <div className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-4 space-y-1.5">
              <p className="text-xs font-medium text-slate-400">D. Emotion</p>
              <p className="text-sm font-semibold text-white">{result.emotion}</p>
              <p className="text-xs text-slate-400">Expressed affect</p>
            </div>

            <div className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-4 space-y-1.5">
              <p className="text-xs font-medium text-slate-400">E. Communication Intent</p>
              <p className="text-sm font-semibold text-white leading-snug">
                {result.communicationIntent}
              </p>
              <p className="text-xs text-slate-400">Speaker objective</p>
            </div>
          </section>

          {/* Uncertainty / Abstention / Reliability Section */}
          {reliability && (
            <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
                <div className="flex items-center gap-2">
                  {reliability.abstained || reliability.lowConfidenceWarning ? (
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  )}
                  <h3 className="font-display text-base font-semibold text-white">
                    Prediction Reliability
                  </h3>
                </div>
                <span className="text-xs font-mono text-slate-400">
                  {reliability.confidenceCalibrationType === 'calibrated_softmax'
                    ? 'Calibrated Softmax Probability'
                    : 'Heuristic Evidence Estimate (Not Calibrated)'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div className="space-y-1">
                  <p className="text-slate-400">Model Confidence</p>
                  <p className="text-sm font-mono font-semibold text-white tabular-nums">
                    {reliability.modelConfidence !== null
                      ? `${(reliability.modelConfidence * 100).toFixed(1)}%`
                      : 'Unavailable'}
                  </p>
                  <p className="text-slate-400">{reliability.modelConfidenceLabel}</p>
                </div>

                <div className="space-y-1">
                  <p className="text-slate-400">Evidence Strength</p>
                  <p
                    className={`text-sm font-semibold ${
                      reliability.evidenceStrength === 'Strong'
                        ? 'text-emerald-400'
                        : reliability.evidenceStrength === 'Moderate'
                        ? 'text-blue-300'
                        : 'text-amber-400'
                    }`}
                  >
                    {reliability.evidenceStrength}
                  </p>
                  <p className="text-slate-400 font-mono tabular-nums">
                    Grounded coverage: {(reliability.evidenceCoverageRatio * 100).toFixed(0)}%
                  </p>
                </div>

                <div className="space-y-1">
                  <p className="text-slate-400">Ambiguous Aspects</p>
                  <p className="text-sm font-mono font-semibold text-white tabular-nums">
                    {reliability.ambiguousAspectCount}
                  </p>
                  <p className="text-slate-400">
                    {reliability.lowConfidenceWarning
                      ? 'Low-confidence warning active'
                      : 'No low-confidence warning'}
                  </p>
                </div>

                <div className="space-y-1">
                  <p className="text-slate-400">Abstention Status</p>
                  <p
                    className={`text-sm font-semibold ${
                      reliability.abstained ? 'text-amber-400' : 'text-slate-200'
                    }`}
                  >
                    {reliability.abstained ? 'Abstained (Insufficient Evidence)' : 'Active Prediction'}
                  </p>
                  {reliability.abstentionReason && (
                    <p className="text-amber-300 leading-relaxed">{reliability.abstentionReason}</p>
                  )}
                </div>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed pt-2 border-t border-slate-800/70">
                {reliability.confidenceExplanation}
              </p>

              {reliability.contextualModifiers.length > 0 && (
                <div className="pt-2 border-t border-slate-800/70 space-y-2 text-xs">
                  <p className="font-medium text-slate-300">
                    Detected Contextual Modifiers ({reliability.contextualModifiers.length})
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {reliability.contextualModifiers.map((mod, idx) => (
                      <div key={idx} className="text-slate-300">
                        <span className="font-mono text-blue-300">{mod.type}</span> ·{' '}
                        <span className="font-medium text-white">"{mod.phrase}"</span> — {mod.note}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Uncertainty / Ambiguity Banner if Moderate or High */}
          {(result.uncertaintyLevel !== 'Low' || result.insights.ambiguityNote) && (
            <section className="bg-amber-950/35 border border-amber-500/30 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-200">
              <AlertTriangle
                className="w-4 h-4 text-amber-400 mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-semibold text-amber-100">
                  Ambiguity / Uncertainty Notice ({result.uncertaintyLevel} uncertainty)
                </p>
                <p className="leading-relaxed">
                  {result.uncertaintyReason ||
                    result.insights.ambiguityNote ||
                    'This statement may carry context-dependent or ambiguous intent.'}
                </p>
              </div>
            </section>
          )}

          {/* Interactive Word-Level Explorer */}
          <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Interactive Word-Level Evidence Explorer
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Click any highlighted span or select an aspect row below to inspect its verbatim
                  evidence and provenance
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-400 shrink-0">
                {result.analysisId && <span className="font-mono">{result.analysisId}</span>}
                {processingTimeMs !== null && (
                  <span className="font-mono tabular-nums">{processingTimeMs} ms</span>
                )}
              </div>
            </div>

            <InteractiveWordExplorer
              text={result.originalText}
              spans={result.highlightedSpans}
              highlightedPhrase={selectedAspectEvidence}
            />
          </section>

          {/* Interpretation & Contextual Language Analysis */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <section className="lg:col-span-7 bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-slate-800/80">
                <h3 className="font-display text-base font-semibold text-white">
                  Interpretation &amp; Explanation
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Evidence-grounded natural-language interpretation
                </p>
              </div>

              <div className="space-y-3 text-sm text-slate-200 leading-relaxed">
                <p className="font-medium text-white">{result.insights.interpretation}</p>
                <p className="text-slate-300">{result.explanation}</p>
              </div>

              {(result.insights.positiveExpressions.length > 0 ||
                result.insights.negativeExpressions.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-800/80 text-xs">
                  {result.insights.positiveExpressions.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="font-medium text-emerald-400">Positive Expressions</p>
                      <ul className="space-y-1 text-slate-300">
                        {result.insights.positiveExpressions.map((expr, idx) => (
                          <li key={idx}>"{expr}"</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {result.insights.negativeExpressions.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="font-medium text-rose-400">Negative Expressions</p>
                      <ul className="space-y-1 text-slate-300">
                        {result.insights.negativeExpressions.map((expr, idx) => (
                          <li key={idx}>"{expr}"</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Sarcasm, Irony, Negation & Confidence Provenance */}
            <section className="lg:col-span-5 bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-slate-800/80">
                <h3 className="font-display text-base font-semibold text-white">
                  Sarcasm, Context &amp; Provenance
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Contextual markers and confidence calibration policy
                </p>
              </div>

              <dl className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-800/70">
                  <dt className="text-slate-400">Detected Language</dt>
                  <dd className="font-medium text-slate-100">
                    {result.languageAnalysis.detectedLanguage}
                  </dd>
                </div>

                <div className="py-1 border-b border-slate-800/70 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-400">Sarcasm / Irony</dt>
                    <dd
                      className={`font-medium ${
                        result.languageAnalysis.sarcasmOrIrony === 'Detected'
                          ? 'text-amber-400'
                          : 'text-slate-200'
                      }`}
                    >
                      {result.languageAnalysis.sarcasmOrIrony}
                    </dd>
                  </div>
                  {result.languageAnalysis.sarcasmNote && (
                    <p className="text-slate-300 leading-relaxed">
                      {result.languageAnalysis.sarcasmNote}
                    </p>
                  )}
                </div>

                <div className="py-1 border-b border-slate-800/70 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-400">Negation / Double Negative</dt>
                    <dd className="font-medium text-slate-100">
                      {result.languageAnalysis.containsNegation ? 'Negation Present' : 'None'}
                      {result.languageAnalysis.containsDoubleNegative ? ' · Double Negative' : ''}
                    </dd>
                  </div>
                  {result.languageAnalysis.negationNote && (
                    <p className="text-slate-300 leading-relaxed">
                      {result.languageAnalysis.negationNote}
                    </p>
                  )}
                </div>

                {result.languageAnalysis.figurativeOrImplicitNote && (
                  <div className="py-1 border-b border-slate-800/70 space-y-1">
                    <dt className="text-slate-400">Figurative / Implicit Context</dt>
                    <dd className="text-slate-300 leading-relaxed">
                      {result.languageAnalysis.figurativeOrImplicitNote}
                    </dd>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <dt className="text-slate-400">Confidence Status</dt>
                  <dd className="font-medium text-slate-200">
                    {result.languageAnalysis.confidenceScore !== null
                      ? `${(result.languageAnalysis.confidenceScore * 100).toFixed(1)}% · `
                      : ''}
                    {result.languageAnalysis.confidenceStatus}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Evidence-Grounded Aspect-Based Sentiment Analysis Table */}
          <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Aspect-Based Sentiment Analysis
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Click an aspect row to highlight its supporting evidence span above
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {result.aspects.length} aspect{result.aspects.length === 1 ? '' : 's'}
              </span>
            </div>

            {result.aspects.length === 0 ? (
              <div className="p-6 text-xs sm:text-sm text-slate-400">
                No reliable target aspect identified in this statement.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#131B2E] border-b border-slate-800 text-slate-400 font-medium">
                      <th className="py-3 px-6 whitespace-nowrap">Aspect</th>
                      <th className="py-3 px-4 whitespace-nowrap">Sentiment</th>
                      <th className="py-3 px-4">Opinion &amp; Evidence Phrase</th>
                      <th className="py-3 px-4 whitespace-nowrap">Evidence / Confidence</th>
                      <th className="py-3 px-6">Explanation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {result.aspects.map((asp) => {
                      const evidenceKey = asp.evidencePhrase || asp.opinionExpression || asp.aspectTerm;
                      const isRowActive =
                        Boolean(selectedAspectEvidence) && selectedAspectEvidence === evidenceKey;
                      return (
                        <tr
                          key={asp.id}
                          onClick={() =>
                            setSelectedAspectEvidence(isRowActive ? null : evidenceKey ?? null)
                          }
                          className={`cursor-pointer transition-colors ${
                            isRowActive ? 'bg-blue-500/10' : 'hover:bg-[#11192D]'
                          }`}
                        >
                          <td className="py-3.5 px-6 align-top whitespace-nowrap space-y-0.5">
                            <p className="font-medium text-white">
                              {asp.aspectTerm ? `"${asp.aspectTerm}"` : 'Implicit'}
                            </p>
                            <p className="text-slate-400">
                              {asp.aspectCategory} · {asp.isImplicit ? 'Implicit' : 'Explicit'}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap align-top space-y-1">
                            <SentimentLabel polarity={asp.sentiment} />
                            {asp.abstained && (
                              <span className="block text-[11px] text-amber-400">Abstained</span>
                            )}
                            {asp.isAmbiguous && !asp.abstained && (
                              <span className="block text-[11px] text-amber-300">Ambiguous</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 align-top space-y-1 max-w-xs">
                            <p className="text-slate-200 font-medium">{asp.opinionExpression}</p>
                            {asp.evidencePhrase && (
                              <p className="text-blue-300 font-mono text-[11px]">
                                Verbatim: "{asp.evidencePhrase}"
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap align-top space-y-0.5 tabular-nums">
                            <p className="text-slate-200 font-medium">
                              {asp.evidenceStrength ?? 'Strong'}
                            </p>
                            <p className="text-slate-400 font-mono">
                              {asp.confidenceEstimate !== null && asp.confidenceEstimate !== undefined
                                ? `${(asp.confidenceEstimate * 100).toFixed(0)}% est.`
                                : '--'}
                            </p>
                          </td>
                          <td className="py-3.5 px-6 align-top text-slate-300 max-w-sm leading-relaxed">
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

          {/* Human Feedback & Structured Correction Bar */}
          <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-white">
                  Human Feedback, Structured Corrections &amp; Export
                </p>
                <p className="text-slate-400">
                  Submit aspect, opinion, sentiment, or extraction corrections to audit mistakes and
                  run before-vs-after retraining on local TF-IDF models.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={isSubmittingFeedback}
                  onClick={() => handleSubmitFeedback(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ThumbsUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Mark Accurate</span>
                </button>

                <button
                  type="button"
                  disabled={isSubmittingFeedback}
                  onClick={() => setFeedbackOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Flag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Correct Prediction</span>
                </button>

                <button
                  type="button"
                  onClick={() => exportSingleStatementJson(result)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#131B2E] hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Export JSON</span>
                </button>
              </div>
            </div>

            {feedbackOpen && (
              <div className="pt-4 border-t border-slate-800/80 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-400">Correction Type</span>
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
                      className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
                    >
                      <option value="sentiment_correction">Sentiment Disagreement</option>
                      <option value="aspect_correction">Aspect / Opinion Correction</option>
                      <option value="extraction_error">Aspect Extraction Mistake</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-slate-400">Corrected Overall Sentiment</span>
                    <select
                      value={correctedSentiment}
                      onChange={(e) => setCorrectedSentiment(e.target.value as OverallSentiment)}
                      className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
                    >
                      <option value="Positive">Positive</option>
                      <option value="Negative">Negative</option>
                      <option value="Neutral">Neutral</option>
                      <option value="Mixed">Mixed</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-slate-400">Original vs Corrected Aspect</span>
                    <input
                      type="text"
                      value={correctedAspect}
                      onChange={(e) => setCorrectedAspect(e.target.value)}
                      placeholder="e.g. Thermal Performance"
                      className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg placeholder:text-slate-500"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={correctedOpinion}
                    onChange={(e) => setCorrectedOpinion(e.target.value)}
                    placeholder="Corrected opinion phrase (optional)"
                    className="px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg placeholder:text-slate-500"
                  />
                  <input
                    type="text"
                    value={correctedInterpretation}
                    onChange={(e) => setCorrectedInterpretation(e.target.value)}
                    placeholder="Corrected interpretation / note (optional)"
                    className="px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg placeholder:text-slate-500"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={extractionIncorrect}
                      onChange={(e) => setExtractionIncorrect(e.target.checked)}
                      className="rounded border-slate-700 bg-[#131B2E] text-blue-500"
                    />
                    <span>Flag missed or hallucinated aspect extraction</span>
                  </label>

                  <button
                    type="button"
                    disabled={isSubmittingFeedback}
                    onClick={() => handleSubmitFeedback(false)}
                    className="px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Save Structured Correction
                  </button>
                </div>
              </div>
            )}

            {feedbackStatus && (
              <p className="text-xs text-emerald-400 flex items-center gap-1.5">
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
