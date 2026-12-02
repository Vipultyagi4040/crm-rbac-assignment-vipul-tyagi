import { Router } from 'express';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool';
import { requireOwner } from '../middleware/auth';
import { AccessContext } from '../permissions/access';
import {
  LEAD_VISIBILITY_VALUES, PERMISSION_KEYS, findMissingPrerequisites, permissionLabel,
} from '../permissions/catalog';
import { audit } from '../utils/audit';
import { HttpError, notFound } from '../utils/errors';
import { parseId } from '../utils/validation';

export const templatesRouter = Router();

// Only the owner manages templates. If a regular user could edit templates they could
// simply edit their own one - that's the "grant yourself permissions" hole we want closed.
templatesRouter.use(requireOwner);

const templateSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(60),
    description: z.string().trim().max(240).default(''),
    permissions: z.array(z.enum(PERMISSION_KEYS)).max(PERMISSION_KEYS.length)
      .transform((keys) => [...new Set(keys)]),
    leadVisibility: z.enum(LEAD_VISIBILITY_VALUES),
    includeUnassigned: z.boolean().default(false),
  })
  .strict()
  .superRefine((t, ctx) => {
    for (const problem of findMissingPrerequisites(t.permissions)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['permissions'], message: problem });
    }
  });

type TemplateInput = z.infer<typeof templateSchema>;

interface TemplateRow {
  id: string;
  name: string;
  description: string;
  lead_visibility: string;
  include_unassigned: boolean;
  permissions: string[];
  member_count: number;
  members: { id: string; name: string }[];
  updated_at: Date;
}

const SELECT_TEMPLATES = `
  SELECT t.id, t.name, t.description, t.lead_visibility, t.include_unassigned, t.updated_at,
         COALESCE((SELECT array_agg(permission_key ORDER BY p.sort_order)
                     FROM template_permissions tp JOIN permissions p ON p.key = tp.permission_key
                    WHERE tp.template_id = t.id), '{}') AS permissions,
         (SELECT count(*)::int FROM users u WHERE u.template_id = t.id) AS member_count,
         COALESCE((SELECT json_agg(json_build_object('id', u.id, 'name', u.name) ORDER BY u.name)
                     FROM users u WHERE u.template_id = t.id), '[]') AS members
    FROM permission_templates t`;

function toDto(t: TemplateRow) {
  return {
    id: t.id,
    name: t.name,
    description: t.description,
    permissions: t.permissions,
    leadVisibility: t.lead_visibility,
    includeUnassigned: t.include_unassigned,
    memberCount: t.member_count,
    members: t.members,
    updatedAt: t.updated_at,
  };
}

async function getTemplate(ctx: AccessContext, id: string, db: Pick<PoolClient, 'query'>) {
  const { rows } = await db.query<TemplateRow>(`${SELECT_TEMPLATES} WHERE t.id = $1 AND t.org_id = $2`, [id, ctx.orgId]);
  if (!rows[0]) throw notFound('Template');
  return rows[0];
}

async function writePermissions(client: PoolClient, templateId: string, permissions: string[]) {
  await client.query('DELETE FROM template_permissions WHERE template_id = $1', [templateId]);
  if (permissions.length) {
    await client.query(
      'INSERT INTO template_permissions (template_id, permission_key) SELECT $1, unnest($2::text[])',
      [templateId, permissions],
    );
  }
}

async function assertNameFree(client: PoolClient, ctx: AccessContext, name: string, exceptId?: string) {
  const { rowCount } = await client.query(
    'SELECT 1 FROM permission_templates WHERE org_id = $1 AND lower(name) = lower($2) AND id <> coalesce($3, gen_random_uuid())',
    [ctx.orgId, name, exceptId ?? null],
  );
  if (rowCount) throw new HttpError(409, `A template called "${name}" already exists`, 'CONFLICT');
}

// ---------------------------------------------------------------------------

templatesRouter.get('/', async (req, res) => {
  const { rows } = await query<TemplateRow>(
    `${SELECT_TEMPLATES} WHERE t.org_id = $1 ORDER BY t.created_at, t.name`,
    [req.ctx.orgId],
  );
  res.json(rows.map(toDto));
});

templatesRouter.post('/', async (req, res) => {
  const input = templateSchema.parse(req.body);
  const created = await withTransaction(async (client) => {
    await assertNameFree(client, req.ctx, input.name);
    const { rows: [t] } = await client.query<{ id: string }>(
      `INSERT INTO permission_templates (org_id, name, description, lead_visibility, include_unassigned)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [req.ctx.orgId, input.name, input.description, input.leadVisibility, input.includeUnassigned],
    );
    await writePermissions(client, t.id, input.permissions);
    await audit(req.ctx, 'template.created', 'template', t.id, {
      template: input.name,
      permissions: input.permissions.map(permissionLabel),
      leadVisibility: input.leadVisibility,
    }, client);
    return getTemplate(req.ctx, t.id, client);
  });
  res.status(201).json(toDto(created));
});

templatesRouter.put('/:id', async (req, res) => {
  const id = parseId(req.params.id, 'Template');
  const input: TemplateInput = templateSchema.parse(req.body);

  const updated = await withTransaction(async (client) => {
    const before = await getTemplate(req.ctx, id, client);
    await assertNameFree(client, req.ctx, input.name, id);
    await client.query(
      `UPDATE permission_templates
          SET name = $3, description = $4, lead_visibility = $5, include_unassigned = $6, updated_at = now()
        WHERE id = $1 AND org_id = $2`,
      [id, req.ctx.orgId, input.name, input.description, input.leadVisibility, input.includeUnassigned],
    );
    await writePermissions(client, id, input.permissions);

    // Record a readable diff, e.g. "+ Delete leads, visibility: assigned -> all"
    const added = input.permissions.filter((p) => !before.permissions.includes(p)).map(permissionLabel);
    const removed = before.permissions.filter((p) => !input.permissions.includes(p as never)).map(permissionLabel);
    const changes: Record<string, unknown> = { template: input.name };
    if (added.length) changes.added = added;
    if (removed.length) changes.removed = removed;
    if (before.name !== input.name) changes.renamedFrom = before.name;
    if (before.lead_visibility !== input.leadVisibility) {
      changes.visibility = { from: before.lead_visibility, to: input.leadVisibility };
    }
    if (before.include_unassigned !== input.includeUnassigned) changes.includeUnassigned = input.includeUnassigned;
    changes.affectedUsers = before.member_count;
    await audit(req.ctx, 'template.updated', 'template', id, changes, client);

    return getTemplate(req.ctx, id, client);
  });
  res.json(toDto(updated));
});

templatesRouter.post('/:id/duplicate', async (req, res) => {
  const id = parseId(req.params.id, 'Template');
  const copy = await withTransaction(async (client) => {
    const source = await getTemplate(req.ctx, id, client);
    let name = `${source.name} (copy)`.slice(0, 60);
    for (let n = 2; ; n++) {
      const { rowCount } = await client.query(
        'SELECT 1 FROM permission_templates WHERE org_id = $1 AND lower(name) = lower($2)', [req.ctx.orgId, name]);
      if (!rowCount) break;
      name = `${source.name} (copy ${n})`.slice(0, 60);
    }
    const { rows: [t] } = await client.query<{ id: string }>(
      `INSERT INTO permission_templates (org_id, name, description, lead_visibility, include_unassigned)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [req.ctx.orgId, name, source.description, source.lead_visibility, source.include_unassigned],
    );
    await writePermissions(client, t.id, source.permissions);
    await audit(req.ctx, 'template.created', 'template', t.id, { template: name, duplicatedFrom: source.name }, client);
    return getTemplate(req.ctx, t.id, client);
  });
  res.status(201).json(toDto(copy));
});

templatesRouter.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id, 'Template');
  await withTransaction(async (client) => {
    const template = await getTemplate(req.ctx, id, client);
    if (template.member_count > 0) {
      throw new HttpError(
        409,
        `"${template.name}" is still assigned to ${template.member_count} member(s). Move them to another template first.`,
        'TEMPLATE_IN_USE',
      );
    }
    await client.query('DELETE FROM permission_templates WHERE id = $1 AND org_id = $2', [id, req.ctx.orgId]);
    await audit(req.ctx, 'template.deleted', 'template', id, { template: template.name }, client);
  });
  res.status(204).end();
});
