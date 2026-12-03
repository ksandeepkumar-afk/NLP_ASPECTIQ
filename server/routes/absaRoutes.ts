import { Router } from 'express';
import {
  computeFeedbackAnalytics,
  runAdaptiveFeedbackEvaluation,
  runEvaluationLabSuite,
} from '../evaluation/evaluationLab.ts';
import {
  trainAndEvaluateTfidfLogisticRegression,
  type LabeledSample,
} from '../models/tfidfLogisticRegression.ts';
import { runTemporalAnalysis, type TemporalGranularity } from '../nlp/temporalEngine.ts';
import {
  compareStatementGroups,
  runLocalDeterministicComparisonPass,
} from '../services/comparativeService.ts';
import { analyzeConversationMessages } from '../services/conversationService.ts';
import { classifyGeminiError, defaultStatementProvider } from '../services/geminiNlpProvider.ts';
import type {
  BatchRowError,
  BatchStatementInput,
  ConversationMessageInput,
  OverallSentiment,
  StatementAnalysisOutput,
} from '../services/inferenceProvider.ts';
import {
  curateAspectCluster,
  discoverAspectClusters,
  runSemanticSearch,
  runTopicClustering,
  type DiscoveryExpressionInput,
} from '../services/semanticService.ts';
import { historyDb } from '../storage/database.ts';

const MIN_STATEMENT_LENGTH = 2;
const MAX_STATEMENT_LENGTH = 4000;
const MAX_BATCH_ROWS = 500;
const MAX_CHUNK_ROWS = 20;
const MAX_CONVERSATION_MESSAGES = 120;

export function computeBatchAggregations(results: StatementAnalysisOutput[]) {
  const sentimentCounts: Record<OverallSentiment, number> = {
    Positive: 0,
    Negative: 0,
    Neutral: 0,
    Mixed: 0,
  };

  const commentTypeCounts = new Map<string, number>();
  const toneCounts = new Map<string, number>();
  const emotionCounts = new Map<string, number>();
  const intentCounts = new Map<string, number>();
  const aspectMap = new Map<
    string,
    {
      aspectCategory: string;
      positiveCount: number;
      negativeCount: number;
      neutralCount: number;
      totalMentions: number;
    }
  >();

  let totalAspectsExtracted = 0;
  let sarcasmDetectedCount = 0;
  let negationCount = 0;

  for (const stmt of results) {
    sentimentCounts[stmt.overallSentiment] += 1;

    if (stmt.languageAnalysis.sarcasmOrIrony === 'Detected') {
      sarcasmDetectedCount += 1;
    }
    if (stmt.languageAnalysis.containsNegation) {
      negationCount += 1;
    }

    for (const cType of stmt.commentTypes) {
      commentTypeCounts.set(cType, (commentTypeCounts.get(cType) ?? 0) + 1);
    }

    toneCounts.set(stmt.tone, (toneCounts.get(stmt.tone) ?? 0) + 1);
    emotionCounts.set(stmt.emotion, (emotionCounts.get(stmt.emotion) ?? 0) + 1);
    intentCounts.set(
      stmt.communicationIntent,
      (intentCounts.get(stmt.communicationIntent) ?? 0) + 1
    );

    for (const asp of stmt.aspects) {
      totalAspectsExtracted += 1;
      const entry = aspectMap.get(asp.aspectCategory) ?? {
        aspectCategory: asp.aspectCategory,
        positiveCount: 0,
        negativeCount: 0,
        neutralCount: 0,
        totalMentions: 0,
      };
      if (asp.sentiment === 'Positive') entry.positiveCount += 1;
      if (asp.sentiment === 'Negative') entry.negativeCount += 1;
      if (asp.sentiment === 'Neutral') entry.neutralCount += 1;
      entry.totalMentions += 1;
      aspectMap.set(asp.aspectCategory, entry);
    }
  }

  const sortMapDesc = (m: Map<string, number>) =>
    Array.from(m.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);

  const aspectSummary = Array.from(aspectMap.values()).sort(
    (a, b) => b.totalMentions - a.totalMentions
  );

  const mostPositiveAspects = aspectSummary
    .filter((a) => a.positiveCount > 0)
    .sort((a, b) => b.positiveCount - a.positiveCount)
    .slice(0, 6);

  const mostNegativeAspects = aspectSummary
    .filter((a) => a.negativeCount > 0)
    .sort((a, b) => b.negativeCount - a.negativeCount)
    .slice(0, 6);

  return {
    totalStatementsAnalyzed: results.length,
    totalAspectsExtracted,
    sentimentCounts,
    sarcasmDetectedCount,
    negationCount,
    commentTypeSummary: sortMapDesc(commentTypeCounts),
    toneSummary: sortMapDesc(toneCounts),
    emotionSummary: sortMapDesc(emotionCounts),
    intentSummary: sortMapDesc(intentCounts),
    aspectSummary,
    mostPositiveAspects,
    mostNegativeAspects,
  };
}

export function createAbsaRouter(): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const inferenceReady = defaultStatementProvider.isAvailable();
    const dbHealth = historyDb.checkConnection();
    res.json({
      status: dbHealth.connected ? 'ok' : 'degraded',
      serverReady: true,
      geminiCredentialsConfigured: inferenceReady,
      inferenceReady,
      embeddingsReady: inferenceReady,
      providerName: defaultStatementProvider.providerName,
      modelName: defaultStatementProvider.getModelName(),
      embeddingModel: 'gemini-embedding-2',
      isApiBased: defaultStatementProvider.isApiBased,
      databaseConnected: dbHealth.connected,
      databaseStatus: dbHealth.status,
      storageEngine: 'SQLite (node:sqlite)',
      privacyNotice:
        'Text submitted for analysis is processed server-side via the configured external Gemini API provider. Do not submit sensitive secrets.',
    });
  });

  // Single Statement Analysis (persists automatically to History)
  router.post('/analyze', async (req, res) => {
    const body = (req.body ?? {}) as { text?: unknown };
    if (typeof body.text !== 'string') {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Request must include a string field "text".',
      });
      return;
    }

    const trimmed = body.text.trim();
    if (trimmed.length < MIN_STATEMENT_LENGTH) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: `Statement must be at least ${MIN_STATEMENT_LENGTH} characters long.`,
      });
      return;
    }
    if (trimmed.length > MAX_STATEMENT_LENGTH) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: `Statement must not exceed ${MAX_STATEMENT_LENGTH} characters.`,
      });
      return;
    }

    if (!defaultStatementProvider.isAvailable()) {
      res.status(503).json({
        ok: false,
        errorCode: 'API_KEY_MISSING',
        errorMessage:
          'Server NLP inference credentials (GEMINI_API_KEY) are missing. Configure GEMINI_API_KEY in Google AI Studio Settings > Secrets or your local .env file.',
      });
      return;
    }

    try {
      const startedAt = performance.now();
      const analysisId = `ANL-${Date.now()}`;
      const rawResult = await defaultStatementProvider.analyzeStatement('STMT-1', trimmed);
      const processingTimeMs = Number((performance.now() - startedAt).toFixed(2));
      const result: StatementAnalysisOutput = { ...rawResult, analysisId };

      historyDb.saveStatementAnalysis(analysisId, result);

      res.json({
        ok: true,
        analysisId,
        providerName: defaultStatementProvider.providerName,
        isApiBased: defaultStatementProvider.isApiBased,
        processingTimeMs,
        result,
      });
    } catch (error) {
      const classified = classifyGeminiError(error);
      res.status(classified.statusCode).json({
        ok: false,
        errorCode: classified.errorCode,
        errorMessage: classified.message,
      });
    }
  });

  // Progressive Batch Chunk Processing (allows client progress bar + per-row error reporting)
  router.post('/analyze/batch/chunk', async (req, res) => {
    const body = (req.body ?? {}) as { rows?: unknown };
    if (!Array.isArray(body.rows) || body.rows.length === 0) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Chunk request must include a non-empty "rows" array.',
      });
      return;
    }
    if (body.rows.length > MAX_CHUNK_ROWS) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: `Chunk size must not exceed ${MAX_CHUNK_ROWS} rows.`,
      });
      return;
    }
    if (!defaultStatementProvider.isAvailable()) {
      res.status(503).json({
        ok: false,
        errorCode: 'API_KEY_MISSING',
        errorMessage: 'Server NLP inference credentials (GEMINI_API_KEY) are missing.',
      });
      return;
    }

    const validInputs: BatchStatementInput[] = [];
    const failedRows: BatchRowError[] = [];

    for (let i = 0; i < body.rows.length; i += 1) {
      const raw = (body.rows[i] ?? {}) as {
        statementId?: unknown;
        text?: unknown;
        speaker?: unknown;
        timestamp?: unknown;
        entity?: unknown;
      };
      const statementId =
        typeof raw.statementId === 'string' && raw.statementId.trim()
          ? raw.statementId.trim()
          : `ROW-${i + 1}`;
      const text = typeof raw.text === 'string' ? raw.text.trim() : '';

      if (text.length < MIN_STATEMENT_LENGTH || text.length > MAX_STATEMENT_LENGTH) {
        failedRows.push({
          statementId,
          text,
          error: `Length must be between ${MIN_STATEMENT_LENGTH} and ${MAX_STATEMENT_LENGTH} characters.`,
        });
      } else {
        validInputs.push({
          statementId,
          text,
          speaker: typeof raw.speaker === 'string' && raw.speaker.trim() ? raw.speaker.trim() : null,
          timestamp:
            typeof raw.timestamp === 'string' && raw.timestamp.trim()
              ? raw.timestamp.trim()
              : null,
          entity: typeof raw.entity === 'string' && raw.entity.trim() ? raw.entity.trim() : null,
        });
      }
    }

    if (validInputs.length === 0) {
      res.json({ ok: true, results: [], failedRows });
      return;
    }

    try {
      const results = await defaultStatementProvider.analyzeBatch(validInputs);
      res.json({ ok: true, results, failedRows });
    } catch (error) {
      const classified = classifyGeminiError(error);
      // Record chunk-level failure per row so batch run can still produce an error report
      const chunkFailures: BatchRowError[] = validInputs.map((item) => ({
        statementId: item.statementId,
        text: item.text,
        error: classified.message,
      }));
      res.status(classified.statusCode).json({
        ok: false,
        errorCode: classified.errorCode,
        errorMessage: classified.message,
        results: [],
        failedRows: [...failedRows, ...chunkFailures],
      });
    }
  });

  // Finalize progressive batch run: computes aggregations and persists to SQLite
  router.post('/analyze/batch/finalize', (req, res) => {
    const body = (req.body ?? {}) as {
      datasetName?: unknown;
      inputMethod?: unknown;
      totalSubmitted?: unknown;
      processingTimeMs?: unknown;
      results?: unknown;
      failedRows?: unknown;
    };

    if (!Array.isArray(body.results)) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Finalize request must include "results" array.',
      });
      return;
    }

    const results = body.results as StatementAnalysisOutput[];
    const failedRows = Array.isArray(body.failedRows) ? (body.failedRows as BatchRowError[]) : [];
    const aggregations = computeBatchAggregations(results);
    const datasetName =
      typeof body.datasetName === 'string' && body.datasetName.trim()
        ? body.datasetName.trim()
        : 'Statement Batch';
    const inputMethod =
      body.inputMethod === 'csv_upload' || body.inputMethod === 'manual_batch'
        ? body.inputMethod
        : 'manual_batch';

    const batchRecord = {
      ok: true,
      datasetId: `BATCH-${Date.now()}`,
      datasetName,
      inputMethod,
      providerName: defaultStatementProvider.providerName,
      isApiBased: defaultStatementProvider.isApiBased,
      analyzedAt: new Date().toISOString(),
      totalSubmitted:
        typeof body.totalSubmitted === 'number'
          ? body.totalSubmitted
          : results.length + failedRows.length,
      failedCount: failedRows.length,
      failedRows,
      skippedCount: failedRows.length,
      processingTimeMs: typeof body.processingTimeMs === 'number' ? body.processingTimeMs : 0,
      ...aggregations,
      results,
    };

    historyDb.saveBatchRun(batchRecord);
    res.json(batchRecord);
  });

  // Single-call Batch Endpoint (kept for direct API clients & validation suite)
  router.post('/analyze/batch', async (req, res) => {
    const body = (req.body ?? {}) as {
      datasetName?: unknown;
      inputMethod?: unknown;
      rows?: unknown;
    };
    if (!Array.isArray(body.rows) || body.rows.length === 0) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Batch request must include a non-empty "rows" array.',
      });
      return;
    }

    if (body.rows.length > MAX_BATCH_ROWS) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: `Batch size exceeds maximum limit of ${MAX_BATCH_ROWS} statements per request.`,
      });
      return;
    }

    if (!defaultStatementProvider.isAvailable()) {
      res.status(503).json({
        ok: false,
        errorCode: 'API_KEY_MISSING',
        errorMessage: 'Server NLP inference credentials (GEMINI_API_KEY) are missing.',
      });
      return;
    }

    const validInputs: BatchStatementInput[] = [];
    const failedRows: BatchRowError[] = [];

    for (let i = 0; i < body.rows.length; i += 1) {
      const raw = (body.rows[i] ?? {}) as {
        statementId?: unknown;
        text?: unknown;
        speaker?: unknown;
        timestamp?: unknown;
        entity?: unknown;
      };
      const statementId =
        typeof raw.statementId === 'string' && raw.statementId.trim()
          ? raw.statementId.trim()
          : `STMT-${String(i + 1).padStart(3, '0')}`;
      const text = typeof raw.text === 'string' ? raw.text.trim() : '';

      if (text.length < MIN_STATEMENT_LENGTH) {
        failedRows.push({
          statementId,
          text,
          error: `Shorter than ${MIN_STATEMENT_LENGTH} characters.`,
        });
      } else if (text.length > MAX_STATEMENT_LENGTH) {
        failedRows.push({
          statementId,
          text,
          error: `Exceeds ${MAX_STATEMENT_LENGTH} characters.`,
        });
      } else {
        validInputs.push({
          statementId,
          text,
          speaker: typeof raw.speaker === 'string' && raw.speaker.trim() ? raw.speaker.trim() : null,
          timestamp:
            typeof raw.timestamp === 'string' && raw.timestamp.trim()
              ? raw.timestamp.trim()
              : null,
          entity: typeof raw.entity === 'string' && raw.entity.trim() ? raw.entity.trim() : null,
        });
      }
    }

    if (validInputs.length === 0) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'No valid statements remain after validation.',
      });
      return;
    }

    const datasetName =
      typeof body.datasetName === 'string' && body.datasetName.trim()
        ? body.datasetName.trim()
        : 'Statement Batch';
    const inputMethod =
      body.inputMethod === 'csv_upload' || body.inputMethod === 'manual_batch'
        ? body.inputMethod
        : 'manual_batch';

    try {
      const startedAt = performance.now();
      const analyzedResults = await defaultStatementProvider.analyzeBatch(validInputs);
      const processingTimeMs = Number((performance.now() - startedAt).toFixed(2));
      const aggregations = computeBatchAggregations(analyzedResults);

      const batchRecord = {
        ok: true,
        datasetId: `BATCH-${Date.now()}`,
        datasetName,
        inputMethod,
        providerName: defaultStatementProvider.providerName,
        isApiBased: defaultStatementProvider.isApiBased,
        analyzedAt: new Date().toISOString(),
        totalSubmitted: body.rows.length,
        failedCount: failedRows.length,
        failedRows,
        skippedCount: failedRows.length,
        processingTimeMs,
        ...aggregations,
        results: analyzedResults,
      };

      historyDb.saveBatchRun(batchRecord);
      res.json(batchRecord);
    } catch (error) {
      const classified = classifyGeminiError(error);
      res.status(classified.statusCode).json({
        ok: false,
        errorCode: classified.errorCode,
        errorMessage: classified.message,
      });
    }
  });

  // Conversation Analyzer
  router.post('/conversation/analyze', async (req, res) => {
    const body = (req.body ?? {}) as { title?: unknown; messages?: unknown };
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Conversation request must include a non-empty "messages" array.',
      });
      return;
    }

    if (body.messages.length > MAX_CONVERSATION_MESSAGES) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: `Conversation length must not exceed ${MAX_CONVERSATION_MESSAGES} messages.`,
      });
      return;
    }

    if (!defaultStatementProvider.isAvailable()) {
      res.status(503).json({
        ok: false,
        errorCode: 'API_KEY_MISSING',
        errorMessage: 'Server NLP inference credentials (GEMINI_API_KEY) are missing.',
      });
      return;
    }

    const cleaned: ConversationMessageInput[] = [];
    for (let i = 0; i < body.messages.length; i += 1) {
      const m = (body.messages[i] ?? {}) as {
        messageId?: unknown;
        speaker?: unknown;
        timestamp?: unknown;
        text?: unknown;
      };
      const text = typeof m.text === 'string' ? m.text.trim() : '';
      if (text.length < MIN_STATEMENT_LENGTH) continue;
      cleaned.push({
        messageId:
          typeof m.messageId === 'string' && m.messageId.trim()
            ? m.messageId.trim()
            : `MSG-${String(i + 1).padStart(3, '0')}`,
        speaker: typeof m.speaker === 'string' && m.speaker.trim() ? m.speaker.trim() : null,
        timestamp:
          typeof m.timestamp === 'string' && m.timestamp.trim() ? m.timestamp.trim() : null,
        text: text.slice(0, MAX_STATEMENT_LENGTH),
      });
    }

    if (cleaned.length < 2) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Provide at least 2 valid messages to analyze a conversation.',
      });
      return;
    }

    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim()
        : `Conversation (${cleaned.length} messages)`;

    try {
      const result = await analyzeConversationMessages({ title, messages: cleaned });
      historyDb.saveConversationRun(result);
      res.json({ ok: true, conversation: result });
    } catch (error) {
      const classified = classifyGeminiError(error);
      res.status(classified.statusCode).json({
        ok: false,
        errorCode: classified.errorCode,
        errorMessage: classified.message,
      });
    }
  });

  // Semantic Search (gemini-embedding-2)
  router.post('/semantic/search', async (req, res) => {
    const body = (req.body ?? {}) as {
      query?: unknown;
      documents?: unknown;
      topK?: unknown;
    };
    if (typeof body.query !== 'string' || body.query.trim().length < 2) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Semantic search requires a query of at least 2 characters.',
      });
      return;
    }
    if (!Array.isArray(body.documents) || body.documents.length === 0) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Provide analyzed statements to search across.',
      });
      return;
    }
    if (!defaultStatementProvider.isAvailable()) {
      res.status(503).json({
        ok: false,
        errorCode: 'API_KEY_MISSING',
        errorMessage: 'Server embedding credentials (GEMINI_API_KEY) are missing.',
      });
      return;
    }

    try {
      const docs = (body.documents as Array<{
        statementId?: string;
        text?: string;
        overallSentiment?: OverallSentiment;
      }>)
        .filter((d) => typeof d.text === 'string' && d.text.trim().length > 0)
        .map((d, idx) => ({
          statementId: d.statementId ?? `DOC-${idx + 1}`,
          text: d.text!.trim(),
          overallSentiment: d.overallSentiment ?? 'Neutral',
        }));

      const result = await runSemanticSearch({
        query: body.query.trim(),
        documents: docs,
        topK: typeof body.topK === 'number' ? body.topK : 10,
      });
      res.json({ ok: true, ...result });
    } catch (error) {
      const classified = classifyGeminiError(error);
      res.status(classified.statusCode).json({
        ok: false,
        errorCode: classified.errorCode,
        errorMessage: classified.message,
      });
    }
  });

  // Topic Discovery Clustering
  router.post('/semantic/topics', async (req, res) => {
    const body = (req.body ?? {}) as { documents?: unknown };
    if (!Array.isArray(body.documents) || body.documents.length < 3) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Topic clustering requires at least 3 analyzed statements.',
      });
      return;
    }
    if (!defaultStatementProvider.isAvailable()) {
      res.status(503).json({
        ok: false,
        errorCode: 'API_KEY_MISSING',
        errorMessage: 'Server embedding credentials (GEMINI_API_KEY) are missing.',
      });
      return;
    }

    try {
      const docs = (body.documents as Array<{
        statementId?: string;
        text?: string;
        overallSentiment?: OverallSentiment;
      }>)
        .filter((d) => typeof d.text === 'string' && d.text.trim().length > 0)
        .map((d, idx) => ({
          statementId: d.statementId ?? `DOC-${idx + 1}`,
          text: d.text!.trim(),
          overallSentiment: d.overallSentiment ?? 'Neutral',
        }));

      const result = await runTopicClustering({ documents: docs });
      res.json({ ok: true, ...result });
    } catch (error) {
      const classified = classifyGeminiError(error);
      res.status(classified.statusCode).json({
        ok: false,
        errorCode: classified.errorCode,
        errorMessage: classified.message,
      });
    }
  });

  // Analysis History & Persistence
  router.get('/history', (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const sentiment = typeof req.query.sentiment === 'string' ? req.query.sentiment : 'All';
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    const records = historyDb.listHistory({ search, sentiment, date });
    res.json({ ok: true, storageEngine: 'SQLite (node:sqlite)', records });
  });

  router.get('/history/:id', (req, res) => {
    const found = historyDb.getHistoryPayload(req.params.id);
    if (!found) {
      res.status(404).json({ ok: false, errorMessage: 'History record not found.' });
      return;
    }
    res.json({ ok: true, ...found });
  });

  router.delete('/history/:id', (req, res) => {
    const deleted = historyDb.deleteHistory(req.params.id);
    if (!deleted) {
      res.status(404).json({ ok: false, errorMessage: 'History record not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Analytics Stored Batch Runs
  router.get('/analytics/batches', (_req, res) => {
    const batches = historyDb.listBatchRuns();
    res.json({ ok: true, batches });
  });

  // Explainable AI Prediction Feedback & Structured Corrections
  router.post('/feedback', (req, res) => {
    const body = (req.body ?? {}) as {
      analysisId?: unknown;
      inputText?: unknown;
      predictedSentiment?: unknown;
      isCorrect?: unknown;
      reportedIssue?: unknown;
      notes?: unknown;
      feedbackType?: unknown;
      originalAspect?: unknown;
      correctedAspect?: unknown;
      originalOpinion?: unknown;
      correctedOpinion?: unknown;
      correctedSentiment?: unknown;
      extractionIncorrect?: unknown;
      correctedInterpretation?: unknown;
    };
    if (
      typeof body.analysisId !== 'string' ||
      typeof body.inputText !== 'string' ||
      typeof body.isCorrect !== 'boolean'
    ) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Feedback requires analysisId, inputText, and boolean isCorrect.',
      });
      return;
    }

    const validFeedbackTypes = new Set([
      'accuracy_flag',
      'aspect_correction',
      'sentiment_correction',
      'extraction_error',
    ]);
    const feedbackType =
      typeof body.feedbackType === 'string' && validFeedbackTypes.has(body.feedbackType)
        ? (body.feedbackType as
            | 'accuracy_flag'
            | 'aspect_correction'
            | 'sentiment_correction'
            | 'extraction_error')
        : 'accuracy_flag';

    const optStr = (v: unknown): string | null =>
      typeof v === 'string' && v.trim() ? v.trim().slice(0, 500) : null;

    const record = historyDb.saveFeedback({
      analysisId: body.analysisId,
      inputText: body.inputText.slice(0, 1000),
      predictedSentiment:
        typeof body.predictedSentiment === 'string' ? body.predictedSentiment : 'Unknown',
      isCorrect: body.isCorrect,
      reportedIssue: optStr(body.reportedIssue),
      notes: optStr(body.notes),
      feedbackType,
      originalAspect: optStr(body.originalAspect),
      correctedAspect: optStr(body.correctedAspect),
      originalOpinion: optStr(body.originalOpinion),
      correctedOpinion: optStr(body.correctedOpinion),
      correctedSentiment: optStr(body.correctedSentiment),
      extractionIncorrect: Boolean(body.extractionIncorrect),
      correctedInterpretation: optStr(body.correctedInterpretation),
    });

    res.json({ ok: true, record });
  });

  router.get('/feedback', (_req, res) => {
    const records = historyDb.listFeedback();
    res.json({ ok: true, records });
  });

  router.get('/feedback/analytics', (_req, res) => {
    const analytics = computeFeedbackAnalytics();
    res.json({ ok: true, analytics });
  });

  router.delete('/feedback/:id', (req, res) => {
    const deleted = historyDb.deleteFeedback(req.params.id);
    if (!deleted) {
      res.status(404).json({ ok: false, errorMessage: 'Feedback record not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Adaptive Aspect Discovery (AspectIQ 3.0)
  router.get('/discovery/clusters', (_req, res) => {
    const runs = historyDb.listAspectDiscoveryRuns();
    res.json({ ok: true, runs });
  });

  router.post('/discovery/clusters', async (req, res) => {
    if (!defaultStatementProvider.isAvailable()) {
      res.status(503).json({
        ok: false,
        errorCode: 'API_KEY_MISSING',
        errorMessage: 'Server embedding credentials (GEMINI_API_KEY) are missing.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      batchId?: unknown;
      datasetName?: unknown;
      texts?: unknown;
      requestedK?: unknown;
    };

    const items: DiscoveryExpressionInput[] = [];
    let datasetName =
      typeof body.datasetName === 'string' && body.datasetName.trim()
        ? body.datasetName.trim()
        : 'Custom Aspect Corpus';

    if (typeof body.batchId === 'string' && body.batchId.trim()) {
      const batch = historyDb.getBatchRun(body.batchId.trim());
      if (!batch) {
        res.status(404).json({
          ok: false,
          errorCode: 'NOT_FOUND',
          errorMessage: 'Selected batch dataset was not found.',
        });
        return;
      }
      datasetName = batch.datasetName;
      const results = (batch.payload.results ?? []) as StatementAnalysisOutput[];
      for (const stmt of results) {
        if (stmt.aspects && stmt.aspects.length > 0) {
          for (const asp of stmt.aspects) {
            const expr =
              (asp.evidencePhrase && asp.evidencePhrase.trim()) ||
              (asp.opinionExpression && asp.opinionExpression !== '--'
                ? `${asp.aspectTerm ?? asp.aspectCategory}: ${asp.opinionExpression}`
                : stmt.originalText);
            items.push({
              statementId: stmt.statementId,
              expression: expr,
              originalText: stmt.originalText,
              sentiment: asp.sentiment,
            });
          }
        } else {
          items.push({
            statementId: stmt.statementId,
            expression: stmt.originalText,
            originalText: stmt.originalText,
            sentiment: stmt.overallSentiment,
          });
        }
      }
    } else if (Array.isArray(body.texts)) {
      body.texts.forEach((raw, idx) => {
        if (typeof raw === 'string' && raw.trim().length >= 3) {
          const t = raw.trim();
          items.push({
            statementId: `CUSTOM-${idx + 1}`,
            expression: t,
            originalText: t,
            sentiment: 'Neutral',
          });
        }
      });
    }

    if (items.length < 3) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage:
          'Provide a batch dataset or at least 3 statements/expressions to run Adaptive Aspect Discovery.',
      });
      return;
    }

    try {
      const run = await discoverAspectClusters({
        datasetName,
        items,
        requestedK: typeof body.requestedK === 'number' ? body.requestedK : undefined,
      });
      res.json({ ok: true, run });
    } catch (error) {
      const classified = classifyGeminiError(error);
      res.status(classified.statusCode).json({
        ok: false,
        errorCode: classified.errorCode,
        errorMessage: classified.message,
      });
    }
  });

  router.patch('/discovery/clusters/:runId', async (req, res) => {
    const body = (req.body ?? {}) as {
      action?: unknown;
      clusterId?: unknown;
      newName?: unknown;
      targetClusterId?: unknown;
    };
    const validActions = new Set(['rename', 'reject', 'restore', 'merge', 'split']);
    if (typeof body.action !== 'string' || !validActions.has(body.action)) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Action must be one of rename, reject, restore, merge, split.',
      });
      return;
    }
    if (typeof body.clusterId !== 'string' || !body.clusterId.trim()) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'clusterId is required.',
      });
      return;
    }

    try {
      const run = await curateAspectCluster({
        runId: req.params.runId,
        action: body.action as 'rename' | 'reject' | 'restore' | 'merge' | 'split',
        clusterId: body.clusterId.trim(),
        newName: typeof body.newName === 'string' ? body.newName : undefined,
        targetClusterId:
          typeof body.targetClusterId === 'string' ? body.targetClusterId : undefined,
      });
      res.json({ ok: true, run });
    } catch (error) {
      res.status(400).json({
        ok: false,
        errorCode: 'CURATION_ERROR',
        errorMessage: error instanceof Error ? error.message : 'Cluster curation failed.',
      });
    }
  });

  // Temporal Aspect Intelligence (AspectIQ 3.0)
  router.post('/temporal/analyze', (req, res) => {
    const body = (req.body ?? {}) as {
      batchId?: unknown;
      granularity?: unknown;
      startDate?: unknown;
      endDate?: unknown;
      aspectFilter?: unknown;
      sentimentFilter?: unknown;
      periodAStart?: unknown;
      periodAEnd?: unknown;
      periodBStart?: unknown;
      periodBEnd?: unknown;
    };

    let statements: StatementAnalysisOutput[] = [];
    if (typeof body.batchId === 'string' && body.batchId !== 'ALL') {
      const found = historyDb.getBatchRun(body.batchId);
      if (!found) {
        res.status(404).json({
          ok: false,
          errorCode: 'NOT_FOUND',
          errorMessage: 'Selected batch dataset was not found.',
        });
        return;
      }
      statements = (found.payload.results ?? []) as StatementAnalysisOutput[];
    } else {
      const batches = historyDb.listBatchRuns();
      for (const b of batches) {
        const rows = (b.payload.results ?? []) as StatementAnalysisOutput[];
        statements.push(...rows);
      }
    }

    const granularity: TemporalGranularity =
      body.granularity === 'week' || body.granularity === 'month' ? body.granularity : 'day';

    const report = runTemporalAnalysis({
      statements,
      granularity,
      startDate: typeof body.startDate === 'string' ? body.startDate : undefined,
      endDate: typeof body.endDate === 'string' ? body.endDate : undefined,
      aspectFilter: typeof body.aspectFilter === 'string' ? body.aspectFilter : undefined,
      sentimentFilter: typeof body.sentimentFilter === 'string' ? body.sentimentFilter : undefined,
      periodAStart: typeof body.periodAStart === 'string' ? body.periodAStart : undefined,
      periodAEnd: typeof body.periodAEnd === 'string' ? body.periodAEnd : undefined,
      periodBStart: typeof body.periodBStart === 'string' ? body.periodBStart : undefined,
      periodBEnd: typeof body.periodBEnd === 'string' ? body.periodBEnd : undefined,
    });

    res.json({ ok: true, report });
  });

  // Comparative Intelligence (AspectIQ 3.0)
  router.post('/compare', (req, res) => {
    const body = (req.body ?? {}) as {
      mode?: unknown;
      leftBatchId?: unknown;
      rightBatchId?: unknown;
      batchId?: unknown;
      leftEntity?: unknown;
      rightEntity?: unknown;
      periodAStart?: unknown;
      periodAEnd?: unknown;
      periodBStart?: unknown;
      periodBEnd?: unknown;
    };

    const mode =
      body.mode === 'datasets' ||
      body.mode === 'entities' ||
      body.mode === 'periods' ||
      body.mode === 'configs'
        ? body.mode
        : 'datasets';

    const getStatementsForBatchId = (id: unknown): { label: string; rows: StatementAnalysisOutput[] } => {
      if (typeof id === 'string' && id !== 'ALL' && id.trim()) {
        const b = historyDb.getBatchRun(id.trim());
        if (!b) return { label: id.trim(), rows: [] };
        return {
          label: b.datasetName,
          rows: (b.payload.results ?? []) as StatementAnalysisOutput[],
        };
      }
      const all = historyDb.listBatchRuns();
      const rows: StatementAnalysisOutput[] = [];
      for (const b of all) {
        rows.push(...((b.payload.results ?? []) as StatementAnalysisOutput[]));
      }
      return { label: 'All Stored Batches', rows };
    };

    if (mode === 'datasets') {
      const left = getStatementsForBatchId(body.leftBatchId);
      const right = getStatementsForBatchId(body.rightBatchId);
      if (left.rows.length === 0 || right.rows.length === 0) {
        res.status(400).json({
          ok: false,
          errorCode: 'VALIDATION_ERROR',
          errorMessage: 'Select two non-empty batch datasets to compare.',
        });
        return;
      }
      const report = compareStatementGroups({
        mode: 'datasets',
        leftLabel: left.label,
        rightLabel: right.label,
        leftStatements: left.rows,
        rightStatements: right.rows,
      });
      res.json({ ok: true, report });
      return;
    }

    if (mode === 'configs') {
      const target = getStatementsForBatchId(body.batchId);
      if (target.rows.length === 0) {
        res.status(400).json({
          ok: false,
          errorCode: 'VALIDATION_ERROR',
          errorMessage: 'Analyze at least one batch dataset before comparing inference configs.',
        });
        return;
      }
      const localRows = runLocalDeterministicComparisonPass(target.rows);
      const report = compareStatementGroups({
        mode: 'configs',
        leftLabel: `Gemini API Engine (${target.label})`,
        rightLabel: `Local Clause-Scoped NB + Lexicon (${target.label})`,
        leftStatements: target.rows,
        rightStatements: localRows,
      });
      res.json({ ok: true, report });
      return;
    }

    if (mode === 'entities') {
      const target = getStatementsForBatchId(body.batchId);
      const leftEntity = typeof body.leftEntity === 'string' ? body.leftEntity.trim() : '';
      const rightEntity = typeof body.rightEntity === 'string' ? body.rightEntity.trim() : '';
      if (!leftEntity || !rightEntity) {
        res.status(400).json({
          ok: false,
          errorCode: 'VALIDATION_ERROR',
          errorMessage: 'Specify two entity/product names present in your batch records.',
        });
        return;
      }
      const leftRows = target.rows.filter(
        (r) => (r.entity ?? '').toLowerCase() === leftEntity.toLowerCase()
      );
      const rightRows = target.rows.filter(
        (r) => (r.entity ?? '').toLowerCase() === rightEntity.toLowerCase()
      );
      if (leftRows.length === 0 || rightRows.length === 0) {
        res.status(400).json({
          ok: false,
          errorCode: 'VALIDATION_ERROR',
          errorMessage: `Missing records for entity "${leftRows.length === 0 ? leftEntity : rightEntity}". Upload a CSV with an entity/product column.`,
        });
        return;
      }
      const report = compareStatementGroups({
        mode: 'entities',
        leftLabel: leftEntity,
        rightLabel: rightEntity,
        leftStatements: leftRows,
        rightStatements: rightRows,
      });
      res.json({ ok: true, report });
      return;
    }

    // mode === 'periods'
    const target = getStatementsForBatchId(body.batchId);
    const pAStart = typeof body.periodAStart === 'string' ? body.periodAStart.trim() : '';
    const pAEnd = typeof body.periodAEnd === 'string' ? body.periodAEnd.trim() : '';
    const pBStart = typeof body.periodBStart === 'string' ? body.periodBStart.trim() : '';
    const pBEnd = typeof body.periodBEnd === 'string' ? body.periodBEnd.trim() : '';

    const datedRows = target.rows
      .filter((r) => typeof r.timestamp === 'string' && !Number.isNaN(Date.parse(r.timestamp)))
      .sort((a, b) => Date.parse(a.timestamp!) - Date.parse(b.timestamp!));

    let leftRows: StatementAnalysisOutput[];
    let rightRows: StatementAnalysisOutput[];
    let leftLabel: string;
    let rightLabel: string;

    if (pAStart && pAEnd && pBStart && pBEnd) {
      const a0 = Date.parse(`${pAStart}T00:00:00Z`);
      const a1 = Date.parse(`${pAEnd}T23:59:59Z`);
      const b0 = Date.parse(`${pBStart}T00:00:00Z`);
      const b1 = Date.parse(`${pBEnd}T23:59:59Z`);
      leftRows = datedRows.filter((r) => {
        const t = Date.parse(r.timestamp!);
        return t >= a0 && t <= a1;
      });
      rightRows = datedRows.filter((r) => {
        const t = Date.parse(r.timestamp!);
        return t >= b0 && t <= b1;
      });
      leftLabel = `${pAStart} to ${pAEnd}`;
      rightLabel = `${pBStart} to ${pBEnd}`;
    } else {
      const mid = Math.floor(datedRows.length / 2);
      leftRows = datedRows.slice(0, mid);
      rightRows = datedRows.slice(mid);
      leftLabel =
        leftRows.length > 0
          ? `Early (${leftRows[0].timestamp?.slice(0, 10)} – ${leftRows[leftRows.length - 1].timestamp?.slice(0, 10)})`
          : 'Period A';
      rightLabel =
        rightRows.length > 0
          ? `Recent (${rightRows[0].timestamp?.slice(0, 10)} – ${rightRows[rightRows.length - 1].timestamp?.slice(0, 10)})`
          : 'Period B';
    }

    if (leftRows.length === 0 || rightRows.length === 0) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Period comparison requires valid timestamps in both comparison windows.',
      });
      return;
    }

    const report = compareStatementGroups({
      mode: 'periods',
      leftLabel,
      rightLabel,
      leftStatements: leftRows,
      rightStatements: rightRows,
    });
    res.json({ ok: true, report });
  });

  // Real Local Model Evaluation (TF-IDF + Logistic Regression)
  router.get('/evaluation', (_req, res) => {
    const runs = historyDb.listEvaluationRuns();
    res.json({ ok: true, runs });
  });

  router.post('/evaluation/run', (req, res) => {
    const body = (req.body ?? {}) as {
      datasetName?: unknown;
      samples?: unknown;
      epochs?: unknown;
    };

    if (!Array.isArray(body.samples) || body.samples.length < 10) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage:
          'Evaluation requires at least 10 labeled samples ({ text, label }) to run a real train/test split.',
      });
      return;
    }

    const samples = body.samples
      .map((s) => {
        const item = (s ?? {}) as { text?: unknown; label?: unknown };
        return {
          text: typeof item.text === 'string' ? item.text : '',
          label: typeof item.label === 'string' ? item.label : '',
        };
      })
      .filter((s) => s.text.trim().length >= 2 && s.label.trim().length > 0);

    try {
      const record = trainAndEvaluateTfidfLogisticRegression({
        datasetName:
          typeof body.datasetName === 'string' && body.datasetName.trim()
            ? body.datasetName.trim()
            : 'Custom Labeled Dataset',
        samples,
        epochs: typeof body.epochs === 'number' ? body.epochs : 40,
      });

      historyDb.saveEvaluationRun(record);
      res.json({ ok: true, record });
    } catch (error) {
      res.status(400).json({
        ok: false,
        errorCode: 'EVALUATION_ERROR',
        errorMessage: error instanceof Error ? error.message : 'Evaluation failed.',
      });
    }
  });

  // AspectIQ 3.0 Research Evaluation Lab & Adaptive Retraining
  router.get('/evaluation/lab', (_req, res) => {
    const runs = historyDb.listEvaluationLabRuns();
    res.json({ ok: true, runs });
  });

  router.post('/evaluation/lab/run', async (req, res) => {
    const body = (req.body ?? {}) as {
      datasetName?: unknown;
      samples?: unknown;
      epochs?: unknown;
      includeGeminiEval?: unknown;
    };

    if (!Array.isArray(body.samples) || body.samples.length < 10) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Evaluation Lab requires at least 10 labeled samples.',
      });
      return;
    }

    const samples: LabeledSample[] = body.samples
      .map((s) => {
        const item = (s ?? {}) as {
          text?: unknown;
          label?: unknown;
          aspects?: unknown;
          aspectPairs?: unknown;
        };
        return {
          text: typeof item.text === 'string' ? item.text : '',
          label: typeof item.label === 'string' ? item.label : '',
          aspects: Array.isArray(item.aspects)
            ? item.aspects.filter((a): a is string => typeof a === 'string')
            : undefined,
          aspectPairs: Array.isArray(item.aspectPairs)
            ? (item.aspectPairs as Array<{ aspect: string; sentiment: string }>)
            : undefined,
        };
      })
      .filter((s) => s.text.trim().length >= 2 && s.label.trim().length > 0);

    try {
      const report = await runEvaluationLabSuite({
        datasetName:
          typeof body.datasetName === 'string' && body.datasetName.trim()
            ? body.datasetName.trim()
            : 'Research Evaluation Dataset',
        samples,
        epochs: typeof body.epochs === 'number' ? body.epochs : 40,
        includeGeminiEval: Boolean(body.includeGeminiEval),
      });
      res.json({ ok: true, report });
    } catch (error) {
      res.status(400).json({
        ok: false,
        errorCode: 'EVALUATION_ERROR',
        errorMessage: error instanceof Error ? error.message : 'Evaluation Lab run failed.',
      });
    }
  });

  router.post('/evaluation/adaptive-retrain', (req, res) => {
    const body = (req.body ?? {}) as {
      datasetName?: unknown;
      samples?: unknown;
      epochs?: unknown;
    };

    if (!Array.isArray(body.samples) || body.samples.length < 10) {
      res.status(400).json({
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Adaptive evaluation requires at least 10 base labeled samples.',
      });
      return;
    }

    const baseSamples: LabeledSample[] = body.samples
      .map((s) => {
        const item = (s ?? {}) as { text?: unknown; label?: unknown };
        return {
          text: typeof item.text === 'string' ? item.text : '',
          label: typeof item.label === 'string' ? item.label : '',
        };
      })
      .filter((s) => s.text.trim().length >= 2 && s.label.trim().length > 0);

    try {
      const report = runAdaptiveFeedbackEvaluation({
        datasetName:
          typeof body.datasetName === 'string' && body.datasetName.trim()
            ? body.datasetName.trim()
            : 'Adaptive Feedback Corpus',
        baseSamples,
        epochs: typeof body.epochs === 'number' ? body.epochs : 40,
      });
      res.json({ ok: true, report });
    } catch (error) {
      res.status(400).json({
        ok: false,
        errorCode: 'EVALUATION_ERROR',
        errorMessage: error instanceof Error ? error.message : 'Adaptive retraining failed.',
      });
    }
  });

  // Model & System Diagnostics
  router.get('/diagnostics', (_req, res) => {
    const snapshot = historyDb.getDiagnosticsSnapshot();
    const dbHealth = historyDb.checkConnection();
    res.json({
      ok: true,
      diagnostics: {
        status: dbHealth.connected ? 'ok' : 'degraded',
        runtime: `Node.js ${process.version}`,
        activeBackend: 'Express + Vite Full-Stack Runtime (server.ts)',
        secondaryPythonBackendNote:
          'Legacy FastAPI reference module in /backend is inactive; all active inference, SQLite persistence, embeddings, and local model evaluations execute in Node/TypeScript.',
        inferenceReady: defaultStatementProvider.isAvailable(),
        embeddingsReady: defaultStatementProvider.isAvailable(),
        providerName: defaultStatementProvider.providerName,
        modelName: defaultStatementProvider.getModelName(),
        embeddingModel: 'gemini-embedding-2',
        databaseConnected: dbHealth.connected,
        storageEngine: 'SQLite (node:sqlite)',
        ...snapshot,
        privacyNotice:
          'Submitted text is processed server-side via GEMINI_API_KEY without exposing keys to the browser. Never submit PII or confidential credentials.',
        calibrationPolicy:
          'Local TF-IDF + Logistic Regression and Clause-Scoped NB emit calibrated softmax probabilities. LLM predictions report heuristic evidence-based estimates labeled explicitly as heuristic_evidence_estimate rather than calibrated probabilities.',
      },
    });
  });

  return router;
}
