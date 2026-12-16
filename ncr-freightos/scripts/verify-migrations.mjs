import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT, 'supabase', 'migrations');
const CRON_FILE = path.join(ROOT, 'supabase', 'cron-schedule.sql');

const SECRET_PATTERN =
  /(AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z\-_]{35}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;
const CONFLICT_PATTERN = /^(<<<<<<< |>>>>>>> )/m;
const GRANT_PUBLIC_PATTERN = /\bGRANT\b[^;]*\bTO\b[^;]*\b(anon|authenticated)\b/i;

function run() {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    throw new Error(`Missing migrations directory: ${MIGRATIONS_DIR}`);
  }

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  if (files.length === 0) {
    throw new Error('No SQL migration files found.');
  }

  const issues = [];
  const seenNumbers = new Set();
  const createdTables = new Map();
  const rlsTables = new Set();
  const revokedTables = new Set();

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const match = /^(\d{3})_([a-z0-9_]+)\.sql$/.exec(file);
    if (!match) {
      issues.push(`Invalid migration filename format: ${file}`);
      continue;
    }
    const num = Number(match[1]);
    if (seenNumbers.has(num)) {
      issues.push(`Duplicate migration number: ${match[1]} (${file})`);
    }
    seenNumbers.add(num);
    if (num !== i + 1) {
      issues.push(
        `Non-contiguous migration numbering: expected ${String(i + 1).padStart(3, '0')}, found ${match[1]} (${file})`
      );
    }

    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    if (CONFLICT_PATTERN.test(sql)) {
      issues.push(`Git conflict marker found in ${file}`);
    }
    if (SECRET_PATTERN.test(sql)) {
      issues.push(`Potential secret literal found in ${file}`);
    }

    // Strip SQL line comments before scanning DDL statements.
    const cleanSql = sql
      .split(/\r?\n/)
      .map((line) => line.replace(/--.*$/, ''))
      .join('\n');

    if (GRANT_PUBLIC_PATTERN.test(cleanSql)) {
      issues.push(`Unsafe GRANT to anon/authenticated detected in ${file}`);
    }

    const createRe =
      /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-zA-Z_][a-zA-Z0-9_]*)/gi;
    let m;
    while ((m = createRe.exec(cleanSql)) !== null) {
      createdTables.set(m[1].toLowerCase(), file);
    }

    const rlsRe =
      /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?([a-zA-Z_][a-zA-Z0-9_]*)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi;
    while ((m = rlsRe.exec(cleanSql)) !== null) {
      rlsTables.add(m[1].toLowerCase());
    }

    const revokeRe =
      /REVOKE\s+(?:ALL(?:\s+PRIVILEGES)?)\s+ON\s+(?:TABLE\s+)?([\s\S]*?)\s+FROM\s+[^;]*\banon\b[^;]*\bauthenticated\b/gi;
    while ((m = revokeRe.exec(cleanSql)) !== null) {
      const targetList = m[1];
      // Skip function/sequence/schema revokes.
      if (/\b(FUNCTION|PROCEDURE|SEQUENCE|SCHEMA|DATABASE|ALL\s+TABLES)\b/i.test(targetList)) {
        continue;
      }
      for (const part of targetList.split(',')) {
        const cleaned = part.trim().replace(/^public\./i, '').toLowerCase();
        if (/^[a-z_][a-z0-9_]*$/.test(cleaned)) {
          revokedTables.add(cleaned);
        }
      }
    }
  }

  for (const [table, file] of createdTables.entries()) {
    if (!rlsTables.has(table)) {
      issues.push(`Table "${table}" (${file}) is missing ENABLE ROW LEVEL SECURITY.`);
    }
    if (!revokedTables.has(table)) {
      issues.push(`Table "${table}" (${file}) is missing REVOKE ALL ... FROM anon, authenticated.`);
    }
  }

  const latestNum = String(files.length).padStart(3, '0');
  if (fs.existsSync(CRON_FILE)) {
    const cronSql = fs.readFileSync(CRON_FILE, 'utf8');
    if (CONFLICT_PATTERN.test(cronSql)) {
      issues.push('Git conflict marker found in supabase/cron-schedule.sql');
    }
    if (!cronSql.includes(`001–${latestNum}`) && !cronSql.includes(`001-${latestNum}`)) {
      issues.push(
        `supabase/cron-schedule.sql header should reference migrations 001–${latestNum}.`
      );
    }
  }

  if (issues.length > 0) {
    console.error('Migration verification failed:');
    for (const issue of issues) {
      console.error(`  - ${issue}`);
    }
    process.exit(1);
  }

  console.log(
    `Migration verification passed: ${files.length} sequential migrations (001–${latestNum}), ${createdTables.size} tables verified with RLS + anon/authenticated REVOKE.`
  );
}

run();
