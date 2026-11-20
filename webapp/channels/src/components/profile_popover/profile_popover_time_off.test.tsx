// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import nock from 'nock';
import React from 'react';

import type {TimeOff, UserProfile} from '@mattermost/types/users';
import type {DeepPartial} from '@mattermost/types/utilities';

import {Client4} from 'mattermost-redux/client';

import {act, getDefaultNormalizer, renderWithContext, screen, waitFor, within} from 'tests/react_testing_utils';
import {TestHelper} from 'utils/test_helper';

import type {GlobalState} from 'types/store';

import ProfilePopoverTimeOff from './profile_popover_time_off';

const BACKUP_ID = 'jordanbackupid000000000000';

const familyTrip: TimeOff = {
    start_date: '2026-12-21',
    end_date: '2026-12-28',
    backup_user_id: BACKUP_ID,
    note: 'Family trip',
};

const backup = TestHelper.getUserMock({id: BACKUP_ID, username: 'jordan'});

function personOut(timeOff: TimeOff) {
    return TestHelper.getUserMock({
        id: 'alexuserid0000000000000000',
        username: 'alex',
        props: {timeOff: JSON.stringify(timeOff)},
    });
}

function stateWith(users: UserProfile[]): DeepPartial<GlobalState> {
    const viewer = TestHelper.getUserMock({id: 'vieweruserid00000000000000'});

    return {
        entities: {
            general: {
                config: {EnableUserStatuses: 'false'},
            },
            users: {
                currentUserId: viewer.id,
                profiles: Object.fromEntries([viewer, ...users].map((user) => [user.id, user])),
            },
        },
    };
}

function findNoteLine() {
    return within(screen.getByRole('group', {name: 'Out of office'})).queryByText((_, element) => Boolean(element?.classList.contains('user-popover__time-off-note')));
}

describe('components/ProfilePopoverTimeOff', () => {
    beforeAll(() => {
        jest.useFakeTimers({advanceTimers: true});
        Client4.setUrl('http://localhost:8065');
    });

    beforeEach(() => {
        jest.setSystemTime(new Date('2026-12-24T17:00:00Z'));
    });

    afterEach(() => {
        nock.cleanAll();
    });

    afterAll(() => {
        jest.useRealTimers();
    });

    test('shows an "Out of office" group with the end date, backup, and note', () => {
        const alex = personOut(familyTrip);

        renderWithContext(
            <ProfilePopoverTimeOff
                user={alex}
                haveOverrideProp={false}
            />,
            stateWith([alex, backup]),
        );

        const group = screen.getByRole('group', {name: 'Out of office'});
        expect(within(group).getByText('Until Mon, Dec 28')).toBeVisible();
        expect(within(group).getByText('Backup: @jordan')).toBeVisible();
        expect(within(group).getByText('Family trip')).toBeVisible();
    });

    test('leaves out the backup and note lines when they are not set', () => {
        const alex = personOut({...familyTrip, backup_user_id: '', note: ''});

        renderWithContext(
            <ProfilePopoverTimeOff
                user={alex}
                haveOverrideProp={false}
            />,
            stateWith([alex]),
        );

        expect(screen.getByRole('group', {name: 'Out of office'})).toHaveTextContent(/^Out of officeUntil Mon, Dec 28$/);
    });

    test('omits the backup until it loads, then shows it', async () => {
        nock(Client4.getBaseRoute()).
            post('/users/ids', [BACKUP_ID]).
            reply(200, [backup]);
        const alex = personOut(familyTrip);

        renderWithContext(
            <ProfilePopoverTimeOff
                user={alex}
                haveOverrideProp={false}
            />,
            stateWith([alex]),
        );

        const group = screen.getByRole('group', {name: 'Out of office'});
        expect(within(group).queryByText(/Backup:/)).not.toBeInTheDocument();
        expect(screen.queryByText(new RegExp(BACKUP_ID))).not.toBeInTheDocument();

        expect(await within(group).findByText('Backup: @jordan')).toBeVisible();
    });

    test('never shows the id of a backup who cannot be loaded', async () => {
        const request = nock(Client4.getBaseRoute()).
            post('/users/ids', [BACKUP_ID]).
            reply(200, []);
        const getProfilesByIds = jest.spyOn(Client4, 'getProfilesByIds');
        const alex = personOut(familyTrip);

        renderWithContext(
            <ProfilePopoverTimeOff
                user={alex}
                haveOverrideProp={false}
            />,
            stateWith([alex]),
        );

        await waitFor(() => {
            expect(request.isDone()).toBe(true);
        });

        // The checks below already pass while the backup is loading, so they wait until the app has handled the empty answer.
        await act(async () => {
            await getProfilesByIds.mock.results[0].value;
        });
        const group = screen.getByRole('group', {name: 'Out of office'});
        expect(within(group).getByText('Until Mon, Dec 28')).toBeVisible();
        expect(within(group).queryByText(/Backup:/)).not.toBeInTheDocument();
        expect(screen.queryByText(new RegExp(BACKUP_ID))).not.toBeInTheDocument();
        getProfilesByIds.mockRestore();
    });

    test('shows markup in the note as plain text', () => {
        const note = '<b>Family</b> **trip**';
        const alex = personOut({...familyTrip, note});

        renderWithContext(
            <ProfilePopoverTimeOff
                user={alex}
                haveOverrideProp={false}
            />,
            stateWith([alex, backup]),
        );

        expect(within(screen.getByRole('group', {name: 'Out of office'})).getByText(note)).toBeVisible();
    });

    test('keeps the line breaks in the note', () => {
        const note = 'Back on Monday.\nAsk Sam for access to the shared drive.';
        const alex = personOut({...familyTrip, note});

        renderWithContext(
            <ProfilePopoverTimeOff
                user={alex}
                haveOverrideProp={false}
            />,
            stateWith([alex, backup]),
        );

        // jsdom doesn't apply the stylesheet, whose rule for this class (white-space: pre-line) shows the line break.
        const noteLine = within(screen.getByRole('group', {name: 'Out of office'})).getByText(note, {normalizer: getDefaultNormalizer({collapseWhitespace: false})});
        expect(noteLine).toHaveClass('user-popover__time-off-note');
    });

    test.each([
        ['the longest note that is mostly line breaks', `a${'\n'.repeat(98)}b`, 'a\n\nb'],
        ['line breaks at the start', '\n\n\nBack on Monday.', 'Back on Monday.'],
        ['line breaks at the end', 'Back on Monday.\n\n\n', 'Back on Monday.'],
        ['spaces and tabs mixed into the line breaks at both ends', ' \n\t\n Back on Monday. \n \t\n ', 'Back on Monday.'],
        ['spaces, tabs, and a no-break space between line breaks', 'Back on Monday.\n \t \n\t\n\u00a0\nAsk Sam.', 'Back on Monday.\n\nAsk Sam.'],
        ['Windows line breaks', 'Back on Monday.\r\n\r\n\r\nAsk Sam.', 'Back on Monday.\n\nAsk Sam.'],
    ])('shows the note with no blank lines at its ends and at most one blank line in a row: %s', (_, note, shown) => {
        const alex = personOut({...familyTrip, note});

        renderWithContext(
            <ProfilePopoverTimeOff
                user={alex}
                haveOverrideProp={false}
            />,
            stateWith([alex, backup]),
        );

        expect(findNoteLine()?.textContent).toBe(shown);
    });

    test('leaves out the note line when the note is only line breaks and spaces', () => {
        const alex = personOut({...familyTrip, note: '\n \n\t\n'});

        renderWithContext(
            <ProfilePopoverTimeOff
                user={alex}
                haveOverrideProp={false}
            />,
            stateWith([alex, backup]),
        );

        expect(screen.getByRole('group', {name: 'Out of office'})).toHaveTextContent('Backup: @jordan');
        expect(findNoteLine()).not.toBeInTheDocument();
    });

    test('is hidden when time off is not active today', () => {
        const alex = personOut(familyTrip);
        const timeOffSection = (
            <ProfilePopoverTimeOff
                user={alex}
                haveOverrideProp={false}
            />
        );

        const {unmount} = renderWithContext(timeOffSection, stateWith([alex, backup]));
        expect(screen.getByRole('group', {name: 'Out of office'})).toBeInTheDocument();
        unmount();

        jest.setSystemTime(new Date('2027-01-05T12:00:00Z'));
        renderWithContext(timeOffSection, stateWith([alex, backup]));

        expect(screen.queryByRole('group', {name: 'Out of office'})).not.toBeInTheDocument();
    });

    test('is hidden when the popover shows an overridden name or icon', () => {
        const alex = personOut(familyTrip);

        const {rerender} = renderWithContext(
            <ProfilePopoverTimeOff
                user={alex}
                haveOverrideProp={false}
            />,
            stateWith([alex, backup]),
        );
        expect(screen.getByRole('group', {name: 'Out of office'})).toBeInTheDocument();

        rerender(
            <ProfilePopoverTimeOff
                user={alex}
                haveOverrideProp={true}
            />,
        );

        expect(screen.queryByRole('group', {name: 'Out of office'})).not.toBeInTheDocument();
    });
});
