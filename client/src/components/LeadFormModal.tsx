import { Lock } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { useToast } from '../lib/toast';
import type { Assignee, Lead } from '../lib/types';
import { Modal } from './Modal';

interface Props {
  lead?: Lead;
  assignees: Assignee[];
  onClose: () => void;
  onSaved: () => void;
}

const SOURCES = ['Website', 'Referral', 'Facebook Ads', 'Google Ads', 'IndiaMART', 'Walk-in', 'Cold call'];

export function LeadFormModal({ lead, assignees, onClose, onSaved }: Props) {
  const { me, can, catalog } = useMe();
  const toast = useToast();
  const isEdit = !!lead;
  const phoneHidden = !can('fields.phone.view');
  const emailHidden = !can('fields.email.view');
  const canAssign = can('leads.assign');

  const [form, setForm] = useState({
    name: lead?.name ?? '',
    company: lead?.company ?? '',
    email: emailHidden ? '' : (lead?.email ?? ''),
    phone: phoneHidden ? '' : (lead?.phone ?? ''),
    status: lead?.status ?? 'new',
    source: lead?.source ?? '',
    dealValue: lead?.dealValue?.toString() ?? '',
    notes: lead?.notes ?? '',
    assignedTo: me.user.id as string | null,
  });
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    // Hidden fields are left out entirely - the API refuses writes to fields you can't read.
    const payload: Record<string, unknown> = {
      name: form.name,
      company: form.company,
      status: form.status,
      source: form.source,
      dealValue: form.dealValue === '' ? null : Number(form.dealValue),
      notes: form.notes,
    };
    if (!emailHidden) payload.email = form.email;
    if (!phoneHidden) payload.phone = form.phone;
    if (!isEdit && canAssign) payload.assignedTo = form.assignedTo;

    try {
      if (isEdit) {
        await api.patch(`/api/leads/${lead.id}`, payload);
        toast.success('Lead updated');
      } else {
        await api.post('/api/leads', payload);
        toast.success('Lead created');
      }
      onSaved();
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  }

  const hiddenInput = (label: string) => (
    <label className="field">
      <span>{label}</span>
      <input className="input" disabled value="Hidden for your role" />
    </label>
  );

  return (
    <Modal
      title={isEdit ? 'Edit lead' : 'New lead'}
      subtitle={isEdit ? `Created by ${lead.createdBy?.name ?? 'unknown'}` : undefined}
      onClose={onClose}
      footer={
        <>
          {(phoneHidden || emailHidden) && (
            <span className="small muted row" style={{ marginRight: 'auto' }}>
              <Lock size={13} /> Some contact fields are hidden by your template
            </span>
          )}
          <button className="btn" type="button" onClick={onClose}>Cancel</button>
          <button className="btn primary" type="submit" form="lead-form" disabled={busy}>
            {isEdit ? 'Save changes' : 'Create lead'}
          </button>
        </>
      }
    >
      <form id="lead-form" className="stack" onSubmit={submit}>
        <div className="grid-2">
          <label className="field">
            <span>Name *</span>
            <input className="input" value={form.name} onChange={set('name')} required maxLength={120} autoFocus />
          </label>
          <label className="field">
            <span>Company</span>
            <input className="input" value={form.company} onChange={set('company')} maxLength={120} />
          </label>
          {emailHidden ? hiddenInput('Email') : (
            <label className="field">
              <span>Email</span>
              <input className="input" type="email" value={form.email} onChange={set('email')} />
            </label>
          )}
          {phoneHidden ? hiddenInput('Phone') : (
            <label className="field">
              <span>Phone</span>
              <input className="input" value={form.phone} onChange={set('phone')} placeholder="+91 98765 43210" />
            </label>
          )}
          <label className="field">
            <span>Status</span>
            <select className="select" value={form.status} onChange={set('status')}>
              {catalog.leadStatuses.map((s) => <option key={s} value={s}>{s[0]!.toUpperCase() + s.slice(1)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Source</span>
            <select className="select" value={form.source} onChange={set('source')}>
              <option value="">—</option>
              {SOURCES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Deal value (₹)</span>
            <input className="input" type="number" min={0} step={1000} value={form.dealValue} onChange={set('dealValue')} />
          </label>
          {!isEdit && (
            <label className="field">
              <span>Assign to</span>
              {canAssign ? (
                <select
                  className="select"
                  value={form.assignedTo ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, assignedTo: e.target.value || null }))}
                >
                  <option value="">Unassigned</option>
                  {assignees.map((a) => <option key={a.id} value={a.id}>{a.id === me.user.id ? `${a.name} (me)` : a.name}</option>)}
                </select>
              ) : (
                <input className="input" disabled value={`${me.user.name} (you)`} title="Assigning to others needs the Assign leads permission" />
              )}
            </label>
          )}
        </div>
        <label className="field">
          <span>Notes</span>
          <textarea className="textarea" value={form.notes} onChange={set('notes')} maxLength={2000} />
        </label>
      </form>
    </Modal>
  );
}
