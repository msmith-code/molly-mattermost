import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';

import {MattermostApiError, MattermostClient, normalizeServerUrl} from '../api/client';
import type {UserProfile, WebSocketConnectionStatus} from '../api/types';
import {MattermostWebSocketClient} from '../api/websocket';
import {defaultActiveTeamStorage} from '../store/activeTeamStorage';
import {defaultSessionStorage} from './sessionStorage';
import type {SessionStorage} from './sessionStorage';

export type AuthStatus = 'restoring' | 'unauthenticated' | 'authenticated';

export type LoginCredentials = {
    serverUrl: string;
    loginId: string;
    password: string;
    mfaToken?: string;
};

export type AuthContextValue = {
    status: AuthStatus;
    user: UserProfile | null;
    serverUrl: string;
    token: string;
    connectionStatus: WebSocketConnectionStatus;
    client: MattermostClient;
    webSocket: MattermostWebSocketClient;
    login: (credentials: LoginCredentials) => Promise<void>;
    logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export type AuthProviderProps = {
    children: React.ReactNode;
    storage?: SessionStorage;
    client?: MattermostClient;
    webSocket?: MattermostWebSocketClient;
};

export function AuthProvider({
    children,
    storage = defaultSessionStorage,
    client: providedClient,
    webSocket: providedWebSocket,
}: AuthProviderProps): React.JSX.Element {
    const [client] = useState<MattermostClient>(() => providedClient ?? new MattermostClient());
    const [webSocket] = useState<MattermostWebSocketClient>(() => providedWebSocket ?? new MattermostWebSocketClient());

    const [status, setStatus] = useState<AuthStatus>('restoring');
    const [user, setUser] = useState<UserProfile | null>(null);
    const [serverUrl, setServerUrl] = useState<string>('');
    const [token, setToken] = useState<string>('');
    const [connectionStatus, setConnectionStatus] = useState<WebSocketConnectionStatus>(() => webSocket.getStatus());

    useEffect(() => {
        const unsubscribe = webSocket.onStatusChange((nextStatus) => {
            setConnectionStatus(nextStatus);
        });
        return () => {
            unsubscribe();
            webSocket.disconnect();
        };
    }, [webSocket]);

    useEffect(() => {
        let cancelled = false;

        async function restoreSession() {
            try {
                const stored = await storage.loadSession();
                if (cancelled) {
                    return;
                }

                if (!stored) {
                    setStatus('unauthenticated');
                    return;
                }

                const normalizedUrl = normalizeServerUrl(stored.serverUrl);
                client.setServerUrl(normalizedUrl);
                client.setToken(stored.token);
                setServerUrl(normalizedUrl);

                const profile = await client.getMe();
                if (cancelled) {
                    return;
                }

                setUser(profile);
                setToken(stored.token);
                setStatus('authenticated');
                webSocket.connect(normalizedUrl, stored.token);
            } catch (err) {
                if (cancelled) {
                    return;
                }

                if (err instanceof MattermostApiError && err.isUnauthorized) {
                    await storage.clearSession();
                    await defaultActiveTeamStorage.clearActiveTeamId();
                }

                client.clearSession();
                setUser(null);
                setToken('');
                setStatus('unauthenticated');
            }
        }

        void restoreSession();

        return () => {
            cancelled = true;
        };
    }, [client, storage, webSocket]);

    const login = useCallback(async ({serverUrl: rawServerUrl, loginId, password, mfaToken}: LoginCredentials) => {
        const normalizedUrl = normalizeServerUrl(rawServerUrl);

        client.setServerUrl(normalizedUrl);
        client.clearSession();

        const {user: profile, token: sessionToken} = await client.login(loginId, password, mfaToken);
        await storage.saveSession({serverUrl: normalizedUrl, token: sessionToken});

        setServerUrl(normalizedUrl);
        setToken(sessionToken);
        setUser(profile);
        setStatus('authenticated');
        webSocket.connect(normalizedUrl, sessionToken);
    }, [client, storage, webSocket]);

    const logout = useCallback(async () => {
        webSocket.disconnect();

        try {
            if (client.getServerUrl() && client.getToken()) {
                await client.logout();
            }
        } catch {
            // Even if server logout fails (e.g., offline or expired token), clear local session.
        } finally {
            client.clearSession();
            await storage.clearSession();
            await defaultActiveTeamStorage.clearActiveTeamId();
            setUser(null);
            setToken('');
            setStatus('unauthenticated');
        }
    }, [client, storage, webSocket]);

    const value = useMemo<AuthContextValue>(() => ({
        status,
        user,
        serverUrl,
        token,
        connectionStatus,
        client,
        webSocket,
        login,
        logout,
    }), [status, user, serverUrl, token, connectionStatus, client, webSocket, login, logout]);

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth(): AuthContextValue {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider.');
    }
    return context;
}
