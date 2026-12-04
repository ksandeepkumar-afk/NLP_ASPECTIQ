/**
 * AspectIQ 3.0 — Temporal Aspect Intelligence Engine
 * Computes genuine time-bucketed sentiment trends, aspect frequency evolution,
 * improving/deteriorating/emerging negative aspects, complaint spikes (z-score),
 * and two-period comparisons strictly from actual individual statement timestamps.
 * Never fabricates timestamps or substitutes batch ingestion time as statement date.
 */

import {
  inspectTimestampValue,
  parseStrictTimestamp,
} from '../../src/utils/timestamp.ts';
import type {
  AspectSentiment,
  OverallSentiment,
  StatementAnalysisOutput,
} from '../services/inferenceProvider.ts';

export { parseStrictTimestamp };

export type TemporalGranularity = 'day' | 'week' | 'month';

export interface TemporalBucketPoint {
  periodKey: string;
  periodLabel: string;
  totalStatements: number;
  sentimentCounts: Record<OverallSentiment, number>;
  negativeRatePct: number;
  positiveRatePct: number;
  neutralRatePct: number;
  mixedRatePct: number;
  aspectBreakdown: Array<{
    aspectCategory: string;
    mentions: number;
    positive: number;
    negative: number;
    neutral: number;
    negativeRatePct: number;
  }>;
}

export interface TemporalAspectShift {
  aspectCategory: string;
  totalMentions: number;
  earlyPeriodLabel: string;
  latePeriodLabel: string;
  earlyMentions: number;
  lateMentions: number;
  earlyPositivePct: number;
  latePositivePct: number;
  positiveRateDeltaPct: number;
  earlyNegativePct: number;
  lateNegativePct: number;
  negativeRateDeltaPct: number;
  trendStatus: 'Improving' | 'Deteriorating' | 'Emerging Negative' | 'Stable';
  isComplaintSpike: boolean;
  spikeZScore: number | null;
  supportingExamples: Array<{
    statementId: string;
    timestamp: string;
    text: string;
    sentiment: AspectSentiment;
    evidencePhrase?: string;
  }>;
}

export interface TemporalPeriodComparisonSummary {
  periodALabel: string;
  periodBLabel: string;
  periodACount: number;
  periodBCount: number;
  periodASentimentCounts: Record<OverallSentiment, number>;
  periodBSentimentCounts: Record<OverallSentiment, number>;
  periodAPositivePct: number;
  periodANegativePct: number;
  periodANeutralPct: number;
  periodAMixedPct: number;
  periodBPositivePct: number;
  periodBNegativePct: number;
  periodBNeutralPct: number;
  periodBMixedPct: number;
  positiveDeltaPct: number;
  negativeDeltaPct: number;
}

export interface TemporalAspectSeriesItem {
  aspectCategory: string;
  totalMentions: number;
  positiveCount: number;
  negativeCount: number;
  neutralCount: number;
  points: Array<{
    periodKey: string;
    periodLabel: string;
    mentions: number;
    positive: number;
    negative: number;
    neutral: number;
  }>;
}

export interface BatchLevelTimestampInfo {
  batchId: string;
  datasetName: string;
  analyzedAt: string;
  totalStatements: number;
  validIndividualCount: number;
  missingIndividualCount: number;
  invalidIndividualCount: number;
}

export interface TemporalBatchContext {
  batchId: string;
  datasetName: string;
  analyzedAt: string;
  statements: StatementAnalysisOutput[];
}

export interface TemporalAnalysisReport {
  granularity: TemporalGranularity;
  totalRecordsInspected: number;
  validTimestampCount: number;
  parsedTimestampCount: number;
  filteredOutByCriteriaCount: number;
  missingTimestampCount: number;
  invalidTimestampCount: number;
  invalidTimestampExamples: string[];
  invalidTimestampDetails: Array<{
    statementId: string;
    rawTimestamp: string;
    reason: string;
  }>;
  earliestDate: string | null;
  latestDate: string | null;
  periodALabel: string | null;
  periodBLabel: string | null;
  periodSummary: TemporalPeriodComparisonSummary | null;
  buckets: TemporalBucketPoint[];
  topAspectsSeries: TemporalAspectSeriesItem[];
  aspectShifts: TemporalAspectShift[];
  emergingNegativeAspects: TemporalAspectShift[];
  improvingAspects: TemporalAspectShift[];
  deterioratingAspects: TemporalAspectShift[];
  recurringComplaints: Array<{
    aspectCategory: string;
    negativeMentions: number;
    topExpressions: string[];
    sampleQuotes: string[];
  }>;
  batchLevelFallback: {
    batchesWithoutIndividualTimestamps: BatchLevelTimestampInfo[];
    limitationNote: string | null;
  };
  methodologyNote: string;
  causationCaveat: string;
}

function formatBucketKey(date: Date, granularity: TemporalGranularity): { key: string; label: string } {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');

  if (granularity === 'day') {
    const key = `${y}-${m}-${d}`;
    return { key, label: key };
  }
  if (granularity === 'month') {
    const key = `${y}-${m}`;
    return { key, label: key };
  }

  // ISO week start (Monday UTC)
  const copy = new Date(Date.UTC(y, date.getUTCMonth(), date.getUTCDate()));
  const dayOfWeek = copy.getUTCDay() || 7;
  copy.setUTCDate(copy.getUTCDate() - (dayOfWeek - 1));
  const wy = copy.getUTCFullYear();
  const wm = String(copy.getUTCMonth() + 1).padStart(2, '0');
  const wd = String(copy.getUTCDate()).padStart(2, '0');
  const key = `${wy}-${wm}-${wd}`;
  return { key, label: `Week of ${key}` };
}

function summarizeSentimentRates(items: Array<{ stmt: StatementAnalysisOutput }>) {
  const counts: Record<OverallSentiment, number> = {
    Positive: 0,
    Negative: 0,
    Neutral: 0,
    Mixed: 0,
  };
  for (const item of items) {
    counts[item.stmt.overallSentiment] += 1;
  }
  const total = Math.max(1, items.length);
  return {
    counts,
    positivePct: Number(((counts.Positive / total) * 100).toFixed(1)),
    negativePct: Number(((counts.Negative / total) * 100).toFixed(1)),
    neutralPct: Number(((counts.Neutral / total) * 100).toFixed(1)),
    mixedPct: Number(((counts.Mixed / total) * 100).toFixed(1)),
  };
}

export function runTemporalAnalysis(params: {
  statements: StatementAnalysisOutput[];
  batchContext?: TemporalBatchContext[];
  granularity?: TemporalGranularity;
  startDate?: string;
  endDate?: string;
  aspectFilter?: string;
  sentimentFilter?: string;
  periodAStart?: string;
  periodAEnd?: string;
  periodBStart?: string;
  periodBEnd?: string;
}): TemporalAnalysisReport {
  const granularity = params.granularity ?? 'day';
  const startBound = parseStrictTimestamp(params.startDate);
  const endBound = parseStrictTimestamp(params.endDate);
  if (endBound) {
    endBound.setUTCHours(23, 59, 59, 999);
  }

  const normalizedAspectFilter =
    params.aspectFilter && params.aspectFilter !== 'All'
      ? params.aspectFilter.trim().toLowerCase()
      : null;

  const invalidTimestampExamples: string[] = [];
  const invalidTimestampDetails: Array<{
    statementId: string;
    rawTimestamp: string;
    reason: string;
  }> = [];
  let validTimestampCount = 0;
  let missingTimestampCount = 0;
  let invalidTimestampCount = 0;

  interface DatedStatement {
    stmt: StatementAnalysisOutput;
    date: Date;
    isoDay: string;
  }

  const dated: DatedStatement[] = [];

  for (const stmt of params.statements) {
    const inspected = inspectTimestampValue(stmt.timestamp);
    if (!inspected.ok) {
      if (inspected.status === 'missing') {
        missingTimestampCount += 1;
      } else {
        invalidTimestampCount += 1;
        const rawStr = typeof stmt.timestamp === 'string' ? stmt.timestamp.trim() : '';
        if (invalidTimestampExamples.length < 8 && rawStr) {
          invalidTimestampExamples.push(rawStr);
        }
        if (invalidTimestampDetails.length < 20) {
          invalidTimestampDetails.push({
            statementId: stmt.statementId,
            rawTimestamp: rawStr,
            reason: inspected.reason,
          });
        }
      }
      continue;
    }

    validTimestampCount += 1;
    const parsed = inspected.date;

    if (startBound && parsed < startBound) continue;
    if (endBound && parsed > endBound) continue;

    if (
      params.sentimentFilter &&
      params.sentimentFilter !== 'All' &&
      stmt.overallSentiment !== params.sentimentFilter
    ) {
      continue;
    }

    if (normalizedAspectFilter) {
      const hasAspect = stmt.aspects.some(
        (a) =>
          a.aspectCategory.toLowerCase() === normalizedAspectFilter ||
          (a.aspectTerm && a.aspectTerm.toLowerCase() === normalizedAspectFilter)
      );
      if (!hasAspect) continue;
    }

    dated.push({
      stmt,
      date: parsed,
      isoDay: inspected.isoDate,
    });
  }

  // Inspect batch-level metadata without ever substituting analyzedAt for statement timestamps
  const batchesWithoutIndividualTimestamps: BatchLevelTimestampInfo[] = [];
  if (Array.isArray(params.batchContext)) {
    for (const batch of params.batchContext) {
      let validInBatch = 0;
      let missingInBatch = 0;
      let invalidInBatch = 0;
      for (const s of batch.statements) {
        const res = inspectTimestampValue(s.timestamp);
        if (res.ok) validInBatch += 1;
        else if (res.status === 'missing') missingInBatch += 1;
        else invalidInBatch += 1;
      }
      if (batch.statements.length > 0 && validInBatch < batch.statements.length) {
        batchesWithoutIndividualTimestamps.push({
          batchId: batch.batchId,
          datasetName: batch.datasetName,
          analyzedAt: batch.analyzedAt,
          totalStatements: batch.statements.length,
          validIndividualCount: validInBatch,
          missingIndividualCount: missingInBatch,
          invalidIndividualCount: invalidInBatch,
        });
      }
    }
  }

  const batchLimitationNote =
    batchesWithoutIndividualTimestamps.length > 0
      ? 'Batch-level ingestion timestamps (analyzedAt) only reflect when the dataset was processed in AspectIQ, not when individual statements were authored. Untimestamped records are kept out of chronological trends to avoid fabricating artificial spikes.'
      : null;

  dated.sort((a, b) => a.date.getTime() - b.date.getTime());

  const earliestDate = dated[0]?.isoDay ?? null;
  const latestDate = dated[dated.length - 1]?.isoDay ?? null;
  const filteredOutByCriteriaCount = Math.max(0, validTimestampCount - dated.length);

  // Helper to select aspects matching aspectFilter if active
  const getRelevantAspects = (stmt: StatementAnalysisOutput) => {
    if (!normalizedAspectFilter) return stmt.aspects;
    return stmt.aspects.filter(
      (a) =>
        a.aspectCategory.toLowerCase() === normalizedAspectFilter ||
        (a.aspectTerm && a.aspectTerm.toLowerCase() === normalizedAspectFilter)
    );
  };

  // Group into time buckets
  const bucketMap = new Map<
    string,
    {
      periodKey: string;
      periodLabel: string;
      items: DatedStatement[];
    }
  >();

  for (const item of dated) {
    const { key, label } = formatBucketKey(item.date, granularity);
    const existing = bucketMap.get(key) ?? { periodKey: key, periodLabel: label, items: [] };
    existing.items.push(item);
    bucketMap.set(key, existing);
  }

  const buckets: TemporalBucketPoint[] = Array.from(bucketMap.values())
    .sort((a, b) => a.periodKey.localeCompare(b.periodKey))
    .map((b) => {
      const rates = summarizeSentimentRates(b.items);
      const aspectStats = new Map<
        string,
        { aspectCategory: string; mentions: number; positive: number; negative: number; neutral: number }
      >();

      for (const item of b.items) {
        for (const asp of getRelevantAspects(item.stmt)) {
          const entry = aspectStats.get(asp.aspectCategory) ?? {
            aspectCategory: asp.aspectCategory,
            mentions: 0,
            positive: 0,
            negative: 0,
            neutral: 0,
          };
          entry.mentions += 1;
          if (asp.sentiment === 'Positive') entry.positive += 1;
          else if (asp.sentiment === 'Negative') entry.negative += 1;
          else entry.neutral += 1;
          aspectStats.set(asp.aspectCategory, entry);
        }
      }

      return {
        periodKey: b.periodKey,
        periodLabel: b.periodLabel,
        totalStatements: b.items.length,
        sentimentCounts: rates.counts,
        negativeRatePct: rates.negativePct,
        positiveRatePct: rates.positivePct,
        neutralRatePct: rates.neutralPct,
        mixedRatePct: rates.mixedPct,
        aspectBreakdown: Array.from(aspectStats.values())
          .map((a) => ({
            ...a,
            negativeRatePct: Number(((a.negative / Math.max(1, a.mentions)) * 100).toFixed(1)),
          }))
          .sort((a, b2) => b2.mentions - a.mentions),
      };
    });

  // Top aspects frequency series across chronological buckets
  const aspectTotals = new Map<
    string,
    { total: number; positive: number; negative: number; neutral: number }
  >();
  for (const b of buckets) {
    for (const asp of b.aspectBreakdown) {
      const cur = aspectTotals.get(asp.aspectCategory) ?? {
        total: 0,
        positive: 0,
        negative: 0,
        neutral: 0,
      };
      cur.total += asp.mentions;
      cur.positive += asp.positive;
      cur.negative += asp.negative;
      cur.neutral += asp.neutral;
      aspectTotals.set(asp.aspectCategory, cur);
    }
  }

  const topAspectNames = Array.from(aspectTotals.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 6)
    .map(([name]) => name);

  const topAspectsSeries: TemporalAspectSeriesItem[] = topAspectNames.map((aspectName) => {
    const totals = aspectTotals.get(aspectName)!;
    return {
      aspectCategory: aspectName,
      totalMentions: totals.total,
      positiveCount: totals.positive,
      negativeCount: totals.negative,
      neutralCount: totals.neutral,
      points: buckets.map((b) => {
        const match = b.aspectBreakdown.find((x) => x.aspectCategory === aspectName);
        return {
          periodKey: b.periodKey,
          periodLabel: b.periodLabel,
          mentions: match?.mentions ?? 0,
          positive: match?.positive ?? 0,
          negative: match?.negative ?? 0,
          neutral: match?.neutral ?? 0,
        };
      }),
    };
  });

  // Determine Period A vs Period B (explicit date windows OR chronological midpoint split)
  let periodAItems: DatedStatement[] = [];
  let periodBItems: DatedStatement[] = [];
  let periodALabel: string | null = null;
  let periodBLabel: string | null = null;

  const pAStart = parseStrictTimestamp(params.periodAStart);
  const pAEnd = parseStrictTimestamp(params.periodAEnd);
  const pBStart = parseStrictTimestamp(params.periodBStart);
  const pBEnd = parseStrictTimestamp(params.periodBEnd);

  if (pAStart && pAEnd && pBStart && pBEnd) {
    pAEnd.setUTCHours(23, 59, 59, 999);
    pBEnd.setUTCHours(23, 59, 59, 999);
    periodAItems = dated.filter((d) => d.date >= pAStart && d.date <= pAEnd);
    periodBItems = dated.filter((d) => d.date >= pBStart && d.date <= pBEnd);
    periodALabel = `${pAStart.toISOString().slice(0, 10)} to ${pAEnd.toISOString().slice(0, 10)}`;
    periodBLabel = `${pBStart.toISOString().slice(0, 10)} to ${pBEnd.toISOString().slice(0, 10)}`;
  } else if (dated.length >= 2) {
    const midIdx = Math.floor(dated.length / 2);
    periodAItems = dated.slice(0, midIdx);
    periodBItems = dated.slice(midIdx);
    periodALabel =
      periodAItems.length > 0
        ? `${periodAItems[0].isoDay} to ${periodAItems[periodAItems.length - 1].isoDay}`
        : 'Early Period';
    periodBLabel =
      periodBItems.length > 0
        ? `${periodBItems[0].isoDay} to ${periodBItems[periodBItems.length - 1].isoDay}`
        : 'Recent Period';
  }

  let periodSummary: TemporalPeriodComparisonSummary | null = null;
  if (periodALabel && periodBLabel && (periodAItems.length > 0 || periodBItems.length > 0)) {
    const ratesA = summarizeSentimentRates(periodAItems);
    const ratesB = summarizeSentimentRates(periodBItems);
    periodSummary = {
      periodALabel,
      periodBLabel,
      periodACount: periodAItems.length,
      periodBCount: periodBItems.length,
      periodASentimentCounts: ratesA.counts,
      periodBSentimentCounts: ratesB.counts,
      periodAPositivePct: ratesA.positivePct,
      periodANegativePct: ratesA.negativePct,
      periodANeutralPct: ratesA.neutralPct,
      periodAMixedPct: ratesA.mixedPct,
      periodBPositivePct: ratesB.positivePct,
      periodBNegativePct: ratesB.negativePct,
      periodBNeutralPct: ratesB.neutralPct,
      periodBMixedPct: ratesB.mixedPct,
      positiveDeltaPct: Number((ratesB.positivePct - ratesA.positivePct).toFixed(1)),
      negativeDeltaPct: Number((ratesB.negativePct - ratesA.negativePct).toFixed(1)),
    };
  }

  // Per-aspect shift & complaint spike detection
  const allAspectNames = new Set<string>();
  for (const item of dated) {
    for (const asp of getRelevantAspects(item.stmt)) {
      allAspectNames.add(asp.aspectCategory);
    }
  }

  const aspectShifts: TemporalAspectShift[] = [];
  for (const aspectName of allAspectNames) {
    let earlyMentions = 0;
    let earlyPos = 0;
    let earlyNeg = 0;
    let lateMentions = 0;
    let latePos = 0;
    let lateNeg = 0;
    const examples: TemporalAspectShift['supportingExamples'] = [];

    for (const item of periodAItems) {
      for (const asp of getRelevantAspects(item.stmt)) {
        if (asp.aspectCategory === aspectName) {
          earlyMentions += 1;
          if (asp.sentiment === 'Positive') earlyPos += 1;
          if (asp.sentiment === 'Negative') earlyNeg += 1;
        }
      }
    }

    for (const item of periodBItems) {
      for (const asp of getRelevantAspects(item.stmt)) {
        if (asp.aspectCategory === aspectName) {
          lateMentions += 1;
          if (asp.sentiment === 'Positive') latePos += 1;
          if (asp.sentiment === 'Negative') {
            lateNeg += 1;
            if (examples.length < 3) {
              examples.push({
                statementId: item.stmt.statementId,
                timestamp: item.isoDay,
                text: item.stmt.originalText,
                sentiment: asp.sentiment,
                evidencePhrase: asp.evidencePhrase,
              });
            }
          }
        }
      }
    }

    // Ensure supporting examples exist even for improving/stable aspects
    if (examples.length === 0) {
      for (const item of dated) {
        for (const asp of getRelevantAspects(item.stmt)) {
          if (asp.aspectCategory === aspectName && examples.length < 2) {
            examples.push({
              statementId: item.stmt.statementId,
              timestamp: item.isoDay,
              text: item.stmt.originalText,
              sentiment: asp.sentiment,
              evidencePhrase: asp.evidencePhrase,
            });
          }
        }
      }
    }

    const totalMentions =
      earlyMentions + lateMentions ||
      dated.filter((d) => getRelevantAspects(d.stmt).some((a) => a.aspectCategory === aspectName))
        .length;
    const earlyPositivePct =
      earlyMentions > 0 ? Number(((earlyPos / earlyMentions) * 100).toFixed(1)) : 0;
    const latePositivePct =
      lateMentions > 0 ? Number(((latePos / lateMentions) * 100).toFixed(1)) : 0;
    const positiveDelta = Number((latePositivePct - earlyPositivePct).toFixed(1));

    const earlyNegativePct =
      earlyMentions > 0 ? Number(((earlyNeg / earlyMentions) * 100).toFixed(1)) : 0;
    const lateNegativePct =
      lateMentions > 0 ? Number(((lateNeg / lateMentions) * 100).toFixed(1)) : 0;
    const negativeDelta = Number((lateNegativePct - earlyNegativePct).toFixed(1));

    // Bucket-level complaint spike z-score across buckets
    let spikeZScore: number | null = null;
    let isComplaintSpike = false;
    if (buckets.length >= 3) {
      const series = buckets.map(
        (b) => b.aspectBreakdown.find((x) => x.aspectCategory === aspectName)?.negative ?? 0
      );
      const mean = series.reduce((a, c) => a + c, 0) / series.length;
      const variance = series.reduce((a, c) => a + (c - mean) * (c - mean), 0) / series.length;
      const std = Math.sqrt(variance);
      const lastVal = series[series.length - 1] ?? 0;
      if (std > 0) {
        spikeZScore = Number(((lastVal - mean) / std).toFixed(2));
        if (spikeZScore >= 1.5 && lastVal >= 2) {
          isComplaintSpike = true;
        }
      }
    }

    let trendStatus: TemporalAspectShift['trendStatus'] = 'Stable';
    if (earlyNeg === 0 && lateNeg >= 2) {
      trendStatus = 'Emerging Negative';
    } else if (negativeDelta >= 12 && lateNeg >= 1) {
      trendStatus = 'Deteriorating';
    } else if (negativeDelta <= -12 && earlyNeg >= 1) {
      trendStatus = 'Improving';
    }

    aspectShifts.push({
      aspectCategory: aspectName,
      totalMentions,
      earlyPeriodLabel: periodALabel ?? 'Early Period',
      latePeriodLabel: periodBLabel ?? 'Recent Period',
      earlyMentions,
      lateMentions,
      earlyPositivePct,
      latePositivePct,
      positiveRateDeltaPct: positiveDelta,
      earlyNegativePct,
      lateNegativePct,
      negativeRateDeltaPct: negativeDelta,
      trendStatus,
      isComplaintSpike,
      spikeZScore,
      supportingExamples: examples,
    });
  }

  aspectShifts.sort(
    (a, b) => Math.abs(b.negativeRateDeltaPct) - Math.abs(a.negativeRateDeltaPct)
  );

  // Recurring customer complaints across timestamped window
  const complaintMap = new Map<
    string,
    { negativeMentions: number; expressions: Map<string, number>; quotes: string[] }
  >();
  for (const item of dated) {
    for (const asp of getRelevantAspects(item.stmt)) {
      if (asp.sentiment !== 'Negative') continue;
      const entry = complaintMap.get(asp.aspectCategory) ?? {
        negativeMentions: 0,
        expressions: new Map<string, number>(),
        quotes: [],
      };
      entry.negativeMentions += 1;
      if (asp.opinionExpression && asp.opinionExpression !== '--') {
        entry.expressions.set(
          asp.opinionExpression,
          (entry.expressions.get(asp.opinionExpression) ?? 0) + 1
        );
      }
      if (entry.quotes.length < 3) {
        entry.quotes.push(`[${item.isoDay}] ${item.stmt.originalText}`);
      }
      complaintMap.set(asp.aspectCategory, entry);
    }
  }

  const recurringComplaints = Array.from(complaintMap.entries())
    .map(([aspectCategory, val]) => ({
      aspectCategory,
      negativeMentions: val.negativeMentions,
      topExpressions: Array.from(val.expressions.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([expr]) => expr),
      sampleQuotes: val.quotes,
    }))
    .filter((c) => c.negativeMentions >= 2)
    .sort((a, b) => b.negativeMentions - a.negativeMentions);

  return {
    granularity,
    totalRecordsInspected: params.statements.length,
    validTimestampCount,
    parsedTimestampCount: dated.length,
    filteredOutByCriteriaCount,
    missingTimestampCount,
    invalidTimestampCount,
    invalidTimestampExamples,
    invalidTimestampDetails,
    earliestDate,
    latestDate,
    periodALabel,
    periodBLabel,
    periodSummary,
    buckets,
    topAspectsSeries,
    aspectShifts,
    emergingNegativeAspects: aspectShifts.filter((s) => s.trendStatus === 'Emerging Negative'),
    improvingAspects: aspectShifts.filter((s) => s.trendStatus === 'Improving'),
    deterioratingAspects: aspectShifts.filter((s) => s.trendStatus === 'Deteriorating'),
    recurringComplaints,
    batchLevelFallback: {
      batchesWithoutIndividualTimestamps,
      limitationNote: batchLimitationNote,
    },
    methodologyNote: `Inspected ${params.statements.length} statements: ${validTimestampCount} had valid individual timestamps (${dated.length} matched active filters), ${missingTimestampCount} had missing timestamps, and ${invalidTimestampCount} had invalid dates (excluded without fabrication). Trends compare ${
      periodALabel ?? 'Period A'
    } against ${periodBLabel ?? 'Period B'} across ${buckets.length} ${granularity} bucket(s).`,
    causationCaveat:
      'Temporal correlation does not establish causation: spikes or shifts in aspect sentiment reflect observed comment volume over the selected dates and may stem from external events, sampling skew, or product changes.',
  };
}
