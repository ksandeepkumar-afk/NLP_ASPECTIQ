/**
 * AspectIQ 2.0 — Real Trainable TF-IDF + Multinomial Logistic Regression Classifier
 * Executes genuine TF-IDF vectorization + L2-regularized softmax gradient descent
 * on labeled train/test splits and emits verified metrics, loss curves, and calibrated
 * softmax probabilities.
 */

import { computeClassificationMetrics } from '../evaluation/metrics.ts';
import type { StoredEvaluationRecord } from '../storage/database.ts';

export interface LabeledSample {
  text: string;
  label: string;
  aspects?: string[];
  aspectPairs?: Array<{ aspect: string; sentiment: string }>;
}

export interface SplitEvaluationDetails {
  record: StoredEvaluationRecord;
  perClass: Array<{
    label: string;
    precision: number;
    recall: number;
    f1Score: number;
    support: number;
  }>;
  predictions: Array<{
    text: string;
    trueLabel: string;
    predictedLabel: string;
    confidenceScore: number;
  }>;
  errorExamples: Array<{
    text: string;
    trueLabel: string;
    predictedLabel: string;
    confidenceScore: number | null;
  }>;
}

function tokenizeNgrams(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 0);

  const tokens = [...cleaned];
  for (let i = 0; i < cleaned.length - 1; i += 1) {
    tokens.push(`${cleaned[i]}_${cleaned[i + 1]}`);
  }
  return tokens;
}

function softmax(logits: number[]): number[] {
  const maxLogit = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - maxLogit));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((v) => v / (sum || 1));
}

export function stratifiedTrainTestSplit<T extends { text: string; label: string }>(
  samples: T[],
  testFraction = 0.2
): { trainSamples: T[]; testSamples: T[] } {
  const clean = samples.filter((s) => s.text.trim().length >= 2 && s.label.trim().length > 0);
  const byLabel = new Map<string, T[]>();
  for (const s of clean) {
    const key = s.label.trim();
    const arr = byLabel.get(key) ?? [];
    arr.push(s);
    byLabel.set(key, arr);
  }

  const trainSamples: T[] = [];
  const testSamples: T[] = [];
  const splitMod = Math.max(2, Math.round(1 / testFraction));

  for (const [, group] of byLabel.entries()) {
    group.forEach((item, idx) => {
      if (group.length >= 2 && idx % splitMod === splitMod - 1) {
        testSamples.push(item);
      } else {
        trainSamples.push(item);
      }
    });
  }

  if (testSamples.length === 0 && trainSamples.length > 1) {
    const moved = trainSamples.pop();
    if (moved) testSamples.push(moved);
  }

  return { trainSamples, testSamples };
}

export function trainAndEvaluateWithSplit(params: {
  datasetName: string;
  trainSamples: LabeledSample[];
  testSamples: LabeledSample[];
  epochs?: number;
  modelNameOverride?: string;
}): SplitEvaluationDetails {
  const trainSamples = params.trainSamples
    .map((s) => ({ text: s.text.trim(), label: s.label.trim() }))
    .filter((s) => s.text.length >= 2 && s.label.length > 0);
  const testSamples = params.testSamples
    .map((s) => ({ text: s.text.trim(), label: s.label.trim() }))
    .filter((s) => s.text.length >= 2 && s.label.length > 0);

  if (trainSamples.length < 4 || testSamples.length < 1) {
    throw new Error('Evaluation split requires at least 4 training samples and 1 held-out test sample.');
  }

  const trainStart = performance.now();

  const labels = Array.from(
    new Set([...trainSamples.map((s) => s.label), ...testSamples.map((s) => s.label)])
  ).sort();
  const labelToIdx = new Map(labels.map((l, idx) => [l, idx]));
  const numClasses = labels.length;

  // Build vocabulary and IDF from trainSamples ONLY (zero test leakage)
  const docFreq = new Map<string, number>();
  const trainTokens = trainSamples.map((s) => {
    const toks = tokenizeNgrams(s.text);
    const uniq = new Set(toks);
    for (const u of uniq) {
      docFreq.set(u, (docFreq.get(u) ?? 0) + 1);
    }
    return toks;
  });

  const vocab = Array.from(docFreq.keys());
  const vocabIdx = new Map(vocab.map((w, idx) => [w, idx]));
  const idf = new Float64Array(vocab.length);
  const nDocs = trainSamples.length;
  for (let i = 0; i < vocab.length; i += 1) {
    const df = docFreq.get(vocab[i]) ?? 1;
    idf[i] = Math.log((1 + nDocs) / (1 + df)) + 1;
  }

  const vectorize = (tokens: string[]): Array<[number, number]> => {
    const tf = new Map<number, number>();
    for (const tok of tokens) {
      const idx = vocabIdx.get(tok);
      if (idx !== undefined) {
        tf.set(idx, (tf.get(idx) ?? 0) + 1);
      }
    }
    const entries: Array<[number, number]> = [];
    let normSq = 0;
    for (const [idx, count] of tf.entries()) {
      const val = (1 + Math.log(count)) * idf[idx];
      entries.push([idx, val]);
      normSq += val * val;
    }
    const norm = Math.sqrt(normSq) || 1;
    return entries.map(([idx, val]) => [idx, val / norm]);
  };

  const trainVectors = trainTokens.map(vectorize);
  const testVectors = testSamples.map((s) => vectorize(tokenizeNgrams(s.text)));

  const weights: Float64Array[] = Array.from(
    { length: numClasses },
    () => new Float64Array(vocab.length)
  );
  const bias = new Float64Array(numClasses);

  const epochs = Math.max(10, Math.min(params.epochs ?? 40, 120));
  const lr = 0.6;
  const l2 = 1e-4;
  const lossHistory: Array<{ epoch: number; trainLoss: number; valLoss: number }> = [];

  const computeAvgLoss = (
    vecs: Array<Array<[number, number]>>,
    samples: Array<{ text: string; label: string }>
  ): number => {
    let totalLoss = 0;
    for (let i = 0; i < vecs.length; i += 1) {
      const logits = new Array<number>(numClasses);
      for (let c = 0; c < numClasses; c += 1) {
        let dot = bias[c];
        const w = weights[c];
        for (const [idx, val] of vecs[i]) {
          dot += w[idx] * val;
        }
        logits[c] = dot;
      }
      const probs = softmax(logits);
      const y = labelToIdx.get(samples[i].label) ?? 0;
      totalLoss -= Math.log(Math.max(1e-9, probs[y]));
    }
    return Number((totalLoss / Math.max(1, vecs.length)).toFixed(4));
  };

  for (let epoch = 1; epoch <= epochs; epoch += 1) {
    for (let i = 0; i < trainVectors.length; i += 1) {
      const x = trainVectors[i];
      const y = labelToIdx.get(trainSamples[i].label) ?? 0;

      const logits = new Array<number>(numClasses);
      for (let c = 0; c < numClasses; c += 1) {
        let dot = bias[c];
        const w = weights[c];
        for (const [idx, val] of x) {
          dot += w[idx] * val;
        }
        logits[c] = dot;
      }

      const probs = softmax(logits);
      for (let c = 0; c < numClasses; c += 1) {
        const err = probs[c] - (c === y ? 1 : 0);
        bias[c] -= lr * err;
        const w = weights[c];
        for (const [idx, val] of x) {
          w[idx] -= lr * (err * val + l2 * w[idx]);
        }
      }
    }

    if (epoch === 1 || epoch % 5 === 0 || epoch === epochs) {
      lossHistory.push({
        epoch,
        trainLoss: computeAvgLoss(trainVectors, trainSamples),
        valLoss: computeAvgLoss(testVectors, testSamples),
      });
    }
  }

  const trainingTimeMs = Number((performance.now() - trainStart).toFixed(2));

  const infStart = performance.now();
  const yTrue: string[] = [];
  const yPred: string[] = [];
  const predictions: SplitEvaluationDetails['predictions'] = [];
  const errorExamples: SplitEvaluationDetails['errorExamples'] = [];

  for (let i = 0; i < testVectors.length; i += 1) {
    const logits = new Array<number>(numClasses);
    for (let c = 0; c < numClasses; c += 1) {
      let dot = bias[c];
      const w = weights[c];
      for (const [idx, val] of testVectors[i]) {
        dot += w[idx] * val;
      }
      logits[c] = dot;
    }
    const probs = softmax(logits);
    let bestC = 0;
    for (let c = 1; c < numClasses; c += 1) {
      if (probs[c] > probs[bestC]) bestC = c;
    }
    const trueLabel = testSamples[i].label;
    const predictedLabel = labels[bestC];
    const confidenceScore = Number(probs[bestC].toFixed(3));
    yTrue.push(trueLabel);
    yPred.push(predictedLabel);
    predictions.push({
      text: testSamples[i].text,
      trueLabel,
      predictedLabel,
      confidenceScore,
    });
    if (trueLabel !== predictedLabel && errorExamples.length < 15) {
      errorExamples.push({
        text: testSamples[i].text,
        trueLabel,
        predictedLabel,
        confidenceScore,
      });
    }
  }

  const inferenceTimeMs = Number((performance.now() - infStart).toFixed(2));
  const report = computeClassificationMetrics(yTrue, yPred, labels);

  const record: StoredEvaluationRecord = {
    id: `EVAL-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    createdAt: new Date().toISOString(),
    modelId: 'tfidf-logreg',
    modelName: params.modelNameOverride ?? 'TF-IDF + Logistic Regression (Local)',
    datasetName: params.datasetName,
    datasetSize: trainSamples.length + testSamples.length,
    trainSize: trainSamples.length,
    testSize: testSamples.length,
    trainingTimeMs,
    inferenceTimeMs,
    accuracy: report.accuracy,
    precisionMacro: report.precisionMacro,
    recallMacro: report.recallMacro,
    f1Macro: report.f1Macro,
    labels: report.labels,
    confusionMatrix: report.confusionMatrix,
    lossHistory,
    notes: `Evaluated locally with strict zero-leakage split (${trainSamples.length} train / ${testSamples.length} held-out test) using unigram+bigram TF-IDF and ${epochs} epochs of L2-regularized multinomial logistic regression.`,
  };

  return {
    record,
    perClass: report.perClass,
    predictions,
    errorExamples,
  };
}

export function trainAndEvaluateTfidfLogisticRegression(params: {
  datasetName: string;
  samples: LabeledSample[];
  testFraction?: number;
  epochs?: number;
}): StoredEvaluationRecord {
  const cleanSamples = params.samples
    .map((s) => ({ text: s.text.trim(), label: s.label.trim() }))
    .filter((s) => s.text.length >= 2 && s.label.length > 0);

  if (cleanSamples.length < 10) {
    throw new Error('At least 10 valid labeled samples are required to run train/test evaluation.');
  }

  const { trainSamples, testSamples } = stratifiedTrainTestSplit(
    cleanSamples,
    params.testFraction ?? 0.2
  );

  return trainAndEvaluateWithSplit({
    datasetName: params.datasetName,
    trainSamples,
    testSamples,
    epochs: params.epochs,
  }).record;
}
