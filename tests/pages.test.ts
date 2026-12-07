import { describe, expect, it } from 'vitest';
import { renderHome } from '../src/pages/home';
import { renderSettings } from '../src/pages/settings';
import { renderTasks } from '../src/pages/tasks';

describe('page templates', () => {
  it('renders the home page with local-first content and the install shortcut', () => {
    const html = renderHome({
      openTasks: 2,
      completedTasks: 1,
      installAvailable: true,
      offlineReady: true,
    });

    expect(html).toContain('Material 3, entirely on device');
    expect(html).toContain('Ready to use offline');
    expect(html).toContain('data-action="install"');
    expect(html).toContain('md-fab');
    expect(html).toContain('2 tasks waiting');
  });

  it('escapes task titles and ids in the task list', () => {
    const html = renderTasks({
      tasks: [
        {
          id: 'x"><img src=x onerror=alert(1)>',
          title: '<script>alert(1)</script>',
          done: false,
          createdAt: 1,
        },
      ],
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('data-task-id="x"><img');
    expect(html).toContain('md-checkbox');
  });

  it('renders an empty state when there are no tasks', () => {
    const html = renderTasks({ tasks: [] });
    expect(html).toContain('Nothing here yet');
    expect(html).toContain('task-form');
    expect(html).not.toContain('task-list');
  });

  it('marks the active theme and offers install guidance', () => {
    const html = renderSettings({
      themeMode: 'dark',
      installed: false,
      canInstall: true,
      isIos: false,
      taskCount: 3,
      version: '0.1.0',
      online: true,
      offlineReady: true,
      swRegistered: true,
    });

    expect(html).toContain('value="dark"');
    expect(html).toContain('checked');
    expect(html).toContain('data-action="install"');
    expect(html).toContain('Cache ready');
    expect(html).toContain('3 tasks stored');
    expect(html).toContain('v0.1.0');
  });

  it('shows iOS add-to-home-screen guidance when install is unavailable', () => {
    const html = renderSettings({
      themeMode: 'system',
      installed: false,
      canInstall: false,
      isIos: true,
      taskCount: 0,
      version: '0.1.0',
      online: false,
      offlineReady: false,
      swRegistered: false,
    });

    expect(html).toContain('Share → Add to Home Screen');
    expect(html).toContain('Offline — serving the cached app shell.');
    expect(html).not.toContain('data-action="install"');
  });
});
