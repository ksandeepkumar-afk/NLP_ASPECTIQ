/**
 * AspectIQ — Core Frontend Domain Types
 * Covers Statement Analyzer, Batch Intelligence, Conversation Analyzer,
 * Aspect Discovery, Temporal Intelligence, and Analysis History.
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

export enum DashboardSection {
  Workbench = 'workbench',
  BatchIngestion = 'batch',
  Conversation = 'conversation',
  AspectDiscovery = 'aspect-discovery',
  TemporalIntelligence = 'temporal-intelligence',
  History = 'history',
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
  rawTimestamp?: string | null;
  timestampStatus?: 'valid' | 'missing' | 'invalid';
  timestampError?: string | null;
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

export interface CsvTimestampValidationError {
  rowNumber: number;
  statementId: string;
  rawTimestamp: string;
  error: string;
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
  validTimestampRows: number;
  missingTimestampRows: number;
  invalidTimestampRows: number;
  timestampErrors: CsvTimestampValidationError[];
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
  timestampAudit?: {
    hasIndividualTimestamps: boolean;
    validTimestampCount: number;
    missingTimestampCount: number;
    invalidTimestampCount: number;
    invalidTimestampSamples: Array<{
      statementId: string;
      rawTimestamp: string;
      reason: string;
    }>;
  };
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
  neutralRatePct: number;
  mixedRatePct: number;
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
  earlyPositivePct: number;
  latePositivePct: number;
  positiveRateDeltaPct: number;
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

export interface TemporalPeriodComparisonSummary {
  periodALabel: string;
  periodBLabel: string;
  periodACount: number;
  periodBCount: number;
  periodASentimentCounts: Record<OverallSentiment, number>;
  periodBSentimentCounts: Record<OverallSentiment, number>;
  periodAPositivePct: number;
  periodANegativePct: number;
  periodANeutralPct: number;
  periodAMixedPct: number;
  periodBPositivePct: number;
  periodBNegativePct: number;
  periodBNeutralPct: number;
  periodBMixedPct: number;
  positiveDeltaPct: number;
  negativeDeltaPct: number;
}

export interface TemporalAspectSeriesItem {
  aspectCategory: string;
  totalMentions: number;
  positiveCount: number;
  negativeCount: number;
  neutralCount: number;
  points: Array<{
    periodKey: string;
    periodLabel: string;
    mentions: number;
    positive: number;
    negative: number;
    neutral: number;
  }>;
}

export interface BatchLevelTimestampInfo {
  batchId: string;
  datasetName: string;
  analyzedAt: string;
  totalStatements: number;
  validIndividualCount: number;
  missingIndividualCount: number;
  invalidIndividualCount: number;
}

export interface TemporalAnalysisReport {
  granularity: 'day' | 'week' | 'month';
  totalRecordsInspected: number;
  validTimestampCount: number;
  parsedTimestampCount: number;
  filteredOutByCriteriaCount: number;
  missingTimestampCount: number;
  invalidTimestampCount: number;
  invalidTimestampExamples: string[];
  invalidTimestampDetails: Array<{
    statementId: string;
    rawTimestamp: string;
    reason: string;
  }>;
  earliestDate: string | null;
  latestDate: string | null;
  periodALabel: string | null;
  periodBLabel: string | null;
  periodSummary: TemporalPeriodComparisonSummary | null;
  buckets: TemporalBucketPoint[];
  topAspectsSeries: TemporalAspectSeriesItem[];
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
  batchLevelFallback: {
    batchesWithoutIndividualTimestamps: BatchLevelTimestampInfo[];
    limitationNote: string | null;
  };
  methodologyNote: string;
  causationCaveat: string;
}

// Human Feedback & Records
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
