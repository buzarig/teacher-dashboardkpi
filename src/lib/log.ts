// Structured logging with an allow-listed shape. Answers, names, Teacher Notes,
// IP addresses and secrets must never reach the logs, so unknown keys are dropped.

export type LogFields = {
  formId?: string;
  count?: number;
  code?: string;
  durationMs?: number;
  status?: number;
};

const ALLOWED_KEYS = ['formId', 'count', 'code', 'durationMs', 'status'] as const;

export function log(event: string, fields?: LogFields): void {
  const entry: Record<string, unknown> = { event };
  if (fields) {
    for (const key of ALLOWED_KEYS) {
      if (Object.prototype.hasOwnProperty.call(fields, key) && fields[key] !== undefined) {
        entry[key] = fields[key];
      }
    }
  }
  console.log(JSON.stringify(entry));
}
