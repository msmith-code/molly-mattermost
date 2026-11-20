// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import nock from 'nock';
import React from 'react';

import type {TimeOff, UserProfile} from '@mattermost/types/users';
import type {DeepPartial} from '@mattermost/types/utilities';

import {Client4} from 'mattermost-redux/client';

import {renderWithContext, screen, waitFor, within} from 'tests/react_testing_utils';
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
        const group = screen.getByRole('group', {name: 'Out of office'});
        expect(within(group).getByText('Until Mon, Dec 28')).toBeVisible();
        expect(within(group).queryByText(/Backup:/)).not.toBeInTheDocument();
        expect(screen.queryByText(new RegExp(BACKUP_ID))).not.toBeInTheDocument();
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
