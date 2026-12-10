import type { SecondaryNavItem } from '../../app/navigation';
import { icon } from '../../shared/icons';

export interface MoreView {
  links: readonly SecondaryNavItem[];
}

export function renderMore({ links }: MoreView): string {
  return `
    <div class="page page--more" data-testid="more-page">
      <header class="page-heading">
        <h1 class="page-heading__title">More</h1>
      </header>

      <section class="section" aria-labelledby="more-heading">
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
                </span>
                ${icon('chevronRight', 'link-list__chevron')}
              </button>`,
            )
            .join('')}
        </div>
      </section>
    </div>
  `;
}
