import bcrypt from 'bcryptjs';
import { Pool, PoolClient } from 'pg';
import type { LeadVisibility, PermissionKey } from '../permissions/catalog';

export const DEMO_PASSWORD = 'Password@123';

interface TemplateSeed {
  name: string;
  description: string;
  permissions: PermissionKey[];
  visibility: LeadVisibility;
  includeUnassigned?: boolean;
}

interface UserSeed {
  key: string;
  name: string;
  email: string;
  owner?: boolean;
  template?: string;
  team?: string;
  leads: number;
}

interface OrgSeed {
  name: string;
  slug: string;
  teams: string[];
  templates: TemplateSeed[];
  users: UserSeed[];
  unassignedLeads: number;
  leadPrefix: string;
}

const CONTACT: PermissionKey[] = ['fields.phone.view', 'fields.email.view'];

// The first three templates mirror the example matrix from the assignment brief.
// None of them is special in code - an owner can edit, rename or delete any of them.
export const ORGS: OrgSeed[] = [
  {
    name: 'Acme Realty',
    slug: 'acme',
    teams: ['North Zone', 'South Zone'],
    templates: [
      {
        name: 'Junior Caller',
        description: 'New callers. Work only their own leads, cannot add or remove records.',
        permissions: ['leads.view', 'leads.edit', ...CONTACT],
        visibility: 'assigned',
      },
      {
        name: 'Senior Caller',
        description: 'Experienced callers. Can also add new leads they source.',
        permissions: ['leads.view', 'leads.create', 'leads.edit', ...CONTACT],
        visibility: 'assigned',
      },
      {
        name: 'Manager',
        description: 'Full control over every lead in the organisation.',
        permissions: [
          'leads.view', 'leads.create', 'leads.edit', 'leads.delete',
          'leads.export', 'leads.assign', ...CONTACT,
        ],
        visibility: 'all',
      },
      {
        name: 'Team Lead',
        description: "Sees their team's pipeline and the unassigned pool, distributes leads.",
        permissions: ['leads.view', 'leads.create', 'leads.edit', 'leads.assign', ...CONTACT],
        visibility: 'team',
        includeUnassigned: true,
      },
      {
        name: 'Auditor',
        description: 'Read-only compliance review. Contact details are masked.',
        permissions: ['leads.view', 'leads.export'],
        visibility: 'all',
      },
    ],
    users: [
      { key: 'owner', name: 'Kavya Mehta', email: 'kavya@acme.test', owner: true, leads: 3 },
      { key: 'manager', name: 'Arjun Rao', email: 'arjun@acme.test', template: 'Manager', leads: 5 },
      { key: 'lead', name: 'Vikram Shah', email: 'vikram@acme.test', template: 'Team Lead', team: 'North Zone', leads: 4 },
      { key: 'senior', name: 'Priya Nair', email: 'priya@acme.test', template: 'Senior Caller', team: 'North Zone', leads: 8 },
      { key: 'junior', name: 'Rohan Verma', email: 'rohan@acme.test', template: 'Junior Caller', team: 'North Zone', leads: 7 },
      { key: 'junior2', name: 'Sneha Kulkarni', email: 'sneha@acme.test', template: 'Junior Caller', team: 'South Zone', leads: 7 },
      { key: 'auditor', name: 'Ananya Das', email: 'ananya@acme.test', template: 'Auditor', leads: 0 },
      { key: 'newbie', name: 'Neha Joshi', email: 'neha@acme.test', team: 'South Zone', leads: 0 },
    ],
    unassignedLeads: 6,
    leadPrefix: 'acme',
  },
  {
    name: 'Globex Solar',
    slug: 'globex',
    teams: ['Inside Sales'],
    templates: [
      {
        name: 'Sales Executive',
        description: 'Handles their own pipeline end to end.',
        permissions: ['leads.view', 'leads.create', 'leads.edit', ...CONTACT],
        visibility: 'assigned',
      },
      {
        name: 'Sales Head',
        description: 'Owns the whole sales floor.',
        permissions: [
          'leads.view', 'leads.create', 'leads.edit', 'leads.delete',
          'leads.export', 'leads.assign', ...CONTACT,
        ],
        visibility: 'all',
      },
    ],
    users: [
      { key: 'owner', name: 'Meera Iyer', email: 'meera@globex.test', owner: true, leads: 2 },
      { key: 'head', name: 'Isha Reddy', email: 'isha@globex.test', template: 'Sales Head', team: 'Inside Sales', leads: 5 },
      { key: 'exec', name: 'Kabir Singh', email: 'kabir@globex.test', template: 'Sales Executive', team: 'Inside Sales', leads: 6 },
    ],
    unassignedLeads: 3,
    leadPrefix: 'globex',
  },
];

// ---- deterministic fake data -------------------------------------------------

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Aditya', 'Bhavna', 'Chirag', 'Deepa', 'Farhan', 'Gauri', 'Harsh', 'Ira', 'Jatin', 'Kriti',
  'Lakshay', 'Mansi', 'Nikhil', 'Ojas', 'Pooja', 'Rahul', 'Sana', 'Tanmay', 'Uma', 'Varun', 'Yash', 'Zoya',
  'Aman', 'Divya', 'Karan', 'Ritika', 'Siddharth', 'Tanya', 'Manish', 'Swati'];
const LAST = ['Agarwal', 'Bose', 'Chopra', 'Dutta', 'Gill', 'Hegde', 'Jain', 'Kapoor', 'Malhotra', 'Menon',
  'Pandey', 'Patel', 'Pillai', 'Saxena', 'Sethi', 'Sinha', 'Thakkar', 'Venkatesh', 'Wadhwa', 'Yadav'];
const COMPANIES = ['Sunrise Interiors', 'BlueOak Logistics', 'Kaveri Textiles', 'Nimbus Labs', 'Urban Nest',
  'Greenleaf Foods', 'Pixelcraft Studio', 'Monsoon Travels', 'Vertex Engineering', 'Saffron Hospitality',
  'Indus Pharma', 'Brightpath Academy', 'Coastal Exports', 'Lotus Wellness', 'Redstone Builders', null, null];
const SOURCES = ['Website', 'Referral', 'Facebook Ads', 'Google Ads', 'IndiaMART', 'Walk-in', 'Cold call'];
const STATUSES = ['new', 'new', 'contacted', 'contacted', 'qualified', 'proposal', 'won', 'lost'];
const NOTES = ['', '', 'Asked for a callback after 6 pm.', 'Interested in the 3BHK options.', 'Wants a quote by Friday.',
  'Budget approval pending from finance.', 'Met at the expo, follow up next week.', 'Prefers WhatsApp over calls.'];

function makeLeadFactory(seed: number) {
  const rand = mulberry32(seed);
  const pick = <T>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
  return () => {
    const first = pick(FIRST);
    const last = pick(LAST);
    const phoneDigits = String(9000000000 + Math.floor(rand() * 999999999));
    const daysAgo = Math.floor(rand() * 60);
    return {
      name: `${first} ${last}`,
      email: rand() < 0.85 ? `${first}.${last}${Math.floor(rand() * 90 + 10)}@example.com`.toLowerCase() : null,
      phone: `+91 ${phoneDigits.slice(0, 5)} ${phoneDigits.slice(5)}`,
      company: pick(COMPANIES),
      status: pick(STATUSES),
      source: pick(SOURCES),
      dealValue: Math.round((rand() * 9 + 1) * 25) * 1000,
      notes: pick(NOTES),
      createdAt: new Date(Date.now() - daysAgo * 86_400_000 - Math.floor(rand() * 86_400_000)),
    };
  };
}

// ---- seeding -----------------------------------------------------------------

export interface SeedResult {
  orgs: Record<string, { id: string; users: Record<string, string>; templates: Record<string, string>; teams: Record<string, string> }>;
}

async function seedOrg(client: PoolClient, org: OrgSeed, passwordHash: string, seed: number) {
  const { rows: [o] } = await client.query<{ id: string }>(
    'INSERT INTO organizations (name, slug) VALUES ($1, $2) RETURNING id', [org.name, org.slug]);

  const teams: Record<string, string> = {};
  for (const name of org.teams) {
    const { rows: [t] } = await client.query<{ id: string }>(
      'INSERT INTO teams (org_id, name) VALUES ($1, $2) RETURNING id', [o.id, name]);
    teams[name] = t.id;
  }

  const templates: Record<string, string> = {};
  for (const t of org.templates) {
    const { rows: [row] } = await client.query<{ id: string }>(
      `INSERT INTO permission_templates (org_id, name, description, lead_visibility, include_unassigned)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [o.id, t.name, t.description, t.visibility, t.includeUnassigned ?? false]);
    templates[t.name] = row.id;
    await client.query(
      `INSERT INTO template_permissions (template_id, permission_key) SELECT $1, unnest($2::text[])`,
      [row.id, t.permissions]);
  }

  const users: Record<string, string> = {};
  for (const u of org.users) {
    const { rows: [row] } = await client.query<{ id: string }>(
      `INSERT INTO users (org_id, name, email, password_hash, is_owner, template_id, team_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [o.id, u.name, u.email, passwordHash, !!u.owner, u.template ? templates[u.template] : null,
        u.team ? teams[u.team] : null]);
    users[u.key] = row.id;
  }

  const nextLead = makeLeadFactory(seed);
  const creators = [users.owner, users.manager ?? users.head ?? users.owner];
  const insertLead = async (assignee: string | null, creator: string) => {
    const l = nextLead();
    await client.query(
      `INSERT INTO leads (org_id, name, email, phone, company, status, source, deal_value, notes,
                          assigned_to, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)`,
      [o.id, l.name, l.email, l.phone, l.company, l.status, l.source, l.dealValue, l.notes,
        assignee, creator, l.createdAt]);
  };

  let i = 0;
  for (const u of org.users) {
    for (let n = 0; n < u.leads; n++) await insertLead(users[u.key], creators[i++ % creators.length]);
  }
  for (let n = 0; n < org.unassignedLeads; n++) await insertLead(null, creators[i++ % creators.length]);

  return { id: o.id, users, templates, teams };
}

export async function seedDatabase(pool: Pool): Promise<SeedResult> {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('TRUNCATE audit_logs, leads, users, template_permissions, permission_templates, teams, organizations CASCADE');
    const result: SeedResult = { orgs: {} };
    for (const [index, org] of ORGS.entries()) {
      result.orgs[org.slug] = await seedOrg(client, org, passwordHash, 42 + index);
    }
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
