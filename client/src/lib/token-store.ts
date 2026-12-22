import * as SecureStore from 'expo-secure-store';

// Phones keep the login token in the device's encrypted storage.
// The web version is token-store.web.ts, and Expo picks the right file by itself.
const KEY = 'session-token';

export const loadToken = () => SecureStore.getItemAsync(KEY);
export const saveToken = (token: string) => SecureStore.setItemAsync(KEY, token);
export const clearToken = () => SecureStore.deleteItemAsync(KEY);
