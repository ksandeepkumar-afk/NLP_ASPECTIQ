/**
 * AspectIQ 3.0 — Core Inference, Explainability & Reliability Domain Contracts
 * Decouples statement, aspect, conversation, discovery, temporal, comparative,
 * evaluation, and diagnostic models from HTTP routes and persistence layers.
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
  // AspectIQ 3.0 Evidence-Based Explainability & Uncertainty Fields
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

export interface BatchStatementInput {
  statementId: string;
  text: string;
  speaker?: string | null;
  timestamp?: string | null;
  entity?: string | null;
}

export interface BatchRowError {
  statementId: string;
  text: string;
  error: string;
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

export interface StatementInferenceProvider {
  readonly providerName: string;
  readonly isApiBased: boolean;
  isAvailable(): boolean;
  analyzeStatement(statementId: string, text: string): Promise<StatementAnalysisOutput>;
  analyzeBatch(inputs: BatchStatementInput[]): Promise<StatementAnalysisOutput[]>;
}
