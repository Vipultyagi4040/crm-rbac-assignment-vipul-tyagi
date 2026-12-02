/**
 * Spreadsheet apps execute cells that start with = + - @ as formulas ("CSV injection").
 * Lead data is user-entered, so such cells are prefixed with a quote - except values that
 * are plainly numbers/phone numbers like "+91 98765 43210".
 */
function neutraliseFormula(value: string): string {
  if (!/^[=+\-@\t\r]/.test(value)) return value;
  if (/^[+-]?[\d\s().•-]+$/.test(value)) return value;
  return `'${value}`;
}

function cell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = neutraliseFormula(String(value));
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  // BOM so Excel opens UTF-8 (₹, •, non-English names) correctly
  return '﻿' + [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
