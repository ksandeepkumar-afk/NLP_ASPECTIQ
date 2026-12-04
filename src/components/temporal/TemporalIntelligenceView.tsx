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
    <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EFECE6]">
        <h3 className="font-display text-sm font-semibold text-[#1C1917] flex items-center gap-2">
          {tone === 'good' ? (
            <TrendingDown className="w-4 h-4 text-[#236B4B]" aria-hidden="true" />
          ) : tone === 'warn' ? (
            <AlertTriangle className="w-4 h-4 text-[#B46914]" aria-hidden="true" />
          ) : (
            <TrendingUp className="w-4 h-4 text-[#B43D25]" aria-hidden="true" />
          )}
          <span>{title}</span>
        </h3>
        <span className="font-mono text-xs text-[#78716C] tabular-nums">{items.length}</span>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-[#78716C]">None detected in the selected window.</p>
      ) : (
        <div className="space-y-3">
          {items.slice(0, 6).map((item) => (
            <div
              key={item.aspectCategory}
              className="pt-2.5 first:pt-0 border-t first:border-t-0 border-[#EFECE6] space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#1C1917]">{item.aspectCategory}</span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    item.negativeRateDeltaPct > 0 ? 'text-[#B43D25]' : 'text-[#236B4B]'
                  }`}
                >
                  {item.negativeRateDeltaPct > 0 ? '+' : ''}
                  {item.negativeRateDeltaPct}% neg
                </span>
              </div>
              <p className="text-[#57534E] tabular-nums">
                Early {item.earlyNegativePct}% ({item.earlyMentions}) → Recent {item.lateNegativePct}% (
                {item.lateMentions})
                {item.isComplaintSpike && item.spikeZScore !== null && (
                  <span className="text-[#9A560B] font-medium"> · Spike z = {item.spikeZScore}</span>
                )}
              </p>
              {item.supportingExamples[0] && (
                <p className="text-[#44403C] italic line-clamp-2">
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
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-12 text-center max-w-3xl mx-auto my-6 space-y-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
        <div className="w-12 h-12 rounded-xl bg-[#FDF6E9] border border-[#EFE0BF] flex items-center justify-center mx-auto">
          <Clock className="w-6 h-6 text-[#9A560B]" aria-hidden="true" />
        </div>
        <div className="space-y-2 max-w-md mx-auto">
          <h2 className="font-display text-xl font-semibold text-[#1C1917]">
            No Batch Datasets Available for Temporal Trends
          </h2>
          <p className="text-sm text-[#57534E] leading-relaxed">
            Upload a timestamped CSV dataset in Batch Intelligence to track aspect evolution,
            complaint spikes, and period-over-period shifts. Timestamps are strictly parsed and
            never fabricated.
          </p>
        </div>
        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate(DashboardSection.BatchIngestion)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors"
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
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#EFECE6]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-semibold text-[#1C1917]">
                Temporal Aspect Trends &amp; Spike Detection
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold text-[#9A560B] bg-[#FDF6E9] border border-[#EFE0BF] rounded-md">
                Exploratory
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#57534E] mt-0.5">
              Exploratory analysis of chronological sentiment shifts across day, week, or month
              buckets using valid timestamps only.
            </p>
          </div>

          <button
            type="button"
            disabled={isRunning}
            onClick={() => runAnalysis()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-[0_1px_2px_rgba(15,118,110,0.2)]"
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
            <label htmlFor="temp-batch" className="text-[#57534E] font-medium block">
              Dataset Scope
            </label>
            <select
              id="temp-batch"
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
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
            <label htmlFor="temp-granularity" className="text-[#57534E] font-medium block">
              Bucket Granularity
            </label>
            <select
              id="temp-granularity"
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as 'day' | 'week' | 'month')}
              className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
            >
              <option value="day">Daily</option>
              <option value="week">Weekly (ISO)</option>
              <option value="month">Monthly</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="temp-aspect" className="text-[#57534E] font-medium block">
              Aspect Filter
            </label>
            <select
              id="temp-aspect"
              value={aspectFilter}
              onChange={(e) => setAspectFilter(e.target.value)}
              className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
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
            <label htmlFor="temp-sentiment" className="text-[#57534E] font-medium block">
              Sentiment Filter
            </label>
            <select
              id="temp-sentiment"
              value={sentimentFilter}
              onChange={(e) => setSentimentFilter(e.target.value)}
              className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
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
              <label htmlFor="temp-start" className="text-[#57534E] font-medium block">
                From
              </label>
              <input
                id="temp-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-2 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="temp-end" className="text-[#57534E] font-medium block">
                To
              </label>
              <input
                id="temp-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-2 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
              />
            </div>
          </div>
        </div>

        <details className="pt-2 border-t border-[#EFECE6] text-xs">
          <summary className="cursor-pointer text-[#57534E] hover:text-[#1C1917] font-medium">
            Custom Period A vs. Period B Windows (optional — defaults to chronological midpoint)
          </summary>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-3">
            <label className="space-y-1">
              <span className="text-[#57534E] block">Period A Start</span>
              <input
                type="date"
                value={periodAStart}
                onChange={(e) => setPeriodAStart(e.target.value)}
                className="w-full px-2.5 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#57534E] block">Period A End</span>
              <input
                type="date"
                value={periodAEnd}
                onChange={(e) => setPeriodAEnd(e.target.value)}
                className="w-full px-2.5 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#57534E] block">Period B Start</span>
              <input
                type="date"
                value={periodBStart}
                onChange={(e) => setPeriodBStart(e.target.value)}
                className="w-full px-2.5 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#57534E] block">Period B End</span>
              <input
                type="date"
                value={periodBEnd}
                onChange={(e) => setPeriodBEnd(e.target.value)}
                className="w-full px-2.5 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
              />
            </label>
          </div>
        </details>

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 bg-[#FDF1EE] border border-[#F4D0C8] rounded-xl text-xs text-[#9E3520] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-[#C84B31] mt-0.5 shrink-0" aria-hidden="true" />
            <p>{errorMsg}</p>
          </div>
        )}
      </section>

      {report && (
        <div className="space-y-6 animate-enter">
          {/* Strict Timestamp Audit KPIs */}
          <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-[#EFECE6]">
              <div>
                <p className="text-xs text-[#78716C]">Records Inspected</p>
                <p className="text-xl font-bold font-mono text-[#1C1917] tabular-nums mt-0.5">
                  {report.totalRecordsInspected}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#78716C]">Valid Timestamps</p>
                <p className="text-xl font-bold font-mono text-[#236B4B] tabular-nums mt-0.5">
                  {report.parsedTimestampCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#78716C]">Missing / Invalid Dates</p>
                <p className="text-xl font-bold font-mono text-[#9A560B] tabular-nums mt-0.5">
                  {report.missingTimestampCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#78716C]">Date Span</p>
                <p className="text-sm font-semibold font-mono text-[#1C1917] tabular-nums mt-1.5">
                  {report.earliestDate && report.latestDate
                    ? `${report.earliestDate} → ${report.latestDate}`
                    : 'No valid timestamps'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 text-xs text-[#44403C]">
              <Info className="w-4 h-4 text-[#0F766E] mt-0.5 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <p>{report.methodologyNote}</p>
                <p className="text-[#78716C]">{report.causationCaveat}</p>
                {report.invalidTimestampExamples.length > 0 && (
                  <p className="text-[#9A560B]">
                    Invalid timestamp samples excluded: {report.invalidTimestampExamples.join(', ')}
                  </p>
                )}
              </div>
            </div>
          </section>

          {report.buckets.length === 0 ? (
            <section className="bg-white border border-[#E6E1D8] rounded-xl p-10 text-center text-xs text-[#78716C] space-y-2 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
              <p className="text-sm font-semibold text-[#1C1917]">
                No Valid Timestamped Records Matched Current Filters
              </p>
              <p>
                Ensure your uploaded CSV includes a valid <code className="font-mono">timestamp</code> or{' '}
                <code className="font-mono">date</code> column (e.g. <code className="font-mono">2026-11-20</code>), or widen your date filters.
              </p>
            </section>
          ) : (
            <>
              {/* Volume & Negative Sentiment Rate Trend Chart */}
              <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#1C1917]">
                      Chronological Sentiment Volume &amp; Negative Share ({report.granularity})
                    </h3>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      Stacked statement counts per bucket alongside negative rate progression
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-[#57534E]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 bg-[#2E7D5B] rounded-xs" /> Positive
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 bg-[#B46914] rounded-xs" /> Mixed
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 bg-[#A8A29E] rounded-xs" /> Neutral
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 bg-[#C84B31] rounded-xs" /> Negative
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
                          <span className="font-mono text-[#1C1917] font-medium whitespace-nowrap">
                            {bucket.periodLabel}
                          </span>
                          <span className="font-mono text-[#57534E] tabular-nums whitespace-nowrap">
                            {bucket.totalStatements} stmt ·{' '}
                            <span className="text-[#236B4B] font-medium">{bucket.positiveRatePct}% pos</span> ·{' '}
                            <span className="text-[#B43D25] font-medium">{bucket.negativeRatePct}% neg</span>
                          </span>
                        </div>
                        <div className="h-3.5 bg-[#F4F1EA] border border-[#E6E1D8] rounded-sm overflow-hidden">
                          <div className="h-full flex" style={{ width: `${widthScale}%` }}>
                            {posW > 0 && <div className="h-full bg-[#2E7D5B]" style={{ width: `${posW}%` }} />}
                            {mixW > 0 && <div className="h-full bg-[#B46914]" style={{ width: `${mixW}%` }} />}
                            {neuW > 0 && <div className="h-full bg-[#A8A29E]" style={{ width: `${neuW}%` }} />}
                            {negW > 0 && <div className="h-full bg-[#C84B31]" style={{ width: `${negW}%` }} />}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 3-Column Shift Intelligence */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {renderShiftList('Emerging Negative Aspects', report.emergingNegativeAspects, 'warn')}
                {renderShiftList('Deteriorating Aspects', report.deterioratingAspects, 'bad')}
                {renderShiftList('Improving Aspects', report.improvingAspects, 'good')}
              </div>

              {/* Recurring Complaints & Full Aspect Shift Table */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 bg-white border border-[#E6E1D8] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
                  <div className="px-6 py-4 border-b border-[#EFECE6]">
                    <h3 className="font-display text-sm font-semibold text-[#1C1917]">
                      Period A vs. Period B Aspect Evolution
                    </h3>
                    <p className="text-xs text-[#78716C] mt-0.5 tabular-nums">
                      {report.periodALabel ?? 'Early'} vs. {report.periodBLabel ?? 'Recent'}
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F4F1EA] border-b border-[#E6E1D8] text-[#57534E] font-semibold">
                          <th className="py-2.5 px-5">Aspect</th>
                          <th className="py-2.5 px-3 text-right">Early Neg %</th>
                          <th className="py-2.5 px-3 text-right">Recent Neg %</th>
                          <th className="py-2.5 px-3 text-right">Delta</th>
                          <th className="py-2.5 px-5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE6]">
                        {report.aspectShifts.map((s) => (
                          <tr key={s.aspectCategory} className="hover:bg-[#FAF8F5]">
                            <td className="py-2.5 px-5 font-medium text-[#1C1917]">
                              {s.aspectCategory}
                              <span className="block text-[11px] font-mono text-[#78716C] tabular-nums">
                                {s.totalMentions} mentions
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#44403C] tabular-nums">
                              {s.earlyNegativePct}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#44403C] tabular-nums">
                              {s.lateNegativePct}%
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                                s.negativeRateDeltaPct > 0
                                  ? 'text-[#B43D25]'
                                  : s.negativeRateDeltaPct < 0
                                  ? 'text-[#236B4B]'
                                  : 'text-[#78716C]'
                              }`}
                            >
                              {s.negativeRateDeltaPct > 0 ? '+' : ''}
                              {s.negativeRateDeltaPct}%
                            </td>
                            <td className="py-2.5 px-5 whitespace-nowrap font-medium">
                              <span
                                className={
                                  s.trendStatus === 'Improving'
                                    ? 'text-[#236B4B]'
                                    : s.trendStatus === 'Deteriorating'
                                    ? 'text-[#B43D25]'
                                    : s.trendStatus === 'Emerging Negative'
                                    ? 'text-[#9A560B]'
                                    : 'text-[#78716C]'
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

                <section className="lg:col-span-5 bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
                  <div className="pb-3 border-b border-[#EFECE6]">
                    <h3 className="font-display text-sm font-semibold text-[#1C1917]">
                      Recurring Complaints
                    </h3>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      Aspects with 2+ negative mentions in timestamped records
                    </p>
                  </div>
                  {report.recurringComplaints.length === 0 ? (
                    <p className="text-xs text-[#78716C]">No recurring negative aspect clusters found.</p>
                  ) : (
                    <div className="space-y-4">
                      {report.recurringComplaints.slice(0, 6).map((c) => (
                        <div
                          key={c.aspectCategory}
                          className="pt-3 first:pt-0 border-t first:border-t-0 border-[#EFECE6] space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#1C1917]">{c.aspectCategory}</span>
                            <span className="font-mono text-[#B43D25] font-medium tabular-nums">
                              {c.negativeMentions} negative
                            </span>
                          </div>
                          {c.topExpressions.length > 0 && (
                            <p className="text-[#57534E]">
                              Expressions: {c.topExpressions.join(' · ')}
                            </p>
                          )}
                          {c.sampleQuotes[0] && (
                            <p className="text-[#44403C] italic">{c.sampleQuotes[0]}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
