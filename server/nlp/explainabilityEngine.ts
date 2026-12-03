/**
 * AspectIQ 3.0 — Evidence-Based Explainability & Uncertainty-Aware Reliability Engine
 *
 * Enforces:
 * 1. Verbatim evidence grounding in originalText (never invented phrases).
 * 2. Pronoun & hallucinated-aspect suppression.
 * 3. Deterministic detection of negation, double negatives, intensifiers, contrast, and conditionals.
 * 4. Strict separation between Model Confidence (calibrated vs heuristic estimate) and Evidence Strength.
 * 5. Low-confidence warnings, ambiguous aspect detection, and abstention when evidence is inadequate.
 */

import { segmentIntoClauses, tokenizeClause } from './tokenizer.ts';
import type {
  AnalyzedAspectOutput,
  ContextualMarker,
  EvidenceStrength,
  ExplorerSpan,
  OverallSentiment,
  PredictionReliabilityReport,
  SarcasmStatus,
  UncertaintyLevel,
} from '../services/inferenceProvider.ts';

const NEGATION_REGEX =
  /\b(not|no|never|neither|nor|nothing|nowhere|hardly|scarcely|barely|without|n't|cannot|can't|won't|don't|doesn't|didn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|wouldn't|couldn't|shouldn't|mustn't)\b/gi;

const INTENSIFIER_REGEX =
  /\b(very|extremely|incredibly|excessively|noticeably|really|too|so|quite|highly|completely|totally|utterly|super|remarkably)\b/gi;

const CONTRAST_REGEX =
  /\b(but|however|though|although|yet|whereas|despite|unfortunately|nevertheless|nonetheless|while)\b/gi;

const CONDITIONAL_HEDGE_REGEX =
  /\b(maybe|perhaps|might|could be|seems|seem|somewhat|kind of|sort of|apparently|supposedly|probably|if)\b/gi;

export function findVerbatimOffsets(
  text: string,
  phrase: string | null | undefined
): { startOffset: number; endOffset: number } {
  if (!phrase || !phrase.trim()) return { startOffset: 0, endOffset: 0 };
  const clean = phrase.trim();
  const exact = text.indexOf(clean);
  if (exact !== -1) {
    return { startOffset: exact, endOffset: exact + clean.length };
  }
  const lower = text.toLowerCase().indexOf(clean.toLowerCase());
  if (lower !== -1) {
    return { startOffset: lower, endOffset: lower + clean.length };
  }
  return { startOffset: 0, endOffset: 0 };
}

function collectRegexMatches(text: string, regex: RegExp): Array<{ phrase: string; start: number; end: number }> {
  const results: Array<{ phrase: string; start: number; end: number }> = [];
  const cloned = new RegExp(regex.source, regex.flags);
  let m: RegExpExecArray | null;
  while ((m = cloned.exec(text)) !== null) {
    results.push({
      phrase: m[0],
      start: m.index,
      end: m.index + m[0].length,
    });
  }
  return results;
}

export function extractStatementContextualMarkers(params: {
  text: string;
  sarcasmOrIrony: SarcasmStatus;
  sarcasmNote: string | null;
  containsDoubleNegative: boolean;
}): ContextualMarker[] {
  const markers: ContextualMarker[] = [];
  const seen = new Set<string>();

  const addUnique = (marker: ContextualMarker) => {
    const key = `${marker.type}:${marker.phrase.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      markers.push(marker);
    }
  };

  for (const m of collectRegexMatches(params.text, NEGATION_REGEX)) {
    addUnique({
      type: 'negation',
      phrase: m.phrase,
      note: `Negation marker "${m.phrase}" can invert or attenuate nearby polarity.`,
    });
  }

  if (params.containsDoubleNegative) {
    addUnique({
      type: 'double_negative',
      phrase: 'double negation',
      note: 'Double negative / litotes construction detected; polarity may resolve positively or softly.',
    });
  }

  for (const m of collectRegexMatches(params.text, INTENSIFIER_REGEX)) {
    addUnique({
      type: 'intensifier',
      phrase: m.phrase,
      note: `Degree modifier "${m.phrase}" amplifies opinion strength.`,
    });
  }

  for (const m of collectRegexMatches(params.text, CONTRAST_REGEX)) {
    addUnique({
      type: 'contrast',
      phrase: m.phrase,
      note: `Discourse contrast marker "${m.phrase}" introduces multi-clause tension or mixed sentiment.`,
    });
  }

  for (const m of collectRegexMatches(params.text, CONDITIONAL_HEDGE_REGEX)) {
    addUnique({
      type: 'conditional',
      phrase: m.phrase,
      note: `Hedging or conditional cue "${m.phrase}" reduces certainty.`,
    });
  }

  if (params.sarcasmOrIrony !== 'Not Detected') {
    addUnique({
      type: 'sarcasm',
      phrase: params.sarcasmOrIrony === 'Detected' ? 'Sarcasm / Irony' : 'Possible Irony',
      note:
        params.sarcasmNote ||
        'Surface wording contrasts with implied negative or ironic outcome.',
    });
  }

  return markers;
}

/**
 * Finds the best verbatim evidence substring in originalText covering both
 * the aspect term (if explicit) and opinion expression within the same local clause.
 */
function groundAspectEvidenceSpan(params: {
  text: string;
  aspectTerm: string | null;
  opinionExpression: string;
  modelEvidencePhrase?: string | null;
}): {
  evidencePhrase: string;
  startOffset: number;
  endOffset: number;
  isVerbatimGrounded: boolean;
} {
  const { text, aspectTerm, opinionExpression, modelEvidencePhrase } = params;

  // 1. If the model provided an evidence phrase verbatim in originalText that spans >= 3 chars, verify it
  if (modelEvidencePhrase && modelEvidencePhrase.trim().length >= 3) {
    const modelOffsets = findVerbatimOffsets(text, modelEvidencePhrase);
    if (modelOffsets.endOffset > modelOffsets.startOffset) {
      return {
        evidencePhrase: text.slice(modelOffsets.startOffset, modelOffsets.endOffset),
        startOffset: modelOffsets.startOffset,
        endOffset: modelOffsets.endOffset,
        isVerbatimGrounded: true,
      };
    }
  }

  const termOffsets = findVerbatimOffsets(text, aspectTerm);
  const opOffsets = findVerbatimOffsets(text, opinionExpression);
  const hasTerm = termOffsets.endOffset > termOffsets.startOffset;
  const hasOp = opOffsets.endOffset > opOffsets.startOffset;

  // 2. If both aspectTerm and opinionExpression appear close together (e.g. same clause <= 90 chars apart), merge span
  if (hasTerm && hasOp) {
    const minStart = Math.min(termOffsets.startOffset, opOffsets.startOffset);
    const maxEnd = Math.max(termOffsets.endOffset, opOffsets.endOffset);
    if (maxEnd - minStart <= 110) {
      return {
        evidencePhrase: text.slice(minStart, maxEnd),
        startOffset: minStart,
        endOffset: maxEnd,
        isVerbatimGrounded: true,
      };
    }
  }

  // 3. Fall back to the local discourse clause containing the term or opinion
  const clauses = segmentIntoClauses(text);
  const anchorStart = hasOp ? opOffsets.startOffset : hasTerm ? termOffsets.startOffset : -1;
  if (anchorStart >= 0 && clauses.length > 0) {
    const containing = clauses.find(
      (c) => anchorStart >= c.startOffset && anchorStart <= c.endOffset
    );
    if (containing) {
      return {
        evidencePhrase: containing.text,
        startOffset: containing.startOffset,
        endOffset: containing.endOffset,
        isVerbatimGrounded: true,
      };
    }
  }

  if (hasOp) {
    return {
      evidencePhrase: text.slice(opOffsets.startOffset, opOffsets.endOffset),
      startOffset: opOffsets.startOffset,
      endOffset: opOffsets.endOffset,
      isVerbatimGrounded: true,
    };
  }

  if (hasTerm) {
    return {
      evidencePhrase: text.slice(termOffsets.startOffset, termOffsets.endOffset),
      startOffset: termOffsets.startOffset,
      endOffset: termOffsets.endOffset,
      isVerbatimGrounded: true,
    };
  }

  return {
    evidencePhrase: '',
    startOffset: 0,
    endOffset: 0,
    isVerbatimGrounded: false,
  };
}

export function enrichAspectsAndReliability(params: {
  text: string;
  overallSentiment: OverallSentiment;
  uncertaintyLevel: UncertaintyLevel;
  uncertaintyReason: string | null;
  sarcasmOrIrony: SarcasmStatus;
  sarcasmNote: string | null;
  containsNegation: boolean;
  containsDoubleNegative: boolean;
  aspects: Array<
    AnalyzedAspectOutput & {
      rawEvidencePhrase?: string | null;
      rawExplanation?: string | null;
    }
  >;
  highlightedSpans: ExplorerSpan[];
  isLocalCalibratedModel?: boolean;
  localCalibratedConfidence?: number | null;
}): {
  aspects: AnalyzedAspectOutput[];
  reliability: PredictionReliabilityReport;
} {
  const statementModifiers = extractStatementContextualMarkers({
    text: params.text,
    sarcasmOrIrony: params.sarcasmOrIrony,
    sarcasmNote: params.sarcasmNote,
    containsDoubleNegative: params.containsDoubleNegative,
  });

  const enrichedAspects: AnalyzedAspectOutput[] = [];

  for (const asp of params.aspects) {
    const grounded = groundAspectEvidenceSpan({
      text: params.text,
      aspectTerm: asp.aspectTerm,
      opinionExpression: asp.opinionExpression,
      modelEvidencePhrase: asp.rawEvidencePhrase,
    });

    // Check overlap of opinion tokens with originalText even if opinion phrasing slightly paraphrased
    const opTokens = tokenizeClause(asp.opinionExpression).filter((t) => t.length >= 3);
    const textTokens = new Set(tokenizeClause(params.text));
    const tokenHits = opTokens.filter((t) => textTokens.has(t)).length;
    const hasPartialTokenGround = opTokens.length > 0 && tokenHits > 0;

    // Reject completely ungrounded hallucinated aspects (no explicit span, no opinion span, no token overlap)
    if (!grounded.isVerbatimGrounded && !hasPartialTokenGround) {
      continue;
    }

    const localSpanText = grounded.evidencePhrase || params.text;
    const aspectMarkers = extractStatementContextualMarkers({
      text: localSpanText,
      sarcasmOrIrony: params.sarcasmOrIrony,
      sarcasmNote: params.sarcasmNote,
      containsDoubleNegative: params.containsDoubleNegative,
    });

    if (asp.isImplicit) {
      aspectMarkers.push({
        type: 'implicit_target',
        phrase: asp.aspectCategory,
        note: `Target category "${asp.aspectCategory}" inferred from opinion context without an explicit noun.`,
      });
    }

    const hasNegOrHedge = aspectMarkers.some(
      (m) => m.type === 'negation' || m.type === 'conditional' || m.type === 'sarcasm'
    );
    const isAmbiguous =
      params.uncertaintyLevel === 'High' ||
      params.sarcasmOrIrony === 'Uncertain' ||
      (!grounded.isVerbatimGrounded && asp.isImplicit) ||
      (asp.sentiment === 'Neutral' && hasNegOrHedge);

    let evidenceStrength: EvidenceStrength = 'Insufficient';
    if (grounded.isVerbatimGrounded && !asp.isImplicit && asp.opinionExpression !== '--') {
      evidenceStrength = isAmbiguous ? 'Moderate' : 'Strong';
    } else if (grounded.isVerbatimGrounded || hasPartialTokenGround) {
      evidenceStrength = isAmbiguous ? 'Weak' : 'Moderate';
    }

    const abstained =
      evidenceStrength === 'Insufficient' ||
      (params.uncertaintyLevel === 'High' && evidenceStrength === 'Weak');

    const abstentionReason = abstained
      ? 'Insufficient verbatim opinion evidence in the source text to make a reliable aspect-level determination.'
      : null;

    // Heuristic estimate (explicitly tagged as uncalibrated unless local calibrated model is used)
    let confidenceEstimate: number | null = null;
    if (params.isLocalCalibratedModel && params.localCalibratedConfidence !== undefined) {
      confidenceEstimate = params.localCalibratedConfidence;
    } else {
      const base =
        evidenceStrength === 'Strong'
          ? 0.86
          : evidenceStrength === 'Moderate'
          ? 0.72
          : evidenceStrength === 'Weak'
          ? 0.52
          : 0.35;
      const penalty =
        (params.uncertaintyLevel === 'High' ? 0.16 : params.uncertaintyLevel === 'Moderate' ? 0.08 : 0) +
        (params.sarcasmOrIrony === 'Uncertain' ? 0.08 : 0);
      confidenceEstimate = Number(Math.max(0.25, Math.min(0.95, base - penalty)).toFixed(2));
    }

    const markerSummary =
      aspectMarkers.length > 0
        ? ` Contextual cues: ${aspectMarkers.map((m) => `${m.type} ("${m.phrase}")`).join(', ')}.`
        : '';

    const groundedExplanation =
      asp.rawExplanation && asp.rawExplanation.trim().length > 10
        ? `${asp.rawExplanation.trim()}${
            grounded.isVerbatimGrounded ? ` Grounded in "${grounded.evidencePhrase}".` : ''
          }`
        : grounded.isVerbatimGrounded
        ? `${
            asp.isImplicit
              ? `Implicit aspect "${asp.aspectCategory}"`
              : `Explicit aspect "${asp.aspectTerm}"`
          } is evaluated as ${asp.sentiment} via "${asp.opinionExpression}" based on "${
            grounded.evidencePhrase
          }".${markerSummary}`
        : `Tentative ${asp.sentiment} inference for "${asp.aspectCategory}" based on partial lexical overlap.${markerSummary}`;

    const cleanOut: AnalyzedAspectOutput = {
      id: asp.id,
      aspectTerm: asp.aspectTerm,
      aspectCategory: asp.aspectCategory,
      isImplicit: asp.isImplicit,
      opinionExpression: asp.opinionExpression,
      sentiment: asp.sentiment,
      startOffset: asp.startOffset,
      endOffset: asp.endOffset,
      evidencePhrase: grounded.evidencePhrase || asp.opinionExpression,
      evidenceStartOffset: grounded.startOffset,
      evidenceEndOffset: grounded.endOffset,
      explanation: groundedExplanation,
      sentimentScore: params.isLocalCalibratedModel
        ? asp.sentiment === 'Positive'
          ? confidenceEstimate
          : asp.sentiment === 'Negative'
          ? -(confidenceEstimate ?? 0)
          : 0
        : null,
      confidenceEstimate,
      confidenceCalibrationType: params.isLocalCalibratedModel
        ? 'calibrated_softmax'
        : 'heuristic_evidence_estimate',
      evidenceStrength,
      contextualMarkers: aspectMarkers,
      isAmbiguous,
      abstained,
      abstentionReason,
    };

    enrichedAspects.push(cleanOut);
  }

  // Statement-level Reliability Assessment
  const tokenCount = tokenizeClause(params.text).length;
  const groundedAspectCount = enrichedAspects.filter(
    (a) => a.evidenceStrength === 'Strong' || a.evidenceStrength === 'Moderate'
  ).length;
  const groundedSpanCount = params.highlightedSpans.filter(
    (s) => s.endOffset > s.startOffset
  ).length;

  const evidenceCoverageRatio =
    enrichedAspects.length > 0
      ? Number((groundedAspectCount / enrichedAspects.length).toFixed(2))
      : groundedSpanCount > 0
      ? 1
      : 0;

  let overallEvidenceStrength: EvidenceStrength = 'Moderate';
  if (tokenCount < 2 || (params.uncertaintyLevel === 'High' && groundedSpanCount === 0)) {
    overallEvidenceStrength = 'Insufficient';
  } else if (
    (groundedAspectCount > 0 && groundedAspectCount === enrichedAspects.length) ||
    groundedSpanCount >= 2
  ) {
    overallEvidenceStrength = params.uncertaintyLevel === 'Low' ? 'Strong' : 'Moderate';
  } else if (groundedSpanCount === 0 && enrichedAspects.length === 0) {
    overallEvidenceStrength = params.overallSentiment === 'Neutral' ? 'Moderate' : 'Weak';
  }

  const ambiguousAspectCount = enrichedAspects.filter((a) => a.isAmbiguous).length;

  const statementAbstained =
    overallEvidenceStrength === 'Insufficient' ||
    (params.uncertaintyLevel === 'High' &&
      params.overallSentiment !== 'Neutral' &&
      groundedSpanCount === 0 &&
      enrichedAspects.length === 0);

  let modelConfidence: number | null = null;
  if (params.isLocalCalibratedModel && params.localCalibratedConfidence !== undefined) {
    modelConfidence = params.localCalibratedConfidence;
  } else if (enrichedAspects.length > 0) {
    const avg =
      enrichedAspects.reduce((acc, a) => acc + (a.confidenceEstimate ?? 0.5), 0) /
      enrichedAspects.length;
    modelConfidence = Number(avg.toFixed(2));
  } else {
    const base =
      overallEvidenceStrength === 'Strong'
        ? 0.85
        : overallEvidenceStrength === 'Moderate'
        ? 0.7
        : overallEvidenceStrength === 'Weak'
        ? 0.5
        : 0.3;
    const adj =
      params.uncertaintyLevel === 'High' ? -0.18 : params.uncertaintyLevel === 'Moderate' ? -0.08 : 0;
    modelConfidence = Number(Math.max(0.25, Math.min(0.92, base + adj)).toFixed(2));
  }

  const lowConfidenceWarning =
    statementAbstained ||
    params.uncertaintyLevel !== 'Low' ||
    (modelConfidence !== null && modelConfidence < 0.65) ||
    ambiguousAspectCount > 0 ||
    overallEvidenceStrength === 'Weak' ||
    overallEvidenceStrength === 'Insufficient';

  const abstentionReason = statementAbstained
    ? params.uncertaintyReason ||
      'Text lacks sufficient verbatim sentiment or aspect evidence for a reliable prediction; abstaining from strong claims.'
    : null;

  const confidenceCalibrationType = params.isLocalCalibratedModel
    ? 'calibrated_softmax'
    : 'heuristic_evidence_estimate';

  const modelConfidenceLabel = params.isLocalCalibratedModel
    ? `Calibrated Softmax (${((modelConfidence ?? 0) * 100).toFixed(1)}%)`
    : `Heuristic Estimate (~${Math.round((modelConfidence ?? 0.5) * 100)}%, uncalibrated)`;

  const confidenceExplanation = params.isLocalCalibratedModel
    ? 'Derived from multinomial logistic/Naive Bayes softmax posterior probability.'
    : 'API LLMs do not expose calibrated token-level class probabilities. This heuristic estimate is derived from verbatim span grounding ratio, opinion token alignment, sarcasm ambiguity, and uncertainty cues—kept separate from Evidence Strength.';

  return {
    aspects: enrichedAspects,
    reliability: {
      modelConfidence,
      modelConfidenceLabel,
      confidenceCalibrationType,
      confidenceExplanation,
      evidenceStrength: overallEvidenceStrength,
      evidenceCoverageRatio,
      lowConfidenceWarning,
      ambiguousAspectCount,
      abstained: statementAbstained,
      abstentionReason,
      contextualModifiers: statementModifiers,
    },
  };
}
