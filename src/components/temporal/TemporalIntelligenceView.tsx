import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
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
  TemporalBucketPoint,
} from '../../types/absa';
import { SUPPORTED_DATE_FORMATS_LABEL } from '../../utils/timestamp';

interface TemporalIntelligenceViewProps {
  activeBatch: BatchAnalysisResult | null;
  onNavigate?: (section: DashboardSection) => void;
}

function SentimentTrendLineChart({ buckets }: { buckets: TemporalBucketPoint[] }) {
  if (buckets.length < 2) {
    return (
      <div className="p-4 bg-[#FAF8F5] border border-[#E6E1D8] rounded-lg text-xs text-[#57534E]">
        At least 2 chronological buckets are required to plot a sentiment trend line. Switch
        granularity (e.g., Daily or Weekly) or upload statements spanning multiple dates.
      </div>
    );
  }

  const width = 760;
  const height = 220;
  const padLeft = 42;
  const padRight = 24;
  const padTop = 18;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const xFor = (idx: number) =>
    buckets.length === 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (buckets.length - 1)) * plotW;
  const yFor = (pct: number) => padTop + ((100 - Math.max(0, Math.min(100, pct))) / 100) * plotH;

  const seriesDefs: Array<{
    key: 'positiveRatePct' | 'negativeRatePct' | 'mixedRatePct' | 'neutralRatePct';
    label: string;
    color: string;
  }> = [
    { key: 'positiveRatePct', label: 'Positive %', color: '#2E7D5B' },
    { key: 'negativeRatePct', label: 'Negative %', color: '#C84B31' },
    { key: 'mixedRatePct', label: 'Mixed %', color: '#B46914' },
    { key: 'neutralRatePct', label: 'Neutral %', color: '#78716C' },
  ];

  const labelStep = buckets.length > 8 ? Math.ceil(buckets.length / 6) : 1;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[520px] h-auto"
        role="img"
        aria-label="Sentiment percentage trends over time"
      >
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = yFor(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#EFECE6"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#78716C] text-[10px] font-mono"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        {seriesDefs.map((s) => {
          const pointsStr = buckets
            .map((b, i) => `${xFor(i).toFixed(1)},${yFor(b[s.key]).toFixed(1)}`)
            .join(' ');
          return (
            <g key={s.key}>
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={pointsStr}
              />
              {buckets.map((b, i) => (
                <circle
                  key={`${s.key}-${b.periodKey}`}
                  cx={xFor(i)}
                  cy={yFor(b[s.key])}
                  r="3.5"
                  fill={s.color}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                >
                  <title>{`${b.periodLabel} · ${s.label}: ${b[s.key]}% (${b.totalStatements} records)`}</title>
                </circle>
              ))}
            </g>
          );
        })}

        {buckets.map((b, i) => {
          if (i % labelStep !== 0 && i !== buckets.length - 1) return null;
          const shortLabel = b.periodLabel.replace('Week of ', 'Wk ');
          return (
            <text
              key={`lbl-${b.periodKey}`}
              x={xFor(i)}
              y={height - 12}
              textAnchor="middle"
              className="fill-[#57534E] text-[10px] font-mono"
            >
              {shortLabel}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

export function TemporalIntelligenceView({
  activeBatch,
  onNavigate,
}: TemporalIntelligenceViewProps) {
  const [storedBatches, setStoredBatches] = useState<StoredBatchSummary[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('ALL');
  const [granularity, setGranularity] = useState<'day' | 'week' | 'month'>('week');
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
    const targetBatches =
      selectedBatchId === 'ALL'
        ? combinedBatches
        : combinedBatches.filter((b) => b.datasetId === selectedBatchId);
    for (const b of targetBatches) {
      for (const a of b.aspectSummary) {
        set.add(a.aspectCategory);
      }
    }
    return Array.from(set).sort();
  }, [combinedBatches, selectedBatchId]);

  const runAnalysis = async (overrides?: {
    batchId?: string;
    granularity?: 'day' | 'week' | 'month';
    aspectFilter?: string;
    sentimentFilter?: string;
  }) => {
    setErrorMsg(null);
    setIsRunning(true);
    try {
      const nextBatchId = overrides?.batchId ?? selectedBatchId;
      const nextGranularity = overrides?.granularity ?? granularity;
      const nextAspect = overrides?.aspectFilter ?? aspectFilter;
      const nextSentiment = overrides?.sentimentFilter ?? sentimentFilter;

      const resp = await runTemporalAnalysisApi({
        batchId: nextBatchId,
        granularity: nextGranularity,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        aspectFilter: nextAspect !== 'All' ? nextAspect : undefined,
        sentimentFilter: nextSentiment !== 'All' ? nextSentiment : undefined,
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
      const initialBatchId = activeBatch?.datasetId ?? 'ALL';
      if (activeBatch?.datasetId) {
        setSelectedBatchId(activeBatch.datasetId);
      }
      if (rows.length > 0 || activeBatch) {
        runAnalysis({ batchId: initialBatchId });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBatch]);

  const maxBucketTotal = Math.max(1, ...(report?.buckets.map((b) => b.totalStatements) ?? [1]));
  const maxAspectBucketMentions = Math.max(
    1,
    ...(report?.topAspectsSeries.flatMap((s) => s.points.map((p) => p.mentions)) ?? [1])
  );

  const renderShiftList = (
    title: string,
    items: TemporalAspectShift[],
    tone: 'good' | 'bad' | 'warn'
  ) => (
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
                Early {item.earlyNegativePct}% neg ({item.earlyMentions}) → Recent{' '}
                {item.lateNegativePct}% neg ({item.lateMentions})
                {item.isComplaintSpike && item.spikeZScore !== null && (
                  <span className="text-[#9A560B] font-medium">
                    {' '}
                    · Spike z = {item.spikeZScore}
                  </span>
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
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-10 sm:p-12 text-center max-w-3xl mx-auto my-6 space-y-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
        <div className="w-12 h-12 rounded-xl bg-[#FDF6E9] border border-[#EFE0BF] flex items-center justify-center mx-auto">
          <Clock className="w-6 h-6 text-[#9A560B]" aria-hidden="true" />
        </div>
        <div className="space-y-2 max-w-lg mx-auto">
          <h2 className="font-display text-xl font-semibold text-[#1C1917]">
            No Batch Datasets Available for Temporal Trends
          </h2>
          <p className="text-sm text-[#57534E] leading-relaxed">
            Upload a timestamped CSV dataset in Batch Intelligence to track sentiment trends,
            aspect frequency evolution, complaint spikes, and period-over-period shifts.
            Timestamps are strictly validated and never fabricated.
          </p>
          <p className="text-xs text-[#78716C] bg-[#FAF8F5] border border-[#E6E1D8] rounded-lg px-3.5 py-2 font-mono">
            Required CSV columns: text, timestamp · Formats: {SUPPORTED_DATE_FORMATS_LABEL}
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
              Chronological sentiment trends, aspect frequency evolution, and Period A vs. Period B
              comparisons computed strictly from valid per-statement timestamps.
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
              onChange={(e) => {
                const next = e.target.value;
                setSelectedBatchId(next);
                setAspectFilter('All');
                runAnalysis({ batchId: next, aspectFilter: 'All' });
              }}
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
              onChange={(e) => {
                const next = e.target.value as 'day' | 'week' | 'month';
                setGranularity(next);
                runAnalysis({ granularity: next });
              }}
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
              onChange={(e) => {
                const next = e.target.value;
                setAspectFilter(next);
                runAnalysis({ aspectFilter: next });
              }}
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
              onChange={(e) => {
                const next = e.target.value;
                setSentimentFilter(next);
                runAnalysis({ sentimentFilter: next });
              }}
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
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pb-4 border-b border-[#EFECE6]">
              <div>
                <p className="text-xs text-[#78716C]">Records Inspected</p>
                <p className="text-xl font-bold font-mono text-[#1C1917] tabular-nums mt-0.5">
                  {report.totalRecordsInspected}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#78716C]">Valid Individual Dates</p>
                <p className="text-xl font-bold font-mono text-[#236B4B] tabular-nums mt-0.5">
                  {report.validTimestampCount}
                </p>
                {report.filteredOutByCriteriaCount > 0 && (
                  <p className="text-[11px] text-[#57534E] font-mono tabular-nums">
                    {report.parsedTimestampCount} matched filters
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-[#78716C]">Missing Timestamps</p>
                <p className="text-xl font-bold font-mono text-[#9A560B] tabular-nums mt-0.5">
                  {report.missingTimestampCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#78716C]">Invalid Dates Excluded</p>
                <p
                  className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                    report.invalidTimestampCount > 0 ? 'text-[#B43D25]' : 'text-[#78716C]'
                  }`}
                >
                  {report.invalidTimestampCount}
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
              <div className="space-y-1.5 flex-1">
                <p>{report.methodologyNote}</p>
                <p className="text-[#78716C]">{report.causationCaveat}</p>
              </div>
            </div>

            {/* Missing / Invalid Timestamp Warnings */}
            {(report.missingTimestampCount > 0 || report.invalidTimestampCount > 0) && (
              <div className="p-3.5 bg-[#FDF6E9] border border-[#EFE0BF] rounded-xl text-xs text-[#7C4508] space-y-2">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-[#B46914] shrink-0" aria-hidden="true" />
                  <span>
                    Timestamp Coverage Warning: {report.missingTimestampCount} record(s) have no
                    individual timestamp and {report.invalidTimestampCount} record(s) have invalid
                    date strings.
                  </span>
                </p>
                {report.invalidTimestampDetails.length > 0 && (
                  <div className="space-y-1">
                    <p className="font-medium text-[#9E3520]">
                      Excluded invalid date entries:
                    </p>
                    <ul className="pl-5 list-disc space-y-0.5 font-mono text-[11px] text-[#7C4508]">
                      {report.invalidTimestampDetails.slice(0, 8).map((item, idx) => (
                        <li key={`${item.statementId}-${idx}`}>
                          {item.statementId}: &ldquo;{item.rawTimestamp}&rdquo; —{' '}
                          <span className="font-sans">{item.reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Batch-Level Timestamp Limitations Notice */}
            {report.batchLevelFallback.batchesWithoutIndividualTimestamps.length > 0 && (
              <div className="p-3.5 bg-[#FAF8F5] border border-[#E6E1D8] rounded-xl text-xs text-[#44403C] space-y-2">
                <p className="font-semibold text-[#1C1917]">
                  Batch-Level Timestamp Context (Not Substituted as Statement Dates)
                </p>
                <p className="text-[#57534E]">{report.batchLevelFallback.limitationNote}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {report.batchLevelFallback.batchesWithoutIndividualTimestamps.map((b) => (
                    <div
                      key={b.batchId}
                      className="p-2.5 bg-white border border-[#E6E1D8] rounded-lg space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#1C1917] truncate">{b.datasetName}</span>
                        <span className="font-mono text-[11px] text-[#78716C] shrink-0">
                          {b.totalStatements} stmt
                        </span>
                      </div>
                      <p className="text-[11px] text-[#57534E] font-mono">
                        Batch ingestion time: {b.analyzedAt.slice(0, 19).replace('T', ' ')} UTC
                      </p>
                      <p className="text-[11px] text-[#78716C] tabular-nums">
                        {b.validIndividualCount} valid · {b.missingIndividualCount} missing ·{' '}
                        {b.invalidIndividualCount} invalid individual dates
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {report.buckets.length === 0 ? (
            <section className="bg-white border border-[#E6E1D8] rounded-xl p-8 sm:p-10 text-center text-xs text-[#78716C] space-y-3 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
              <p className="text-sm font-semibold text-[#1C1917]">
                No Valid Timestamped Records Matched Current Filters
              </p>
              <p className="max-w-xl mx-auto leading-relaxed text-[#57534E]">
                Upload a CSV containing <code className="font-mono text-[#1C1917]">text</code> and{' '}
                <code className="font-mono text-[#1C1917]">timestamp</code> columns in Batch
                Intelligence, or widen your date/aspect/sentiment filters above.
              </p>
              <p className="font-mono text-[11px] bg-[#FAF8F5] border border-[#E6E1D8] rounded-lg px-3 py-2 inline-block text-[#44403C]">
                Accepted date formats: {SUPPORTED_DATE_FORMATS_LABEL}
              </p>
              {onNavigate && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate(DashboardSection.BatchIngestion)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Upload Timestamped CSV in Batch Intelligence</span>
                  </button>
                </div>
              )}
            </section>
          ) : (
            <>
              {/* Sentiment Trends Over Time (Line Chart) */}
              <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#1C1917]">
                      Sentiment Trends Over Time ({report.granularity})
                    </h3>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      Share of Positive, Negative, Mixed, and Neutral statements across chronological
                      buckets
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#57534E]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 bg-[#2E7D5B] rounded-xs" /> Positive %
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 bg-[#C84B31] rounded-xs" /> Negative %
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 bg-[#B46914] rounded-xs" /> Mixed %
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 bg-[#78716C] rounded-xs" /> Neutral %
                    </span>
                  </div>
                </div>

                <SentimentTrendLineChart buckets={report.buckets} />
              </section>

              {/* Record Counts & Stacked Volume per Time Bucket */}
              <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#1C1917]">
                      Record Counts &amp; Sentiment Mix per Time Bucket ({report.granularity})
                    </h3>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      Statement volume scaled against peak bucket alongside Positive vs. Negative
                      rates
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#57534E]">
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
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[#1C1917] font-medium whitespace-nowrap">
                            {bucket.periodLabel}
                          </span>
                          <span className="font-mono text-[#57534E] tabular-nums whitespace-nowrap">
                            {bucket.totalStatements} records (+{bucket.sentimentCounts.Positive} / ~
                            {bucket.sentimentCounts.Mixed} / ·{bucket.sentimentCounts.Neutral} / -
                            {bucket.sentimentCounts.Negative}) ·{' '}
                            <span className="text-[#236B4B] font-medium">
                              {bucket.positiveRatePct}% pos
                            </span>{' '}
                            ·{' '}
                            <span className="text-[#B43D25] font-medium">
                              {bucket.negativeRatePct}% neg
                            </span>
                          </span>
                        </div>
                        <div className="h-3.5 bg-[#F4F1EA] border border-[#E6E1D8] rounded-sm overflow-hidden">
                          <div className="h-full flex" style={{ width: `${widthScale}%` }}>
                            {posW > 0 && (
                              <div
                                className="h-full bg-[#2E7D5B]"
                                style={{ width: `${posW}%` }}
                                title={`Positive: ${bucket.sentimentCounts.Positive}`}
                              />
                            )}
                            {mixW > 0 && (
                              <div
                                className="h-full bg-[#B46914]"
                                style={{ width: `${mixW}%` }}
                                title={`Mixed: ${bucket.sentimentCounts.Mixed}`}
                              />
                            )}
                            {neuW > 0 && (
                              <div
                                className="h-full bg-[#A8A29E]"
                                style={{ width: `${neuW}%` }}
                                title={`Neutral: ${bucket.sentimentCounts.Neutral}`}
                              />
                            )}
                            {negW > 0 && (
                              <div
                                className="h-full bg-[#C84B31]"
                                style={{ width: `${negW}%` }}
                                title={`Negative: ${bucket.sentimentCounts.Negative}`}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Aspect Frequency Over Time */}
              {report.topAspectsSeries.length > 0 && (
                <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#1C1917] flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
                        <span>Aspect Frequency Over Time</span>
                      </h3>
                      <p className="text-xs text-[#78716C] mt-0.5">
                        Mention frequency and positive/negative balance across time buckets for top
                        aspects
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {report.topAspectsSeries.map((aspectSeries) => (
                      <div
                        key={aspectSeries.aspectCategory}
                        className="p-3.5 bg-[#FAF8F5] border border-[#E6E1D8] rounded-xl space-y-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#1C1917]">
                            {aspectSeries.aspectCategory}
                          </span>
                          <span className="font-mono text-[11px] text-[#57534E] tabular-nums">
                            {aspectSeries.totalMentions} mentions ·{' '}
                            <span className="text-[#236B4B]">+{aspectSeries.positiveCount}</span> /{' '}
                            <span className="text-[#78716C]">~{aspectSeries.neutralCount}</span> /{' '}
                            <span className="text-[#B43D25]">-{aspectSeries.negativeCount}</span>
                          </span>
                        </div>

                        <div
                          className="grid gap-2"
                          style={{
                            gridTemplateColumns: `repeat(${Math.max(1, Math.min(aspectSeries.points.length, 6))}, minmax(0, 1fr))`,
                          }}
                        >
                          {aspectSeries.points.map((pt) => {
                            const barPct =
                              pt.mentions > 0
                                ? Math.max(12, Math.round((pt.mentions / maxAspectBucketMentions) * 100))
                                : 0;
                            const posShare = pt.mentions > 0 ? (pt.positive / pt.mentions) * 100 : 0;
                            const neuShare = pt.mentions > 0 ? (pt.neutral / pt.mentions) * 100 : 0;
                            const negShare = pt.mentions > 0 ? (pt.negative / pt.mentions) * 100 : 0;

                            return (
                              <div
                                key={`${aspectSeries.aspectCategory}-${pt.periodKey}`}
                                className="bg-white border border-[#E6E1D8] rounded-lg p-2 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-1 font-mono text-[10px] text-[#57534E]">
                                  <span className="truncate" title={pt.periodLabel}>
                                    {pt.periodLabel.replace('Week of ', 'Wk ')}
                                  </span>
                                  <span className="font-semibold text-[#1C1917] tabular-nums">
                                    {pt.mentions}
                                  </span>
                                </div>
                                <div className="h-2 bg-[#F4F1EA] rounded-xs overflow-hidden">
                                  {pt.mentions > 0 && (
                                    <div className="h-full flex" style={{ width: `${barPct}%` }}>
                                      {posShare > 0 && (
                                        <div
                                          className="h-full bg-[#2E7D5B]"
                                          style={{ width: `${posShare}%` }}
                                        />
                                      )}
                                      {neuShare > 0 && (
                                        <div
                                          className="h-full bg-[#A8A29E]"
                                          style={{ width: `${neuShare}%` }}
                                        />
                                      )}
                                      {negShare > 0 && (
                                        <div
                                          className="h-full bg-[#C84B31]"
                                          style={{ width: `${negShare}%` }}
                                        />
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Period A vs Period B Positive vs Negative Sentiment Comparison Summary */}
              {report.periodSummary && (
                <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
                  <div className="pb-3 border-b border-[#EFECE6]">
                    <h3 className="font-display text-base font-semibold text-[#1C1917]">
                      Period A vs. Period B Sentiment Changes
                    </h3>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      Direct comparison of Positive vs. Negative sentiment rates across earlier and
                      later time windows
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <div className="p-4 bg-[#FAF8F5] border border-[#E6E1D8] rounded-xl space-y-1.5">
                      <p className="font-semibold text-[#57534E]">
                        Period A · {report.periodSummary.periodALabel}
                      </p>
                      <p className="font-mono text-sm font-bold text-[#1C1917] tabular-nums">
                        {report.periodSummary.periodACount} statements
                      </p>
                      <p className="font-mono tabular-nums text-[#44403C]">
                        <span className="text-[#236B4B] font-semibold">
                          {report.periodSummary.periodAPositivePct}% Positive
                        </span>{' '}
                        ·{' '}
                        <span className="text-[#B43D25] font-semibold">
                          {report.periodSummary.periodANegativePct}% Negative
                        </span>
                      </p>
                      <p className="text-[11px] text-[#78716C] font-mono tabular-nums">
                        Mixed {report.periodSummary.periodAMixedPct}% · Neutral{' '}
                        {report.periodSummary.periodANeutralPct}%
                      </p>
                    </div>

                    <div className="p-4 bg-[#FAF8F5] border border-[#E6E1D8] rounded-xl space-y-1.5">
                      <p className="font-semibold text-[#57534E]">
                        Period B · {report.periodSummary.periodBLabel}
                      </p>
                      <p className="font-mono text-sm font-bold text-[#1C1917] tabular-nums">
                        {report.periodSummary.periodBCount} statements
                      </p>
                      <p className="font-mono tabular-nums text-[#44403C]">
                        <span className="text-[#236B4B] font-semibold">
                          {report.periodSummary.periodBPositivePct}% Positive
                        </span>{' '}
                        ·{' '}
                        <span className="text-[#B43D25] font-semibold">
                          {report.periodSummary.periodBNegativePct}% Negative
                        </span>
                      </p>
                      <p className="text-[11px] text-[#78716C] font-mono tabular-nums">
                        Mixed {report.periodSummary.periodBMixedPct}% · Neutral{' '}
                        {report.periodSummary.periodBNeutralPct}%
                      </p>
                    </div>

                    <div className="p-4 bg-[#FAF8F5] border border-[#E6E1D8] rounded-xl space-y-2">
                      <p className="font-semibold text-[#1C1917]">Net Sentiment Change (B − A)</p>
                      <div className="flex items-center justify-between font-mono tabular-nums">
                        <span className="text-[#57534E]">Positive Rate Δ</span>
                        <span
                          className={`font-bold ${
                            report.periodSummary.positiveDeltaPct > 0
                              ? 'text-[#236B4B]'
                              : report.periodSummary.positiveDeltaPct < 0
                              ? 'text-[#B43D25]'
                              : 'text-[#78716C]'
                          }`}
                        >
                          {report.periodSummary.positiveDeltaPct > 0 ? '+' : ''}
                          {report.periodSummary.positiveDeltaPct} pp
                        </span>
                      </div>
                      <div className="flex items-center justify-between font-mono tabular-nums">
                        <span className="text-[#57534E]">Negative Rate Δ</span>
                        <span
                          className={`font-bold ${
                            report.periodSummary.negativeDeltaPct > 0
                              ? 'text-[#B43D25]'
                              : report.periodSummary.negativeDeltaPct < 0
                              ? 'text-[#236B4B]'
                              : 'text-[#78716C]'
                          }`}
                        >
                          {report.periodSummary.negativeDeltaPct > 0 ? '+' : ''}
                          {report.periodSummary.negativeDeltaPct} pp
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* 3-Column Shift Intelligence */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {renderShiftList('Emerging Negative Themes', report.emergingNegativeAspects, 'warn')}
                {renderShiftList('Deteriorating Aspects', report.deterioratingAspects, 'bad')}
                {renderShiftList('Improving Aspects', report.improvingAspects, 'good')}
              </div>

              {/* Recurring Complaints & Full Aspect Shift Table */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 bg-white border border-[#E6E1D8] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
                  <div className="px-6 py-4 border-b border-[#EFECE6]">
                    <h3 className="font-display text-sm font-semibold text-[#1C1917]">
                      Period A vs. Period B Aspect Sentiment Comparison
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
                          <th className="py-2.5 px-3 text-right">Pos (A→B)</th>
                          <th className="py-2.5 px-3 text-right">Pos Δ</th>
                          <th className="py-2.5 px-3 text-right">Neg (A→B)</th>
                          <th className="py-2.5 px-3 text-right">Neg Δ</th>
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
                            <td className="py-2.5 px-3 text-right font-mono text-[#44403C] tabular-nums whitespace-nowrap">
                              {s.earlyPositivePct}% → {s.latePositivePct}%
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                s.positiveRateDeltaPct > 0
                                  ? 'text-[#236B4B]'
                                  : s.positiveRateDeltaPct < 0
                                  ? 'text-[#B43D25]'
                                  : 'text-[#78716C]'
                              }`}
                            >
                              {s.positiveRateDeltaPct > 0 ? '+' : ''}
                              {s.positiveRateDeltaPct}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#44403C] tabular-nums whitespace-nowrap">
                              {s.earlyNegativePct}% → {s.lateNegativePct}%
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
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
