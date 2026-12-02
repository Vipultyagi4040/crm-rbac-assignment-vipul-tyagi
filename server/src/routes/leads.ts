import { Request, Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool';
import { deny, requirePermission } from '../middleware/auth';
import { AccessContext, can, leadScope } from '../permissions/access';
import { audit } from '../utils/audit';
import { toCsv } from '../utils/csv';
import { badRequest, notFound } from '../utils/errors';
import { LeadRow, hiddenFields, toLeadDto } from '../utils/leadFields';
import { emptyToNull, escapeLike, parseId } from '../utils/validation';

export const leadsRouter = Router();

export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'] as const;

const SELECT_LEAD = `
  SELECT l.*, a.name AS assigned_to_name, c.name AS created_by_name
    FROM leads l
    LEFT JOIN users a ON a.id = l.assigned_to
    LEFT JOIN users c ON c.id = l.created_by`;

const SORTS = {
  newest: 'l.created_at DESC, l.id',
  oldest: 'l.created_at ASC, l.id',
  name: 'lower(l.name) ASC, l.id',
  value: 'l.deal_value DESC NULLS LAST, l.id',
} as const;

const filterSchema = z.object({
  search: z.string().trim().max(100).optional().default(''),
  status: z.enum(LEAD_STATUSES).optional().or(z.literal('').transform(() => undefined)),
  assignedTo: z.union([z.string().uuid(), z.enum(['me', 'unassigned'])]).optional()
    .or(z.literal('').transform(() => undefined)),
  sort: z.enum(['newest', 'oldest', 'name', 'value']).optional().default('newest'),
});

const listSchema = filterSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

type Filters = z.infer<typeof filterSchema>;

/** Visibility scope + user filters. Search never matches on a field the user can't see. */
function buildWhere(ctx: AccessContext, filters: Filters, params: unknown[]): string {
  const where = [leadScope(ctx, params)];

  if (filters.status) {
    params.push(filters.status);
    where.push(`l.status = $${params.length}`);
  }
  if (filters.assignedTo === 'unassigned') {
    where.push('l.assigned_to IS NULL');
  } else if (filters.assignedTo) {
    params.push(filters.assignedTo === 'me' ? ctx.userId : filters.assignedTo);
    where.push(`l.assigned_to = $${params.length}`);
  }
  if (filters.search) {
    params.push(`%${escapeLike(filters.search)}%`);
    const p = `$${params.length}`;
    const matches = [`l.name ILIKE ${p}`, `l.company ILIKE ${p}`];
    // Otherwise a masked-phone user could discover numbers digit by digit through search.
    if (can(ctx, 'fields.email.view')) matches.push(`l.email ILIKE ${p}`);
    const digits = filters.search.replace(/\D/g, '');
    if (can(ctx, 'fields.phone.view') && digits.length >= 3) {
      params.push(`%${digits}%`);
      matches.push(`regexp_replace(coalesce(l.phone, ''), '\\D', '', 'g') LIKE $${params.length}`);
    }
    where.push(`(${matches.join(' OR ')})`);
  }
  return where.join(' AND ');
}

const leadFields = {
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: emptyToNull(z.string().trim().toLowerCase().email('Enter a valid email').max(160).nullable()).optional(),
  phone: emptyToNull(
    z.string().trim().max(30).regex(/^\+?[\d\s()-]{6,}$/, 'Enter a valid phone number').nullable(),
  ).optional(),
  company: emptyToNull(z.string().trim().max(120).nullable()).optional(),
  status: z.enum(LEAD_STATUSES).optional(),
  source: emptyToNull(z.string().trim().max(60).nullable()).optional(),
  dealValue: z.number().nonnegative().max(10_000_000_000).nullable().optional(),
  notes: z.string().max(2000).optional(),
};

// .strict() rejects unknown keys, so fields like org_id / assigned_to / created_by
// can't be smuggled into an update ("mass assignment").
const createSchema = z.object({ ...leadFields, assignedTo: z.string().uuid().nullable().optional() }).strict();
const updateSchema = z.object(leadFields).partial().strict();
const assignSchema = z.object({ assignedTo: z.string().uuid().nullable() }).strict();

/** You can't write to a field you aren't allowed to read. */
async function assertFieldsWritable(req: Request, body: Record<string, unknown>) {
  for (const field of hiddenFields(req.ctx)) {
    if (body[field] !== undefined) {
      await deny(req, `You don't have access to the ${field} field`, `fields.${field}.view`);
    }
  }
}

async function assertAssignableUser(ctx: AccessContext, userId: string) {
  const { rowCount } = await query(
    'SELECT 1 FROM users WHERE id = $1 AND org_id = $2 AND is_active',
    [userId, ctx.orgId],
  );
  if (!rowCount) throw badRequest('That team member does not exist in your organisation');
}

async function findVisibleLead(ctx: AccessContext, id: string): Promise<LeadRow> {
  const params: unknown[] = [id];
  const { rows } = await query<LeadRow>(`${SELECT_LEAD} WHERE l.id = $1 AND ${leadScope(ctx, params)}`, params);
  // Leads outside your scope (or org) are reported as "not found", not "forbidden",
  // so their existence isn't confirmed.
  if (!rows[0]) throw notFound('Lead');
  return rows[0];
}

// ---------------------------------------------------------------------------

leadsRouter.get('/', requirePermission('leads.view'), async (req, res) => {
  const filters = listSchema.parse(req.query);
  const params: unknown[] = [];
  const where = buildWhere(req.ctx, filters, params);

  const [{ rows }, { rows: [count] }] = await Promise.all([
    query<LeadRow>(
      `${SELECT_LEAD} WHERE ${where} ORDER BY ${SORTS[filters.sort]}
       LIMIT ${filters.pageSize} OFFSET ${(filters.page - 1) * filters.pageSize}`,
      params,
    ),
    query<{ total: number }>(`SELECT count(*)::int AS total FROM leads l WHERE ${where}`, params),
  ]);

  res.json({
    items: rows.map((r) => toLeadDto(r, req.ctx)),
    total: count.total,
    page: filters.page,
    pageSize: filters.pageSize,
  });
});

leadsRouter.get('/export', requirePermission('leads.view', 'leads.export'), async (req, res) => {
  const filters = filterSchema.parse(req.query);
  const params: unknown[] = [];
  const where = buildWhere(req.ctx, filters, params);
  const { rows } = await query<LeadRow>(
    `${SELECT_LEAD} WHERE ${where} ORDER BY ${SORTS[filters.sort]} LIMIT 50000`,
    params,
  );

  const leads = rows.map((r) => toLeadDto(r, req.ctx));
  const csv = toCsv(
    ['Name', 'Email', 'Phone', 'Company', 'Status', 'Source', 'Deal value (INR)', 'Assigned to', 'Created by', 'Created at', 'Notes'],
    leads.map((l) => [
      l.name, l.email, l.phone, l.company, l.status, l.source, l.dealValue,
      l.assignedTo?.name ?? 'Unassigned', l.createdBy?.name ?? '', new Date(l.createdAt).toISOString(), l.notes,
    ]),
  );

  await audit(req.ctx, 'leads.exported', 'lead', null, {
    count: leads.length,
    maskedFields: hiddenFields(req.ctx),
    filters: { search: filters.search || undefined, status: filters.status, assignedTo: filters.assignedTo },
  });

  const filename = `leads-${req.ctx.orgSlug}-${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
});

leadsRouter.get('/:id', requirePermission('leads.view'), async (req, res) => {
  const lead = await findVisibleLead(req.ctx, parseId(req.params.id, 'Lead'));
  res.json(toLeadDto(lead, req.ctx));
});

leadsRouter.post('/', requirePermission('leads.create'), async (req, res) => {
  const body = createSchema.parse(req.body);
  await assertFieldsWritable(req, body);

  // Without "Assign leads" a new lead always belongs to its creator.
  let assignedTo: string | null = req.ctx.userId;
  if (body.assignedTo !== undefined && body.assignedTo !== req.ctx.userId) {
    if (!can(req.ctx, 'leads.assign')) {
      await deny(req, 'You can only create leads assigned to yourself', 'leads.assign');
    }
    if (body.assignedTo) await assertAssignableUser(req.ctx, body.assignedTo);
    assignedTo = body.assignedTo;
  }

  const { rows: [created] } = await query<{ id: string }>(
    `INSERT INTO leads (org_id, name, email, phone, company, status, source, deal_value, notes, assigned_to, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [req.ctx.orgId, body.name, body.email ?? null, body.phone ?? null, body.company ?? null,
      body.status ?? 'new', body.source ?? null, body.dealValue ?? null, body.notes ?? '',
      assignedTo, req.ctx.userId],
  );
  const { rows: [lead] } = await query<LeadRow>(`${SELECT_LEAD} WHERE l.id = $1`, [created.id]);
  res.status(201).json(toLeadDto(lead, req.ctx));
});

leadsRouter.patch('/:id', requirePermission('leads.edit'), async (req, res) => {
  const id = parseId(req.params.id, 'Lead');
  const body = updateSchema.parse(req.body);
  await assertFieldsWritable(req, body);

  const columns: Record<string, string> = {
    name: 'name', email: 'email', phone: 'phone', company: 'company', status: 'status',
    source: 'source', dealValue: 'deal_value', notes: 'notes',
  };
  const params: unknown[] = [id];
  const sets: string[] = [];
  for (const [key, column] of Object.entries(columns)) {
    const value = body[key as keyof typeof body];
    if (value === undefined) continue;
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  }
  if (!sets.length) throw badRequest('Nothing to update');

  const { rows } = await query<{ id: string }>(
    `UPDATE leads l SET ${sets.join(', ')}, updated_at = now()
      WHERE l.id = $1 AND ${leadScope(req.ctx, params)} RETURNING l.id`,
    params,
  );
  if (!rows[0]) throw notFound('Lead');

  const { rows: [lead] } = await query<LeadRow>(`${SELECT_LEAD} WHERE l.id = $1`, [id]);
  res.json(toLeadDto(lead, req.ctx));
});

leadsRouter.post('/:id/assign', requirePermission('leads.assign'), async (req, res) => {
  const id = parseId(req.params.id, 'Lead');
  const { assignedTo } = assignSchema.parse(req.body);
  const before = await findVisibleLead(req.ctx, id);
  if (assignedTo) await assertAssignableUser(req.ctx, assignedTo);

  const params: unknown[] = [id, assignedTo];
  const { rowCount } = await query(
    `UPDATE leads l SET assigned_to = $2, updated_at = now() WHERE l.id = $1 AND ${leadScope(req.ctx, params)}`,
    params,
  );
  if (!rowCount) throw notFound('Lead');

  const { rows: [lead] } = await query<LeadRow>(`${SELECT_LEAD} WHERE l.id = $1`, [id]);
  await audit(req.ctx, 'lead.assigned', 'lead', id, {
    lead: lead.name,
    from: before.assigned_to_name ?? 'Unassigned',
    to: lead.assigned_to_name ?? 'Unassigned',
  });
  res.json(toLeadDto(lead, req.ctx));
});

leadsRouter.delete('/:id', requirePermission('leads.delete'), async (req, res) => {
  const id = parseId(req.params.id, 'Lead');
  const params: unknown[] = [id];
  const { rows } = await query<{ name: string }>(
    `DELETE FROM leads l WHERE l.id = $1 AND ${leadScope(req.ctx, params)} RETURNING l.name`,
    params,
  );
  if (!rows[0]) throw notFound('Lead');
  await audit(req.ctx, 'lead.deleted', 'lead', id, { lead: rows[0].name });
  res.status(204).end();
});
