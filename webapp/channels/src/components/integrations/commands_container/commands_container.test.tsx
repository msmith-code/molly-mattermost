// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createMemoryHistory} from 'history';
import React from 'react';

import {renderWithContext, screen, waitFor} from 'tests/react_testing_utils';
import {TestHelper} from 'utils/test_helper';

import CommandsContainer from './commands_container';

type MockChildProps = {
    team?: {name: string};
    loading: boolean;
    location: {search: string};
};

function mockChild(testId: string) {
    return {
        __esModule: true,
        default: ({team, loading, location}: MockChildProps) => (
            <div
                data-testid={testId}
                data-props={`${team?.name}|${loading}|${location.search}`}
            />
        ),
    };
}

jest.mock('components/integrations/installed_commands', () => mockChild('installed_commands'));
jest.mock('components/integrations/add_command', () => mockChild('add_command'));
jest.mock('components/integrations/edit_command', () => mockChild('edit_command'));
jest.mock('components/integrations/confirm_integration', () => mockChild('confirm_integration'));

describe('components/integrations/CommandsContainer', () => {
    const team = TestHelper.getTeamMock({id: 'team_id', name: 'test-team'});
    const baseUrl = '/test-team/integrations/commands';
    const childTestIds = ['installed_commands', 'add_command', 'edit_command', 'confirm_integration'];

    function renderAt(path: string, matchUrl = baseUrl) {
        const history = createMemoryHistory({initialEntries: [path]});
        const loadCommandsAndProfilesForTeam = jest.fn().mockResolvedValue({data: true});
        const props = {
            team,
            commands: [],
            match: {url: matchUrl},
            location: {search: history.location.search},
            enableCommands: true,
            actions: {
                loadCommandsAndProfilesForTeam,
            },
        };

        renderWithContext(<CommandsContainer {...props}/>, {}, {history});

        return {history, loadCommandsAndProfilesForTeam};
    }

    test.each([
        ['installed', 'installed_commands'],
        ['add', 'add_command'],
        ['edit', 'edit_command'],
        ['confirm', 'confirm_integration'],
    ])('should render only the matching child at /commands/%s', async (subpath, testId) => {
        renderAt(`${baseUrl}/${subpath}`);

        expect(screen.getByTestId(testId)).toBeInTheDocument();
        for (const otherId of childTestIds.filter((id) => id !== testId)) {
            expect(screen.queryByTestId(otherId)).not.toBeInTheDocument();
        }

        await waitFor(() => {
            expect(screen.getByTestId(testId)).toHaveAttribute('data-props', 'test-team|false|');
        });
    });

    test.each([
        ['edit?id=command_id', 'edit_command', '?id=command_id'],
        ['confirm?type=commands&id=command_id', 'confirm_integration', '?type=commands&id=command_id'],
    ])('should forward location search to the child at /commands/%s', async (subpath, testId, search) => {
        renderAt(`${baseUrl}/${subpath}`);

        await waitFor(() => {
            expect(screen.getByTestId(testId)).toHaveAttribute('data-props', `test-team|false|${search}`);
        });
    });

    test('should load commands for the team on mount', async () => {
        const {loadCommandsAndProfilesForTeam} = renderAt(`${baseUrl}/installed`);

        expect(loadCommandsAndProfilesForTeam).toHaveBeenCalledWith(team.id);
        await waitFor(() => {
            expect(screen.getByTestId('installed_commands')).toHaveAttribute('data-props', 'test-team|false|');
        });
    });

    test('should replace the base url with installed', async () => {
        const {history} = renderAt(baseUrl);

        expect(history.location.pathname).toBe(`${baseUrl}/installed`);
        expect(history.length).toBe(1);
        expect(history.action).toBe('REPLACE');
        expect(screen.getByTestId('installed_commands')).toBeInTheDocument();
        await waitFor(() => {
            expect(screen.getByTestId('installed_commands')).toHaveAttribute('data-props', 'test-team|false|');
        });
    });

    test('should handle a trailing slash on the matched url', async () => {
        const {history} = renderAt(`${baseUrl}/`, `${baseUrl}/`);

        expect(history.location.pathname).toBe(`${baseUrl}/installed`);
        expect(history.length).toBe(1);
        await waitFor(() => {
            expect(screen.getByTestId('installed_commands')).toHaveAttribute('data-props', 'test-team|false|');
        });
    });

    test('should render nothing for an unknown subpath', () => {
        const {history} = renderAt(`${baseUrl}/unknown`);

        expect(history.location.pathname).toBe(`${baseUrl}/unknown`);
        for (const testId of childTestIds) {
            expect(screen.queryByTestId(testId)).not.toBeInTheDocument();
        }
    });
});
