import { ArrowDownRight, ArrowUpRight, GitCompareArrows, Minus } from 'lucide-react';
import { OverallSentiment } from '../../types/absa';

interface SentimentLabelProps {
  polarity: OverallSentiment;
  variant?: 'inline' | 'badge';
}

/**
 * Displays sentiment polarity using accessible icon + explicit text label
 * in restrained semantic tones (sage green, muted coral, warm amber, warm slate).
 */
export function SentimentLabel({ polarity, variant = 'inline' }: SentimentLabelProps) {
  if (polarity === 'Positive') {
    return (
      <span
        className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${
          variant === 'badge'
            ? 'px-2.5 py-1 rounded-md bg-[#EBF5EF] text-[#236B4B] border border-[#CBE5D6]'
            : 'text-[#236B4B]'
        }`}
      >
        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Positive</span>
      </span>
    );
  }

  if (polarity === 'Negative') {
    return (
      <span
        className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${
          variant === 'badge'
            ? 'px-2.5 py-1 rounded-md bg-[#FDF1EE] text-[#B43D25] border border-[#F4D0C8]'
            : 'text-[#B43D25]'
        }`}
      >
        <ArrowDownRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Negative</span>
      </span>
    );
  }

  if (polarity === 'Mixed') {
    return (
      <span
        className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${
          variant === 'badge'
            ? 'px-2.5 py-1 rounded-md bg-[#FDF6E9] text-[#9A560B] border border-[#EFE0BF]'
            : 'text-[#9A560B]'
        }`}
      >
        <GitCompareArrows className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Mixed</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${
        variant === 'badge'
          ? 'px-2.5 py-1 rounded-md bg-[#F3F1ED] text-[#5C5752] border border-[#DFDBD2]'
          : 'text-[#5C5752]'
      }`}
    >
      <Minus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Neutral</span>
    </span>
  );
}
