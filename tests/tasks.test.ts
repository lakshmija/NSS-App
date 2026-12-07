import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createTaskStore,
  MAX_TASK_TITLE_LENGTH,
  parseTasks,
  TASKS_STORAGE_KEY,
  type StorageLike,
} from '../src/lib/tasks';

function createStorage(initial: Record<string, string> = {}): StorageLike & {
  values: Map<string, string>;
} {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe('task store', () => {
  let storage: ReturnType<typeof createStorage>;

  beforeEach(() => {
    storage = createStorage();
  });

  it('adds, persists and trims tasks', () => {
    const store = createTaskStore(storage, {
      now: () => 1000,
      createId: () => 'task-1',
    });

    const task = store.add('  Ship the scaffold  ');

    expect(task).toEqual({
      id: 'task-1',
      title: 'Ship the scaffold',
      done: false,
      createdAt: 1000,
    });
    expect(store.snapshot).toHaveLength(1);
    expect(storage.values.get(TASKS_STORAGE_KEY)).toContain('Ship the scaffold');
  });

  it('rejects empty titles and caps very long ones', () => {
    const store = createTaskStore(storage, { createId: () => 'id' });

    expect(store.add('   ')).toBeNull();
    expect(store.snapshot).toHaveLength(0);

    store.add('x'.repeat(MAX_TASK_TITLE_LENGTH + 50));
    expect(store.snapshot[0]?.title).toHaveLength(MAX_TASK_TITLE_LENGTH);
  });

  it('toggles, removes and clears completed tasks', () => {
    let id = 0;
    const store = createTaskStore(storage, {
      createId: () => `task-${++id}`,
      now: () => id * 10,
    });

    store.add('one');
    store.add('two');
    store.add('three');

    store.toggle('task-2');
    expect(store.snapshot.find((task) => task.id === 'task-2')?.done).toBe(true);

    store.clearCompleted();
    expect(store.snapshot.map((task) => task.title)).toEqual(['three', 'one']);

    store.remove('task-1');
    expect(store.snapshot.map((task) => task.title)).toEqual(['three']);

    store.clear();
    expect(store.snapshot).toHaveLength(0);
  });

  it('notifies subscribers and stops after unsubscribe', () => {
    const store = createTaskStore(storage, { createId: () => 'id' });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.add('hello');
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    store.add('world');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('restores valid tasks and ignores corrupt data', () => {
    expect(parseTasks('not-json')).toEqual([]);
    expect(parseTasks(JSON.stringify({ nope: true }))).toEqual([]);

    const restored = createTaskStore(
      createStorage({
        [TASKS_STORAGE_KEY]: JSON.stringify([
          { id: 'a', title: 'kept', done: true, createdAt: 1 },
          { id: 'b', title: 42, done: false, createdAt: 2 },
        ]),
      }),
    );
    expect(restored.snapshot).toHaveLength(1);
    expect(restored.snapshot[0]?.title).toBe('kept');
  });

  it('survives storage that refuses writes', () => {
    const failing: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota exceeded');
      },
    };
    const store = createTaskStore(failing, { createId: () => 'x' });
    expect(() => store.add('still works in memory')).not.toThrow();
    expect(store.snapshot).toHaveLength(1);
  });
});
