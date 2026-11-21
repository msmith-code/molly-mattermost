// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';

import type {UserProfile} from '@mattermost/types/users';
import type {DeepPartial} from '@mattermost/types/utilities';

import {Client4} from 'mattermost-redux/client';

import {renderWithContext, screen, waitFor, within} from 'tests/react_testing_utils';
import {TestHelper} from 'utils/test_helper';

import type {GlobalState} from 'types/store';

import ProfilePopoverTimeOff from './profile_popover_time_off';

const NOW = '2026-12-23T12:00:00Z';

const ACTIVE_WINDOW = {
    start_date: '2026-12-21',
    end_date: '2026-12-28',
    backup_user_id: 'backupuserid',
    note: 'Family trip',
};

// null means "absent": undefined would fall back to the defaults below.
type RenderOptions = {
    timeOff?: string | null;
    viewerTimezone?: string;
    viewerLocale?: string;
    profile?: Partial<UserProfile>;
    backup?: UserProfile | null;
    haveOverrideProp?: boolean;
};

function renderTimeOff({
    timeOff = JSON.stringify(ACTIVE_WINDOW),
    viewerTimezone = 'UTC',
    viewerLocale = 'en',
    profile = {},
    backup = TestHelper.getUserMock({id: 'backupuserid', username: 'backupuser'}),
    haveOverrideProp = false,
}: RenderOptions = {}) {
    const user = TestHelper.getUserMock({
        id: 'profileuserid',
        username: 'profileuser',
        props: timeOff === null ? {} : {timeOff},
        ...profile,
    });
    const viewer = TestHelper.getUserMock({id: 'vieweruserid', locale: viewerLocale});
    const profiles: Record<string, UserProfile> = {[user.id]: user, [viewer.id]: viewer};
    if (backup) {
        profiles[backup.id] = backup;
    }

    const state: DeepPartial<GlobalState> = {
        entities: {
            users: {
                currentUserId: viewer.id,
                profiles,
            },
            general: {
                config: {},
            },
        },
    };

    return renderWithContext(
        <ProfilePopoverTimeOff
            user={user}
            currentUserTimezone={viewerTimezone}
            haveOverrideProp={haveOverrideProp}
        />,
        state,
    );
}

function isSectionShown() {
    return screen.queryByRole('group', {name: 'Out of office'}) !== null;
}

function sectionText() {
    return screen.queryByRole('group', {name: 'Out of office'})?.textContent ?? null;
}

describe('components/profile_popover/ProfilePopoverTimeOff', () => {
    beforeEach(() => {
        jest.useFakeTimers({advanceTimers: true});
        jest.setSystemTime(new Date(NOW));
        jest.spyOn(Client4, 'getStatusesByIds').mockResolvedValue([]);
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    test('shows the end date, backup and note as a group labelled Out of office when active today', () => {
        renderTimeOff();

        expect(isSectionShown()).toBe(true);
        const group = screen.getByRole('group', {name: 'Out of office'});
        expect(within(group).getByText('Until Mon, Dec 28')).toBeInTheDocument();
        expect(within(group).getByText('Backup: @backupuser')).toBeInTheDocument();
        expect(within(group).getByText('Family trip')).toBeInTheDocument();
        expect(group.textContent).toBe('Out of officeUntil Mon, Dec 28Backup: @backupuserFamily trip');
    });

    test('uses the viewer\'s timezone to decide today at both ends of the window', () => {
        const cases: Array<[string, string]> = [

            // 20:00 UTC on Dec 20 is already Dec 21 in Kiritimati (UTC+14), the first day off.
            ['2026-12-20T20:00:00Z', 'UTC'],
            ['2026-12-20T20:00:00Z', 'Pacific/Kiritimati'],
            ['2026-12-20T20:00:00Z', 'Etc/GMT+12'],

            // 05:00 UTC on Dec 29 is still Dec 28 in Los Angeles, the last day off.
            ['2026-12-29T05:00:00Z', 'UTC'],
            ['2026-12-29T05:00:00Z', 'America/Los_Angeles'],
            ['2026-12-29T05:00:00Z', 'Pacific/Kiritimati'],
        ];

        const shown = cases.map(([instant, viewerTimezone]) => {
            jest.setSystemTime(new Date(instant));
            const {unmount} = renderTimeOff({viewerTimezone});
            const result = isSectionShown();
            unmount();
            return result;
        });

        expect(shown).toEqual([false, true, false, false, true, false]);
    });

    test('formats the end date in the viewer\'s locale and adds the year when it differs', () => {
        const texts: Array<string | null> = [];

        const spanish = renderTimeOff({viewerLocale: 'es'});
        texts.push(sectionText());
        spanish.unmount();

        const nextYear = renderTimeOff({timeOff: JSON.stringify({...ACTIVE_WINDOW, end_date: '2027-01-04'})});
        texts.push(sectionText());
        nextYear.unmount();

        expect(texts).toEqual([
            'Out of officeUntil lun, 28 dicBackup: @backupuserFamily trip',
            'Out of officeUntil Mon, Jan 4, 2027Backup: @backupuserFamily trip',
        ]);
    });

    test('hides the section when time off is missing, malformed, in the future or in the past', () => {
        const values: Array<string | null> = [
            JSON.stringify(ACTIVE_WINDOW),
            null,
            'not json',
            JSON.stringify({...ACTIVE_WINDOW, start_date: '2026-02-30'}),
            JSON.stringify({...ACTIVE_WINDOW, start_date: '2027-01-10', end_date: '2027-01-12'}),
            JSON.stringify({...ACTIVE_WINDOW, start_date: '2026-12-01', end_date: '2026-12-22'}),
        ];

        const shown = values.map((timeOff) => {
            const {unmount} = renderTimeOff({timeOff});
            const result = isSectionShown();
            unmount();
            return result;
        });

        expect(shown).toEqual([true, false, false, false, false, false]);
    });

    test('hides the section for bots', () => {
        const shown = [false, true].map((isBot) => {
            const {unmount} = renderTimeOff({profile: {is_bot: isBot}});
            const result = isSectionShown();
            unmount();
            return result;
        });

        expect(shown).toEqual([true, false]);
    });

    test('hides the section when the profile is overridden', () => {
        const shown = [false, true].map((haveOverrideProp) => {
            const {unmount} = renderTimeOff({haveOverrideProp});
            const result = isSectionShown();
            unmount();
            return result;
        });

        expect(shown).toEqual([true, false]);
    });

    test('omits the backup and note lines when they are not set', () => {
        renderTimeOff({timeOff: JSON.stringify({...ACTIVE_WINDOW, backup_user_id: '', note: ''})});

        expect(sectionText()).toBe('Out of officeUntil Mon, Dec 28');
    });

    test('fetches a backup that is not loaded and shows it only once loaded, never the raw id', async () => {
        let resolveProfiles: (profiles: UserProfile[]) => void = () => {};
        const getProfilesByIds = jest.spyOn(Client4, 'getProfilesByIds').mockImplementation(() => new Promise((resolve) => {
            resolveProfiles = resolve;
        }));

        renderTimeOff({backup: null});

        expect(sectionText()).toBe('Out of officeUntil Mon, Dec 28Family trip');
        await waitFor(() => expect(getProfilesByIds.mock.calls.map(([ids]) => ids)).toEqual([['backupuserid']]));
        expect(sectionText()).toBe('Out of officeUntil Mon, Dec 28Family trip');

        resolveProfiles([TestHelper.getUserMock({id: 'backupuserid', username: 'backupuser'})]);

        await waitFor(() => expect(sectionText()).toBe('Out of officeUntil Mon, Dec 28Backup: @backupuserFamily trip'));
        expect(getProfilesByIds).toHaveBeenCalledTimes(1);
    });

    test('omits the backup line when the backup cannot be loaded', async () => {
        const getProfilesByIds = jest.spyOn(Client4, 'getProfilesByIds').mockRejectedValue(new Error('500'));

        renderTimeOff({backup: null});

        await waitFor(() => expect(getProfilesByIds.mock.calls.map(([ids]) => ids)).toEqual([['backupuserid']]));
        await jest.advanceTimersByTimeAsync(1000);

        expect(sectionText()).toBe('Out of officeUntil Mon, Dec 28Family trip');
        expect(getProfilesByIds).toHaveBeenCalledTimes(1);
    });

    test('omits the backup line when the backup is deactivated', () => {
        const texts = [0, 1700000000000].map((deleteAt) => {
            const {unmount} = renderTimeOff({
                backup: TestHelper.getUserMock({id: 'backupuserid', username: 'backupuser', delete_at: deleteAt}),
            });
            const result = sectionText();
            unmount();
            return result;
        });

        expect(texts).toEqual([
            'Out of officeUntil Mon, Dec 28Backup: @backupuserFamily trip',
            'Out of officeUntil Mon, Dec 28Family trip',
        ]);
    });
});
