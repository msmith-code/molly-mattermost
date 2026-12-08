import {fireEvent, render, waitFor} from '@testing-library/react-native';
import React from 'react';
import {Pressable, Text, View} from 'react-native';

import {MattermostApiError, MattermostClient} from '../../api/client';
import type {UserProfile} from '../../api/types';
import {MattermostWebSocketClient} from '../../api/websocket';
import {defaultActiveTeamStorage} from '../../store/activeTeamStorage';
import {AuthProvider, useAuth} from '../AuthContext';
import type {SessionStorage, StoredSession} from '../sessionStorage';

const mockUser: UserProfile = {
    id: 'user-1',
    create_at: 1,
    update_at: 1,
    delete_at: 0,
    username: 'jdoe',
    email: 'jdoe@example.com',
    nickname: 'Jane',
    first_name: 'Jane',
    last_name: 'Doe',
    position: 'Engineer',
    roles: 'system_user',
    locale: 'en',
};

function createMemoryStorage(initial: StoredSession | null = null): SessionStorage & {
    getCurrent: () => StoredSession | null;
} {
    let current = initial;
    return {
        loadSession: jest.fn(async () => current),
        saveSession: jest.fn(async (session: StoredSession) => {
            current = session;
        }),
        clearSession: jest.fn(async () => {
            current = null;
        }),
        getCurrent: () => current,
    };
}

function AuthConsumer(): React.JSX.Element {
    const {status, user, serverUrl, login, logout} = useAuth();
    return (
        <View>
            <Text testID="auth-status">{status}</Text>
            <Text testID="auth-user">{user?.username ?? 'none'}</Text>
            <Text testID="auth-server">{serverUrl}</Text>
            <Pressable
                testID="do-login"
                onPress={() => {
                    void login({
                        serverUrl: 'https://chat.example.com',
                        loginId: 'jdoe',
                        password: 'password123',
                    });
                }}
            >
                <Text>Login</Text>
            </Pressable>
            <Pressable
                testID="do-logout"
                onPress={() => {
                    void logout();
                }}
            >
                <Text>Logout</Text>
            </Pressable>
        </View>
    );
}

describe('AuthProvider', () => {
    it('restores a persisted session on launch and connects WebSocket', async () => {
        const storage = createMemoryStorage({
            serverUrl: 'https://chat.example.com',
            token: 'saved-token',
        });
        const client = new MattermostClient();
        jest.spyOn(client, 'getMe').mockResolvedValue(mockUser);

        const webSocket = new MattermostWebSocketClient();
        const connectSpy = jest.spyOn(webSocket, 'connect').mockImplementation(() => {});
        jest.spyOn(webSocket, 'disconnect').mockImplementation(() => {});

        const {getByTestId} = await render(
            <AuthProvider storage={storage} client={client} webSocket={webSocket}>
                <AuthConsumer />
            </AuthProvider>,
        );

        await waitFor(() => {
            expect(getByTestId('auth-status').props.children).toBe('authenticated');
        });

        expect(getByTestId('auth-user').props.children).toBe('jdoe');
        expect(getByTestId('auth-server').props.children).toBe('https://chat.example.com');
        expect(connectSpy).toHaveBeenCalledWith('https://chat.example.com', 'saved-token');
    });

    it('clears stored session when restore fails with 401 Unauthorized', async () => {
        const storage = createMemoryStorage({
            serverUrl: 'https://chat.example.com',
            token: 'expired-token',
        });
        const client = new MattermostClient();
        jest.spyOn(client, 'getMe').mockRejectedValue(
            new MattermostApiError('Invalid or expired session', 401),
        );

        const webSocket = new MattermostWebSocketClient();
        const connectSpy = jest.spyOn(webSocket, 'connect').mockImplementation(() => {});

        const {getByTestId} = await render(
            <AuthProvider storage={storage} client={client} webSocket={webSocket}>
                <AuthConsumer />
            </AuthProvider>,
        );

        await waitFor(() => {
            expect(getByTestId('auth-status').props.children).toBe('unauthenticated');
        });

        expect(storage.clearSession).toHaveBeenCalledTimes(1);
        expect(storage.getCurrent()).toBeNull();
        expect(connectSpy).not.toHaveBeenCalled();
    });

    it('logs in, persists session, and clears session on logout', async () => {
        const storage = createMemoryStorage(null);
        const client = new MattermostClient();
        jest.spyOn(client, 'login').mockResolvedValue({
            user: mockUser,
            token: 'fresh-token',
        });
        const logoutSpy = jest.spyOn(client, 'logout').mockResolvedValue({status: 'OK'});

        const webSocket = new MattermostWebSocketClient();
        const connectSpy = jest.spyOn(webSocket, 'connect').mockImplementation(() => {});
        const disconnectSpy = jest.spyOn(webSocket, 'disconnect').mockImplementation(() => {});

        const {getByTestId} = await render(
            <AuthProvider storage={storage} client={client} webSocket={webSocket}>
                <AuthConsumer />
            </AuthProvider>,
        );

        await waitFor(() => {
            expect(getByTestId('auth-status').props.children).toBe('unauthenticated');
        });

        fireEvent.press(getByTestId('do-login'));

        await waitFor(() => {
            expect(getByTestId('auth-status').props.children).toBe('authenticated');
        });

        expect(storage.getCurrent()).toEqual({
            serverUrl: 'https://chat.example.com',
            token: 'fresh-token',
        });
        expect(connectSpy).toHaveBeenCalledWith('https://chat.example.com', 'fresh-token');

        const clearActiveTeamSpy = jest.spyOn(defaultActiveTeamStorage, 'clearActiveTeamId');

        fireEvent.press(getByTestId('do-logout'));

        await waitFor(() => {
            expect(getByTestId('auth-status').props.children).toBe('unauthenticated');
        });

        expect(disconnectSpy).toHaveBeenCalled();
        expect(storage.getCurrent()).toBeNull();
        expect(clearActiveTeamSpy).toHaveBeenCalledTimes(1);
        expect(logoutSpy).toHaveBeenCalledTimes(0); // client.token was not set by mocked login
        clearActiveTeamSpy.mockRestore();
    });
});
