/**
 * AspectIQ 3.0 — Comparative Intelligence Engine
 * Compares two datasets, two entities/products, two time periods, or two
 * NLP inference configurations (e.g. Gemini API vs Local Clause-Scoped NB + Lexicon)
 * using real analyzed outputs.
 */

import { classifyAspectInClause } from '../models/sentimentClassifier.ts';
import { extractAspectSpans } from '../nlp/aspectExtractor.ts';
import { enrichAspectsAndReliability } from '../nlp/explainabilityEngine.ts';
import { segmentIntoClauses } from '../nlp/tokenizer.ts';
import type {
  AnalyzedAspectOutput,
  OverallSentiment,
  StatementAnalysisOutput,
} from './inferenceProvider.ts';

export interface ComparativeEntitySummary {
  label: string;
  statementCount: number;
  aspectMentionCount: number;
  sentimentCounts: Record<OverallSentiment, number>;
  positiveRatePct: number;
  negativeRatePct: number;
  groundedEvidenceRatePct: number;
  meanConfidenceEstimate: number | null;
  abstentionRatePct: number;
}

export interface ComparativeAspectDelta {
  aspectCategory: string;
  leftMentions: number;
  rightMentions: number;
  leftPositivePct: number;
  rightPositivePct: number;
  leftNegativePct: number;
  rightNegativePct: number;
  sentimentDivergenceScore: number;
  distinguishingWinner: 'left' | 'right' | 'tied';
}

export interface ComparativeAnalysisReport {
  mode: 'datasets' | 'entities' | 'periods' | 'configs';
  generatedAt: string;
  left: ComparativeEntitySummary;
  right: ComparativeEntitySummary;
  aspectComparison: ComparativeAspectDelta[];
  topDistinguishingAspects: ComparativeAspectDelta[];
  limitationsNote: string;
}

function summarizeGroup(
  label: string,
  items: StatementAnalysisOutput[]
): ComparativeEntitySummary {
  const sentimentCounts: Record<OverallSentiment, number> = {
    Positive: 0,
    Negative: 0,
    Neutral: 0,
    Mixed: 0,
  };

  let aspectMentionCount = 0;
  let groundedAspects = 0;
  let confSum = 0;
  let confCount = 0;
  let abstainedCount = 0;

  for (const stmt of items) {
    sentimentCounts[stmt.overallSentiment] += 1;

    if (stmt.reliability?.abstained) {
      abstainedCount += 1;
    }

    const conf =
      stmt.reliability?.modelConfidence ?? stmt.languageAnalysis.confidenceScore ?? null;
    if (typeof conf === 'number') {
      confSum += conf;
      confCount += 1;
    }

    for (const asp of stmt.aspects) {
      aspectMentionCount += 1;
      if (
        asp.evidenceStrength === 'Strong' ||
        asp.evidenceStrength === 'Moderate' ||
        (asp.evidencePhrase && asp.evidencePhrase.trim().length > 0)
      ) {
        groundedAspects += 1;
      }
    }
  }

  const n = Math.max(1, items.length);
  return {
    label,
    statementCount: items.length,
    aspectMentionCount,
    sentimentCounts,
    positiveRatePct: Number(((sentimentCounts.Positive / n) * 100).toFixed(1)),
    negativeRatePct: Number(((sentimentCounts.Negative / n) * 100).toFixed(1)),
    groundedEvidenceRatePct:
      aspectMentionCount > 0
        ? Number(((groundedAspects / aspectMentionCount) * 100).toFixed(1))
        : 0,
    meanConfidenceEstimate:
      confCount > 0 ? Number((confSum / confCount).toFixed(3)) : null,
    abstentionRatePct: Number(((abstainedCount / n) * 100).toFixed(1)),
  };
}

/**
 * Runs the deterministic local Clause-Scoped NB + Lexicon ABSA pipeline
 * on a set of statements so users can genuinely compare Gemini API outputs
 * against the local classical pipeline on the exact same dataset.
 */
export function runLocalDeterministicComparisonPass(
  statements: StatementAnalysisOutput[]
): StatementAnalysisOutput[] {
  return statements.map((stmt) => {
    const clauses = segmentIntoClauses(stmt.originalText);
    const elecSpans = extractAspectSpans(stmt.originalText, 'Electronics', clauses);
    const restSpans = extractAspectSpans(stmt.originalText, 'Restaurants', clauses);

    const seenKeys = new Set<string>();
    const combinedSpans = [...elecSpans, ...restSpans].filter((sp) => {
      const key = `${sp.startOffset}:${sp.endOffset}`;
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

    const rawAspects: AnalyzedAspectOutput[] = [];
    let confTotal = 0;

    combinedSpans.forEach((sp, idx) => {
      const cls = classifyAspectInClause(sp.clauseText, sp.aspectTerm);
      confTotal += cls.confidenceScore;
      rawAspects.push({
        id: `${stmt.statementId}-local-asp-${idx + 1}`,
        aspectTerm: sp.aspectTerm,
        aspectCategory: sp.aspectCategory,
        isImplicit: false,
        opinionExpression: cls.evidenceTokens.join(', ') || sp.clauseText,
        sentiment: cls.polarity,
        startOffset: sp.startOffset,
        endOffset: sp.endOffset,
      });
    });

    let overall: OverallSentiment = 'Neutral';
    let meanConf: number | null = null;
    if (rawAspects.length > 0) {
      const pos = rawAspects.filter((a) => a.sentiment === 'Positive').length;
      const neg = rawAspects.filter((a) => a.sentiment === 'Negative').length;
      overall = pos > 0 && neg > 0 ? 'Mixed' : pos > neg ? 'Positive' : neg > pos ? 'Negative' : 'Neutral';
      meanConf = Number((confTotal / rawAspects.length).toFixed(3));
    } else {
      const whole = classifyAspectInClause(stmt.originalText, '');
      overall = whole.polarity;
      meanConf = whole.confidenceScore;
    }

    const { aspects, reliability } = enrichAspectsAndReliability({
      text: stmt.originalText,
      overallSentiment: overall,
      uncertaintyLevel: meanConf !== null && meanConf < 0.55 ? 'High' : 'Low',
      uncertaintyReason:
        meanConf !== null && meanConf < 0.55
          ? 'Low softmax margin in local Clause-Scoped NB + Lexicon model.'
          : null,
      sarcasmOrIrony: 'Not Detected',
      sarcasmNote: null,
      containsNegation: /\b(not|no|never|n't|hardly|barely)\b/i.test(stmt.originalText),
      containsDoubleNegative: false,
      aspects: rawAspects,
      highlightedSpans: [],
      isLocalCalibratedModel: true,
      localCalibratedConfidence: meanConf,
    });

    return {
      ...stmt,
      overallSentiment: overall,
      aspects,
      reliability,
      languageAnalysis: {
        ...stmt.languageAnalysis,
        confidenceScore: reliability.modelConfidence,
        confidenceStatus: reliability.modelConfidenceLabel,
      },
    };
  });
}

export function compareStatementGroups(params: {
  mode: ComparativeAnalysisReport['mode'];
  leftLabel: string;
  rightLabel: string;
  leftStatements: StatementAnalysisOutput[];
  rightStatements: StatementAnalysisOutput[];
}): ComparativeAnalysisReport {
  const leftSummary = summarizeGroup(params.leftLabel, params.leftStatements);
  const rightSummary = summarizeGroup(params.rightLabel, params.rightStatements);

  const aspectStats = new Map<
    string,
    {
      leftMentions: number;
      leftPos: number;
      leftNeg: number;
      rightMentions: number;
      rightPos: number;
      rightNeg: number;
    }
  >();

  const accumulate = (
    items: StatementAnalysisOutput[],
    side: 'left' | 'right'
  ) => {
    for (const stmt of items) {
      for (const asp of stmt.aspects) {
        const key = asp.aspectCategory;
        const entry = aspectStats.get(key) ?? {
          leftMentions: 0,
          leftPos: 0,
          leftNeg: 0,
          rightMentions: 0,
          rightPos: 0,
          rightNeg: 0,
        };
        if (side === 'left') {
          entry.leftMentions += 1;
          if (asp.sentiment === 'Positive') entry.leftPos += 1;
          if (asp.sentiment === 'Negative') entry.leftNeg += 1;
        } else {
          entry.rightMentions += 1;
          if (asp.sentiment === 'Positive') entry.rightPos += 1;
          if (asp.sentiment === 'Negative') entry.rightNeg += 1;
        }
        aspectStats.set(key, entry);
      }
    }
  };

  accumulate(params.leftStatements, 'left');
  accumulate(params.rightStatements, 'right');

  const aspectComparison: ComparativeAspectDelta[] = Array.from(aspectStats.entries())
    .map(([aspectCategory, s]) => {
      const leftPosPct =
        s.leftMentions > 0 ? Number(((s.leftPos / s.leftMentions) * 100).toFixed(1)) : 0;
      const rightPosPct =
        s.rightMentions > 0 ? Number(((s.rightPos / s.rightMentions) * 100).toFixed(1)) : 0;
      const leftNegPct =
        s.leftMentions > 0 ? Number(((s.leftNeg / s.leftMentions) * 100).toFixed(1)) : 0;
      const rightNegPct =
        s.rightMentions > 0 ? Number(((s.rightNeg / s.rightMentions) * 100).toFixed(1)) : 0;

      const leftNet = leftPosPct - leftNegPct;
      const rightNet = rightPosPct - rightNegPct;
      const divergence = Number(Math.abs(leftNet - rightNet).toFixed(1));

      let winner: 'left' | 'right' | 'tied' = 'tied';
      if (s.leftMentions > 0 && s.rightMentions > 0) {
        if (leftNet - rightNet >= 8) winner = 'left';
        else if (rightNet - leftNet >= 8) winner = 'right';
      } else if (s.leftMentions > 0 && leftNet > 0) {
        winner = 'left';
      } else if (s.rightMentions > 0 && rightNet > 0) {
        winner = 'right';
      }

      return {
        aspectCategory,
        leftMentions: s.leftMentions,
        rightMentions: s.rightMentions,
        leftPositivePct: leftPosPct,
        rightPositivePct: rightPosPct,
        leftNegativePct: leftNegPct,
        rightNegativePct: rightNegPct,
        sentimentDivergenceScore: divergence,
        distinguishingWinner: winner,
      };
    })
    .sort((a, b) => b.leftMentions + b.rightMentions - (a.leftMentions + a.rightMentions));

  const topDistinguishingAspects = [...aspectComparison]
    .filter((a) => a.leftMentions + a.rightMentions >= 2 || a.sentimentDivergenceScore > 0)
    .sort((a, b) => b.sentimentDivergenceScore - a.sentimentDivergenceScore)
    .slice(0, 6);

  return {
    mode: params.mode,
    generatedAt: new Date().toISOString(),
    left: leftSummary,
    right: rightSummary,
    aspectComparison,
    topDistinguishingAspects,
    limitationsNote:
      params.leftStatements.length < 5 || params.rightStatements.length < 5
        ? 'Small sample size detected in one or both groups (< 5 statements); percentage deltas should be interpreted cautiously.'
        : 'Comparison metrics are computed directly from persisted aspect-level predictions and verbatim evidence grounding counts.',
  };
}
