/**
 * AspectIQ 3.0 — Temporal Aspect Intelligence Engine
 * Computes genuine time-bucketed sentiment trends, aspect frequency evolution,
 * improving/deteriorating/emerging negative aspects, complaint spikes (z-score),
 * and two-period comparisons strictly from actual review timestamps.
 */

import type {
  AspectSentiment,
  OverallSentiment,
  StatementAnalysisOutput,
} from '../services/inferenceProvider.ts';

export type TemporalGranularity = 'day' | 'week' | 'month';

export interface TemporalBucketPoint {
  periodKey: string;
  periodLabel: string;
  totalStatements: number;
  sentimentCounts: Record<OverallSentiment, number>;
  negativeRatePct: number;
  positiveRatePct: number;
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

export interface TemporalAnalysisReport {
  granularity: TemporalGranularity;
  totalRecordsInspected: number;
  parsedTimestampCount: number;
  missingTimestampCount: number;
  invalidTimestampExamples: string[];
  earliestDate: string | null;
  latestDate: string | null;
  periodALabel: string | null;
  periodBLabel: string | null;
  buckets: TemporalBucketPoint[];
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
  methodologyNote: string;
  causationCaveat: string;
}

export function parseStrictTimestamp(raw: string | null | undefined): Date | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Reject pure numeric strings that aren't plausible unix ms or YYYYMMDD
  if (/^\d+$/.test(trimmed) && trimmed.length !== 8) {
    return null;
  }

  // Handle YYYY-MM-DD safely in UTC to avoid timezone off-by-one day shifts
  const isoDateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    const y = Number(isoDateOnly[1]);
    const m = Number(isoDateOnly[2]) - 1;
    const d = Number(isoDateOnly[3]);
    const dt = new Date(Date.UTC(y, m, d));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  const year = parsed.getUTCFullYear();
  if (year < 1990 || year > 2100) return null;
  return parsed;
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

export function runTemporalAnalysis(params: {
  statements: StatementAnalysisOutput[];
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

  const invalidTimestampExamples: string[] = [];
  let missingTimestampCount = 0;

  interface DatedStatement {
    stmt: StatementAnalysisOutput;
    date: Date;
    isoDay: string;
  }

  const dated: DatedStatement[] = [];

  for (const stmt of params.statements) {
    if (!stmt.timestamp || !stmt.timestamp.trim()) {
      missingTimestampCount += 1;
      continue;
    }
    const parsed = parseStrictTimestamp(stmt.timestamp);
    if (!parsed) {
      missingTimestampCount += 1;
      if (invalidTimestampExamples.length < 5) {
        invalidTimestampExamples.push(stmt.timestamp);
      }
      continue;
    }

    if (startBound && parsed < startBound) continue;
    if (endBound && parsed > endBound) continue;

    if (
      params.sentimentFilter &&
      params.sentimentFilter !== 'All' &&
      stmt.overallSentiment !== params.sentimentFilter
    ) {
      continue;
    }

    if (params.aspectFilter && params.aspectFilter !== 'All') {
      const target = params.aspectFilter.toLowerCase();
      const hasAspect = stmt.aspects.some(
        (a) =>
          a.aspectCategory.toLowerCase() === target ||
          (a.aspectTerm && a.aspectTerm.toLowerCase() === target)
      );
      if (!hasAspect) continue;
    }

    dated.push({
      stmt,
      date: parsed,
      isoDay: parsed.toISOString().slice(0, 10),
    });
  }

  dated.sort((a, b) => a.date.getTime() - b.date.getTime());

  const earliestDate = dated[0]?.isoDay ?? null;
  const latestDate = dated[dated.length - 1]?.isoDay ?? null;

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
      const sentimentCounts: Record<OverallSentiment, number> = {
        Positive: 0,
        Negative: 0,
        Neutral: 0,
        Mixed: 0,
      };
      const aspectStats = new Map<
        string,
        { aspectCategory: string; mentions: number; positive: number; negative: number; neutral: number }
      >();

      for (const item of b.items) {
        sentimentCounts[item.stmt.overallSentiment] += 1;
        for (const asp of item.stmt.aspects) {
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

      const total = b.items.length;
      return {
        periodKey: b.periodKey,
        periodLabel: b.periodLabel,
        totalStatements: total,
        sentimentCounts,
        negativeRatePct: Number(((sentimentCounts.Negative / Math.max(1, total)) * 100).toFixed(1)),
        positiveRatePct: Number(((sentimentCounts.Positive / Math.max(1, total)) * 100).toFixed(1)),
        aspectBreakdown: Array.from(aspectStats.values())
          .map((a) => ({
            ...a,
            negativeRatePct: Number(((a.negative / Math.max(1, a.mentions)) * 100).toFixed(1)),
          }))
          .sort((a, b2) => b2.mentions - a.mentions),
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

  // Per-aspect shift & complaint spike detection
  const allAspectNames = new Set<string>();
  for (const item of dated) {
    for (const asp of item.stmt.aspects) {
      allAspectNames.add(asp.aspectCategory);
    }
  }

  const aspectShifts: TemporalAspectShift[] = [];
  for (const aspectName of allAspectNames) {
    let earlyMentions = 0;
    let earlyNeg = 0;
    let lateMentions = 0;
    let lateNeg = 0;
    const examples: TemporalAspectShift['supportingExamples'] = [];

    for (const item of periodAItems) {
      for (const asp of item.stmt.aspects) {
        if (asp.aspectCategory === aspectName) {
          earlyMentions += 1;
          if (asp.sentiment === 'Negative') earlyNeg += 1;
        }
      }
    }

    for (const item of periodBItems) {
      for (const asp of item.stmt.aspects) {
        if (asp.aspectCategory === aspectName) {
          lateMentions += 1;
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

    // Also ensure supporting examples exist even for improving/stable aspects
    if (examples.length === 0) {
      for (const item of dated) {
        for (const asp of item.stmt.aspects) {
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

    const totalMentions = earlyMentions + lateMentions || dated.filter((d) => d.stmt.aspects.some((a) => a.aspectCategory === aspectName)).length;
    const earlyNegativePct =
      earlyMentions > 0 ? Number(((earlyNeg / earlyMentions) * 100).toFixed(1)) : 0;
    const lateNegativePct =
      lateMentions > 0 ? Number(((lateNeg / lateMentions) * 100).toFixed(1)) : 0;
    const delta = Number((lateNegativePct - earlyNegativePct).toFixed(1));

    // Bucket-level complaint spike z-score across buckets
    let spikeZScore: number | null = null;
    let isComplaintSpike = false;
    if (buckets.length >= 3) {
      const series = buckets.map(
        (b) => b.aspectBreakdown.find((x) => x.aspectCategory === aspectName)?.negative ?? 0
      );
      const mean = series.reduce((a, c) => a + c, 0) / series.length;
      const variance =
        series.reduce((a, c) => a + (c - mean) * (c - mean), 0) / series.length;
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
    } else if (delta >= 12 && lateNeg >= 1) {
      trendStatus = 'Deteriorating';
    } else if (delta <= -12 && earlyNeg >= 1) {
      trendStatus = 'Improving';
    }

    aspectShifts.push({
      aspectCategory: aspectName,
      totalMentions,
      earlyPeriodLabel: periodALabel ?? 'Early Period',
      latePeriodLabel: periodBLabel ?? 'Recent Period',
      earlyMentions,
      lateMentions,
      earlyNegativePct,
      lateNegativePct,
      negativeRateDeltaPct: delta,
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
    for (const asp of item.stmt.aspects) {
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
    parsedTimestampCount: dated.length,
    missingTimestampCount,
    invalidTimestampExamples,
    earliestDate,
    latestDate,
    periodALabel,
    periodBLabel,
    buckets,
    aspectShifts,
    emergingNegativeAspects: aspectShifts.filter((s) => s.trendStatus === 'Emerging Negative'),
    improvingAspects: aspectShifts.filter((s) => s.trendStatus === 'Improving'),
    deterioratingAspects: aspectShifts.filter((s) => s.trendStatus === 'Deteriorating'),
    recurringComplaints,
    methodologyNote: `Parsed ${dated.length} valid timestamped records (${missingTimestampCount} records excluded due to missing or invalid dates; timestamps are never fabricated). Trends compare ${
      periodALabel ?? 'Period A'
    } against ${periodBLabel ?? 'Period B'} across ${buckets.length} ${granularity} bucket(s).`,
    causationCaveat:
      'Temporal correlation does not establish causation: spikes or shifts in negative aspect share reflect observed comment volume over the selected dates and may stem from external events, sampling skew, or product changes.',
  };
}
