/**
 * AspectIQ 3.0 — Research Evaluation Lab & Adaptive Feedback Engine
 * Runs honest, leak-free held-out evaluation across local classifiers and optional
 * Gemini API inference, computes per-class P/R/F1, aspect extraction P/R/F1,
 * aspect-sentiment pair P/R/F1, feedback analytics, and genuine before-vs-after
 * adaptive retraining metrics.
 */

import { classifyAspectInClause } from '../models/sentimentClassifier.ts';
import {
  stratifiedTrainTestSplit,
  trainAndEvaluateWithSplit,
  type LabeledSample,
} from '../models/tfidfLogisticRegression.ts';
import { extractAspectSpans } from '../nlp/aspectExtractor.ts';
import { segmentIntoClauses } from '../nlp/tokenizer.ts';
import { defaultStatementProvider } from '../services/geminiNlpProvider.ts';
import { historyDb, type StoredEvaluationRecord } from '../storage/database.ts';
import {
  computeAspectSentimentPairMetrics,
  computeClassificationMetrics,
  computeSpanExtractionMetrics,
  type AspectSentimentPair,
  type PerClassMetrics,
} from './metrics.ts';

export interface EvaluationErrorExample {
  text: string;
  trueLabel: string;
  predictedLabel: string;
  confidenceScore: number | null;
  trueAspects?: string[];
  predictedAspects?: string[];
}

export interface EvaluationConfigResult {
  configId: string;
  configName: string;
  isApiBased: boolean;
  trainSize: number;
  testSize: number;
  accuracy: number;
  precisionMacro: number;
  recallMacro: number;
  f1Macro: number;
  perClass: PerClassMetrics[];
  labels: string[];
  confusionMatrix: number[][];
  aspectExtractionMetrics: {
    available: boolean;
    precision: number | null;
    recall: number | null;
    f1Score: number | null;
    note: string;
  };
  aspectSentimentPairMetrics: {
    available: boolean;
    precision: number | null;
    recall: number | null;
    f1Score: number | null;
    note: string;
  };
  processingTimeMs: number;
  apiCallsUsed: number;
  errorExamples: EvaluationErrorExample[];
  notes: string;
}

export interface EvaluationLabReport {
  runId: string;
  createdAt: string;
  datasetName: string;
  totalSamples: number;
  trainSize: number;
  testSize: number;
  hasGroundTruthAspects: boolean;
  configs: EvaluationConfigResult[];
  leakageCheckNote: string;
}

export interface FeedbackAnalyticsSummary {
  totalFeedback: number;
  totalCorrections: number;
  accurateCount: number;
  flaggedIncorrectCount: number;
  extractionMistakeCount: number;
  sentimentDisagreementCount: number;
  mostCorrectedAspects: Array<{ aspect: string; count: number }>;
  commonMistakeTypes: Array<{ issueType: string; count: number }>;
  sentimentDisagreementPairs: Array<{ predicted: string; corrected: string; count: number }>;
  adaptationNote: string;
}

export interface AdaptiveRetrainReport {
  baselineEval: StoredEvaluationRecord;
  adaptedEval: StoredEvaluationRecord;
  correctionSamplesAdded: number;
  heldOutTestSize: number;
  accuracyDeltaPct: number;
  f1DeltaPct: number;
  verdict: 'Improved' | 'Unchanged' | 'Regressed';
  leakageGuarantee: string;
}

function extractLocalClauseAspectsAndOverall(text: string): {
  overallLabel: string;
  confidenceScore: number;
  aspectTerms: string[];
  aspectPairs: AspectSentimentPair[];
} {
  const clauses = segmentIntoClauses(text);
  const elec = extractAspectSpans(text, 'Electronics', clauses);
  const rest = extractAspectSpans(text, 'Restaurants', clauses);
  const seen = new Set<string>();
  const combined = [...elec, ...rest].filter((s) => {
    const key = `${s.startOffset}:${s.endOffset}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (combined.length === 0) {
    const whole = classifyAspectInClause(text, '');
    return {
      overallLabel: whole.polarity,
      confidenceScore: whole.confidenceScore,
      aspectTerms: [],
      aspectPairs: [],
    };
  }

  const aspectTerms: string[] = [];
  const aspectPairs: AspectSentimentPair[] = [];
  let pos = 0;
  let neg = 0;
  let confSum = 0;

  for (const sp of combined) {
    const cls = classifyAspectInClause(sp.clauseText, sp.aspectTerm);
    confSum += cls.confidenceScore;
    if (cls.polarity === 'Positive') pos += 1;
    if (cls.polarity === 'Negative') neg += 1;
    aspectTerms.push(sp.aspectTerm);
    aspectPairs.push({ aspect: sp.aspectTerm, sentiment: cls.polarity });
  }

  const overallLabel =
    pos > 0 && neg > 0 ? 'Mixed' : pos > neg ? 'Positive' : neg > pos ? 'Negative' : 'Neutral';

  return {
    overallLabel,
    confidenceScore: Number((confSum / combined.length).toFixed(3)),
    aspectTerms,
    aspectPairs,
  };
}

export async function runEvaluationLabSuite(params: {
  datasetName: string;
  samples: LabeledSample[];
  epochs?: number;
  includeGeminiEval?: boolean;
}): Promise<EvaluationLabReport> {
  const cleanSamples = params.samples
    .map((s) => ({
      ...s,
      text: s.text.trim(),
      label: s.label.trim(),
    }))
    .filter((s) => s.text.length >= 2 && s.label.length > 0);

  if (cleanSamples.length < 10) {
    throw new Error('Evaluation Lab requires at least 10 labeled samples.');
  }

  const { trainSamples, testSamples } = stratifiedTrainTestSplit(cleanSamples, 0.2);

  // Verify zero overlap between train and test normalized text
  const trainNorm = new Set(trainSamples.map((s) => s.text.toLowerCase()));
  const overlapCount = testSamples.filter((t) => trainNorm.has(t.text.toLowerCase())).length;

  const hasGroundTruthAspects = testSamples.some(
    (s) => Array.isArray(s.aspects) && s.aspects.length > 0
  );
  const hasGroundTruthPairs = testSamples.some(
    (s) => Array.isArray(s.aspectPairs) && s.aspectPairs.length > 0
  );

  const goldAspects = testSamples.map((s) => s.aspects ?? []);
  const goldPairs = testSamples.map((s) => s.aspectPairs ?? []);
  const testLabels = testSamples.map((s) => s.label);
  const allLabels = Array.from(
    new Set([...trainSamples.map((s) => s.label), ...testSamples.map((s) => s.label)])
  ).sort();

  const configs: EvaluationConfigResult[] = [];

  // Config 1: Local TF-IDF + Logistic Regression (statement-level classifier; no aspect extraction)
  const tfidfRes = trainAndEvaluateWithSplit({
    datasetName: params.datasetName,
    trainSamples,
    testSamples,
    epochs: params.epochs,
  });

  configs.push({
    configId: 'tfidf-logreg',
    configName: 'TF-IDF + Logistic Regression (Local Trainable)',
    isApiBased: false,
    trainSize: trainSamples.length,
    testSize: testSamples.length,
    accuracy: tfidfRes.record.accuracy,
    precisionMacro: tfidfRes.record.precisionMacro,
    recallMacro: tfidfRes.record.recallMacro,
    f1Macro: tfidfRes.record.f1Macro,
    perClass: tfidfRes.perClass,
    labels: tfidfRes.record.labels,
    confusionMatrix: tfidfRes.record.confusionMatrix,
    aspectExtractionMetrics: {
      available: false,
      precision: null,
      recall: null,
      f1Score: null,
      note: 'N/A — TF-IDF + Logistic Regression is a statement-level classifier and does not extract aspect spans.',
    },
    aspectSentimentPairMetrics: {
      available: false,
      precision: null,
      recall: null,
      f1Score: null,
      note: 'N/A — Statement-level baseline only.',
    },
    processingTimeMs: Number(
      (tfidfRes.record.trainingTimeMs + tfidfRes.record.inferenceTimeMs).toFixed(2)
    ),
    apiCallsUsed: 0,
    errorExamples: tfidfRes.errorExamples,
    notes: tfidfRes.record.notes,
  });

  // Config 2: Local Clause-Scoped NB + Negation Lexicon (extracts aspects + classifies clauses)
  const nbStart = performance.now();
  const nbPredLabels: string[] = [];
  const nbPredAspects: string[][] = [];
  const nbPredPairs: AspectSentimentPair[][] = [];
  const nbErrors: EvaluationErrorExample[] = [];

  for (let i = 0; i < testSamples.length; i += 1) {
    const sample = testSamples[i];
    const pred = extractLocalClauseAspectsAndOverall(sample.text);
    // Normalize Mixed -> sample label space if test set only has Positive/Negative/Neutral
    let mappedPred = pred.overallLabel;
    if (mappedPred === 'Mixed' && !allLabels.includes('Mixed')) {
      mappedPred = 'Neutral';
    }
    nbPredLabels.push(mappedPred);
    nbPredAspects.push(pred.aspectTerms);
    nbPredPairs.push(pred.aspectPairs);

    if (mappedPred !== sample.label && nbErrors.length < 15) {
      nbErrors.push({
        text: sample.text,
        trueLabel: sample.label,
        predictedLabel: mappedPred,
        confidenceScore: pred.confidenceScore,
        trueAspects: sample.aspects,
        predictedAspects: pred.aspectTerms,
      });
    }
  }
  const nbTimeMs = Number((performance.now() - nbStart).toFixed(2));
  const nbReport = computeClassificationMetrics(testLabels, nbPredLabels, allLabels);
  const nbSpanMetrics = hasGroundTruthAspects
    ? computeSpanExtractionMetrics(goldAspects, nbPredAspects)
    : null;
  const nbPairMetrics = hasGroundTruthPairs
    ? computeAspectSentimentPairMetrics(goldPairs, nbPredPairs)
    : null;

  configs.push({
    configId: 'clause-nb-lexicon',
    configName: 'Local Clause-Scoped NB + Lexicon (Zero-Cost ABSA)',
    isApiBased: false,
    trainSize: 0,
    testSize: testSamples.length,
    accuracy: nbReport.accuracy,
    precisionMacro: nbReport.precisionMacro,
    recallMacro: nbReport.recallMacro,
    f1Macro: nbReport.f1Macro,
    perClass: nbReport.perClass,
    labels: nbReport.labels,
    confusionMatrix: nbReport.confusionMatrix,
    aspectExtractionMetrics: nbSpanMetrics
      ? {
          available: true,
          precision: nbSpanMetrics.precision,
          recall: nbSpanMetrics.recall,
          f1Score: nbSpanMetrics.f1Score,
          note: 'Measured by exact case-insensitive match against ground-truth aspect terms.',
        }
      : {
          available: false,
          precision: null,
          recall: null,
          f1Score: null,
          note: 'N/A — Dataset does not include ground-truth aspect term annotations.',
        },
    aspectSentimentPairMetrics: nbPairMetrics
      ? {
          available: true,
          precision: nbPairMetrics.precision,
          recall: nbPairMetrics.recall,
          f1Score: nbPairMetrics.f1Score,
          note: 'Measured by exact (aspect term, sentiment) pair match against ground truth.',
        }
      : {
          available: false,
          precision: null,
          recall: null,
          f1Score: null,
          note: 'N/A — Dataset does not include ground-truth aspect-sentiment pair annotations.',
        },
    processingTimeMs: nbTimeMs,
    apiCallsUsed: 0,
    errorExamples: nbErrors,
    notes:
      'Deterministic clause-segmented Naive Bayes + negation-aware lexicon classifier evaluated on held-out test set.',
  });

  // Config 3: Optional Live Gemini API Evaluation on held-out slice (capped at <= 20 rows)
  if (params.includeGeminiEval && defaultStatementProvider.isAvailable()) {
    const evalSlice = testSamples.slice(0, 20);
    const gemStart = performance.now();
    const batchInputs = evalSlice.map((s, idx) => ({
      statementId: `EVAL-${idx + 1}`,
      text: s.text,
    }));
    const gemResults = await defaultStatementProvider.analyzeBatch(batchInputs);
    const gemTimeMs = Number((performance.now() - gemStart).toFixed(2));

    const gemLabels = Array.from(
      new Set([...evalSlice.map((s) => s.label), ...gemResults.map((r) => r.overallSentiment)])
    ).sort();
    const gemPreds = gemResults.map((r) => r.overallSentiment);
    const gemReport = computeClassificationMetrics(
      evalSlice.map((s) => s.label),
      gemPreds,
      gemLabels
    );

    const gemPredAspects = gemResults.map((r) =>
      r.aspects.map((a) => a.aspectTerm ?? a.aspectCategory)
    );
    const gemPredPairs: AspectSentimentPair[][] = gemResults.map((r) =>
      r.aspects.map((a) => ({
        aspect: a.aspectTerm ?? a.aspectCategory,
        sentiment: a.sentiment,
      }))
    );

    const sliceHasAspects = evalSlice.some((s) => s.aspects && s.aspects.length > 0);
    const sliceHasPairs = evalSlice.some((s) => s.aspectPairs && s.aspectPairs.length > 0);
    const gemSpan = sliceHasAspects
      ? computeSpanExtractionMetrics(
          evalSlice.map((s) => s.aspects ?? []),
          gemPredAspects
        )
      : null;
    const gemPair = sliceHasPairs
      ? computeAspectSentimentPairMetrics(
          evalSlice.map((s) => s.aspectPairs ?? []),
          gemPredPairs
        )
      : null;

    const gemErrors: EvaluationErrorExample[] = [];
    for (let i = 0; i < evalSlice.length; i += 1) {
      if (evalSlice[i].label !== gemPreds[i] && gemErrors.length < 15) {
        gemErrors.push({
          text: evalSlice[i].text,
          trueLabel: evalSlice[i].label,
          predictedLabel: gemPreds[i],
          confidenceScore: gemResults[i]?.reliability?.modelConfidence ?? null,
          trueAspects: evalSlice[i].aspects,
          predictedAspects: gemPredAspects[i],
        });
      }
    }

    configs.push({
      configId: 'gemini-api-engine',
      configName: `${defaultStatementProvider.providerName} (Live Held-Out Slice)`,
      isApiBased: true,
      trainSize: 0,
      testSize: evalSlice.length,
      accuracy: gemReport.accuracy,
      precisionMacro: gemReport.precisionMacro,
      recallMacro: gemReport.recallMacro,
      f1Macro: gemReport.f1Macro,
      perClass: gemReport.perClass,
      labels: gemReport.labels,
      confusionMatrix: gemReport.confusionMatrix,
      aspectExtractionMetrics: gemSpan
        ? {
            available: true,
            precision: gemSpan.precision,
            recall: gemSpan.recall,
            f1Score: gemSpan.f1Score,
            note: 'Measured on held-out slice via exact case-insensitive aspect term match.',
          }
        : {
            available: false,
            precision: null,
            recall: null,
            f1Score: null,
            note: 'N/A — Dataset does not provide ground-truth aspect terms.',
          },
      aspectSentimentPairMetrics: gemPair
        ? {
            available: true,
            precision: gemPair.precision,
            recall: gemPair.recall,
            f1Score: gemPair.f1Score,
            note: 'Measured on held-out slice via exact (aspect, sentiment) pair match.',
          }
        : {
            available: false,
            precision: null,
            recall: null,
            f1Score: null,
            note: 'N/A — Dataset does not provide ground-truth aspect-sentiment pairs.',
          },
      processingTimeMs: gemTimeMs,
      apiCallsUsed: Math.ceil(evalSlice.length / 8),
      errorExamples: gemErrors,
      notes: `Evaluated live API inference on ${evalSlice.length} held-out test records (capped at 20 per run for quota safety).`,
    });
  }

  const labReport: EvaluationLabReport = {
    runId: `LAB-${Date.now()}`,
    createdAt: new Date().toISOString(),
    datasetName: params.datasetName,
    totalSamples: cleanSamples.length,
    trainSize: trainSamples.length,
    testSize: testSamples.length,
    hasGroundTruthAspects,
    configs,
    leakageCheckNote:
      overlapCount === 0
        ? `Zero-leakage check passed: 0 identical statements shared between ${trainSamples.length} train and ${testSamples.length} held-out test samples.`
        : `Warning: ${overlapCount} duplicate text string(s) existed in the input dataset across splits.`,
  };

  historyDb.saveEvaluationLabRun(labReport);
  return labReport;
}

export function computeFeedbackAnalytics(): FeedbackAnalyticsSummary {
  const records = historyDb.listFeedback();
  let totalCorrections = 0;
  let accurateCount = 0;
  let flaggedIncorrectCount = 0;
  let extractionMistakeCount = 0;
  let sentimentDisagreementCount = 0;

  const aspectCounts = new Map<string, number>();
  const issueCounts = new Map<string, number>();
  const disagreementPairs = new Map<string, { predicted: string; corrected: string; count: number }>();

  for (const r of records) {
    if (r.isCorrect) accurateCount += 1;
    else flaggedIncorrectCount += 1;

    const hasStructuredCorrection =
      Boolean(r.correctedSentiment) ||
      Boolean(r.correctedAspect) ||
      Boolean(r.correctedOpinion) ||
      Boolean(r.correctedInterpretation) ||
      Boolean(r.extractionIncorrect);

    if (hasStructuredCorrection || !r.isCorrect) {
      totalCorrections += 1;
    }

    if (r.extractionIncorrect || r.feedbackType === 'extraction_error') {
      extractionMistakeCount += 1;
      issueCounts.set('Aspect Extraction Error', (issueCounts.get('Aspect Extraction Error') ?? 0) + 1);
    }

    const aspectTarget = r.correctedAspect || r.originalAspect;
    if (aspectTarget && aspectTarget.trim()) {
      const k = aspectTarget.trim();
      aspectCounts.set(k, (aspectCounts.get(k) ?? 0) + 1);
    }

    if (r.reportedIssue && r.reportedIssue.trim()) {
      const k = r.reportedIssue.trim();
      issueCounts.set(k, (issueCounts.get(k) ?? 0) + 1);
    }

    if (
      r.correctedSentiment &&
      r.correctedSentiment.trim() &&
      r.correctedSentiment.trim() !== r.predictedSentiment
    ) {
      sentimentDisagreementCount += 1;
      const key = `${r.predictedSentiment}=>${r.correctedSentiment.trim()}`;
      const existing = disagreementPairs.get(key) ?? {
        predicted: r.predictedSentiment,
        corrected: r.correctedSentiment.trim(),
        count: 0,
      };
      existing.count += 1;
      disagreementPairs.set(key, existing);
    }
  }

  return {
    totalFeedback: records.length,
    totalCorrections,
    accurateCount,
    flaggedIncorrectCount,
    extractionMistakeCount,
    sentimentDisagreementCount,
    mostCorrectedAspects: Array.from(aspectCounts.entries())
      .map(([aspect, count]) => ({ aspect, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    commonMistakeTypes: Array.from(issueCounts.entries())
      .map(([issueType, count]) => ({ issueType, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    sentimentDisagreementPairs: Array.from(disagreementPairs.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    adaptationNote:
      'User corrections with a corrected sentiment label can be appended exclusively to the local TF-IDF + Logistic Regression training split for verifiable before-vs-after evaluation. Hosted Gemini API weights are not modified.',
  };
}

export function runAdaptiveFeedbackEvaluation(params: {
  datasetName: string;
  baseSamples: LabeledSample[];
  epochs?: number;
}): AdaptiveRetrainReport {
  const cleanBase = params.baseSamples
    .map((s) => ({ text: s.text.trim(), label: s.label.trim() }))
    .filter((s) => s.text.length >= 2 && s.label.length > 0);

  if (cleanBase.length < 10) {
    throw new Error('Adaptive retraining evaluation requires at least 10 base labeled samples.');
  }

  const { trainSamples, testSamples } = stratifiedTrainTestSplit(cleanBase, 0.2);
  const testNormalizedTexts = new Set(testSamples.map((t) => t.text.toLowerCase()));

  // Gather genuine user feedback records with correctedSentiment that do NOT collide with testSamples
  const feedbackRows = historyDb.listFeedback();
  const feedbackTrainAdditions: LabeledSample[] = [];
  let excludedForLeakage = 0;

  for (const fb of feedbackRows) {
    if (!fb.correctedSentiment || !fb.correctedSentiment.trim()) continue;
    const norm = fb.inputText.trim().toLowerCase();
    if (!norm) continue;
    if (testNormalizedTexts.has(norm)) {
      excludedForLeakage += 1;
      continue;
    }
    feedbackTrainAdditions.push({
      text: fb.inputText.trim(),
      label: fb.correctedSentiment.trim(),
    });
  }

  const baselineEval = trainAndEvaluateWithSplit({
    datasetName: params.datasetName,
    trainSamples,
    testSamples,
    epochs: params.epochs,
    modelNameOverride: 'TF-IDF + LogReg (Baseline Before Feedback)',
  }).record;

  const adaptedEval = trainAndEvaluateWithSplit({
    datasetName: params.datasetName,
    trainSamples: [...trainSamples, ...feedbackTrainAdditions],
    testSamples,
    epochs: params.epochs,
    modelNameOverride: 'TF-IDF + LogReg (Adapted With User Corrections)',
  }).record;

  const accuracyDeltaPct = Number((adaptedEval.accuracy - baselineEval.accuracy).toFixed(2));
  const f1DeltaPct = Number((adaptedEval.f1Macro - baselineEval.f1Macro).toFixed(2));
  const verdict: AdaptiveRetrainReport['verdict'] =
    accuracyDeltaPct > 0 || f1DeltaPct > 0
      ? 'Improved'
      : accuracyDeltaPct < 0 || f1DeltaPct < 0
      ? 'Regressed'
      : 'Unchanged';

  return {
    baselineEval,
    adaptedEval,
    correctionSamplesAdded: feedbackTrainAdditions.length,
    heldOutTestSize: testSamples.length,
    accuracyDeltaPct,
    f1DeltaPct,
    verdict,
    leakageGuarantee: `Zero-leakage enforced: ${feedbackTrainAdditions.length} correction sample(s) added strictly to training split (${excludedForLeakage} overlapping test-text corrections excluded). Both baseline and adapted models were scored on the exact same ${testSamples.length} held-out test samples.`,
  };
}
