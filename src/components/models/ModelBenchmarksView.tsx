import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FlaskConical,
  Info,
  Loader2,
  Play,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  ANNOTATED_ABSA_BENCHMARK_CORPUS,
  MODEL_REGISTRY_SPECS,
  SEMEVAL_STYLE_LABELED_CORPUS,
} from '../../data/sampleDataset';
import { parseLabeledEvaluationCsv } from '../../services/csvParser';
import {
  fetchEvaluationLabRuns,
  fetchEvaluationRuns,
  runAdaptiveRetrainApi,
  runEvaluationLabApi,
  runLocalModelEvaluation,
} from '../../services/modelAdapter';
import {
  exportEvaluationLabCsv,
  exportEvaluationLabJson,
} from '../../services/reportExport';
import {
  AdaptiveRetrainReport,
  EvaluationConfigResult,
  EvaluationLabReport,
  ModelArchitectureSpec,
  StoredEvaluationRecord,
} from '../../types/absa';

export function ModelBenchmarksView() {
  const [selectedModel, setSelectedModel] = useState<ModelArchitectureSpec>(
    MODEL_REGISTRY_SPECS[0]
  );
  const [evalRuns, setEvalRuns] = useState<StoredEvaluationRecord[]>([]);
  const [activeEval, setActiveEval] = useState<StoredEvaluationRecord | null>(null);

  const [labRuns, setLabRuns] = useState<EvaluationLabReport[]>([]);
  const [activeLabReport, setActiveLabReport] = useState<EvaluationLabReport | null>(null);
  const [selectedLabConfigId, setSelectedLabConfigId] = useState<string>('');
  const [includeGeminiEval, setIncludeGeminiEval] = useState(false);

  const [adaptiveReport, setAdaptiveReport] = useState<AdaptiveRetrainReport | null>(null);

  const [isRunningEval, setIsRunningEval] = useState(false);
  const [isRunningLab, setIsRunningLab] = useState(false);
  const [isRunningAdaptive, setIsRunningAdaptive] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchEvaluationRuns(), fetchEvaluationLabRuns()]).then(([runs, labs]) => {
      setEvalRuns(runs);
      if (runs.length > 0) setActiveEval(runs[0]);
      setLabRuns(labs);
      if (labs.length > 0) {
        setActiveLabReport(labs[0]);
        setSelectedLabConfigId(labs[0].configs[0]?.configId ?? '');
      }
    });
  }, []);

  const latestTfidfEval = evalRuns.find((r) => r.modelId === 'tfidf-logreg') ?? null;

  const handleRunEvaluationLab = async (
    datasetName = 'Annotated ABSA Benchmark Corpus (30 Samples)',
    samples = ANNOTATED_ABSA_BENCHMARK_CORPUS
  ) => {
    setIsRunningLab(true);
    setEvalError(null);
    try {
      const resp = await runEvaluationLabApi({
        datasetName,
        samples,
        epochs: 40,
        includeGeminiEval,
      });
      if (!resp.ok || !resp.report) {
        setEvalError(resp.errorMessage ?? 'Evaluation Lab run failed.');
        return;
      }
      setLabRuns((prev) => [resp.report!, ...prev]);
      setActiveLabReport(resp.report);
      setSelectedLabConfigId(resp.report.configs[0]?.configId ?? '');
    } finally {
      setIsRunningLab(false);
    }
  };

  const handleRunBuiltInEval = async () => {
    setIsRunningEval(true);
    setEvalError(null);
    try {
      const resp = await runLocalModelEvaluation({
        datasetName: 'SemEval-Style 30-Sample Sentiment Split',
        samples: SEMEVAL_STYLE_LABELED_CORPUS,
        epochs: 40,
      });
      if (!resp.ok || !resp.record) {
        setEvalError(resp.errorMessage ?? 'Failed to run model evaluation.');
        return;
      }
      setEvalRuns((prev) => [resp.record!, ...prev]);
      setActiveEval(resp.record);
    } finally {
      setIsRunningEval(false);
    }
  };

  const handleUploadLabeledCsv = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setEvalError(null);
    const parsed = await parseLabeledEvaluationCsv(file);
    event.target.value = '';

    if (parsed.error) {
      setEvalError(parsed.error);
      return;
    }

    setIsRunningLab(true);
    try {
      const [labResp, localResp] = await Promise.all([
        runEvaluationLabApi({
          datasetName: file.name,
          samples: parsed.samples,
          epochs: 40,
          includeGeminiEval,
        }),
        runLocalModelEvaluation({
          datasetName: file.name,
          samples: parsed.samples.map(({ text, label }) => ({ text, label })),
          epochs: 40,
        }),
      ]);

      if (!labResp.ok || !labResp.report) {
        setEvalError(labResp.errorMessage ?? 'Failed to evaluate uploaded dataset.');
        return;
      }
      setLabRuns((prev) => [labResp.report!, ...prev]);
      setActiveLabReport(labResp.report);
      setSelectedLabConfigId(labResp.report.configs[0]?.configId ?? '');

      if (localResp.ok && localResp.record) {
        setEvalRuns((prev) => [localResp.record!, ...prev]);
        setActiveEval(localResp.record);
      }
    } finally {
      setIsRunningLab(false);
    }
  };

  const handleRunAdaptiveRetrain = async () => {
    setIsRunningAdaptive(true);
    setEvalError(null);
    try {
      const resp = await runAdaptiveRetrainApi({
        datasetName: 'Annotated ABSA Benchmark Corpus',
        samples: SEMEVAL_STYLE_LABELED_CORPUS,
        epochs: 40,
      });
      if (!resp.ok || !resp.report) {
        setEvalError(resp.errorMessage ?? 'Adaptive feedback evaluation failed.');
        return;
      }
      setAdaptiveReport(resp.report);
    } finally {
      setIsRunningAdaptive(false);
    }
  };

  const activeLabConfig: EvaluationConfigResult | null =
    activeLabReport?.configs.find((c) => c.configId === selectedLabConfigId) ??
    activeLabReport?.configs[0] ??
    null;

  const lossChart = useMemo(() => {
    if (!activeEval || activeEval.lossHistory.length < 2) return null;
    const pts = activeEval.lossHistory;
    const width = 480;
    const height = 160;
    const padX = 36;
    const padY = 20;
    const maxLoss = Math.max(0.1, ...pts.flatMap((p) => [p.trainLoss, p.valLoss]));
    const minLoss = Math.min(...pts.flatMap((p) => [p.trainLoss, p.valLoss]));
    const span = Math.max(0.05, maxLoss - minLoss);
    const mapPt = (val: number, idx: number) => {
      const x = padX + (idx / (pts.length - 1)) * (width - padX * 2);
      const y = height - padY - ((val - minLoss) / span) * (height - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    };
    return {
      width,
      height,
      padX,
      padY,
      maxLoss,
      minLoss,
      trainLine: pts.map((p, i) => mapPt(p.trainLoss, i)).join(' '),
      valLine: pts.map((p, i) => mapPt(p.valLoss, i)).join(' '),
    };
  }, [activeEval]);

  return (
    <div className="space-y-6">
      {/* Evaluation Policy Banner */}
      <section className="bg-[#FAF8F5] border border-[#E6E1D8] rounded-xl p-5 flex items-start gap-3">
        <Info className="w-4 h-4 text-[#0F766E] mt-0.5 shrink-0" aria-hidden="true" />
        <div className="space-y-1 text-xs sm:text-sm">
          <h2 className="font-display font-semibold text-[#1C1917]">
            Research Evaluation Lab &amp; Anti-Leakage Policy
          </h2>
          <p className="text-[#57534E] leading-relaxed">
            Every metric comes from a stratified 80/20 held-out evaluation split. Local{' '}
            <span className="font-medium text-[#1C1917]">TF-IDF + Logistic Regression</span> and{' '}
            <span className="font-medium text-[#1C1917]">Clause-Scoped NB + Lexicon</span> run
            deterministically on this server, while live Gemini API inference can optionally be
            benchmarked on the held-out slice (capped at 20 rows). External PyTorch tracks display{' '}
            <code className="font-mono text-[#1C1917]">--</code> until run in Python.
          </p>
        </div>
      </section>

      {/* Evaluation Lab Controls */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-[#1C1917]">
              Multi-Configuration Evaluation Suite
            </h3>
            <p className="text-xs text-[#78716C]">
              Computes Accuracy, Macro &amp; Per-Class P/R/F1, Aspect Extraction F1, Aspect-Sentiment
              Pair F1, Confusion Matrix, and Misclassification Examples.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isRunningLab}
              onClick={() => handleRunEvaluationLab()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shadow-[0_1px_2px_rgba(15,118,110,0.2)]"
            >
              {isRunningLab ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FlaskConical className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>Run Lab Benchmark (30 Annotated Rows)</span>
            </button>

            <button
              type="button"
              disabled={isRunningEval}
              onClick={handleRunBuiltInEval}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#44403C] bg-[#FAF8F5] hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg transition-colors whitespace-nowrap"
            >
              {isRunningEval ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>Train TF-IDF Loss Split</span>
            </button>

            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#44403C] bg-[#FAF8F5] hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg cursor-pointer transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Upload Labeled CSV</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleUploadLabeledCsv}
                disabled={isRunningLab}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-[#44403C] pt-3 border-t border-[#EFECE6] cursor-pointer">
          <input
            type="checkbox"
            checked={includeGeminiEval}
            onChange={(e) => setIncludeGeminiEval(e.target.checked)}
            className="rounded border-[#DED8CE] text-[#0F766E] focus:ring-[#0F766E]"
          />
          <span>
            Also benchmark live Gemini API inference on held-out test slice (uses server quota,
            capped at 20 rows)
          </span>
        </label>
      </section>

      {evalError && (
        <section
          role="alert"
          className="p-4 bg-[#FDF1EE] border border-[#F4D0C8] rounded-xl text-xs text-[#9E3520] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-[#C84B31] mt-0.5 shrink-0" aria-hidden="true" />
          <p>{evalError}</p>
        </section>
      )}

      {/* Multi-Config Lab Report View */}
      {activeLabReport && (
        <section className="bg-white border border-[#E6E1D8] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.04)] animate-enter">
          <div className="px-6 py-4 border-b border-[#EFECE6] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[#1C1917]">
                Evaluation Lab Comparison — {activeLabReport.datasetName}
              </h3>
              <p className="text-xs text-[#78716C] mt-0.5 tabular-nums">
                Train {activeLabReport.trainSize} · Held-Out Test {activeLabReport.testSize} ·{' '}
                {activeLabReport.leakageCheckNote}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {labRuns.length > 1 && (
                <select
                  aria-label="Select Evaluation Lab run"
                  value={activeLabReport.runId}
                  onChange={(e) => {
                    const found = labRuns.find((r) => r.runId === e.target.value) ?? null;
                    setActiveLabReport(found);
                    setSelectedLabConfigId(found?.configs[0]?.configId ?? '');
                  }}
                  className="px-2.5 py-1.5 text-xs text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
                >
                  {labRuns.map((r) => (
                    <option key={r.runId} value={r.runId}>
                      {r.datasetName} ({new Date(r.createdAt).toLocaleTimeString()})
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => exportEvaluationLabCsv(activeLabReport)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#44403C] bg-[#FAF8F5] hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => exportEvaluationLabJson(activeLabReport)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#44403C] bg-[#FAF8F5] hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>JSON</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F4F1EA] border-b border-[#E6E1D8] text-[#57534E] font-semibold">
                  <th className="py-3 px-6">Configuration</th>
                  <th className="py-3 px-3 text-right">Accuracy</th>
                  <th className="py-3 px-3 text-right">Macro P</th>
                  <th className="py-3 px-3 text-right">Macro R</th>
                  <th className="py-3 px-3 text-right">Macro F1</th>
                  <th className="py-3 px-3 text-right">Aspect F1</th>
                  <th className="py-3 px-3 text-right">Pair F1</th>
                  <th className="py-3 px-6 text-right">Time / API</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6] font-mono tabular-nums">
                {activeLabReport.configs.map((cfg) => {
                  const isSelected = activeLabConfig?.configId === cfg.configId;
                  return (
                    <tr
                      key={cfg.configId}
                      onClick={() => setSelectedLabConfigId(cfg.configId)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#EEF6F5]' : 'hover:bg-[#FAF8F5]'
                      }`}
                    >
                      <td className="py-3 px-6 font-sans font-semibold text-[#1C1917]">
                        {cfg.configName}
                        <span className="block text-[11px] text-[#78716C] font-normal">
                          Test {cfg.testSize} rows · {cfg.isApiBased ? 'Live API' : 'Local Runtime'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right text-[#236B4B] font-semibold">
                        {cfg.accuracy.toFixed(2)}%
                      </td>
                      <td className="py-3 px-3 text-right text-[#44403C]">
                        {cfg.precisionMacro.toFixed(2)}%
                      </td>
                      <td className="py-3 px-3 text-right text-[#44403C]">
                        {cfg.recallMacro.toFixed(2)}%
                      </td>
                      <td className="py-3 px-3 text-right text-[#0F766E] font-semibold">
                        {cfg.f1Macro.toFixed(2)}%
                      </td>
                      <td className="py-3 px-3 text-right text-[#44403C]">
                        {cfg.aspectExtractionMetrics.available &&
                        cfg.aspectExtractionMetrics.f1Score !== null
                          ? `${cfg.aspectExtractionMetrics.f1Score.toFixed(2)}%`
                          : 'N/A'}
                      </td>
                      <td className="py-3 px-3 text-right text-[#44403C]">
                        {cfg.aspectSentimentPairMetrics.available &&
                        cfg.aspectSentimentPairMetrics.f1Score !== null
                          ? `${cfg.aspectSentimentPairMetrics.f1Score.toFixed(2)}%`
                          : 'N/A'}
                      </td>
                      <td className="py-3 px-6 text-right text-[#78716C]">
                        {cfg.processingTimeMs} ms / {cfg.apiCallsUsed} calls
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {activeLabConfig && (
            <div className="p-6 border-t border-[#EFECE6] grid grid-cols-1 lg:grid-cols-12 gap-6 bg-[#FAF8F5]/50">
              <div className="lg:col-span-5 space-y-3">
                <h4 className="text-xs font-semibold text-[#1C1917]">
                  Per-Class Metrics — {activeLabConfig.configName}
                </h4>
                <table className="w-full text-left border-collapse text-xs bg-white border border-[#E6E1D8] rounded-lg overflow-hidden">
                  <thead>
                    <tr className="bg-[#F4F1EA] border-b border-[#E6E1D8] text-[#57534E] font-semibold">
                      <th className="py-2 px-3">Class</th>
                      <th className="py-2 px-2 text-right">P</th>
                      <th className="py-2 px-2 text-right">R</th>
                      <th className="py-2 px-2 text-right">F1</th>
                      <th className="py-2 px-3 text-right">Support</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6] font-mono tabular-nums">
                    {activeLabConfig.perClass.map((pc) => (
                      <tr key={pc.label}>
                        <td className="py-2 px-3 font-sans font-medium text-[#1C1917]">{pc.label}</td>
                        <td className="py-2 px-2 text-right text-[#44403C]">{pc.precision}%</td>
                        <td className="py-2 px-2 text-right text-[#44403C]">{pc.recall}%</td>
                        <td className="py-2 px-2 text-right text-[#0F766E] font-semibold">{pc.f1Score}%</td>
                        <td className="py-2 px-3 text-right text-[#78716C]">{pc.support}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-[11px] text-[#78716C] leading-relaxed">
                  {activeLabConfig.aspectExtractionMetrics.note}{' '}
                  {activeLabConfig.aspectSentimentPairMetrics.note}
                </p>
              </div>

              <div className="lg:col-span-7 space-y-3">
                <h4 className="text-xs font-semibold text-[#1C1917]">
                  Held-Out Misclassification Analysis ({activeLabConfig.errorExamples.length})
                </h4>
                {activeLabConfig.errorExamples.length === 0 ? (
                  <p className="text-xs text-[#236B4B] font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    Zero statement-level misclassifications on this held-out test slice.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1 text-xs">
                    {activeLabConfig.errorExamples.map((err, i) => (
                      <div
                        key={i}
                        className="py-2 border-b border-[#EFECE6] last:border-b-0 space-y-1"
                      >
                        <p className="text-[#1C1917] leading-relaxed">&ldquo;{err.text}&rdquo;</p>
                        <p className="font-mono text-[11px] tabular-nums text-[#78716C]">
                          True: <span className="text-[#236B4B] font-semibold">{err.trueLabel}</span> · Pred:{' '}
                          <span className="text-[#B43D25] font-semibold">{err.predictedLabel}</span>
                          {err.confidenceScore !== null && (
                            <span> · Softmax/Est: {Math.round(err.confidenceScore * 100)}%</span>
                          )}
                          {err.predictedAspects && err.predictedAspects.length > 0 && (
                            <span> · Pred aspects: {err.predictedAspects.join(', ')}</span>
                          )}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Adaptive Feedback Retraining (Before vs After) */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#EFECE6]">
          <div>
            <h3 className="font-display text-base font-semibold text-[#1C1917]">
              Adaptive Feedback Evaluation (Before vs. After User Corrections)
            </h3>
            <p className="text-xs text-[#78716C] mt-0.5">
              Measures whether user corrections persisted in SQLite improve the local TF-IDF +
              Logistic Regression model on a held-out split.
            </p>
          </div>
          <button
            type="button"
            disabled={isRunningAdaptive}
            onClick={handleRunAdaptiveRetrain}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#6D59A8] hover:bg-[#5D4A96] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {isRunningAdaptive ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>Run Before vs. After Test</span>
          </button>
        </div>

        {adaptiveReport ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
              <div>
                <span className="text-[#78716C] block">Corrections Added</span>
                <span className="font-mono text-lg font-bold text-[#1C1917] tabular-nums">
                  {adaptiveReport.correctionSamplesAdded}
                </span>
              </div>
              <div>
                <span className="text-[#78716C] block">Baseline Acc / F1</span>
                <span className="font-mono text-base font-semibold text-[#44403C] tabular-nums">
                  {adaptiveReport.baselineEval.accuracy}% / {adaptiveReport.baselineEval.f1Macro}%
                </span>
              </div>
              <div>
                <span className="text-[#78716C] block">Adapted Acc / F1</span>
                <span className="font-mono text-base font-semibold text-[#0F766E] tabular-nums">
                  {adaptiveReport.adaptedEval.accuracy}% / {adaptiveReport.adaptedEval.f1Macro}%
                </span>
              </div>
              <div>
                <span className="text-[#78716C] block">Accuracy / F1 Delta</span>
                <span
                  className={`font-mono text-base font-semibold tabular-nums ${
                    adaptiveReport.accuracyDeltaPct > 0 || adaptiveReport.f1DeltaPct > 0
                      ? 'text-[#236B4B]'
                      : adaptiveReport.accuracyDeltaPct < 0
                      ? 'text-[#B43D25]'
                      : 'text-[#57534E]'
                  }`}
                >
                  {adaptiveReport.accuracyDeltaPct >= 0 ? '+' : ''}
                  {adaptiveReport.accuracyDeltaPct}% / {adaptiveReport.f1DeltaPct >= 0 ? '+' : ''}
                  {adaptiveReport.f1DeltaPct}%
                </span>
              </div>
              <div>
                <span className="text-[#78716C] block">Verdict</span>
                <span
                  className={`text-base font-semibold ${
                    adaptiveReport.verdict === 'Improved'
                      ? 'text-[#236B4B]'
                      : adaptiveReport.verdict === 'Regressed'
                      ? 'text-[#B43D25]'
                      : 'text-[#57534E]'
                  }`}
                >
                  {adaptiveReport.verdict}
                </span>
              </div>
            </div>
            <p className="text-[#57534E] leading-relaxed">{adaptiveReport.leakageGuarantee}</p>
          </div>
        ) : (
          <p className="text-xs text-[#78716C]">
            Submit structured sentiment corrections in Statement Intelligence, then click{' '}
            <span className="text-[#1C1917] font-medium">Run Before vs. After Test</span> to inspect
            genuine held-out retraining metrics.
          </p>
        )}
      </section>

      {/* Registered NLP Architectures Matrix */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
        <div className="px-6 py-4 border-b border-[#EFECE6] flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-[#1C1917]">
              Registered NLP Architectures
            </h3>
            <p className="text-xs text-[#78716C] mt-0.5">
              Metrics appear only after a genuine evaluation run has completed
            </p>
          </div>
          <span className="text-xs text-[#78716C] tabular-nums">
            {evalRuns.length} persisted TF-IDF run{evalRuns.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-[#F4F1EA] border-b border-[#E6E1D8] text-xs font-semibold text-[#57534E]">
                <th className="py-3 px-6 whitespace-nowrap">Model</th>
                <th className="py-3 px-4 whitespace-nowrap">Family</th>
                <th className="py-3 px-4 whitespace-nowrap">Runtime Status</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Accuracy</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Precision</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Recall</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Macro-F1</th>
                <th className="py-3 px-6 text-right whitespace-nowrap">Train / Inf (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6]">
              {MODEL_REGISTRY_SPECS.map((model) => {
                const isSelected = selectedModel.id === model.id;
                const run = model.id === 'tfidf-logreg' ? latestTfidfEval : null;
                const labMatch = activeLabReport?.configs.find((c) => c.configId === model.id);
                return (
                  <tr
                    key={model.id}
                    onClick={() => setSelectedModel(model)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#EEF6F5]' : 'hover:bg-[#FAF8F5]'
                    }`}
                  >
                    <td className="py-3.5 px-6 font-semibold text-[#1C1917] whitespace-nowrap">
                      {model.name}
                    </td>
                    <td className="py-3.5 px-4 text-[#44403C] whitespace-nowrap">{model.family}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={
                          run || labMatch
                            ? 'text-[#236B4B] font-medium'
                            : model.inferenceStatus === 'Active Internal API Provider'
                            ? 'text-[#0F766E] font-medium'
                            : 'text-[#78716C]'
                        }
                      >
                        {labMatch
                          ? `Lab Evaluated (${labMatch.testSize} test)`
                          : run
                          ? `Evaluated (${run.datasetSize} rows)`
                          : model.inferenceStatus}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-[#1C1917] tabular-nums">
                      {labMatch
                        ? `${labMatch.accuracy.toFixed(2)}%`
                        : run
                        ? `${run.accuracy.toFixed(2)}%`
                        : '--'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-[#44403C] tabular-nums">
                      {labMatch
                        ? `${labMatch.precisionMacro.toFixed(2)}%`
                        : run
                        ? `${run.precisionMacro.toFixed(2)}%`
                        : '--'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-[#44403C] tabular-nums">
                      {labMatch
                        ? `${labMatch.recallMacro.toFixed(2)}%`
                        : run
                        ? `${run.recallMacro.toFixed(2)}%`
                        : '--'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-[#0F766E] font-semibold tabular-nums">
                      {labMatch
                        ? `${labMatch.f1Macro.toFixed(2)}%`
                        : run
                        ? `${run.f1Macro.toFixed(2)}%`
                        : '--'}
                    </td>
                    <td className="py-3.5 px-6 text-right font-mono text-[#57534E] tabular-nums">
                      {run
                        ? `${run.trainingTimeMs} / ${run.inferenceTimeMs}`
                        : labMatch
                        ? `${labMatch.processingTimeMs} ms`
                        : '--'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Confusion Matrix & Epoch Loss Curve */}
      {activeEval && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-6 bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
            <div className="pb-3 border-b border-[#EFECE6]">
              <h3 className="font-display text-base font-semibold text-[#1C1917]">
                Held-Out Confusion Matrix — {activeEval.datasetName}
              </h3>
              <p className="text-xs text-[#78716C] mt-0.5 tabular-nums">
                Train: {activeEval.trainSize} · Test: {activeEval.testSize} · Accuracy:{' '}
                {activeEval.accuracy}% · Macro-F1: {activeEval.f1Macro}%
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F4F1EA] border-b border-[#E6E1D8] text-[#57534E] font-semibold">
                    <th className="py-2 px-3 text-left">True \ Pred</th>
                    {activeEval.labels.map((lbl) => (
                      <th key={lbl} className="py-2 px-3">
                        {lbl}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {activeEval.labels.map((rowLbl, rIdx) => (
                    <tr key={rowLbl}>
                      <td className="py-2.5 px-3 text-left font-medium text-[#1C1917]">
                        {rowLbl}
                      </td>
                      {activeEval.confusionMatrix[rIdx]?.map((count, cIdx) => (
                        <td
                          key={cIdx}
                          className={`py-2.5 px-3 font-mono tabular-nums ${
                            rIdx === cIdx
                              ? 'bg-[#EBF5EF] font-semibold text-[#1D543B]'
                              : count > 0
                              ? 'bg-[#FDF1EE] text-[#9E3520] font-medium'
                              : 'text-[#A8A29E]'
                          }`}
                        >
                          {count}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-xs text-[#57534E] leading-relaxed">{activeEval.notes}</p>
          </section>

          <section className="lg:col-span-6 bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EFECE6]">
              <div>
                <h3 className="font-display text-base font-semibold text-[#1C1917]">
                  Training vs. Validation Loss
                </h3>
                <p className="text-xs text-[#78716C] mt-0.5">
                  Multinomial cross-entropy loss across gradient-descent epochs
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#57534E] shrink-0">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-0.5 bg-[#0F766E]" /> Train
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-0.5 bg-[#B46914]" /> Val
                </span>
              </div>
            </div>

            {lossChart && (
              <svg
                viewBox={`0 0 ${lossChart.width} ${lossChart.height}`}
                className="w-full h-36 bg-[#FAF8F5] rounded-lg border border-[#EFECE6]"
                role="img"
                aria-label="Training and validation loss curves"
              >
                <line
                  x1={lossChart.padX}
                  y1={lossChart.padY}
                  x2={lossChart.width - lossChart.padX}
                  y2={lossChart.padY}
                  stroke="#E6E1D8"
                  strokeDasharray="3 3"
                />
                <line
                  x1={lossChart.padX}
                  y1={lossChart.height - lossChart.padY}
                  x2={lossChart.width - lossChart.padX}
                  y2={lossChart.height - lossChart.padY}
                  stroke="#E6E1D8"
                />
                <text x="6" y={lossChart.padY + 4} fill="#78716C" fontSize="9" fontFamily="IBM Plex Mono, monospace">
                  {lossChart.maxLoss.toFixed(2)}
                </text>
                <text x="6" y={lossChart.height - lossChart.padY + 3} fill="#78716C" fontSize="9" fontFamily="IBM Plex Mono, monospace">
                  {lossChart.minLoss.toFixed(2)}
                </text>
                <polyline fill="none" stroke="#B46914" strokeWidth="2" points={lossChart.valLine} />
                <polyline fill="none" stroke="#0F766E" strokeWidth="2" points={lossChart.trainLine} />
              </svg>
            )}

            <div className="overflow-x-auto max-h-40 overflow-y-auto border border-[#EFECE6] rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F4F1EA] border-b border-[#E6E1D8] text-[#57534E] font-semibold">
                    <th className="py-2 px-4">Epoch</th>
                    <th className="py-2 px-4 text-right">Train Loss</th>
                    <th className="py-2 px-4 text-right">Validation Loss</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] font-mono tabular-nums">
                  {activeEval.lossHistory.map((pt) => (
                    <tr key={pt.epoch}>
                      <td className="py-1.5 px-4 text-[#44403C]">{pt.epoch}</td>
                      <td className="py-1.5 px-4 text-right text-[#0F766E] font-medium">
                        {pt.trainLoss.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-4 text-right text-[#9A560B]">
                        {pt.valLoss.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Selected Architecture Specification */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 space-y-2">
          <p className="text-xs font-medium text-[#78716C]">
            Selected · {selectedModel.family} · {selectedModel.inferenceStatus}
          </p>
          <h3 className="font-display text-base font-semibold text-[#1C1917]">
            {selectedModel.name}
          </h3>
          <p className="text-sm text-[#44403C] leading-relaxed">{selectedModel.purpose}</p>
        </div>

        <div className="space-y-3 border-t md:border-t-0 md:border-l border-[#EFECE6] pt-4 md:pt-0 md:pl-6 text-xs">
          <div>
            <p className="font-medium text-[#78716C]">Benchmark Track</p>
            <p className="text-[#1C1917] font-medium mt-0.5">{selectedModel.datasetTrack}</p>
          </div>
          <div>
            <p className="font-medium text-[#78716C]">Input Representation</p>
            <p className="text-[#44403C] mt-0.5 leading-relaxed">
              {selectedModel.inputRepresentation}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
