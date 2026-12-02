CREATE TABLE leads (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  email       text,
  phone       text,
  company     text,
  status      text NOT NULL DEFAULT 'new'
              CHECK (status IN ('new', 'contacted', 'qualified', 'proposal', 'won', 'lost')),
  source      text,
  deal_value  numeric(12, 2) CHECK (deal_value IS NULL OR deal_value >= 0),
  notes       text NOT NULL DEFAULT '',
  assigned_to uuid,
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  -- A lead can only ever be assigned to (or created by) a user of the same organisation.
  FOREIGN KEY (assigned_to, org_id) REFERENCES users (id, org_id),
  FOREIGN KEY (created_by, org_id)  REFERENCES users (id, org_id)
);

-- The two access paths the app actually uses: "my leads" and "all leads, newest first".
CREATE INDEX leads_org_assignee_idx ON leads (org_id, assigned_to);
CREATE INDEX leads_org_created_idx  ON leads (org_id, created_at DESC);
