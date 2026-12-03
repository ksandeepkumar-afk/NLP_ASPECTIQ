import { ArrowRight, type LucideIcon } from 'lucide-react';

interface WorkspaceCardProps {
  title: string;
  description: string;
  icon: LucideIcon;
  accentTone?: 'teal' | 'lavender' | 'amber' | 'sage' | 'stone';
  featured?: boolean;
  onSelect: () => void;
}

const ICON_TONE_CLASSES: Record<NonNullable<WorkspaceCardProps['accentTone']>, string> = {
  teal: 'bg-[#EEF6F5] border-[#CBE2DF] text-[#0F766E] group-hover:bg-[#0F766E] group-hover:text-white group-hover:border-[#0F766E]',
  lavender:
    'bg-[#F3F0FA] border-[#DDD6F0] text-[#5D4A96] group-hover:bg-[#5D4A96] group-hover:text-white group-hover:border-[#5D4A96]',
  amber:
    'bg-[#FDF6E9] border-[#EFE0BF] text-[#9A560B] group-hover:bg-[#9A560B] group-hover:text-white group-hover:border-[#9A560B]',
  sage: 'bg-[#EBF5EF] border-[#CBE5D6] text-[#236B4B] group-hover:bg-[#236B4B] group-hover:text-white group-hover:border-[#236B4B]',
  stone:
    'bg-[#F4F1EA] border-[#DFDBD2] text-[#57534E] group-hover:bg-[#44403C] group-hover:text-white group-hover:border-[#44403C]',
};

export function WorkspaceCard({
  title,
  description,
  icon: Icon,
  accentTone = 'teal',
  featured = false,
  onSelect,
}: WorkspaceCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group text-left h-full flex flex-col justify-between p-5 sm:p-6 rounded-xl bg-white border transition-all duration-150 shadow-[0_1px_2px_rgba(28,25,23,0.04)] hover:shadow-[0_4px_14px_rgba(28,25,23,0.07)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
        featured
          ? 'border-[#D8D1C5] hover:border-[#0F766E]/60'
          : 'border-[#E6E1D8] hover:border-[#C7C0B5]'
      }`}
    >
      <div className="space-y-3.5">
        <div
          className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-colors ${ICON_TONE_CLASSES[accentTone]}`}
        >
          <Icon className="w-5 h-5 shrink-0 transition-colors" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <h3 className="font-display text-base font-semibold text-[#1C1917] group-hover:text-[#0F766E] transition-colors">
            {title}
          </h3>
          <p className="text-xs sm:text-sm text-[#57534E] leading-relaxed">{description}</p>
        </div>
      </div>

      <div className="pt-4 mt-5 border-t border-[#EFECE6] flex items-center justify-between text-xs font-medium text-[#78716C] group-hover:text-[#0F766E] transition-colors">
        <span>Open workspace</span>
        <ArrowRight
          className="w-4 h-4 transform group-hover:translate-x-1 transition-transform duration-150 shrink-0"
          aria-hidden="true"
        />
      </div>
    </button>
  );
}
