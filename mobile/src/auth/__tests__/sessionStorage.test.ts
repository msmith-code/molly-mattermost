import {createSessionStorage} from '../sessionStorage';

describe('createSessionStorage', () => {
    it('saves, loads, and clears sessions using SecureStore when available', async () => {
        const backing = new Map<string, string>();
        const mockSecureStore = {
            isAvailableAsync: jest.fn().mockResolvedValue(true),
            getItemAsync: jest.fn(async (key: string) => backing.get(key) ?? null),
            setItemAsync: jest.fn(async (key: string, value: string) => {
                backing.set(key, value);
            }),
            deleteItemAsync: jest.fn(async (key: string) => {
                backing.delete(key);
            }),
        };

        const storage = createSessionStorage(mockSecureStore);

        expect(await storage.loadSession()).toBeNull();

        await storage.saveSession({
            serverUrl: 'https://chat.example.com',
            token: 'secret-token',
        });
        expect(mockSecureStore.setItemAsync).toHaveBeenCalledTimes(1);

        expect(await storage.loadSession()).toEqual({
            serverUrl: 'https://chat.example.com',
            token: 'secret-token',
        });

        await storage.clearSession();
        expect(mockSecureStore.deleteItemAsync).toHaveBeenCalledTimes(1);
        expect(await storage.loadSession()).toBeNull();
    });

    it('falls back safely when SecureStore is unavailable', async () => {
        const mockSecureStore = {
            isAvailableAsync: jest.fn().mockResolvedValue(false),
            getItemAsync: jest.fn(),
            setItemAsync: jest.fn(),
            deleteItemAsync: jest.fn(),
        };

        const storage = createSessionStorage(mockSecureStore);

        await storage.saveSession({
            serverUrl: 'https://fallback.example.com',
            token: 'fallback-token',
        });

        expect(mockSecureStore.setItemAsync).not.toHaveBeenCalled();
        expect(await storage.loadSession()).toEqual({
            serverUrl: 'https://fallback.example.com',
            token: 'fallback-token',
        });

        await storage.clearSession();
        expect(await storage.loadSession()).toBeNull();
    });

    it('returns null for malformed persisted JSON', async () => {
        const mockSecureStore = {
            isAvailableAsync: jest.fn().mockResolvedValue(true),
            getItemAsync: jest.fn().mockResolvedValue('{not valid json'),
            setItemAsync: jest.fn(),
            deleteItemAsync: jest.fn(),
        };

        const storage = createSessionStorage(mockSecureStore);
        expect(await storage.loadSession()).toBeNull();
    });
});
