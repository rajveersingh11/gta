export interface BankStatementRow {
  rowNumber: number;
  utrNumber: string;
  transactionDate: string;
  amount: number;
  direction: 'CREDIT' | 'DEBIT';
  narration?: string;
}

function parseCsvGrid(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    if (quoted) {
      if (character === '"' && content[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.length === 0) {
      quoted = true;
    } else if (character === ',') {
      row.push(cell);
      cell = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && content[index + 1] === '\n') index += 1;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error('CSV contains an unterminated quoted field.');
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

export function parseBankStatementCsv(content: string): BankStatementRow[] {
  if (content.length > 1_000_000) throw new Error('CSV must be no larger than 1 MB.');
  const grid = parseCsvGrid(content.replace(/^\uFEFF/, ''));
  if (grid.length < 2) throw new Error('CSV must include a header and at least one transaction.');

  const headers = grid[0].map((value) => value.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  const required = ['utr', 'amount', 'date', 'direction'];
  const positions = Object.fromEntries(
    required.map((header) => [header, headers.indexOf(header)])
  );
  const narrationIndex = headers.indexOf('narration');
  const missing = required.filter((header) => positions[header] < 0);
  if (missing.length) {
    throw new Error(`CSV is missing required columns: ${missing.join(', ')}.`);
  }
  if (grid.length - 1 > 2000) throw new Error('CSV may contain at most 2,000 transactions.');

  return grid.slice(1).map((cells, index) => {
    if (cells.length !== headers.length) {
      throw new Error(`Row ${index + 2} has an unexpected number of columns.`);
    }
    const rawUtr = cells[positions.utr].trim().toUpperCase();
    const rawAmount = cells[positions.amount].trim();
    const rawDate = cells[positions.date].trim();
    const rawDirection = cells[positions.direction].trim().toUpperCase();
    if (!/^[A-Z0-9-]{4,64}$/.test(rawUtr)) {
      throw new Error(`Row ${index + 2} has an invalid UTR or reference.`);
    }
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(rawAmount) || Number(rawAmount) <= 0) {
      throw new Error(`Row ${index + 2} has an invalid positive amount.`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      throw new Error(`Row ${index + 2} date must use YYYY-MM-DD format.`);
    }
    const parsedDate = new Date(`${rawDate}T00:00:00.000Z`);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== rawDate) {
      throw new Error(`Row ${index + 2} has an invalid calendar date.`);
    }
    if (rawDirection !== 'CREDIT' && rawDirection !== 'DEBIT') {
      throw new Error(`Row ${index + 2} direction must be CREDIT or DEBIT.`);
    }
    const narration =
      narrationIndex >= 0 ? cells[narrationIndex].trim().slice(0, 200) : undefined;
    return {
      rowNumber: index + 2,
      utrNumber: rawUtr,
      transactionDate: rawDate,
      amount: Number(rawAmount),
      direction: rawDirection,
      ...(narration ? { narration } : {}),
    };
  });
}
