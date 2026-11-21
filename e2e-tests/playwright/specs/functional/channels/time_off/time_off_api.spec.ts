// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {APIRequestContext} from '@playwright/test';

import {expect, test, testConfig} from '@mattermost/playwright-lib';
import type {PlaywrightExtended} from '@mattermost/playwright-lib';

// RMFB-1 has no UI, so this spec drives the time-off API the way an integrator would,
// against the running server with real sessions.

type TimeOffBody = {start_date?: string; end_date?: string; backup_user_id?: string; note?: string};

function isoDate(date: Date) {
    return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number) {
    const copy = new Date(date);
    copy.setUTCDate(copy.getUTCDate() + days);
    return copy;
}

// A well-formed user id (26 lowercase alphanumerics) that no user has.
function randomUserId() {
    const alphabet = 'abcdefghijkmnopqrstuwxyz13456789';
    return Array.from({length: 26}, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

function nextMondayToFriday(): {start_date: string; end_date: string} {
    const today = new Date();
    const daysUntilMonday = (8 - today.getUTCDay()) % 7 || 7;
    const monday = addDays(today, daysUntilMonday);
    return {start_date: isoDate(monday), end_date: isoDate(addDays(monday, 4))};
}

// Builds the team and user A directly instead of pw.initSetup(), which rewrites server config
// that some local servers refuse to change.
async function setupTimeOffUsers(pw: PlaywrightExtended) {
    const {adminClient} = await pw.getAdminClient();
    const team = await pw.createNewTeam(adminClient);
    const userA = await pw.createNewUserProfile(adminClient);
    await adminClient.addToTeam(team.id, userA.id);
    const {client: clientA} = await pw.makeClient(userA);
    return {adminClient, userA, clientA, team};
}

async function timeOffRequest(
    request: APIRequestContext,
    baseURL: string,
    token: string,
    method: 'PUT' | 'DELETE',
    userId: string,
    body?: TimeOffBody,
) {
    return request.fetch(`${baseURL}/api/v4/users/${userId}/time_off`, {
        method,
        headers: {Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest'},
        data: body,
        failOnStatusCode: false,
    });
}

/**
 * @objective Verify the RMFB-1 time-off API journey: a user sets and clears their own time off, teammates see it on the user object, other users cannot change it, and a system admin can set it on someone's behalf.
 *
 * @precondition
 * A running server reachable at PW_BASE_URL with a system admin whose credentials are in PW_ADMIN_USERNAME and PW_ADMIN_PASSWORD.
 */
test('time-off API journey for self, teammates and admins', {tag: '@time_off'}, async ({pw, request}) => {
    const baseURL = testConfig.baseURL;

    // # Set up user A, backup B and teammate C on the same team
    const {adminClient, userA, clientA, team} = await setupTimeOffUsers(pw);
    const userB = await pw.createNewUserProfile(adminClient);
    const userC = await pw.createNewUserProfile(adminClient);
    await adminClient.addToTeam(team.id, userB.id);
    await adminClient.addToTeam(team.id, userC.id);
    const {client: clientC} = await pw.makeClient(userC);
    const tokenA = clientA.getToken();
    const tokenC = clientC.getToken();
    const tokenAdmin = adminClient.getToken();

    const window = {...nextMondayToFriday(), backup_user_id: userB.id, note: 'Family trip'};

    // # 1. As A, set your own time off with B as backup
    const setOwn = await timeOffRequest(request, baseURL, tokenA, 'PUT', userA.id, window);

    // * The API returns 200 with the saved window
    expect(setOwn.status()).toBe(200);
    expect(await setOwn.json()).toEqual(window);

    // * A's user object carries the window in props.timeOff
    const selfView = await clientA.getUser(userA.id);
    expect(JSON.parse(selfView.props?.timeOff ?? 'null')).toEqual(window);

    // # 2. As C, read A's user object
    const teammateView = await clientC.getUser(userA.id);

    // * C sees the same window
    expect(JSON.parse(teammateView.props?.timeOff ?? 'null')).toEqual(window);

    // # 3. As C, try to set A's time off
    const forbidden = await timeOffRequest(request, baseURL, tokenC, 'PUT', userA.id, nextMondayToFriday());

    // * The API refuses with 403
    expect(forbidden.status()).toBe(403);

    // # 4. As a system admin, set A's time off on A's behalf
    const onBehalf = {...nextMondayToFriday(), backup_user_id: '', note: 'Set by HR'};
    const adminSet = await timeOffRequest(request, baseURL, tokenAdmin, 'PUT', userA.id, onBehalf);

    // * The API returns 200 and the window is replaced
    expect(adminSet.status()).toBe(200);
    expect(JSON.parse((await clientC.getUser(userA.id)).props?.timeOff ?? 'null')).toEqual(onBehalf);

    // # 6. As A, clear the time off
    const cleared = await timeOffRequest(request, baseURL, tokenA, 'DELETE', 'me');

    // * The API returns 200 {"status":"OK"} and props.timeOff is gone
    expect(cleared.status()).toBe(200);
    expect(await cleared.json()).toEqual({status: 'OK'});
    expect((await clientC.getUser(userA.id)).props?.timeOff).toBeUndefined();

    // # Clear again when nothing is set
    const clearedAgain = await timeOffRequest(request, baseURL, tokenA, 'DELETE', 'me');

    // * Clearing is idempotent
    expect(clearedAgain.status()).toBe(200);
});

/**
 * @objective Verify that every invalid time-off window from RMFB-1 criterion 4 is rejected with 400 and its own error id, and that backup errors do not reveal why a backup is unusable.
 *
 * @precondition
 * A running server reachable at PW_BASE_URL with a system admin whose credentials are in PW_ADMIN_USERNAME and PW_ADMIN_PASSWORD.
 */
test('time-off API rejects invalid windows with distinct error ids', {tag: '@time_off'}, async ({pw, request}) => {
    const baseURL = testConfig.baseURL;

    // # Set up user A and a deactivated user on the same team
    const {adminClient, userA, clientA, team} = await setupTimeOffUsers(pw);
    const deactivated = await pw.createNewUserProfile(adminClient);
    await adminClient.addToTeam(team.id, deactivated.id);
    await adminClient.updateUserActive(deactivated.id, false);
    const token = clientA.getToken();

    const today = new Date();
    const date = (days: number) => isoDate(addDays(today, days));
    const valid = {start_date: date(1), end_date: date(5)};

    const cases: Array<[string, TimeOffBody, string]> = [
        ['missing start date', {end_date: date(5)}, 'api.user.time_off.invalid_start_date.app_error'],
        [
            'start date not a real date',
            {start_date: '2026-02-30', end_date: date(5)},
            'api.user.time_off.invalid_start_date.app_error',
        ],
        ['missing end date', {start_date: date(1)}, 'api.user.time_off.invalid_end_date.app_error'],
        ['end before start', {start_date: date(5), end_date: date(1)}, 'api.user.time_off.end_before_start.app_error'],
        ['longer than 365 days', {start_date: date(1), end_date: date(366)}, 'api.user.time_off.too_long.app_error'],
        ['already over everywhere', {start_date: date(-10), end_date: date(-2)}, 'api.user.time_off.in_past.app_error'],
        ['note over 100 code points', {...valid, note: '😀'.repeat(101)}, 'api.user.time_off.note_too_long.app_error'],
        ['backup id is not an id', {...valid, backup_user_id: 'nope'}, 'api.user.time_off.backup_invalid.app_error'],
        [
            'backup is the same person',
            {...valid, backup_user_id: userA.id},
            'api.user.time_off.backup_is_self.app_error',
        ],
        [
            'backup does not exist',
            {...valid, backup_user_id: randomUserId()},
            'api.user.time_off.backup_unavailable.app_error',
        ],
        [
            'backup is deactivated',
            {...valid, backup_user_id: deactivated.id},
            'api.user.time_off.backup_unavailable.app_error',
        ],
    ];

    const backupMessages: string[] = [];
    for (const [name, body, errorId] of cases) {
        // # Send the invalid window
        const response = await timeOffRequest(request, baseURL, token, 'PUT', userA.id, body);

        // * The API rejects it with 400 and the expected error id
        expect(response.status(), name).toBe(400);
        const error = await response.json();
        expect(error.id, name).toBe(errorId);

        if (errorId === 'api.user.time_off.backup_unavailable.app_error') {
            backupMessages.push(error.message);
        }
    }

    // * Unusable backups all get the same message, whatever the cause
    expect(new Set(backupMessages).size).toBe(1);

    // * A note of 100 emoji is accepted, because the limit counts code points
    const atLimit = await timeOffRequest(request, baseURL, token, 'PUT', userA.id, {...valid, note: '😀'.repeat(100)});
    expect(atLimit.status()).toBe(200);
});
