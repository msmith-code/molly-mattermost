// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {APIRequestContext} from '@playwright/test';
import type {Client4} from '@mattermost/client';
import type {Post} from '@mattermost/types/posts';

import {expect, test, testConfig} from '@mattermost/playwright-lib';

// RMFB-5 changes no UI, so this spec drives the API the way an integrator would, against the
// running server with real sessions.

// A's timezone is pinned so the expected dates don't depend on the runner's clock or zone.
const TIME_ZONE = 'Pacific/Kiritimati';

function localDate(now: Date, timeZone: string, offsetDays = 0) {
    const today = new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(now);
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + offsetDays);
    return date.toISOString().slice(0, 10);
}

function formatEndDate(date: string, today: string) {
    const options: Intl.DateTimeFormatOptions = {timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric'};
    if (date.slice(0, 4) !== today.slice(0, 4)) {
        options.year = 'numeric';
    }
    return new Intl.DateTimeFormat('en-US', options).format(new Date(`${date}T00:00:00Z`));
}

async function timeOffRequest(request: APIRequestContext, token: string, method: 'PUT' | 'DELETE', userId: string, body?: object) {
    const response = await request.fetch(`${testConfig.baseURL}/api/v4/users/${userId}/time_off`, {
        method,
        headers: {Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest'},
        data: body,
        failOnStatusCode: false,
    });
    expect(response.status()).toBe(200);
}

async function autoReplies(client: Client4, channelId: string): Promise<Post[]> {
    const list = await client.getPosts(channelId, 0, 200);
    return list.order.map((id) => list.posts[id]).filter((post) => (post.type as string) === 'system_auto_responder');
}

/**
 * @objective Verify the RMFB-5 journey: a DM to someone whose time off is active gets one automatic reply per day from them, threaded under the message, naming their backup; once the time off is cleared, DMs get no reply.
 *
 * @precondition
 * A running server reachable at PW_BASE_URL with a system admin whose credentials are in PW_ADMIN_USERNAME and PW_ADMIN_PASSWORD.
 */
test('automatic reply while someone is out', {tag: '@time_off'}, async ({pw, request}) => {
    // # Set up A (out), backup B, and senders C and D on one team
    const {adminClient} = await pw.getAdminClient();
    const team = await pw.createNewTeam(adminClient);
    const [userA, userB, userC, userD] = await Promise.all([
        pw.createNewUserProfile(adminClient),
        pw.createNewUserProfile(adminClient),
        pw.createNewUserProfile(adminClient),
        pw.createNewUserProfile(adminClient),
    ]);
    for (const user of [userA, userB, userC, userD]) {
        await adminClient.addToTeam(team.id, user.id);
    }
    const {client: clientA} = await pw.makeClient(userA);
    const {client: clientC} = await pw.makeClient(userC);
    const {client: clientD} = await pw.makeClient(userD);
    await clientA.patchMe({timezone: {useAutomaticTimezone: 'false', automaticTimezone: '', manualTimezone: TIME_ZONE}});

    const now = new Date();
    const today = localDate(now, TIME_ZONE);
    const endDate = localDate(now, TIME_ZONE, 3);

    // # 1. Give A active time off with backup B
    await timeOffRequest(request, clientA.getToken(), 'PUT', userA.id, {
        start_date: localDate(now, TIME_ZONE, -1),
        end_date: endDate,
        backup_user_id: userB.id,
        note: '',
    });

    // # 2. As C, send A a DM
    const dm = await clientC.createDirectChannel([userC.id, userA.id]);
    const first = await clientC.createPost({channel_id: dm.id, message: 'Are you around?'});

    // * An automatic reply from A appears in the thread, with the end date and @B
    await expect.poll(async () => (await autoReplies(clientC, dm.id)).length, {timeout: 10000}).toBe(1);
    const [reply] = await autoReplies(clientC, dm.id);
    expect(reply.message).toBe(
        `I'm out of office until ${formatEndDate(endDate, today)}. For anything urgent, contact @${userB.username}.`,
    );
    expect(reply.user_id).toBe(userA.id);

    // * 5. GET /channels/{dm}/posts shows type system_auto_responder and root_id set to C's message
    expect(reply.type as string).toBe('system_auto_responder');
    expect(reply.root_id).toBe(first.id);

    // # 3. Send a second DM the same day
    await clientC.createPost({channel_id: dm.id, message: 'Still there?'});
    await new Promise((resolve) => setTimeout(resolve, 3000));

    // * No second automatic reply
    expect(await autoReplies(clientC, dm.id)).toHaveLength(1);

    // # 4. Clear A's time off, then DM A from D, whom A hasn't replied to today
    await timeOffRequest(request, clientA.getToken(), 'DELETE', userA.id);
    const dmD = await clientD.createDirectChannel([userD.id, userA.id]);
    await clientD.createPost({channel_id: dmD.id, message: 'Are you back?'});
    await new Promise((resolve) => setTimeout(resolve, 3000));

    // * No automatic reply
    expect(await autoReplies(clientD, dmD.id)).toHaveLength(0);
});
