'use client';

import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, UserCheck, UserX, LogOut } from 'lucide-react';

interface AdminUserRow {
  id: string;
  email: string;
  phone?: string | null;
  role: 'admin' | 'client' | 'partner';
  display_name: string;
  client_id?: string | null;
  owner_pan?: string | null;
  is_active?: boolean;
  disabled_at?: string | null;
  disabled_reason?: string | null;
  created_at: string;
}

export function UsersAdminClient({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadUsers() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/users', { cache: 'no-store' });
      const payload = (await response.json()) as { users?: AdminUserRow[]; error?: string };
      if (!response.ok || !payload.users) {
        throw new Error(payload.error || 'Unable to load portal users.');
      }
      setUsers(payload.users);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load portal users.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch('/api/admin/users', { cache: 'no-store' })
      .then(async (response) => {
        const payload = (await response.json()) as {
          users?: AdminUserRow[];
          error?: string;
        };
        if (!response.ok || !payload.users) {
          throw new Error(payload.error || 'Unable to load portal users.');
        }
        if (active) setUsers(payload.users);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Unable to load portal users.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function updateUser(
    userId: string,
    body: { isActive?: boolean; role?: 'admin' | 'client' | 'partner'; reason?: string }
  ) {
    setBusyId(userId);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId, ...body }),
      });
      const payload = (await response.json()) as {
        user?: AdminUserRow;
        sessionsRevoked?: boolean;
        error?: string;
      };
      if (!response.ok || !payload.user) {
        throw new Error(payload.error || 'Unable to update user access.');
      }
      setNotice(
        payload.sessionsRevoked
          ? `Updated ${payload.user.email} and revoked active sessions.`
          : `Updated ${payload.user.email}.`
      );
      await loadUsers();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Unable to update user.');
    } finally {
      setBusyId(null);
    }
  }

  async function revokeSessions(userId: string, email: string) {
    setBusyId(userId);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/sessions/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unable to revoke sessions.');
      setNotice(`Revoked active sessions for ${email}.`);
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : 'Unable to revoke sessions.');
    } finally {
      setBusyId(null);
    }
  }

  const activeCount = users.filter((u) => u.is_active !== false).length;
  const adminCount = users.filter((u) => u.role === 'admin' && u.is_active !== false).length;

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-xs font-bold uppercase text-[#e85d3f]">
            Access Governance
          </div>
          <h1 className="mt-1 text-2xl font-extrabold text-[#24211f]">
            Users, Roles &amp; Session Control
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Deactivate accounts, review privileged admin access, and revoke active sessions immediately.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadUsers()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="font-mono text-[10px] font-bold uppercase text-stone-500">Total Users</div>
          <div className="mt-1 font-mono text-xl font-extrabold text-[#24211f]">{users.length}</div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="font-mono text-[10px] font-bold uppercase text-stone-500">Active Accounts</div>
          <div className="mt-1 font-mono text-xl font-extrabold text-emerald-700">{activeCount}</div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="font-mono text-[10px] font-bold uppercase text-stone-500">Active Admins</div>
          <div className="mt-1 font-mono text-xl font-extrabold text-[#e85d3f]">{adminCount}</div>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

      <p className="font-mono text-[10px] font-semibold uppercase text-stone-500 md:hidden">
        Swipe table horizontally to view actions ↔
      </p>
      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full min-w-[860px] text-left text-xs">
          <thead className="border-b border-stone-200 bg-stone-50 text-[10px] uppercase text-stone-500">
            <tr>
              <th className="p-3">Account</th>
              <th className="p-3">Role</th>
              <th className="p-3">Status</th>
              <th className="p-3">Deactivation Reason</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => {
              const isSelf = user.id === currentUserId;
              const isActive = user.is_active !== false;
              const isBusy = busyId === user.id;
              return (
                <tr key={user.id} className="border-t border-stone-100 align-top">
                  <td className="p-3">
                    <div className="font-bold text-[#24211f]">
                      {user.display_name}{' '}
                      {isSelf && (
                        <span className="ml-1 rounded bg-stone-200 px-1.5 py-0.5 font-mono text-[10px]">
                          YOU
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-stone-600">{user.email}</div>
                    <div className="font-mono text-[10px] text-stone-400">
                      {user.client_id ? `client:${user.client_id.slice(0, 8)}` : user.owner_pan || 'no tenant'}
                    </div>
                  </td>
                  <td className="p-3">
                    <select
                      value={user.role}
                      disabled={isBusy || isSelf}
                      onChange={(e) =>
                        void updateUser(user.id, {
                          role: e.target.value as 'admin' | 'client' | 'partner',
                        })
                      }
                      className="rounded-lg border border-stone-300 bg-white px-2 py-1 font-mono text-xs disabled:opacity-50"
                    >
                      <option value="admin">admin</option>
                      <option value="client">client</option>
                      <option value="partner">partner</option>
                    </select>
                  </td>
                  <td className="p-3">
                    {isActive ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                        <UserCheck className="h-3 w-3" /> ACTIVE
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-800">
                        <ShieldAlert className="h-3 w-3" /> DISABLED
                      </span>
                    )}
                    {user.disabled_reason && !isActive && (
                      <div className="mt-1 max-w-48 text-[10px] text-stone-500">
                        {user.disabled_reason}
                      </div>
                    )}
                  </td>
                  <td className="p-3">
                    {isActive && !isSelf && (
                      <input
                        value={reasons[user.id] || ''}
                        onChange={(e) =>
                          setReasons((prev) => ({ ...prev, [user.id]: e.target.value }))
                        }
                        placeholder="Optional reason..."
                        className="w-44 rounded-lg border border-stone-300 px-2 py-1 text-xs"
                      />
                    )}
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1.5">
                      {!isSelf && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void updateUser(user.id, {
                              isActive: !isActive,
                              reason: reasons[user.id] || undefined,
                            })
                          }
                          className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1.5 font-bold text-white disabled:opacity-50 ${
                            isActive ? 'bg-rose-700 hover:bg-rose-800' : 'bg-emerald-700 hover:bg-emerald-800'
                          }`}
                        >
                          {isActive ? <UserX className="h-3 w-3" /> : <UserCheck className="h-3 w-3" />}
                          {isActive ? 'Disable' : 'Reactivate'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void revokeSessions(user.id, user.email)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-50"
                      >
                        <LogOut className="h-3 w-3" /> Revoke Sessions
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!loading && users.length === 0 && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-stone-500">
                  No portal users found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
