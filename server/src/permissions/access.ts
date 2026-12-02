import { PERMISSION_KEYS, LeadVisibility, PermissionKey } from './catalog';
import { query } from '../db/pool';

/**
 * Everything the API needs to know to authorise a request. It is rebuilt from the
 * database on every request (never cached in the JWT), which is why a template edit
 * takes effect on the user's very next request without them logging in again.
 */
export interface AccessContext {
  userId: string;
  orgId: string;
  orgName: string;
  orgSlug: string;
  name: string;
  email: string;
  isOwner: boolean;
  teamId: string | null;
  teamName: string | null;
  template: { id: string; name: string } | null;
  permissions: Set<PermissionKey>;
  leadVisibility: LeadVisibility;
  includeUnassigned: boolean;
}

interface AccessRow {
  id: string;
  org_id: string;
  org_name: string;
  org_slug: string;
  name: string;
  email: string;
  is_owner: boolean;
  is_active: boolean;
  team_id: string | null;
  team_name: string | null;
  template_id: string | null;
  template_name: string | null;
  lead_visibility: LeadVisibility | null;
  include_unassigned: boolean | null;
  permissions: string[];
}

export async function loadAccessContext(userId: string): Promise<AccessContext | null> {
  const { rows } = await query<AccessRow>(
    `SELECT u.id, u.org_id, o.name AS org_name, o.slug AS org_slug, u.name, u.email,
            u.is_owner, u.is_active, u.team_id, tm.name AS team_name,
            t.id AS template_id, t.name AS template_name, t.lead_visibility, t.include_unassigned,
            COALESCE(array_agg(tp.permission_key) FILTER (WHERE tp.permission_key IS NOT NULL), '{}') AS permissions
       FROM users u
       JOIN organizations o ON o.id = u.org_id
       LEFT JOIN teams tm ON tm.id = u.team_id
       LEFT JOIN permission_templates t ON t.id = u.template_id
       LEFT JOIN template_permissions tp ON tp.template_id = t.id
      WHERE u.id = $1
      GROUP BY u.id, o.id, tm.id, t.id`,
    [userId],
  );
  const row = rows[0];
  if (!row || !row.is_active) return null;

  // Owners are the organisation's super admin: every permission, every record.
  // Everyone else gets exactly what their template says - and nothing if they have no template.
  const permissions = row.is_owner
    ? new Set<PermissionKey>(PERMISSION_KEYS)
    : new Set(row.permissions.filter((p): p is PermissionKey => (PERMISSION_KEYS as string[]).includes(p)));

  return {
    userId: row.id,
    orgId: row.org_id,
    orgName: row.org_name,
    orgSlug: row.org_slug,
    name: row.name,
    email: row.email,
    isOwner: row.is_owner,
    teamId: row.team_id,
    teamName: row.team_name,
    template: row.template_id ? { id: row.template_id, name: row.template_name! } : null,
    permissions,
    leadVisibility: row.is_owner ? 'all' : (row.lead_visibility ?? 'assigned'),
    includeUnassigned: row.is_owner ? true : (row.include_unassigned ?? false),
  };
}

export function can(ctx: AccessContext, permission: PermissionKey): boolean {
  return ctx.permissions.has(permission);
}

/**
 * Builds the WHERE fragment that limits leads to what this user may see.
 * Every lead query (list, read, update, delete, assign, export) goes through this,
 * so record-level access can't be forgotten on one endpoint.
 * Values are pushed into `params`, never interpolated.
 */
export function leadScope(ctx: AccessContext, params: unknown[], alias = 'l'): string {
  params.push(ctx.orgId);
  const orgParam = `$${params.length}`;
  const conditions = [`${alias}.org_id = ${orgParam}`];

  if (ctx.leadVisibility === 'all') return conditions.join(' AND ');

  const ownership: string[] = [];
  if (ctx.leadVisibility === 'team' && ctx.teamId) {
    params.push(ctx.teamId);
    ownership.push(
      `${alias}.assigned_to IN (SELECT id FROM users WHERE org_id = ${orgParam} AND team_id = $${params.length})`,
    );
  } else {
    params.push(ctx.userId);
    ownership.push(`${alias}.assigned_to = $${params.length}`);
  }
  if (ctx.includeUnassigned) ownership.push(`${alias}.assigned_to IS NULL`);

  conditions.push(`(${ownership.join(' OR ')})`);
  return conditions.join(' AND ');
}

export function serializeAccess(ctx: AccessContext) {
  return {
    user: { id: ctx.userId, name: ctx.name, email: ctx.email },
    organization: { id: ctx.orgId, name: ctx.orgName, slug: ctx.orgSlug },
    isOwner: ctx.isOwner,
    team: ctx.teamId ? { id: ctx.teamId, name: ctx.teamName } : null,
    template: ctx.template,
    permissions: [...ctx.permissions],
    leadVisibility: ctx.leadVisibility,
    includeUnassigned: ctx.includeUnassigned,
  };
}
