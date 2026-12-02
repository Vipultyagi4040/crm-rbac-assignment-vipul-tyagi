import { FormEvent, useState } from 'react';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { togglePermission } from '../lib/permissions';
import { useToast } from '../lib/toast';
import type { LeadVisibility, Template, TemplateInput } from '../lib/types';
import { Modal } from './Modal';

interface Props {
  template?: Template;
  onClose: () => void;
  onSaved: (t: Template) => void;
}

export function TemplateEditor({ template, onClose, onSaved }: Props) {
  const { catalog } = useMe();
  const toast = useToast();
  const [form, setForm] = useState<TemplateInput>({
    name: template?.name ?? '',
    description: template?.description ?? '',
    permissions: template?.permissions ?? ['leads.view'],
    leadVisibility: template?.leadVisibility ?? 'assigned',
    includeUnassigned: template?.includeUnassigned ?? false,
  });
  const [busy, setBusy] = useState(false);
  const categories = [...new Set(catalog.permissions.map((p) => p.category))];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const saved = template
        ? await api.put<Template>(`/api/templates/${template.id}`, form)
        : await api.post<Template>('/api/templates', form);
      toast.success(template ? `Saved "${saved.name}"` : `Created "${saved.name}"`);
      onSaved(saved);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      wide
      title={template ? `Edit "${template.name}"` : 'New permission template'}
      subtitle={
        template
          ? template.memberCount
            ? `${template.memberCount} member(s) use this template. They get the new access on their next request.`
            : 'Nobody is using this template yet.'
          : 'Define what members can do and which leads they can see.'
      }
      onClose={onClose}
      footer={
        <>
          <button className="btn" type="button" onClick={onClose}>Cancel</button>
          <button className="btn primary" type="submit" form="template-form" disabled={busy}>
            {template ? 'Save template' : 'Create template'}
          </button>
        </>
      }
    >
      <form id="template-form" className="stack" onSubmit={submit}>
        <div className="grid-2">
          <label className="field">
            <span>Template name *</span>
            <input className="input" value={form.name} required maxLength={60} autoFocus
              onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Senior Caller" />
          </label>
          <label className="field">
            <span>Description</span>
            <input className="input" value={form.description} maxLength={240}
              onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Who is this for?" />
          </label>
        </div>

        <div className="field">
          <span>Lead visibility <span className="hint">— which records they can see at all</span></span>
          <div className="choice-cards">
            {catalog.leadVisibility.map((v) => (
              <button
                type="button"
                key={v.value}
                className={`choice-card${form.leadVisibility === v.value ? ' selected' : ''}`}
                onClick={() => setForm({ ...form, leadVisibility: v.value as LeadVisibility })}
              >
                <strong>{v.label}</strong>
                <span>{v.description}</span>
              </button>
            ))}
          </div>
          <label className="checkbox" style={{ marginTop: 6, opacity: form.leadVisibility === 'all' ? 0.5 : 1 }}>
            <input
              type="checkbox"
              disabled={form.leadVisibility === 'all'}
              checked={form.includeUnassigned && form.leadVisibility !== 'all'}
              onChange={(e) => setForm({ ...form, includeUnassigned: e.target.checked })}
            />
            <span>
              Also show unassigned leads
              <span className="hint" style={{ display: 'block' }}>Useful for a shared pool that callers pick from.</span>
            </span>
          </label>
        </div>

        <div className="field">
          <span>Permissions <span className="hint">— dependencies like “View leads” are ticked automatically</span></span>
          <div className="stack" style={{ gap: 10 }}>
            {categories.map((category) => (
              <div className="perm-group" key={category}>
                <h4>{category}</h4>
                {catalog.permissions.filter((p) => p.category === category).map((p) => (
                  <label className="checkbox" key={p.key}>
                    <input
                      type="checkbox"
                      checked={form.permissions.includes(p.key)}
                      onChange={(e) => setForm({
                        ...form,
                        permissions: togglePermission(form.permissions, p.key, e.target.checked, catalog.permissions),
                      })}
                    />
                    <span>
                      <strong style={{ fontWeight: 500 }}>{p.label}</strong>
                      <span className="hint" style={{ display: 'block' }}>{p.description}</span>
                    </span>
                  </label>
                ))}
              </div>
            ))}
          </div>
        </div>
      </form>
    </Modal>
  );
}
