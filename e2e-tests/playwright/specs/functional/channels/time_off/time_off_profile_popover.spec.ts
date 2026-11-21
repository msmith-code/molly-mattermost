// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {APIRequestContext} from '@playwright/test';

import {expect, test, testConfig} from '@mattermost/playwright-lib';

type TimeOffBody = {start_date: string; end_date: string; backup_user_id: string; note: string};

function isoDate(date: Date) {
    return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number) {
    const copy = new Date(date);
    copy.setUTCDate(copy.getUTCDate() + days);
    return copy;
}

// The next Friday strictly after today, in UTC.
function nextFriday(today: Date) {
    return addDays(today, (5 - today.getUTCDay() + 7) % 7 || 7);
}

function firstOfNextMonth(today: Date) {
    return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
}

// The browser runs in UTC with an English locale, so the card should show the end date like "Fri, Dec 25".
function expectedEndDate(endDate: Date, today: Date) {
    const options: Intl.DateTimeFormatOptions = {weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'};
    if (endDate.getUTCFullYear() !== today.getUTCFullYear()) {
        options.year = 'numeric';
    }
    return new Intl.DateTimeFormat('en', options).format(endDate);
}

async function setTimeOff(request: APIRequestContext, token: string, body: TimeOffBody) {
    const response = await request.fetch(`${testConfig.baseURL}/api/v4/users/me/time_off`, {
        method: 'PUT',
        headers: {Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest'},
        data: body,
        failOnStatusCode: false,
    });
    expect(response.status()).toBe(200);
}

/**
 * @objective Verify the RMFB-2 journey: the profile card shows "Out of office" with the end date, backup and note while the person's time off is active, hides it for people without time off or with a future window, and shows it on your own card.
 *
 * @precondition
 * A running server reachable at PW_BASE_URL with a system admin whose credentials are in PW_ADMIN_USERNAME and PW_ADMIN_PASSWORD.
 */
test('profile card shows out of office with end date, backup and note while time off is active', {tag: '@time_off'}, async ({pw, request}, testInfo) => {
    // # Set up A (out of office), B (backup), C (viewer) and D (no time off) in one channel; A and D post
    const {adminClient} = await pw.getAdminClient();
    const team = await pw.createNewTeam(adminClient);
    const channel = await adminClient.createChannel(
        pw.random.channel({teamId: team.id, name: 'time-off', displayName: 'Time Off'}),
    );
    const [userA, userB, userC, userD] = await Promise.all([
        pw.createNewUserProfile(adminClient),
        pw.createNewUserProfile(adminClient),
        pw.createNewUserProfile(adminClient),
        pw.createNewUserProfile(adminClient),
    ]);
    for (const user of [userA, userB, userC, userD]) {
        await adminClient.addToTeam(team.id, user.id);
        await adminClient.addToChannel(user.id, channel.id);
    }
    const {client: clientA} = await pw.makeClient(userA);
    const {client: clientD} = await pw.makeClient(userD);
    const postA = await clientA.createPost({channel_id: channel.id, message: 'Hello from A'} as any);
    const postD = await clientD.createPost({channel_id: channel.id, message: 'Hello from D'} as any);

    const today = new Date();
    const activeWindow = {
        start_date: isoDate(today),
        end_date: isoDate(nextFriday(today)),
        backup_user_id: userB.id,
        note: 'Family trip',
    };

    // # 1. Give A active time off from today through next Friday, with B as backup and a note
    await setTimeOff(request, clientA.getToken(), activeWindow);

    // # 2. Sign in as C, open the channel and click A's avatar
    const {channelsPage} = await pw.testBrowser.login(userC);
    await channelsPage.goto(team.name, channel.name);
    await channelsPage.toBeVisible();
    let popover = await channelsPage.openProfilePopover(await channelsPage.centerView.getPostById(postA.id));

    // * 3. The card shows "Out of office", the end date, the backup and the note
    const section = popover.container.getByRole('group', {name: 'Out of office'});
    await expect(section).toBeVisible();
    await expect(section.getByText(`Until ${expectedEndDate(nextFriday(today), today)}`)).toBeVisible();
    await expect(section.getByText(`Backup: @${userB.username}`)).toBeVisible();
    await expect(section.getByText('Family trip')).toBeVisible();
    await testInfo.attach('01-out-of-office-on-a', {body: await popover.container.screenshot(), contentType: 'image/png'});
    await popover.close();

    // # 4. Open the card of D, who has no time off
    popover = await channelsPage.openProfilePopover(await channelsPage.centerView.getPostById(postD.id));

    // * There is no "Out of office" section
    await expect(popover.container.getByText(`@${userD.username}`, {exact: true})).toBeVisible();
    await expect(popover.container.getByRole('group', {name: 'Out of office'})).toHaveCount(0);
    await testInfo.attach('02-no-section-on-d', {body: await popover.container.screenshot(), contentType: 'image/png'});
    await popover.close();

    // # 5. Move A's window to start next month, then reopen A's card
    const nextMonth = firstOfNextMonth(today);
    await setTimeOff(request, clientA.getToken(), {
        ...activeWindow,
        start_date: isoDate(nextMonth),
        end_date: isoDate(addDays(nextMonth, 4)),
    });
    popover = await channelsPage.openProfilePopover(await channelsPage.centerView.getPostById(postA.id));

    // * The section disappears
    await expect(popover.container.getByText(`@${userA.username}`, {exact: true})).toBeVisible();
    await expect(popover.container.getByRole('group', {name: 'Out of office'})).toHaveCount(0);
    await testInfo.attach('03-future-window-hidden-on-a', {body: await popover.container.screenshot(), contentType: 'image/png'});
    await popover.close();

    // # 6. Restore A's active window, sign in as A and open your own card
    await setTimeOff(request, clientA.getToken(), activeWindow);
    const {channelsPage: pageA} = await pw.testBrowser.login(userA);
    await pageA.goto(team.name, channel.name);
    await pageA.toBeVisible();
    const ownPopover = await pageA.openProfilePopover(await pageA.centerView.getPostById(postA.id));

    // * Your own card shows the section too
    const ownSection = ownPopover.container.getByRole('group', {name: 'Out of office'});
    await expect(ownSection).toBeVisible();
    await expect(ownSection.getByText(`Backup: @${userB.username}`)).toBeVisible();
    await testInfo.attach('04-own-card-on-a', {body: await ownPopover.container.screenshot(), contentType: 'image/png'});
});
