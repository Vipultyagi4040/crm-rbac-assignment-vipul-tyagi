import type { LeadVisibility } from './types';

const AVATAR_COLORS = ['#0e7c66', '#3549a8', '#6941c6', '#b54708', '#c11574', '#0e6e9e', '#475467', '#157f3c'];

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');
}

export function avatarColor(seed: string): string {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]!;
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const formatMoney = (v: number | null) => (v === null ? '—' : inr.format(v));

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function timeAgo(iso: string): string {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return formatDate(iso);
}

export const VISIBILITY_SHORT: Record<LeadVisibility, string> = {
  assigned: 'Assigned only',
  team: 'Team',
  all: 'All leads',
};

export function describeScope(visibility: LeadVisibility, includeUnassigned: boolean, team: string | null, org: string) {
  const pool = includeUnassigned && visibility !== 'all' ? ' plus unassigned leads' : '';
  if (visibility === 'all') return `Showing every lead in ${org}`;
  if (visibility === 'team' && team) return `Showing leads owned by the ${team} team${pool}`;
  return `Showing only leads assigned to you${pool}`;
}
