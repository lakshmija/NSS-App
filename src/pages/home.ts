import { icon } from '../icons';
import { pluralize } from '../lib/format';

export interface HomeView {
  openTasks: number;
  completedTasks: number;
  installAvailable: boolean;
  offlineReady: boolean;
}

export function renderHome(view: HomeView): string {
  const statusTitle = view.offlineReady
    ? 'Ready to use offline'
    : 'Offline-first by design';
  const statusSupport = view.offlineReady
    ? 'Every asset is cached on this device.'
    : 'The app shell is cached during your first visit.';

  const taskSupport =
    view.openTasks === 0
      ? 'All clear — nothing waiting'
      : `${pluralize(view.openTasks, 'task')} waiting`;

  return `
    <div class="page page--home">
      <section class="hero" aria-labelledby="hero-title">
        <span class="hero__shape" aria-hidden="true"></span>
        <span class="hero__eyebrow">${icon('bolt', 'icon--sm')} Local-first starter</span>
        <h1 class="hero__title" id="hero-title">Material 3, entirely on device</h1>
        <p class="hero__body">
          A production-ready PWA shell with Google's Material Design 3 components,
          local fonts, installable icons and a service worker that caches
          everything. No CDN, no backend, no tracking.
        </p>
        <div class="hero__actions">
          <md-filled-button data-route="tasks">
            ${icon('checklist', { slot: 'icon' })}
            Open tasks
          </md-filled-button>
          <md-text-button data-route="settings">Settings</md-text-button>
        </div>
      </section>

      <div class="stat-grid">
        <div class="stat-card">
          <span class="stat-card__value">${view.openTasks}</span>
          <span class="stat-card__label">Open tasks</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__value">${view.completedTasks}</span>
          <span class="stat-card__label">Completed</span>
        </div>
        <div class="stat-card stat-card--wide">
          <span class="stat-card__icon">${icon('wifiOff')}</span>
          <div>
            <p class="stat-card__title">${statusTitle}</p>
            <p class="stat-card__support">${statusSupport}</p>
          </div>
        </div>
      </div>

      <section class="section" aria-labelledby="included-heading">
        <div class="section__header">
          <h2 class="section__title" id="included-heading">Included in the box</h2>
          <span class="section__meta">Material 3</span>
        </div>
        <div class="card-grid">
          <article class="card">
            <span class="card__icon">${icon('extension')}</span>
            <h3 class="card__title">Material Web</h3>
            <p class="card__body">
              Official @material/web components wired to the M3 system tokens.
            </p>
          </article>
          <article class="card">
            <span class="card__icon">${icon('palette')}</span>
            <h3 class="card__title">Token theming</h3>
            <p class="card__body">
              Light and dark colour roles, typescale, shape and elevation.
            </p>
          </article>
          <article class="card">
            <span class="card__icon">${icon('cloudOff')}</span>
            <h3 class="card__title">Offline-first</h3>
            <p class="card__body">
              Workbox precaches the build and falls back to the cached shell.
            </p>
          </article>
          <article class="card">
            <span class="card__icon">${icon('lock')}</span>
            <h3 class="card__title">Local data</h3>
            <p class="card__body">
              Tasks and settings live in localStorage. Nothing is uploaded.
            </p>
          </article>
        </div>
      </section>

      <section class="section" aria-labelledby="shortcuts-heading">
        <div class="section__header">
          <h2 class="section__title" id="shortcuts-heading">Jump back in</h2>
        </div>
        <div class="link-list">
          <button class="link-list__item" type="button" data-route="tasks">
            <span class="link-list__icon">${icon('checklist')}</span>
            <span class="link-list__text">
              <span class="link-list__title">Tasks</span>
              <span class="link-list__support">${taskSupport}</span>
            </span>
            ${icon('chevronRight', 'link-list__chevron')}
          </button>
          <button class="link-list__item" type="button" data-route="settings">
            <span class="link-list__icon">${icon('settings')}</span>
            <span class="link-list__text">
              <span class="link-list__title">Settings</span>
              <span class="link-list__support">Theme, install and local storage</span>
            </span>
            ${icon('chevronRight', 'link-list__chevron')}
          </button>
          ${
            view.installAvailable
              ? `<button class="link-list__item" type="button" data-action="install">
            <span class="link-list__icon">${icon('download')}</span>
            <span class="link-list__text">
              <span class="link-list__title">Install NSS</span>
              <span class="link-list__support">Add it to your home screen</span>
            </span>
            ${icon('chevronRight', 'link-list__chevron')}
          </button>`
              : ''
          }
        </div>
      </section>

      <md-fab
        class="fab"
        variant="primary"
        label="Add a task"
        data-action="add-task"
      >
        ${icon('add', { slot: 'icon' })}
      </md-fab>
    </div>
  `;
}
