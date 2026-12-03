import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  GitCompare,
  Info,
  Loader2,
  Play,
  Upload,
} from 'lucide-react';
import { fetchStoredBatchAnalytics, runComparativeAnalysisApi } from '../../services/modelAdapter';
import {
  BatchAnalysisResult,
  ComparativeAnalysisReport,
  DashboardSection,
  StoredBatchSummary,
} from '../../types/absa';

interface ComparativeIntelligenceViewProps {
  activeBatch: BatchAnalysisResult | null;
  onNavigate?: (section: DashboardSection) => void;
}

export function ComparativeIntelligenceView({
  activeBatch,
  onNavigate,
}: ComparativeIntelligenceViewProps) {
  const [storedBatches, setStoredBatches] = useState<StoredBatchSummary[]>([]);
  const [mode, setMode] = useState<'datasets' | 'entities' | 'periods' | 'configs'>('configs');

  const [leftBatchId, setLeftBatchId] = useState<string>('');
  const [rightBatchId, setRightBatchId] = useState<string>('');
  const [targetBatchId, setTargetBatchId] = useState<string>('ALL');

  const [leftEntity, setLeftEntity] = useState<string>('');
  const [rightEntity, setRightEntity] = useState<string>('');
  const [periodAStart, setPeriodAStart] = useState('');
  const [periodAEnd, setPeriodAEnd] = useState('');
  const [periodBStart, setPeriodBStart] = useState('');
  const [periodBEnd, setPeriodBEnd] = useState('');

  const [report, setReport] = useState<ComparativeAnalysisReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const combinedBatches = useMemo(() => {
    const map = new Map<string, BatchAnalysisResult>();
    for (const b of storedBatches) {
      if (b.payload && Array.isArray(b.payload.results)) {
        map.set(b.batchId, b.payload);
      }
    }
    if (activeBatch) {
      map.set(activeBatch.datasetId, activeBatch);
    }
    return Array.from(map.values()).sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt));
  }, [storedBatches, activeBatch]);

  const discoveredEntities = useMemo(() => {
    const set = new Set<string>();
    const batches =
      targetBatchId === 'ALL'
        ? combinedBatches
        : combinedBatches.filter((b) => b.datasetId === targetBatchId);
    for (const b of batches) {
      for (const r of b.results) {
        if (r.entity && r.entity.trim()) set.add(r.entity.trim());
      }
    }
    return Array.from(set).sort();
  }, [combinedBatches, targetBatchId]);

  useEffect(() => {
    fetchStoredBatchAnalytics().then((rows) => {
      setStoredBatches(rows);
      setIsLoading(false);
      if (rows.length >= 2) {
        setLeftBatchId(rows[0].batchId);
        setRightBatchId(rows[1].batchId);
      } else if (rows.length === 1) {
        setLeftBatchId(rows[0].batchId);
        setRightBatchId(rows[0].batchId);
      }
    });
  }, [activeBatch]);

  useEffect(() => {
    if (discoveredEntities.length >= 2 && (!leftEntity || !rightEntity)) {
      setLeftEntity(discoveredEntities[0]);
      setRightEntity(discoveredEntities[1]);
    }
  }, [discoveredEntities, leftEntity, rightEntity]);

  const handleRunCompare = async () => {
    setErrorMsg(null);
    setIsRunning(true);
    try {
      const resp = await runComparativeAnalysisApi({
        mode,
        leftBatchId: mode === 'datasets' ? leftBatchId : undefined,
        rightBatchId: mode === 'datasets' ? rightBatchId : undefined,
        batchId: mode !== 'datasets' ? targetBatchId : undefined,
        leftEntity: mode === 'entities' ? leftEntity : undefined,
        rightEntity: mode === 'entities' ? rightEntity : undefined,
        periodAStart: mode === 'periods' && periodAStart ? periodAStart : undefined,
        periodAEnd: mode === 'periods' && periodAEnd ? periodAEnd : undefined,
        periodBStart: mode === 'periods' && periodBStart ? periodBStart : undefined,
        periodBEnd: mode === 'periods' && periodBEnd ? periodBEnd : undefined,
      });
      if (!resp.ok || !resp.report) {
        setErrorMsg(resp.errorMessage ?? 'Comparison failed.');
        return;
      }
      setReport(resp.report);
    } finally {
      setIsRunning(false);
    }
  };

  if (!isLoading && combinedBatches.length === 0) {
    return (
      <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-12 text-center max-w-3xl mx-auto my-6 space-y-5">
        <div className="w-12 h-12 rounded-xl bg-[#131B2E] border border-slate-800 flex items-center justify-center mx-auto">
          <GitCompare className="w-6 h-6 text-blue-400" aria-hidden="true" />
        </div>
        <div className="space-y-2 max-w-md mx-auto">
          <h2 className="font-display text-xl font-semibold text-white">
            No Batch Datasets Available to Compare
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Process at least one batch dataset to compare datasets, entities/products, time periods,
            or Gemini API inference against local Clause-Scoped NB + Lexicon predictions.
          </p>
        </div>
        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate(DashboardSection.BatchIngestion)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 rounded-lg transition-colors"
          >
            <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Open Batch Intelligence</span>
          </button>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Mode & Parameter Controls */}
      <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Comparative Opinion Intelligence
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Compare two datasets, entities/products, chronological periods, or inference
              configurations side by side across sentiment, grounded evidence, and abstention.
            </p>
          </div>

          <button
            type="button"
            disabled={isRunning}
            onClick={handleRunCompare}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {isRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>Run Comparison</span>
          </button>
        </div>

        {/* Mode Segmented Buttons */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#131B2E] border border-slate-800 rounded-lg w-fit">
          {(
            [
              { id: 'configs', label: 'Gemini API vs. Local NB' },
              { id: 'datasets', label: 'Batch vs. Batch' },
              { id: 'entities', label: 'Entity vs. Entity' },
              { id: 'periods', label: 'Period A vs. Period B' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === item.id
                  ? 'bg-blue-600/25 text-blue-200 border border-blue-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Mode-specific Controls */}
        {mode === 'datasets' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400 font-medium block">Group A Dataset</span>
              <select
                value={leftBatchId}
                onChange={(e) => setLeftBatchId(e.target.value)}
                className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              >
                {combinedBatches.map((b) => (
                  <option key={b.datasetId} value={b.datasetId}>
                    {b.datasetName} ({b.totalStatementsAnalyzed} statements)
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400 font-medium block">Group B Dataset</span>
              <select
                value={rightBatchId}
                onChange={(e) => setRightBatchId(e.target.value)}
                className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              >
                {combinedBatches.map((b) => (
                  <option key={b.datasetId} value={b.datasetId}>
                    {b.datasetName} ({b.totalStatementsAnalyzed} statements)
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {mode === 'configs' && (
          <div className="max-w-md space-y-1 text-xs">
            <label htmlFor="cmp-config-batch" className="text-slate-400 font-medium block">
              Dataset to Evaluate (Gemini API vs. Local Clause-Scoped NB + Lexicon)
            </label>
            <select
              id="cmp-config-batch"
              value={targetBatchId}
              onChange={(e) => setTargetBatchId(e.target.value)}
              className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
            >
              <option value="ALL">All Persisted Batches ({combinedBatches.length})</option>
              {combinedBatches.map((b) => (
                <option key={b.datasetId} value={b.datasetId}>
                  {b.datasetName} ({b.totalStatementsAnalyzed} statements)
                </option>
              ))}
            </select>
          </div>
        )}

        {mode === 'entities' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400 font-medium block">Dataset Scope</span>
              <select
                value={targetBatchId}
                onChange={(e) => setTargetBatchId(e.target.value)}
                className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              >
                <option value="ALL">All Persisted Batches</option>
                {combinedBatches.map((b) => (
                  <option key={b.datasetId} value={b.datasetId}>
                    {b.datasetName}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400 font-medium block">Left Entity / Product</span>
              <input
                type="text"
                list="entity-options"
                value={leftEntity}
                onChange={(e) => setLeftEntity(e.target.value)}
                placeholder="e.g. Phone Alpha"
                className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              />
            </label>

            <label className="space-y-1">
              <span className="text-slate-400 font-medium block">Right Entity / Product</span>
              <input
                type="text"
                list="entity-options"
                value={rightEntity}
                onChange={(e) => setRightEntity(e.target.value)}
                placeholder="e.g. Phone Beta"
                className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              />
            </label>
            <datalist id="entity-options">
              {discoveredEntities.map((ent) => (
                <option key={ent} value={ent} />
              ))}
            </datalist>
          </div>
        )}

        {mode === 'periods' && (
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400 font-medium block">Dataset Scope</span>
              <select
                value={targetBatchId}
                onChange={(e) => setTargetBatchId(e.target.value)}
                className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              >
                <option value="ALL">All Batches</option>
                {combinedBatches.map((b) => (
                  <option key={b.datasetId} value={b.datasetId}>
                    {b.datasetName}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400 font-medium block">Period A Start (opt.)</span>
              <input
                type="date"
                value={periodAStart}
                onChange={(e) => setPeriodAStart(e.target.value)}
                className="w-full px-2.5 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400 font-medium block">Period A End</span>
              <input
                type="date"
                value={periodAEnd}
                onChange={(e) => setPeriodAEnd(e.target.value)}
                className="w-full px-2.5 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400 font-medium block">Period B Start</span>
              <input
                type="date"
                value={periodBStart}
                onChange={(e) => setPeriodBStart(e.target.value)}
                className="w-full px-2.5 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400 font-medium block">Period B End</span>
              <input
                type="date"
                value={periodBEnd}
                onChange={(e) => setPeriodBEnd(e.target.value)}
                className="w-full px-2.5 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              />
            </label>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 bg-rose-950/40 border border-rose-500/30 rounded-lg text-xs text-rose-200 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" aria-hidden="true" />
            <p>{errorMsg}</p>
          </div>
        )}
      </section>

      {report && (
        <>
          {/* Group A vs Group B Summary Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {[
              { tag: 'Group A', data: report.left, accent: 'text-blue-300' },
              { tag: 'Group B', data: report.right, accent: 'text-violet-300' },
            ].map((side) => (
              <section
                key={side.tag}
                className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4"
              >
                <div className="pb-3 border-b border-slate-800/80">
                  <p className={`text-xs font-medium ${side.accent}`}>{side.tag}</p>
                  <h3 className="font-display text-base font-semibold text-white mt-0.5">
                    {side.data.label}
                  </h3>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <span className="text-slate-400 block">Statements / Aspects</span>
                    <span className="font-mono font-semibold text-white text-sm tabular-nums">
                      {side.data.statementCount} / {side.data.aspectMentionCount}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Positive / Negative</span>
                    <span className="font-mono font-semibold text-sm tabular-nums">
                      <span className="text-emerald-400">{side.data.positiveRatePct}%</span>
                      <span className="text-slate-500"> / </span>
                      <span className="text-rose-400">{side.data.negativeRatePct}%</span>
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Grounded Evidence</span>
                    <span className="font-mono font-semibold text-blue-300 text-sm tabular-nums">
                      {side.data.groundedEvidenceRatePct}%
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Mean Conf. Estimate</span>
                    <span className="font-mono font-semibold text-slate-200 text-sm tabular-nums">
                      {side.data.meanConfidenceEstimate !== null
                        ? `${Math.round(side.data.meanConfidenceEstimate * 100)}%`
                        : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Abstention Rate</span>
                    <span className="font-mono font-semibold text-amber-300 text-sm tabular-nums">
                      {side.data.abstentionRatePct}%
                    </span>
                  </div>
                </div>
              </section>
            ))}
          </div>

          {/* Limitations Note */}
          <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-4 flex items-start gap-2.5 text-xs text-slate-300">
            <Info className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" aria-hidden="true" />
            <p>{report.limitationsNote}</p>
          </section>

          {/* Top Distinguishing Aspects */}
          {report.topDistinguishingAspects.length > 0 && (
            <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
              <h3 className="font-display text-sm font-semibold text-white pb-2 border-b border-slate-800/80">
                Top Distinguishing Aspects (Largest Net Sentiment Divergence)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                {report.topDistinguishingAspects.map((asp) => (
                  <div
                    key={asp.aspectCategory}
                    className="pt-2 border-t border-slate-800/70 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">{asp.aspectCategory}</span>
                      <span className="font-mono text-blue-300 tabular-nums">
                        Δ {asp.sentimentDivergenceScore} pts
                      </span>
                    </div>
                    <p className="text-slate-400 tabular-nums">
                      A: {asp.leftPositivePct}% pos ({asp.leftMentions}) · B: {asp.rightPositivePct}%
                      pos ({asp.rightMentions})
                    </p>
                    <p className="text-slate-300">
                      Higher net sentiment:{' '}
                      <span className="font-medium text-white">
                        {asp.distinguishingWinner === 'left'
                          ? report.left.label
                          : asp.distinguishingWinner === 'right'
                          ? report.right.label
                          : 'Tied'}
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Full Aspect-by-Aspect Comparison Table */}
          <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800/80">
              <h3 className="font-display text-sm font-semibold text-white">
                Aspect-Level Divergence Table ({report.aspectComparison.length})
              </h3>
            </div>
            {report.aspectComparison.length === 0 ? (
              <div className="p-6 text-xs text-slate-400">No shared or extracted aspects to compare.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#131B2E] border-b border-slate-800 text-slate-400 font-medium">
                      <th className="py-2.5 px-6">Aspect Category</th>
                      <th className="py-2.5 px-3 text-right">Group A Mentions</th>
                      <th className="py-2.5 px-3 text-right">Group A Pos / Neg</th>
                      <th className="py-2.5 px-3 text-right">Group B Mentions</th>
                      <th className="py-2.5 px-3 text-right">Group B Pos / Neg</th>
                      <th className="py-2.5 px-6 text-right">Divergence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                    {report.aspectComparison.map((row) => (
                      <tr key={row.aspectCategory} className="hover:bg-[#11192D]">
                        <td className="py-3 px-6 font-sans font-medium text-white">
                          {row.aspectCategory}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-300">{row.leftMentions}</td>
                        <td className="py-3 px-3 text-right">
                          <span className="text-emerald-400">{row.leftPositivePct}%</span>
                          <span className="text-slate-500"> / </span>
                          <span className="text-rose-400">{row.leftNegativePct}%</span>
                        </td>
                        <td className="py-3 px-3 text-right text-slate-300">{row.rightMentions}</td>
                        <td className="py-3 px-3 text-right">
                          <span className="text-emerald-400">{row.rightPositivePct}%</span>
                          <span className="text-slate-500"> / </span>
                          <span className="text-rose-400">{row.rightNegativePct}%</span>
                        </td>
                        <td className="py-3 px-6 text-right text-blue-300">
                          {row.sentimentDivergenceScore}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
