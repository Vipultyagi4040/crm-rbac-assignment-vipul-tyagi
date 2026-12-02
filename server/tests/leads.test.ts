import { describe, expect, it } from 'vitest';
import { leadIdsAssignedTo, loginAs, pool, seed, unassignedLeadIds, useTestDatabase } from './helpers';

useTestDatabase();

type Lead = { id: string; phone: string | null; email: string | null; assignedTo: { id: string } | null };

describe('record-level visibility', () => {
  it('"assigned" users only see their own leads', async () => {
    const rohan = await loginAs('acme', 'rohan@acme.test');
    const { body } = await rohan.get('/api/leads?pageSize=100').expect(200);
    const own = await leadIdsAssignedTo(seed.orgs.acme.users.junior);

    expect(body.total).toBe(own.length);
    expect(body.items.every((l: Lead) => l.assignedTo?.id === seed.orgs.acme.users.junior)).toBe(true);
  });

  it('"assigned" users cannot read, edit or export someone else\'s lead', async () => {
    const rohan = await loginAs('acme', 'rohan@acme.test');
    const [snehasLead] = await leadIdsAssignedTo(seed.orgs.acme.users.junior2);

    await rohan.get(`/api/leads/${snehasLead}`).expect(404);
    await rohan.patch(`/api/leads/${snehasLead}`).send({ status: 'won' }).expect(404);
  });

  it('"team" users see their team\'s leads plus the unassigned pool', async () => {
    const vikram = await loginAs('acme', 'vikram@acme.test'); // Team Lead, North Zone
    const { body } = await vikram.get('/api/leads?pageSize=100').expect(200);
    const { users } = seed.orgs.acme;
    const expected = [
      ...(await leadIdsAssignedTo(users.lead)),
      ...(await leadIdsAssignedTo(users.senior)),
      ...(await leadIdsAssignedTo(users.junior)),
      ...(await unassignedLeadIds(seed.orgs.acme.id)),
    ];
    expect(body.items.map((l: Lead) => l.id).sort()).toEqual(expected.sort());

    const [southLead] = await leadIdsAssignedTo(users.junior2);
    await vikram.get(`/api/leads/${southLead}`).expect(404);
  });

  it('"all" users see every lead in their organisation', async () => {
    const arjun = await loginAs('acme', 'arjun@acme.test');
    const { body } = await arjun.get('/api/leads?pageSize=1').expect(200);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM leads WHERE org_id = $1', [seed.orgs.acme.id]);
    expect(body.total).toBe(rows[0].n);
  });

  it('a member without a template has no access at all', async () => {
    const neha = await loginAs('acme', 'neha@acme.test');
    await neha.get('/api/leads').expect(403);
  });
});

describe('action permissions are enforced by the API', () => {
  it('junior caller cannot create, delete, export or assign', async () => {
    const rohan = await loginAs('acme', 'rohan@acme.test');
    const [ownLead] = await leadIdsAssignedTo(seed.orgs.acme.users.junior);

    await rohan.post('/api/leads').send({ name: 'Sneaky lead' }).expect(403);
    await rohan.delete(`/api/leads/${ownLead}`).expect(403);
    await rohan.get('/api/leads/export').expect(403);
    await rohan.post(`/api/leads/${ownLead}/assign`).send({ assignedTo: seed.orgs.acme.users.junior }).expect(403);
    // but can edit their own lead
    await rohan.patch(`/api/leads/${ownLead}`).send({ status: 'contacted' }).expect(200);
  });

  it('denied attempts are written to the audit log', async () => {
    const rohan = await loginAs('acme', 'rohan@acme.test');
    const [ownLead] = await leadIdsAssignedTo(seed.orgs.acme.users.junior);
    await rohan.delete(`/api/leads/${ownLead}`).expect(403);

    const { rows } = await pool.query(
      `SELECT details FROM audit_logs WHERE action = 'access.denied' AND actor_id = $1`, [seed.orgs.acme.users.junior]);
    expect(rows[0].details).toMatchObject({ method: 'DELETE', required: 'leads.delete' });
  });

  it('senior caller creates leads that are always assigned to themselves', async () => {
    const priya = await loginAs('acme', 'priya@acme.test');
    const { body } = await priya.post('/api/leads').send({ name: 'Walk-in customer', phone: '+91 98111 22233' }).expect(201);
    expect(body.assignedTo.id).toBe(seed.orgs.acme.users.senior);

    // trying to hand it to someone else needs the Assign permission
    await priya.post('/api/leads').send({ name: 'Other', assignedTo: seed.orgs.acme.users.junior }).expect(403);
  });

  it('protected columns cannot be smuggled into an update', async () => {
    const arjun = await loginAs('acme', 'arjun@acme.test');
    const [lead] = await leadIdsAssignedTo(seed.orgs.acme.users.manager);
    await arjun.patch(`/api/leads/${lead}`).send({ org_id: seed.orgs.globex.id }).expect(400);
    await arjun.patch(`/api/leads/${lead}`).send({ assignedTo: seed.orgs.acme.users.junior }).expect(400);
  });

  it('manager can assign, reassign and delete', async () => {
    const arjun = await loginAs('acme', 'arjun@acme.test');
    const [lead] = await unassignedLeadIds(seed.orgs.acme.id);
    const { body } = await arjun.post(`/api/leads/${lead}/assign`)
      .send({ assignedTo: seed.orgs.acme.users.junior }).expect(200);
    expect(body.assignedTo.id).toBe(seed.orgs.acme.users.junior);

    // Rohan can now see it
    const rohan = await loginAs('acme', 'rohan@acme.test');
    await rohan.get(`/api/leads/${lead}`).expect(200);

    await arjun.delete(`/api/leads/${lead}`).expect(204);
    await rohan.get(`/api/leads/${lead}`).expect(404);
  });

  it('validates input', async () => {
    const arjun = await loginAs('acme', 'arjun@acme.test');
    await arjun.post('/api/leads').send({ name: '' }).expect(400);
    await arjun.post('/api/leads').send({ name: 'X', email: 'not-an-email' }).expect(400);
    await arjun.get('/api/leads/not-a-uuid').expect(404);
  });
});

describe('field-level security', () => {
  it('masks phone and email for users without field access', async () => {
    const ananya = await loginAs('acme', 'ananya@acme.test'); // Auditor
    const { body } = await ananya.get('/api/leads?pageSize=100').expect(200);
    const withPhone = body.items.find((l: Lead) => l.phone);
    expect(withPhone.phone).toMatch(/^\+•• ••••• ••\d{3}$/);
    const withEmail = body.items.find((l: Lead) => l.email);
    expect(withEmail.email).toMatch(/^.•••@/);
  });

  it('search cannot be used to discover hidden phone numbers', async () => {
    const { rows: [lead] } = await pool.query(
      'SELECT phone FROM leads WHERE org_id = $1 AND phone IS NOT NULL LIMIT 1', [seed.orgs.acme.id]);
    const digits = lead.phone.replace(/\D/g, '').slice(-6);

    const arjun = await loginAs('acme', 'arjun@acme.test');
    const visible = await arjun.get(`/api/leads?search=${digits}`).expect(200);
    expect(visible.body.total).toBeGreaterThan(0);

    const ananya = await loginAs('acme', 'ananya@acme.test');
    const masked = await ananya.get(`/api/leads?search=${digits}`).expect(200);
    expect(masked.body.total).toBe(0);
  });

  it('export keeps hidden fields masked and respects visibility', async () => {
    const ananya = await loginAs('acme', 'ananya@acme.test');
    const res = await ananya.get('/api/leads/export').expect(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain('+•• •••••');
    expect(res.text).not.toMatch(/\+91 \d{5}/);
  });
});
