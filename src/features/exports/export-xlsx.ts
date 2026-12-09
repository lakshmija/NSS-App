/**
 * Excel renderer for the export document model.
 *
 * Uses the locally bundled `write-excel-file/browser` writer. Values stay
 * numeric with display formats, dates stay real date cells, and worksheet names
 * are sanitized to Excel's 31-character limit. The generated Blob is downloaded
 * locally without a network request.
 */
import writeXlsxFile from 'write-excel-file/browser';
import type { ExportDocument } from './export-document';
import { buildWorkbookSheets } from './export-workbook';

/** Render a document to an `.xlsx` Blob. Throws so the caller can show a failure. */
export async function renderXlsx(document: ExportDocument): Promise<Blob> {
  const sheets = buildWorkbookSheets(document);
  const file = writeXlsxFile(sheets, {
    fontFamily: 'Calibri',
    fontSize: 10,
  });
  return file.toBlob();
}
