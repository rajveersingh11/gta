'use client';

import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, RefreshCw, Upload } from 'lucide-react';

interface Candidate {
  tripId: string;
  lrNumber: string;
  eventType: string;
  exact: boolean;
  hint?: string;
}

interface ReconciliationRow {
  id: string;
  import_id: string;
  row_number: number;
  utr_number: string;
  transaction_date: string;
  amount: number;
  direction: 'CREDIT' | 'DEBIT';
  status: string;
  match_type: string | null;
  trip_id: string | null;
  event_type: string | null;
  candidates: Candidate[];
  review_note: string | null;
}

interface ImportBatch {
  id: string;
  filename: string;
  row_count: number;
  status: string;
  created_at: string;
}

export function BankReconciliationClient() {
  const [imports, setImports] = useState<ImportBatch[]>([]);
  const [rows, setRows] = useState<ReconciliationRow[]>([]);
  const [activeImportId, setActiveImportId] = useState('');
  const [selectedCandidates, setSelectedCandidates] = useState<Record<string, string>>({});
  const [selectedCommitIds, setSelectedCommitIds] = useState<Record<string, boolean>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [manualMap, setManualMap] = useState<Record<string, { tripId: string; eventType: string }>>({});
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const activeRows = useMemo(
    () => rows.filter((row) => row.import_id === activeImportId),
    [rows, activeImportId]
  );
  const matchedRows = activeRows.filter((row) => row.status === 'MATCHED');
  const selectedMatchedRows = matchedRows.filter(
    (row) => selectedCommitIds[row.id] !== false
  );

  async function loadImports(preferredImportId?: string) {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/reconciliation', { cache: 'no-store' });
      const payload = (await response.json()) as {
        imports?: ImportBatch[];
        rows?: ReconciliationRow[];
        error?: string;
      };
      if (!response.ok || !payload.imports || !payload.rows) {
        throw new Error(payload.error || 'Unable to load reconciliation batches.');
      }
      setImports(payload.imports);
      setRows(payload.rows);
      const nextId =
        preferredImportId ||
        (payload.imports.some((item) => item.id === activeImportId)
          ? activeImportId
          : payload.imports[0]?.id) ||
        '';
      setActiveImportId(nextId);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load reconciliation batches.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch('/api/admin/reconciliation', { cache: 'no-store' })
      .then(async (response) => {
        const payload = (await response.json()) as {
          imports?: ImportBatch[];
          rows?: ReconciliationRow[];
          error?: string;
        };
        if (!response.ok || !payload.imports || !payload.rows) {
          throw new Error(payload.error || 'Unable to load reconciliation batches.');
        }
        if (active) {
          setImports(payload.imports);
          setRows(payload.rows);
          setActiveImportId(payload.imports[0]?.id || '');
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load reconciliation batches.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleUpload(event: ChangeEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/reconciliation', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'preview',
          filename: file.name,
          csv: await file.text(),
        }),
      });
      const payload = (await response.json()) as { importId?: string; error?: string };
      if (!response.ok || !payload.importId) {
        throw new Error(payload.error || 'Unable to preview bank statement.');
      }
      setFile(null);
      setNotice('Preview saved. Exact matches are not posted until you confirm them.');
      await loadImports(payload.importId);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Unable to preview bank statement.');
    } finally {
      setBusy(false);
    }
  }

  async function updateReview(row: ReconciliationRow, action: 'map' | 'reject') {
    const candidateKey = selectedCandidates[row.id];
    const candidate = row.candidates.find(
      (item) => `${item.tripId}:${item.eventType}` === candidateKey
    );
    const manual = manualMap[row.id];
    const tripId = candidate?.tripId || manual?.tripId;
    const eventType =
      candidate?.eventType ||
      manual?.eventType ||
      (row.direction === 'CREDIT' ? 'CLIENT_ADV_IN' : 'TRUCK_ADV_OUT');
    if (action === 'map' && !tripId) {
      setError('Choose a candidate (or enter an active Trip UUID) before mapping this bank row.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/admin/reconciliation', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          rowId: row.id,
          action,
          tripId,
          eventType: action === 'map' ? eventType : undefined,
          note: reviewNotes[row.id]?.trim() || undefined,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unable to update reconciliation review.');
      await loadImports(activeImportId);
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : 'Unable to update reconciliation review.');
    } finally {
      setBusy(false);
    }
  }

  async function commitMatches() {
    if (!activeImportId || !selectedMatchedRows.length) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      let postedCount = 0;
      const conflicts: string[] = [];
      for (let index = 0; index < selectedMatchedRows.length; index += 200) {
        const chunk = selectedMatchedRows.slice(index, index + 200);
        const response = await fetch('/api/admin/reconciliation', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            action: 'commit',
            importId: activeImportId,
            rowIds: chunk.map((row) => row.id),
          }),
        });
        const payload = (await response.json()) as {
          posted?: string[];
          conflicts?: Array<{ rowId: string; error: string }>;
          error?: string;
        };
        if (!response.ok && response.status !== 207) {
          throw new Error(payload.error || 'Unable to post reconciliation rows.');
        }
        postedCount += payload.posted?.length || 0;
        conflicts.push(...(payload.conflicts || []).map((item) => `${item.rowId}: ${item.error}`));
      }
      setNotice(`${postedCount} payment row(s) posted.${conflicts.length ? ` ${conflicts.length} row(s) need review.` : ''}`);
      if (conflicts.length) setError(conflicts.join(' '));
      await loadImports(activeImportId);
    } catch (commitError) {
      setError(commitError instanceof Error ? commitError.message : 'Unable to post reconciliation rows.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-xs font-bold uppercase text-[#e85d3f]">Finance Operations</div>
          <h1 className="mt-1 text-2xl font-extrabold text-[#24211f]">Bulk UTR Reconciliation</h1>
          <p className="mt-1 max-w-3xl text-sm text-stone-600">
            Preview bank entries first. Exact matches require explicit posting; ambiguous matches require
            administrator selection. Duplicate or unmatched rows never post automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadImports()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </header>

      <form onSubmit={handleUpload} className="rounded-xl border border-stone-200 bg-white p-4">
        <label className="block text-xs font-semibold text-stone-700">
          Bank CSV (columns: utr, amount, date in YYYY-MM-DD, direction CREDIT/DEBIT)
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => setFile(event.target.files?.[0] || null)}
            className="mt-2 block w-full text-sm"
          />
        </label>
        <p className="mt-2 text-[11px] text-stone-500">Maximum 1 MB and 2,000 rows. Keep original bank statements in your approved secure storage.</p>
        <button
          type="submit"
          disabled={!file || busy}
          className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#24211f] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
        >
          <Upload className="h-3.5 w-3.5" /> {busy ? 'Processing…' : 'Preview import'}
        </button>
      </form>

      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-stone-700">
          Import batch
          <select
            value={activeImportId}
            onChange={(event) => setActiveImportId(event.target.value)}
            className="mt-1 block min-w-72 rounded-lg border border-stone-300 bg-white px-3 py-2"
          >
            {imports.map((item) => (
              <option key={item.id} value={item.id}>
                {item.filename} · {item.status} · {new Date(item.created_at).toLocaleDateString()}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void commitMatches()}
          disabled={busy || selectedMatchedRows.length === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" /> Post {selectedMatchedRows.length} selected row(s)
        </button>
      </div>

      <p className="font-mono text-[10px] font-semibold uppercase text-stone-500 md:hidden">
        Swipe table horizontally to inspect matches ↔
      </p>
      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full min-w-[1050px] text-left text-xs">
          <thead className="bg-stone-50 text-[10px] uppercase text-stone-500">
            <tr>
              <th className="p-3">Row / Date</th>
              <th className="p-3">UTR</th>
              <th className="p-3">Direction / Amount</th>
              <th className="p-3">Match</th>
              <th className="p-3">Review</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {activeRows.map((row) => (
              <tr key={row.id} className="border-t border-stone-100 align-top">
                <td className="p-3">{row.row_number}<br />{row.transaction_date}</td>
                <td className="p-3 font-mono">{row.utr_number}</td>
                <td className="p-3">{row.direction}<br />₹{Number(row.amount).toLocaleString('en-IN')}</td>
                <td className="p-3">
                  <div className="flex items-center gap-2 font-semibold">
                    {row.status === 'MATCHED' && (
                      <input
                        type="checkbox"
                        checked={selectedCommitIds[row.id] !== false}
                        onChange={(event) =>
                          setSelectedCommitIds((current) => ({
                            ...current,
                            [row.id]: event.target.checked,
                          }))
                        }
                        aria-label={`Select row ${row.row_number} for posting`}
                      />
                    )}
                    <span>{row.status}{row.match_type ? ` · ${row.match_type}` : ''}</span>
                  </div>
                  {row.trip_id && <div className="mt-1 font-mono text-[10px]">{row.trip_id}</div>}
                  {row.event_type && <div className="text-[10px]">{row.event_type}</div>}
                </td>
                <td className="max-w-sm p-3 text-stone-600">
                  {row.review_note}
                  {row.status === 'REVIEW' && row.candidates.length > 0 && (
                    <select
                      value={selectedCandidates[row.id] || ''}
                      onChange={(event) => setSelectedCandidates((current) => ({ ...current, [row.id]: event.target.value }))}
                      className="mt-2 w-full rounded border border-stone-300 bg-white p-2"
                    >
                      <option value="">Select a candidate</option>
                      {row.candidates.map((candidate) => (
                        <option key={`${candidate.tripId}:${candidate.eventType}`} value={`${candidate.tripId}:${candidate.eventType}`}>
                          {candidate.lrNumber} · {candidate.eventType}{candidate.exact ? ' · exact' : ' · partial'}{candidate.hint ? ` (${candidate.hint})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                  {row.status === 'REVIEW' && row.candidates.length === 0 && (
                    <div className="mt-2 space-y-1.5">
                      <input
                        value={manualMap[row.id]?.tripId || ''}
                        onChange={(event) =>
                          setManualMap((current) => ({
                            ...current,
                            [row.id]: {
                              tripId: event.target.value,
                              eventType:
                                current[row.id]?.eventType ||
                                (row.direction === 'CREDIT' ? 'CLIENT_ADV_IN' : 'TRUCK_ADV_OUT'),
                            },
                          }))
                        }
                        placeholder="Active Trip UUID for manual link"
                        className="w-full rounded border border-stone-300 bg-white p-1.5 font-mono text-[11px]"
                      />
                      <select
                        value={
                          manualMap[row.id]?.eventType ||
                          (row.direction === 'CREDIT' ? 'CLIENT_ADV_IN' : 'TRUCK_ADV_OUT')
                        }
                        onChange={(event) =>
                          setManualMap((current) => ({
                            ...current,
                            [row.id]: {
                              tripId: current[row.id]?.tripId || '',
                              eventType: event.target.value,
                            },
                          }))
                        }
                        className="w-full rounded border border-stone-300 bg-white p-1.5 text-[11px]"
                      >
                        {row.direction === 'CREDIT' ? (
                          <>
                            <option value="CLIENT_ADV_IN">CLIENT_ADV_IN</option>
                            <option value="CLIENT_BAL_IN">CLIENT_BAL_IN</option>
                          </>
                        ) : (
                          <>
                            <option value="TRUCK_ADV_OUT">TRUCK_ADV_OUT</option>
                            <option value="TRUCK_BAL_OUT">TRUCK_BAL_OUT</option>
                          </>
                        )}
                      </select>
                    </div>
                  )}
                  {row.status === 'REVIEW' && (
                    <input
                      value={reviewNotes[row.id] || ''}
                      onChange={(event) =>
                        setReviewNotes((current) => ({
                          ...current,
                          [row.id]: event.target.value,
                        }))
                      }
                      placeholder="Optional review note..."
                      className="mt-2 w-full rounded border border-stone-300 bg-white p-1.5 text-[11px]"
                    />
                  )}
                </td>
                <td className="p-3">
                  {row.status === 'REVIEW' && (
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        disabled={
                          busy ||
                          (row.candidates.length > 0
                            ? !selectedCandidates[row.id]
                            : !manualMap[row.id]?.tripId)
                        }
                        onClick={() => void updateReview(row, 'map')}
                        className="rounded bg-stone-800 px-2 py-1.5 text-[10px] font-bold text-white disabled:opacity-50"
                      >Confirm match</button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void updateReview(row, 'reject')}
                        className="rounded border border-stone-300 px-2 py-1.5 text-[10px] font-bold disabled:opacity-50"
                      >Reject row</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {!loading && activeRows.length === 0 && (
              <tr><td colSpan={6} className="p-8 text-center text-stone-500">Choose or upload an import batch.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
