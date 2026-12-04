export interface DiscourseClause {
  text: string;
  startOffset: number;
  endOffset: number;
}

const CLAUSE_SPLIT_REGEX =
  /[.!?;]+|,\s*(?=(?:but|however|though|although|yet|whereas|despite|while|and)\b)|\s+(?=(?:but|however|though|although|yet|whereas)\b)/gi;

export function segmentIntoClauses(text: string): DiscourseClause[] {
  const clauses: DiscourseClause[] = [];
  const regex = new RegExp(CLAUSE_SPLIT_REGEX.source, CLAUSE_SPLIT_REGEX.flags);

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const rawSlice = text.slice(lastIndex, match.index);
    const trimmed = rawSlice.trim();
    if (trimmed.length > 0) {
      const leadingSpaces = rawSlice.length - rawSlice.trimStart().length;
      const startOffset = lastIndex + leadingSpaces;
      const endOffset = startOffset + trimmed.length;
      clauses.push({ text: trimmed, startOffset, endOffset });
    }
    lastIndex = match.index + match[0].length;
  }

  const tail = text.slice(lastIndex);
  const trimmedTail = tail.trim();
  if (trimmedTail.length > 0) {
    const leadingSpaces = tail.length - tail.trimStart().length;
    const startOffset = lastIndex + leadingSpaces;
    const endOffset = startOffset + trimmedTail.length;
    clauses.push({ text: trimmedTail, startOffset, endOffset });
  }

  return clauses;
}

export function tokenizeClause(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z0-9]+(?:'[a-z0-9]+)*/g);
  return matches ?? [];
}
