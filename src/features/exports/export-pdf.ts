/**
 * PDF renderer for the export document model.
 *
 * Uses the locally bundled jsPDF + jsPDF-AutoTable pair. Tables repeat their
 * column headers on every page, numeric cells are right aligned, and a final
 * signature/school-seal area is reserved.
 *
 * Text that jsPDF's built-in Helvetica cannot encode (Malayalam, ₹ and other
 * non-WinAnsi scripts) is not fed to Helvetica: embedding a Unicode font in
 * jsPDF alone would still render it unshaped, because jsPDF maps code points
 * straight to glyphs with no complex-script shaping (conjuncts and vowel
 * signs would land in the wrong order). Instead those runs are drawn with
 * the browser canvas — which shapes Malayalam correctly with the locally
 * bundled Noto Sans Malayalam webfont — and embedded as transparent,
 * supersampled image runs at exactly the position the vector text would
 * have occupied. Everything else stays selectable vector Helvetica. A
 * document that needs such runs but is rendered without a browser canvas
 * or the Malayalam font fails loudly instead of producing garbled glyphs.
 */
import { jsPDF } from 'jspdf';
import autoTable, { type CellHookData } from 'jspdf-autotable';
import type { ReportLanguage } from '../../shared/report-language';
import {
  columnLabel,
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
const PT_TO_MM = 25.4 / 72;
/** Canvas supersampling over CSS pixels: 96dpi × 3 ≈ 288dpi in print. */
const CANVAS_SUPERSAMPLE = 3;
const MM_PER_CANVAS_PX = 25.4 / (96 * CANVAS_SUPERSAMPLE);
/** Malayalam ascenders/descenders need more than jsPDF's default 1.15. */
const RASTER_LINE_HEIGHT_FACTOR = 1.45;

type Rgb = [number, number, number];

interface TextStyleSpec {
  fontSize: number;
  fontStyle: 'normal' | 'bold' | 'italic' | 'bolditalic';
  color: Rgb;
}

interface PdfRenderContext {
  raster: RasterTextRenderer | null;
}

interface LastAutoTable {
  lastAutoTable?: { finalY?: number };
}

/** Punctuation inside WinAnsi that Helvetica handles, so it stays vector. */
const WINANSI_PUNCTUATION = new Set([
  '€',
  '•',
  '–',
  '—',
  '‘',
  '’',
  '“',
  '”',
  '…',
  '−',
  '†',
  '‡',
  '‹',
  '›',
  '™',
]);

/** True when Helvetica/WinAnsi cannot encode this text faithfully. */
export function needsRasterText(text: string): boolean {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code > 255 && !WINANSI_PUNCTUATION.has(ch)) return true;
  }
  return false;
}

/**
 * True when any text this renderer will actually draw needs canvas shaping.
 * Stored-but-unselected Malayalam column labels (labelMl on an English
 * export) do not count.
 */
export function documentNeedsRaster(document: ExportDocument): boolean {
  const texts: string[] = [
    document.schoolName,
    document.nssUnitNumber,
    document.programmeOfficerName,
    document.headerNote,
    document.title,
    document.yearLabel ?? '',
    ...document.filters.flatMap((filter) => [filter.label, filter.value]),
  ];
  for (const sheet of document.sheets) {
    texts.push(sheet.title, ...sheet.notes);
    for (const table of sheet.tables) {
      texts.push(table.title, table.note ?? '');
      texts.push(
        ...table.columns.map((column) => columnLabel(column, document.language)),
      );
      const rows = table.totals ? [...table.rows, table.totals] : table.rows;
      for (const row of rows) {
        for (const column of table.columns) {
          texts.push(
            formatExportValue(row.cells[column.key] ?? null, column.kind),
          );
        }
      }
    }
  }
  return texts.some((text) => needsRasterText(text));
}

/* ------------------------------------------------------------------ */
/* Browser-canvas shaping for non-WinAnsi runs                         */
/* ------------------------------------------------------------------ */

interface RasterRun {
  image: string;
  widthMm: number;
  heightMm: number;
  /** Distance from the image's left edge to the text origin. */
  originXMm: number;
  /** Distance from the image's top edge to the baseline. */
  baselineMm: number;
  /** Shaped advance width of the line. */
  advanceMm: number;
}

class RasterTextRenderer {
  private measureContext: CanvasRenderingContext2D | null = null;
  private readonly cache = new Map<string, RasterRun>();

  private ensureMeasureContext(): CanvasRenderingContext2D {
    if (
      typeof document === 'undefined' ||
      typeof document.createElement !== 'function'
    ) {
      throw new Error(
        'Malayalam PDF export needs a browser canvas, which is not available here. Nothing was downloaded.',
      );
    }
    if (!this.measureContext) {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error(
          'Malayalam PDF export needs a browser canvas, which is not available here. Nothing was downloaded.',
        );
      }
      this.measureContext = context;
    }
    return this.measureContext;
  }

  private fontSizePx(style: TextStyleSpec): number {
    return style.fontSize * (96 / 72) * CANVAS_SUPERSAMPLE;
  }

  private fontSpec(style: TextStyleSpec, fontSizePx: number): string {
    const weight =
      style.fontStyle === 'bold' || style.fontStyle === 'bolditalic'
        ? '700'
        : '400';
    const italic =
      style.fontStyle === 'italic' || style.fontStyle === 'bolditalic'
        ? 'italic '
        : '';
    return `${italic}${weight} ${fontSizePx}px Roboto, "Noto Sans Malayalam", sans-serif`;
  }

  async loadFonts(): Promise<void> {
    this.ensureMeasureContext();
    let loaded: FontFace[];
    try {
      loaded = (
        await Promise.all([
          document.fonts.load('400 20px Roboto'),
          document.fonts.load('700 20px Roboto'),
          document.fonts.load('400 20px "Noto Sans Malayalam"'),
          document.fonts.load('700 20px "Noto Sans Malayalam"'),
        ])
      ).flat();
    } catch {
      throw new Error(
        'The Malayalam font could not be loaded for the PDF export. Nothing was downloaded.',
      );
    }
    const malayalamLoaded =
      loaded.some((face) => face.family.includes('Noto Sans Malayalam')) ||
      document.fonts.check('400 20px "Noto Sans Malayalam"');
    if (!malayalamLoaded) {
      throw new Error(
        'The Malayalam font is not available for the PDF export. Nothing was downloaded.',
      );
    }
  }

  measureMm(text: string, style: TextStyleSpec): number {
    const context = this.ensureMeasureContext();
    context.font = this.fontSpec(style, this.fontSizePx(style));
    return context.measureText(text).width * MM_PER_CANVAS_PX;
  }

  /** Word wrap measured with the shaped canvas advances. */
  wrap(text: string, maxWidthMm: number, style: TextStyleSpec): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length === 0) return [''];
    const lines: string[] = [];
    let line = '';
    const hardSplit = (word: string): string[] => {
      const parts: string[] = [];
      let part = '';
      for (const ch of word) {
        if (part !== '' && this.measureMm(part + ch, style) > maxWidthMm) {
          parts.push(part);
          part = ch;
        } else {
          part += ch;
        }
      }
      if (part !== '') parts.push(part);
      return parts;
    };
    for (const word of words) {
      if (this.measureMm(word, style) > maxWidthMm) {
        if (line !== '') {
          lines.push(line);
        }
        const parts = hardSplit(word);
        lines.push(...parts.slice(0, -1));
        line = parts[parts.length - 1] ?? '';
      } else {
        const candidate = line === '' ? word : `${line} ${word}`;
        if (line !== '' && this.measureMm(candidate, style) > maxWidthMm) {
          lines.push(line);
          line = word;
        } else {
          line = candidate;
        }
      }
    }
    if (line !== '' || lines.length === 0) lines.push(line);
    return lines;
  }

  /** One shaped, transparent PNG run for a single line of text. */
  lineRun(text: string, style: TextStyleSpec): RasterRun {
    const key = `${style.fontSize}|${style.fontStyle}|${style.color.join(',')}|${text}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const fontPx = this.fontSizePx(style);
    const font = this.fontSpec(style, fontPx);
    const measure = this.ensureMeasureContext();
    measure.font = font;
    const metrics = measure.measureText(text);
    const ascent = metrics.actualBoundingBoxAscent || fontPx * 0.8;
    const descent = metrics.actualBoundingBoxDescent || fontPx * 0.25;
    const left = metrics.actualBoundingBoxLeft || 0;
    const right = metrics.actualBoundingBoxRight || metrics.width;
    const padX = Math.ceil(fontPx * 0.25);
    const padY = Math.ceil(fontPx * 0.3);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(left + right + padX * 2));
    canvas.height = Math.max(1, Math.ceil(ascent + descent + padY * 2));
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error(
        'Malayalam PDF export needs a browser canvas, which is not available here. Nothing was downloaded.',
      );
    }
    context.font = font;
    context.fillStyle = `rgb(${style.color[0]}, ${style.color[1]}, ${style.color[2]})`;
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
    const originXPx = padX + Math.max(0, left);
    const baselinePx = padY + ascent;
    context.fillText(text, originXPx, baselinePx);

    const run: RasterRun = {
      image: canvas.toDataURL('image/png'),
      widthMm: canvas.width * MM_PER_CANVAS_PX,
      heightMm: canvas.height * MM_PER_CANVAS_PX,
      originXMm: originXPx * MM_PER_CANVAS_PX,
      baselineMm: baselinePx * MM_PER_CANVAS_PX,
      advanceMm: metrics.width * MM_PER_CANVAS_PX,
    };
    this.cache.set(key, run);
    return run;
  }
}

/* ------------------------------------------------------------------ */
/* Text drawing helpers (vector unless the run needs shaping)          */
/* ------------------------------------------------------------------ */

function lineHeightMm(
  doc: jsPDF,
  ctx: PdfRenderContext,
  lines: readonly string[],
  style: TextStyleSpec,
): number {
  const factor =
    ctx.raster !== null && lines.some((line) => needsRasterText(line))
      ? RASTER_LINE_HEIGHT_FACTOR
      : doc.getLineHeightFactor();
  return style.fontSize * PT_TO_MM * factor;
}

function textBlockMetrics(
  doc: jsPDF,
  ctx: PdfRenderContext,
  text: string,
  maxWidthMm: number,
  style: TextStyleSpec,
): { lines: string[]; lineHeightMm: number } {
  const lines = needsRasterText(text)
    ? requireRaster(ctx).wrap(text, maxWidthMm, style)
    : (doc.splitTextToSize(text, maxWidthMm) as string[]);
  return { lines, lineHeightMm: lineHeightMm(doc, ctx, lines, style) };
}

function requireRaster(ctx: PdfRenderContext): RasterTextRenderer {
  if (!ctx.raster) {
    throw new Error(
      'Malayalam PDF export needs a browser canvas, which is not available here. Nothing was downloaded.',
    );
  }
  return ctx.raster;
}

/** Draw one line with its baseline at (x, yBaseline). */
function drawTextLine(
  doc: jsPDF,
  ctx: PdfRenderContext,
  text: string,
  x: number,
  yBaseline: number,
  style: TextStyleSpec,
  opts: { align?: string; maxWidthMm?: number } = {},
): void {
  if (needsRasterText(text)) {
    const run = requireRaster(ctx).lineRun(text, style);
    let startX = x;
    if (opts.align === 'right') startX = x - run.advanceMm;
    else if (opts.align === 'center') startX = x - run.advanceMm / 2;
    // Never let a shaped line spill into the neighbouring cell.
    const scale =
      opts.maxWidthMm !== undefined && run.widthMm > opts.maxWidthMm
        ? opts.maxWidthMm / run.widthMm
        : 1;
    doc.addImage(
      run.image,
      'PNG',
      startX - run.originXMm * scale,
      yBaseline - run.baselineMm * scale,
      run.widthMm * scale,
      run.heightMm * scale,
    );
    return;
  }
  doc.setFont('helvetica', style.fontStyle);
  doc.setFontSize(style.fontSize);
  doc.setTextColor(style.color[0], style.color[1], style.color[2]);
  if (opts.align === 'right' || opts.align === 'center') {
    doc.text(text, x, yBaseline, { align: opts.align });
  } else {
    doc.text(text, x, yBaseline);
  }
}

/**
 * Draw a possibly-wrapped block whose first baseline is at yBaseline.
 * Returns the distance from the first baseline to the last baseline.
 */
function drawTextBlock(
  doc: jsPDF,
  ctx: PdfRenderContext,
  text: string,
  x: number,
  yBaseline: number,
  style: TextStyleSpec,
  maxWidthMm: number,
): number {
  const { lines, lineHeightMm: lh } = textBlockMetrics(
    doc,
    ctx,
    text,
    maxWidthMm,
    style,
  );
  lines.forEach((line, index) => {
    drawTextLine(doc, ctx, line, x, yBaseline + index * lh, style, {
      maxWidthMm,
    });
  });
  return lines.length > 1 ? (lines.length - 1) * lh : 0;
}

/* ------------------------------------------------------------------ */
/* Document layout                                                     */
/* ------------------------------------------------------------------ */

function isNumeric(column: ExportColumn): boolean {
  return column.kind !== 'text';
}

function headRow(table: ExportTable, language: ReportLanguage): string[] {
  return table.columns.map((column) => columnLabel(column, language));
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
  ctx: PdfRenderContext,
  document: ExportDocument,
  sheet: ExportSheet | null,
  contentWidth: number,
): number {
  let y = MARGIN + 4;
  const ink: Rgb = [20, 33, 52];
  y +=
    drawTextBlock(
      doc,
      ctx,
      document.schoolName,
      MARGIN,
      y,
      { fontSize: 14, fontStyle: 'bold', color: ink },
      contentWidth,
    ) + 6;

  const identity = [
    document.nssUnitNumber ? `NSS Unit ${document.nssUnitNumber}` : '',
    document.programmeOfficerName
      ? `Programme Officer: ${document.programmeOfficerName}`
      : '',
  ].filter(Boolean);
  if (identity.length) {
    y +=
      drawTextBlock(
        doc,
        ctx,
        identity.join('  ·  '),
        MARGIN,
        y,
        { fontSize: 9, fontStyle: 'normal', color: ink },
        contentWidth,
      ) + 5;
  }

  y +=
    drawTextBlock(
      doc,
      ctx,
      sheet?.title ?? document.title,
      MARGIN,
      y,
      { fontSize: 12, fontStyle: 'bold', color: ink },
      contentWidth,
    ) + 5;

  const year = document.yearLabel
    ? `Academic year: ${document.yearLabel}  ·  `
    : '';
  y +=
    drawTextBlock(
      doc,
      ctx,
      `${year}Generated: ${formatExportValue(document.generatedAt.slice(0, 10), 'date')}`,
      MARGIN,
      y,
      { fontSize: 8, fontStyle: 'normal', color: ink },
      contentWidth,
    ) + 4;

  if (document.headerNote) {
    y +=
      drawTextBlock(
        doc,
        ctx,
        document.headerNote,
        MARGIN,
        y,
        { fontSize: 8, fontStyle: 'normal', color: ink },
        contentWidth,
      ) + 4;
  }

  const filterText =
    document.filters.length === 0
      ? 'Filters: none'
      : `Filters: ${document.filters
          .map((filter) => `${filter.label}: ${filter.value}`)
          .join('  ·  ')}`;
  y +=
    drawTextBlock(
      doc,
      ctx,
      filterText,
      MARGIN,
      y,
      { fontSize: 8, fontStyle: 'normal', color: ink },
      contentWidth,
    ) + 4;

  doc.setDrawColor(180, 190, 204);
  doc.setLineWidth(0.2);
  doc.line(MARGIN, y + 1, MARGIN + contentWidth, y + 1);
  return y + 5;
}

function ensureSpace(
  doc: jsPDF,
  ctx: PdfRenderContext,
  document: ExportDocument,
  sheet: ExportSheet,
  y: number,
  needed: number,
  contentWidth: number,
): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + needed <= pageHeight - PAGE_BOTTOM_MARGIN) return y;
  doc.addPage();
  return drawDocumentHeader(doc, ctx, document, sheet, contentWidth);
}

function colorTuple(color: unknown, fallback: Rgb): Rgb {
  if (Array.isArray(color) && color.length >= 3) {
    return [Number(color[0]) || 0, Number(color[1]) || 0, Number(color[2]) || 0];
  }
  if (typeof color === 'number') return [color, color, color];
  return fallback;
}

function fallbackFill(section: string): Rgb {
  if (section === 'head') return [31, 54, 90];
  if (section === 'foot') return [232, 238, 247];
  return [255, 255, 255];
}

/**
 * Draw a cell ourselves (via willDrawCell) instead of letting AutoTable draw
 * it with Helvetica: replicate AutoTable's fill/border rect, draw every line
 * at its own text position — canvas-shaped where needed, vector where not —
 * and return false so AutoTable skips the cell entirely. Repainting over
 * AutoTable's text instead (the previous approach) left garbled non-Latin
 * glyphs peeking out at cell borders where they spilled past the repaint.
 */
function drawRasterCell(
  doc: jsPDF,
  ctx: PdfRenderContext,
  data: CellHookData,
): boolean {
  const cell = data.cell;
  const lines = cell.text;
  if (!lines.some((line) => needsRasterText(line))) return true;

  const lineWidth =
    typeof cell.styles.lineWidth === 'number' ? cell.styles.lineWidth : 0.15;
  const fill = cell.styles.fillColor;
  if (typeof fill === 'string' && fill !== '') {
    doc.setFillColor(fill);
  } else {
    const [r, g, b] = colorTuple(fill, fallbackFill(cell.section));
    doc.setFillColor(r, g, b);
  }
  const [lr, lg, lb] = colorTuple(cell.styles.lineColor, [170, 180, 194]);
  doc.setDrawColor(lr, lg, lb);
  doc.setLineWidth(lineWidth);
  const hasFill = fill !== false && fill !== null && fill !== undefined && fill !== '';
  doc.rect(
    cell.x,
    cell.y,
    cell.width,
    cell.height,
    lineWidth > 0 && hasFill ? 'DF' : hasFill ? 'F' : 'S',
  );

  const textPos = cell.getTextPos();
  const fontSizeMm = cell.styles.fontSize * PT_TO_MM;
  const lh = fontSizeMm * doc.getLineHeightFactor();
  // Mirrors jsPDF-AutoTable's autoTableText baseline maths.
  let firstBaseline = textPos.y + fontSizeMm * (2 - 1.15);
  if (cell.styles.valign === 'middle') {
    firstBaseline -= (lines.length / 2) * lh;
  } else if (cell.styles.valign === 'bottom') {
    firstBaseline -= lines.length * lh;
  }
  const style: TextStyleSpec = {
    fontSize: cell.styles.fontSize,
    fontStyle: cell.styles.fontStyle,
    color: colorTuple(cell.styles.textColor, [30, 36, 44]),
  };
  const innerWidth =
    cell.width - cell.padding('left') - cell.padding('right');
  lines.forEach((line, index) => {
    drawTextLine(doc, ctx, line, textPos.x, firstBaseline + index * lh, style, {
      align: cell.styles.halign,
      maxWidthMm: innerWidth,
    });
  });
  return false;
}

function drawTable(
  doc: jsPDF,
  ctx: PdfRenderContext,
  document: ExportDocument,
  sheet: ExportSheet,
  table: ExportTable,
  startY: number,
  contentWidth: number,
): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = ensureSpace(doc, ctx, document, sheet, startY, 24, contentWidth);

  y +=
    drawTextBlock(
      doc,
      ctx,
      table.title,
      MARGIN,
      y,
      { fontSize: 9.5, fontStyle: 'bold', color: [20, 33, 52] },
      contentWidth,
    ) + 3;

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
    head: [headRow(table, document.language)],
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
    willDrawCell: (data) => drawRasterCell(doc, ctx, data),
    didDrawPage: () => {
      const pageNumber = doc.getCurrentPageInfo().pageNumber;
      drawTextLine(
        doc,
        ctx,
        `${document.title} · Page ${pageNumber}`,
        MARGIN,
        pageHeight - 6,
        { fontSize: 7, fontStyle: 'normal', color: [90, 100, 112] },
      );
    },
  });

  const finalY = (doc as unknown as LastAutoTable).lastAutoTable?.finalY ?? y;
  y = Math.min(finalY, pageHeight - PAGE_BOTTOM_MARGIN) + 4;

  if (table.note) {
    const noteStyle: TextStyleSpec = {
      fontSize: 7,
      fontStyle: 'italic',
      color: [74, 82, 92],
    };
    const { lines, lineHeightMm: lh } = textBlockMetrics(
      doc,
      ctx,
      table.note,
      contentWidth,
      noteStyle,
    );
    y = ensureSpace(
      doc,
      ctx,
      document,
      sheet,
      y,
      lines.length * lh + 2,
      contentWidth,
    );
    lines.forEach((line, index) => {
      drawTextLine(doc, ctx, line, MARGIN, y + index * lh, noteStyle, {
        maxWidthMm: contentWidth,
      });
    });
    y += lines.length * lh;
  }
  return y + 3;
}

function drawSignatureArea(
  doc: jsPDF,
  ctx: PdfRenderContext,
  document: ExportDocument,
  y: number,
  contentWidth: number,
): void {
  const pageHeight = doc.internal.pageSize.getHeight();
  let start = y + 8;
  if (start + SIGNATURE_HEIGHT > pageHeight - PAGE_BOTTOM_MARGIN) {
    doc.addPage();
    start = document.sheets.length
      ? drawDocumentHeader(doc, ctx, document, null, contentWidth)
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

  const labelStyle: TextStyleSpec = {
    fontSize: 8,
    fontStyle: 'normal',
    color: [50, 60, 72],
  };
  drawTextLine(doc, ctx, 'Programme Officer signature', MARGIN, start + 4, labelStyle);
  drawTextLine(doc, ctx, 'School seal', sealX, start + 4, labelStyle);

  doc.setDrawColor(190, 198, 210);
  doc.setLineWidth(0.2);
  doc.rect(sealX, start + 7, half - 8, 22);
  drawTextLine(doc, ctx, 'Space for school seal', sealX + 2, start + 12, {
    fontSize: 7,
    fontStyle: 'normal',
    color: [120, 130, 144],
  });
}

function addPageFooters(doc: jsPDF, ctx: PdfRenderContext): void {
  const total = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let page = 1; page <= total; page += 1) {
    doc.setPage(page);
    drawTextLine(doc, ctx, `Page ${page} of ${total}`, pageWidth - MARGIN, pageHeight - 6, {
      fontSize: 7,
      fontStyle: 'normal',
      color: [110, 120, 132],
    }, { align: 'right' });
  }
}

/**
 * Render a document to a PDF Blob. Throws so the caller can show a failure;
 * in particular a document containing Malayalam (or other non-WinAnsi) text
 * throws when no browser canvas/Malayalam font is available, rather than
 * emitting garbled glyphs.
 */
export async function renderPdf(document: ExportDocument): Promise<Blob> {
  const raster = documentNeedsRaster(document)
    ? new RasterTextRenderer()
    : null;
  if (raster) await raster.loadFonts();
  const ctx: PdfRenderContext = { raster };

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
  if (raster) doc.setLineHeightFactor(RASTER_LINE_HEIGHT_FACTOR);
  const contentWidth = doc.internal.pageSize.getWidth() - MARGIN * 2;

  let firstSheet = true;
  for (const sheet of document.sheets) {
    if (!firstSheet) doc.addPage();
    firstSheet = false;
    let y = drawDocumentHeader(doc, ctx, document, sheet, contentWidth);
    for (const table of sheet.tables) {
      y = drawTable(doc, ctx, document, sheet, table, y, contentWidth);
    }
    for (const note of sheet.notes) {
      const noteStyle: TextStyleSpec = {
        fontSize: 7.5,
        fontStyle: 'italic',
        color: [74, 82, 92],
      };
      const { lines, lineHeightMm: lh } = textBlockMetrics(
        doc,
        ctx,
        note,
        contentWidth,
        noteStyle,
      );
      y = ensureSpace(
        doc,
        ctx,
        document,
        sheet,
        y,
        lines.length * lh + 2,
        contentWidth,
      );
      lines.forEach((line, index) => {
        drawTextLine(doc, ctx, line, MARGIN, y + index * lh, noteStyle, {
          maxWidthMm: contentWidth,
        });
      });
      y += lines.length * lh + 1;
    }
    drawSignatureArea(doc, ctx, document, y, contentWidth);
  }

  addPageFooters(doc, ctx);
  return doc.output('blob');
}
