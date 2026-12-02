import { ChevronLeft, ChevronRight, Download, EyeOff, Info, Lock, Pencil, Plus, Search, Trash2, UserRoundX } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { LeadFormModal } from '../components/LeadFormModal';
import { ConfirmModal } from '../components/Modal';
import { api, qs } from '../lib/api';
import { useMe } from '../lib/auth';
import { describeScope, formatDate, formatMoney } from '../lib/format';
import { useToast } from '../lib/toast';
import type { Assignee, Lead, LeadPage } from '../lib/types';

const PAGE_SIZE = 15;

function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export function LeadsPage() {
  const { me, can, catalog, showRestricted } = useMe();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounced(search);

  const [data, setData] = useState<LeadPage | null>(null);
  const [error, setError] = useState('');
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [editing, setEditing] = useState<Lead | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Lead | null>(null);
  const [busy, setBusy] = useState(false);

  const canView = can('leads.view');
  // `show` = render the control. With "show restricted actions" on, controls the user
  // lacks are still shown (marked) so the server's 403 can be demonstrated.
  const show = (permission: string) => can(permission) || showRestricted;
  const restricted = (permission: string) => !can(permission);

  const load = useCallback(async () => {
    try {
      const result = await api.get<LeadPage>(
        `/api/leads${qs({ search: debouncedSearch, status, assignedTo, sort, page, pageSize: PAGE_SIZE })}`,
      );
      setData(result);
      setError('');
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : 'Could not load leads');
    }
  }, [debouncedSearch, status, assignedTo, sort, page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => setPage(1), [debouncedSearch, status, assignedTo, sort]);

  useEffect(() => {
    if (canView) api.get<Assignee[]>('/api/users/assignable').then(setAssignees).catch(() => {});
  }, [canView]);

  async function assign(lead: Lead, userId: string) {
    try {
      await api.post(`/api/leads/${lead.id}/assign`, { assignedTo: userId || null });
      const who = assignees.find((a) => a.id === userId)?.name ?? 'nobody';
      toast.success(`${lead.name} assigned to ${who}`);
    } catch (err) {
      toast.error(err);
    }
    load();
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.del(`/api/leads/${deleting.id}`);
      toast.success(`Deleted ${deleting.name}`);
      load();
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  async function exportCsv() {
    try {
      await api.download(`/api/leads/export${qs({ search: debouncedSearch, status, assignedTo, sort })}`);
      toast.success('Export downloaded');
    } catch (err) {
      toast.error(err);
    }
  }

  const masked = data?.items[0]?.maskedFields ?? [];
  const from = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const to = data ? Math.min(data.page * data.pageSize, data.total) : 0;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const showActions = show('leads.edit') || show('leads.delete');

  return (
    <>
      <div className="page-header">
        <div className="spacer">
          <h1>Leads</h1>
          <p>{describeScope(me.leadVisibility, me.includeUnassigned, me.team?.name ?? null, me.organization.name)}</p>
        </div>
        {show('leads.export') && (
          <button className={`btn${restricted('leads.export') ? ' restricted' : ''}`} onClick={exportCsv}
            title={restricted('leads.export') ? 'You lack this permission - click to see the API block it' : undefined}>
            {restricted('leads.export') ? <Lock size={15} /> : <Download size={15} />} Export CSV
          </button>
        )}
        {show('leads.create') && (
          <button className={`btn ${restricted('leads.create') ? 'restricted' : 'primary'}`} onClick={() => setEditing('new')}
            title={restricted('leads.create') ? 'You lack this permission - click to see the API block it' : undefined}>
            {restricted('leads.create') ? <Lock size={15} /> : <Plus size={15} />} New lead
          </button>
        )}
      </div>

      {masked.length > 0 && (
        <div className="notice warn">
          <EyeOff size={16} />
          <span>Your template hides {masked.join(' and ')} details. They are masked by the server, excluded from search and stay masked in exports.</span>
        </div>
      )}

      <div className="card">
        <div className="toolbar">
          <div className="search">
            <Search size={15} />
            <input className="input" placeholder="Search name, company, email or phone" value={search}
              onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="select" style={{ width: 150 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {catalog.leadStatuses.map((s) => <option key={s} value={s}>{s[0]!.toUpperCase() + s.slice(1)}</option>)}
          </select>
          {me.leadVisibility !== 'assigned' || me.includeUnassigned ? (
            <select className="select" style={{ width: 180 }} value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
              <option value="">Anyone</option>
              <option value="me">Assigned to me</option>
              <option value="unassigned">Unassigned</option>
              {assignees.filter((a) => a.id !== me.user.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          ) : null}
          <div className="spacer" />
          <select className="select" style={{ width: 160 }} value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name A–Z</option>
            <option value="value">Highest value</option>
          </select>
        </div>

        {error ? (
          <div className="empty">
            <UserRoundX size={32} />
            <div><strong style={{ color: 'var(--text)' }}>{error}</strong></div>
            <div className="small">Ask your organisation owner to assign you a permission template.</div>
          </div>
        ) : data && data.items.length === 0 ? (
          <div className="empty">
            <Info size={28} />
            <div>No leads match{debouncedSearch ? ` “${debouncedSearch}”` : ''}.</div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Lead</th>
                  <th>Contact</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Value</th>
                  <th>Assigned to</th>
                  <th>Created</th>
                  {showActions && <th />}
                </tr>
              </thead>
              <tbody>
                {data?.items.map((lead) => (
                  <tr key={lead.id}>
                    <td className="primary-cell">
                      <strong>{lead.name}</strong>
                      <span>{[lead.company, lead.source].filter(Boolean).join(' · ') || '—'}</span>
                    </td>
                    <td>
                      <ContactLine value={lead.phone} masked={lead.maskedFields.includes('phone')} />
                      <ContactLine value={lead.email} masked={lead.maskedFields.includes('email')} />
                    </td>
                    <td><span className={`badge status status-${lead.status}`}>{lead.status}</span></td>
                    <td className="num" style={{ textAlign: 'right' }}>{formatMoney(lead.dealValue)}</td>
                    <td>
                      {show('leads.assign') ? (
                        <select
                          className="select sm"
                          style={{ maxWidth: 170, ...(restricted('leads.assign') ? { borderStyle: 'dashed', borderColor: '#e7a28a' } : {}) }}
                          value={lead.assignedTo?.id ?? ''}
                          onChange={(e) => assign(lead, e.target.value)}
                        >
                          <option value="">Unassigned</option>
                          {lead.assignedTo && !assignees.some((a) => a.id === lead.assignedTo!.id) && (
                            <option value={lead.assignedTo.id}>{lead.assignedTo.name}</option>
                          )}
                          {assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                      ) : lead.assignedTo ? (
                        <span className="row"><Avatar name={lead.assignedTo.name} size={22} />{lead.assignedTo.name}</span>
                      ) : (
                        <span className="badge">Unassigned</span>
                      )}
                    </td>
                    <td className="muted small">{formatDate(lead.createdAt)}</td>
                    {showActions && (
                      <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                        {show('leads.edit') && (
                          <button className={`btn ghost icon sm${restricted('leads.edit') ? ' restricted' : ''}`}
                            title={restricted('leads.edit') ? 'Edit (not permitted - test the API)' : 'Edit'}
                            onClick={() => setEditing(lead)}>
                            <Pencil size={15} />
                          </button>
                        )}
                        {show('leads.delete') && (
                          <button className={`btn ghost icon sm danger${restricted('leads.delete') ? ' restricted' : ''}`}
                            title={restricted('leads.delete') ? 'Delete (not permitted - test the API)' : 'Delete'}
                            onClick={() => setDeleting(lead)}>
                            <Trash2 size={15} />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && data.total > 0 && (
          <div className="pager">
            <span className="num">{from}–{to} of {data.total} leads</span>
            <div className="spacer" />
            <button className="btn sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft size={15} /></button>
            <span className="num">Page {data.page} / {totalPages}</span>
            <button className="btn sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}><ChevronRight size={15} /></button>
          </div>
        )}
      </div>

      {editing && (
        <LeadFormModal
          lead={editing === 'new' ? undefined : editing}
          assignees={assignees}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
      {deleting && (
        <ConfirmModal
          title="Delete lead?"
          message={<>This permanently removes <strong>{deleting.name}</strong>. This can't be undone.</>}
          confirmLabel="Delete lead"
          danger
          busy={busy}
          onConfirm={confirmDelete}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}

function ContactLine({ value, masked }: { value: string | null; masked: boolean }) {
  if (!value) return <div className="contact-line muted">—</div>;
  if (masked) {
    return (
      <div className="contact-line">
        <span className="masked" title="Hidden by your permission template"><Lock size={12} />{value}</span>
      </div>
    );
  }
  return <div className="contact-line">{value}</div>;
}
