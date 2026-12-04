/**
 * Optional unannotated example inputs for Statement, Conversation, Batch, and Aspect Discovery.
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
