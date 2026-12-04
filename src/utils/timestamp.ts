/**
 * AspectIQ — Strict Multi-Format Timestamp Parser & ISO-8601 Normalizer
 * Shared by frontend CSV ingestion and backend Temporal Intelligence.
 * Validates exact calendar dates, rejects ambiguous/fabricated values,
 * and normalizes valid dates to canonical ISO-8601 UTC strings.
 */

export const SUPPORTED_DATE_FORMATS_LABEL =
  'YYYY-MM-DD, ISO-8601 (YYYY-MM-DDTHH:mm:ssZ), MM/DD/YYYY, DD/MM/YYYY, YYYY/MM/DD, YYYYMMDD, or "Nov 18, 2026"';

export type TimestampInspectionResult =
  | {
      ok: true;
      date: Date;
      isoTimestamp: string;
      isoDate: string;
      formatDetected: string;
    }
  | {
      ok: false;
      status: 'missing';
      reason: null;
    }
  | {
      ok: false;
      status: 'invalid';
      reason: string;
    };

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return isLeap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

function buildValidatedUtcDate(params: {
  year: number;
  month: number;
  day: number;
  hour?: number;
  minute?: number;
  second?: number;
  ms?: number;
  tzOffsetMinutes?: number;
}): { date: Date } | { error: string } {
  const {
    year,
    month,
    day,
    hour = 0,
    minute = 0,
    second = 0,
    ms = 0,
    tzOffsetMinutes = 0,
  } = params;

  if (!Number.isInteger(year) || year < 1990 || year > 2100) {
    return { error: `Year ${year} is outside the supported range (1990–2100).` };
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return { error: `Month ${month} must be between 1 and 12.` };
  }
  const maxDay = daysInMonth(year, month);
  if (!Number.isInteger(day) || day < 1 || day > maxDay) {
    return { error: `Day ${day} is invalid for ${year}-${String(month).padStart(2, '0')}.` };
  }
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    return { error: `Hour ${hour} must be between 0 and 23.` };
  }
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    return { error: `Minute ${minute} must be between 0 and 59.` };
  }
  if (!Number.isInteger(second) || second < 0 || second > 59) {
    return { error: `Second ${second} must be between 0 and 59.` };
  }

  const utcMs =
    Date.UTC(year, month - 1, day, hour, minute, second, ms) - tzOffsetMinutes * 60_000;
  const date = new Date(utcMs);
  if (Number.isNaN(date.getTime())) {
    return { error: 'Timestamp could not be converted to a valid UTC instant.' };
  }

  const finalYear = date.getUTCFullYear();
  if (finalYear < 1990 || finalYear > 2100) {
    return { error: `Normalized UTC year ${finalYear} is outside 1990–2100.` };
  }

  return { date };
}

function parseOptionalTimeSuffix(timePart: string | undefined):
  | { hour: number; minute: number; second: number; ms: number; tzOffsetMinutes: number }
  | { error: string } {
  if (!timePart || !timePart.trim()) {
    return { hour: 0, minute: 0, second: 0, ms: 0, tzOffsetMinutes: 0 };
  }

  const match = timePart
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?\s*(am|pm)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  if (!match) {
    return { error: `Unrecognized time component "${timePart.trim()}".` };
  }

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] ? Number(match[3]) : 0;
  const ms = match[4] ? Number(match[4].padEnd(3, '0')) : 0;
  const ampm = match[5]?.toLowerCase();
  const tzRaw = match[6];

  if (ampm) {
    if (hour < 1 || hour > 12) {
      return { error: `12-hour clock hour ${hour} must be between 1 and 12.` };
    }
    if (ampm === 'am') {
      hour = hour === 12 ? 0 : hour;
    } else {
      hour = hour === 12 ? 12 : hour + 12;
    }
  }

  let tzOffsetMinutes = 0;
  if (tzRaw && tzRaw.toUpperCase() !== 'Z') {
    const sign = tzRaw[0] === '-' ? -1 : 1;
    const digits = tzRaw.slice(1).replace(':', '');
    const tzH = Number(digits.slice(0, 2));
    const tzM = Number(digits.slice(2, 4));
    if (tzH > 23 || tzM > 59) {
      return { error: `Invalid timezone offset "${tzRaw}".` };
    }
    tzOffsetMinutes = sign * (tzH * 60 + tzM);
  }

  return { hour, minute, second, ms, tzOffsetMinutes };
}

function okResult(date: Date, formatDetected: string): TimestampInspectionResult {
  const isoTimestamp = date.toISOString();
  return {
    ok: true,
    date,
    isoTimestamp,
    isoDate: isoTimestamp.slice(0, 10),
    formatDetected,
  };
}

export function inspectTimestampValue(
  raw: string | null | undefined
): TimestampInspectionResult {
  if (raw === null || raw === undefined || typeof raw !== 'string') {
    return { ok: false, status: 'missing', reason: null };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, status: 'missing', reason: null };
  }

  // Reject placeholder literals explicitly
  const lower = trimmed.toLowerCase();
  if (
    lower === 'n/a' ||
    lower === 'na' ||
    lower === 'null' ||
    lower === 'none' ||
    lower === 'tbd' ||
    lower === 'unknown' ||
    lower === '-' ||
    lower === '--'
  ) {
    return {
      ok: false,
      status: 'invalid',
      reason: `Placeholder value "${trimmed}" is not a valid date.`,
    };
  }

  // 1. Compact YYYYMMDD (8 digits) — reject all other pure numeric values
  if (/^\d+$/.test(trimmed)) {
    if (trimmed.length !== 8) {
      return {
        ok: false,
        status: 'invalid',
        reason: `Numeric value "${trimmed}" is not a recognized YYYYMMDD date.`,
      };
    }
    const year = Number(trimmed.slice(0, 4));
    const month = Number(trimmed.slice(4, 6));
    const day = Number(trimmed.slice(6, 8));
    const built = buildValidatedUtcDate({ year, month, day });
    if ('error' in built) {
      return { ok: false, status: 'invalid', reason: built.error };
    }
    return okResult(built.date, 'YYYYMMDD');
  }

  // 2. ISO-8601 & Year-first dates: YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD with optional time
  const ymdMatch = trimmed.match(/^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?:[T\s]+(.+))?$/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const sep = ymdMatch[2];
    const month = Number(ymdMatch[3]);
    const day = Number(ymdMatch[4]);
    const timeRes = parseOptionalTimeSuffix(ymdMatch[5]);
    if ('error' in timeRes) {
      return { ok: false, status: 'invalid', reason: timeRes.error };
    }
    const built = buildValidatedUtcDate({
      year,
      month,
      day,
      ...timeRes,
    });
    if ('error' in built) {
      return { ok: false, status: 'invalid', reason: built.error };
    }
    return okResult(built.date, ymdMatch[5] ? `YYYY${sep}MM${sep}DD + time` : `YYYY${sep}MM${sep}DD`);
  }

  // 3. Slash or dash numeric dates: MM/DD/YYYY or DD/MM/YYYY with optional time
  const dmyOrMdyMatch = trimmed.match(/^(\d{1,2})([/-])(\d{1,2})\2(\d{4})(?:[\s,]+(.+))?$/);
  if (dmyOrMdyMatch) {
    const first = Number(dmyOrMdyMatch[1]);
    const sep = dmyOrMdyMatch[2];
    const second = Number(dmyOrMdyMatch[3]);
    const year = Number(dmyOrMdyMatch[4]);
    const timeRes = parseOptionalTimeSuffix(dmyOrMdyMatch[5]);
    if ('error' in timeRes) {
      return { ok: false, status: 'invalid', reason: timeRes.error };
    }

    let month: number;
    let day: number;
    let formatDetected: string;

    if (first > 12 && second <= 12) {
      day = first;
      month = second;
      formatDetected = `DD${sep}MM${sep}YYYY`;
    } else if (second > 12 && first <= 12) {
      month = first;
      day = second;
      formatDetected = `MM${sep}DD${sep}YYYY`;
    } else if (first <= 12 && second <= 12) {
      // Standard MM/DD/YYYY when both values are <= 12
      month = first;
      day = second;
      formatDetected = `MM${sep}DD${sep}YYYY`;
    } else {
      return {
        ok: false,
        status: 'invalid',
        reason: `Both month and day segments (${first}, ${second}) exceed 12.`,
      };
    }

    const built = buildValidatedUtcDate({
      year,
      month,
      day,
      ...timeRes,
    });
    if ('error' in built) {
      return { ok: false, status: 'invalid', reason: built.error };
    }
    return okResult(built.date, formatDetected);
  }

  // 4. Month-name first: "Nov 18, 2026", "November 18 2026 14:30"
  const monthFirstMatch = trimmed.match(
    /^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})(?:[\s,]+(.+))?$/
  );
  if (monthFirstMatch) {
    const month = MONTH_NAME_MAP[monthFirstMatch[1].toLowerCase()];
    if (!month) {
      return {
        ok: false,
        status: 'invalid',
        reason: `Unknown month name "${monthFirstMatch[1]}".`,
      };
    }
    const day = Number(monthFirstMatch[2]);
    const year = Number(monthFirstMatch[3]);
    const timeRes = parseOptionalTimeSuffix(monthFirstMatch[4]);
    if ('error' in timeRes) {
      return { ok: false, status: 'invalid', reason: timeRes.error };
    }
    const built = buildValidatedUtcDate({ year, month, day, ...timeRes });
    if ('error' in built) {
      return { ok: false, status: 'invalid', reason: built.error };
    }
    return okResult(built.date, 'Month DD, YYYY');
  }

  // 5. Day-Month-Year named: "18 Nov 2026", "18-Nov-2026"
  const dayFirstMatch = trimmed.match(
    /^(\d{1,2})[\s-]+([A-Za-z]+)[\s-]+(\d{4})(?:[\s,]+(.+))?$/
  );
  if (dayFirstMatch) {
    const day = Number(dayFirstMatch[1]);
    const month = MONTH_NAME_MAP[dayFirstMatch[2].toLowerCase()];
    if (!month) {
      return {
        ok: false,
        status: 'invalid',
        reason: `Unknown month name "${dayFirstMatch[2]}".`,
      };
    }
    const year = Number(dayFirstMatch[3]);
    const timeRes = parseOptionalTimeSuffix(dayFirstMatch[4]);
    if ('error' in timeRes) {
      return { ok: false, status: 'invalid', reason: timeRes.error };
    }
    const built = buildValidatedUtcDate({ year, month, day, ...timeRes });
    if ('error' in built) {
      return { ok: false, status: 'invalid', reason: built.error };
    }
    return okResult(built.date, 'DD Month YYYY');
  }

  return {
    ok: false,
    status: 'invalid',
    reason: `Unrecognized date format "${trimmed}". Supported formats: ${SUPPORTED_DATE_FORMATS_LABEL}.`,
  };
}

export function parseStrictTimestamp(raw: string | null | undefined): Date | null {
  const inspected = inspectTimestampValue(raw);
  return inspected.ok ? inspected.date : null;
}

export function normalizeTimestampIso(raw: string | null | undefined): string | null {
  const inspected = inspectTimestampValue(raw);
  return inspected.ok ? inspected.isoTimestamp : null;
}
