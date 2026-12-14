import { requireSessionOr401 } from '@/lib/auth/dal';
import { kyivDateStamp } from '@/lib/format';
import { jsonNoStore } from '@/lib/http';
import { log } from '@/lib/log';
import { buildWorkbookModel, loadExportInput, writeWorkbook } from '@/lib/services/export';
import { uk } from '@/messages/uk';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * The whole export as one .xlsx file for all Groups (Requirement 16.1). Query parameters are
 * ignored, so Student-list filters never narrow it.
 */
export async function GET(): Promise<Response> {
  const session = await requireSessionOr401();
  if (session instanceof Response) return session;

  try {
    const buffer = await writeWorkbook(buildWorkbookModel(await loadExportInput()));
    const date = kyivDateStamp(new Date());

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': XLSX_TYPE,
        'Content-Disposition': `attachment; filename="export-${date}.xlsx"; filename*=UTF-8''${encodeURIComponent(uk.export.fileName(date))}`,
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    // Logged without payload or error message (design 16).
    log('export.error', { code: 'internal' });
    return jsonNoStore({ error: 'internal' }, 500);
  }
}
