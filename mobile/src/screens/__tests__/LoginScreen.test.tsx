import {fireEvent, render, waitFor} from '@testing-library/react-native';
import React from 'react';
import {SafeAreaProvider} from 'react-native-safe-area-context';

import {MattermostApiError, MattermostClient} from '../../api/client';
import type {UserProfile} from '../../api/types';
import {MattermostWebSocketClient} from '../../api/websocket';
import {AuthProvider} from '../../auth/AuthContext';
import type {SessionStorage} from '../../auth/sessionStorage';
import {LoginScreen} from '../LoginScreen';

const emptyStorage: SessionStorage = {
    loadSession: async () => null,
    saveSession: async () => {},
    clearSession: async () => {},
};

const initialMetrics = {
    frame: {x: 0, y: 0, width: 390, height: 844},
    insets: {top: 44, left: 0, right: 0, bottom: 34},
};

async function renderLogin(client: MattermostClient) {
    const webSocket = new MattermostWebSocketClient();
    jest.spyOn(webSocket, 'connect').mockImplementation(() => {});
    jest.spyOn(webSocket, 'disconnect').mockImplementation(() => {});

    return render(
        <SafeAreaProvider initialMetrics={initialMetrics}>
            <AuthProvider storage={emptyStorage} client={client} webSocket={webSocket}>
                <LoginScreen />
            </AuthProvider>
        </SafeAreaProvider>,
    );
}

describe('LoginScreen', () => {
    it('shows inline validation errors when fields are empty', async () => {
        const client = new MattermostClient();
        const {getByTestId} = await renderLogin(client);

        await fireEvent.press(getByTestId('sign-in-button'));

        await waitFor(() => {
            expect(getByTestId('server-url-error')).toBeTruthy();
            expect(getByTestId('login-id-error')).toBeTruthy();
            expect(getByTestId('password-error')).toBeTruthy();
        });
    });

    it('displays an error banner when authentication fails', async () => {
        const client = new MattermostClient();
        jest.spyOn(client, 'login').mockRejectedValue(
            new MattermostApiError('Invalid username or password.', 401),
        );

        const {getByTestId, findByTestId} = await renderLogin(client);

        await fireEvent.changeText(getByTestId('server-url-input'), 'chat.example.com');
        await fireEvent.changeText(getByTestId('login-id-input'), 'alice@example.com');
        await fireEvent.changeText(getByTestId('password-input'), 'wrong-password');
        await fireEvent.press(getByTestId('sign-in-button'));

        const banner = await findByTestId('login-error-banner');
        expect(banner).toBeTruthy();
        expect(banner.props.children.props.children).toBe('Invalid username or password.');
    });

    it('submits valid credentials and shows loading state while signing in', async () => {
        let resolveLogin!: (value: {user: UserProfile; token: string}) => void;
        const client = new MattermostClient();
        const loginSpy = jest.spyOn(client, 'login').mockImplementation(
            () => new Promise((resolve) => {
                resolveLogin = resolve;
            }),
        );

        const {getByTestId, queryByText} = await renderLogin(client);

        await fireEvent.changeText(getByTestId('server-url-input'), 'https://chat.example.com');
        await fireEvent.changeText(getByTestId('login-id-input'), 'alice');
        await fireEvent.changeText(getByTestId('password-input'), 'correct-horse');
        await fireEvent.press(getByTestId('sign-in-button'));

        await waitFor(() => {
            expect(queryByText('Signing in...')).toBeTruthy();
        });

        expect(loginSpy).toHaveBeenCalledWith('alice', 'correct-horse', undefined);

        resolveLogin({
            token: 'tok-123',
            user: {
                id: 'u1',
                create_at: 1,
                update_at: 1,
                delete_at: 0,
                username: 'alice',
                email: 'alice@example.com',
                nickname: '',
                first_name: 'Alice',
                last_name: '',
                position: '',
                roles: 'system_user',
                locale: 'en',
            },
        });

        await waitFor(() => {
            expect(queryByText('Sign In')).toBeTruthy();
        });
    });
});
