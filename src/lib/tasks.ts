/**
 * Local-only task store. Tasks are persisted as JSON in localStorage; there is
 * no sync, no account and no network access anywhere in this module.
 */

export interface Task {
  id: string;
  title: string;
  done: boolean;
  createdAt: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type TaskListener = (tasks: readonly Task[]) => void;

export const TASKS_STORAGE_KEY = 'nss:tasks';
export const MAX_TASK_TITLE_LENGTH = 160;

function isTask(value: unknown): value is Task {
  if (typeof value !== 'object' || value === null) return false;
  const task = value as Record<string, unknown>;
  return (
    typeof task.id === 'string' &&
    typeof task.title === 'string' &&
    typeof task.done === 'boolean' &&
    typeof task.createdAt === 'number'
  );
}

export function parseTasks(raw: string | null): Task[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isTask).map((task) => ({
      id: task.id,
      title: task.title,
      done: task.done,
      createdAt: task.createdAt,
    }));
  } catch {
    return [];
  }
}

function defaultId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface TaskStoreOptions {
  now?: () => number;
  createId?: () => string;
}

export function createTaskStore(
  storage: StorageLike,
  options: TaskStoreOptions = {},
) {
  const now = options.now ?? (() => Date.now());
  const createId = options.createId ?? defaultId;

  let tasks: Task[] = parseTasks(storage.getItem(TASKS_STORAGE_KEY));
  const listeners = new Set<TaskListener>();

  function persist(): void {
    try {
      storage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      /* Keep the in-memory state usable even if persistence is blocked. */
    }
  }

  function emit(): void {
    for (const listener of listeners) listener(tasks);
  }

  function commit(next: Task[]): void {
    tasks = next;
    persist();
    emit();
  }

  return {
    get snapshot(): readonly Task[] {
      return tasks;
    },

    add(title: string): Task | null {
      const trimmed = title.trim().slice(0, MAX_TASK_TITLE_LENGTH);
      if (!trimmed) return null;

      const task: Task = {
        id: createId(),
        title: trimmed,
        done: false,
        createdAt: now(),
      };
      commit([task, ...tasks]);
      return task;
    },

    toggle(id: string): void {
      if (!tasks.some((task) => task.id === id)) return;
      commit(
        tasks.map((task) =>
          task.id === id ? { ...task, done: !task.done } : task,
        ),
      );
    },

    remove(id: string): void {
      if (!tasks.some((task) => task.id === id)) return;
      commit(tasks.filter((task) => task.id !== id));
    },

    clearCompleted(): void {
      if (!tasks.some((task) => task.done)) return;
      commit(tasks.filter((task) => !task.done));
    },

    clear(): void {
      if (tasks.length === 0) return;
      commit([]);
    },

    subscribe(listener: TaskListener): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type TaskStore = ReturnType<typeof createTaskStore>;

/** A storage fallback for private modes or sandboxed contexts. */
export function createMemoryStorage(): StorageLike {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}
