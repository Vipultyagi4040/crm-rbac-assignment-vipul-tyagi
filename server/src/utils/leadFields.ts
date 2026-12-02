import type { AccessContext } from '../permissions/access';
import { can } from '../permissions/access';

export interface LeadRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  status: string;
  source: string | null;
  deal_value: string | null;
  notes: string;
  assigned_to: string | null;
  assigned_to_name: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_at: Date;
  updated_at: Date;
}

/** "+91 98765 43210" -> "+•• ••••• ••210" (keeps formatting + last 3 digits so callers can still tell leads apart) */
export function maskPhone(phone: string): string {
  const totalDigits = phone.replace(/\D/g, '').length;
  let seen = 0;
  return phone.replace(/\d/g, (d) => (++seen > totalDigits - 3 ? d : '•'));
}

/** "rahul.patel@example.com" -> "r•••@example.com" */
export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  return `${local.slice(0, 1)}•••@${domain ?? ''}`;
}

export function hiddenFields(ctx: AccessContext): Array<'phone' | 'email'> {
  const hidden: Array<'phone' | 'email'> = [];
  if (!can(ctx, 'fields.phone.view')) hidden.push('phone');
  if (!can(ctx, 'fields.email.view')) hidden.push('email');
  return hidden;
}

/**
 * Field-level security is applied here, on the server, before a lead ever leaves the API.
 * The raw value of a hidden field is never serialised.
 */
export function toLeadDto(row: LeadRow, ctx: AccessContext) {
  const hidden = hiddenFields(ctx);
  return {
    id: row.id,
    name: row.name,
    email: row.email && hidden.includes('email') ? maskEmail(row.email) : row.email,
    phone: row.phone && hidden.includes('phone') ? maskPhone(row.phone) : row.phone,
    company: row.company,
    status: row.status,
    source: row.source,
    dealValue: row.deal_value === null ? null : Number(row.deal_value),
    notes: row.notes,
    assignedTo: row.assigned_to ? { id: row.assigned_to, name: row.assigned_to_name } : null,
    createdBy: row.created_by ? { id: row.created_by, name: row.created_by_name } : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    maskedFields: hidden,
  };
}

export type LeadDto = ReturnType<typeof toLeadDto>;
