import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeFeedbackAnalytics,
  runAdaptiveFeedbackEvaluation,
  runEvaluationLabSuite,
} from '../evaluation/evaluationLab.ts';
import {
  computeAspectSentimentPairMetrics,
  computeClassificationMetrics,
  computeSpanExtractionMetrics,
} from '../evaluation/metrics.ts';
import { trainAndEvaluateTfidfLogisticRegression } from '../models/tfidfLogisticRegression.ts';
import {
  enrichAspectsAndReliability,
  extractStatementContextualMarkers,
} from '../nlp/explainabilityEngine.ts';
import { parseStrictTimestamp, runTemporalAnalysis } from '../nlp/temporalEngine.ts';
import { computeBatchAggregations } from '../routes/absaRoutes.ts';
import {
  compareStatementGroups,
  runLocalDeterministicComparisonPass,
} from '../services/comparativeService.ts';
import {
  classifyGeminiError,
  DEFAULT_GEMINI_MODEL,
  defaultStatementProvider,
  getConfiguredGeminiModel,
} from '../services/geminiNlpProvider.ts';
import type { StatementAnalysisOutput } from '../services/inferenceProvider.ts';
import { historyDb } from '../storage/database.ts';
import { ANNOTATED_ABSA_BENCHMARK_CORPUS } from '../../src/data/sampleDataset.ts';
import { DashboardSection } from '../../src/types/absa.ts';
import {
  getPathForRoute,
  MODULE_PATHS,
  parseRouteFromLocation,
} from '../../src/utils/navigation.ts';

function makeBaseStatement(
  overrides: Partial<StatementAnalysisOutput> & { statementId: string; originalText: string }
): StatementAnalysisOutput {
  return {
    analysisId: overrides.analysisId ?? overrides.statementId,
    overallSentiment: 'Neutral',
    uncertaintyLevel: 'Low',
    uncertaintyReason: null,
    explanation: 'Test record.',
    commentTypes: ['Product Review'],
    tone: 'Neutral',
    emotion: 'Neutral / None',
    primaryEmotion: null,
    communicationIntent: 'Evaluate',
    aspects: [],
    highlightedSpans: [],
    languageAnalysis: {
      detectedLanguage: 'English',
      sarcasmOrIrony: 'Not Detected',
      sarcasmNote: null,
      containsNegation: false,
      containsDoubleNegative: false,
      negationNote: null,
      figurativeOrImplicitNote: null,
      confidenceScore: null,
      confidenceStatus: 'Heuristic estimate',
    },
    insights: {
      interpretation: 'Test interpretation.',
      positiveExpressions: [],
      negativeExpressions: [],
      ambiguityNote: null,
    },
    ...overrides,
  };
}

test('computeClassificationMetrics computes exact accuracy, macro P/R/F1, per-class metrics, and confusion matrix', () => {
  const yTrue = ['Positive', 'Positive', 'Negative', 'Negative', 'Neutral', 'Neutral'];
  const yPred = ['Positive', 'Negative', 'Negative', 'Negative', 'Neutral', 'Positive'];

  const report = computeClassificationMetrics(yTrue, yPred, ['Positive', 'Negative', 'Neutral']);

  assert.equal(report.accuracy, 66.67);
  assert.deepEqual(report.confusionMatrix, [
    [1, 1, 0],
    [0, 2, 0],
    [1, 0, 1],
  ]);
  assert.equal(report.perClass.length, 3);
  assert.ok(report.precisionMacro > 0 && report.precisionMacro <= 100);
  assert.ok(report.recallMacro > 0 && report.recallMacro <= 100);
  assert.ok(report.f1Macro > 0 && report.f1Macro <= 100);
});

test('computeSpanExtractionMetrics and computeAspectSentimentPairMetrics compute exact P/R/F1', () => {
  const gold = [
    ['camera', 'battery'],
    ['food quality', 'service'],
  ];
  const pred = [
    ['Camera', 'display'],
    ['food quality', 'service'],
  ];

  const metrics = computeSpanExtractionMetrics(gold, pred);
  assert.equal(metrics.precision, 75);
  assert.equal(metrics.recall, 75);
  assert.equal(metrics.f1Score, 75);

  const pairMetrics = computeAspectSentimentPairMetrics(
    [
      [
        { aspect: 'camera', sentiment: 'Positive' },
        { aspect: 'battery', sentiment: 'Negative' },
      ],
    ],
    [
      [
        { aspect: 'Camera', sentiment: 'Positive' },
        { aspect: 'battery', sentiment: 'Positive' },
      ],
    ]
  );
  assert.equal(pairMetrics.precision, 50);
  assert.equal(pairMetrics.recall, 50);
  assert.equal(pairMetrics.f1Score, 50);
});

test('explainabilityEngine enforces verbatim evidence grounding, suppresses hallucinations, detects contextual markers, and abstains when insufficient', () => {
  const text = 'The display is very crisp, however the battery is not terrible at all.';
  const markers = extractStatementContextualMarkers({
    text,
    sarcasmOrIrony: 'Not Detected',
    sarcasmNote: null,
    containsDoubleNegative: true,
  });

  assert.ok(markers.some((m) => m.type === 'intensifier' && m.phrase.toLowerCase() === 'very'));
  assert.ok(markers.some((m) => m.type === 'contrast' && m.phrase.toLowerCase() === 'however'));
  assert.ok(markers.some((m) => m.type === 'negation' && m.phrase.toLowerCase() === 'not'));
  assert.ok(markers.some((m) => m.type === 'double_negative'));

  const enriched = enrichAspectsAndReliability({
    text,
    overallSentiment: 'Mixed',
    uncertaintyLevel: 'Low',
    uncertaintyReason: null,
    sarcasmOrIrony: 'Not Detected',
    sarcasmNote: null,
    containsNegation: true,
    containsDoubleNegative: true,
    aspects: [
      {
        id: 'A1',
        aspectTerm: 'display',
        aspectCategory: 'Display',
        isImplicit: false,
        opinionExpression: 'very crisp',
        sentiment: 'Positive',
        startOffset: 4,
        endOffset: 11,
      },
      {
        id: 'A-FAKE',
        aspectTerm: 'unicorn_horn',
        aspectCategory: 'Imaginary',
        isImplicit: false,
        opinionExpression: 'completely invisible phantom phrase',
        sentiment: 'Negative',
        startOffset: 0,
        endOffset: 0,
      },
    ],
    highlightedSpans: [
      {
        id: 'SP1',
        phrase: 'display',
        category: 'aspect',
        classification: 'Aspect',
        associatedAspect: 'Display',
        explanation: 'Explicit aspect.',
        attributionSource: 'Verified Span Match',
        startOffset: 4,
        endOffset: 11,
      },
    ],
  });

  assert.equal(enriched.aspects.length, 1);
  assert.equal(enriched.aspects[0].aspectTerm, 'display');
  assert.ok(
    enriched.aspects[0].evidencePhrase &&
      text.toLowerCase().includes(enriched.aspects[0].evidencePhrase.toLowerCase())
  );
  assert.equal(enriched.reliability.confidenceCalibrationType, 'heuristic_evidence_estimate');
  assert.equal(enriched.reliability.abstained, false);

  const abstainedRes = enrichAspectsAndReliability({
    text: 'Ok.',
    overallSentiment: 'Neutral',
    uncertaintyLevel: 'High',
    uncertaintyReason: 'Single short token lacks aspect/opinion evidence.',
    sarcasmOrIrony: 'Not Detected',
    sarcasmNote: null,
    containsNegation: false,
    containsDoubleNegative: false,
    aspects: [],
    highlightedSpans: [],
  });

  assert.equal(abstainedRes.reliability.evidenceStrength, 'Insufficient');
  assert.equal(abstainedRes.reliability.abstained, true);
  assert.ok(abstainedRes.reliability.abstentionReason);
});

test('temporalEngine strictly parses dates, tracks invalid dates without fabrication, detects deteriorating aspects and spikes', () => {
  assert.ok(parseStrictTimestamp('2026-11-18') instanceof Date);
  assert.equal(parseStrictTimestamp('not-a-date'), null);
  assert.equal(parseStrictTimestamp('12345'), null);

  const statements: StatementAnalysisOutput[] = [
    makeBaseStatement({
      statementId: 'T1',
      timestamp: '2026-11-01',
      originalText: 'Battery life was great on day one.',
      overallSentiment: 'Positive',
      aspects: [
        {
          id: 'a1',
          aspectTerm: 'battery',
          aspectCategory: 'Battery',
          isImplicit: false,
          opinionExpression: 'great',
          sentiment: 'Positive',
          startOffset: 0,
          endOffset: 7,
          evidencePhrase: 'Battery life was great',
        },
      ],
    }),
    makeBaseStatement({
      statementId: 'T2',
      timestamp: '2026-11-02',
      originalText: 'Battery held up well during travel.',
      overallSentiment: 'Positive',
      aspects: [
        {
          id: 'a2',
          aspectTerm: 'battery',
          aspectCategory: 'Battery',
          isImplicit: false,
          opinionExpression: 'held up well',
          sentiment: 'Positive',
          startOffset: 0,
          endOffset: 7,
          evidencePhrase: 'Battery held up well',
        },
      ],
    }),
    makeBaseStatement({
      statementId: 'T3',
      timestamp: '2026-11-10',
      originalText: 'Battery drains fast now.',
      overallSentiment: 'Negative',
      aspects: [
        {
          id: 'a3',
          aspectTerm: 'battery',
          aspectCategory: 'Battery',
          isImplicit: false,
          opinionExpression: 'drains fast',
          sentiment: 'Negative',
          startOffset: 0,
          endOffset: 7,
          evidencePhrase: 'Battery drains fast',
        },
      ],
    }),
    makeBaseStatement({
      statementId: 'T4',
      timestamp: '2026-11-15',
      originalText: 'Battery overheats and drains constantly.',
      overallSentiment: 'Negative',
      aspects: [
        {
          id: 'a4',
          aspectTerm: 'battery',
          aspectCategory: 'Battery',
          isImplicit: false,
          opinionExpression: 'overheats',
          sentiment: 'Negative',
          startOffset: 0,
          endOffset: 7,
          evidencePhrase: 'Battery overheats',
        },
      ],
    }),
    makeBaseStatement({
      statementId: 'T5',
      timestamp: '2026-11-15',
      originalText: 'Battery is terrible after update.',
      overallSentiment: 'Negative',
      aspects: [
        {
          id: 'a5',
          aspectTerm: 'battery',
          aspectCategory: 'Battery',
          isImplicit: false,
          opinionExpression: 'terrible',
          sentiment: 'Negative',
          startOffset: 0,
          endOffset: 7,
          evidencePhrase: 'Battery is terrible',
        },
      ],
    }),
    makeBaseStatement({
      statementId: 'T-BAD-DATE',
      timestamp: 'invalid-date-string',
      originalText: 'Missing valid date.',
      overallSentiment: 'Neutral',
    }),
  ];

  const report = runTemporalAnalysis({ statements, granularity: 'day' });
  assert.equal(report.totalRecordsInspected, 6);
  assert.equal(report.parsedTimestampCount, 5);
  assert.equal(report.missingTimestampCount, 1);
  assert.deepEqual(report.invalidTimestampExamples, ['invalid-date-string']);
  assert.equal(report.earliestDate, '2026-11-01');
  assert.equal(report.latestDate, '2026-11-15');
  assert.ok(report.emergingNegativeAspects.some((a) => a.aspectCategory === 'Battery'));
  assert.ok(report.recurringComplaints.some((c) => c.aspectCategory === 'Battery'));
});

test('comparativeService compares API vs local Clause-Scoped NB outputs cleanly', () => {
  const apiStatements: StatementAnalysisOutput[] = [
    makeBaseStatement({
      statementId: 'C1',
      originalText: 'The camera is crisp, but battery life is awful.',
      overallSentiment: 'Mixed',
      aspects: [
        {
          id: 'ca1',
          aspectTerm: 'camera',
          aspectCategory: 'Camera',
          isImplicit: false,
          opinionExpression: 'crisp',
          sentiment: 'Positive',
          startOffset: 4,
          endOffset: 10,
          evidencePhrase: 'camera is crisp',
          evidenceStrength: 'Strong',
        },
        {
          id: 'ca2',
          aspectTerm: 'battery',
          aspectCategory: 'Battery',
          isImplicit: false,
          opinionExpression: 'awful',
          sentiment: 'Negative',
          startOffset: 25,
          endOffset: 32,
          evidencePhrase: 'battery life is awful',
          evidenceStrength: 'Strong',
        },
      ],
    }),
  ];

  const localRows = runLocalDeterministicComparisonPass(apiStatements);
  assert.equal(localRows.length, 1);
  assert.equal(localRows[0].reliability?.confidenceCalibrationType, 'calibrated_softmax');

  const cmp = compareStatementGroups({
    mode: 'configs',
    leftLabel: 'Gemini API',
    rightLabel: 'Local Clause NB',
    leftStatements: apiStatements,
    rightStatements: localRows,
  });

  assert.equal(cmp.left.statementCount, 1);
  assert.equal(cmp.right.statementCount, 1);
  assert.ok(cmp.aspectComparison.length >= 1);
});

test('evaluationLab runs leak-free multi-config suite and adaptive feedback retraining without polluting history', async () => {
  const labReport = await runEvaluationLabSuite({
    datasetName: 'Deterministic Test Annotated Corpus',
    samples: ANNOTATED_ABSA_BENCHMARK_CORPUS,
    epochs: 20,
    includeGeminiEval: false,
  });

  assert.equal(labReport.totalSamples, 30);
  assert.equal(labReport.configs.length, 2);
  assert.ok(labReport.leakageCheckNote.includes('Zero-leakage check passed'));
  assert.equal(labReport.configs[0].aspectExtractionMetrics.available, false);
  assert.equal(labReport.configs[1].aspectExtractionMetrics.available, true);
  assert.equal(labReport.configs[1].aspectSentimentPairMetrics.available, true);

  // Save a synthetic feedback correction, verify analytics + adaptive retraining, then clean up
  const savedFb = historyDb.saveFeedback({
    analysisId: 'STMT-TEST',
    inputText: 'The battery backup is disappointing and drains rapidly.',
    predictedSentiment: 'Neutral',
    isCorrect: false,
    reportedIssue: 'Missed negative polarity',
    notes: 'Unit test correction',
    feedbackType: 'sentiment_correction',
    originalAspect: 'battery',
    correctedAspect: 'battery',
    correctedSentiment: 'Negative',
  });

  try {
    const analytics = computeFeedbackAnalytics();
    assert.ok(analytics.totalFeedback >= 1);
    assert.ok(analytics.sentimentDisagreementCount >= 1);

    const adaptive = runAdaptiveFeedbackEvaluation({
      datasetName: 'Adaptive Unit Test',
      baseSamples: ANNOTATED_ABSA_BENCHMARK_CORPUS.map(({ text, label }) => ({ text, label })),
      epochs: 20,
    });
    assert.ok(adaptive.correctionSamplesAdded >= 1);
    assert.ok(adaptive.leakageGuarantee.includes('Zero-leakage enforced'));
  } finally {
    historyDb.deleteFeedback(savedFb.id);
  }
});

test('trainAndEvaluateTfidfLogisticRegression trains on labeled split and rejects tiny datasets', () => {
  assert.throws(
    () =>
      trainAndEvaluateTfidfLogisticRegression({
        datasetName: 'Too Small',
        samples: [
          { text: 'Great camera', label: 'Positive' },
          { text: 'Bad battery', label: 'Negative' },
        ],
      }),
    /At least 10 valid labeled samples/
  );

  const samples = [
    { text: 'The camera quality is crisp and vibrant outdoors.', label: 'Positive' },
    { text: 'Fast charging and brilliant bright screen display.', label: 'Positive' },
    { text: 'Fresh delicious food with super attentive service.', label: 'Positive' },
    { text: 'Lightweight chassis and comfortable keyboard feel.', label: 'Positive' },
    { text: 'Clear explanation and helpful detailed guidance.', label: 'Positive' },
    { text: 'Battery drains quickly and heats up constantly.', label: 'Negative' },
    { text: 'Slow kitchen service and cold overpriced meals.', label: 'Negative' },
    { text: 'Screen glare and broken Wi-Fi after update.', label: 'Negative' },
    { text: 'Mushy keyboard keys and distorted speakers.', label: 'Negative' },
    { text: 'Rude support staff ignored my ticket for days.', label: 'Negative' },
    { text: 'The meeting starts at 10 AM in room B.', label: 'Neutral' },
    { text: 'Package arrived on Tuesday in brown cardboard.', label: 'Neutral' },
    { text: 'Available in silver with 256 GB storage.', label: 'Neutral' },
    { text: 'Store hours run from nine to six weekdays.', label: 'Neutral' },
    { text: 'This laptop weighs 1.3 kg with USB-C.', label: 'Neutral' },
  ];

  const record = trainAndEvaluateTfidfLogisticRegression({
    datasetName: 'Unit Test Sentiment Split',
    samples,
    epochs: 30,
  });

  assert.equal(record.datasetSize, 15);
  assert.equal(record.trainSize + record.testSize, 15);
  assert.ok(record.testSize >= 3);
  assert.ok(record.lossHistory.length >= 2);
  assert.ok(
    record.lossHistory[record.lossHistory.length - 1].trainLoss <=
      record.lossHistory[0].trainLoss
  );

  const matrixSum = record.confusionMatrix
    .flat()
    .reduce((acc, v) => acc + v, 0);
  assert.equal(matrixSum, record.testSize);
});

test('computeBatchAggregations summarizes sentiment, sarcasm, negation, and aspects accurately', () => {
  const sampleOutputs: StatementAnalysisOutput[] = [
    makeBaseStatement({
      analysisId: 'T1',
      statementId: 'S1',
      originalText: 'Lightweight laptop, poor battery.',
      overallSentiment: 'Mixed',
      commentTypes: ['Product Review', 'Complaint'],
      aspects: [
        {
          id: 'A1',
          aspectTerm: 'laptop',
          aspectCategory: 'Build / Portability',
          isImplicit: false,
          opinionExpression: 'Lightweight',
          sentiment: 'Positive',
          startOffset: 0,
          endOffset: 11,
        },
        {
          id: 'A2',
          aspectTerm: 'battery',
          aspectCategory: 'Battery',
          isImplicit: false,
          opinionExpression: 'poor',
          sentiment: 'Negative',
          startOffset: 20,
          endOffset: 27,
        },
      ],
    }),
    makeBaseStatement({
      analysisId: 'T2',
      statementId: 'S2',
      originalText: 'Wow, not bad at all.',
      overallSentiment: 'Positive',
      uncertaintyLevel: 'Moderate',
      languageAnalysis: {
        detectedLanguage: 'English',
        sarcasmOrIrony: 'Detected',
        sarcasmNote: 'Playful understatement.',
        containsNegation: true,
        containsDoubleNegative: false,
        negationNote: 'Negation ("not bad") yields positive sentiment.',
        figurativeOrImplicitNote: 'Litotes',
        confidenceScore: null,
        confidenceStatus: 'Confidence not calibrated (API LLM)',
      },
    }),
  ];

  const agg = computeBatchAggregations(sampleOutputs);
  assert.equal(agg.totalStatementsAnalyzed, 2);
  assert.equal(agg.totalAspectsExtracted, 2);
  assert.equal(agg.sentimentCounts.Mixed, 1);
  assert.equal(agg.sentimentCounts.Positive, 1);
  assert.equal(agg.sarcasmDetectedCount, 1);
  assert.equal(agg.negationCount, 1);
  assert.equal(agg.mostPositiveAspects[0].aspectCategory, 'Build / Portability');
  assert.equal(agg.mostNegativeAspects[0].aspectCategory, 'Battery');
});

test('historyDb persists, queries, and deletes statement analyses cleanly', () => {
  const testId = `TEST-STMT-${Date.now()}`;
  const sample = makeBaseStatement({
    analysisId: testId,
    statementId: testId,
    originalText: 'Unique unit test verification sentence for AspectIQ SQLite repository.',
    overallSentiment: 'Neutral',
    commentTypes: ['Factual Statement'],
  });

  historyDb.saveStatementAnalysis(testId, sample);

  const list = historyDb.listHistory({ search: 'Unique unit test verification' });
  assert.ok(list.some((item) => item.id === testId));

  const payload = historyDb.getHistoryPayload(testId);
  assert.ok(payload !== null);
  assert.equal(payload.sourceType, 'statement');

  const deleted = historyDb.deleteHistory(testId);
  assert.equal(deleted, true);

  const afterDelete = historyDb.getHistoryPayload(testId);
  assert.equal(afterDelete, null);
});

test('three-layer navigation parser maps welcome, workspace, and all 10 module paths cleanly', () => {
  assert.deepEqual(parseRouteFromLocation('/'), {
    layer: 'welcome',
    section: DashboardSection.Workbench,
  });
  assert.deepEqual(parseRouteFromLocation('/workspace'), {
    layer: 'workspace',
    section: DashboardSection.Workbench,
  });
  assert.deepEqual(parseRouteFromLocation('/workspace/'), {
    layer: 'workspace',
    section: DashboardSection.Workbench,
  });

  assert.equal(Object.keys(MODULE_PATHS).length, 10);
  for (const [section, path] of Object.entries(MODULE_PATHS) as Array<[DashboardSection, string]>) {
    const parsed = parseRouteFromLocation(path);
    assert.deepEqual(parsed, { layer: 'module', section });
    assert.equal(getPathForRoute(parsed), path);
    assert.deepEqual(parseRouteFromLocation(`${path}/`), { layer: 'module', section });
  }

  assert.deepEqual(parseRouteFromLocation('/workspace/analytics-insights'), {
    layer: 'module',
    section: DashboardSection.TemporalIntelligence,
  });
  assert.deepEqual(parseRouteFromLocation('/workspace/evaluation-lab'), {
    layer: 'module',
    section: DashboardSection.Benchmarks,
  });

  assert.equal(
    getPathForRoute({ layer: 'welcome', section: DashboardSection.TemporalIntelligence }),
    '/'
  );
  assert.equal(
    getPathForRoute({ layer: 'workspace', section: DashboardSection.TemporalIntelligence }),
    '/workspace'
  );
  assert.deepEqual(parseRouteFromLocation('/nonexistent/route'), {
    layer: 'welcome',
    section: DashboardSection.Workbench,
  });
});

test('Gemini environment configuration, placeholder guards, error classification, and SQLite health check behave safely', () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevModel = process.env.GEMINI_MODEL;

  try {
    delete process.env.GEMINI_MODEL;
    assert.equal(getConfiguredGeminiModel(), DEFAULT_GEMINI_MODEL);

    process.env.GEMINI_MODEL = '  gemini-3.1-flash-lite  ';
    assert.equal(getConfiguredGeminiModel(), 'gemini-3.1-flash-lite');
    assert.equal(defaultStatementProvider.providerName, 'Google Gemini API (gemini-3.1-flash-lite)');

    process.env.GEMINI_MODEL = 'MY_GEMINI_API_KEY';
    assert.equal(getConfiguredGeminiModel(), DEFAULT_GEMINI_MODEL);

    delete process.env.GEMINI_API_KEY;
    assert.equal(defaultStatementProvider.isAvailable(), false);
    assert.throws(() => defaultStatementProvider.getClient(), /GEMINI_API_KEY/);

    process.env.GEMINI_API_KEY = '   ';
    assert.equal(defaultStatementProvider.isAvailable(), false);

    process.env.GEMINI_API_KEY = 'MY_GEMINI_API_KEY';
    assert.equal(defaultStatementProvider.isAvailable(), false);

    process.env.GEMINI_API_KEY = 'YOUR_GEMINI_API_KEY';
    assert.equal(defaultStatementProvider.isAvailable(), false);
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;

    if (prevModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = prevModel;
  }

  const missing = classifyGeminiError(new Error('GEMINI_API_KEY are not configured'));
  assert.equal(missing.statusCode, 503);
  assert.equal(missing.errorCode, 'API_KEY_MISSING');

  const invalid = classifyGeminiError(new Error('400 API_KEY_INVALID: API key not valid'));
  assert.equal(invalid.statusCode, 401);
  assert.equal(invalid.errorCode, 'API_KEY_INVALID');

  const denied = classifyGeminiError(new Error('403 PERMISSION_DENIED'));
  assert.equal(denied.statusCode, 401);
  assert.equal(denied.errorCode, 'API_KEY_INVALID');

  const dbHealth = historyDb.checkConnection();
  assert.equal(dbHealth.connected, true);
  assert.equal(dbHealth.status, 'connected');
});

