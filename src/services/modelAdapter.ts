import {
  AdaptiveRetrainReport,
  AspectDiscoveryRun,
  BatchAnalysisResult,
  BatchRowError,
  ComparativeAnalysisReport,
  ConversationAnalysisResult,
  ConversationMessageInput,
  EvaluationLabReport,
  FeedbackAnalyticsSummary,
  HistorySummaryRecord,
  OverallSentiment,
  PredictionFeedbackRecord,
  RawStatementInputRow,
  SemanticSearchMatch,
  SingleAnalyzeResponse,
  StatementAnalysisOutput,
  StoredBatchSummary,
  StoredEvaluationRecord,
  SystemDiagnosticsReport,
  TemporalAnalysisReport,
  TopicClusterResult,
} from '../types/absa';
import type { ParsedLabeledSample } from './csvParser';

export interface BackendHealthStatus {
  status: string;
  serverReady?: boolean;
  geminiCredentialsConfigured?: boolean;
  inferenceReady: boolean;
  embeddingsReady: boolean;
  providerName: string;
  modelName?: string;
  embeddingModel?: string;
  isApiBased: boolean;
  databaseConnected?: boolean;
  databaseStatus?: 'connected' | 'error';
  storageEngine: string;
  privacyNotice: string;
}

export async function fetchBackendHealth(): Promise<BackendHealthStatus | null> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return null;
    return (await res.json()) as BackendHealthStatus;
  } catch {
    return null;
  }
}

export async function analyzeSingleStatement(text: string): Promise<SingleAnalyzeResponse> {
  try {
    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });

    const payload = (await response.json()) as SingleAnalyzeResponse;
    if (!response.ok || !payload.ok || !payload.result) {
      return {
        ok: false,
        errorCode: payload.errorCode ?? 'UPSTREAM_ERROR',
        errorMessage: payload.errorMessage ?? `Analysis failed with HTTP ${response.status}.`,
      };
    }

    return payload;
  } catch (error) {
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      errorMessage:
        error instanceof Error
          ? `Failed to connect to analysis backend: ${error.message}`
          : 'Network error connecting to analysis backend.',
    };
  }
}

export async function analyzeBatchProgressive(params: {
  datasetName: string;
  inputMethod: 'csv_upload' | 'manual_batch';
  rows: RawStatementInputRow[];
  onProgress?: (completed: number, total: number) => void;
}): Promise<{ ok: boolean; batch: BatchAnalysisResult | null; errorMessage: string | null }> {
  if (params.rows.length === 0) {
    return { ok: false, batch: null, errorMessage: 'No valid rows provided.' };
  }

  const CHUNK_SIZE = 10;
  const startedAt = performance.now();
  const collectedResults: StatementAnalysisOutput[] = [];
  const collectedErrors: BatchRowError[] = [];

  for (let i = 0; i < params.rows.length; i += CHUNK_SIZE) {
    const slice = params.rows.slice(i, i + CHUNK_SIZE);
    try {
      const resp = await fetch('/api/analyze/batch/chunk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rows: slice.map((r) => ({
            statementId: r.statementId,
            text: r.text,
            speaker: r.speaker,
            timestamp: r.timestamp,
            entity: r.entity ?? null,
          })),
        }),
      });

      const chunkData = (await resp.json()) as {
        ok?: boolean;
        errorCode?: string;
        errorMessage?: string;
        results?: StatementAnalysisOutput[];
        failedRows?: BatchRowError[];
      };

      if (resp.status === 503) {
        return {
          ok: false,
          batch: null,
          errorMessage: chunkData.errorMessage ?? 'Server inference credentials missing.',
        };
      }

      if (Array.isArray(chunkData.results)) {
        collectedResults.push(...chunkData.results);
      }
      if (Array.isArray(chunkData.failedRows)) {
        collectedErrors.push(...chunkData.failedRows);
      } else if (!resp.ok) {
        for (const r of slice) {
          collectedErrors.push({
            statementId: r.statementId,
            text: r.text,
            error: chunkData.errorMessage ?? `HTTP ${resp.status}`,
          });
        }
      }
    } catch (err) {
      for (const r of slice) {
        collectedErrors.push({
          statementId: r.statementId,
          text: r.text,
          error: err instanceof Error ? err.message : 'Network error',
        });
      }
    }

    params.onProgress?.(Math.min(i + slice.length, params.rows.length), params.rows.length);
  }

  if (collectedResults.length === 0 && collectedErrors.length > 0) {
    return {
      ok: false,
      batch: null,
      errorMessage: collectedErrors[0].error || 'All rows failed during batch processing.',
    };
  }

  try {
    const processingTimeMs = Number((performance.now() - startedAt).toFixed(2));
    const finalizeResp = await fetch('/api/analyze/batch/finalize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        datasetName: params.datasetName,
        inputMethod: params.inputMethod,
        totalSubmitted: params.rows.length,
        processingTimeMs,
        results: collectedResults,
        failedRows: collectedErrors,
      }),
    });

    const batchPayload = (await finalizeResp.json()) as BatchAnalysisResult & {
      errorMessage?: string;
    };
    if (!finalizeResp.ok || !batchPayload.ok) {
      return {
        ok: false,
        batch: null,
        errorMessage: batchPayload.errorMessage ?? 'Failed to finalize batch report.',
      };
    }

    return { ok: true, batch: batchPayload, errorMessage: null };
  } catch (err) {
    return {
      ok: false,
      batch: null,
      errorMessage: err instanceof Error ? err.message : 'Network error finalizing batch.',
    };
  }
}

export async function analyzeConversation(params: {
  title: string;
  messages: ConversationMessageInput[];
}): Promise<{
  ok: boolean;
  conversation: ConversationAnalysisResult | null;
  errorMessage: string | null;
}> {
  try {
    const resp = await fetch('/api/conversation/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      conversation?: ConversationAnalysisResult;
      errorMessage?: string;
    };
    if (!resp.ok || !data.ok || !data.conversation) {
      return {
        ok: false,
        conversation: null,
        errorMessage: data.errorMessage ?? `Conversation analysis failed (HTTP ${resp.status}).`,
      };
    }
    return { ok: true, conversation: data.conversation, errorMessage: null };
  } catch (err) {
    return {
      ok: false,
      conversation: null,
      errorMessage: err instanceof Error ? err.message : 'Network error analyzing conversation.',
    };
  }
}

export async function searchSemanticStatements(params: {
  query: string;
  documents: Array<{ statementId: string; text: string; overallSentiment: OverallSentiment }>;
  topK?: number;
}): Promise<{
  ok: boolean;
  embeddingModel?: string;
  matches: SemanticSearchMatch[];
  errorMessage: string | null;
}> {
  try {
    const resp = await fetch('/api/semantic/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      embeddingModel?: string;
      matches?: SemanticSearchMatch[];
      errorMessage?: string;
    };
    if (!resp.ok || !data.ok) {
      return {
        ok: false,
        matches: [],
        errorMessage: data.errorMessage ?? 'Semantic search failed.',
      };
    }
    return {
      ok: true,
      embeddingModel: data.embeddingModel,
      matches: data.matches ?? [],
      errorMessage: null,
    };
  } catch (err) {
    return {
      ok: false,
      matches: [],
      errorMessage: err instanceof Error ? err.message : 'Network error during semantic search.',
    };
  }
}

export async function discoverTopicClusters(
  documents: Array<{ statementId: string; text: string; overallSentiment: OverallSentiment }>
): Promise<{
  ok: boolean;
  embeddingModel?: string;
  clusters: TopicClusterResult[];
  errorMessage: string | null;
}> {
  try {
    const resp = await fetch('/api/semantic/topics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documents }),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      embeddingModel?: string;
      clusters?: TopicClusterResult[];
      errorMessage?: string;
    };
    if (!resp.ok || !data.ok) {
      return {
        ok: false,
        clusters: [],
        errorMessage: data.errorMessage ?? 'Topic clustering failed.',
      };
    }
    return {
      ok: true,
      embeddingModel: data.embeddingModel,
      clusters: data.clusters ?? [],
      errorMessage: null,
    };
  } catch (err) {
    return {
      ok: false,
      clusters: [],
      errorMessage: err instanceof Error ? err.message : 'Network error during topic clustering.',
    };
  }
}

// Adaptive Aspect Discovery (AspectIQ 3.0)
export async function fetchAspectDiscoveryRuns(): Promise<AspectDiscoveryRun[]> {
  try {
    const resp = await fetch('/api/discovery/clusters');
    if (!resp.ok) return [];
    const data = (await resp.json()) as { runs?: AspectDiscoveryRun[] };
    return data.runs ?? [];
  } catch {
    return [];
  }
}

export async function runAspectDiscoveryApi(params: {
  batchId?: string;
  datasetName?: string;
  texts?: string[];
  requestedK?: number;
}): Promise<{ ok: boolean; run: AspectDiscoveryRun | null; errorMessage: string | null }> {
  try {
    const resp = await fetch('/api/discovery/clusters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      run?: AspectDiscoveryRun;
      errorMessage?: string;
    };
    if (!resp.ok || !data.ok || !data.run) {
      return { ok: false, run: null, errorMessage: data.errorMessage ?? 'Aspect discovery failed.' };
    }
    return { ok: true, run: data.run, errorMessage: null };
  } catch (err) {
    return {
      ok: false,
      run: null,
      errorMessage: err instanceof Error ? err.message : 'Network error running aspect discovery.',
    };
  }
}

export async function curateAspectClusterApi(params: {
  runId: string;
  action: 'rename' | 'reject' | 'restore' | 'merge' | 'split';
  clusterId: string;
  newName?: string;
  targetClusterId?: string;
}): Promise<{ ok: boolean; run: AspectDiscoveryRun | null; errorMessage: string | null }> {
  try {
    const resp = await fetch(`/api/discovery/clusters/${encodeURIComponent(params.runId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: params.action,
        clusterId: params.clusterId,
        newName: params.newName,
        targetClusterId: params.targetClusterId,
      }),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      run?: AspectDiscoveryRun;
      errorMessage?: string;
    };
    if (!resp.ok || !data.ok || !data.run) {
      return { ok: false, run: null, errorMessage: data.errorMessage ?? 'Curation failed.' };
    }
    return { ok: true, run: data.run, errorMessage: null };
  } catch (err) {
    return {
      ok: false,
      run: null,
      errorMessage: err instanceof Error ? err.message : 'Network error curating cluster.',
    };
  }
}

// Temporal Aspect Intelligence
export async function runTemporalAnalysisApi(params: {
  batchId: string;
  granularity: 'day' | 'week' | 'month';
  startDate?: string;
  endDate?: string;
  aspectFilter?: string;
  sentimentFilter?: string;
  periodAStart?: string;
  periodAEnd?: string;
  periodBStart?: string;
  periodBEnd?: string;
}): Promise<{ ok: boolean; report: TemporalAnalysisReport | null; errorMessage: string | null }> {
  try {
    const resp = await fetch('/api/temporal/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      report?: TemporalAnalysisReport;
      errorMessage?: string;
    };
    if (!resp.ok || !data.ok || !data.report) {
      return { ok: false, report: null, errorMessage: data.errorMessage ?? 'Temporal analysis failed.' };
    }
    return { ok: true, report: data.report, errorMessage: null };
  } catch (err) {
    return {
      ok: false,
      report: null,
      errorMessage: err instanceof Error ? err.message : 'Network error running temporal analysis.',
    };
  }
}

// Comparative Intelligence
export async function runComparativeAnalysisApi(params: {
  mode: 'datasets' | 'entities' | 'periods' | 'configs';
  leftBatchId?: string;
  rightBatchId?: string;
  batchId?: string;
  leftEntity?: string;
  rightEntity?: string;
  periodAStart?: string;
  periodAEnd?: string;
  periodBStart?: string;
  periodBEnd?: string;
}): Promise<{
  ok: boolean;
  report: ComparativeAnalysisReport | null;
  errorMessage: string | null;
}> {
  try {
    const resp = await fetch('/api/compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      report?: ComparativeAnalysisReport;
      errorMessage?: string;
    };
    if (!resp.ok || !data.ok || !data.report) {
      return { ok: false, report: null, errorMessage: data.errorMessage ?? 'Comparison failed.' };
    }
    return { ok: true, report: data.report, errorMessage: null };
  } catch (err) {
    return {
      ok: false,
      report: null,
      errorMessage: err instanceof Error ? err.message : 'Network error running comparison.',
    };
  }
}

export async function fetchHistory(filters?: {
  search?: string;
  sentiment?: string;
  date?: string;
}): Promise<{ records: HistorySummaryRecord[]; storageEngine: string }> {
  const qs = new URLSearchParams();
  if (filters?.search) qs.set('search', filters.search);
  if (filters?.sentiment && filters.sentiment !== 'All') qs.set('sentiment', filters.sentiment);
  if (filters?.date) qs.set('date', filters.date);

  const resp = await fetch(`/api/history?${qs.toString()}`);
  if (!resp.ok) return { records: [], storageEngine: 'SQLite' };
  const data = (await resp.json()) as {
    records?: HistorySummaryRecord[];
    storageEngine?: string;
  };
  return {
    records: data.records ?? [],
    storageEngine: data.storageEngine ?? 'SQLite',
  };
}

export async function fetchHistoryRecord(id: string): Promise<{
  sourceType: 'statement' | 'batch' | 'conversation';
  payload: unknown;
} | null> {
  const resp = await fetch(`/api/history/${encodeURIComponent(id)}`);
  if (!resp.ok) return null;
  const data = (await resp.json()) as {
    ok?: boolean;
    sourceType?: 'statement' | 'batch' | 'conversation';
    payload?: unknown;
  };
  if (!data.ok || !data.sourceType) return null;
  return { sourceType: data.sourceType, payload: data.payload };
}

export async function deleteHistoryRecord(id: string): Promise<boolean> {
  const resp = await fetch(`/api/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return resp.ok;
}

export async function submitPredictionFeedback(params: {
  analysisId: string;
  inputText: string;
  predictedSentiment: string;
  isCorrect: boolean;
  reportedIssue?: string | null;
  notes?: string | null;
  feedbackType?: 'accuracy_flag' | 'aspect_correction' | 'sentiment_correction' | 'extraction_error';
  originalAspect?: string | null;
  correctedAspect?: string | null;
  originalOpinion?: string | null;
  correctedOpinion?: string | null;
  correctedSentiment?: string | null;
  extractionIncorrect?: boolean;
  correctedInterpretation?: string | null;
}): Promise<{ ok: boolean; record?: PredictionFeedbackRecord }> {
  const resp = await fetch('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!resp.ok) return { ok: false };
  return (await resp.json()) as { ok: boolean; record: PredictionFeedbackRecord };
}

export async function fetchPredictionFeedback(): Promise<PredictionFeedbackRecord[]> {
  const resp = await fetch('/api/feedback');
  if (!resp.ok) return [];
  const data = (await resp.json()) as { records?: PredictionFeedbackRecord[] };
  return data.records ?? [];
}

export async function fetchFeedbackAnalytics(): Promise<FeedbackAnalyticsSummary | null> {
  try {
    const resp = await fetch('/api/feedback/analytics');
    if (!resp.ok) return null;
    const data = (await resp.json()) as { analytics?: FeedbackAnalyticsSummary };
    return data.analytics ?? null;
  } catch {
    return null;
  }
}

export async function deletePredictionFeedback(id: string): Promise<boolean> {
  const resp = await fetch(`/api/feedback/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return resp.ok;
}

export async function fetchStoredBatchAnalytics(): Promise<StoredBatchSummary[]> {
  const resp = await fetch('/api/analytics/batches');
  if (!resp.ok) return [];
  const data = (await resp.json()) as { batches?: StoredBatchSummary[] };
  return data.batches ?? [];
}

export async function fetchEvaluationRuns(): Promise<StoredEvaluationRecord[]> {
  const resp = await fetch('/api/evaluation');
  if (!resp.ok) return [];
  const data = (await resp.json()) as { runs?: StoredEvaluationRecord[] };
  return data.runs ?? [];
}

export async function runLocalModelEvaluation(params: {
  datasetName: string;
  samples: Array<{ text: string; label: string }>;
  epochs?: number;
}): Promise<{ ok: boolean; record: StoredEvaluationRecord | null; errorMessage: string | null }> {
  try {
    const resp = await fetch('/api/evaluation/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      record?: StoredEvaluationRecord;
      errorMessage?: string;
    };
    if (!resp.ok || !data.ok || !data.record) {
      return {
        ok: false,
        record: null,
        errorMessage: data.errorMessage ?? 'Evaluation failed.',
      };
    }
    return { ok: true, record: data.record, errorMessage: null };
  } catch (err) {
    return {
      ok: false,
      record: null,
      errorMessage: err instanceof Error ? err.message : 'Network error running evaluation.',
    };
  }
}

export async function fetchEvaluationLabRuns(): Promise<EvaluationLabReport[]> {
  try {
    const resp = await fetch('/api/evaluation/lab');
    if (!resp.ok) return [];
    const data = (await resp.json()) as { runs?: EvaluationLabReport[] };
    return data.runs ?? [];
  } catch {
    return [];
  }
}

export async function runEvaluationLabApi(params: {
  datasetName: string;
  samples: ParsedLabeledSample[];
  epochs?: number;
  includeGeminiEval?: boolean;
}): Promise<{ ok: boolean; report: EvaluationLabReport | null; errorMessage: string | null }> {
  try {
    const resp = await fetch('/api/evaluation/lab/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      report?: EvaluationLabReport;
      errorMessage?: string;
    };
    if (!resp.ok || !data.ok || !data.report) {
      return { ok: false, report: null, errorMessage: data.errorMessage ?? 'Lab run failed.' };
    }
    return { ok: true, report: data.report, errorMessage: null };
  } catch (err) {
    return {
      ok: false,
      report: null,
      errorMessage: err instanceof Error ? err.message : 'Network error running Evaluation Lab.',
    };
  }
}

export async function runAdaptiveRetrainApi(params: {
  datasetName: string;
  samples: Array<{ text: string; label: string }>;
  epochs?: number;
}): Promise<{ ok: boolean; report: AdaptiveRetrainReport | null; errorMessage: string | null }> {
  try {
    const resp = await fetch('/api/evaluation/adaptive-retrain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      report?: AdaptiveRetrainReport;
      errorMessage?: string;
    };
    if (!resp.ok || !data.ok || !data.report) {
      return {
        ok: false,
        report: null,
        errorMessage: data.errorMessage ?? 'Adaptive retrain failed.',
      };
    }
    return { ok: true, report: data.report, errorMessage: null };
  } catch (err) {
    return {
      ok: false,
      report: null,
      errorMessage: err instanceof Error ? err.message : 'Network error running adaptive retrain.',
    };
  }
}

export async function fetchSystemDiagnostics(): Promise<SystemDiagnosticsReport | null> {
  try {
    const resp = await fetch('/api/diagnostics');
    if (!resp.ok) return null;
    const data = (await resp.json()) as { diagnostics?: SystemDiagnosticsReport };
    return data.diagnostics ?? null;
  } catch {
    return null;
  }
}
