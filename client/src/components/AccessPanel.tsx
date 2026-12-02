import { Check, Minus } from 'lucide-react';
import { useMe } from '../lib/auth';
import { describeScope } from '../lib/format';
import { Modal } from './Modal';

/** "What can I do?" - the effective permissions the server computed for this user. */
export function AccessPanel({ onClose }: { onClose: () => void }) {
  const { me, catalog } = useMe();
  const categories = [...new Set(catalog.permissions.map((p) => p.category))];

  return (
    <Modal
      title="My access"
      subtitle={
        me.isOwner
          ? 'You are the organisation owner - you have every permission.'
          : me.template
            ? <>From the <strong>{me.template.name}</strong> template. Changes by your owner apply instantly.</>
            : 'You have not been given a permission template yet, so you have no access.'
      }
      onClose={onClose}
    >
      <div className="stack">
        <div className="notice">
          {describeScope(me.leadVisibility, me.includeUnassigned, me.team?.name ?? null, me.organization.name)}.
        </div>
        {categories.map((category) => (
          <div key={category}>
            <div className="small muted" style={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em' }}>
              {category}
            </div>
            <ul className="access-list">
              {catalog.permissions.filter((p) => p.category === category).map((p) => {
                const has = me.permissions.includes(p.key);
                return (
                  <li key={p.key}>
                    {has ? <Check size={16} className="yes" /> : <Minus size={16} className="no" />}
                    <span style={{ color: has ? undefined : 'var(--muted)' }}>{p.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </Modal>
  );
}
