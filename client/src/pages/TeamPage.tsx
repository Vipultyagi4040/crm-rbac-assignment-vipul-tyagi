import { Crown, Plus, ShieldAlert, UserPlus } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Modal } from '../components/Modal';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { useToast } from '../lib/toast';
import type { Member, Team, Template } from '../lib/types';

export function TeamPage() {
  const { refresh } = useMe();
  const toast = useToast();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [newTeam, setNewTeam] = useState('');

  const load = useCallback(async () => {
    try {
      const [m, t, tm] = await Promise.all([
        api.get<Member[]>('/api/users'),
        api.get<Template[]>('/api/templates'),
        api.get<Team[]>('/api/teams'),
      ]);
      setMembers(m);
      setTemplates(t);
      setTeams(tm);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load team');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function update(member: Member, change: Partial<{ templateId: string | null; teamId: string | null; isActive: boolean }>, message: string) {
    try {
      await api.patch(`/api/users/${member.id}`, change);
      toast.success(message);
      await load();
      refresh();
    } catch (err) {
      toast.error(err);
    }
  }

  async function createTeam(e: FormEvent) {
    e.preventDefault();
    if (!newTeam.trim()) return;
    try {
      await api.post('/api/teams', { name: newTeam });
      setNewTeam('');
      toast.success(`Team "${newTeam.trim()}" created`);
      load();
    } catch (err) {
      toast.error(err);
    }
  }

  if (error) {
    return (
      <div className="card empty">
        <ShieldAlert size={30} />
        <div><strong style={{ color: 'var(--text)' }}>{error}</strong></div>
        <div className="small">The API refused this request (owner only).</div>
      </div>
    );
  }

  return (
    <>
      <div className="page-header">
        <div className="spacer">
          <h1>Team</h1>
          <p>Assign each member a permission template and a team. Changes take effect on their next click.</p>
        </div>
        <button className="btn primary" onClick={() => setAdding(true)}><UserPlus size={15} /> Add member</button>
      </div>

      <div className="card table-wrap" style={{ marginBottom: 20 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Member</th>
              <th>Permission template</th>
              <th>Team</th>
              <th style={{ textAlign: 'right' }}>Assigned leads</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {members?.map((m) => (
              <tr key={m.id} style={{ opacity: m.isActive ? 1 : 0.55 }}>
                <td>
                  <div className="row">
                    <Avatar name={m.name} />
                    <div className="primary-cell">
                      <strong>{m.name}</strong>
                      <span>{m.email}</span>
                    </div>
                  </div>
                </td>
                {m.isOwner ? (
                  <>
                    <td><span className="badge owner"><Crown size={12} /> Owner · full access</span></td>
                    <td className="muted">—</td>
                  </>
                ) : (
                  <>
                    <td>
                      <select
                        className="select sm"
                        style={{ width: 190 }}
                        value={m.template?.id ?? ''}
                        onChange={(e) => {
                          const t = templates.find((x) => x.id === e.target.value);
                          update(m, { templateId: e.target.value || null },
                            `${m.name} is now ${t ? `on "${t.name}"` : 'without access'}`);
                        }}
                      >
                        <option value="">No access</option>
                        {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    </td>
                    <td>
                      <select
                        className="select sm"
                        style={{ width: 150 }}
                        value={m.team?.id ?? ''}
                        onChange={(e) => {
                          const t = teams.find((x) => x.id === e.target.value);
                          update(m, { teamId: e.target.value || null }, `${m.name} moved to ${t?.name ?? 'no team'}`);
                        }}
                      >
                        <option value="">No team</option>
                        {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    </td>
                  </>
                )}
                <td className="num" style={{ textAlign: 'right' }}>{m.assignedLeads}</td>
                <td>
                  {m.isOwner ? (
                    <span className="badge accent">Active</span>
                  ) : (
                    <button
                      className={`btn sm${m.isActive ? '' : ' primary'}`}
                      onClick={() => update(m, { isActive: !m.isActive }, `${m.name} ${m.isActive ? 'deactivated' : 'reactivated'}`)}
                    >
                      {m.isActive ? 'Deactivate' : 'Reactivate'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card card-pad">
        <div className="row" style={{ marginBottom: 10 }}>
          <h3 style={{ fontSize: 15 }}>Teams</h3>
          <span className="muted small">Used by the “Their team” lead visibility option.</span>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {teams.map((t) => <span className="badge" key={t.id}>{t.name} · {t.memberCount}</span>)}
          <form onSubmit={createTeam} className="row">
            <input className="input" style={{ width: 180, height: 28 }} placeholder="New team name"
              value={newTeam} onChange={(e) => setNewTeam(e.target.value)} maxLength={60} />
            <button className="btn sm" type="submit"><Plus size={14} /> Add</button>
          </form>
        </div>
      </div>

      {adding && (
        <AddMemberModal
          templates={templates}
          teams={teams}
          onClose={() => setAdding(false)}
          onCreated={() => { setAdding(false); load(); }}
        />
      )}
    </>
  );
}

function AddMemberModal({ templates, teams, onClose, onCreated }: {
  templates: Template[]; teams: Team[]; onClose: () => void; onCreated: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', password: '', templateId: '', teamId: '' });
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/api/users', {
        ...form,
        templateId: form.templateId || null,
        teamId: form.teamId || null,
      });
      toast.success(`${form.name} added`);
      onCreated();
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Add team member"
      subtitle="They can sign in straight away with the temporary password you set."
      onClose={onClose}
      footer={
        <>
          <button className="btn" type="button" onClick={onClose}>Cancel</button>
          <button className="btn primary" form="member-form" type="submit" disabled={busy}>Add member</button>
        </>
      }
    >
      <form id="member-form" className="stack" onSubmit={submit}>
        <div className="grid-2">
          <label className="field">
            <span>Full name *</span>
            <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </label>
          <label className="field">
            <span>Email *</span>
            <input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          <label className="field">
            <span>Temporary password *</span>
            <input className="input" type="text" required minLength={8} value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="min. 8 characters" />
          </label>
          <label className="field">
            <span>Permission template</span>
            <select className="select" value={form.templateId} onChange={(e) => setForm({ ...form, templateId: e.target.value })}>
              <option value="">No access (decide later)</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Team</span>
            <select className="select" value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value })}>
              <option value="">No team</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        </div>
      </form>
    </Modal>
  );
}
