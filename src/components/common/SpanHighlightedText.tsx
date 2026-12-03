import { AnalyzedAspectOutput } from '../../types/absa';

interface SpanHighlightedTextProps {
  text: string;
  aspects: AnalyzedAspectOutput[];
}

export function SpanHighlightedText({ text, aspects }: SpanHighlightedTextProps) {
  const validSpans = aspects
    .filter(
      (a) =>
        !a.isImplicit &&
        a.aspectTerm !== null &&
        a.endOffset > a.startOffset &&
        a.startOffset >= 0 &&
        a.endOffset <= text.length
    )
    .sort((a, b) => a.startOffset - b.startOffset);

  if (validSpans.length === 0) {
    return <span>{text}</span>;
  }

  const segments: Array<{ key: string; content: string; aspect?: AnalyzedAspectOutput }> = [];
  let cursor = 0;

  for (const asp of validSpans) {
    if (asp.startOffset < cursor) continue;
    if (asp.startOffset > cursor) {
      segments.push({
        key: `txt-${cursor}`,
        content: text.slice(cursor, asp.startOffset),
      });
    }
    segments.push({
      key: asp.id,
      content: text.slice(asp.startOffset, asp.endOffset),
      aspect: asp,
    });
    cursor = asp.endOffset;
  }

  if (cursor < text.length) {
    segments.push({
      key: `txt-${cursor}`,
      content: text.slice(cursor),
    });
  }

  return (
    <>
      {segments.map((seg) => {
        if (!seg.aspect) {
          return <span key={seg.key}>{seg.content}</span>;
        }
        const highlightClass =
          seg.aspect.sentiment === 'Positive'
            ? 'bg-[#EBF5EF] text-[#1D543B] border-b-2 border-[#2E7D5B]'
            : seg.aspect.sentiment === 'Negative'
            ? 'bg-[#FDF1EE] text-[#9E3520] border-b-2 border-[#C84B31]'
            : 'bg-[#EFECE6] text-[#3E3A36] border-b-2 border-[#8C867E]';

        return (
          <mark key={seg.key} className={`${highlightClass} px-1 py-0.5 rounded-xs font-medium`}>
            {seg.content}
          </mark>
        );
      })}
    </>
  );
}
