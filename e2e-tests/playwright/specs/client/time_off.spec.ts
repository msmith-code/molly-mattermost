// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {Client4} from '@mattermost/client';
import type {TimeOff, UserProfile} from '@mattermost/types/users';

import {expect, test} from '@mattermost/playwright-lib';

let adminClient: Client4;
let userA: UserProfile;
let clientA: Client4;
let userB: UserProfile;
let clientC: Client4;

function dateFromToday(days: number) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

function storedTimeOff(user: UserProfile): TimeOff | undefined {
    const value = user.props?.timeOff;
    return value ? JSON.parse(value) : undefined;
}

test.beforeEach(async ({pw}) => {
    let team;
    ({adminClient, user: userA, userClient: clientA, team} = await pw.initSetup());

    userB = await pw.createNewUserProfile(adminClient, {prefix: 'backup'});
    await adminClient.addToTeam(team.id, userB.id);

    const userC = await pw.createNewUserProfile(adminClient, {prefix: 'teammate'});
    await adminClient.addToTeam(team.id, userC.id);
    ({client: clientC} = await pw.makeClient(userC));
});

/**
 * @objective Verify a user can set their own time off and teammates can read it from the user object
 */
test('sets own time off with a backup and teammates can see it', {tag: '@time_off'}, async () => {
    const nextWeek: TimeOff = {
        start_date: dateFromToday(7),
        end_date: dateFromToday(11),
        backup_user_id: userB.id,
        note: 'Family trip',
    };

    // # Set user A's time off as user A
    const saved = await clientA.setTimeOff(userA.id, nextWeek);

    // * The saved window is returned
    expect(saved).toEqual(nextWeek);

    // * User A's own profile has the window
    expect(storedTimeOff(await clientA.getUser(userA.id))).toEqual(nextWeek);

    // * Teammate C sees the same window on user A
    expect(storedTimeOff(await clientC.getUser(userA.id))).toEqual(nextWeek);
});

/**
 * @objective Verify only the user or an admin can change someone's time off
 */
test('only the user or an admin can change time off', {tag: '@time_off'}, async () => {
    const window: TimeOff = {
        start_date: dateFromToday(1),
        end_date: dateFromToday(2),
        backup_user_id: '',
        note: '',
    };

    // # Try to set user A's time off as teammate C
    // * The request is forbidden
    await expect(clientC.setTimeOff(userA.id, window)).rejects.toMatchObject({status_code: 403});

    // # Try to clear user A's time off as teammate C
    // * The request is forbidden
    await expect(clientC.removeTimeOff(userA.id)).rejects.toMatchObject({status_code: 403});

    // # Set user A's time off as a system admin
    const saved = await adminClient.setTimeOff(userA.id, window);

    // * The admin's change is saved on user A
    expect(saved).toEqual(window);
    expect(storedTimeOff(await clientA.getUser(userA.id))).toEqual(window);
});

/**
 * @objective Verify invalid time off is rejected with a specific error for each rule
 */
test('rejects invalid time off with distinct errors', {tag: '@time_off'}, async () => {
    const valid: TimeOff = {
        start_date: dateFromToday(7),
        end_date: dateFromToday(11),
        backup_user_id: userB.id,
        note: '',
    };

    const cases: Array<[Partial<TimeOff>, string]> = [
        [{start_date: ''}, 'model.time_off.is_valid.start_date.app_error'],
        [{end_date: '2026-02-30'}, 'model.time_off.is_valid.end_date.app_error'],
        [{start_date: dateFromToday(10), end_date: dateFromToday(9)}, 'model.time_off.is_valid.date_order.app_error'],
        [{start_date: dateFromToday(1), end_date: dateFromToday(366)}, 'model.time_off.is_valid.too_long.app_error'],
        [{start_date: dateFromToday(-10), end_date: dateFromToday(-2)}, 'model.time_off.is_valid.in_past.app_error'],
        [{note: 'a'.repeat(101)}, 'model.time_off.is_valid.note.app_error'],
        [{backup_user_id: userA.id}, 'app.time_off.backup_user_self.app_error'],
    ];

    for (const [change, errorId] of cases) {
        // # Submit an invalid window
        // * The server rejects it with the rule's error id
        await expect(clientA.setTimeOff(userA.id, {...valid, ...change})).rejects.toMatchObject({
            status_code: 400,
            server_error_id: errorId,
        });
    }

    // * Nothing was saved
    expect(storedTimeOff(await clientA.getUser(userA.id))).toBeUndefined();
});

/**
 * @objective Verify clearing time off removes it from the user object
 */
test('clears time off', {tag: '@time_off'}, async () => {
    // # Set and then clear user A's time off
    await clientA.setTimeOff(userA.id, {
        start_date: dateFromToday(3),
        end_date: dateFromToday(4),
        backup_user_id: '',
        note: '',
    });
    const result = await clientA.removeTimeOff(userA.id);

    // * The server confirms and the window is gone
    expect(result).toEqual({status: 'OK'});
    const user = await clientA.getUser(userA.id);
    expect(user.props?.timeOff).toBeUndefined();

    // # Clear again when nothing is set
    // * Clearing is idempotent
    await expect(clientA.removeTimeOff(userA.id)).resolves.toEqual({status: 'OK'});
});
