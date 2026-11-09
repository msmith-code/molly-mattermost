// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createMemoryHistory} from 'history';
import React from 'react';

import {renderWithContext, screen, userEvent} from 'tests/react_testing_utils';

import MFAController from './mfa_controller';

jest.mock('components/mfa/setup', () => ({
    __esModule: true,
    default: ({history}: {history: {push(path: string): void}}) => (
        <button
            data-testid='mfa-setup'
            onClick={() => history.push('/mfa/confirm')}
        />
    ),
}));

jest.mock('components/mfa/confirm', () => ({
    __esModule: true,
    default: () => <div data-testid='mfa-confirm'/>,
}));

describe('components/mfa/mfa_controller', () => {
    let root: HTMLDivElement;

    beforeAll(() => {
        root = document.createElement('div');
        root.id = 'root';
        document.body.appendChild(root);
    });

    afterAll(() => {
        root.remove();
    });

    function renderAt(path: string, enableMultifactorAuthentication = true) {
        const history = createMemoryHistory({initialEntries: [path]});
        const props = {
            history,
            mfa: true,
            enableMultifactorAuthentication,
            enforceMultifactorAuthentication: false,
        };

        renderWithContext(<MFAController {...props}/>, {}, {history});

        return history;
    }

    test('should render Setup at /mfa/setup', () => {
        renderAt('/mfa/setup');

        expect(screen.getByTestId('mfa-setup')).toBeInTheDocument();
        expect(screen.queryByTestId('mfa-confirm')).not.toBeInTheDocument();
    });

    test('should render Confirm at /mfa/confirm', () => {
        renderAt('/mfa/confirm');

        expect(screen.getByTestId('mfa-confirm')).toBeInTheDocument();
        expect(screen.queryByTestId('mfa-setup')).not.toBeInTheDocument();
    });

    test('should pass the shared history to Setup so it can advance to Confirm', async () => {
        const history = renderAt('/mfa/setup');

        await userEvent.click(screen.getByTestId('mfa-setup'));

        expect(history.location.pathname).toBe('/mfa/confirm');
        expect(screen.getByTestId('mfa-confirm')).toBeInTheDocument();
    });

    test('should redirect to / when MFA is disabled', () => {
        const history = renderAt('/mfa/setup', false);

        expect(history.location.pathname).toBe('/');
    });
});
