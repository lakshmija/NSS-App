import { icon } from '../../shared/icons';
import type { ModulePlaceholder } from './module-placeholders';

export function renderPlaceholder(module: ModulePlaceholder): string {
  return `
    <div class="page page--placeholder" data-testid="placeholder-${module.route}">
      <header class="page-heading">
        <div>
          <h1 class="page-heading__title">${module.title}</h1>
          <p class="page-heading__support">${module.summary}</p>
        </div>
        <span class="badge">Planned · ${module.milestone}</span>
      </header>

      <div class="empty-state">
        <span class="empty-state__icon">${icon(module.icon)}</span>
        <h2 class="empty-state__title">Planned for ${module.milestone}</h2>
        <p class="empty-state__body">
          The foundation, action plans and local settings are ready. This module
          arrives in milestone ${module.milestone}; no demo records are shown.
        </p>
      </div>

      <section class="section" aria-labelledby="scope-heading">
        <div class="section__header">
          <h2 class="section__title" id="scope-heading">What this module will cover</h2>
        </div>
        <ul class="check-list">
          ${module.bullets.map((bullet) => `<li>${icon('checkCircle', 'icon--sm')}<span>${bullet}</span></li>`).join('')}
        </ul>
      </section>

      <div class="page-actions">
        <md-text-button data-route="dashboard">
          ${icon('arrowBack', { slot: 'icon' })}
          Back to home
        </md-text-button>
      </div>
    </div>
  `;
}
