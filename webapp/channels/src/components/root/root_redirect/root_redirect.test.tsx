// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createMemoryHistory} from 'history';
import React from 'react';

import {getFirstAdminSetupComplete as getFirstAdminSetupCompleteAction} from 'mattermost-redux/actions/general';

import * as GlobalActions from 'actions/global_actions';

import {renderWithContext, waitFor} from 'tests/react_testing_utils';

import RootRedirect from './root_redirect';
import type {Props} from './root_redirect';

jest.mock('actions/global_actions', () => ({
    redirectUserToDefaultTeam: jest.fn(),
}));

jest.mock('mattermost-redux/actions/general', () => ({
    getFirstAdminSetupComplete: jest.fn(() =>
        Promise.resolve({
            data: true,
        }),
    ),
}));

describe('components/RootRedirect', () => {
    const baseProps: Props = {
        currentUserId: '',
        isElegibleForFirstAdmingOnboarding: false,
        isFirstAdmin: false,
        areThereTeams: false,
        actions: {
            getFirstAdminSetupComplete: getFirstAdminSetupCompleteAction as jest.Mock,
        },
    };

    const defaultProps = baseProps;

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('should redirect to /login when currentUserId is empty', () => {
        const history = createMemoryHistory({initialEntries: ['/?extra=expired']});

        renderWithContext(<RootRedirect {...defaultProps}/>, {}, {history});

        expect(history.location.pathname).toBe('/login');
        expect(history.location.search).toBe('?extra=expired');
        expect(history.length).toBe(1);
    });

    test('should call GlobalActions.redirectUserToDefaultTeam when user is logged in and not eligible for first admin onboarding', () => {
        const props = {
            ...defaultProps,
            currentUserId: 'test-user-id',
            isElegibleForFirstAdmingOnboarding: false,
        };

        renderWithContext(<RootRedirect {...props}/>);

        expect(GlobalActions.redirectUserToDefaultTeam).toHaveBeenCalledTimes(1);
    });

    test('should redirect to preparing-workspace when eligible for first admin onboarding and no teams created', async () => {
        const history = createMemoryHistory({initialEntries: ['/']});

        const props = {
            currentUserId: 'test-user-id',
            isElegibleForFirstAdmingOnboarding: true,
            isFirstAdmin: true,
            areThereTeams: false,
            actions: {
                getFirstAdminSetupComplete: jest.fn().mockResolvedValue({data: false}),
            },
        };

        renderWithContext(<RootRedirect {...props}/>, {}, {history});

        expect(props.actions.getFirstAdminSetupComplete).toHaveBeenCalledTimes(1);

        await waitFor(() => {
            expect(history.location.pathname).toBe('/preparing-workspace');
        });
    });

    test('should NOT redirect to preparing-workspace when there are teams created, even if system value for first admin onboarding complete is false', async () => {
        const history = createMemoryHistory({initialEntries: ['/']});

        const props = {
            ...defaultProps,
            currentUserId: 'test-user-id',
            isElegibleForFirstAdmingOnboarding: true,
            isFirstAdmin: true,
            areThereTeams: true,
            actions: {
                getFirstAdminSetupComplete: jest.fn().mockResolvedValue({data: false}),
            },
        };

        renderWithContext(<RootRedirect {...props}/>, {}, {history});

        expect(props.actions.getFirstAdminSetupComplete).toHaveBeenCalledTimes(1);

        await waitFor(() => {
            expect(GlobalActions.redirectUserToDefaultTeam).toHaveBeenCalledTimes(1);
        });
    });

    test('should redirect to default team when first admin setup is complete', async () => {
        const props = {
            ...defaultProps,
            currentUserId: 'test-user-id',
            isElegibleForFirstAdmingOnboarding: true,
            isFirstAdmin: true,
            areThereTeams: false,
            actions: {
                getFirstAdminSetupComplete: jest.fn().mockResolvedValue({data: true}),
            },
        };

        renderWithContext(<RootRedirect {...props}/>);

        expect(props.actions.getFirstAdminSetupComplete).toHaveBeenCalledTimes(1);

        await waitFor(() => {
            expect(GlobalActions.redirectUserToDefaultTeam).toHaveBeenCalledTimes(1);
        });
    });

    test('should redirect to default team when not first admin or teams exist', async () => {
        const props = {
            ...defaultProps,
            currentUserId: 'test-user-id',
            isElegibleForFirstAdmingOnboarding: true,
            isFirstAdmin: false,
            areThereTeams: true,
            actions: {
                getFirstAdminSetupComplete: jest.fn().mockResolvedValue({data: false}),
            },
        };

        renderWithContext(<RootRedirect {...props}/>);

        expect(props.actions.getFirstAdminSetupComplete).toHaveBeenCalledTimes(1);

        await waitFor(() => {
            expect(GlobalActions.redirectUserToDefaultTeam).toHaveBeenCalledTimes(1);
        });
    });
});
