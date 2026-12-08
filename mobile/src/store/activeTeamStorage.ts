import * as SecureStore from 'expo-secure-store';

export type ActiveTeamStorage = {
    loadActiveTeamId: () => Promise<string | null>;
    saveActiveTeamId: (teamId: string) => Promise<void>;
    clearActiveTeamId: () => Promise<void>;
};

const STORAGE_KEY = 'mattermost_mobile_active_team_v1';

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

export function createActiveTeamStorage(store: SecureStoreLike = SecureStore): ActiveTeamStorage {
    return {
        async loadActiveTeamId(): Promise<string | null> {
            try {
                if (await isSecureStoreAvailable(store)) {
                    return (await store.getItemAsync(STORAGE_KEY)) || null;
                }
                const webStorage = getWebStorage();
                if (webStorage) {
                    return webStorage.getItem(STORAGE_KEY) || null;
                }
                return memoryStore.get(STORAGE_KEY) ?? null;
            } catch {
                return null;
            }
        },

        async saveActiveTeamId(teamId: string): Promise<void> {
            if (await isSecureStoreAvailable(store)) {
                await store.setItemAsync(STORAGE_KEY, teamId);
                return;
            }
            const webStorage = getWebStorage();
            if (webStorage) {
                webStorage.setItem(STORAGE_KEY, teamId);
                return;
            }
            memoryStore.set(STORAGE_KEY, teamId);
        },

        async clearActiveTeamId(): Promise<void> {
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
        },
    };
}

export const defaultActiveTeamStorage: ActiveTeamStorage = createActiveTeamStorage();
