import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  Info,
  Loader2,
  Play,
  TrendingDown,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { fetchStoredBatchAnalytics, runTemporalAnalysisApi } from '../../services/modelAdapter';
import {
  BatchAnalysisResult,
  DashboardSection,
  StoredBatchSummary,
  TemporalAnalysisReport,
  TemporalAspectShift,
} from '../../types/absa';

interface TemporalIntelligenceViewProps {
  activeBatch: BatchAnalysisResult | null;
  onNavigate?: (section: DashboardSection) => void;
}

export function TemporalIntelligenceView({
  activeBatch,
  onNavigate,
}: TemporalIntelligenceViewProps) {
  const [storedBatches, setStoredBatches] = useState<StoredBatchSummary[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('ALL');
  const [granularity, setGranularity] = useState<'day' | 'week' | 'month'>('day');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [aspectFilter, setAspectFilter] = useState('All');
  const [sentimentFilter, setSentimentFilter] = useState('All');
  const [periodAStart, setPeriodAStart] = useState('');
  const [periodAEnd, setPeriodAEnd] = useState('');
  const [periodBStart, setPeriodBStart] = useState('');
  const [periodBEnd, setPeriodBEnd] = useState('');

  const [report, setReport] = useState<TemporalAnalysisReport | null>(null);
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

  const availableAspects = useMemo(() => {
    const set = new Set<string>();
    for (const b of combinedBatches) {
      for (const a of b.aspectSummary) {
        set.add(a.aspectCategory);
      }
    }
    return Array.from(set).sort();
  }, [combinedBatches]);

  const runAnalysis = async (batchOverride?: string) => {
    setErrorMsg(null);
    setIsRunning(true);
    try {
      const resp = await runTemporalAnalysisApi({
        batchId: batchOverride ?? selectedBatchId,
        granularity,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        aspectFilter: aspectFilter !== 'All' ? aspectFilter : undefined,
        sentimentFilter: sentimentFilter !== 'All' ? sentimentFilter : undefined,
        periodAStart: periodAStart || undefined,
        periodAEnd: periodAEnd || undefined,
        periodBStart: periodBStart || undefined,
        periodBEnd: periodBEnd || undefined,
      });
      if (!resp.ok || !resp.report) {
        setErrorMsg(resp.errorMessage ?? 'Temporal analysis failed.');
        return;
      }
      setReport(resp.report);
    } finally {
      setIsRunning(false);
    }
  };

  useEffect(() => {
    fetchStoredBatchAnalytics().then((rows) => {
      setStoredBatches(rows);
      setIsLoading(false);
      if (rows.length > 0 || activeBatch) {
        runAnalysis(activeBatch?.datasetId ?? 'ALL');
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBatch]);

  const maxBucketTotal = Math.max(1, ...(report?.buckets.map((b) => b.totalStatements) ?? [1]));

  const renderShiftList = (title: string, items: TemporalAspectShift[], tone: 'good' | 'bad' | 'warn') => (
    <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-5 space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
        <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
          {tone === 'good' ? (
            <TrendingDown className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          ) : tone === 'warn' ? (
            <AlertTriangle className="w-4 h-4 text-amber-400" aria-hidden="true" />
          ) : (
            <TrendingUp className="w-4 h-4 text-rose-400" aria-hidden="true" />
          )}
          <span>{title}</span>
        </h3>
        <span className="font-mono text-xs text-slate-400 tabular-nums">{items.length}</span>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-slate-500">None detected in the selected window.</p>
      ) : (
        <div className="space-y-3">
          {items.slice(0, 6).map((item) => (
            <div
              key={item.aspectCategory}
              className="pt-2.5 first:pt-0 border-t first:border-t-0 border-slate-800/70 space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white">{item.aspectCategory}</span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    item.negativeRateDeltaPct > 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {item.negativeRateDeltaPct > 0 ? '+' : ''}
                  {item.negativeRateDeltaPct}% neg
                </span>
              </div>
              <p className="text-slate-400 tabular-nums">
                Early {item.earlyNegativePct}% ({item.earlyMentions}) → Recent {item.lateNegativePct}% (
                {item.lateMentions})
                {item.isComplaintSpike && item.spikeZScore !== null && (
                  <span className="text-amber-300"> · Spike z = {item.spikeZScore}</span>
                )}
              </p>
              {item.supportingExamples[0] && (
                <p className="text-slate-300 italic line-clamp-2">
                  "[{item.supportingExamples[0].timestamp}] {item.supportingExamples[0].text}"
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );

  if (!isLoading && combinedBatches.length === 0) {
    return (
      <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-12 text-center max-w-3xl mx-auto my-6 space-y-5">
        <div className="w-12 h-12 rounded-xl bg-[#131B2E] border border-slate-800 flex items-center justify-center mx-auto">
          <Clock className="w-6 h-6 text-blue-400" aria-hidden="true" />
        </div>
        <div className="space-y-2 max-w-md mx-auto">
          <h2 className="font-display text-xl font-semibold text-white">
            No Batch Datasets Available for Temporal Intelligence
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Upload a timestamped CSV dataset in Batch Intelligence to track aspect evolution,
            complaint spikes, and period-over-period shifts. Timestamps are strictly parsed and
            never fabricated.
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
      {/* Controls & Filters */}
      <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Temporal Aspect Intelligence & Spike Detection
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Analyzes strict chronological aspect sentiment shifts across day, week, or month
              buckets without fabricating missing dates.
            </p>
          </div>

          <button
            type="button"
            disabled={isRunning}
            onClick={() => runAnalysis()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {isRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>Run Temporal Query</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div className="space-y-1">
            <label htmlFor="temp-batch" className="text-slate-400 font-medium block">
              Dataset Scope
            </label>
            <select
              id="temp-batch"
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
            >
              <option value="ALL">All Persisted Batches ({combinedBatches.length})</option>
              {combinedBatches.map((b) => (
                <option key={b.datasetId} value={b.datasetId}>
                  {b.datasetName} ({b.totalStatementsAnalyzed})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="temp-granularity" className="text-slate-400 font-medium block">
              Bucket Granularity
            </label>
            <select
              id="temp-granularity"
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as 'day' | 'week' | 'month')}
              className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
            >
              <option value="day">Daily</option>
              <option value="week">Weekly (ISO)</option>
              <option value="month">Monthly</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="temp-aspect" className="text-slate-400 font-medium block">
              Aspect Filter
            </label>
            <select
              id="temp-aspect"
              value={aspectFilter}
              onChange={(e) => setAspectFilter(e.target.value)}
              className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
            >
              <option value="All">All Aspects</option>
              {availableAspects.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="temp-sentiment" className="text-slate-400 font-medium block">
              Sentiment Filter
            </label>
            <select
              id="temp-sentiment"
              value={sentimentFilter}
              onChange={(e) => setSentimentFilter(e.target.value)}
              className="w-full px-3 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
            >
              <option value="All">All Sentiments</option>
              <option value="Positive">Positive</option>
              <option value="Negative">Negative</option>
              <option value="Mixed">Mixed</option>
              <option value="Neutral">Neutral</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="temp-start" className="text-slate-400 font-medium block">
                From
              </label>
              <input
                id="temp-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-2 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="temp-end" className="text-slate-400 font-medium block">
                To
              </label>
              <input
                id="temp-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-2 py-2 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              />
            </div>
          </div>
        </div>

        {/* Optional Explicit Period A vs Period B Overrides */}
        <details className="pt-2 border-t border-slate-800/80 text-xs">
          <summary className="cursor-pointer text-slate-400 hover:text-slate-200 font-medium">
            Custom Period A vs. Period B Windows (optional — defaults to chronological midpoint)
          </summary>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-3">
            <label className="space-y-1">
              <span className="text-slate-400 block">Period A Start</span>
              <input
                type="date"
                value={periodAStart}
                onChange={(e) => setPeriodAStart(e.target.value)}
                className="w-full px-2.5 py-1.5 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400 block">Period A End</span>
              <input
                type="date"
                value={periodAEnd}
                onChange={(e) => setPeriodAEnd(e.target.value)}
                className="w-full px-2.5 py-1.5 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400 block">Period B Start</span>
              <input
                type="date"
                value={periodBStart}
                onChange={(e) => setPeriodBStart(e.target.value)}
                className="w-full px-2.5 py-1.5 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400 block">Period B End</span>
              <input
                type="date"
                value={periodBEnd}
                onChange={(e) => setPeriodBEnd(e.target.value)}
                className="w-full px-2.5 py-1.5 text-slate-100 bg-[#131B2E] border border-slate-700/80 rounded-lg"
              />
            </label>
          </div>
        </details>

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
          {/* Strict Timestamp Audit KPIs */}
          <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-slate-800/80">
              <div>
                <p className="text-xs text-slate-400">Records Inspected</p>
                <p className="text-xl font-bold font-mono text-white tabular-nums mt-0.5">
                  {report.totalRecordsInspected}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Valid Timestamps</p>
                <p className="text-xl font-bold font-mono text-emerald-400 tabular-nums mt-0.5">
                  {report.parsedTimestampCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Missing / Invalid Dates</p>
                <p className="text-xl font-bold font-mono text-amber-300 tabular-nums mt-0.5">
                  {report.missingTimestampCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Date Span</p>
                <p className="text-sm font-semibold font-mono text-slate-200 tabular-nums mt-1.5">
                  {report.earliestDate && report.latestDate
                    ? `${report.earliestDate} → ${report.latestDate}`
                    : 'No valid timestamps'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 text-xs text-slate-300">
              <Info className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <p>{report.methodologyNote}</p>
                <p className="text-slate-400">{report.causationCaveat}</p>
                {report.invalidTimestampExamples.length > 0 && (
                  <p className="text-amber-300">
                    Invalid timestamp samples excluded: {report.invalidTimestampExamples.join(', ')}
                  </p>
                )}
              </div>
            </div>
          </section>

          {report.buckets.length === 0 ? (
            <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-10 text-center text-xs text-slate-400 space-y-2">
              <p className="text-sm font-semibold text-white">
                No Valid Timestamped Records Matched Current Filters
              </p>
              <p>
                Ensure your uploaded CSV includes a valid <code className="font-mono">timestamp</code> or{' '}
                <code className="font-mono">date</code> column (e.g. <code className="font-mono">2026-11-20</code>), or widen your date filters.
              </p>
            </section>
          ) : (
            <>
              {/* SVG Volume & Negative Sentiment Rate Trend Chart */}
              <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">
                      Chronological Sentiment Volume & Negative Share ({report.granularity})
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Stacked statement counts per bucket alongside negative rate progression
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 bg-emerald-500 rounded-xs" /> Positive
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 bg-amber-400 rounded-xs" /> Mixed
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 bg-slate-500 rounded-xs" /> Neutral
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 bg-rose-500 rounded-xs" /> Negative
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  {report.buckets.map((bucket) => {
                    const widthScale = (bucket.totalStatements / maxBucketTotal) * 100;
                    const posW = (bucket.sentimentCounts.Positive / bucket.totalStatements) * 100;
                    const mixW = (bucket.sentimentCounts.Mixed / bucket.totalStatements) * 100;
                    const neuW = (bucket.sentimentCounts.Neutral / bucket.totalStatements) * 100;
                    const negW = (bucket.sentimentCounts.Negative / bucket.totalStatements) * 100;

                    return (
                      <div key={bucket.periodKey} className="space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-mono text-slate-200 whitespace-nowrap">
                            {bucket.periodLabel}
                          </span>
                          <span className="font-mono text-slate-400 tabular-nums whitespace-nowrap">
                            {bucket.totalStatements} stmt ·{' '}
                            <span className="text-emerald-400">{bucket.positiveRatePct}% pos</span> ·{' '}
                            <span className="text-rose-400">{bucket.negativeRatePct}% neg</span>
                          </span>
                        </div>
                        <div className="h-3.5 bg-[#131B2E] rounded-sm overflow-hidden">
                          <div className="h-full flex" style={{ width: `${widthScale}%` }}>
                            {posW > 0 && <div className="h-full bg-emerald-500" style={{ width: `${posW}%` }} />}
                            {mixW > 0 && <div className="h-full bg-amber-400" style={{ width: `${mixW}%` }} />}
                            {neuW > 0 && <div className="h-full bg-slate-500" style={{ width: `${neuW}%` }} />}
                            {negW > 0 && <div className="h-full bg-rose-500" style={{ width: `${negW}%` }} />}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 3-Column Shift Intelligence: Emerging Negative / Deteriorating / Improving */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {renderShiftList('Emerging Negative Aspects', report.emergingNegativeAspects, 'warn')}
                {renderShiftList('Deteriorating Aspects', report.deterioratingAspects, 'bad')}
                {renderShiftList('Improving Aspects', report.improvingAspects, 'good')}
              </div>

              {/* Recurring Complaints & Full Aspect Shift Table */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 bg-[#0D1322] border border-slate-800/90 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-800/80">
                    <h3 className="font-display text-sm font-semibold text-white">
                      Period A vs. Period B Aspect Evolution
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                      {report.periodALabel ?? 'Early'} vs. {report.periodBLabel ?? 'Recent'}
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#131B2E] border-b border-slate-800 text-slate-400 font-medium">
                          <th className="py-2.5 px-5">Aspect</th>
                          <th className="py-2.5 px-3 text-right">Early Neg %</th>
                          <th className="py-2.5 px-3 text-right">Recent Neg %</th>
                          <th className="py-2.5 px-3 text-right">Delta</th>
                          <th className="py-2.5 px-5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {report.aspectShifts.map((s) => (
                          <tr key={s.aspectCategory}>
                            <td className="py-2.5 px-5 font-medium text-white">
                              {s.aspectCategory}
                              <span className="block text-[11px] font-mono text-slate-500 tabular-nums">
                                {s.totalMentions} mentions
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-300 tabular-nums">
                              {s.earlyNegativePct}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-300 tabular-nums">
                              {s.lateNegativePct}%
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                                s.negativeRateDeltaPct > 0
                                  ? 'text-rose-400'
                                  : s.negativeRateDeltaPct < 0
                                  ? 'text-emerald-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {s.negativeRateDeltaPct > 0 ? '+' : ''}
                              {s.negativeRateDeltaPct}%
                            </td>
                            <td className="py-2.5 px-5 whitespace-nowrap">
                              <span
                                className={
                                  s.trendStatus === 'Improving'
                                    ? 'text-emerald-400'
                                    : s.trendStatus === 'Deteriorating'
                                    ? 'text-rose-400'
                                    : s.trendStatus === 'Emerging Negative'
                                    ? 'text-amber-300'
                                    : 'text-slate-400'
                                }
                              >
                                {s.trendStatus}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="lg:col-span-5 bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
                  <div className="pb-3 border-b border-slate-800/80">
                    <h3 className="font-display text-sm font-semibold text-white">
                      Recurring Complaints
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Aspects with 2+ negative mentions in timestamped records
                    </p>
                  </div>
                  {report.recurringComplaints.length === 0 ? (
                    <p className="text-xs text-slate-500">No recurring negative aspect clusters found.</p>
                  ) : (
                    <div className="space-y-4">
                      {report.recurringComplaints.slice(0, 6).map((c) => (
                        <div
                          key={c.aspectCategory}
                          className="pt-3 first:pt-0 border-t first:border-t-0 border-slate-800/70 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white">{c.aspectCategory}</span>
                            <span className="font-mono text-rose-400 tabular-nums">
                              {c.negativeMentions} negative
                            </span>
                          </div>
                          {c.topExpressions.length > 0 && (
                            <p className="text-slate-400">
                              Expressions: {c.topExpressions.join(' · ')}
                            </p>
                          )}
                          {c.sampleQuotes[0] && (
                            <p className="text-slate-300 italic">{c.sampleQuotes[0]}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
