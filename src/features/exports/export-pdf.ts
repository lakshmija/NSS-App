/**
 * PDF renderer for the export document model.
 *
 * Uses the locally bundled jsPDF + jsPDF-AutoTable pair. Tables repeat their
 * column headers on every page, numeric cells are right aligned, and a final
 * signature/school-seal area is reserved. No screenshot or raster image is used.
 */
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  formatExportValue,
  type ExportColumn,
  type ExportDocument,
  type ExportRow,
  type ExportSheet,
  type ExportTable,
} from './export-document';

const MARGIN = 12;
const PAGE_BOTTOM_MARGIN = 16;
const SIGNATURE_HEIGHT = 34;

interface LastAutoTable {
  lastAutoTable?: { finalY?: number };
}

function isNumeric(column: ExportColumn): boolean {
  return column.kind !== 'text';
}

function headRow(table: ExportTable): string[] {
  return table.columns.map((column) => column.label);
}

function bodyRows(table: ExportTable): string[][] {
  return table.rows.map((row) => rowToText(row, table.columns));
}

function totalsRow(table: ExportTable): string[][] {
  return table.totals ? [rowToText(table.totals, table.columns)] : [];
}

function rowToText(row: ExportRow, columns: readonly ExportColumn[]): string[] {
  return columns.map((column) =>
    formatExportValue(row.cells[column.key] ?? null, column.kind),
  );
}

function drawDocumentHeader(
  doc: jsPDF,
  document: ExportDocument,
  sheet: ExportSheet | null,
  contentWidth: number,
): number {
  let y = MARGIN + 4;
  doc.setTextColor(20, 33, 52);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(document.schoolName, MARGIN, y, {
    maxWidth: contentWidth,
  });
  y += 6;

  const identity = [
    document.nssUnitNumber ? `NSS Unit ${document.nssUnitNumber}` : '',
    document.programmeOfficerName
      ? `Programme Officer: ${document.programmeOfficerName}`
      : '',
  ].filter(Boolean);
  if (identity.length) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(identity.join('  ·  '), MARGIN, y, { maxWidth: contentWidth });
    y += 5;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(sheet?.title ?? document.title, MARGIN, y, {
    maxWidth: contentWidth,
  });
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const year = document.yearLabel
    ? `Academic year: ${document.yearLabel}  ·  `
    : '';
  doc.text(
    `${year}Generated: ${formatExportValue(document.generatedAt.slice(0, 10), 'date')}`,
    MARGIN,
    y,
    { maxWidth: contentWidth },
  );
  y += 4;

  if (document.headerNote) {
    doc.text(document.headerNote, MARGIN, y, { maxWidth: contentWidth });
    y += 4;
  }

  const filterText =
    document.filters.length === 0
      ? 'Filters: none'
      : `Filters: ${document.filters
          .map((filter) => `${filter.label}: ${filter.value}`)
          .join('  ·  ')}`;
  const filterLines = doc.splitTextToSize(filterText, contentWidth) as string[];
  for (const line of filterLines) {
    doc.text(line, MARGIN, y, { maxWidth: contentWidth });
    y += 4;
  }

  doc.setDrawColor(180, 190, 204);
  doc.setLineWidth(0.2);
  doc.line(MARGIN, y + 1, MARGIN + contentWidth, y + 1);
  return y + 5;
}

function ensureSpace(
  doc: jsPDF,
  document: ExportDocument,
  sheet: ExportSheet,
  y: number,
  needed: number,
  contentWidth: number,
): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + needed <= pageHeight - PAGE_BOTTOM_MARGIN) return y;
  doc.addPage();
  return drawDocumentHeader(doc, document, sheet, contentWidth);
}

function drawTable(
  doc: jsPDF,
  document: ExportDocument,
  sheet: ExportSheet,
  table: ExportTable,
  startY: number,
  contentWidth: number,
): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = ensureSpace(doc, document, sheet, startY, 24, contentWidth);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 33, 52);
  doc.text(table.title, MARGIN, y, { maxWidth: contentWidth });
  y += 3;

  const columnStyles = Object.fromEntries(
    table.columns.map((column, index) => [
      index,
      { halign: isNumeric(column) ? 'right' : 'left' },
    ]),
  ) as Record<number, { halign: 'left' | 'right' }>;

  const fontSize =
    table.columns.length > 9 ? 6 : table.columns.length > 6 ? 7 : 8;

  autoTable(doc, {
    startY: y,
    head: [headRow(table)],
    body: bodyRows(table),
    foot: totalsRow(table),
    theme: 'grid',
    showHead: 'everyPage',
    showFoot: 'lastPage',
    margin: {
      top: MARGIN,
      left: MARGIN,
      right: MARGIN,
      bottom: PAGE_BOTTOM_MARGIN,
    },
    styles: {
      font: 'helvetica',
      fontSize,
      cellPadding: 1.4,
      overflow: 'linebreak',
      textColor: [30, 36, 44],
      lineColor: [170, 180, 194],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [31, 54, 90],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'left',
    },
    footStyles: {
      fillColor: [232, 238, 247],
      textColor: [20, 33, 52],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 253],
    },
    columnStyles,
    didDrawPage: () => {
      const pageNumber = doc.getCurrentPageInfo().pageNumber;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(90, 100, 112);
      doc.text(
        `${document.title} · Page ${pageNumber}`,
        MARGIN,
        pageHeight - 6,
      );
    },
  });

  const finalY = (doc as unknown as LastAutoTable).lastAutoTable?.finalY ?? y;
  y = Math.min(finalY, pageHeight - PAGE_BOTTOM_MARGIN) + 4;

  if (table.note) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(74, 82, 92);
    const noteLines = doc.splitTextToSize(table.note, contentWidth) as string[];
    y = ensureSpace(doc, document, sheet, y, noteLines.length * 3.6 + 2, contentWidth);
    for (const line of noteLines) {
      doc.text(line, MARGIN, y, { maxWidth: contentWidth });
      y += 3.6;
    }
  }
  return y + 3;
}

function drawSignatureArea(
  doc: jsPDF,
  document: ExportDocument,
  y: number,
  contentWidth: number,
): void {
  const pageHeight = doc.internal.pageSize.getHeight();
  let start = y + 8;
  if (start + SIGNATURE_HEIGHT > pageHeight - PAGE_BOTTOM_MARGIN) {
    doc.addPage();
    start = document.sheets.length
      ? drawDocumentHeader(doc, document, null, contentWidth)
      : MARGIN;
    start += 8;
  }

  const half = contentWidth / 2;
  const sealX = MARGIN + half + 8;
  const lineEnd = MARGIN + half - 8;
  doc.setDrawColor(120, 130, 144);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, start, lineEnd, start);
  doc.line(sealX, start, sealX + half - 8, start);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(50, 60, 72);
  doc.text('Programme Officer signature', MARGIN, start + 4);
  doc.text('School seal', sealX, start + 4);

  doc.setDrawColor(190, 198, 210);
  doc.setLineWidth(0.2);
  doc.rect(sealX, start + 7, half - 8, 22);
  doc.setFontSize(7);
  doc.setTextColor(120, 130, 144);
  doc.text('Space for school seal', sealX + 2, start + 12);
}

function addPageFooters(doc: jsPDF): void {
  const total = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let page = 1; page <= total; page += 1) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(110, 120, 132);
    doc.text(`Page ${page} of ${total}`, pageWidth - MARGIN, pageHeight - 6, {
      align: 'right',
    });
  }
}

/** Render a document to a PDF Blob. Throws so the caller can show a failure. */
export function renderPdf(document: ExportDocument): Blob {
  const maxColumns = Math.max(
    1,
    ...document.sheets.flatMap((sheet) =>
      sheet.tables.map((table) => table.columns.length),
    ),
  );
  const doc = new jsPDF({
    orientation: maxColumns > 7 ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  const contentWidth = doc.internal.pageSize.getWidth() - MARGIN * 2;

  let firstSheet = true;
  for (const sheet of document.sheets) {
    if (!firstSheet) doc.addPage();
    firstSheet = false;
    let y = drawDocumentHeader(doc, document, sheet, contentWidth);
    for (const table of sheet.tables) {
      y = drawTable(doc, document, sheet, table, y, contentWidth);
    }
    if (sheet.notes.length) {
      y = ensureSpace(doc, document, sheet, y, sheet.notes.length * 4 + 4, contentWidth);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(74, 82, 92);
      for (const note of sheet.notes) {
        const lines = doc.splitTextToSize(note, contentWidth) as string[];
        for (const line of lines) {
          y = ensureSpace(doc, document, sheet, y, 4, contentWidth);
          doc.text(line, MARGIN, y, { maxWidth: contentWidth });
          y += 3.8;
        }
      }
    }
    drawSignatureArea(doc, document, y, contentWidth);
  }

  addPageFooters(doc);
  return doc.output('blob');
}
