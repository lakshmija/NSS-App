/**
 * Backup and restore orchestration for the local-only app.
 *
 * Creating a backup reads the local database and downloads a versioned JSON
 * snapshot. Restoring accepts a chosen file, validates it, shows a preview with
 * per-table counts and then requires an explicit replace/merge confirmation.
 * Any failure is returned as a visible error result; success is never claimed
 * before the operation resolves.
 */
import type { NssDatabase } from '../../data/db';
import {
  createBackupSnapshot,
  readBackupSnapshot,
  restoreBackup,
  type BackupRestoreMode,
  type BackupRestoreResult,
} from '../../data/backup-repository';
import {
  backupFileBaseName,
  countBackupRecords,
  findBackupIntegrityErrors,
  type BackupSnapshot,
} from '../../domain/backup';
import { downloadTextFile } from '../../shared/download';
import type { PlanStatusMessage } from '../action-plan/action-plan-page';

export interface BackupPreview {
  fileName: string;
  snapshot: BackupSnapshot;
  counts: Record<string, number>;
  integrityErrors: string[];
}

export interface BackupCreateSuccess {
  ok: true;
  fileName: string;
}

export interface BackupCreateFailure {
  ok: false;
  message: string;
}

export type BackupCreateResult = BackupCreateSuccess | BackupCreateFailure;

export interface BackupFileSuccess {
  ok: true;
  preview: BackupPreview;
}

export interface BackupFileFailure {
  ok: false;
  message: string;
}

export type BackupFileResult = BackupFileSuccess | BackupFileFailure;

export interface BackupView {
  busy: boolean;
  status: PlanStatusMessage | null;
  preview: BackupPreview | null;
}

export class BackupController {
  private busy = false;
  private status: PlanStatusMessage | null = null;
  private preview: BackupPreview | null = null;

  constructor(private readonly db: NssDatabase) {}

  async createBackup(): Promise<BackupCreateResult> {
    if (this.busy) {
      return { ok: false, message: 'A backup is already running.' };
    }
    this.busy = true;
    try {
      const snapshot = await createBackupSnapshot(this.db);
      const fileName = `${backupFileBaseName(snapshot.exportedAt)}.json`;
      downloadTextFile(fileName, JSON.stringify(snapshot, null, 2), 'application/json');
      this.status = {
        tone: 'success',
        message: `Backup created on this device (${fileName}). No data left the device.`,
      };
      return { ok: true, fileName };
    } catch {
      this.status = {
        tone: 'error',
        message:
          'The backup could not be created. Nothing was sent anywhere; check browser storage and try again.',
      };
      return {
        ok: false,
        message:
          'The backup could not be created. Nothing was sent anywhere; check browser storage and try again.',
      };
    } finally {
      this.busy = false;
    }
  }

  async acceptBackupFile(file: File): Promise<BackupFileResult> {
    if (this.busy) {
      return { ok: false, message: 'A backup operation is already running.' };
    }
    this.busy = true;
    try {
      const text = await file.text();
      const snapshot = await readBackupSnapshot(text);
      const integrityErrors = findBackupIntegrityErrors(snapshot);
      const preview: BackupPreview = {
        fileName: file.name,
        snapshot,
        counts: countBackupRecords(snapshot),
        integrityErrors,
      };
      this.preview = preview;
      this.status = integrityErrors.length
        ? {
            tone: 'error',
            message: `The backup file was accepted but ${integrityErrors.length} record references look broken.`,
          }
        : {
            tone: 'info',
            message: 'Backup file accepted. Review the preview and confirm before restoring.',
          };
      return { ok: true, preview };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'The backup file could not be read.';
      this.preview = null;
      this.status = { tone: 'error', message };
      return { ok: false, message };
    } finally {
      this.busy = false;
    }
  }

  cancelPreview(): void {
    this.preview = null;
    this.status = null;
  }

  async confirmRestore(mode: BackupRestoreMode): Promise<BackupRestoreResult> {
    const preview = this.preview;
    if (!preview) {
      return { ok: false, message: 'Choose a backup file and review it before restoring.' };
    }
    if (this.busy) {
      return { ok: false, message: 'A backup operation is already running.' };
    }

    this.busy = true;
    try {
      const result = await restoreBackup(this.db, preview.snapshot, mode);
      if (result.ok) {
        this.preview = null;
        this.status = {
          tone: 'success',
          message:
            mode === 'replace'
              ? 'Backup restored. The local records were replaced.'
              : 'Backup merged. Only records missing on this device were added.',
        };
      } else {
        this.status = { tone: 'error', message: result.message };
      }
      return result;
    } finally {
      this.busy = false;
    }
  }

  view(): BackupView {
    return {
      busy: this.busy,
      status: this.status,
      preview: this.preview,
    };
  }
}
