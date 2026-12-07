import { icon } from '../icons';
import { escapeHtml } from '../lib/html';
import { pluralize } from '../lib/format';
import { MAX_TASK_TITLE_LENGTH, type Task } from '../lib/tasks';

export interface TasksView {
  tasks: readonly Task[];
}

export function renderTasks({ tasks }: TasksView): string {
  const open = tasks.filter((task) => !task.done).length;
  const completed = tasks.length - open;

  return `
    <div class="page page--tasks">
      <header class="page-heading">
        <div>
          <h1 class="page-heading__title">Your tasks</h1>
          <p class="page-heading__support">
            ${pluralize(tasks.length, 'task')} · saved on this device
          </p>
        </div>
        <span class="badge">${open} open</span>
      </header>

      <form class="task-form" id="task-form" autocomplete="off">
        <md-outlined-text-field
          id="task-input"
          name="title"
          label="Add a task"
          supporting-text="Stays on this device"
          maxlength="${MAX_TASK_TITLE_LENGTH}"
          enterkeyhint="done"
          required
        ></md-outlined-text-field>
        <md-filled-button type="submit">
          ${icon('add', { slot: 'icon' })}
          Add
        </md-filled-button>
      </form>

      ${
        tasks.length === 0
          ? `<div class="empty-state">
              <span class="empty-state__icon">${icon('inbox')}</span>
              <h2 class="empty-state__title">Nothing here yet</h2>
              <p class="empty-state__body">
                Add your first task above. It will be persisted in localStorage
                and will stay available offline.
              </p>
            </div>`
          : `<section class="task-list" aria-label="Tasks">
              ${tasks.map(renderTask).join('')}
            </section>
            <div class="task-footer">
              <span class="task-footer__summary">
                ${completed > 0 ? `${completed} completed` : 'Changes save automatically'}
              </span>
              ${
                completed > 0
                  ? `<md-text-button data-action="clear-completed">
                      ${icon('deleteSweep', { slot: 'icon' })}
                      Clear completed
                    </md-text-button>`
                  : ''
              }
            </div>`
      }
    </div>
  `;
}

function renderTask(task: Task): string {
  const title = escapeHtml(task.title);
  return `
    <div class="task-item" data-done="${task.done}">
      <md-checkbox
        data-task-id="${escapeHtml(task.id)}"
        aria-label="Mark ${title} as ${task.done ? 'not done' : 'done'}"
        ${task.done ? 'checked' : ''}
      ></md-checkbox>
      <span class="task-item__label">${title}</span>
      <md-icon-button
        data-delete-task="${escapeHtml(task.id)}"
        aria-label="Delete ${title}"
      >
        ${icon('delete')}
      </md-icon-button>
    </div>
  `;
}
