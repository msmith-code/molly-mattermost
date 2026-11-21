// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import nock from 'nock';

import type {UserProfile} from '@mattermost/types/users';

import {removeMyTimeOff, setMyTimeOff} from 'mattermost-redux/actions/time_off';
import {Client4} from 'mattermost-redux/client';

import TestHelper from '../../test/test_helper';
import configureStore from '../../test/test_store';

const STORED_WINDOW = '{"start_date":"2026-12-21","end_date":"2026-12-28","backup_user_id":"","note":"Old"}';

function makeStore(props: Record<string, string>) {
    const me: UserProfile = {...TestHelper.fakeUserWithId('me0000000000000000000000me'), props};
    const store = configureStore({
        entities: {
            users: {
                currentUserId: me.id,
                profiles: {[me.id]: me},
            },
        },
    });
    return {store, me};
}

describe('Actions.TimeOff', () => {
    beforeAll(() => {
        TestHelper.initBasic(Client4);
    });

    afterEach(() => {
        nock.cleanAll();
    });

    afterAll(() => {
        TestHelper.tearDown();
    });

    test('setMyTimeOff saves via PUT /users/me/time_off and stores the server\'s normalized window on the current user', async () => {
        const {store, me} = makeStore({customStatus: '{"text":"x"}'});
        let sentBody: unknown;
        nock(Client4.getBaseRoute()).
            put('/users/me/time_off', (body) => {
                sentBody = body;
                return true;
            }).
            reply(200, {start_date: '2026-11-23', end_date: '2026-11-27', backup_user_id: 'b00000000000000000000000bb', note: 'Family trip'});

        const result = await store.dispatch(setMyTimeOff({start_date: '2026-11-23', end_date: '2026-11-27', backup_user_id: 'b00000000000000000000000bb', note: '  Family trip  '}));

        expect(sentBody).toEqual({start_date: '2026-11-23', end_date: '2026-11-27', backup_user_id: 'b00000000000000000000000bb', note: '  Family trip  '});
        expect(result).toEqual({data: {start_date: '2026-11-23', end_date: '2026-11-27', backup_user_id: 'b00000000000000000000000bb', note: 'Family trip'}});
        expect(store.getState().entities.users.profiles[me.id].props).toEqual({
            customStatus: '{"text":"x"}',
            timeOff: '{"start_date":"2026-11-23","end_date":"2026-11-27","backup_user_id":"b00000000000000000000000bb","note":"Family trip"}',
        });
        expect(store.getState().entities.users.currentUserId).toBe(me.id);
    });

    test('setMyTimeOff returns the server error and leaves the current user unchanged', async () => {
        const {store, me} = makeStore({timeOff: STORED_WINDOW});
        nock(Client4.getBaseRoute()).
            put('/users/me/time_off').
            reply(400, {id: 'api.user.time_off.in_past.app_error', message: 'The time off has already ended.', status_code: 400});

        const result = await store.dispatch(setMyTimeOff({start_date: '2020-01-01', end_date: '2020-01-02', backup_user_id: '', note: ''}));

        expect(result.error).toMatchObject({server_error_id: 'api.user.time_off.in_past.app_error', message: 'The time off has already ended.'});
        expect(store.getState().entities.users.profiles[me.id].props).toEqual({timeOff: STORED_WINDOW});
    });

    test('removeMyTimeOff deletes via DELETE /users/me/time_off and removes props.timeOff from the current user, keeping other props', async () => {
        const {store, me} = makeStore({timeOff: STORED_WINDOW, customStatus: '{"text":"x"}'});
        nock(Client4.getBaseRoute()).
            delete('/users/me/time_off').
            reply(200, {status: 'OK'});

        const result = await store.dispatch(removeMyTimeOff());

        expect(result).toEqual({data: true});
        expect(store.getState().entities.users.profiles[me.id].props).toEqual({customStatus: '{"text":"x"}'});
    });

    test('removeMyTimeOff returns the error and leaves props.timeOff in place', async () => {
        const {store, me} = makeStore({timeOff: STORED_WINDOW});
        nock(Client4.getBaseRoute()).
            delete('/users/me/time_off').
            reply(500, {id: 'app.user.update.finding.app_error', message: 'Failed', status_code: 500});

        const result = await store.dispatch(removeMyTimeOff());

        expect(result.error).toMatchObject({server_error_id: 'app.user.update.finding.app_error'});
        expect(store.getState().entities.users.profiles[me.id].props).toEqual({timeOff: STORED_WINDOW});
    });
});
