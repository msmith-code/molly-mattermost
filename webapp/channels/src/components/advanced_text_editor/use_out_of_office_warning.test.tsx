// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';

import type {UserProfile} from '@mattermost/types/users';
import type {DeepPartial} from '@mattermost/types/utilities';

import {getMissingProfilesByIds} from 'mattermost-redux/actions/users';

import useOutOfOfficeWarning from 'components/advanced_text_editor/use_out_of_office_warning';

import {renderHookWithContext, renderWithContext, screen} from 'tests/react_testing_utils';

import type {GlobalState} from 'types/store';

jest.mock('mattermost-redux/actions/users', () => ({
    ...jest.requireActual('mattermost-redux/actions/users'),
    getMissingProfilesByIds: jest.fn((ids: string[]) => ({type: 'MOCK_GET_MISSING_PROFILES_BY_IDS', ids})),
}));

const mockedGetMissingProfilesByIds = jest.mocked(getMissingProfilesByIds);

// Noon UTC on Monday, December 21, 2026.
const NOW = '2026-12-21T12:00:00Z';

const ACTIVE_WINDOW = {start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: 'backup_user_id', note: 'Family trip'};

type Timezone = {useAutomaticTimezone: string; automaticTimezone: string; manualTimezone: string};

function manualTimezone(zone: string): Timezone {
    return {useAutomaticTimezone: 'false', automaticTimezone: '', manualTimezone: zone};
}

function timeOffProps(window: object | string): Record<string, string> {
    return {timeOff: typeof window === 'string' ? window : JSON.stringify(window)};
}

type StateOptions = {
    teammateProps?: Record<string, string>;
    teammateTimezone?: Timezone;
    viewerProps?: Record<string, string>;
    viewerTimezone?: Timezone;
    viewerLocale?: string;
    backup?: Partial<UserProfile> | null;
    includeTeammate?: boolean;
};

function getState({
    teammateProps = timeOffProps(ACTIVE_WINDOW),
    teammateTimezone = manualTimezone('UTC'),
    viewerProps = {},
    viewerTimezone = manualTimezone('UTC'),
    viewerLocale = 'en',
    backup = {},
    includeTeammate = true,
}: StateOptions = {}): DeepPartial<GlobalState> {
    const profiles: Record<string, DeepPartial<UserProfile>> = {
        current_user_id: {
            id: 'current_user_id',
            username: 'current_username',
            locale: viewerLocale,
            props: viewerProps,
            timezone: viewerTimezone,
        },
        bot_user_id: {
            id: 'bot_user_id',
            username: 'bot_username',
            is_bot: true,
            props: timeOffProps(ACTIVE_WINDOW),
        },
        gm_member_id: {
            id: 'gm_member_id',
            username: 'gm_member_username',
            props: timeOffProps(ACTIVE_WINDOW),
        },
    };
    if (includeTeammate) {
        profiles.teammate_user_id = {
            id: 'teammate_user_id',
            username: 'teammate_username',
            first_name: 'Alex',
            last_name: 'Rivera',
            props: teammateProps,
            timezone: teammateTimezone,
        };
    }
    if (backup) {
        profiles.backup_user_id = {
            id: 'backup_user_id',
            username: 'backup_username',
            delete_at: 0,
            ...backup,
        };
    }

    return {
        entities: {
            channels: {
                channels: {
                    dm_channel_id: {id: 'dm_channel_id', type: 'D', name: 'current_user_id__teammate_user_id', teammate_id: 'teammate_user_id'},
                    self_dm_channel_id: {id: 'self_dm_channel_id', type: 'D', name: 'current_user_id__current_user_id', teammate_id: 'current_user_id'},
                    bot_dm_channel_id: {id: 'bot_dm_channel_id', type: 'D', name: 'bot_user_id__current_user_id', teammate_id: 'bot_user_id'},
                    gm_channel_id: {id: 'gm_channel_id', type: 'G', name: 'gm_channel_name', display_name: 'gm_member_username, teammate_username'},
                    open_channel_id: {id: 'open_channel_id', type: 'O', name: 'town-square', team_id: 'team_id'},
                },
            },
            users: {
                currentUserId: 'current_user_id',
                profiles,
            },
            general: {
                config: {},
            },
        },
    };
}

function describeWarning(warning: ReturnType<typeof useOutOfOfficeWarning>) {
    return warning ? `${warning.endDate}|${warning.backupUsername}` : 'none';
}

function renderWarning(channelId: string, state: DeepPartial<GlobalState>) {
    return renderHookWithContext(() => useOutOfOfficeWarning(channelId), state).result.current;
}

describe('useOutOfOfficeWarning', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        jest.setSystemTime(new Date(NOW));
        mockedGetMissingProfilesByIds.mockClear();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    test('returns the formatted end date and the backup username for an active window', () => {
        expect(renderWarning('dm_channel_id', getState())).toEqual({endDate: 'Mon, Dec 28', backupUsername: 'backup_username'});
    });

    test('is active from the first day through the last day, inclusive', () => {
        const results = ['2026-12-20T12:00:00Z', '2026-12-21T12:00:00Z', '2026-12-28T12:00:00Z', '2026-12-29T12:00:00Z'].map((instant) => {
            jest.setSystemTime(new Date(instant));
            return Boolean(renderWarning('dm_channel_id', getState()));
        });

        expect(results).toEqual([false, true, true, false]);
    });

    test('shows nothing for missing, malformed, invalid-date, past and future windows, but does for an active one', () => {
        const props = [
            {},
            timeOffProps('{not json'),
            timeOffProps({...ACTIVE_WINDOW, end_date: '2026-02-30'}),
            timeOffProps({...ACTIVE_WINDOW, start_date: '2026-12-01', end_date: '2026-12-20'}),
            timeOffProps({...ACTIVE_WINDOW, start_date: '2026-12-22', end_date: '2026-12-30'}),
            timeOffProps(ACTIVE_WINDOW),
        ];

        expect(props.map((teammateProps) => renderWarning('dm_channel_id', getState({teammateProps})))).toEqual([
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            {endDate: 'Mon, Dec 28', backupUsername: 'backup_username'},
        ]);
    });

    test('shows nothing in a self-DM, a bot DM, a group message or a channel, but does in a DM with a person', () => {
        const state = getState({viewerProps: timeOffProps(ACTIVE_WINDOW)});
        const channels = ['self_dm_channel_id', 'bot_dm_channel_id', 'gm_channel_id', 'open_channel_id', 'dm_channel_id'];

        expect(channels.map((channelId) => Boolean(renderWarning(channelId, state)))).toEqual([false, false, false, false, true]);
    });

    test('omits the backup when none is set', () => {
        const state = getState({teammateProps: timeOffProps({...ACTIVE_WINDOW, backup_user_id: ''})});

        expect(renderWarning('dm_channel_id', state)).toEqual({endDate: 'Mon, Dec 28', backupUsername: ''});
        expect(mockedGetMissingProfilesByIds).not.toHaveBeenCalled();
    });

    test('omits a deactivated backup', () => {
        const state = getState({backup: {delete_at: 1700000000000}});

        expect(renderWarning('dm_channel_id', state)).toEqual({endDate: 'Mon, Dec 28', backupUsername: ''});
    });

    test('fetches a backup that is not loaded, and shows it once it is in the store', () => {
        const TestComponent = () => {
            const warning = useOutOfOfficeWarning('dm_channel_id');
            return <div data-testid='warning'>{describeWarning(warning)}</div>;
        };
        const {replaceStoreState} = renderWithContext(<TestComponent/>, getState({backup: null}));

        expect(screen.getByTestId('warning').textContent).toBe('Mon, Dec 28|');
        expect(mockedGetMissingProfilesByIds).toHaveBeenCalledWith(['backup_user_id']);

        replaceStoreState(getState());

        expect(screen.getByTestId('warning').textContent).toBe('Mon, Dec 28|backup_username');
    });

    test('shows nothing until the teammate profile is loaded', () => {
        const TestComponent = () => {
            const warning = useOutOfOfficeWarning('dm_channel_id');
            return <div data-testid='warning'>{describeWarning(warning)}</div>;
        };
        const {replaceStoreState} = renderWithContext(<TestComponent/>, getState({includeTeammate: false}));

        expect(screen.getByTestId('warning').textContent).toBe('none');

        replaceStoreState(getState());

        expect(screen.getByTestId('warning').textContent).toBe('Mon, Dec 28|backup_username');
    });

    test('decides "today" in the viewer\'s timezone, not UTC or the teammate\'s timezone', () => {
        // 23:30 UTC on Dec 20 is already Dec 21 in Kiritimati (UTC+14) but still Dec 20 in UTC and in UTC-12.
        jest.setSystemTime(new Date('2026-12-20T23:30:00Z'));
        const startsDec21 = timeOffProps({...ACTIVE_WINDOW, start_date: '2026-12-21', end_date: '2026-12-28'});
        const eastViewer = renderWarning('dm_channel_id', getState({teammateProps: startsDec21, viewerTimezone: manualTimezone('Pacific/Kiritimati'), teammateTimezone: manualTimezone('Etc/GMT+12')}));
        const utcViewer = renderWarning('dm_channel_id', getState({teammateProps: startsDec21, viewerTimezone: manualTimezone('UTC'), teammateTimezone: manualTimezone('Pacific/Kiritimati')}));

        // 05:00 UTC on Dec 21 is still Dec 20 in Los Angeles but already Dec 21 in UTC and in Kiritimati.
        jest.setSystemTime(new Date('2026-12-21T05:00:00Z'));
        const endsDec20 = timeOffProps({...ACTIVE_WINDOW, start_date: '2026-12-14', end_date: '2026-12-20'});
        const westViewer = renderWarning('dm_channel_id', getState({teammateProps: endsDec20, viewerTimezone: manualTimezone('America/Los_Angeles'), teammateTimezone: manualTimezone('Pacific/Kiritimati')}));
        const utcViewerAgain = renderWarning('dm_channel_id', getState({teammateProps: endsDec20, viewerTimezone: manualTimezone('UTC'), teammateTimezone: manualTimezone('America/Los_Angeles')}));

        expect([eastViewer?.endDate, utcViewer?.endDate, westViewer?.endDate, utcViewerAgain?.endDate]).toEqual(['Mon, Dec 28', undefined, 'Sun, Dec 20', undefined]);
    });

    test('formats the end date in the viewer\'s locale, adding the year only when it differs from the viewer\'s today', () => {
        const french = renderWarning('dm_channel_id', getState({viewerLocale: 'fr'}));
        const nextYear = renderWarning('dm_channel_id', getState({teammateProps: timeOffProps({...ACTIVE_WINDOW, end_date: '2027-01-04'})}));

        expect([french?.endDate, nextYear?.endDate]).toEqual(['lun. 28 déc.', 'Mon, Jan 4, 2027']);
    });

    test('updates while mounted when the teammate\'s time off is set and then cleared in the store', () => {
        const TestComponent = () => {
            const warning = useOutOfOfficeWarning('dm_channel_id');
            return <div data-testid='warning'>{describeWarning(warning)}</div>;
        };
        const {replaceStoreState} = renderWithContext(<TestComponent/>, getState({teammateProps: {}}));
        const seen = [screen.getByTestId('warning').textContent];

        replaceStoreState(getState());
        seen.push(screen.getByTestId('warning').textContent);

        replaceStoreState(getState({teammateProps: {}}));
        seen.push(screen.getByTestId('warning').textContent);

        expect(seen).toEqual(['none', 'Mon, Dec 28|backup_username', 'none']);
    });
});
