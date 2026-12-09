/**
 * Shared export controls. These are plain markup strings so each feature page can
 * place them without importing a renderer. The shell delegates
 * `[data-export]` clicks and owns generation failures.
 */

export interface ExportControlOptions {
  /** A stable export target understood by the app shell. */
  target: string;
  /** Optional test id for the containing actions row. */
  testId?: string;
  /** Extra explanation shown beside the buttons. */
  help?: string;
}

export function exportControls(options: ExportControlOptions): string {
  const testId = options.testId ?? 'export-actions';
  return `
    <div class="form-actions export-actions" data-testid="${testId}">
      <span class="form-help">${options.help ?? 'Downloads are created on this device; no data leaves it.'}</span>
      <md-outlined-button type="button" data-export="${options.target}" data-export-format="pdf">
        Export PDF
      </md-outlined-button>
      <md-outlined-button type="button" data-export="${options.target}" data-export-format="xlsx">
        Export Excel
      </md-outlined-button>
    </div>
  `;
}

/**
 * Student-report export options. Column choices never alter the totals row, and
 * grouping only reorders rows, so both stay faithful to the on-screen report.
 */
export function reportExportOptions(): string {
  return `
    <div class="export-options" data-testid="report-export-options">
      <div class="select-row">
        <label class="field-label" for="report-export-group">Group exported students by</label>
        <select class="select-field" id="report-export-group" data-report-export-group>
          <option value="none" selected>Student name</option>
          <option value="batch">Batch</option>
          <option value="stream">Stream</option>
        </select>
      </div>
      <fieldset class="export-fieldset">
        <legend class="field-label">Columns</legend>
        <label class="export-check">
          <input type="checkbox" data-report-export-column="batch" checked />
          <span>Batch, grade and stream</span>
        </label>
        <label class="export-check">
          <input type="checkbox" data-report-export-column="activityAttendance" checked />
          <span>Activity present/absent counts</span>
        </label>
        <label class="export-check">
          <input type="checkbox" data-report-export-column="meetingAttendance" checked />
          <span>Meeting present/absent counts</span>
        </label>
      </fieldset>
      <p class="form-help">
        Totals always cover every filtered student; hiding a column only changes
        the file layout.
      </p>
    </div>
  `;
}
