/**
 * AspectIQ 3.0 — Core Frontend Domain Types
 * Covers Statement Intelligence, Batch Intelligence, Conversation Intelligence,
 * Aspect Discovery, Temporal Intelligence, Comparative Intelligence,
 * Explainability Explorer, Evaluation Lab, Analysis History, and System Diagnostics.
 */

export type OverallSentiment = 'Positive' | 'Negative' | 'Neutral' | 'Mixed';
export type AspectSentiment = 'Positive' | 'Negative' | 'Neutral';
export type SarcasmStatus = 'Detected' | 'Uncertain' | 'Not Detected';
export type UncertaintyLevel = 'Low' | 'Moderate' | 'High';
export type EvidenceStrength = 'Strong' | 'Moderate' | 'Weak' | 'Insufficient';
export type ConfidenceCalibrationType =
  | 'calibrated_softmax'
  | 'heuristic_evidence_estimate'
  | 'unavailable';

export type SpanHighlightCategory =
  | 'positive_expression'
  | 'negative_expression'
  | 'sarcastic_expression'
  | 'aspect'
  | 'negation'
  | 'emotional_expression'
  | 'intensifier'
  | 'contrast';

export type ContextualMarkerType =
  | 'negation'
  | 'double_negative'
  | 'intensifier'
  | 'contrast'
  | 'sarcasm'
  | 'conditional'
  | 'implicit_target';

export interface ContextualMarker {
  type: ContextualMarkerType;
  phrase: string;
  note: string;
}

export enum EvaluationState {
  AwaitingTraining = 'AwaitingTraining',
  Evaluating = 'Evaluating',
  Evaluated = 'Evaluated',
}

export enum DashboardSection {
  Workbench = 'workbench',
  BatchIngestion = 'batch',
  Conversation = 'conversation',
  AspectDiscovery = 'aspect-discovery',
  TemporalIntelligence = 'temporal-intelligence',
  ComparativeIntelligence = 'comparative-intelligence',
  ExplainabilityExplorer = 'explainability-explorer',
  Benchmarks = 'benchmarks',
  History = 'history',
  Diagnostics = 'diagnostics',
}

export interface ExplorerSpan {
  id: string;
  phrase: string;
  category: SpanHighlightCategory;
  classification: string;
  associatedAspect: string | null;
  explanation: string;
  attributionSource: 'Verified Span Match' | 'Model Attribution';
  startOffset: number;
  endOffset: number;
}

export interface AnalyzedAspectOutput {
  id: string;
  aspectTerm: string | null;
  aspectCategory: string;
  isImplicit: boolean;
  opinionExpression: string;
  sentiment: AspectSentiment;
  startOffset: number;
  endOffset: number;
  evidencePhrase?: string;
  evidenceStartOffset?: number;
  evidenceEndOffset?: number;
  explanation?: string;
  sentimentScore?: number | null;
  confidenceEstimate?: number | null;
  confidenceCalibrationType?: ConfidenceCalibrationType;
  evidenceStrength?: EvidenceStrength;
  contextualMarkers?: ContextualMarker[];
  isAmbiguous?: boolean;
  abstained?: boolean;
  abstentionReason?: string | null;
}

export interface PredictionReliabilityReport {
  modelConfidence: number | null;
  modelConfidenceLabel: string;
  confidenceCalibrationType: ConfidenceCalibrationType;
  confidenceExplanation: string;
  evidenceStrength: EvidenceStrength;
  evidenceCoverageRatio: number;
  lowConfidenceWarning: boolean;
  ambiguousAspectCount: number;
  abstained: boolean;
  abstentionReason: string | null;
  contextualModifiers: ContextualMarker[];
}

export interface StatementAnalysisOutput {
  analysisId?: string;
  statementId: string;
  speaker?: string | null;
  timestamp?: string | null;
  entity?: string | null;
  originalText: string;
  overallSentiment: OverallSentiment;
  uncertaintyLevel: UncertaintyLevel;
  uncertaintyReason: string | null;
  explanation: string;
  commentTypes: string[];
  tone: string;
  emotion: string;
  primaryEmotion: string | null;
  communicationIntent: string;
  aspects: AnalyzedAspectOutput[];
  highlightedSpans: ExplorerSpan[];
  reliability?: PredictionReliabilityReport;
  languageAnalysis: {
    detectedLanguage: string;
    sarcasmOrIrony: SarcasmStatus;
    sarcasmNote: string | null;
    containsNegation: boolean;
    containsDoubleNegative: boolean;
    negationNote: string | null;
    figurativeOrImplicitNote: string | null;
    confidenceScore: number | null;
    confidenceStatus: string;
  };
  insights: {
    interpretation: string;
    positiveExpressions: string[];
    negativeExpressions: string[];
    ambiguityNote: string | null;
  };
}

export interface SingleAnalyzeResponse {
  ok: boolean;
  analysisId?: string;
  providerName?: string;
  isApiBased?: boolean;
  processingTimeMs?: number;
  result?: StatementAnalysisOutput;
  errorCode?: string;
  errorMessage?: string;
}

export interface RawStatementInputRow {
  rowNumber: number;
  statementId: string;
  speaker: string | null;
  timestamp: string | null;
  entity?: string | null;
  text: string;
  isValid: boolean;
  isDuplicate: boolean;
  validationError: string | null;
}

export interface ParsedCsvDocument {
  fileName: string;
  fileSizeBytes: number;
  headers: string[];
  rawRows: string[][];
  autoDetectedColumn: string | null;
  selectedColumn: string | null;
  idColumn: string | null;
  speakerColumn: string | null;
  timestampColumn: string | null;
  entityColumn: string | null;
  fatalError: string | null;
}

export interface CsvDatasetPreview {
  fileName: string;
  fileSizeBytes: number;
  headers: string[];
  selectedColumn: string | null;
  speakerColumn: string | null;
  timestampColumn: string | null;
  entityColumn: string | null;
  autoDetected: boolean;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  invalidRows: number;
  rows: RawStatementInputRow[];
  fatalError: string | null;
}

export interface LabelCountEntry {
  label: string;
  count: number;
}

export interface AspectSummaryEntry {
  aspectCategory: string;
  positiveCount: number;
  negativeCount: number;
  neutralCount: number;
  totalMentions: number;
}

export interface BatchRowError {
  statementId: string;
  text: string;
  error: string;
}

export interface BatchAnalysisResult {
  ok: boolean;
  datasetId: string;
  datasetName: string;
  inputMethod: 'csv_upload' | 'manual_batch';
  providerName: string;
  isApiBased: boolean;
  analyzedAt: string;
  totalSubmitted: number;
  failedCount: number;
  failedRows: BatchRowError[];
  skippedCount: number;
  processingTimeMs: number;
  totalStatementsAnalyzed: number;
  totalAspectsExtracted: number;
  sentimentCounts: Record<OverallSentiment, number>;
  sarcasmDetectedCount: number;
  negationCount: number;
  commentTypeSummary: LabelCountEntry[];
  toneSummary: LabelCountEntry[];
  emotionSummary: LabelCountEntry[];
  intentSummary: LabelCountEntry[];
  aspectSummary: AspectSummaryEntry[];
  mostPositiveAspects: AspectSummaryEntry[];
  mostNegativeAspects: AspectSummaryEntry[];
  results: StatementAnalysisOutput[];
}

export interface ConversationMessageInput {
  messageId: string;
  speaker: string | null;
  timestamp: string | null;
  text: string;
}

export interface ConversationMessageAnalysis {
  messageId: string;
  index: number;
  speaker: string | null;
  timestamp: string | null;
  text: string;
  sentiment: OverallSentiment;
  sentimentTrendScore: number;
  commentTypes: string[];
  tone: string;
  emotion: string;
  communicationIntent: string;
  aspects: AnalyzedAspectOutput[];
  sarcasmOrIrony: SarcasmStatus;
  explanation: string;
  reliability?: PredictionReliabilityReport;
}

export interface ConversationAnalysisResult {
  conversationId: string;
  title: string;
  analyzedAt: string;
  totalMessages: number;
  hasExplicitSpeakers: boolean;
  providerName: string;
  isApiBased: boolean;
  processingTimeMs: number;
  overallSummary: string;
  sentimentTrendSummary: string;
  emotionalToneShifts: string[];
  repeatedTopics: Array<{
    topic: string;
    mentionCount: number;
    dominantSentiment: OverallSentiment;
  }>;
  mainPositiveSubjects: string[];
  mainNegativeSubjects: string[];
  disagreementPoints: string[];
  disclaimer: string;
  messages: ConversationMessageAnalysis[];
}

export interface SemanticSearchMatch {
  statementId: string;
  text: string;
  overallSentiment: OverallSentiment;
  similarityScore: number;
}

export interface TopicClusterResult {
  clusterId: string;
  approximateLabel: string;
  statementCount: number;
  representativeExamples: Array<{
    statementId: string;
    text: string;
    overallSentiment: OverallSentiment;
  }>;
  sentimentDistribution: Record<OverallSentiment, number>;
  disclaimer: string;
}

// Adaptive Aspect Discovery (AspectIQ 3.0)
export interface AspectClusterMember {
  memberId: string;
  statementId: string;
  expression: string;
  originalText: string;
  sentiment: AspectSentiment | OverallSentiment;
  similarityToCentroid: number;
}

export interface DiscoveredAspectCluster {
  clusterId: string;
  aspectName: string;
  status: 'active' | 'rejected' | 'merged';
  size: number;
  cohesionScore: number;
  representativePhrases: string[];
  sentimentDistribution: Record<'Positive' | 'Negative' | 'Neutral' | 'Mixed', number>;
  members: AspectClusterMember[];
}

export interface AspectDiscoveryRun {
  runId: string;
  createdAt: string;
  datasetName: string;
  embeddingModel: string;
  totalExpressionsClustered: number;
  kSelected: number;
  meanSilhouetteScore: number | null;
  methodologyExplanation: string;
  clusters: DiscoveredAspectCluster[];
}

// Temporal Aspect Intelligence (AspectIQ 3.0)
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
  granularity: 'day' | 'week' | 'month';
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

// Comparative Intelligence (AspectIQ 3.0)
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

// Human Feedback & Adaptive Improvement (AspectIQ 3.0)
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

export interface PredictionFeedbackRecord {
  id: string;
  createdAt: string;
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

// Evaluation Lab & Diagnostics (AspectIQ 3.0)
export interface PerClassMetrics {
  label: string;
  precision: number;
  recall: number;
  f1Score: number;
  support: number;
}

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

export interface StoredBatchSummary {
  batchId: string;
  createdAt: string;
  datasetName: string;
  inputMethod: string;
  totalRecords: number;
  successCount: number;
  failedCount: number;
  payload: BatchAnalysisResult;
}

export interface ModelArchitectureSpec {
  id: string;
  name: string;
  family: 'Classical ML' | 'Deep Learning' | 'Transformer' | 'API LLM';
  datasetTrack: string;
  inputRepresentation: string;
  purpose: string;
  inferenceStatus:
    | 'Active Local Trainable'
    | 'Active Internal API Provider'
    | 'Active Local Deterministic'
    | 'Requires Python PyTorch Runtime';
  evaluationState: EvaluationState;
}

export interface SystemDiagnosticsReport {
  status: string;
  runtime: string;
  activeBackend: string;
  secondaryPythonBackendNote: string;
  inferenceReady: boolean;
  embeddingsReady: boolean;
  providerName: string;
  embeddingModel: string;
  storageEngine: string;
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
  recentLogs: Array<{
    id: string;
    timestamp: string;
    operation: string;
    modelName: string;
    status: 'success' | 'error';
    latencyMs: number;
    promptTokens: number | null;
    outputTokens: number | null;
    errorMessage: string | null;
  }>;
  privacyNotice: string;
  calibrationPolicy: string;
}
