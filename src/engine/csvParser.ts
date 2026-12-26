/**
 * Browser-local RFC 4180 CSV / TSV parser for class quiz responses.
 * Automatically identifies and strips student identifier columns (Name, Email, Timestamp, ID)
 * in memory so student PII never enters analysis state.
 */

export type ParsedCsvQuiz = {
  readonly questionLabels: readonly string[];
  /** Per-question ordered option display labels (e.g. ["A", "B", "C", "D"]). */
  readonly optionLabels: readonly (readonly string[])[];
  /** Student choice matrix: rows = students, cols = questions, values = option index or null skip. */
  readonly answers: readonly (readonly (number | null)[])[];
  /** Answer key indices (from detected KEY row, or modal fallback if none was present). */
  readonly key: readonly number[];
  readonly keyDetected: boolean;
  /** Header names ignored locally to keep student identifiers out of analysis. */
  readonly strippedColumns: readonly string[];
  readonly studentCount: number;
  readonly warnings: readonly string[];
};

export const MAX_CSV_CHARS = 5 * 1024 * 1024;

const PII_OR_META_HEADER =
  /^(?:timestamp|submitted(?:\s+at)?|date|time|name|your\s+name|student(?:\s+name|\s+id|\s+email)?|respondent(?:\s+id)?|first\s*name|last\s*name|full\s*name|email(?:\s+address)?|e\s*mail|user\s*name|user\s*id|login\s*id|id|sis\s*(?:login|user)?\s*id|section(?:\s*(?:sis\s*)?id)?|period|class|score|total(?:\s+score)?|grade|points?|percentage|percent|status|attempt)$/i;

const KEY_ROW_MARKER = /^(?:key|answer\s*key|correct(?:\s*answers?)?|master\s*key)$/i;

const SKIP_TOKENS = new Set(['', '-', '—', 'n/a', 'na', 'null', 'none', 'skip', 'skipped']);

function isPiiOrMetaHeader(title: string): boolean {
  const normalized = title.trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return normalized.length > 0 && PII_OR_META_HEADER.test(normalized);
}

function detectDelimiter(text: string): ',' | '\t' {
  let tabs = 0;
  let commas = 0;
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (ch === '\n' || ch === '\r') {
      if (!inQuotes) break;
      continue;
    }
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (ch === '\t') tabs++;
      else if (ch === ',') commas++;
    }
  }
  return tabs > commas ? '\t' : ',';
}

function parseDelimitedWithMeta(raw: string): { rows: string[][]; hasUnclosedQuote: boolean } {
  const text = raw.replace(/^\ufeff/, '').replace(/^(?:\r?\n)+|(?:\r?\n)+$/g, '');
  if (!text.trim()) return { rows: [], hasUnclosedQuote: false };
  const delim = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return { rows, hasUnclosedQuote: inQuotes };
}

/** Parses RFC 4180 CSV or TSV into a 2D array of trimmed strings. */
export function parseDelimitedRows(raw: string): string[][] {
  return parseDelimitedWithMeta(raw).rows;
}

function normalizeCell(value: string): string | null {
  const trimmed = value.trim();
  if (SKIP_TOKENS.has(trimmed.toLowerCase())) return null;
  if (/^[A-Ha-h]$/.test(trimmed)) return trimmed.toUpperCase();
  return trimmed;
}

function sortOptionLabels(labels: Iterable<string>): string[] {
  const list = [...new Set(labels)];
  const allSingleLetters = list.every((l) => /^[A-H]$/.test(l));
  if (allSingleLetters) {
    const highest = Math.max(3, ...list.map((l) => l.charCodeAt(0) - 65));
    return Array.from({ length: highest + 1 }, (_, i) => String.fromCharCode(65 + i));
  }
  const allSmallInts = list.every((l) => /^\d+$/.test(l));
  if (allSmallInts) {
    return list.sort((a, b) => Number(a) - Number(b));
  }
  return list.sort((a, b) => a.localeCompare(b));
}

/**
 * Parses a class response CSV/TSV into numeric option matrices ready for `itemAnalysis`.
 */
export function parseClassCsv(raw: string): ParsedCsvQuiz {
  if (raw.length > MAX_CSV_CHARS) {
    return {
      questionLabels: [],
      optionLabels: [],
      answers: [],
      key: [],
      keyDetected: false,
      strippedColumns: [],
      studentCount: 0,
      warnings: ['CSV input exceeds the 5 MB browser safety limit.'],
    };
  }

  const { rows, hasUnclosedQuote } = parseDelimitedWithMeta(raw);
  if (rows.length < 3) {
    return {
      questionLabels: [],
      optionLabels: [],
      answers: [],
      key: [],
      keyDetected: false,
      strippedColumns: [],
      studentCount: 0,
      warnings: [
        ...(hasUnclosedQuote ? ['Unclosed quotation mark detected in CSV input.'] : []),
        'Paste a header row plus at least two student rows (and an optional KEY row).',
      ],
    };
  }

  const header = rows[0] as string[];
  const strippedColumns: string[] = [];
  const strippedIndices: number[] = [];
  const keptIndices: number[] = [];

  for (let col = 0; col < header.length; col++) {
    const title = (header[col] ?? '').trim();
    if (isPiiOrMetaHeader(title)) {
      strippedColumns.push(title);
      strippedIndices.push(col);
    } else if (title === '' && col === 0) {
      // Blank leading column (e.g. TSV spreadsheet index or label column)
      strippedIndices.push(col);
    } else {
      keptIndices.push(col);
    }
  }

  if (keptIndices.length < 2) {
    return {
      questionLabels: [],
      optionLabels: [],
      answers: [],
      key: [],
      keyDetected: false,
      strippedColumns,
      studentCount: 0,
      warnings: ['Found fewer than two question columns after removing identifier columns.'],
    };
  }

  const bodyRows = rows.slice(1);
  let keyRowRaw: string[] | null = null;
  const studentRowsRaw: string[][] = [];

  for (const r of bodyRows) {
    const looksLikeKey =
      strippedIndices.length > 0
        ? strippedIndices.some((col) => KEY_ROW_MARKER.test((r[col] ?? '').trim()))
        : false;
    if (looksLikeKey && keyRowRaw === null) {
      keyRowRaw = r;
    } else {
      studentRowsRaw.push(r);
    }
  }

  const questionLabels = keptIndices.map((col, idx) => {
    const name = (header[col] ?? '').trim();
    return name || `Q${idx + 1}`;
  });

  const optionLabels: string[][] = keptIndices.map((col) => {
    const seen: string[] = [];
    if (keyRowRaw) {
      const kv = normalizeCell(keyRowRaw[col] ?? '');
      if (kv !== null) seen.push(kv);
    }
    for (const r of studentRowsRaw) {
      const val = normalizeCell(r[col] ?? '');
      if (val !== null) seen.push(val);
    }
    return seen.length > 0 ? sortOptionLabels(seen) : ['A', 'B', 'C', 'D'];
  });

  const answers: (number | null)[][] = studentRowsRaw.map((r) =>
    keptIndices.map((col, qIdx) => {
      const val = normalizeCell(r[col] ?? '');
      if (val === null) return null;
      const idx = (optionLabels[qIdx] as string[]).indexOf(val);
      return idx >= 0 ? idx : null;
    }),
  );

  const warnings: string[] = [];
  if (hasUnclosedQuote) {
    warnings.push('Unclosed quotation mark detected in CSV input — check row boundaries.');
  }
  let keyDetected = false;
  let key: number[];

  if (keyRowRaw) {
    keyDetected = true;
    key = keptIndices.map((col, qIdx) => {
      const val = normalizeCell(keyRowRaw[col] ?? '');
      const labels = optionLabels[qIdx] as string[];
      if (val !== null) {
        const idx = labels.indexOf(val);
        if (idx >= 0) return idx;
      }
      warnings.push(
        `Question "${questionLabels[qIdx]}" had a blank key cell; defaulted to ${labels[0]}.`,
      );
      return 0;
    });
  } else {
    warnings.push(
      'No KEY row found — defaulted each item key to the most common answer. Confirm the answer key below.',
    );
    key = keptIndices.map((_, qIdx) => {
      const counts = new Map<number, number>();
      for (const row of answers) {
        const pick = row[qIdx];
        if (pick !== null && pick !== undefined) {
          counts.set(pick, (counts.get(pick) ?? 0) + 1);
        }
      }
      let modal = 0;
      let bestCount = -1;
      for (const [opt, count] of counts.entries()) {
        if (count > bestCount) {
          bestCount = count;
          modal = opt;
        }
      }
      return modal;
    });
  }

  if (answers.length < 2) {
    warnings.push('Need at least two student rows to run item analysis.');
  }

  return {
    questionLabels,
    optionLabels,
    answers,
    key,
    keyDetected,
    strippedColumns,
    studentCount: answers.length,
    warnings,
  };
}
