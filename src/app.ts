import { icon, type IconName } from './icons';
import { formatBytes } from './lib/format';
import {
  isRouteId,
  parseRoute,
  routeToHash,
  type RouteId,
} from './lib/route';
import {
  createMemoryStorage,
  createTaskStore,
  type TaskStore,
} from './lib/tasks';
import {
  applyTheme,
  DARK_SCHEME_QUERY,
  isThemeMode,
  loadThemeMode,
  resolveTheme,
  saveThemeMode,
  watchSystemTheme,
  type ThemeMode,
} from './lib/theme';
import { renderHome } from './pages/home';
import { renderSettings } from './pages/settings';
import { renderTasks } from './pages/tasks';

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

const NAV_ITEMS: ReadonlyArray<{
  route: RouteId;
  label: string;
  icon: IconName;
}> = [
  { route: 'home', label: 'Home', icon: 'home' },
  { route: 'tasks', label: 'Tasks', icon: 'checklist' },
  { route: 'settings', label: 'Settings', icon: 'settings' },
];

const ROUTE_TITLES: Record<RouteId, string> = {
  home: 'NSS',
  tasks: 'Tasks',
  settings: 'Settings',
};

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export class NssApp extends HTMLElement {
  private readonly storage: Storage | null;
  private readonly store: TaskStore;

  private route: RouteId;
  private themeMode: ThemeMode;
  private installPrompt: BeforeInstallPromptEvent | null = null;
  private installed: boolean;
  private offlineReady = false;
  private swRegistered = false;
  private snackbarTimer: number | undefined;
  private snackbarAction: (() => void) | null = null;
  private unsubscribeStore: (() => void) | null = null;
  private stopWatchingTheme: (() => void) | null = null;
  private bound = false;

  constructor() {
    super();

    this.storage = safeLocalStorage();
    this.store = createTaskStore(this.storage ?? createMemoryStorage());
    this.themeMode = loadThemeMode(this.storage);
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

    this.unsubscribeStore = this.store.subscribe(() => {
      this.renderRoute();
    });

    this.stopWatchingTheme = watchSystemTheme(() => {
      if (this.themeMode !== 'system') return;
      applyTheme('system');
      this.updateThemeToggle();
      if (this.route === 'settings') this.renderRoute();
    });

    this.handleScroll();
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

    this.unsubscribeStore?.();
    this.unsubscribeStore = null;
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
    this.showSnackbar('A new version of NSS is ready.', {
      label: 'Reload',
      run: reload,
    });
  }

  /** Called once Workbox has precached the complete app shell. */
  notifyOfflineReady(): void {
    this.offlineReady = true;
    this.updateChrome();
    if (this.route === 'settings') this.renderRoute();
    this.showSnackbar('Offline cache ready — NSS now works without a network.');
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

  private render(): void {
    this.innerHTML = this.shellTemplate();
    this.renderRoute();
  }

  private renderRoute(): void {
    const main = this.querySelector<HTMLElement>('#main');
    if (!main) return;

    const tasks = this.store.snapshot;
    const openTasks = tasks.filter((task) => !task.done).length;

    switch (this.route) {
      case 'home':
        main.innerHTML = renderHome({
          openTasks,
          completedTasks: tasks.length - openTasks,
          installAvailable: this.installPrompt !== null,
          offlineReady: this.offlineReady,
        });
        break;
      case 'tasks':
        main.innerHTML = renderTasks({ tasks });
        break;
      case 'settings':
        main.innerHTML = renderSettings({
          themeMode: this.themeMode,
          installed: this.installed,
          canInstall: this.installPrompt !== null,
          isIos: this.isIos,
          taskCount: tasks.length,
          version: __APP_VERSION__,
          online: this.isOnline,
          offlineReady: this.offlineReady,
          swRegistered: this.swRegistered,
        });
        void this.updateStorageUsage();
        break;
    }

    this.updateChrome();
  }

  private updateChrome(): void {
    const title = ROUTE_TITLES[this.route];
    const appTitle = this.querySelector<HTMLElement>('#app-title');
    if (appTitle) appTitle.textContent = title;
    document.title =
      this.route === 'home' ? 'NSS · Local-first Material PWA' : `${title} · NSS`;

    const dot = this.querySelector<HTMLElement>('#status-dot');
    const statusLabel = this.querySelector<HTMLElement>('#status-label');
    if (dot && statusLabel) {
      const ready = this.offlineReady;
      dot.className = `status-dot${ready ? ' status-dot--ready' : ''}`;
      statusLabel.textContent = !this.isOnline
        ? 'Offline · cached app'
        : ready
          ? 'Ready offline'
          : this.swRegistered
            ? 'Caching for offline'
            : 'Online · local-first';
    }

    for (const button of this.querySelectorAll<HTMLElement>('[data-route]')) {
      if (button.classList.contains('nav-item')) {
        if (button.dataset.route === this.route) {
          button.setAttribute('aria-current', 'page');
        } else {
          button.removeAttribute('aria-current');
        }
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
    this.renderRoute();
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
    if (this.route === 'home' || this.route === 'settings') {
      this.renderRoute();
    }
  };

  private readonly handleAppInstalled = (): void => {
    this.installed = true;
    this.installPrompt = null;
    this.renderRoute();
    this.showSnackbar('NSS is installed. Launch it from your home screen.');
  };

  private readonly handleOnlineChange = (): void => {
    this.updateChrome();
    if (this.route === 'settings') this.renderRoute();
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

    const dialogAction = target.closest<HTMLElement>('[data-dialog]');
    if (dialogAction) {
      this.handleDialogAction(dialogAction.dataset.dialog);
      return;
    }

    if (target instanceof HTMLDialogElement && target.id === 'clear-dialog') {
      target.close();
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

    const deleteButton = target.closest<HTMLElement>('[data-delete-task]');
    if (deleteButton) {
      const id = deleteButton.dataset.deleteTask;
      if (id) {
        this.store.remove(id);
        this.showSnackbar('Task deleted.');
      }
      return;
    }

    const actionEl = target.closest<HTMLElement>('[data-action]');
    const action = actionEl?.dataset.action;
    if (action === 'add-task') {
      this.navigate('tasks');
      window.requestAnimationFrame(() => {
        this.querySelector<TextFieldLike>('#task-input')?.focus();
      });
      return;
    }
    if (action === 'install') {
      void this.promptInstall();
      return;
    }
    if (action === 'clear-completed') {
      this.store.clearCompleted();
      this.showSnackbar('Completed tasks cleared.');
      return;
    }
    if (action === 'clear-all') {
      this.querySelector<HTMLDialogElement>('#clear-dialog')?.showModal();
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

    const checkbox = target.closest<HTMLElement>('md-checkbox[data-task-id]');
    if (checkbox) {
      const id = checkbox.dataset.taskId;
      if (id) this.store.toggle(id);
      return;
    }

    const radio = target.closest<RadioLike>('md-radio[name="appearance"]');
    if (radio && isThemeMode(radio.value)) {
      this.setThemeMode(radio.value);
    }
  };

  private readonly handleSubmit = (event: Event): void => {
    const form = (event.target as Element | null)?.closest?.('#task-form');
    if (!(form instanceof HTMLFormElement)) return;

    event.preventDefault();
    const field = form.querySelector<TextFieldLike>('#task-input');
    const task = this.store.add(field?.value ?? '');

    if (!task) {
      field?.focus();
      this.showSnackbar('Give your task a name first.');
      return;
    }

    this.showSnackbar('Task added.');
    window.requestAnimationFrame(() => {
      this.querySelector<TextFieldLike>('#task-input')?.focus();
    });
  };

  private handleDialogAction(action: string | undefined): void {
    const dialog = this.querySelector<HTMLDialogElement>('#clear-dialog');
    if (action === 'cancel') {
      dialog?.close();
      return;
    }
    if (action !== 'confirm') return;

    this.store.clear();
    this.themeMode = 'system';
    saveThemeMode('system', this.storage);
    applyTheme('system');
    this.updateThemeToggle();
    dialog?.close();
    this.renderRoute();
    this.showSnackbar('Local data cleared. Theme reset to system.');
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
        this.showSnackbar('NSS is installing…');
      } else {
        this.showSnackbar('Installation cancelled.');
      }
    } catch {
      this.installPrompt = null;
      this.showSnackbar('Installation is not available in this browser.');
    }
  }

  private async updateStorageUsage(): Promise<void> {
    const element = this.querySelector<HTMLElement>('[data-storage-usage]');
    if (!element) return;

    try {
      const estimate = await navigator.storage?.estimate?.();
      if (!element.isConnected) return;
      element.textContent =
        estimate?.usage === undefined
          ? 'stored locally'
          : `${formatBytes(estimate.usage)} used`;
    } catch {
      if (element.isConnected) element.textContent = 'stored locally';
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
      <div class="app-shell">
        <header class="app-bar" id="app-bar">
          <span class="app-bar__mark" aria-hidden="true">${icon('bolt')}</span>
          <div class="app-bar__text">
            <span class="app-bar__title" id="app-title">NSS</span>
            <span class="app-bar__subtitle" id="app-status">
              <span class="status-dot" id="status-dot"></span>
              <span id="status-label">Starting…</span>
            </span>
          </div>
          <md-icon-button id="theme-toggle" aria-label="Switch theme">
            ${icon('darkMode')}
          </md-icon-button>
        </header>

        <main class="app-main" id="main" tabindex="-1"></main>

        <nav class="nav-bar" aria-label="Primary">
          ${NAV_ITEMS.map(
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

        <dialog class="dialog" id="clear-dialog" aria-labelledby="clear-dialog-title">
          <div class="dialog__icon">${icon('deleteSweep')}</div>
          <h2 class="dialog__title" id="clear-dialog-title">Clear local data?</h2>
          <p class="dialog__body">
            This deletes every task and resets your theme preference on this
            device. There is no server copy, so it cannot be undone.
          </p>
          <div class="dialog__actions">
            <md-text-button data-dialog="cancel">Cancel</md-text-button>
            <md-filled-button class="button-danger" data-dialog="confirm">
              Delete everything
            </md-filled-button>
          </div>
        </dialog>
      </div>
    `;
  }
}
