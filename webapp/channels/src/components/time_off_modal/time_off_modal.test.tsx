// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';

import type {UserProfile} from '@mattermost/types/users';
import type {DeepPartial} from '@mattermost/types/utilities';

import {Client4} from 'mattermost-redux/client';

import {fireEvent, renderWithContext, screen, userEvent, waitFor} from 'tests/react_testing_utils';
import {TestHelper} from 'utils/test_helper';

import type {GlobalState} from 'types/store';

import TimeOffModal from './time_off_modal';

const me = TestHelper.getUserMock({id: 'me0000000000000000000000me', username: 'myself'});
const bella = TestHelper.getUserMock({id: 'bella00000000000000000000b', username: 'bella', first_name: '', last_name: '', nickname: ''});
const botty = TestHelper.getUserMock({id: 'botty00000000000000000000b', username: 'botty', is_bot: true});
const gone = TestHelper.getUserMock({id: 'gone000000000000000000000g', username: 'gone', delete_at: 1700000000000});
const team = TestHelper.getTeamMock({id: 'team00000000000000000000tt'});

function stateWith(props: Record<string, string> = {}, extraProfiles: UserProfile[] = []): DeepPartial<GlobalState> {
    const profiles: Record<string, UserProfile> = {[me.id]: {...me, props}};
    for (const p of extraProfiles) {
        profiles[p.id] = p;
    }
    return {
        entities: {
            users: {currentUserId: me.id, profiles},
            teams: {currentTeamId: team.id, teams: {[team.id]: team}},
        },
    };
}

const PREFILLED = JSON.stringify({start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: bella.id, note: 'Family trip'});

// Returns the control labelled `label`, failing with an assertion (not a throw) when it is missing.
function field(label: string): HTMLInputElement {
    const el = screen.queryByLabelText(label);
    expect(el).not.toBeNull();
    return el as HTMLInputElement;
}

function button(name: string): HTMLButtonElement {
    const el = screen.queryByRole('button', {name});
    expect(el).not.toBeNull();
    return el as HTMLButtonElement;
}

function setDate(label: string, value: string) {
    const input = field(label);
    fireEvent.change(input, {target: {value}});
    fireEvent.blur(input);
}

describe('TimeOffModal', () => {
    let onExited: jest.Mock;

    beforeEach(() => {
        onExited = jest.fn();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('focus starts in the start date, and every control has a label', () => {
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith());

        expect(document.activeElement).toBe(field('Start date'));
        expect(field('Start date').type).toBe('date');
        expect(field('End date').type).toBe('date');
        expect(field('Backup (optional)').tagName).toBe('INPUT');
        expect(field('Note (optional)').tagName).toBe('INPUT');
        expect(button('Save')).toBeInTheDocument();
        expect(button('Cancel')).toBeInTheDocument();
    });

    test('an empty form disables Save without showing required errors until a date is touched', () => {
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith());

        expect(button('Save')).toBeDisabled();
        expect(screen.queryByText('Choose a start date.')).not.toBeInTheDocument();
        expect(screen.queryByText('Choose an end date.')).not.toBeInTheDocument();

        setDate('Start date', '2026-12-21');
        setDate('Start date', '');
        expect(field('Start date')).toHaveAccessibleDescription('Choose a start date.');
        expect(field('Start date')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.queryByText('Choose an end date.')).not.toBeInTheDocument();

        setDate('Start date', '2026-12-21');
        setDate('End date', '2026-12-28');
        expect(button('Save')).toBeEnabled();
        expect(screen.queryByText('Choose a start date.')).not.toBeInTheDocument();
    });

    test('opens pre-filled with the stored window when time off is set', () => {
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith({timeOff: PREFILLED}, [bella]));

        expect(field('Start date').value).toBe('2026-12-21');
        expect(field('End date').value).toBe('2026-12-28');
        expect(field('Note (optional)').value).toBe('Family trip');
        expect(screen.queryByText(/bella/)).toBeInTheDocument();
        expect(screen.queryByText('11/100')).toBeInTheDocument();
        expect(button('Save')).toBeEnabled();
    });

    test('an end date before the start date disables Save and is explained next to the end date', () => {
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith({timeOff: PREFILLED}, [bella]));
        expect(button('Save')).toBeEnabled();

        setDate('End date', '2026-12-20');

        expect(button('Save')).toBeDisabled();
        expect(field('End date')).toHaveAccessibleDescription('The end date can\'t be before the start date.');
        expect(field('End date')).toHaveAttribute('aria-invalid', 'true');
        expect(field('Start date')).not.toHaveAttribute('aria-invalid', 'true');
    });

    test('a window longer than 365 days disables Save and says why', () => {
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith());

        setDate('Start date', '2026-01-01');
        setDate('End date', '2026-12-31');
        expect(button('Save')).toBeEnabled();

        setDate('End date', '2027-01-01');
        expect(button('Save')).toBeDisabled();
        expect(field('End date')).toHaveAccessibleDescription('Time off can be at most 365 days.');
    });

    test('the note shows a code point counter and an error past 100 characters', async () => {
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith());
        setDate('Start date', '2026-12-21');
        setDate('End date', '2026-12-28');

        expect(screen.queryByText('0/100')).toBeInTheDocument();
        await userEvent.type(field('Note (optional)'), 'Hello');
        expect(screen.queryByText('5/100')).toBeInTheDocument();

        fireEvent.change(field('Note (optional)'), {target: {value: '😀'.repeat(100)}});
        expect(screen.queryByText('100/100')).toBeInTheDocument();
        expect(button('Save')).toBeEnabled();

        fireEvent.change(field('Note (optional)'), {target: {value: '😀'.repeat(101)}});
        expect(screen.queryByText('101/100')).toBeInTheDocument();
        expect(button('Save')).toBeDisabled();
        expect(field('Note (optional)')).toHaveAccessibleDescription(/The note can be at most 100 characters\./);
    });

    test('Save sends PUT /users/me/time_off with the form and closes the modal', async () => {
        const setUserTimeOff = jest.spyOn(Client4, 'setUserTimeOff').mockResolvedValue({start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: '', note: 'Family trip'});
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith());

        setDate('Start date', '2026-12-21');
        setDate('End date', '2026-12-28');
        await userEvent.type(field('Note (optional)'), 'Family trip');
        await userEvent.click(button('Save'));

        expect(setUserTimeOff).toHaveBeenCalledWith('me', {start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: '', note: 'Family trip'});
        await waitFor(() => expect(onExited).toHaveBeenCalled());
    });

    test('Save keeps the pre-filled backup when only the note changes', async () => {
        const setUserTimeOff = jest.spyOn(Client4, 'setUserTimeOff').mockResolvedValue({start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: bella.id, note: 'Beach'});
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith({timeOff: PREFILLED}, [bella]));

        fireEvent.change(field('Note (optional)'), {target: {value: 'Beach'}});
        await userEvent.click(button('Save'));

        expect(setUserTimeOff).toHaveBeenCalledWith('me', {start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: bella.id, note: 'Beach'});
    });

    test('a server rejection shows the server\'s message and keeps the modal open', async () => {
        jest.spyOn(Client4, 'setUserTimeOff').mockRejectedValue({message: 'The time off has already ended.', server_error_id: 'api.user.time_off.in_past.app_error', status_code: 400});
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith());

        setDate('Start date', '2026-12-21');
        setDate('End date', '2026-12-28');
        await userEvent.click(button('Save'));

        await waitFor(() => expect(screen.queryByText('The time off has already ended.')).toBeInTheDocument());
        expect(field('Start date').value).toBe('2026-12-21');
        expect(button('Save')).toBeEnabled();
        expect(onExited).not.toHaveBeenCalled();
    });

    test('Escape closes the modal without saving', async () => {
        const setUserTimeOff = jest.spyOn(Client4, 'setUserTimeOff');
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith({timeOff: PREFILLED}, [bella]));
        expect(field('Start date')).toBeInTheDocument();

        await userEvent.keyboard('{Escape}');

        await waitFor(() => expect(onExited).toHaveBeenCalled());
        expect(setUserTimeOff).not.toHaveBeenCalled();
    });

    test('the backup search looks on the current team and leaves out the current user, bots and deactivated users', async () => {
        const searchUsers = jest.spyOn(Client4, 'searchUsers').mockResolvedValue([bella, botty, gone, me]);
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith());

        await userEvent.type(field('Backup (optional)'), 'b');

        await waitFor(() => expect(screen.queryByText(/bella/)).toBeInTheDocument());
        expect(searchUsers).toHaveBeenCalledWith('b', expect.objectContaining({team_id: team.id}));
        expect(screen.queryByText(/botty/)).not.toBeInTheDocument();
        expect(screen.queryByText(/gone/)).not.toBeInTheDocument();
        expect(screen.queryByText(/myself/)).not.toBeInTheDocument();
    });

    test('a chosen backup is sent with Save', async () => {
        jest.spyOn(Client4, 'searchUsers').mockResolvedValue([bella]);
        const setUserTimeOff = jest.spyOn(Client4, 'setUserTimeOff').mockResolvedValue({start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: bella.id, note: ''});
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith());

        setDate('Start date', '2026-12-21');
        setDate('End date', '2026-12-28');
        await userEvent.type(field('Backup (optional)'), 'bel');
        await waitFor(() => expect(screen.queryByText(/bella/)).toBeInTheDocument());
        await userEvent.click(screen.queryByText(/bella/)!);
        await userEvent.click(button('Save'));

        expect(setUserTimeOff).toHaveBeenCalledWith('me', {start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: bella.id, note: ''});
    });
});
