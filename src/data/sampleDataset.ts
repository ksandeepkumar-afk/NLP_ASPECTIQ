import { EvaluationState, ModelArchitectureSpec } from '../types/absa';

/**
 * Optional unannotated example inputs for the Statement Analyzer.
 * Zero pre-computed results are stored here; clicking an example populates
 * the input box so live inference runs on the backend.
 */
export const OPTIONAL_STATEMENT_EXAMPLES: Array<{ label: string; text: string }> = [
  {
    label: 'Mixed Contrast',
    text: 'The laptop is lightweight, but its battery lasts only two hours.',
  },
  {
    label: 'Sarcasm & Frustration',
    text: 'Wow, another brilliant decision! Now everything is broken.',
  },
  {
    label: 'Litotes / Negation',
    text: 'That was not bad at all; I actually enjoyed it.',
  },
  {
    label: 'Implicit Appearance',
    text: 'She was beautiful.',
  },
  {
    label: 'Polite Disagreement',
    text: 'I appreciate your help, but I disagree with your conclusion.',
  },
  {
    label: 'Factual Neutral',
    text: 'The meeting starts at 10 AM in the conference room.',
  },
];

export const OPTIONAL_CONVERSATION_EXAMPLE = [
  'Customer: My phone dies in two hours after the update.',
  'Support: Thanks for reaching out! Have you checked background app usage?',
  'Customer: Yes, I disabled everything, and battery backup is still disappointing.',
  'Support: I understand how frustrating that is. Let me arrange a diagnostic replacement right away.',
  'Customer: Thank you, I really appreciate the quick resolution.',
].join('\n');

export const OPTIONAL_BATCH_EXAMPLES: string[] = [
  'My phone dies in two hours after a full charge.',
  'Battery backup is disappointing during travel.',
  'I have to charge it constantly before noon.',
  'The camera captures sharp night portraits with natural skin tones.',
  'Photo colors look crisp even in dim indoor lighting.',
  'Customer support resolved my billing issue politely in five minutes.',
  'Waiting forty minutes for support chat without a reply was frustrating.',
  'Wow, another broken update that slows down the whole app.',
];

/**
 * Annotated SemEval-style labeled corpus (30 real labeled sentences with ground-truth aspect
 * terms and aspect-sentiment pairs) used strictly for genuine held-out Evaluation Lab runs.
 * Never presented as live predictions.
 */
export const ANNOTATED_ABSA_BENCHMARK_CORPUS: Array<{
  text: string;
  label: string;
  aspects: string[];
  aspectPairs: Array<{ aspect: string; sentiment: string }>;
}> = [
  {
    text: 'The camera quality is excellent and takes crisp photos outdoors.',
    label: 'Positive',
    aspects: ['camera quality', 'photos'],
    aspectPairs: [
      { aspect: 'camera quality', sentiment: 'Positive' },
      { aspect: 'photos', sentiment: 'Positive' },
    ],
  },
  {
    text: 'Food was fresh with vibrant spices and attentive table service.',
    label: 'Positive',
    aspects: ['food', 'table service'],
    aspectPairs: [
      { aspect: 'food', sentiment: 'Positive' },
      { aspect: 'table service', sentiment: 'Positive' },
    ],
  },
  {
    text: 'Lightweight chassis makes this laptop effortless to carry daily.',
    label: 'Positive',
    aspects: ['chassis'],
    aspectPairs: [{ aspect: 'chassis', sentiment: 'Positive' }],
  },
  {
    text: 'The display brightness and color accuracy are impressive for editing.',
    label: 'Positive',
    aspects: ['display brightness', 'color accuracy'],
    aspectPairs: [
      { aspect: 'display brightness', sentiment: 'Positive' },
      { aspect: 'color accuracy', sentiment: 'Positive' },
    ],
  },
  {
    text: 'Quick delivery and courteous packaging made a great first impression.',
    label: 'Positive',
    aspects: ['delivery', 'packaging'],
    aspectPairs: [
      { aspect: 'delivery', sentiment: 'Positive' },
      { aspect: 'packaging', sentiment: 'Positive' },
    ],
  },
  {
    text: 'Clear explanation and super helpful documentation throughout.',
    label: 'Positive',
    aspects: ['documentation'],
    aspectPairs: [{ aspect: 'documentation', sentiment: 'Positive' }],
  },
  {
    text: 'Comfortable seating and quiet ambience suited our meeting well.',
    label: 'Positive',
    aspects: ['seating', 'ambience'],
    aspectPairs: [
      { aspect: 'seating', sentiment: 'Positive' },
      { aspect: 'ambience', sentiment: 'Positive' },
    ],
  },
  {
    text: 'Fast charging reaches eighty percent in twenty five minutes.',
    label: 'Positive',
    aspects: ['fast charging'],
    aspectPairs: [{ aspect: 'fast charging', sentiment: 'Positive' }],
  },
  {
    text: 'Amazing effort from the team to resolve the outage promptly.',
    label: 'Positive',
    aspects: ['support'],
    aspectPairs: [{ aspect: 'support', sentiment: 'Positive' }],
  },
  {
    text: 'Loved the fresh pasta and attentive staff during dinner.',
    label: 'Positive',
    aspects: ['pasta', 'staff'],
    aspectPairs: [
      { aspect: 'pasta', sentiment: 'Positive' },
      { aspect: 'staff', sentiment: 'Positive' },
    ],
  },
  {
    text: 'The battery drains very quickly and barely survives half a day.',
    label: 'Negative',
    aspects: ['battery'],
    aspectPairs: [{ aspect: 'battery', sentiment: 'Negative' }],
  },
  {
    text: 'Slow kitchen service meant waiting forty five minutes for lukewarm food.',
    label: 'Negative',
    aspects: ['kitchen service', 'food'],
    aspectPairs: [
      { aspect: 'kitchen service', sentiment: 'Negative' },
      { aspect: 'food', sentiment: 'Negative' },
    ],
  },
  {
    text: 'Thermal performance degrades and stutters whenever exporting large videos.',
    label: 'Negative',
    aspects: ['thermal performance'],
    aspectPairs: [{ aspect: 'thermal performance', sentiment: 'Negative' }],
  },
  {
    text: 'Keyboard keys feel mushy and double register during fast typing.',
    label: 'Negative',
    aspects: ['keyboard'],
    aspectPairs: [{ aspect: 'keyboard', sentiment: 'Negative' }],
  },
  {
    text: 'Overpriced menu items with small portions and rude staff.',
    label: 'Negative',
    aspects: ['menu', 'portion sizes', 'staff'],
    aspectPairs: [
      { aspect: 'portion sizes', sentiment: 'Negative' },
      { aspect: 'staff', sentiment: 'Negative' },
    ],
  },
  {
    text: 'Speaker clarity distorts noticeably at medium volume.',
    label: 'Negative',
    aspects: ['speaker clarity'],
    aspectPairs: [{ aspect: 'speaker clarity', sentiment: 'Negative' }],
  },
  {
    text: 'Slow delivery and damaged packaging ruined the unboxing experience.',
    label: 'Negative',
    aspects: ['delivery', 'packaging'],
    aspectPairs: [
      { aspect: 'delivery', sentiment: 'Negative' },
      { aspect: 'packaging', sentiment: 'Negative' },
    ],
  },
  {
    text: 'Poor customer support took four days just to acknowledge the ticket.',
    label: 'Negative',
    aspects: ['customer support'],
    aspectPairs: [{ aspect: 'customer support', sentiment: 'Negative' }],
  },
  {
    text: 'Screen glare makes the display unreadable near a sunny window.',
    label: 'Negative',
    aspects: ['screen', 'display'],
    aspectPairs: [{ aspect: 'display', sentiment: 'Negative' }],
  },
  {
    text: 'Heavy plastic build quality feels cheap and creaks when opened.',
    label: 'Negative',
    aspects: ['build quality'],
    aspectPairs: [{ aspect: 'build quality', sentiment: 'Negative' }],
  },
  {
    text: 'The meeting starts at 10 AM in conference room B.',
    label: 'Neutral',
    aspects: [],
    aspectPairs: [],
  },
  {
    text: 'Package arrived on Tuesday afternoon in standard packaging.',
    label: 'Neutral',
    aspects: ['packaging'],
    aspectPairs: [{ aspect: 'packaging', sentiment: 'Neutral' }],
  },
  {
    text: 'Available in silver and graphite with 256 GB memory.',
    label: 'Neutral',
    aspects: ['memory'],
    aspectPairs: [{ aspect: 'memory', sentiment: 'Neutral' }],
  },
  {
    text: 'The menu includes vegetarian and gluten free dishes.',
    label: 'Neutral',
    aspects: ['menu'],
    aspectPairs: [{ aspect: 'menu', sentiment: 'Neutral' }],
  },
  {
    text: 'Menu pricing felt standard for downtown.',
    label: 'Neutral',
    aspects: ['menu pricing'],
    aspectPairs: [{ aspect: 'menu pricing', sentiment: 'Neutral' }],
  },
  {
    text: 'Please forward the updated schedule before Friday morning.',
    label: 'Neutral',
    aspects: [],
    aspectPairs: [],
  },
  {
    text: 'Store hours run from nine until six on weekdays.',
    label: 'Neutral',
    aspects: [],
    aspectPairs: [],
  },
  {
    text: 'The laptop weight is 1.3 kilograms and includes a standard charger.',
    label: 'Neutral',
    aspects: ['weight', 'charger'],
    aspectPairs: [
      { aspect: 'weight', sentiment: 'Neutral' },
      { aspect: 'charger', sentiment: 'Neutral' },
    ],
  },
  {
    text: 'Reservations are accepted online or by phone.',
    label: 'Neutral',
    aspects: [],
    aspectPairs: [],
  },
  {
    text: 'This model ships with a standard one year warranty.',
    label: 'Neutral',
    aspects: ['warranty'],
    aspectPairs: [{ aspect: 'warranty', sentiment: 'Neutral' }],
  },
];

export const SEMEVAL_STYLE_LABELED_CORPUS: Array<{ text: string; label: string }> =
  ANNOTATED_ABSA_BENCHMARK_CORPUS.map(({ text, label }) => ({ text, label }));

export const MODEL_REGISTRY_SPECS: ModelArchitectureSpec[] = [
  {
    id: 'tfidf-logreg',
    name: 'TF-IDF + Logistic Regression',
    family: 'Classical ML',
    datasetTrack: 'Statement Polarity & Adaptive Feedback Retraining',
    inputRepresentation: 'Unigram + Bigram L2-normalized TF-IDF vectors with softmax multinomial regression',
    purpose:
      'Interpretable linear baseline runnable directly on this server. Trains on an 80/20 zero-leakage stratified split and supports verified before-vs-after retraining using user feedback corrections.',
    inferenceStatus: 'Active Local Trainable',
    evaluationState: EvaluationState.AwaitingTraining,
  },
  {
    id: 'clause-nb-lexicon',
    name: 'Clause-Scoped NB + Negation Lexicon',
    family: 'Classical ML',
    datasetTrack: 'SemEval-Style Aspect Extraction & Pair Evaluation',
    inputRepresentation: 'Discourse-segmented clauses + Laplace-smoothed Multinomial NB + negation scope',
    purpose:
      'Deterministic, zero-cost ABSA baseline extracting explicit aspect spans and evaluating local clause sentiment with calibrated softmax probabilities.',
    inferenceStatus: 'Active Local Deterministic',
    evaluationState: EvaluationState.AwaitingTraining,
  },
  {
    id: 'lstm',
    name: 'Bidirectional LSTM',
    family: 'Deep Learning',
    datasetTrack: 'SemEval-2014 ABSA / Emotion / Sarcasm Classification',
    inputRepresentation: 'Pretrained token embeddings + Bi-LSTM sequence encoder',
    purpose:
      'Sequential recurrent model capturing word order and negation scope. Requires Python PyTorch training runtime; no fabricated benchmark numbers are shown.',
    inferenceStatus: 'Requires Python PyTorch Runtime',
    evaluationState: EvaluationState.AwaitingTraining,
  },
  {
    id: 'attention-lstm',
    name: 'Attention-Based LSTM (ATAE-LSTM)',
    family: 'Deep Learning',
    datasetTrack: 'SemEval-2014 Task 4 Aspect-Level Polarity',
    inputRepresentation: 'Aspect-conditioned attention weights over Bi-LSTM hidden states',
    purpose:
      'Weights opinion tokens relative to target aspect embeddings to separate multi-aspect contrasts. Requires Python PyTorch training runtime.',
    inferenceStatus: 'Requires Python PyTorch Runtime',
    evaluationState: EvaluationState.AwaitingTraining,
  },
  {
    id: 'bert',
    name: 'BERT-Base / DeBERTa-v3',
    family: 'Transformer',
    datasetTrack: 'SemEval-2014 ABSA + Sarcasm + Emotion Benchmarks',
    inputRepresentation: 'Contextual self-attention encoder with span/classification heads',
    purpose:
      'Fine-tuned transformer architecture for high-accuracy multi-task ABSA, sarcasm, and emotion classification. Requires Python Transformers GPU runtime.',
    inferenceStatus: 'Requires Python PyTorch Runtime',
    evaluationState: EvaluationState.AwaitingTraining,
  },
  {
    id: 'gemini-api-internal',
    name: 'Internal API Inference (gemini-3.1-flash-lite + gemini-embedding-2)',
    family: 'API LLM',
    datasetTrack: 'Live Zero-Shot Domain-Independent NLP, Evidence Grounding & Embeddings',
    inputRepresentation: 'Schema-constrained LLM generation + verbatim evidence verification + dense embeddings',
    purpose:
      'Powers live statement, conversation, batch, and adaptive aspect discovery. Emits heuristic evidence-grounded confidence estimates clearly separated from calibrated softmax probabilities.',
    inferenceStatus: 'Active Internal API Provider',
    evaluationState: EvaluationState.AwaitingTraining,
  },
];
