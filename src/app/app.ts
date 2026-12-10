import {
  createActionPlanRepository,
  type ActionPlanRepository,
} from '../data/action-plan-repository';
import {
  createActivityRepository,
  type ActivityRepository,
} from '../data/activity-repository';
import {
  createAttendanceRepository,
  type AttendanceRepository,
} from '../data/attendance-repository';
import {
  createFinanceRepository,
  type FinanceRepository,
} from '../data/finance-repository';
import {
  createStudentRepository,
  type StudentRepository,
} from '../data/student-repository';
import {
  createSettingsRepository,
  type SettingsRepository,
} from '../data/settings-repository';
import { createDatabase, type NssDatabase } from '../data/db';
import { removeLegacyTaskStorage } from '../data/legacy';
import {
  createDefaultUnitProfile,
  isUnitProfileConfigured,
  type UnitProfile,
  type UnitProfileInput,
} from '../domain/settings';
import { ActionPlanController } from '../features/action-plan/action-plan-controller';
import { renderActionPlan } from '../features/action-plan/action-plan-page';
import { renderActivities } from '../features/activities/activities-page';
import { AttendanceController } from '../features/attendance/attendance-controller';
import { renderAttendance } from '../features/attendance/attendance-page';
import { renderDashboard } from '../features/dashboard/dashboard-page';
import { FinanceController } from '../features/finance/finance-controller';
import { renderFinance } from '../features/finance/finance-page';
import {
  buildActivityRegisterExport,
  buildAnnualProgressExport,
  buildCombinedReportExport,
  buildFinancialStatementExport,
  buildFundraiserExport,
  buildMeetingAttendanceExport,
  buildSessionAttendanceExport,
  buildStudentHoursExport,
  buildStudentRegisterExport,
  type StudentReportExportOptions,
} from '../features/exports/export-documents';
import {
  EXPORT_FORMAT_LABELS,
  isExportFormat,
  type ExportDocument,
} from '../features/exports/export-document';
import { downloadExport } from '../features/exports/export-service';
import { BackupController } from '../features/backup/backup-controller';
import { renderMore } from '../features/more/more-page';
import { ReportsController } from '../features/reports/reports-controller';
import {
  renderReports,
  type ReportSection,
} from '../features/reports/reports-page';
import { StudentsController } from '../features/students/students-controller';
import { renderStudents } from '../features/students/students-page';
import { saveSettingsProfile } from '../features/settings/settings-actions';
import { renderSettings } from '../features/settings/settings-page';
import {
  readStorageSnapshot,
  requestPersistentStorage,
  UNKNOWN_STORAGE,
  type StorageSnapshot,
} from '../pwa/storage';
import { icon } from '../shared/icons';
import {
  applyTheme,
  DARK_SCHEME_QUERY,
  isThemeMode,
  loadThemeMode,
  resolveTheme,
  saveThemeMode,
  watchSystemTheme,
  type ThemeMode,
} from '../shared/theme';
import {
  isNavItemActive,
  PRIMARY_NAV,
  ROUTE_TITLES,
  SECONDARY_NAV,
} from './navigation';
import {
  isRouteId,
  parseRoute,
  routeToHash,
  type RouteId,
} from './route';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
}

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
}

interface TextFieldLike extends HTMLElement {
  value: string;
}

interface RadioLike extends HTMLElement {
  value: string;
}

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readProfileField(form: HTMLFormElement, name: string): string {
  const field = form.querySelector<TextFieldLike>(`[name="${name}"]`);
  return typeof field?.value === 'string' ? field.value : '';
}

export class NssApp extends HTMLElement {
  private readonly storage: Storage | null;
  private readonly db: NssDatabase;
  private readonly settingsRepository: SettingsRepository;
  private readonly actionPlanRepository: ActionPlanRepository;
  private readonly activityRepository: ActivityRepository;
  private readonly studentRepository: StudentRepository;
  private readonly attendanceRepository: AttendanceRepository;
  private readonly financeRepository: FinanceRepository;
  private readonly actionPlan: ActionPlanController;
  private readonly students: StudentsController;
  private readonly attendance: AttendanceController;
  private readonly reports: ReportsController;
  private readonly finance: FinanceController;
  private readonly backup: BackupController;

  private route: RouteId;
  private themeMode: ThemeMode;
  private profile: UnitProfile;
  private profileError: string | null = null;
  private settingsFieldErrors: Record<string, string> = {};
  private settingsSaving = false;
  private settingsSaved = false;
  private storageSnapshot: StorageSnapshot = { ...UNKNOWN_STORAGE };
  private storageRequesting = false;
  private exporting = false;

  private installPrompt: BeforeInstallPromptEvent | null = null;
  private installed: boolean;
  private offlineReady = false;
  private swRegistered = false;
  private snackbarTimer: number | undefined;
  private snackbarAction: (() => void) | null = null;
  private stopWatchingTheme: (() => void) | null = null;
  private bound = false;

  constructor() {
    super();

    this.storage = safeLocalStorage();
    // Remove the disposable M0 demo task key. It was never NSS domain data.
    removeLegacyTaskStorage(this.storage);

    this.db = createDatabase();
    this.settingsRepository = createSettingsRepository(this.db);
    this.actionPlanRepository = createActionPlanRepository(this.db);
    this.activityRepository = createActivityRepository(this.db);
    this.studentRepository = createStudentRepository(this.db);
    this.attendanceRepository = createAttendanceRepository(this.db);
    this.financeRepository = createFinanceRepository(this.db);
    this.actionPlan = new ActionPlanController(this.actionPlanRepository, this.activityRepository, this.attendanceRepository, this.financeRepository, {
      onChange: () => this.renderRoute(),
    });
    this.students = new StudentsController(
      this.actionPlanRepository,
      this.studentRepository,
      { onChange: () => this.renderRoute() },
    );
    this.attendance = new AttendanceController(
      this.actionPlanRepository,
      this.activityRepository,
      this.studentRepository,
      this.attendanceRepository,
      { onChange: () => this.renderRoute() },
    );
    this.reports = new ReportsController(
      this.actionPlanRepository,
      this.activityRepository,
      this.studentRepository,
      this.attendanceRepository,
      { onChange: () => this.renderRoute() },
    );
    this.finance = new FinanceController(
      this.actionPlanRepository,
      this.activityRepository,
      this.attendanceRepository,
      this.financeRepository,
      { onChange: () => this.renderRoute() },
    );
    this.backup = new BackupController(this.db);

    this.themeMode = loadThemeMode(this.storage);
    this.profile = createDefaultUnitProfile();
    this.route = parseRoute(window.location.hash);
    this.installed =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as NavigatorWithStandalone).standalone === true;

    // On later visits Workbox is already controlling the page and its full
    // precache is complete, so report offline readiness immediately instead of
    // waiting for the one-shot onOfflineReady callback.
    if (navigator.serviceWorker?.controller) {
      this.swRegistered = true;
      this.offlineReady = true;
    }
  }

  connectedCallback(): void {
    if (this.bound) return;
    this.bound = true;

    if (!window.location.hash) {
      window.history.replaceState(null, '', routeToHash(this.route));
    }

    this.render();
    applyTheme(this.themeMode);
    this.updateThemeToggle();

    this.addEventListener('click', this.handleClick);
    this.addEventListener('change', this.handleChange);
    this.addEventListener('submit', this.handleSubmit);
    window.addEventListener('hashchange', this.handleHashChange);
    window.addEventListener('scroll', this.handleScroll, { passive: true });
    window.addEventListener('beforeinstallprompt', this.handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', this.handleAppInstalled);
    window.addEventListener('online', this.handleOnlineChange);
    window.addEventListener('offline', this.handleOnlineChange);
    navigator.serviceWorker?.addEventListener(
      'controllerchange',
      this.handleControllerChange,
    );

    this.stopWatchingTheme = watchSystemTheme(() => {
      if (this.themeMode !== 'system') return;
      applyTheme('system');
      this.updateThemeToggle();
      if (this.route === 'settings') this.renderRoute();
    });

    this.handleScroll();
    void this.loadProfile();
    void this.actionPlan.load();
    void this.students.load();
    void this.attendance.load();
    void this.reports.load();
    void this.finance.load();
    void this.refreshStorageStatus(true);
  }

  disconnectedCallback(): void {
    this.removeEventListener('click', this.handleClick);
    this.removeEventListener('change', this.handleChange);
    this.removeEventListener('submit', this.handleSubmit);
    window.removeEventListener('hashchange', this.handleHashChange);
    window.removeEventListener('scroll', this.handleScroll);
    window.removeEventListener(
      'beforeinstallprompt',
      this.handleBeforeInstallPrompt,
    );
    window.removeEventListener('appinstalled', this.handleAppInstalled);
    window.removeEventListener('online', this.handleOnlineChange);
    window.removeEventListener('offline', this.handleOnlineChange);
    navigator.serviceWorker?.removeEventListener(
      'controllerchange',
      this.handleControllerChange,
    );

    this.stopWatchingTheme?.();
    this.stopWatchingTheme = null;

    if (this.snackbarTimer !== undefined) {
      window.clearTimeout(this.snackbarTimer);
      this.snackbarTimer = undefined;
    }
    this.bound = false;
  }

  /** Called by the PWA bootstrap when a new service worker is waiting. */
  notifyUpdateAvailable(reload: () => void): void {
    this.showSnackbar('A new version of NSS Officer Desk is ready.', {
      label: 'Reload',
      run: reload,
    });
  }

  /** Called once Workbox has precached the complete app shell. */
  notifyOfflineReady(): void {
    this.offlineReady = true;
    this.updateChrome();
    if (this.route === 'settings') this.renderRoute();
    this.showSnackbar('Offline cache ready — the app shell now works without a network.');
  }

  /** Called when the service worker registration succeeds. */
  notifyServiceWorkerRegistered(): void {
    this.swRegistered = true;
    if (navigator.serviceWorker.controller) {
      this.offlineReady = true;
    }
    this.updateChrome();
    if (this.route === 'settings') this.renderRoute();
  }

  /** Called when registration or precaching fails. */
  notifyServiceWorkerError(): void {
    this.swRegistered = false;
    this.updateChrome();
    if (this.route === 'settings') this.renderRoute();
    this.showSnackbar('Offline caching is unavailable in this browser.');
  }

  private async loadProfile(): Promise<void> {
    try {
      this.profile = await this.settingsRepository.load();
      this.profileError = null;
    } catch {
      this.profileError =
        'The stored unit profile is unreadable. Defaults are shown; saving will replace the unreadable record.';
    }
    this.renderRoute();
  }

  private async refreshStorageStatus(request: boolean): Promise<void> {
    this.storageSnapshot = request
      ? await requestPersistentStorage()
      : await readStorageSnapshot();
    if (this.route === 'dashboard' || this.route === 'settings') {
      this.renderRoute();
    }
  }

  private render(): void {
    this.innerHTML = this.shellTemplate();
    this.renderRoute();
  }

  private renderRoute(): void {
    const main = this.querySelector<HTMLElement>('#main');
    if (!main) return;

    switch (this.route) {
      case 'dashboard':
        main.innerHTML = renderDashboard({
          profile: this.profile,
          profileError: this.profileError,
          plan: this.actionPlan.dashboardPlan(),
          hasYears: this.actionPlan.hasYears(),
          activities: this.actionPlan.dashboardActivities(),
          sessions: this.actionPlan.dashboardSessions(),
          studentCount: this.students.activeStudentCount(),
        });
        break;
      case 'action-plan':
        main.innerHTML = renderActionPlan(this.actionPlan.view());
        break;
      case 'activities':
        main.innerHTML = renderActivities(this.actionPlan.activitiesView());
        break;
      case 'students':
        main.innerHTML = renderStudents(this.students.view());
        break;
      case 'attendance':
        main.innerHTML = renderAttendance(this.attendance.view());
        break;
      case 'finance':
        main.innerHTML = renderFinance(this.finance.view());
        break;
      case 'reports':
        main.innerHTML = renderReports(this.reports.view());
        break;
      case 'settings':
        main.innerHTML = renderSettings({
          profile: this.profile,
          profileError: this.profileError,
          fieldErrors: this.settingsFieldErrors,
          saving: this.settingsSaving,
          saved: this.settingsSaved,
          themeMode: this.themeMode,
          installed: this.installed,
          canInstall: this.installPrompt !== null,
          isIos: this.isIos,
          version: __APP_VERSION__,
          online: this.isOnline,
          offlineReady: this.offlineReady,
          swRegistered: this.swRegistered,
          storage: this.storageSnapshot,
          storageRequesting: this.storageRequesting,
          backup: this.backup.view(),
        });
        break;
      case 'more':
        main.innerHTML = renderMore({ links: SECONDARY_NAV });
        break;
      default:
        main.innerHTML = `<div class="page"><p>Page not found.</p></div>`;
    }

    this.updateChrome();
  }

  private updateChrome(): void {
    const title = ROUTE_TITLES[this.route];
    document.title = `${title} · NSS Officer Desk`;

    for (const button of this.querySelectorAll<HTMLElement>(
      '.nav-bar [data-route]',
    )) {
      const route = button.dataset.route;
      if (isRouteId(route) && isNavItemActive(route, this.route)) {
        button.setAttribute('aria-current', 'page');
      } else {
        button.removeAttribute('aria-current');
      }
    }

    this.updateThemeToggle();
  }

  private updateThemeToggle(): void {
    const button = this.querySelector<HTMLElement>('#theme-toggle');
    if (!button) return;

    const resolved = resolveTheme(
      this.themeMode,
      window.matchMedia(DARK_SCHEME_QUERY).matches,
    );
    const dark = resolved === 'dark';
    button.setAttribute(
      'aria-label',
      dark ? 'Switch to light theme' : 'Switch to dark theme',
    );
    button.innerHTML = icon(dark ? 'lightMode' : 'darkMode');
  }

  private setThemeMode(mode: ThemeMode): void {
    if (this.themeMode === mode) return;
    this.themeMode = mode;
    saveThemeMode(mode, this.storage);
    applyTheme(mode);
    this.updateThemeToggle();
    if (this.route === 'settings') this.renderRoute();
  }

  private navigate(route: RouteId): void {
    if (this.route === route) {
      this.renderRoute();
      return;
    }
    window.location.hash = routeToHash(route);
  }

  private readonly handleHashChange = (): void => {
    const next = parseRoute(window.location.hash);
    if (next === this.route) return;
    this.route = next;
    this.settingsFieldErrors = {};
    this.settingsSaved = false;
    this.renderRoute();
    if (next === 'students') void this.students.load();
    if (next === 'attendance') void this.attendance.load();
    if (next === 'finance') void this.finance.load();
    if (next === 'reports') void this.reports.load();
    window.scrollTo(0, 0);
    this.querySelector<HTMLElement>('#main')?.focus({ preventScroll: true });
  };

  private readonly handleScroll = (): void => {
    const bar = this.querySelector<HTMLElement>('#app-bar');
    bar?.classList.toggle('app-bar--scrolled', window.scrollY > 4);
  };

  private readonly handleBeforeInstallPrompt = (event: Event): void => {
    event.preventDefault();
    this.installPrompt = event as BeforeInstallPromptEvent;
    if (this.route === 'dashboard' || this.route === 'settings') {
      this.renderRoute();
    }
  };

  private readonly handleAppInstalled = (): void => {
    this.installed = true;
    this.installPrompt = null;
    this.renderRoute();
    this.showSnackbar('NSS Officer Desk is installed. Launch it from your home screen.');
  };

  private readonly handleOnlineChange = (): void => {
    this.updateChrome();
    if (this.route === 'dashboard' || this.route === 'settings') {
      this.renderRoute();
    }
  };

  private readonly handleControllerChange = (): void => {
    this.swRegistered = true;
    this.offlineReady = true;
    this.updateChrome();
    if (this.route === 'settings') this.renderRoute();
  };

  private readonly handleClick = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (target.closest('#theme-toggle')) {
      const next: ThemeMode =
        resolveTheme(
          this.themeMode,
          window.matchMedia(DARK_SCHEME_QUERY).matches,
        ) === 'dark'
          ? 'light'
          : 'dark';
      this.setThemeMode(next);
      return;
    }

    if (target.closest('#snackbar-action')) {
      const action = this.snackbarAction;
      this.hideSnackbar();
      action?.();
      return;
    }

    const themeOption = target.closest<HTMLElement>('[data-theme-option]');
    if (themeOption) {
      const mode = themeOption.dataset.themeOption;
      if (isThemeMode(mode)) {
        event.preventDefault();
        this.setThemeMode(mode);
      }
      return;
    }

    const actionEl = target.closest<HTMLElement>('[data-action]');
    const action = actionEl?.dataset.action;
    if (action === 'install') {
      void this.promptInstall();
      return;
    }
    if (action === 'request-persistent-storage') {
      void this.requestStorage();
      return;
    }
    if (action === 'create-backup') {
      void this.runCreateBackup();
      return;
    }
    if (action === 'restore-file') {
      const backupInput = this.querySelector<HTMLInputElement>(
        '#backup-file-input',
      );
      backupInput?.click();
      return;
    }
    if (action === 'restore-mode-replace') {
      void this.runRestore('replace');
      return;
    }
    if (action === 'restore-mode-merge') {
      void this.runRestore('merge');
      return;
    }
    if (action === 'restore-cancel') {
      this.backup.cancelPreview();
      if (this.route === 'settings') this.renderRoute();
      return;
    }

    const dashboardActionEl = target.closest<HTMLElement>(
      '[data-dashboard-action]',
    );
    const dashboardAction = dashboardActionEl?.dataset.dashboardAction;
    if (dashboardAction) {
      event.preventDefault();
      const activityId = dashboardActionEl?.dataset.activityId;
      const sessionId = dashboardActionEl?.dataset.sessionId;
      if (dashboardAction === 'add-activity') {
        this.actionPlan.beginAddActivity();
      } else if (dashboardAction === 'add-session') {
        this.actionPlan.beginAddSession(activityId);
      } else if (dashboardAction === 'edit-session' && sessionId) {
        this.actionPlan.beginEditSession(sessionId);
      }
      this.navigate('activities');
      return;
    }

    const attendanceSessionEl = target.closest<HTMLElement>(
      '[data-attendance-session]',
    );
    const attendanceSessionId = attendanceSessionEl?.dataset.attendanceSession;
    if (attendanceSessionId) {
      event.preventDefault();
      this.navigate('attendance');
      void this.attendance.load().then(() => {
        this.attendance.openSession(attendanceSessionId);
      });
      return;
    }

    const planActionEl = target.closest<HTMLElement>('[data-plan-action]');
    const planAction = planActionEl?.dataset.planAction;
    if (planAction) {
      event.preventDefault();
      this.actionPlan.handleAction(planAction, planActionEl.dataset);
      return;
    }

    const studentsActionEl =
      target.closest<HTMLElement>('[data-students-action]');
    const studentsAction = studentsActionEl?.dataset.studentsAction;
    if (studentsAction) {
      event.preventDefault();
      this.students.handleAction(studentsAction, studentsActionEl.dataset);
      return;
    }

    const attendanceActionEl = target.closest<HTMLElement>(
      '[data-attendance-action]',
    );
    const attendanceAction = attendanceActionEl?.dataset.attendanceAction;
    if (attendanceAction) {
      event.preventDefault();
      this.attendance.handleAction(
        attendanceAction,
        attendanceActionEl.dataset,
      );
      return;
    }

    const reportsActionEl = target.closest<HTMLElement>(
      '[data-reports-action]',
    );
    const reportsAction = reportsActionEl?.dataset.reportsAction;
    if (reportsAction) {
      event.preventDefault();
      this.reports.handleAction(reportsAction);
      return;
    }

    const financeActionEl = target.closest<HTMLElement>(
      '[data-finance-action]',
    );
    const financeAction = financeActionEl?.dataset.financeAction;
    if (financeAction) {
      event.preventDefault();
      this.finance.handleAction(financeAction, financeActionEl.dataset);
      return;
    }

    const exportEl = target.closest<HTMLElement>('[data-export]');
    if (exportEl) {
      event.preventDefault();
      void this.runExport(
        exportEl.dataset.export ?? '',
        exportEl.dataset.exportFormat,
      );
      return;
    }

    const routeEl = target.closest<HTMLElement>('[data-route]');
    const route = routeEl?.dataset.route;
    if (isRouteId(route)) {
      event.preventDefault();
      this.navigate(route);
    }
  };

  private readonly handleChange = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const yearSelect = target.closest<HTMLSelectElement>('#plan-year-select');
    if (yearSelect) {
      this.actionPlan.selectYear(yearSelect.value);
      return;
    }

    const studentsYear = target.closest<HTMLSelectElement>(
      '#students-year-select',
    );
    if (studentsYear) {
      this.students.selectYear(studentsYear.value);
      return;
    }

    const attendanceYear = target.closest<HTMLSelectElement>(
      '#attendance-year-select',
    );
    if (attendanceYear) {
      this.attendance.selectYear(attendanceYear.value);
      return;
    }

    const attendanceSubActivity = target.closest<HTMLSelectElement>(
      '#attendance-subactivity-select',
    );
    if (attendanceSubActivity) {
      this.attendance.selectSubActivity(attendanceSubActivity.value);
      return;
    }

    const attendanceSession = target.closest<HTMLSelectElement>(
      '#attendance-session-select',
    );
    if (attendanceSession) {
      this.attendance.selectSession(attendanceSession.value);
      return;
    }

    const reportsYear = target.closest<HTMLSelectElement>('#reports-year-select');
    if (reportsYear) {
      this.reports.selectYear(reportsYear.value);
      return;
    }

    const financeYear = target.closest<HTMLSelectElement>('#finance-year-select');
    if (financeYear) {
      this.finance.selectYear(financeYear.value);
      return;
    }

    const financeFilter = target.closest<HTMLElement>('[data-finance-filter]');
    const financeFilterKey = financeFilter?.dataset.financeFilter;
    if (
      financeFilterKey &&
      (financeFilter instanceof HTMLSelectElement ||
        financeFilter instanceof HTMLInputElement)
    ) {
      this.finance.setFilter(
        financeFilterKey as
          | 'fromDate'
          | 'toDate'
          | 'fundingCategory'
          | 'activityId',
        financeFilter.value,
      );
      return;
    }

    const financeFunding = target.closest<HTMLSelectElement>(
      '[data-finance-funding-category]',
    );
    if (financeFunding) {
      const activityId = financeFunding.dataset.activityId ?? '';
      void this.finance.setFundingCategory(activityId, financeFunding.value);
      return;
    }

    const fundraiserActivity = target.closest<HTMLSelectElement>(
      '#finance-fundraiser-activity',
    );
    if (fundraiserActivity) {
      this.finance.selectFundraiserActivity(fundraiserActivity.value);
      return;
    }

    const reportSection = target.closest<HTMLInputElement>(
      '[data-report-section]',
    );
    if (reportSection) {
      this.reports.setSection(
        reportSection.dataset.reportSection as
          | 'progress'
          | 'sessions'
          | 'students'
          | 'sessionAttendance'
          | 'meetings'
          | 'funds'
          | 'expenses',
        reportSection.checked,
      );
      return;
    }

    const reportsFilter = target.closest<HTMLElement>('[data-reports-filter]');
    const reportsFilterKey = reportsFilter?.dataset.reportsFilter;
    if (
      reportsFilterKey &&
      (reportsFilter instanceof HTMLSelectElement ||
        reportsFilter instanceof HTMLInputElement)
    ) {
      this.reports.setFilter(
        reportsFilterKey as
          | 'fromDate'
          | 'toDate'
          | 'activityType'
          | 'mainActivityId'
          | 'studentId'
          | 'stream',
        reportsFilter.value,
      );
      return;
    }

    const importMapping = target.closest<HTMLSelectElement>(
      '[data-import-mapping]',
    );
    if (importMapping) {
      const fieldName = importMapping.dataset.importMapping ?? '';
      const value = importMapping.value;
      this.students.setImportMapping(
        fieldName,
        value === '' ? null : Number(value),
      );
      return;
    }

    const studentFileInput = target.closest<HTMLInputElement>(
      '#student-import-file',
    );
    const studentFile = studentFileInput?.files?.[0];
    if (studentFile) {
      void this.students.acceptImportFile(studentFile);
      return;
    }

    const backupFileInput = target.closest<HTMLInputElement>(
      '#backup-file-input',
    );
    const backupFile = backupFileInput?.files?.[0];
    if (backupFile) {
      backupFileInput.value = '';
      void this.acceptBackupFile(backupFile);
      return;
    }

    const fileInput = target.closest<HTMLInputElement>('#prescribed-file');
    const file = fileInput?.files?.[0];
    if (file) {
      void this.readPrescribedFile(file);
      return;
    }

    const radio = target.closest<RadioLike>('md-radio[name="appearance"]');
    if (radio && isThemeMode(radio.value)) {
      this.setThemeMode(radio.value);
    }
  };

  private readonly handleSubmit = (event: Event): void => {
    const form = (event.target as Element | null)?.closest?.('form');
    if (!(form instanceof HTMLFormElement)) return;

    const planForm = form.dataset.planForm;
    if (planForm) {
      event.preventDefault();
      void this.actionPlan.submit(planForm, form);
      return;
    }

    const studentsForm = form.dataset.studentsForm;
    if (studentsForm) {
      event.preventDefault();
      void this.students.submit(studentsForm, form);
      return;
    }

    const attendanceForm = form.dataset.attendanceForm;
    if (attendanceForm) {
      event.preventDefault();
      void this.attendance.submit(attendanceForm, form);
      return;
    }

    const financeForm = form.dataset.financeForm;
    if (financeForm) {
      event.preventDefault();
      void this.finance.submit(financeForm, form);
      return;
    }

    if (form.id !== 'settings-form') return;
    event.preventDefault();
    if (this.settingsSaving) return;

    const input: UnitProfileInput = {
      schoolName: readProfileField(form, 'schoolName'),
      nssUnitNumber: readProfileField(form, 'nssUnitNumber'),
      programmeOfficerName: readProfileField(form, 'programmeOfficerName'),
      reportHeaderNote: readProfileField(form, 'reportHeaderNote'),
    };

    const wasConfigured = isUnitProfileConfigured(this.profile);
    this.settingsSaving = true;
    this.settingsSaved = false;
    this.settingsFieldErrors = {};
    this.renderRoute();

    void saveSettingsProfile(this.settingsRepository, input).then((result) => {
      this.settingsSaving = false;

      if (!result.ok) {
        this.settingsFieldErrors = result.fieldErrors;
        this.settingsSaved = false;
        this.showSnackbar(result.message);
        this.renderRoute();
        return;
      }

      this.profile = result.profile;
      this.profileError = null;
      this.settingsFieldErrors = {};
      this.settingsSaved = true;
      this.renderRoute();
      this.showSnackbar('Unit profile saved on this device.');
      // First-time setup only: move on to the action-plan step. Later edits
      // from Settings stay on the Settings page.
      if (!wasConfigured) this.navigate('dashboard');
    });
  };

  private reportExportOptions(): StudentReportExportOptions {
    const groupSelect = this.querySelector<HTMLSelectElement>(
      '[data-report-export-group]',
    );
    const groupBy =
      groupSelect?.value === 'batch' || groupSelect?.value === 'stream'
        ? groupSelect.value
        : 'none';
    const checked = (name: string): boolean => {
      const input = this.querySelector<HTMLInputElement>(
        `[data-report-export-column="${name}"]`,
      );
      return input ? input.checked : true;
    };
    return {
      groupBy,
      includeBatch: checked('batch'),
      includeActivityAttendance: checked('activityAttendance'),
      includeMeetingAttendance: checked('meetingAttendance'),
    };
  }

  private exportDocument(target: string): ExportDocument | null {
    const context = { profile: this.profile, now: new Date().toISOString() };
    switch (target) {
      case 'annual-progress':
        return buildAnnualProgressExport(this.actionPlan.view(), context);
      case 'activity-register':
        return buildActivityRegisterExport(this.actionPlan.activitiesView(), context);
      case 'report-students':
        return buildStudentHoursExport(
          this.reports.view(),
          context,
          this.reportExportOptions(),
        );
      case 'report-sessions':
        return buildSessionAttendanceExport(this.reports.view(), context);
      case 'report-meetings':
        return buildMeetingAttendanceExport(this.reports.view(), context);
      case 'report-all':
        return buildCombinedReportExport(
          {
            reports: this.reports.view(),
            activities: this.actionPlan.activitiesView(),
            plan: this.actionPlan.view(),
            finance: this.finance.view(),
            sections: this.reports.selectedSections(),
          },
          context,
        );
      case 'section-progress':
      case 'section-sessions':
      case 'section-funds':
      case 'section-expenses':
        return buildCombinedReportExport(
          {
            reports: this.reports.view(),
            activities: this.actionPlan.activitiesView(),
            plan: this.actionPlan.view(),
            finance: this.finance.view(),
            sections: [target.slice('section-'.length) as ReportSection],
          },
          context,
        );
      case 'student-register':
        return buildStudentRegisterExport(this.students.view(), context);
      case 'financial-statement':
        return buildFinancialStatementExport(this.finance.view(), context);
      case 'fundraiser':
        return buildFundraiserExport(this.finance.view(), context);
      default:
        return null;
    }
  }

  private async runExport(target: string, format: string | undefined): Promise<void> {
    if (this.exporting) return;
    if (!isExportFormat(format)) return;

    const exportDocument = this.exportDocument(target);
    if (!exportDocument) {
      this.showSnackbar(
        'There is nothing to export for the current academic year and filters.',
      );
      return;
    }

    this.exporting = true;
    this.showSnackbar(`Preparing ${EXPORT_FORMAT_LABELS[format]} export…`);
    const result = await downloadExport(exportDocument, format);
    this.exporting = false;
    this.showSnackbar(
      result.ok
        ? `Downloaded ${result.fileName}. The file was created on this device.`
        : result.message,
    );
  }

  private async readPrescribedFile(file: File): Promise<void> {
    if (file.size > 1_000_000) {
      this.showSnackbar(
        'That JSON file is larger than 1 MB. Choose a smaller prescribed-definition file.',
      );
      return;
    }
    try {
      const text = await file.text();
      this.actionPlan.setImportText(text);
    } catch {
      this.showSnackbar('That file could not be read. Nothing was imported.');
    }
  }

  private async runCreateBackup(): Promise<void> {
    const result = await this.backup.createBackup();
    if (result.ok) {
      this.showSnackbar(`Backup downloaded (${result.fileName}). No data left the device.`);
    } else {
      this.showSnackbar(result.message);
    }
    if (this.route === 'settings') this.renderRoute();
  }

  private async acceptBackupFile(file: File): Promise<void> {
    const result = await this.backup.acceptBackupFile(file);
    if (!result.ok) {
      this.showSnackbar(result.message);
    }
    if (this.route === 'settings') this.renderRoute();
  }

  private async runRestore(
    mode: 'replace' | 'merge',
  ): Promise<void> {
    const pending = this.backup.confirmRestore(mode);
    if (this.route === 'settings') this.renderRoute();
    const result = await pending;
    if (!result.ok) {
      this.showSnackbar(result.message);
      if (this.route === 'settings') this.renderRoute();
      return;
    }
    await this.reloadAfterRestore();
    this.showSnackbar(
      mode === 'replace'
        ? 'Backup restored on this device. Local records were replaced.'
        : 'Backup merged on this device. Only missing records were added.',
    );
  }

  private async reloadAfterRestore(): Promise<void> {
    await Promise.all([
      this.loadProfile(),
      this.actionPlan.load(),
      this.students.load(),
      this.attendance.load(),
      this.reports.load(),
      this.finance.load(),
    ]);
    this.renderRoute();
  }

  private async requestStorage(): Promise<void> {
    if (this.storageRequesting) return;
    this.storageRequesting = true;
    if (this.route === 'settings') this.renderRoute();

    this.storageSnapshot = await requestPersistentStorage();
    this.storageRequesting = false;
    if (this.route === 'settings') this.renderRoute();

    this.showSnackbar(
      this.storageSnapshot.persisted === true
        ? 'Persistent storage granted.'
        : 'The browser did not grant persistent storage. Data stays local but may be evicted under storage pressure.',
    );
  }

  private async promptInstall(): Promise<void> {
    const promptEvent = this.installPrompt;
    if (!promptEvent) return;

    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      this.installPrompt = null;
      if (choice.outcome === 'accepted') {
        this.installed = true;
        this.renderRoute();
        this.showSnackbar('NSS Officer Desk is installing…');
      } else {
        this.showSnackbar('Installation cancelled.');
      }
    } catch {
      this.installPrompt = null;
      this.showSnackbar('Installation is not available in this browser.');
    }
  }

  private showSnackbar(
    message: string,
    action?: { label: string; run: () => void },
  ): void {
    const snackbar = this.querySelector<HTMLElement>('#snackbar');
    const label = this.querySelector<HTMLElement>('#snackbar-label');
    const button = this.querySelector<HTMLButtonElement>('#snackbar-action');
    if (!snackbar || !label || !button) return;

    label.textContent = message;
    button.hidden = !action;
    button.textContent = action?.label ?? '';
    this.snackbarAction = action?.run ?? null;

    snackbar.classList.add('snackbar--open');

    if (this.snackbarTimer !== undefined) {
      window.clearTimeout(this.snackbarTimer);
    }
    this.snackbarTimer = window.setTimeout(() => this.hideSnackbar(), 6000);
  }

  private hideSnackbar(): void {
    this.querySelector('#snackbar')?.classList.remove('snackbar--open');
    if (this.snackbarTimer !== undefined) {
      window.clearTimeout(this.snackbarTimer);
      this.snackbarTimer = undefined;
    }
    this.snackbarAction = null;
  }

  private get isOnline(): boolean {
    return navigator.onLine;
  }

  private get isIos(): boolean {
    return (
      /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );
  }

  private shellTemplate(): string {
    return `
      <div class="app-shell" data-testid="app-shell">
        <main class="app-main" id="main" tabindex="-1"></main>

        <nav class="nav-bar" aria-label="Primary">
          ${PRIMARY_NAV.map(
            (item) => `
            <button class="nav-item" type="button" data-route="${item.route}">
              <span class="nav-item__icon">${icon(item.icon)}</span>
              <span class="nav-item__label">${item.label}</span>
            </button>`,
          ).join('')}
        </nav>

        <div class="snackbar-host" aria-live="polite" aria-atomic="true">
          <div class="snackbar" id="snackbar" role="status">
            <span class="snackbar__label" id="snackbar-label"></span>
            <button
              class="snackbar__action"
              id="snackbar-action"
              type="button"
              hidden
            ></button>
          </div>
        </div>
      </div>
    `;
  }
}
