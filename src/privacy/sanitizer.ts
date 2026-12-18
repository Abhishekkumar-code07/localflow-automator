import type { Finding, RedactionType } from '../shared/types.ts';

interface Rule {
  type: RedactionType;
  pattern: RegExp;
  /** Return false to leave a match untouched. */
  accept?: (value: string) => boolean;
}

const digitsOf = (value: string) => value.replace(/\D/g, '');

function passesLuhn(value: string): boolean {
  const digits = digitsOf(value);
  if (digits.length < 13 || digits.length > 19 || /^0+$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  return sum % 10 === 0;
}

const phoneLength = (value: string) => {
  const count = digitsOf(value).length;
  return count >= 8 && count <= 15;
};

// Order matters: specific secrets are masked before the looser number patterns can split them.
// Where a pattern has a capture group named "keep", that prefix survives the redaction.
const RULES: Rule[] = [
  {
    type: 'PRIVATE_KEY',
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  },
  {
    type: 'API_KEY',
    pattern:
      /\b(?:sk-[A-Za-z0-9_-]{16,}|(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}|AIza[A-Za-z0-9_-]{30,}|AQ\.[A-Za-z0-9_-]{30,}|gsk_[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|xox[abprs]-[A-Za-z0-9-]{10,}|(?:AKIA|ASIA)[A-Z0-9]{16}|hf_[A-Za-z0-9]{30,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/g,
  },
  {
    type: 'SECRET',
    pattern: /(?<keep>\bBearer\s+)[A-Za-z0-9._~+/-]{16,}=*/g,
  },
  {
    type: 'SECRET',
    pattern:
      /(?<keep>(?:api[_-]?key|secret(?:[_-]?key)?|access[_-]?token|auth[_-]?token|client[_-]?secret|password|passwd|pwd)["']?\s*[:=]\s*["']?)(?!\[REDACTED)[^\s"',;&]{6,}/gi,
  },
  {
    type: 'EMAIL',
    pattern: /[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g,
  },
  {
    type: 'CARD',
    pattern: /\b\d(?:[ -]?\d){12,18}\b/g,
    accept: passesLuhn,
  },
  // International numbers with a leading +.
  { type: 'PHONE', pattern: /\+\d{1,3}(?:[ .-]?\(?\d{1,5}\)?){1,6}/g, accept: phoneLength },
  // (555) 123-4567 and 555-123-4567.
  { type: 'PHONE', pattern: /(?<![\w-])(?:\(\d{3}\)\s?|\d{3}[ .-])\d{3}[ .-]\d{4}(?![\w-])/g },
  // Ten-digit mobile numbers written as 9876543210 or 98765 43210.
  { type: 'PHONE', pattern: /(?<![\w.-])[6-9]\d{4}[ -]?\d{5}(?![\w-])/g },
];

function preview(type: RedactionType, value: string): string {
  switch (type) {
    case 'EMAIL':
      return `${value[0]}***@***.${value.split('.').pop()}`;
    case 'CARD':
      return `**** ${digitsOf(value).slice(-4)}`;
    case 'PHONE':
      return `***${digitsOf(value).slice(-2)}`;
    case 'API_KEY':
      return `${value.slice(0, 4)}***`;
    default:
      return '***';
  }
}

export function sanitize(input: string): { text: string; findings: Finding[] } {
  const findings: Finding[] = [];
  let text = input;
  for (const rule of RULES) {
    text = text.replace(rule.pattern, (match: string, ...rest: unknown[]) => {
      if (rule.accept && !rule.accept(match)) return match;
      const groups = rest.at(-1);
      const keep = typeof groups === 'object' ? ((groups as { keep?: string }).keep ?? '') : '';
      findings.push({ type: rule.type, preview: preview(rule.type, match.slice(keep.length)) });
      return `${keep}[REDACTED_${rule.type}]`;
    });
  }
  return { text, findings };
}
