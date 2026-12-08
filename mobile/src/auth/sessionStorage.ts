import * as SecureStore from 'expo-secure-store';

export type StoredSession = {
    serverUrl: string;
    token: string;
};

export type SessionStorage = {
    loadSession: () => Promise<StoredSession | null>;
    saveSession: (session: StoredSession) => Promise<void>;
    clearSession: () => Promise<void>;
};

const STORAGE_KEY = 'mattermost_mobile_session_v1';

const memoryStore = new Map<string, string>();

type SecureStoreLike = Pick<
    typeof SecureStore,
    'isAvailableAsync' | 'getItemAsync' | 'setItemAsync' | 'deleteItemAsync'
>;

async function isSecureStoreAvailable(store: SecureStoreLike): Promise<boolean> {
    try {
        if (typeof store.isAvailableAsync !== 'function') {
            return false;
        }
        return await store.isAvailableAsync();
    } catch {
        return false;
    }
}

function getWebStorage(): Storage | null {
    try {
        if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
            return globalThis.localStorage;
        }
    } catch {
        // Ignore restricted storage access.
    }
    return null;
}

export function createSessionStorage(store: SecureStoreLike = SecureStore): SessionStorage {
    async function readRaw(): Promise<string | null> {
        if (await isSecureStoreAvailable(store)) {
            return store.getItemAsync(STORAGE_KEY);
        }

        const webStorage = getWebStorage();
        if (webStorage) {
            return webStorage.getItem(STORAGE_KEY);
        }

        return memoryStore.get(STORAGE_KEY) ?? null;
    }

    async function writeRaw(value: string): Promise<void> {
        if (await isSecureStoreAvailable(store)) {
            await store.setItemAsync(STORAGE_KEY, value);
            return;
        }

        const webStorage = getWebStorage();
        if (webStorage) {
            webStorage.setItem(STORAGE_KEY, value);
            return;
        }

        memoryStore.set(STORAGE_KEY, value);
    }

    async function deleteRaw(): Promise<void> {
        if (await isSecureStoreAvailable(store)) {
            await store.deleteItemAsync(STORAGE_KEY);
            return;
        }

        const webStorage = getWebStorage();
        if (webStorage) {
            webStorage.removeItem(STORAGE_KEY);
            return;
        }

        memoryStore.delete(STORAGE_KEY);
    }

    return {
        async loadSession(): Promise<StoredSession | null> {
            try {
                const raw = await readRaw();
                if (!raw) {
                    return null;
                }
                const parsed = JSON.parse(raw) as Partial<StoredSession>;
                if (typeof parsed.serverUrl === 'string' && typeof parsed.token === 'string' && parsed.serverUrl && parsed.token) {
                    return {
                        serverUrl: parsed.serverUrl,
                        token: parsed.token,
                    };
                }
                return null;
            } catch {
                return null;
            }
        },

        async saveSession(session: StoredSession): Promise<void> {
            await writeRaw(JSON.stringify(session));
        },

        async clearSession(): Promise<void> {
            await deleteRaw();
        },
    };
}

export const defaultSessionStorage: SessionStorage = createSessionStorage();
