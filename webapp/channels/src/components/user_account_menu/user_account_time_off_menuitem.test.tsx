// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';

import type {UserProfile} from '@mattermost/types/users';
import type {DeepPartial} from '@mattermost/types/utilities';

import {UserTypes} from 'mattermost-redux/action_types';
import {Client4} from 'mattermost-redux/client';

import * as modalActions from 'actions/views/modals';

import TimeOffModal from 'components/time_off_modal';

import {act, renderWithContext, screen, userEvent, waitFor} from 'tests/react_testing_utils';
import {ModalIdentifiers, WindowSizes} from 'utils/constants';
import {TestHelper} from 'utils/test_helper';

import type {GlobalState} from 'types/store';

import UserAccountTimeOffMenuItems from './user_account_time_off_menuitem';

const ME_ID = 'me0000000000000000000000me';

type Timezone = {useAutomaticTimezone: string; automaticTimezone: string; manualTimezone: string};
const UTC: Timezone = {useAutomaticTimezone: 'false', automaticTimezone: '', manualTimezone: 'UTC'};

function timeOffWindow(start: string, end: string) {
    return JSON.stringify({start_date: start, end_date: end, backup_user_id: '', note: ''});
}

function makeMe(props: Record<string, string>, timezone: Timezone = UTC, locale = 'en'): UserProfile {
    return TestHelper.getUserMock({id: ME_ID, props, timezone, locale});
}

function stateWith(me: UserProfile): DeepPartial<GlobalState> {
    return {
        entities: {
            users: {currentUserId: me.id, profiles: {[me.id]: me}},
        },

        // In the mobile view, menu items run onClick right away instead of after the menu closes.
        views: {browser: {windowSize: WindowSizes.MOBILE_VIEW}},
    };
}

// Fakes only Date, so userEvent and react-bootstrap timers keep working.
function setNow(iso: string) {
    jest.useFakeTimers({doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout']});
    jest.setSystemTime(new Date(iso));
}

function menuItem(name: RegExp | string): HTMLElement {
    const el = screen.queryByRole('menuitem', {name});
    expect(el).not.toBeNull();
    return el as HTMLElement;
}

function visibleLabels() {
    return {
        set: screen.queryByText('Set time off') !== null,
        out: screen.queryByText('Out of office') !== null,
        clear: screen.queryByText('Clear time off') !== null,
    };
}

describe('UserAccountTimeOffMenuItems', () => {
    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    test('shows "Set time off" and no clear option when no time off is stored', () => {
        setNow('2026-12-01T12:00:00Z');
        renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({})));

        expect(visibleLabels()).toEqual({set: true, out: false, clear: false});
    });

    test('treats malformed stored time off as none', () => {
        setNow('2026-12-01T12:00:00Z');
        renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({timeOff: '{not json'})));
        expect(visibleLabels()).toEqual({set: true, out: false, clear: false});
    });

    test('shows "Out of office", "Until Mon, Dec 28" and "Clear time off" when time off is set', () => {
        setNow('2026-12-01T12:00:00Z');
        renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({timeOff: timeOffWindow('2026-12-21', '2026-12-28')})));

        expect(visibleLabels()).toEqual({set: false, out: true, clear: true});
        expect(screen.queryByText('Until Mon, Dec 28')).toBeInTheDocument();
    });

    test('a window that ended before today in the user\'s timezone shows "Set time off"; one ending today still shows', () => {
        setNow('2026-12-29T12:00:00Z');
        const newYork = {useAutomaticTimezone: 'false', automaticTimezone: '', manualTimezone: 'America/New_York'};

        const ended = renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({timeOff: timeOffWindow('2026-12-21', '2026-12-28')}, newYork)));
        const endedLabels = visibleLabels();
        ended.unmount();

        renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({timeOff: timeOffWindow('2026-12-21', '2026-12-29')}, newYork)));

        expect([endedLabels, visibleLabels()]).toEqual([
            {set: true, out: false, clear: false},
            {set: false, out: true, clear: true},
        ]);
        expect(screen.queryByText('Until Tue, Dec 29')).toBeInTheDocument();
    });

    test('"today" comes from the user\'s manual timezone setting, east of UTC', () => {
        // 2026-12-31T20:00Z is already 2027-01-01 in Pacific/Kiritimati (UTC+14), still 2026-12-31 in UTC.
        setNow('2026-12-31T20:00:00Z');
        const kiritimati = {useAutomaticTimezone: 'false', automaticTimezone: 'Etc/UTC', manualTimezone: 'Pacific/Kiritimati'};

        const ended = renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({timeOff: timeOffWindow('2026-12-28', '2026-12-31')}, kiritimati)));
        const endedLabels = visibleLabels();
        ended.unmount();

        renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({timeOff: timeOffWindow('2027-01-02', '2027-01-04')}, kiritimati)));

        expect(endedLabels).toEqual({set: true, out: false, clear: false});
        expect(visibleLabels()).toEqual({set: false, out: true, clear: true});
        expect(screen.queryByText('Until Mon, Jan 4')).toBeInTheDocument();
    });

    test('"today" comes from the user\'s automatic timezone, west of UTC', () => {
        // 2027-01-01T05:00Z is still 2026-12-31 in Etc/GMT+12 (UTC-12), already 2027-01-01 in UTC.
        setNow('2027-01-01T05:00:00Z');
        const westmost = {useAutomaticTimezone: 'true', automaticTimezone: 'Etc/GMT+12', manualTimezone: 'Asia/Tokyo'};

        renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({timeOff: timeOffWindow('2026-12-28', '2026-12-31')}, westmost)));

        expect(visibleLabels()).toEqual({set: false, out: true, clear: true});
        expect(screen.queryByText('Until Thu, Dec 31')).toBeInTheDocument();
    });

    test('formats the end date in the user\'s language setting', () => {
        setNow('2026-12-01T12:00:00Z');
        renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({timeOff: timeOffWindow('2026-12-21', '2026-12-28')}, UTC, 'fr')));

        expect(screen.queryByText(/lun\. 28 déc\./)).toBeInTheDocument();
    });

    test('"Set time off" opens the time off modal', async () => {
        setNow('2026-12-01T12:00:00Z');
        const openModal = jest.spyOn(modalActions, 'openModal');
        renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({})));

        await userEvent.click(menuItem(/Set time off/));

        expect(openModal).toHaveBeenCalledWith(expect.objectContaining({modalId: ModalIdentifiers.TIME_OFF, dialogType: TimeOffModal}));
    });

    test('"Out of office" opens the same modal for editing', async () => {
        setNow('2026-12-01T12:00:00Z');
        const openModal = jest.spyOn(modalActions, 'openModal');
        renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({timeOff: timeOffWindow('2026-12-21', '2026-12-28')})));

        await userEvent.click(menuItem(/Out of office/));

        expect(openModal).toHaveBeenCalledWith(expect.objectContaining({modalId: ModalIdentifiers.TIME_OFF, dialogType: TimeOffModal}));
    });

    test('"Clear time off" sends DELETE /users/me/time_off and the item returns to "Set time off" without a reload', async () => {
        setNow('2026-12-01T12:00:00Z');
        const removeUserTimeOff = jest.spyOn(Client4, 'removeUserTimeOff').mockResolvedValue({status: 'OK'});
        renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({timeOff: timeOffWindow('2026-12-21', '2026-12-28')})));
        expect(visibleLabels()).toEqual({set: false, out: true, clear: true});

        await userEvent.click(menuItem(/Clear time off/));

        expect(removeUserTimeOff).toHaveBeenCalledWith('me');
        await waitFor(() => expect(visibleLabels()).toEqual({set: true, out: false, clear: false}));
    });

    test('a failed clear keeps "Out of office" and shows the error in the error bar', async () => {
        setNow('2026-12-01T12:00:00Z');
        const removeUserTimeOff = jest.spyOn(Client4, 'removeUserTimeOff').mockRejectedValue({message: 'Something went wrong.', status_code: 500});
        const {store} = renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(makeMe({timeOff: timeOffWindow('2026-12-21', '2026-12-28')})));

        await userEvent.click(menuItem(/Clear time off/));

        expect(removeUserTimeOff).toHaveBeenCalledWith('me');
        await waitFor(() => expect(store.getState().errors).toEqual([expect.objectContaining({displayable: true, error: expect.objectContaining({message: 'Something went wrong.'})})]));
        expect(visibleLabels()).toEqual({set: false, out: true, clear: true});
    });

    test('updates while mounted when the current user changes elsewhere', async () => {
        setNow('2026-12-01T12:00:00Z');
        const me = makeMe({});
        const {store} = renderWithContext(<UserAccountTimeOffMenuItems/>, stateWith(me));
        const before = visibleLabels();

        act(() => {
            store.dispatch({type: UserTypes.RECEIVED_ME, data: {...me, props: {timeOff: timeOffWindow('2026-12-21', '2026-12-28')}}});
        });

        expect(before).toEqual({set: true, out: false, clear: false});
        expect(visibleLabels()).toEqual({set: false, out: true, clear: true});
    });
});
