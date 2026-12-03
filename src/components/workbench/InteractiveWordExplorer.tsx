import { useState } from 'react';
import { ExplorerSpan, SpanHighlightCategory } from '../../types/absa';

interface InteractiveWordExplorerProps {
  text: string;
  spans: ExplorerSpan[];
  highlightedPhrase?: string | null;
}

const CATEGORY_STYLES: Record<
  SpanHighlightCategory,
  { label: string; buttonClass: string; swatchClass: string }
> = {
  positive_expression: {
    label: 'Positive Opinion',
    buttonClass:
      'bg-[#EBF5EF] text-[#1D543B] border-b-2 border-[#2E7D5B] hover:bg-[#DCF0E4]',
    swatchClass: 'bg-[#2E7D5B]',
  },
  negative_expression: {
    label: 'Negative Opinion',
    buttonClass:
      'bg-[#FDF1EE] text-[#9E3520] border-b-2 border-[#C84B31] hover:bg-[#FAE3DD]',
    swatchClass: 'bg-[#C84B31]',
  },
  sarcastic_expression: {
    label: 'Sarcasm / Irony',
    buttonClass:
      'bg-[#FDF6E9] text-[#8A4D09] border-b-2 border-[#B46914] hover:bg-[#F9ECD4]',
    swatchClass: 'bg-[#B46914]',
  },
  aspect: {
    label: 'Extracted Aspect',
    buttonClass:
      'bg-[#EEF6F5] text-[#0D5C56] border-b-2 border-[#0F766E] hover:bg-[#DCF0ED]',
    swatchClass: 'bg-[#0F766E]',
  },
  negation: {
    label: 'Negation Word',
    buttonClass:
      'bg-[#F3F0FA] text-[#4C3A80] border-b-2 border-[#6D59A8] hover:bg-[#E7E1F6]',
    swatchClass: 'bg-[#6D59A8]',
  },
  emotional_expression: {
    label: 'Emotional Expression',
    buttonClass:
      'bg-[#F4F1EA] text-[#3E3A36] border-b-2 border-[#8C867E] hover:bg-[#EAE5DC]',
    swatchClass: 'bg-[#8C867E]',
  },
  intensifier: {
    label: 'Intensifier',
    buttonClass:
      'bg-[#EFF3F8] text-[#2F4A6D] border-b-2 border-[#547299] hover:bg-[#E1EAF3]',
    swatchClass: 'bg-[#547299]',
  },
  contrast: {
    label: 'Contrast Pivot',
    buttonClass:
      'bg-[#FDF2EA] text-[#8C4514] border-b-2 border-[#C26A2B] hover:bg-[#F9E5D5]',
    swatchClass: 'bg-[#C26A2B]',
  },
};

export function InteractiveWordExplorer({
  text,
  spans,
  highlightedPhrase,
}: InteractiveWordExplorerProps) {
  const validSpans = spans
    .filter((s) => s.endOffset > s.startOffset && s.startOffset >= 0 && s.endOffset <= text.length)
    .sort((a, b) => a.startOffset - b.startOffset);

  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(
    validSpans[0]?.id ?? null
  );

  const normalizedHighlight = highlightedPhrase?.trim().toLowerCase() || null;

  const selectedSpan =
    (normalizedHighlight
      ? validSpans.find(
          (s) =>
            s.phrase.toLowerCase() === normalizedHighlight ||
            normalizedHighlight.includes(s.phrase.toLowerCase()) ||
            s.phrase.toLowerCase().includes(normalizedHighlight)
        )
      : null) ??
    validSpans.find((s) => s.id === selectedSpanId) ??
    validSpans[0] ??
    null;

  const activeCategories = Array.from(new Set(validSpans.map((s) => s.category)));
  const legendCategories: SpanHighlightCategory[] =
    activeCategories.length > 0
      ? activeCategories
      : ['aspect', 'positive_expression', 'negative_expression', 'negation'];

  const segments: Array<{ key: string; content: string; span?: ExplorerSpan }> = [];
  let cursor = 0;

  for (const sp of validSpans) {
    if (sp.startOffset < cursor) continue;
    if (sp.startOffset > cursor) {
      segments.push({
        key: `plain-${cursor}`,
        content: text.slice(cursor, sp.startOffset),
      });
    }
    segments.push({
      key: sp.id,
      content: text.slice(sp.startOffset, sp.endOffset),
      span: sp,
    });
    cursor = sp.endOffset;
  }

  if (cursor < text.length) {
    segments.push({
      key: `plain-${cursor}`,
      content: text.slice(cursor),
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#57534E]">
        {legendCategories.map((cat) => (
          <span key={cat} className="inline-flex items-center gap-1.5">
            <span
              className={`w-2.5 h-2.5 rounded-xs shrink-0 ${CATEGORY_STYLES[cat].swatchClass}`}
              aria-hidden="true"
            />
            <span>{CATEGORY_STYLES[cat].label}</span>
          </span>
        ))}
      </div>

      <div className="p-4 sm:p-5 bg-[#FAF8F5] border border-[#E6E1D8] rounded-xl text-sm sm:text-base leading-loose text-[#1C1917]">
        {validSpans.length === 0 ? (
          <span>{text}</span>
        ) : (
          segments.map((seg) => {
            if (!seg.span) {
              return <span key={seg.key}>{seg.content}</span>;
            }
            const style = CATEGORY_STYLES[seg.span.category];
            const isSelected = selectedSpan?.id === seg.span.id;
            const matchesAspectEvidence =
              Boolean(normalizedHighlight) &&
              (seg.span.phrase.toLowerCase().includes(normalizedHighlight!) ||
                normalizedHighlight!.includes(seg.span.phrase.toLowerCase()));
            return (
              <button
                key={seg.key}
                type="button"
                onClick={() => setSelectedSpanId(seg.span!.id)}
                className={`${style.buttonClass} px-1 py-0.5 mx-0.5 rounded-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                  isSelected || matchesAspectEvidence
                    ? 'ring-2 ring-[#1C1917]/75 ring-offset-1 ring-offset-[#FAF8F5]'
                    : ''
                }`}
              >
                {seg.content}
              </button>
            );
          })
        )}
      </div>

      {highlightedPhrase && (
        <p className="text-xs text-[#0F766E]">
          Highlighting supporting evidence for selected aspect:{' '}
          <span className="font-mono font-medium text-[#1C1917]">"{highlightedPhrase}"</span>
        </p>
      )}

      {selectedSpan ? (
        <div className="p-4 bg-[#F4F1EA]/70 border border-[#E6E1D8] rounded-xl grid grid-cols-1 md:grid-cols-12 gap-4 text-xs">
          <div className="md:col-span-4 space-y-1">
            <p className="text-[#78716C]">Selected Phrase</p>
            <p className="text-sm font-semibold text-[#1C1917]">"{selectedSpan.phrase}"</p>
            <p className="text-[#57534E] pt-0.5">{selectedSpan.attributionSource}</p>
          </div>
          <div className="md:col-span-4 space-y-1">
            <p className="text-[#78716C]">Classification</p>
            <p className="font-medium text-[#1C1917]">{selectedSpan.classification}</p>
            {selectedSpan.associatedAspect && (
              <p className="text-[#57534E] pt-0.5">
                Associated Aspect:{' '}
                <span className="font-semibold text-[#0F766E]">{selectedSpan.associatedAspect}</span>
              </p>
            )}
          </div>
          <div className="md:col-span-4 space-y-1">
            <p className="text-[#78716C]">Explanation</p>
            <p className="text-[#44403C] leading-relaxed">{selectedSpan.explanation}</p>
          </div>
        </div>
      ) : (
        <p className="text-xs text-[#78716C]">
          No localized opinion, aspect, or negation phrases required word-level highlighting in this
          statement.
        </p>
      )}
    </div>
  );
}
