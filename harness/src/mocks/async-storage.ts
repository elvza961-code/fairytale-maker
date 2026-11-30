/**
 * In-memory stand-in for @react-native-async-storage/async-storage (aliased in vitest.config.ts).
 * The map lives on globalThis so it survives vi.resetModules(), which tests use to simulate an app restart.
 */
const g = globalThis as { __fmAsyncStore?: Map<string, string> };
export const store: Map<string, string> = (g.__fmAsyncStore ??= new Map());
const AsyncStorage = {
  getItem: async (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: async (k: string, v: string) => void store.set(k, v),
  removeItem: async (k: string) => void store.delete(k),
  clear: async () => store.clear(),
};
export default AsyncStorage;
