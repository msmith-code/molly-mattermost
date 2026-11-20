// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {WebSocketMessages} from '@mattermost/client';
import {WebSocketEvents} from '@mattermost/client';
import type {TimeOff, UserProfile} from '@mattermost/types/users';
import type {DeepPartial} from '@mattermost/types/utilities';

import {UserTypes} from 'mattermost-redux/action_types';
import {Client4} from 'mattermost-redux/client';

import store from 'stores/redux_store';

import {act, renderHookWithContext} from 'tests/react_testing_utils';
import {TestHelper} from 'utils/test_helper';

import type {GlobalState} from 'types/store';

import useOutOfOfficeWarning from './use_out_of_office_warning';

const currentUserId = 'current_user_id';
const teammateId = 'teammate_user_id';
const backupId = 'backup_user_id';

const familyTrip: TimeOff = {
    start_date: '2026-12-21',
    end_date: '2026-12-28',
    backup_user_id: backupId,
    note: 'Family trip',
};

function timeOffProps(timeOff: unknown): Record<string, string> {
    return {timeOff: typeof timeOff === 'string' ? timeOff : JSON.stringify(timeOff)};
}

function viewer(timeZone = 'UTC', props: Record<string, string> = {}): UserProfile {
    return TestHelper.getUserMock({
        id: currentUserId,
        username: 'viewer',
        props,
        timezone: {useAutomaticTimezone: 'false', automaticTimezone: '', manualTimezone: timeZone},
    });
}

function teammate(overrides: Partial<UserProfile> = {}): UserProfile {
    return TestHelper.getUserMock({
        id: teammateId,
        username: 'alex',
        first_name: 'Alex',
        last_name: 'Rivera',
        props: timeOffProps(familyTrip),
        ...overrides,
    });
}

function backup(overrides: Partial<UserProfile> = {}): UserProfile {
    return TestHelper.getUserMock({id: backupId, username: 'jordan', ...overrides});
}

type StateOptions = {
    viewerTimeZone?: string;
    viewerProps?: Record<string, string>;
    teammate?: UserProfile;
    backup?: UserProfile;
};

function getState({viewerTimeZone, viewerProps, teammate: teammateUser = teammate(), backup: backupUser = backup()}: StateOptions = {}): DeepPartial<GlobalState> {
    const profiles: Record<string, UserProfile> = {
        [currentUserId]: viewer(viewerTimeZone, viewerProps),
        [teammateId]: teammateUser,
        bot_user_id: TestHelper.getUserMock({id: 'bot_user_id', username: 'bot', is_bot: true, props: timeOffProps(familyTrip)}),
        other_user_id: TestHelper.getUserMock({id: 'other_user_id', username: 'other'}),
    };
    if (backupUser) {
        profiles[backupId] = backupUser;
    }

    return {
        entities: {
            general: {
                config: {
                    TeammateNameDisplay: 'full_name',
                    EnableUserStatuses: 'false',
                },
            },
            channels: {
                channels: {
                    dm_channel_id: TestHelper.getChannelMock({id: 'dm_channel_id', type: 'D', name: `${currentUserId}__${teammateId}`, team_id: ''}),
                    self_dm_channel_id: TestHelper.getChannelMock({id: 'self_dm_channel_id', type: 'D', name: `${currentUserId}__${currentUserId}`, team_id: ''}),
                    bot_dm_channel_id: TestHelper.getChannelMock({id: 'bot_dm_channel_id', type: 'D', name: `bot_user_id__${currentUserId}`, team_id: ''}),
                    gm_channel_id: TestHelper.getChannelMock({id: 'gm_channel_id', type: 'G', name: 'gm_channel', team_id: ''}),
                    open_channel_id: TestHelper.getChannelMock({id: 'open_channel_id', type: 'O', name: 'town-square', team_id: 'team_id'}),
                },
                channelsInTeam: {
                    '': new Set(['dm_channel_id', 'self_dm_channel_id', 'bot_dm_channel_id', 'gm_channel_id']),
                },
            },
            users: {
                currentUserId,
                profiles,
                profilesInChannel: {
                    gm_channel_id: new Set([currentUserId, teammateId, 'other_user_id']),
                },
            },
        },
    };
}

function renderWarning(channelId: string, options?: StateOptions) {
    return renderHookWithContext(() => useOutOfOfficeWarning(channelId), getState(options));
}

describe('useOutOfOfficeWarning', () => {
    beforeEach(() => {
        jest.useFakeTimers({now: new Date('2026-12-23T12:00:00Z')});
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    test('returns the name, end date, and backup in a DM with someone out today', () => {
        const {result} = renderWarning('dm_channel_id');

        expect(result.current).toEqual({
            displayName: 'Alex Rivera',
            endDate: 'Mon, Dec 28',
            backupUsername: 'jordan',
        });
    });

    test('returns nothing when the DM teammate has no time off', () => {
        const {result} = renderWarning('dm_channel_id', {teammate: teammate({props: {}})});

        expect(result.current).toBeUndefined();
    });

    test.each([
        ['invalid JSON', '{"start_date":'],
        ['an array', '[]'],
        ['a bare string', '"2026-12-21"'],
        ['wrong types', {start_date: 20261221, end_date: 20261228}],
        ['an impossible date', {start_date: '2026-12-21', end_date: '2026-12-32'}],
        ['a reversed range', {start_date: '2026-12-28', end_date: '2026-12-21'}],
        ['empty dates', {start_date: '', end_date: ''}],
        ['a past window', {start_date: '2026-12-01', end_date: '2026-12-22'}],
        ['a future window', {start_date: '2026-12-24', end_date: '2026-12-31'}],
    ])('returns nothing for %s', (_, timeOff) => {
        const {result} = renderWarning('dm_channel_id', {teammate: teammate({props: timeOffProps(timeOff)})});

        expect(result.current).toBeUndefined();
    });

    test('counts the first and last day as out', () => {
        jest.setSystemTime(new Date('2026-12-21T00:00:00Z'));
        expect(renderWarning('dm_channel_id').result.current).toBeDefined();

        jest.setSystemTime(new Date('2026-12-28T23:59:00Z'));
        expect(renderWarning('dm_channel_id').result.current).toBeDefined();
    });

    test.each([
        ['your own self-DM, even with your own time off', 'self_dm_channel_id'],
        ['a DM with a bot', 'bot_dm_channel_id'],
        ['a group message', 'gm_channel_id'],
        ['a channel', 'open_channel_id'],
        ['an unknown channel', 'missing_channel_id'],
    ])('returns nothing in %s', (_, channelId) => {
        const {result} = renderWarning(channelId, {viewerProps: timeOffProps(familyTrip)});

        expect(result.current).toBeUndefined();
    });

    test('returns nothing in a DM with a deactivated user', () => {
        const {result} = renderWarning('dm_channel_id', {teammate: teammate({delete_at: 1})});

        expect(result.current).toBeUndefined();
    });

    test('decides today in the viewer time zone east of UTC, where the date is a day ahead of the browser', () => {
        // 2026-12-20 in UTC (the browser's zone in Jest), 2026-12-21 in Kiritimati.
        jest.setSystemTime(new Date('2026-12-20T12:00:00Z'));
        expect(renderWarning('dm_channel_id', {viewerTimeZone: 'Pacific/Kiritimati'}).result.current).toBeDefined();
        expect(renderWarning('dm_channel_id', {viewerTimeZone: 'UTC'}).result.current).toBeUndefined();

        // 2026-12-28 in UTC, 2026-12-29 in Kiritimati.
        jest.setSystemTime(new Date('2026-12-28T12:00:00Z'));
        expect(renderWarning('dm_channel_id', {viewerTimeZone: 'Pacific/Kiritimati'}).result.current).toBeUndefined();
        expect(renderWarning('dm_channel_id', {viewerTimeZone: 'UTC'}).result.current).toBeDefined();
    });

    test('decides today in the viewer time zone west of UTC, where the date is a day behind the browser', () => {
        // 2026-12-29 in UTC, 2026-12-28 in Los Angeles.
        jest.setSystemTime(new Date('2026-12-29T05:00:00Z'));
        expect(renderWarning('dm_channel_id', {viewerTimeZone: 'America/Los_Angeles'}).result.current).toBeDefined();
        expect(renderWarning('dm_channel_id', {viewerTimeZone: 'UTC'}).result.current).toBeUndefined();

        // 2026-12-21 in UTC, 2026-12-20 in Los Angeles.
        jest.setSystemTime(new Date('2026-12-21T05:00:00Z'));
        expect(renderWarning('dm_channel_id', {viewerTimeZone: 'America/Los_Angeles'}).result.current).toBeUndefined();
    });

    test('decides today in the viewer time zone, not the browser zone', () => {
        const RealDateTimeFormat = Intl.DateTimeFormat;
        const spy = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation((locales, options) => (
            new RealDateTimeFormat(locales, {...options, timeZone: options?.timeZone ?? 'Pacific/Kiritimati'})
        ));
        Object.assign(spy, {supportedLocalesOf: RealDateTimeFormat.supportedLocalesOf});

        // The browser is in Kiritimati (2026-12-21); the viewer is in UTC (2026-12-20).
        jest.setSystemTime(new Date('2026-12-20T12:00:00Z'));
        expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Pacific/Kiritimati');
        expect(renderWarning('dm_channel_id', {viewerTimeZone: 'UTC'}).result.current).toBeUndefined();
    });

    test('shows the year when the end date is in another year', () => {
        jest.setSystemTime(new Date('2026-12-30T12:00:00Z'));
        const {result} = renderWarning('dm_channel_id', {
            teammate: teammate({props: timeOffProps({...familyTrip, start_date: '2026-12-29', end_date: '2027-01-04'})}),
        });

        expect(result.current?.endDate).toBe('Mon, Jan 4, 2027');
    });

    test('appears when the viewer midnight arrives with the DM open', async () => {
        jest.setSystemTime(new Date('2026-12-20T23:59:30Z'));
        const {result} = renderWarning('dm_channel_id');
        expect(result.current).toBeUndefined();

        await act(async () => {
            jest.advanceTimersByTime(60 * 1000);
        });

        expect(result.current?.endDate).toBe('Mon, Dec 28');
    });

    test('goes away when the viewer midnight after the last day arrives with the DM open', async () => {
        jest.setSystemTime(new Date('2026-12-28T23:59:30Z'));
        const {result} = renderWarning('dm_channel_id');
        expect(result.current).toBeDefined();

        await act(async () => {
            jest.advanceTimersByTime(60 * 1000);
        });

        expect(result.current).toBeUndefined();
    });

    describe('backup', () => {
        test.each([
            ['no backup is set', teammate({props: timeOffProps({...familyTrip, backup_user_id: ''})}), backup()],
            ['the backup is deactivated', teammate(), backup({delete_at: 1})],
            ['the backup is a bot', teammate(), backup({is_bot: true})],
        ])('leaves the backup out when %s', (_, teammateUser, backupUser) => {
            const {result} = renderWarning('dm_channel_id', {teammate: teammateUser, backup: backupUser});

            expect(result.current).toEqual({displayName: 'Alex Rivera', endDate: 'Mon, Dec 28'});
        });

        test('loads a backup that is not in the store and then shows it', async () => {
            const getProfilesByIds = jest.spyOn(Client4, 'getProfilesByIds').mockResolvedValue([backup()]);
            const {result} = renderHookWithContext(() => useOutOfOfficeWarning('dm_channel_id'), withoutBackup());

            expect(result.current).toEqual({displayName: 'Alex Rivera', endDate: 'Mon, Dec 28'});

            await act(async () => {
                await jest.advanceTimersByTimeAsync(200);
            });

            expect(getProfilesByIds).toHaveBeenCalledTimes(1);
            expect(getProfilesByIds.mock.calls[0][0]).toEqual([backupId]);
            expect(result.current?.backupUsername).toBe('jordan');
        });

        test('leaves the backup out, without a raw id, when it cannot be loaded, and asks only once', async () => {
            const getProfilesByIds = jest.spyOn(Client4, 'getProfilesByIds').mockResolvedValue([]);
            const {result, rerender} = renderHookWithContext(() => useOutOfOfficeWarning('dm_channel_id'), withoutBackup());

            await act(async () => {
                await jest.advanceTimersByTimeAsync(200);
            });
            expect(getProfilesByIds).toHaveBeenCalledTimes(1);

            // # Re-render, and replay the user_updated event for the teammate with an equal but new object
            rerender();
            await act(async () => {
                store.dispatch({type: UserTypes.RECEIVED_PROFILE, data: teammate()});
                await jest.advanceTimersByTimeAsync(200);
            });

            expect(getProfilesByIds).toHaveBeenCalledTimes(1);
            expect(result.current).toEqual({displayName: 'Alex Rivera', endDate: 'Mon, Dec 28'});
            expect(JSON.stringify(result.current)).not.toContain(backupId);
        });

        test('does not request anything when the backup is already in the store', async () => {
            const getProfilesByIds = jest.spyOn(Client4, 'getProfilesByIds').mockResolvedValue([]);
            renderWarning('dm_channel_id');

            await act(async () => {
                await jest.advanceTimersByTimeAsync(200);
            });

            expect(getProfilesByIds).not.toHaveBeenCalled();
        });

        test('does not request the backup of a window that is not active', async () => {
            const getProfilesByIds = jest.spyOn(Client4, 'getProfilesByIds').mockResolvedValue([]);
            jest.setSystemTime(new Date('2026-12-01T12:00:00Z'));
            renderHookWithContext(() => useOutOfOfficeWarning('dm_channel_id'), withoutBackup());

            await act(async () => {
                await jest.advanceTimersByTimeAsync(200);
            });

            expect(getProfilesByIds).not.toHaveBeenCalled();
        });
    });

    describe('live updates from user_updated', () => {
        test('goes away when the teammate time off is cleared', async () => {
            const {result} = renderWarning('dm_channel_id');
            expect(result.current).toBeDefined();

            await act(async () => {
                store.dispatch({type: UserTypes.RECEIVED_PROFILE, data: teammate({props: {}})});
            });

            expect(result.current).toBeUndefined();
        });

        test('goes away when user_updated arrives without a props key (the server omits empty props)', async () => {
            const {result} = renderWarning('dm_channel_id');
            expect(result.current).toBeDefined();

            const {props, ...withoutProps} = teammate();
            expect(props.timeOff).toBeDefined();

            // websocket_actions binds the global store's getState and dispatch when it loads, so load it only after the
            // render above has pointed the global store at the test store.
            const {handleUserUpdatedEvent} = require('actions/websocket_actions');

            await act(async () => {
                await handleUserUpdatedEvent({event: WebSocketEvents.UserUpdated, data: {user: {...withoutProps, update_at: 2}}} as WebSocketMessages.UserUpdated);
            });

            expect(result.current).toBeUndefined();
        });

        test('appears, and follows changes, when the teammate sets or edits time off', async () => {
            const {result} = renderWarning('dm_channel_id', {teammate: teammate({props: {}})});
            expect(result.current).toBeUndefined();

            await act(async () => {
                store.dispatch({type: UserTypes.RECEIVED_PROFILE, data: teammate()});
            });
            expect(result.current?.endDate).toBe('Mon, Dec 28');

            await act(async () => {
                store.dispatch({type: UserTypes.RECEIVED_PROFILE, data: teammate({props: timeOffProps({...familyTrip, end_date: '2026-12-30'})})});
            });
            expect(result.current?.endDate).toBe('Wed, Dec 30');
        });
    });
});

function withoutBackup(): DeepPartial<GlobalState> {
    const state = getState();
    delete (state.entities!.users!.profiles as Record<string, unknown>)[backupId];
    return state;
}
