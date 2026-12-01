/** expo-secure-store stand-in: an in-memory "keychain" the tests can inspect. */
export const secure = new Map<string, string>();
export async function setItemAsync(k: string, v: string) { secure.set(k, v); }
export async function getItemAsync(k: string) { return secure.get(k) ?? null; }
export async function deleteItemAsync(k: string) { secure.delete(k); }
export async function isAvailableAsync() { return true; }
export default { setItemAsync, getItemAsync, deleteItemAsync, isAvailableAsync };
