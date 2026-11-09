// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createMemoryHistory} from 'history';
import React from 'react';

import {renderWithContext, screen} from 'tests/react_testing_utils';

import {CreateTeam} from './create_team';

describe('component/create_team', () => {
    const baseProps = {
        currentChannel: {},
        currentTeam: {},
        customDescriptionText: '',
        siteName: '',
        isCloud: false,
        isFreeTrial: false,
        usageDeltas: {
            teams: {
                active: -1,
            },
        },
        intl: {formatMessage: jest.fn()},
    } as any;

    function renderAt(path: string, props = baseProps) {
        const history = createMemoryHistory({initialEntries: [path]});
        const result = renderWithContext(
            <CreateTeam
                {...props}
                history={history}
            />,
            {},
            {history},
        );

        return {...result, history};
    }

    test('should match snapshot default', () => {
        const {container} = renderAt('/create_team/display_name');

        expect(container).toMatchSnapshot();
    });

    test('should show title and message when cloud and team limit reached', () => {
        const props = {
            ...baseProps,
            isCloud: true,
            isFreeTrial: false,
            usageDeltas: {
                teams: {
                    active: 0,
                },
            },
        };

        renderAt('/create_team', props);

        expect(screen.getByText('Professional feature')).toBeInTheDocument();
        expect(screen.getByText('Your workspace plan has reached the limit on the number of teams. Create unlimited teams with a free 30-day trial. Contact your System Administrator.')).toBeInTheDocument();
    });

    test('should render display_name step at /create_team/display_name', () => {
        const {history} = renderAt('/create_team/display_name');

        expect(history.location.pathname).toBe('/create_team/display_name');
        expect(screen.getByText('Team Name')).toBeInTheDocument();
    });

    test('should replace unknown create_team paths with display_name', () => {
        const {history} = renderAt('/create_team');

        expect(history.location.pathname).toBe('/create_team/display_name');
        expect(history.length).toBe(1);
        expect(history.action).toBe('REPLACE');
        expect(screen.getByText('Team Name')).toBeInTheDocument();
    });

    test('should not render team_url route when UseAnonymousURLs is true', () => {
        const props = {
            ...baseProps,
            useAnonymousURLs: true,
        };

        const {history} = renderAt('/create_team/team_url', props);

        // With UseAnonymousURLs=true the team_url route is not registered,
        // so navigating to it should redirect to display_name
        expect(history.location.pathname).toBe('/create_team/display_name');
        expect(history.length).toBe(1);
    });

    test('should render team_url route when UseAnonymousURLs is false', () => {
        const props = {
            ...baseProps,
            useAnonymousURLs: false,
        };

        const {history} = renderAt('/create_team/team_url', props);

        // With UseAnonymousURLs=false the team_url route is available
        expect(history.location.pathname).toBe('/create_team/team_url');
    });
});
