// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createMemoryHistory} from 'history';
import React from 'react';

import {renderWithContext, screen} from 'tests/react_testing_utils';

import TeamSidebar from './index';

jest.mock('./team_sidebar', () => ({
    __esModule: true,
    default: ({pathname}: {pathname: string}) => <div data-testid='team-sidebar'>{pathname}</div>,
}));

describe('components/team_sidebar/index', () => {
    test('should pass the current pathname', () => {
        renderWithContext(
            <TeamSidebar/>,
            {},
            {history: createMemoryHistory({initialEntries: ['/team/channels/town-square']})},
        );

        expect(screen.getByTestId('team-sidebar')).toHaveTextContent('/team/channels/town-square');
    });
});
