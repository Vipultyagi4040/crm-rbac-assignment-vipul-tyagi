/**
 * The single source of truth for every permission the app understands.
 *
 * Organisations never edit this list - they combine these building blocks into
 * their own templates. Adding a new capability = add an entry here + enforce it
 * in a route. `npm run db:migrate` syncs this list into the `permissions` table so
 * template_permissions has a real foreign key to point at.
 */
export const PERMISSIONS = [
  {
    key: 'leads.view',
    label: 'View leads',
    description: 'See leads in the list and open lead details (within their visibility scope).',
    category: 'Leads',
    requires: [],
  },
  {
    key: 'leads.create',
    label: 'Create leads',
    description: 'Add new leads. Without "Assign leads" the new lead is assigned to themselves.',
    category: 'Leads',
    requires: ['leads.view'],
  },
  {
    key: 'leads.edit',
    label: 'Edit leads',
    description: 'Update details and status of leads they can see.',
    category: 'Leads',
    requires: ['leads.view'],
  },
  {
    key: 'leads.delete',
    label: 'Delete leads',
    description: 'Permanently remove leads they can see.',
    category: 'Leads',
    requires: ['leads.view'],
  },
  {
    key: 'leads.export',
    label: 'Export leads',
    description: 'Download visible leads as CSV. Hidden fields stay masked in the file.',
    category: 'Leads',
    requires: ['leads.view'],
  },
  {
    key: 'leads.assign',
    label: 'Assign leads',
    description: 'Assign or reassign leads to any active team member.',
    category: 'Leads',
    requires: ['leads.view'],
  },
  {
    key: 'fields.phone.view',
    label: 'See phone numbers',
    description: 'Without this, phone numbers are masked everywhere (list, export, search).',
    category: 'Field access',
    requires: ['leads.view'],
  },
  {
    key: 'fields.email.view',
    label: 'See email addresses',
    description: 'Without this, email addresses are masked everywhere (list, export, search).',
    category: 'Field access',
    requires: ['leads.view'],
  },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]['key'];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key) as [PermissionKey, ...PermissionKey[]];

export const LEAD_VISIBILITY = [
  {
    value: 'assigned',
    label: 'Assigned to them',
    description: 'Only leads assigned to the user.',
  },
  {
    value: 'team',
    label: 'Their team',
    description: "Leads assigned to anyone in the user's team. Falls back to 'Assigned' if the user has no team.",
  },
  {
    value: 'all',
    label: 'Entire organisation',
    description: 'Every lead in the organisation.',
  },
] as const;

export type LeadVisibility = (typeof LEAD_VISIBILITY)[number]['value'];
export const LEAD_VISIBILITY_VALUES = LEAD_VISIBILITY.map((v) => v.value) as [LeadVisibility, ...LeadVisibility[]];

export function permissionLabel(key: string): string {
  return PERMISSIONS.find((p) => p.key === key)?.label ?? key;
}

/** Returns a human readable problem for every permission whose prerequisite is missing. */
export function findMissingPrerequisites(keys: readonly string[]): string[] {
  const set = new Set(keys);
  const problems: string[] = [];
  for (const p of PERMISSIONS) {
    if (!set.has(p.key)) continue;
    for (const req of p.requires) {
      if (!set.has(req)) problems.push(`"${p.label}" requires "${permissionLabel(req)}"`);
    }
  }
  return problems;
}
