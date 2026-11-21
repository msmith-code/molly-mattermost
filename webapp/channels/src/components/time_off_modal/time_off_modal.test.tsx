// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';

import type {TimeOff, UserProfile} from '@mattermost/types/users';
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

function stateWith(props: Record<string, string> = {}, extraProfiles: UserProfile[] = [], meOverrides: Partial<UserProfile> = {}): DeepPartial<GlobalState> {
    const profiles: Record<string, UserProfile> = {[me.id]: {...me, ...meOverrides, props}};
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

// Fakes only Date, so userEvent and react-bootstrap timers keep working.
function setNow(iso: string) {
    jest.useFakeTimers({doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout']});
    jest.setSystemTime(new Date(iso));
}

// The Escape a browser sends: the modal library only listens for keyCode 27, which userEvent leaves at 0.
function pressBrowserEscape(el: Element) {
    fireEvent.keyDown(el, {key: 'Escape', code: 'Escape', keyCode: 27, which: 27});
}

function wait(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('TimeOffModal', () => {
    let onExited: jest.Mock;

    beforeEach(() => {
        onExited = jest.fn();
        setNow('2026-12-01T12:00:00Z');
    });

    afterEach(() => {
        jest.useRealTimers();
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

    test('a teammate the server finds by real name is offered even when names show as usernames', async () => {
        const carol = TestHelper.getUserMock({id: 'carol00000000000000000000c', username: 'carol', first_name: 'Rosa', last_name: 'Diaz', nickname: ''});
        const searchUsers = jest.spyOn(Client4, 'searchUsers').mockResolvedValue([carol]);
        const setUserTimeOff = jest.spyOn(Client4, 'setUserTimeOff').mockResolvedValue({start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: carol.id, note: ''});
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith());

        setDate('Start date', '2026-12-21');
        setDate('End date', '2026-12-28');
        await userEvent.type(field('Backup (optional)'), 'Rosa');

        await waitFor(() => expect(searchUsers).toHaveBeenCalledWith('Rosa', expect.anything()));
        await waitFor(() => expect(screen.queryByRole('option', {name: '@carol'})).toBeInTheDocument());
        expect(screen.queryByText('No people found')).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('option', {name: '@carol'}));
        await userEvent.click(button('Save'));

        expect(setUserTimeOff).toHaveBeenCalledWith('me', {start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: carol.id, note: ''});
    });

    test('a window that has already ended opens the modal empty', () => {
        const ended = JSON.stringify({start_date: '2026-11-20', end_date: '2026-11-30', backup_user_id: bella.id, note: 'Old trip'});
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith({timeOff: ended}, [bella]));

        expect([field('Start date').value, field('End date').value, field('Note (optional)').value]).toEqual(['', '', '']);
        expect(screen.queryByText(/bella/)).not.toBeInTheDocument();
        expect(button('Save')).toBeDisabled();
    });

    test('Escape with the backup menu open closes only the menu; the next Escape closes the modal', async () => {
        jest.spyOn(Client4, 'searchUsers').mockResolvedValue([bella]);
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith({timeOff: PREFILLED}, [bella]));

        await userEvent.type(field('Backup (optional)'), 'bel');
        await waitFor(() => expect(screen.queryByRole('option', {name: /bella/})).toBeInTheDocument());

        pressBrowserEscape(field('Backup (optional)'));
        await waitFor(() => expect(screen.queryByRole('option', {name: /bella/})).not.toBeInTheDocument());
        await wait(1000);

        expect(onExited).not.toHaveBeenCalled();
        expect(screen.queryByRole('dialog')).toBeInTheDocument();
        expect(field('Start date').value).toBe('2026-12-21');

        pressBrowserEscape(field('Backup (optional)'));
        await waitFor(() => expect(onExited).toHaveBeenCalled());
    });

    test('the past-date rule uses today in the user\'s timezone', () => {
        // 2026-12-31T20:00Z is already 2027-01-01 in Pacific/Kiritimati (UTC+14), still 2026-12-31 in UTC.
        setNow('2026-12-31T20:00:00Z');
        const kiritimati = {useAutomaticTimezone: 'false', automaticTimezone: 'Etc/UTC', manualTimezone: 'Pacific/Kiritimati'};
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith({}, [], {timezone: kiritimati}));

        setDate('Start date', '2026-12-28');
        setDate('End date', '2026-12-31');
        const inPast = {disabled: button('Save').disabled, invalid: field('End date').getAttribute('aria-invalid')};
        expect(field('End date')).toHaveAccessibleDescription('The end date can\'t be in the past.');

        setDate('End date', '2027-01-01');
        expect([inPast, {disabled: button('Save').disabled, invalid: field('End date').getAttribute('aria-invalid')}]).toEqual([
            {disabled: true, invalid: 'true'},
            {disabled: false, invalid: 'false'},
        ]);
    });

    test('Enter in the note saves once the form is valid, and does nothing before', async () => {
        const setUserTimeOff = jest.spyOn(Client4, 'setUserTimeOff').mockResolvedValue({start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: '', note: 'Trip'});
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith());

        await userEvent.type(field('Note (optional)'), 'Trip{Enter}');
        const callsWhileInvalid = setUserTimeOff.mock.calls.length;

        setDate('Start date', '2026-12-21');
        setDate('End date', '2026-12-28');
        await userEvent.type(field('Note (optional)'), '{Enter}');

        expect([callsWhileInvalid, setUserTimeOff.mock.calls]).toEqual([0, [['me', {start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: '', note: 'Trip'}]]]);
        await waitFor(() => expect(onExited).toHaveBeenCalled());
    });

    test('Enter in the backup search picks the option, and Enter on Cancel cancels, without saving', async () => {
        jest.spyOn(Client4, 'searchUsers').mockResolvedValue([bella]);
        const setUserTimeOff = jest.spyOn(Client4, 'setUserTimeOff').mockResolvedValue({start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: bella.id, note: ''});
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith());
        setDate('Start date', '2026-12-21');
        setDate('End date', '2026-12-28');

        await userEvent.type(field('Backup (optional)'), 'bel');
        await waitFor(() => expect(screen.queryByRole('option', {name: /bella/})).toBeInTheDocument());
        await userEvent.keyboard('{Enter}');
        await waitFor(() => expect(screen.queryByRole('option', {name: /bella/})).not.toBeInTheDocument());
        expect(screen.queryByText('@bella')).toBeInTheDocument();

        button('Cancel').focus();
        await userEvent.keyboard('{Enter}');
        await waitFor(() => expect(onExited).toHaveBeenCalled());
        expect(setUserTimeOff).not.toHaveBeenCalled();
    });

    test('a backup rejection shows under the backup field, and clearing the backup removes it', async () => {
        const message = 'The backup must be an active person you can see.';
        jest.spyOn(Client4, 'setUserTimeOff').mockRejectedValue({message, server_error_id: 'api.user.time_off.backup_unavailable.app_error', status_code: 400});
        const {container} = renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith({timeOff: PREFILLED}, [bella]));

        await userEvent.click(button('Save'));
        await waitFor(() => expect(screen.queryAllByText(message)).toHaveLength(1));

        expect(field('Backup (optional)')).toHaveAccessibleDescription(message);
        expect(field('Backup (optional)')).toHaveAttribute('aria-invalid', 'true');
        expect(container.ownerDocument.querySelector('.genericModalError')).toBeNull();

        const clear = container.ownerDocument.querySelector('.react-select__clear-indicator');
        expect(clear).not.toBeNull();
        fireEvent.mouseDown(clear!, {button: 0});

        await waitFor(() => expect(screen.queryByText(message)).not.toBeInTheDocument());
        expect(field('Backup (optional)')).not.toHaveAttribute('aria-invalid', 'true');
    });

    test('Save stays disabled while the save is in flight, and a second submit sends nothing', async () => {
        let finish: (value: TimeOff) => void = () => {};
        const setUserTimeOff = jest.spyOn(Client4, 'setUserTimeOff').mockImplementation(() => new Promise<TimeOff>((resolve) => {
            finish = resolve;
        }));
        renderWithContext(<TimeOffModal onExited={onExited}/>, stateWith());
        setDate('Start date', '2026-12-21');
        setDate('End date', '2026-12-28');

        await userEvent.click(button('Save'));
        expect(button('Save')).toBeDisabled();
        fireEvent.click(button('Save'));
        await userEvent.type(field('Note (optional)'), '{Enter}');
        expect(setUserTimeOff).toHaveBeenCalledTimes(1);

        finish({start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: '', note: ''});
        await waitFor(() => expect(onExited).toHaveBeenCalled());
    });
});
