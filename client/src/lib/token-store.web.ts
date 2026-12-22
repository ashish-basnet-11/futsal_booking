// On the web the login lives in an httpOnly cookie. The browser handles it, and scripts
// can't read it, so there is nothing to store here.
export const loadToken = async (): Promise<string | null> => null;
export const saveToken = async (_token: string) => {};
export const clearToken = async () => {};
