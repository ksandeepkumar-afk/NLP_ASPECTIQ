import assert from 'node:assert/strict';
import test from 'node:test';
import {
  enrichAspectsAndReliability,
  extractStatementContextualMarkers,
} from '../nlp/explainabilityEngine.ts';
import { parseStrictTimestamp, runTemporalAnalysis } from '../nlp/temporalEngine.ts';
import { computeBatchAggregations } from '../routes/absaRoutes.ts';
import { buildCsvDatasetPreview } from '../../src/services/csvParser.ts';
import { inspectTimestampValue, normalizeTimestampIso } from '../../src/utils/timestamp.ts';
import {
  classifyGeminiError,
  DEFAULT_GEMINI_MODEL,
  defaultStatementProvider,
  getConfiguredGeminiModel,
} from '../services/geminiNlpProvider.ts';
import type { StatementAnalysisOutput } from '../services/inferenceProvider.ts';
import { historyDb } from '../storage/database.ts';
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

test('temporalEngine strictly parses common date formats, distinguishes valid/missing/invalid dates, supports weekly/monthly aggregation, filters, and period comparisons', () => {
  assert.ok(parseStrictTimestamp('2026-11-18') instanceof Date);
  assert.equal(normalizeTimestampIso('2026-11-18'), '2026-11-18T00:00:00.000Z');
  assert.equal(normalizeTimestampIso('10/13/2026'), '2026-10-13T00:00:00.000Z');
  assert.equal(normalizeTimestampIso('18/10/2026'), '2026-10-18T00:00:00.000Z');
  assert.equal(normalizeTimestampIso('Oct 24, 2026'), '2026-10-24T00:00:00.000Z');
  assert.equal(normalizeTimestampIso('20261030'), '2026-10-30T00:00:00.000Z');
  assert.equal(normalizeTimestampIso('2026-10-08T14:20:00Z'), '2026-10-08T14:20:00.000Z');

  // Strict calendar & placeholder rejection (no date rollover or fabrication)
  assert.equal(parseStrictTimestamp('2026-02-30'), null);
  assert.equal(parseStrictTimestamp('2025-02-29'), null);
  assert.equal(parseStrictTimestamp('2026-04-31'), null);
  assert.equal(parseStrictTimestamp('not-a-date'), null);
  assert.equal(parseStrictTimestamp('12345'), null);
  assert.equal(parseStrictTimestamp('N/A'), null);
  assert.equal(inspectTimestampValue(null).ok, false);
  const emptyTs = inspectTimestampValue('');
  assert.equal(emptyTs.ok, false);
  if (!emptyTs.ok) assert.equal(emptyTs.status, 'missing');
  const invalidTs = inspectTimestampValue('2026-02-30');
  assert.equal(invalidTs.ok, false);
  if (!invalidTs.ok) assert.equal(invalidTs.status, 'invalid');

  const statements: StatementAnalysisOutput[] = [
    makeBaseStatement({
      statementId: 'T1',
      timestamp: '2026-10-05',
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
      timestamp: '10/14/2026',
      originalText: 'Battery held up well during travel and camera was crisp.',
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
        {
          id: 'a2b',
          aspectTerm: 'camera',
          aspectCategory: 'Camera',
          isImplicit: false,
          opinionExpression: 'crisp',
          sentiment: 'Positive',
          startOffset: 40,
          endOffset: 46,
          evidencePhrase: 'camera was crisp',
        },
      ],
    }),
    makeBaseStatement({
      statementId: 'T3',
      timestamp: '2026-11-03',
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
      timestamp: '15/11/2026',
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
      timestamp: 'Nov 16, 2026',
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
      timestamp: '2026-02-30',
      originalText: 'Invalid calendar date.',
      overallSentiment: 'Neutral',
    }),
    makeBaseStatement({
      statementId: 'T-MISSING-DATE',
      timestamp: null,
      originalText: 'Untimestamped record.',
      overallSentiment: 'Neutral',
    }),
  ];

  // Weekly aggregation
  const weeklyReport = runTemporalAnalysis({
    statements,
    batchContext: [
      {
        batchId: 'B-UNTIMESTAMPED',
        datasetName: 'Legacy Batch',
        analyzedAt: '2026-12-01T10:00:00.000Z',
        statements: [statements[6]],
      },
    ],
    granularity: 'week',
  });
  assert.equal(weeklyReport.totalRecordsInspected, 7);
  assert.equal(weeklyReport.validTimestampCount, 5);
  assert.equal(weeklyReport.parsedTimestampCount, 5);
  assert.equal(weeklyReport.missingTimestampCount, 1);
  assert.equal(weeklyReport.invalidTimestampCount, 1);
  assert.deepEqual(weeklyReport.invalidTimestampExamples, ['2026-02-30']);
  assert.equal(weeklyReport.invalidTimestampDetails[0].statementId, 'T-BAD-DATE');
  assert.equal(weeklyReport.earliestDate, '2026-10-05');
  assert.equal(weeklyReport.latestDate, '2026-11-16');
  assert.ok(weeklyReport.buckets.length >= 4);
  assert.ok(weeklyReport.emergingNegativeAspects.some((a) => a.aspectCategory === 'Battery'));
  assert.ok(weeklyReport.recurringComplaints.some((c) => c.aspectCategory === 'Battery'));
  assert.ok(weeklyReport.periodSummary !== null);
  assert.ok(weeklyReport.periodSummary!.negativeDeltaPct > 0);
  assert.ok(weeklyReport.topAspectsSeries.some((s) => s.aspectCategory === 'Battery'));
  assert.equal(weeklyReport.batchLevelFallback.batchesWithoutIndividualTimestamps.length, 1);
  assert.ok(weeklyReport.batchLevelFallback.limitationNote);

  // Monthly aggregation
  const monthlyReport = runTemporalAnalysis({ statements, granularity: 'month' });
  assert.deepEqual(
    monthlyReport.buckets.map((b) => b.periodKey),
    ['2026-10', '2026-11']
  );

  // Aspect & sentiment filtering
  const cameraOnly = runTemporalAnalysis({
    statements,
    granularity: 'month',
    aspectFilter: 'Camera',
  });
  assert.equal(cameraOnly.parsedTimestampCount, 1);
  assert.equal(cameraOnly.aspectShifts.length, 1);
  assert.equal(cameraOnly.aspectShifts[0].aspectCategory, 'Camera');

  const negOnly = runTemporalAnalysis({
    statements,
    granularity: 'month',
    sentimentFilter: 'Negative',
  });
  assert.equal(negOnly.parsedTimestampCount, 3);
  assert.equal(negOnly.filteredOutByCriteriaCount, 2);

  // CSV preview validation distinguishes valid/missing/invalid dates without breaking untimestamped CSVs
  const preview = buildCsvDatasetPreview(
    {
      fileName: 'mixed-dates.csv',
      fileSizeBytes: 512,
      headers: ['statement_id', 'timestamp', 'text'],
      rawRows: [
        ['R1', '10/13/2026', 'Valid US date statement.'],
        ['R2', '2026-02-30', 'Invalid calendar date statement.'],
        ['R3', '', 'Missing date statement.'],
      ],
      autoDetectedColumn: 'text',
      selectedColumn: 'text',
      idColumn: 'statement_id',
      speakerColumn: null,
      timestampColumn: 'timestamp',
      entityColumn: null,
      fatalError: null,
    },
    'text',
    null,
    'timestamp',
    null
  );
  assert.equal(preview.validTimestampRows, 1);
  assert.equal(preview.invalidTimestampRows, 1);
  assert.equal(preview.missingTimestampRows, 1);
  assert.equal(preview.rows[0].timestamp, '2026-10-13T00:00:00.000Z');
  assert.equal(preview.timestampErrors.length, 1);
  assert.equal(preview.timestampErrors[0].rawTimestamp, '2026-02-30');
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

test('three-layer navigation parser maps welcome, workspace, and all 6 retained module paths cleanly', () => {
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

  assert.equal(Object.keys(MODULE_PATHS).length, 6);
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
  for (const removed of [
    '/workspace/comparative-intelligence',
    '/workspace/explainability-explorer',
    '/workspace/model-comparison',
    '/workspace/evaluation-lab',
    '/workspace/diagnostics',
  ]) {
    assert.deepEqual(parseRouteFromLocation(removed), {
      layer: 'welcome',
      section: DashboardSection.Workbench,
    });
  }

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

