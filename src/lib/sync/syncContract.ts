import { z } from 'zod';
import { syncErrorKindEnum } from '@/lib/db/schema';

// The Sync contract between the app and the Sync script: constants, request schemas and
// response types. Policy values live here so they can change without a script update.

/** Version of the request and response shapes below. */
export const CONTRACT_VERSION = 1;
/** Oldest script version the app accepts without asking for an update (the first with quiet mode). */
export const MIN_SCRIPT_VERSION = 2;
/** Maximum number of Submissions per POST. */
export const SYNC_BATCH_SIZE = 100;
/** Overlap window: `since = watermark − SYNC_OVERLAP_SECONDS`. */
export const SYNC_OVERLAP_SECONDS = 600;

/** Maximum length of a reported error message, in characters. */
const ERROR_MESSAGE_MAX = 1000;

export const FORM_ID = /^[A-Za-z0-9_-]{20,100}$/;

export const AnswerZ = z.object({
  q: z.string().max(1000),
  a: z.union([z.string().max(50_000), z.array(z.string().max(50_000)).max(500)]),
  itemId: z.number().int().optional(),
});

export const SubmissionZ = z.object({
  responseId: z.string().min(1).max(200),
  submittedAt: z.iso.datetime({ offset: true }),
  answers: z.array(AnswerZ).max(500),
});

export const PostBodyZ = z.object({
  formId: z.string().regex(FORM_ID),
  title: z.string().max(1000),
  questions: z.array(z.string().max(1000)).max(500),
  submissions: z.array(z.unknown()).max(500), // each item is validated separately (partial rejection)
});

export const ErrorReportZ = z.object({
  formId: z.string().regex(FORM_ID),
  kind: z.enum(syncErrorKindEnum.enumValues),
  message: z.string().transform((message) => Array.from(message).slice(0, ERROR_MESSAGE_MAX).join('')),
});

export type SyncAnswer = z.infer<typeof AnswerZ>;
export type SyncSubmission = z.infer<typeof SubmissionZ>;
export type PostBody = z.infer<typeof PostBodyZ>;
export type ErrorReport = z.infer<typeof ErrorReportZ>;

export type SyncMode = 'incremental' | 'full';

/** Response of `GET /api/sync/forms`. Timestamps are ISO strings with milliseconds. */
export type SyncFormsResponse = {
  contractVersion: number;
  serverTime: string;
  mode: SyncMode;
  batchSize: number;
  overlapSeconds: number;
  forms: {
    formId: string;
    watermark: string | null;
    since: string | null;
    known: { responseId: string; submittedAt: string }[];
  }[];
};

/** Reduces validation issues to their paths, so error responses never echo submitted content. */
export function zodIssuePaths(error: z.ZodError): string[] {
  return [...new Set(error.issues.map((issue) => issue.path.map(String).join('.')))];
}
