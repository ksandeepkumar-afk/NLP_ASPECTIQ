/**
 * AspectIQ 3.0 — Persistent SQLite Storage Repository
 * Uses Node's built-in node:sqlite (DatabaseSync) with idempotent schema migrations
 * that preserve all existing data while supporting structured feedback corrections,
 * adaptive aspect discovery clusters, evaluation lab reports, and API diagnostics.
 */

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  ConversationAnalysisResult,
  OverallSentiment,
  StatementAnalysisOutput,
} from '../services/inferenceProvider.ts';

export interface HistorySummaryRecord {
  id: string;
  createdAt: string;
  sourceType: 'statement' | 'batch' | 'conversation';
  inputPreview: string;
  overallSentiment: OverallSentiment;
  commentTypes: string[];
  mainAspects: string[];
  status: 'Completed' | 'Failed';
}

export interface StoredBatchSummary {
  batchId: string;
  createdAt: string;
  datasetName: string;
  inputMethod: string;
  totalRecords: number;
  successCount: number;
  failedCount: number;
  payload: Record<string, unknown>;
}

export interface PredictionFeedbackRecord {
  id: string;
  createdAt: string;
  analysisId: string;
  inputText: string;
  predictedSentiment: string;
  isCorrect: boolean;
  reportedIssue: string | null;
  notes: string | null;
  feedbackType: 'accuracy_flag' | 'aspect_correction' | 'sentiment_correction' | 'extraction_error';
  originalAspect: string | null;
  correctedAspect: string | null;
  originalOpinion: string | null;
  correctedOpinion: string | null;
  correctedSentiment: string | null;
  extractionIncorrect: boolean;
  correctedInterpretation: string | null;
}

export interface StoredEvaluationRecord {
  id: string;
  createdAt: string;
  modelId: string;
  modelName: string;
  datasetName: string;
  datasetSize: number;
  trainSize: number;
  testSize: number;
  trainingTimeMs: number;
  inferenceTimeMs: number;
  accuracy: number;
  precisionMacro: number;
  recallMacro: number;
  f1Macro: number;
  labels: string[];
  confusionMatrix: number[][];
  lossHistory: Array<{ epoch: number; trainLoss: number; valLoss: number }>;
  notes: string;
}

export interface ApiDiagnosticEvent {
  id: string;
  timestamp: string;
  operation: string;
  modelName: string;
  status: 'success' | 'error';
  latencyMs: number;
  promptTokens: number | null;
  outputTokens: number | null;
  errorMessage: string | null;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_PATH = path.join(DATA_DIR, 'aspectiq.db');

class SqliteHistoryRepository {
  private db: DatabaseSync;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    this.db = new DatabaseSync(DB_PATH);
    this.initSchema();
    this.runMigrations();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS analysis_history (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        source_type TEXT NOT NULL,
        input_preview TEXT NOT NULL,
        overall_sentiment TEXT NOT NULL,
        comment_types_json TEXT NOT NULL,
        main_aspects_json TEXT NOT NULL,
        status TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS batch_runs (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        dataset_name TEXT NOT NULL,
        input_method TEXT NOT NULL,
        total_records INTEGER NOT NULL,
        success_count INTEGER NOT NULL,
        failed_count INTEGER NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversation_runs (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        title TEXT NOT NULL,
        total_messages INTEGER NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS prediction_feedback (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        analysis_id TEXT NOT NULL,
        input_text TEXT NOT NULL,
        predicted_sentiment TEXT NOT NULL,
        is_correct INTEGER NOT NULL,
        reported_issue TEXT,
        notes TEXT,
        feedback_type TEXT DEFAULT 'accuracy_flag',
        original_aspect TEXT,
        corrected_aspect TEXT,
        original_opinion TEXT,
        corrected_opinion TEXT,
        corrected_sentiment TEXT,
        extraction_incorrect INTEGER DEFAULT 0,
        corrected_interpretation TEXT
      );

      CREATE TABLE IF NOT EXISTS evaluation_runs (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        model_id TEXT NOT NULL,
        model_name TEXT NOT NULL,
        dataset_name TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS aspect_discovery_runs (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        dataset_name TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS evaluation_lab_runs (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        dataset_name TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS api_diagnostics_log (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        operation TEXT NOT NULL,
        model_name TEXT NOT NULL,
        status TEXT NOT NULL,
        latency_ms REAL NOT NULL,
        prompt_tokens INTEGER,
        output_tokens INTEGER,
        error_message TEXT
      );
    `);
  }

  private runMigrations(): void {
    const columns = this.db
      .prepare('PRAGMA table_info(prediction_feedback)')
      .all() as Array<{ name: string }>;
    const existing = new Set(columns.map((c) => c.name));

    const additions: Array<[string, string]> = [
      ['feedback_type', "TEXT DEFAULT 'accuracy_flag'"],
      ['original_aspect', 'TEXT'],
      ['corrected_aspect', 'TEXT'],
      ['original_opinion', 'TEXT'],
      ['corrected_opinion', 'TEXT'],
      ['corrected_sentiment', 'TEXT'],
      ['extraction_incorrect', 'INTEGER DEFAULT 0'],
      ['corrected_interpretation', 'TEXT'],
    ];

    for (const [col, def] of additions) {
      if (!existing.has(col)) {
        this.db.exec(`ALTER TABLE prediction_feedback ADD COLUMN ${col} ${def}`);
      }
    }
  }

  public checkConnection(): {
    connected: boolean;
    status: 'connected' | 'error';
    error?: string;
  } {
    try {
      const row = this.db.prepare('SELECT 1 AS ok').get() as { ok?: number } | undefined;
      if (row?.ok === 1) {
        return { connected: true, status: 'connected' };
      }
      return {
        connected: false,
        status: 'error',
        error: 'SQLite health probe returned an unexpected result.',
      };
    } catch (error) {
      return {
        connected: false,
        status: 'error',
        error: error instanceof Error ? error.message : 'SQLite connection check failed.',
      };
    }
  }

  public saveStatementAnalysis(
    analysisId: string,
    output: StatementAnalysisOutput
  ): HistorySummaryRecord {
    const createdAt = new Date().toISOString();
    const mainAspects = output.aspects.map((a) =>
      a.aspectTerm ? `${a.aspectTerm} (${a.aspectCategory})` : a.aspectCategory
    );

    const payloadWithId: StatementAnalysisOutput = { ...output, analysisId };

    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO analysis_history
      (id, created_at, source_type, input_preview, overall_sentiment, comment_types_json, main_aspects_json, status, payload_json)
      VALUES (?, ?, 'statement', ?, ?, ?, ?, 'Completed', ?)
    `);

    stmt.run(
      analysisId,
      createdAt,
      output.originalText,
      output.overallSentiment,
      JSON.stringify(output.commentTypes),
      JSON.stringify(mainAspects),
      JSON.stringify(payloadWithId)
    );

    return {
      id: analysisId,
      createdAt,
      sourceType: 'statement',
      inputPreview: output.originalText,
      overallSentiment: output.overallSentiment,
      commentTypes: output.commentTypes,
      mainAspects,
      status: 'Completed',
    };
  }

  public saveBatchRun(batch: Record<string, unknown>): void {
    const id = String(batch.datasetId ?? `BATCH-${Date.now()}`);
    const createdAt = String(batch.analyzedAt ?? new Date().toISOString());
    const datasetName = String(batch.datasetName ?? 'Batch Dataset');
    const inputMethod = String(batch.inputMethod ?? 'csv_upload');
    const totalRecords = Number(batch.totalSubmitted ?? 0);
    const successCount = Number(batch.totalStatementsAnalyzed ?? 0);
    const failedCount = Number(batch.failedCount ?? 0);

    this.db
      .prepare(
        `
      INSERT OR REPLACE INTO batch_runs
      (id, created_at, dataset_name, input_method, total_records, success_count, failed_count, payload_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `
      )
      .run(
        id,
        createdAt,
        datasetName,
        inputMethod,
        totalRecords,
        successCount,
        failedCount,
        JSON.stringify(batch)
      );

    const sentimentCounts = (batch.sentimentCounts ?? {}) as Record<string, number>;
    const topSentiment =
      (['Positive', 'Negative', 'Mixed', 'Neutral'] as OverallSentiment[]).sort(
        (a, b) => (sentimentCounts[b] ?? 0) - (sentimentCounts[a] ?? 0)
      )[0] ?? 'Neutral';
    const aspectSummary = Array.isArray(batch.aspectSummary)
      ? (batch.aspectSummary as Array<{ aspectCategory?: string }>)
          .slice(0, 5)
          .map((a) => String(a.aspectCategory ?? ''))
          .filter(Boolean)
      : [];

    this.db
      .prepare(
        `
      INSERT OR REPLACE INTO analysis_history
      (id, created_at, source_type, input_preview, overall_sentiment, comment_types_json, main_aspects_json, status, payload_json)
      VALUES (?, ?, 'batch', ?, ?, ?, ?, 'Completed', ?)
    `
      )
      .run(
        id,
        createdAt,
        `${datasetName} (${successCount} records)`,
        topSentiment,
        JSON.stringify(['Batch Dataset']),
        JSON.stringify(aspectSummary),
        JSON.stringify(batch)
      );
  }

  public saveConversationRun(conv: ConversationAnalysisResult): void {
    this.db
      .prepare(
        `
      INSERT OR REPLACE INTO conversation_runs
      (id, created_at, title, total_messages, payload_json)
      VALUES (?, ?, ?, ?, ?)
    `
      )
      .run(
        conv.conversationId,
        conv.analyzedAt,
        conv.title,
        conv.totalMessages,
        JSON.stringify(conv)
      );

    const pos = conv.messages.filter((m) => m.sentiment === 'Positive').length;
    const neg = conv.messages.filter((m) => m.sentiment === 'Negative').length;
    const dominant: OverallSentiment =
      pos > 0 && neg > 0 ? 'Mixed' : pos > neg ? 'Positive' : neg > pos ? 'Negative' : 'Neutral';

    this.db
      .prepare(
        `
      INSERT OR REPLACE INTO analysis_history
      (id, created_at, source_type, input_preview, overall_sentiment, comment_types_json, main_aspects_json, status, payload_json)
      VALUES (?, ?, 'conversation', ?, ?, ?, ?, 'Completed', ?)
    `
      )
      .run(
        conv.conversationId,
        conv.analyzedAt,
        `${conv.title} (${conv.totalMessages} messages)`,
        dominant,
        JSON.stringify(['Conversation']),
        JSON.stringify(conv.repeatedTopics.slice(0, 5).map((t) => t.topic)),
        JSON.stringify(conv)
      );
  }

  public listHistory(filters?: {
    search?: string;
    sentiment?: string;
    date?: string;
  }): HistorySummaryRecord[] {
    const rows = this.db
      .prepare(
        `
      SELECT id, created_at, source_type, input_preview, overall_sentiment, comment_types_json, main_aspects_json, status
      FROM analysis_history
      ORDER BY created_at DESC
      LIMIT 250
    `
      )
      .all() as Array<{
      id: string;
      created_at: string;
      source_type: 'statement' | 'batch' | 'conversation';
      input_preview: string;
      overall_sentiment: OverallSentiment;
      comment_types_json: string;
      main_aspects_json: string;
      status: 'Completed' | 'Failed';
    }>;

    const search = filters?.search?.trim().toLowerCase() ?? '';
    const sentiment = filters?.sentiment ?? 'All';
    const date = filters?.date?.trim() ?? '';

    return rows
      .map((r) => ({
        id: r.id,
        createdAt: r.created_at,
        sourceType: r.source_type,
        inputPreview: r.input_preview,
        overallSentiment: r.overall_sentiment,
        commentTypes: JSON.parse(r.comment_types_json) as string[],
        mainAspects: JSON.parse(r.main_aspects_json) as string[],
        status: r.status,
      }))
      .filter((item) => {
        if (sentiment && sentiment !== 'All' && item.overallSentiment !== sentiment) {
          return false;
        }
        if (date && !item.createdAt.startsWith(date)) {
          return false;
        }
        if (search) {
          const hit =
            item.inputPreview.toLowerCase().includes(search) ||
            item.id.toLowerCase().includes(search) ||
            item.commentTypes.some((c) => c.toLowerCase().includes(search)) ||
            item.mainAspects.some((a) => a.toLowerCase().includes(search));
          if (!hit) return false;
        }
        return true;
      });
  }

  public getHistoryPayload(id: string): {
    sourceType: 'statement' | 'batch' | 'conversation';
    payload: unknown;
  } | null {
    const row = this.db
      .prepare('SELECT source_type, payload_json FROM analysis_history WHERE id = ?')
      .get(id) as
      | { source_type: 'statement' | 'batch' | 'conversation'; payload_json: string }
      | undefined;

    if (!row) return null;
    return {
      sourceType: row.source_type,
      payload: JSON.parse(row.payload_json),
    };
  }

  public deleteHistory(id: string): boolean {
    const res = this.db.prepare('DELETE FROM analysis_history WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM batch_runs WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM conversation_runs WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  public listBatchRuns(): StoredBatchSummary[] {
    const rows = this.db
      .prepare(
        `
      SELECT id, created_at, dataset_name, input_method, total_records, success_count, failed_count, payload_json
      FROM batch_runs
      ORDER BY created_at DESC
      LIMIT 100
    `
      )
      .all() as Array<{
      id: string;
      created_at: string;
      dataset_name: string;
      input_method: string;
      total_records: number;
      success_count: number;
      failed_count: number;
      payload_json: string;
    }>;

    return rows.map((r) => ({
      batchId: r.id,
      createdAt: r.created_at,
      datasetName: r.dataset_name,
      inputMethod: r.input_method,
      totalRecords: r.total_records,
      successCount: r.success_count,
      failedCount: r.failed_count,
      payload: JSON.parse(r.payload_json) as Record<string, unknown>,
    }));
  }

  public getBatchRun(batchId: string): StoredBatchSummary | null {
    const row = this.db
      .prepare(
        `SELECT id, created_at, dataset_name, input_method, total_records, success_count, failed_count, payload_json
         FROM batch_runs WHERE id = ?`
      )
      .get(batchId) as
      | {
          id: string;
          created_at: string;
          dataset_name: string;
          input_method: string;
          total_records: number;
          success_count: number;
          failed_count: number;
          payload_json: string;
        }
      | undefined;
    if (!row) return null;
    return {
      batchId: row.id,
      createdAt: row.created_at,
      datasetName: row.dataset_name,
      inputMethod: row.input_method,
      totalRecords: row.total_records,
      successCount: row.success_count,
      failedCount: row.failed_count,
      payload: JSON.parse(row.payload_json) as Record<string, unknown>,
    };
  }

  public saveFeedback(params: {
    analysisId: string;
    inputText: string;
    predictedSentiment: string;
    isCorrect: boolean;
    reportedIssue: string | null;
    notes: string | null;
    feedbackType?: 'accuracy_flag' | 'aspect_correction' | 'sentiment_correction' | 'extraction_error';
    originalAspect?: string | null;
    correctedAspect?: string | null;
    originalOpinion?: string | null;
    correctedOpinion?: string | null;
    correctedSentiment?: string | null;
    extractionIncorrect?: boolean;
    correctedInterpretation?: string | null;
  }): PredictionFeedbackRecord {
    const id = `FB-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const createdAt = new Date().toISOString();
    const feedbackType = params.feedbackType ?? 'accuracy_flag';
    const extractionIncorrect = Boolean(params.extractionIncorrect);

    this.db
      .prepare(
        `
      INSERT INTO prediction_feedback
      (id, created_at, analysis_id, input_text, predicted_sentiment, is_correct, reported_issue, notes,
       feedback_type, original_aspect, corrected_aspect, original_opinion, corrected_opinion,
       corrected_sentiment, extraction_incorrect, corrected_interpretation)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
      )
      .run(
        id,
        createdAt,
        params.analysisId,
        params.inputText,
        params.predictedSentiment,
        params.isCorrect ? 1 : 0,
        params.reportedIssue,
        params.notes,
        feedbackType,
        params.originalAspect ?? null,
        params.correctedAspect ?? null,
        params.originalOpinion ?? null,
        params.correctedOpinion ?? null,
        params.correctedSentiment ?? null,
        extractionIncorrect ? 1 : 0,
        params.correctedInterpretation ?? null
      );

    return {
      id,
      createdAt,
      analysisId: params.analysisId,
      inputText: params.inputText,
      predictedSentiment: params.predictedSentiment,
      isCorrect: params.isCorrect,
      reportedIssue: params.reportedIssue,
      notes: params.notes,
      feedbackType,
      originalAspect: params.originalAspect ?? null,
      correctedAspect: params.correctedAspect ?? null,
      originalOpinion: params.originalOpinion ?? null,
      correctedOpinion: params.correctedOpinion ?? null,
      correctedSentiment: params.correctedSentiment ?? null,
      extractionIncorrect,
      correctedInterpretation: params.correctedInterpretation ?? null,
    };
  }

  public listFeedback(): PredictionFeedbackRecord[] {
    const rows = this.db
      .prepare(
        `
      SELECT id, created_at, analysis_id, input_text, predicted_sentiment, is_correct, reported_issue, notes,
             feedback_type, original_aspect, corrected_aspect, original_opinion, corrected_opinion,
             corrected_sentiment, extraction_incorrect, corrected_interpretation
      FROM prediction_feedback
      ORDER BY created_at DESC
      LIMIT 300
    `
      )
      .all() as Array<{
      id: string;
      created_at: string;
      analysis_id: string;
      input_text: string;
      predicted_sentiment: string;
      is_correct: number;
      reported_issue: string | null;
      notes: string | null;
      feedback_type: string | null;
      original_aspect: string | null;
      corrected_aspect: string | null;
      original_opinion: string | null;
      corrected_opinion: string | null;
      corrected_sentiment: string | null;
      extraction_incorrect: number | null;
      corrected_interpretation: string | null;
    }>;

    return rows.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      analysisId: r.analysis_id,
      inputText: r.input_text,
      predictedSentiment: r.predicted_sentiment,
      isCorrect: r.is_correct === 1,
      reportedIssue: r.reported_issue,
      notes: r.notes,
      feedbackType:
        (r.feedback_type as PredictionFeedbackRecord['feedbackType']) ?? 'accuracy_flag',
      originalAspect: r.original_aspect ?? null,
      correctedAspect: r.corrected_aspect ?? null,
      originalOpinion: r.original_opinion ?? null,
      correctedOpinion: r.corrected_opinion ?? null,
      correctedSentiment: r.corrected_sentiment ?? null,
      extractionIncorrect: r.extraction_incorrect === 1,
      correctedInterpretation: r.corrected_interpretation ?? null,
    }));
  }

  public deleteFeedback(id: string): boolean {
    const res = this.db.prepare('DELETE FROM prediction_feedback WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  public saveEvaluationRun(record: StoredEvaluationRecord): void {
    this.db
      .prepare(
        `
      INSERT OR REPLACE INTO evaluation_runs
      (id, created_at, model_id, model_name, dataset_name, payload_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `
      )
      .run(
        record.id,
        record.createdAt,
        record.modelId,
        record.modelName,
        record.datasetName,
        JSON.stringify(record)
      );
  }

  public listEvaluationRuns(): StoredEvaluationRecord[] {
    const rows = this.db
      .prepare(
        `
      SELECT payload_json FROM evaluation_runs
      ORDER BY created_at DESC
      LIMIT 50
    `
      )
      .all() as Array<{ payload_json: string }>;

    return rows.map((r) => JSON.parse(r.payload_json) as StoredEvaluationRecord);
  }

  // Aspect Discovery Cluster Persistence
  public saveAspectDiscoveryRun(run: {
    runId: string;
    createdAt: string;
    datasetName: string;
  }): void {
    this.db
      .prepare(
        `
      INSERT OR REPLACE INTO aspect_discovery_runs
      (id, created_at, dataset_name, payload_json)
      VALUES (?, ?, ?, ?)
    `
      )
      .run(run.runId, run.createdAt, run.datasetName, JSON.stringify(run));
  }

  public getAspectDiscoveryRun<T = Record<string, unknown>>(runId: string): T | null {
    const row = this.db
      .prepare('SELECT payload_json FROM aspect_discovery_runs WHERE id = ?')
      .get(runId) as { payload_json: string } | undefined;
    return row ? (JSON.parse(row.payload_json) as T) : null;
  }

  public listAspectDiscoveryRuns<T = Record<string, unknown>>(): T[] {
    const rows = this.db
      .prepare('SELECT payload_json FROM aspect_discovery_runs ORDER BY created_at DESC LIMIT 30')
      .all() as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as T);
  }

  // Evaluation Lab Persistence
  public saveEvaluationLabRun(run: {
    runId: string;
    createdAt: string;
    datasetName: string;
  }): void {
    this.db
      .prepare(
        `
      INSERT OR REPLACE INTO evaluation_lab_runs
      (id, created_at, dataset_name, payload_json)
      VALUES (?, ?, ?, ?)
    `
      )
      .run(run.runId, run.createdAt, run.datasetName, JSON.stringify(run));
  }

  public listEvaluationLabRuns<T = Record<string, unknown>>(): T[] {
    const rows = this.db
      .prepare('SELECT payload_json FROM evaluation_lab_runs ORDER BY created_at DESC LIMIT 30')
      .all() as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as T);
  }

  // API Diagnostics Logging
  public logApiDiagnostic(event: Omit<ApiDiagnosticEvent, 'id' | 'timestamp'>): void {
    const id = `DIAG-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const timestamp = new Date().toISOString();
    this.db
      .prepare(
        `
      INSERT INTO api_diagnostics_log
      (id, timestamp, operation, model_name, status, latency_ms, prompt_tokens, output_tokens, error_message)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
      )
      .run(
        id,
        timestamp,
        event.operation,
        event.modelName,
        event.status,
        event.latencyMs,
        event.promptTokens,
        event.outputTokens,
        event.errorMessage
      );
  }

  public getDiagnosticsSnapshot(): {
    tableCounts: {
      analysisHistory: number;
      batchRuns: number;
      conversationRuns: number;
      feedbackRecords: number;
      evaluationRuns: number;
      aspectDiscoveryRuns: number;
      diagnosticsEvents: number;
    };
    apiUsageSummary: {
      totalCallsLogged: number;
      successfulCalls: number;
      failedCalls: number;
      avgLatencyMs: number | null;
      totalPromptTokens: number;
      totalOutputTokens: number;
    };
    recentLogs: ApiDiagnosticEvent[];
  } {
    const countOf = (table: string): number => {
      const row = this.db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number };
      return Number(row?.cnt ?? 0);
    };

    const agg = this.db
      .prepare(
        `
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) AS ok_cnt,
        SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS err_cnt,
        AVG(latency_ms) AS avg_lat,
        SUM(COALESCE(prompt_tokens, 0)) AS prompt_tok,
        SUM(COALESCE(output_tokens, 0)) AS output_tok
      FROM api_diagnostics_log
    `
      )
      .get() as {
      total: number;
      ok_cnt: number | null;
      err_cnt: number | null;
      avg_lat: number | null;
      prompt_tok: number | null;
      output_tok: number | null;
    };

    const logRows = this.db
      .prepare(
        `
      SELECT id, timestamp, operation, model_name, status, latency_ms, prompt_tokens, output_tokens, error_message
      FROM api_diagnostics_log
      ORDER BY timestamp DESC
      LIMIT 40
    `
      )
      .all() as Array<{
      id: string;
      timestamp: string;
      operation: string;
      model_name: string;
      status: 'success' | 'error';
      latency_ms: number;
      prompt_tokens: number | null;
      output_tokens: number | null;
      error_message: string | null;
    }>;

    return {
      tableCounts: {
        analysisHistory: countOf('analysis_history'),
        batchRuns: countOf('batch_runs'),
        conversationRuns: countOf('conversation_runs'),
        feedbackRecords: countOf('prediction_feedback'),
        evaluationRuns: countOf('evaluation_runs'),
        aspectDiscoveryRuns: countOf('aspect_discovery_runs'),
        diagnosticsEvents: countOf('api_diagnostics_log'),
      },
      apiUsageSummary: {
        totalCallsLogged: Number(agg?.total ?? 0),
        successfulCalls: Number(agg?.ok_cnt ?? 0),
        failedCalls: Number(agg?.err_cnt ?? 0),
        avgLatencyMs:
          agg?.avg_lat !== null && agg?.avg_lat !== undefined
            ? Number(Number(agg.avg_lat).toFixed(1))
            : null,
        totalPromptTokens: Number(agg?.prompt_tok ?? 0),
        totalOutputTokens: Number(agg?.output_tok ?? 0),
      },
      recentLogs: logRows.map((r) => ({
        id: r.id,
        timestamp: r.timestamp,
        operation: r.operation,
        modelName: r.model_name,
        status: r.status,
        latencyMs: Number(r.latency_ms.toFixed(1)),
        promptTokens: r.prompt_tokens,
        outputTokens: r.output_tokens,
        errorMessage: r.error_message,
      })),
    };
  }
}

export const historyDb = new SqliteHistoryRepository();
