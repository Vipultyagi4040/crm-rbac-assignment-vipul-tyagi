import { Check, Copy, Info, Minus, Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { ConfirmModal } from '../components/Modal';
import { TemplateEditor } from '../components/TemplateEditor';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { VISIBILITY_SHORT } from '../lib/format';
import { toInput, togglePermission } from '../lib/permissions';
import { useToast } from '../lib/toast';
import type { LeadVisibility, Template } from '../lib/types';

export function TemplatesPage() {
  const { catalog, refresh } = useMe();
  const toast = useToast();
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Template | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Template | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setTemplates(await api.get<Template[]>('/api/templates'));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load templates');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Inline edit from the matrix: sends the full template with one thing changed. */
  async function quickUpdate(t: Template, change: Partial<ReturnType<typeof toInput>>, summary: string) {
    setSavingId(t.id);
    try {
      const saved = await api.put<Template>(`/api/templates/${t.id}`, { ...toInput(t), ...change });
      setTemplates((list) => list?.map((x) => (x.id === saved.id ? saved : x)) ?? null);
      toast.success(`${t.name}: ${summary}${t.memberCount ? ` · applies to ${t.memberCount} member(s) now` : ''}`);
      refresh();
    } catch (err) {
      toast.error(err);
    } finally {
      setSavingId(null);
    }
  }

  async function duplicate(t: Template) {
    try {
      const copy = await api.post<Template>(`/api/templates/${t.id}/duplicate`);
      setTemplates((list) => (list ? [...list, copy] : list));
      toast.success(`Created "${copy.name}"`);
    } catch (err) {
      toast.error(err);
    }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api.del(`/api/templates/${deleting.id}`);
      setTemplates((list) => list?.filter((x) => x.id !== deleting.id) ?? null);
      toast.success(`Deleted "${deleting.name}"`);
    } catch (err) {
      toast.error(err);
    } finally {
      setDeleting(null);
    }
  }

  const categories = [...new Set(catalog.permissions.map((p) => p.category))];

  return (
    <>
      <div className="page-header">
        <div className="spacer">
          <h1>Permission templates</h1>
          <p>Reusable bundles of permissions and lead visibility. Click any cell to change it.</p>
        </div>
        <button className="btn primary" onClick={() => setEditing('new')}><Plus size={15} /> New template</button>
      </div>

      <div className="notice">
        <Info size={16} />
        <span>
          Edits apply to everyone on the template on their <strong>next request</strong> - permissions are read from the
          database each time, not baked into the login session.
        </span>
      </div>

      {error && (
        <div className="card empty">
          <ShieldAlert size={30} />
          <div><strong style={{ color: 'var(--text)' }}>{error}</strong></div>
          <div className="small">The API refused this request (owner only).</div>
        </div>
      )}

      {templates && (
        <div className="card table-wrap">
          <table className="table matrix">
            <thead>
              <tr>
                <th>Permission</th>
                {templates.map((t) => (
                  <th key={t.id}>
                    <div className="tpl-head">
                      <span title={t.description}>{t.name}</span>
                      <span className="badge">{t.memberCount} member{t.memberCount === 1 ? '' : 's'}</span>
                      <div className="tpl-actions">
                        <button className="btn ghost icon sm" title="Edit" onClick={() => setEditing(t)}><Pencil size={14} /></button>
                        <button className="btn ghost icon sm" title="Duplicate" onClick={() => duplicate(t)}><Copy size={14} /></button>
                        <button className="btn ghost icon sm danger" title="Delete" onClick={() => setDeleting(t)}><Trash2 size={14} /></button>
                      </div>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <Fragment key={category}>
                  <tr className="cat-row"><td colSpan={templates.length + 1}>{category}</td></tr>
                  {catalog.permissions.filter((p) => p.category === category).map((p) => (
                    <tr key={p.key}>
                      <td>
                        <div className="perm-name">{p.label}</div>
                        <div className="perm-desc">{p.description}</div>
                      </td>
                      {templates.map((t) => {
                        const on = t.permissions.includes(p.key);
                        return (
                          <td key={t.id}>
                            <button
                              className={`cell-toggle${on ? ' on' : ''}`}
                              disabled={savingId === t.id}
                              aria-pressed={on}
                              title={`${on ? 'Revoke' : 'Grant'} "${p.label}" for ${t.name}`}
                              onClick={() => quickUpdate(
                                t,
                                { permissions: togglePermission(t.permissions, p.key, !on, catalog.permissions) },
                                `${p.label} ${on ? 'revoked' : 'granted'}`,
                              )}
                            >
                              {on ? <Check size={17} strokeWidth={2.5} /> : <Minus size={16} />}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}

              <tr className="cat-row"><td colSpan={templates.length + 1}>Record access</td></tr>
              <tr>
                <td>
                  <div className="perm-name">Lead visibility</div>
                  <div className="perm-desc">Which leads members can see at all.</div>
                </td>
                {templates.map((t) => (
                  <td key={t.id}>
                    <select
                      className="select sm"
                      style={{ width: 'auto' }}
                      value={t.leadVisibility}
                      disabled={savingId === t.id}
                      onChange={(e) => {
                        const v = e.target.value as LeadVisibility;
                        const label = catalog.leadVisibility.find((x) => x.value === v)?.label ?? v;
                        quickUpdate(t, { leadVisibility: v }, `visibility set to "${label}"`);
                      }}
                    >
                      {catalog.leadVisibility.map((v) => <option key={v.value} value={v.value}>{VISIBILITY_SHORT[v.value]}</option>)}
                    </select>
                  </td>
                ))}
              </tr>
              <tr>
                <td>
                  <div className="perm-name">Unassigned pool</div>
                  <div className="perm-desc">Also see leads nobody owns yet.</div>
                </td>
                {templates.map((t) => {
                  const on = t.includeUnassigned || t.leadVisibility === 'all';
                  return (
                    <td key={t.id}>
                      <button
                        className={`cell-toggle${on ? ' on' : ''}`}
                        disabled={savingId === t.id || t.leadVisibility === 'all'}
                        title={t.leadVisibility === 'all' ? 'Already included with "Entire organisation"' : undefined}
                        onClick={() => quickUpdate(t, { includeUnassigned: !t.includeUnassigned },
                          `unassigned pool ${t.includeUnassigned ? 'hidden' : 'visible'}`)}
                      >
                        {on ? <Check size={17} strokeWidth={2.5} /> : <Minus size={16} />}
                      </button>
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td><div className="perm-name">Members</div></td>
                {templates.map((t) => (
                  <td key={t.id} className="small muted">
                    {t.members.length ? t.members.map((m) => m.name).join(', ') : '—'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          {templates.length === 0 && <div className="empty">No templates yet. Create one to start giving your team access.</div>}
        </div>
      )}

      {editing && (
        <TemplateEditor
          template={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); refresh(); }}
        />
      )}
      {deleting && (
        <ConfirmModal
          title={`Delete "${deleting.name}"?`}
          message={
            deleting.memberCount
              ? `${deleting.memberCount} member(s) still use this template. Move them to another template on the Team page first.`
              : 'This template is not in use and can be safely removed.'
          }
          confirmLabel="Delete template"
          danger
          onConfirm={remove}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}
