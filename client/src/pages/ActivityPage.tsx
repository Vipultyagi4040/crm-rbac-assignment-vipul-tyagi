import { Ban, Download, ShieldCheck, Trash2, UserCog, UserRoundPlus, Users, ArrowRightLeft, ShieldAlert } from 'lucide-react';
import { ReactNode, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { timeAgo } from '../lib/format';
import type { AuditEntry } from '../lib/types';

type Filter = 'all' | 'access' | 'leads' | 'denied';

const FILTERS: { value: Filter; label: string; match: (a: string) => boolean }[] = [
  { value: 'all', label: 'Everything', match: () => true },
  { value: 'access', label: 'Permission changes', match: (a) => a.startsWith('template.') || a.startsWith('user.') || a.startsWith('team.') },
  { value: 'leads', label: 'Lead actions', match: (a) => a.startsWith('lead') },
  { value: 'denied', label: 'Blocked attempts', match: (a) => a === 'access.denied' },
];

type D = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function describe(entry: AuditEntry): { icon: ReactNode; tone?: string; text: ReactNode; chips?: ReactNode } {
  const d = entry.details as D;
  const chip = (text: string, tone = '') => <span key={text} className={`badge ${tone}`}>{text}</span>;

  switch (entry.action) {
    case 'template.created':
      return {
        icon: <ShieldCheck size={16} />, tone: 'perm',
        text: <>created template <strong>{d.template}</strong>{d.duplicatedFrom && <> (copy of {d.duplicatedFrom})</>}</>,
        chips: d.permissions?.map((p: string) => chip(p)),
      };
    case 'template.updated':
      return {
        icon: <ShieldCheck size={16} />, tone: 'perm',
        text: <>updated template <strong>{d.template}</strong>{d.renamedFrom && <> (was {d.renamedFrom})</>}
          {typeof d.affectedUsers === 'number' && <span className="muted"> · affects {d.affectedUsers} member(s)</span>}</>,
        chips: [
          ...(d.added ?? []).map((p: string) => chip(`+ ${p}`, 'accent')),
          ...(d.removed ?? []).map((p: string) => chip(`− ${p}`, 'danger')),
          d.visibility && chip(`visibility: ${d.visibility.from} → ${d.visibility.to}`, 'warn'),
          d.includeUnassigned !== undefined && chip(`unassigned pool ${d.includeUnassigned ? 'on' : 'off'}`, 'warn'),
        ],
      };
    case 'template.deleted':
      return { icon: <Trash2 size={16} />, tone: 'perm', text: <>deleted template <strong>{d.template}</strong></> };
    case 'user.created':
      return { icon: <UserRoundPlus size={16} />, tone: 'perm', text: <>added <strong>{d.member}</strong> ({d.email})</> };
    case 'user.updated':
      return {
        icon: <UserCog size={16} />, tone: 'perm',
        text: <>changed access for <strong>{d.member}</strong></>,
        chips: [
          d.template && chip(`template: ${d.template.from} → ${d.template.to}`, 'accent'),
          d.team && chip(`team: ${d.team.from} → ${d.team.to}`),
          d.active !== undefined && chip(d.active ? 'reactivated' : 'deactivated', d.active ? 'accent' : 'danger'),
        ],
      };
    case 'team.created':
      return { icon: <Users size={16} />, tone: 'perm', text: <>created team <strong>{d.team}</strong></> };
    case 'lead.assigned':
      return { icon: <ArrowRightLeft size={16} />, text: <>reassigned <strong>{d.lead}</strong> from {d.from} to {d.to}</> };
    case 'lead.deleted':
      return { icon: <Trash2 size={16} />, text: <>deleted lead <strong>{d.lead}</strong></> };
    case 'leads.exported':
      return {
        icon: <Download size={16} />,
        text: <>exported <strong>{d.count}</strong> lead(s) to CSV</>,
        chips: d.maskedFields?.length ? [chip(`${d.maskedFields.join(', ')} masked`, 'warn')] : undefined,
      };
    case 'access.denied':
      return {
        icon: <Ban size={16} />, tone: 'denied',
        text: <>was blocked by the API: <code>{d.method} {d.path}</code></>,
        chips: [chip(d.required === 'owner' ? 'owner only' : `missing: ${d.required}`, 'danger')],
      };
    default:
      return { icon: <ShieldAlert size={16} />, text: entry.action };
  }
}

export function ActivityPage() {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  useEffect(() => {
    api.get<AuditEntry[]>('/api/meta/audit?limit=200')
      .then(setEntries)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load activity'));
  }, []);

  const match = FILTERS.find((f) => f.value === filter)!.match;
  const visible = entries?.filter((e) => match(e.action)) ?? [];

  return (
    <>
      <div className="page-header">
        <div className="spacer">
          <h1>Activity log</h1>
          <p>Every permission change, sensitive lead action and blocked API attempt in your organisation.</p>
        </div>
      </div>

      {error ? (
        <div className="card empty">
          <ShieldAlert size={30} />
          <div><strong style={{ color: 'var(--text)' }}>{error}</strong></div>
        </div>
      ) : (
        <div className="card">
          <div className="tabs">
            {FILTERS.map((f) => (
              <button key={f.value} className={`tab${filter === f.value ? ' active' : ''}`} onClick={() => setFilter(f.value)}>
                {f.label}
              </button>
            ))}
          </div>
          {entries && visible.length === 0 && <div className="empty">Nothing here yet.</div>}
          <ul className="feed">
            {visible.map((entry) => {
              const { icon, tone, text, chips } = describe(entry);
              return (
                <li key={entry.id}>
                  <div className={`icon ${tone ?? ''}`}>{icon}</div>
                  <div style={{ minWidth: 0 }}>
                    <div><strong>{entry.actorName ?? 'Someone'}</strong> {text}</div>
                    {chips && <div className="chips">{chips}</div>}
                    <div className="meta" title={new Date(entry.createdAt).toLocaleString()}>{timeAgo(entry.createdAt)}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
