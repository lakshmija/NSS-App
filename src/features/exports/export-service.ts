/**
 * Generates and downloads an export document. Any generation or download
 * failure is returned to the caller so the shell can show a visible error
 * instead of claiming success.
 */
import { downloadBlobFile } from '../../shared/download';
import {
  exportFileName,
  type ExportDocument,
  type ExportFormat,
} from './export-document';
import { renderPdf } from './export-pdf';
import { renderXlsx } from './export-xlsx';

export type ExportResult =
  | { ok: true; fileName: string }
  | { ok: false; message: string };

export async function downloadExport(
  document: ExportDocument,
  format: ExportFormat,
): Promise<ExportResult> {
  const fileName = exportFileName(document, format);
  try {
    const blob =
      format === 'xlsx'
        ? await renderXlsx(document)
        : await renderPdf(document);
    if (!blob || blob.size === 0) {
      return {
        ok: false,
        message:
          'The export was generated but was empty. Nothing was downloaded; no data changed.',
      };
    }
    downloadBlobFile(fileName, blob);
    return { ok: true, fileName };
  } catch {
    return {
      ok: false,
      message:
        'The export could not be generated or downloaded on this device. Nothing was sent anywhere. Try again after checking browser storage and downloads.',
    };
  }
}
