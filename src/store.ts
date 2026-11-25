export interface ReadableStore<T> {
  getSnapshot(): T;
  subscribe(listener: () => void): () => void;
  select<S>(selector: (state: T) => S, isEqual?: (a: S, b: S) => boolean): ReadableStore<S>;
}

export function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const store: ReadableStore<T> = {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    select<S>(selector: (state: T) => S, isEqual = Object.is): ReadableStore<S> {
      let selected = selector(value);
      const read = () => {
        const next = selector(value);
        if (!isEqual(selected, next)) selected = next;
        return selected;
      };
      return {
        getSnapshot: read,
        subscribe(listener) {
          let previous = read();
          return store.subscribe(() => {
            const next = read();
            if (!isEqual(previous, next)) {
              previous = next;
              listener();
            }
          });
        },
        select: (next, equal) => selectStore(next, equal),
      };
      function selectStore<U>(next: (state: S) => U, equal?: (a: U, b: U) => boolean) {
        return store.select((state) => next(selector(state)), equal);
      }
    },
  };
  return {
    ...store,
    set(next: T) {
      if (!Object.is(value, next)) {
        value = next;
        listeners.forEach((listener) => listener());
      }
    },
    clear() {
      listeners.clear();
    },
  };
}
