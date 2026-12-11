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
  /** Accepted for call-site compatibility; no help text is shown. */
  help?: string;
}

export function exportControls(options: ExportControlOptions): string {
  const testId = options.testId ?? 'export-actions';
  return `
    <div class="form-actions export-actions" data-testid="${testId}">
      <md-outlined-button type="button" data-export="${options.target}" data-export-format="pdf">
        Export PDF
      </md-outlined-button>
      <md-outlined-button type="button" data-export="${options.target}" data-export-format="xlsx">
        Export Excel
      </md-outlined-button>
    </div>
  `;
}

