import type { SecondaryNavItem } from '../../app/navigation';
import { icon } from '../../shared/icons';

export interface MoreView {
  links: readonly SecondaryNavItem[];
}

export function renderMore({ links }: MoreView): string {
  return `
    <div class="page page--more" data-testid="more-page">
      <header class="page-heading">
        <div>
          <h1 class="page-heading__title">More</h1>
          <p class="page-heading__support">
            Attendance, finance, reports and local settings.
          </p>
        </div>
      </header>

      <section class="section" aria-labelledby="more-heading">
        <div class="section__header">
          <h2 class="section__title" id="more-heading">Destinations</h2>
        </div>
        <div class="link-list">
          ${links
            .map(
              (link) => `
              <button
                class="link-list__item"
                type="button"
                data-route="${link.route}"
              >
                <span class="link-list__icon">${icon(link.icon)}</span>
                <span class="link-list__text">
                  <span class="link-list__title">${link.label}</span>
                  <span class="link-list__support">${link.support}</span>
                </span>
                <span class="badge">${link.milestone}</span>
                ${icon('chevronRight', 'link-list__chevron')}
              </button>`,
            )
            .join('')}
        </div>
      </section>

      <section class="section" aria-labelledby="privacy-heading">
        <div class="section__header">
          <h2 class="section__title" id="privacy-heading">Privacy model</h2>
        </div>
        <div class="detail-card">
          <span class="detail-card__icon">${icon('lock')}</span>
          <div class="detail-card__text">
            <p class="detail-card__title">One device is the system of record</p>
            <p class="detail-card__support">
              NSS records stay in IndexedDB on this browser profile. There is no
              account, cloud copy or automatic sync.
            </p>
          </div>
        </div>
      </section>
    </div>
  `;
}
