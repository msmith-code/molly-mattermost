// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {APIRequestContext, Page} from '@playwright/test';
import type {Client4} from '@mattermost/client';
import type {UserProfile} from '@mattermost/types/users';

import {expect, test, testConfig} from '@mattermost/playwright-lib';

type TimeOffBody = {start_date: string; end_date: string; backup_user_id: string; note: string};

// 100 code points, the server's limit: a line break and a word too long for the card's width.
const LONG_NOTE = 'Family trip\n' + 'x'.repeat(88);

// The card decides "today" from the viewer's own timezone setting and formats dates in the viewer's locale,
// so pin both instead of relying on the runner's.
async function pinTimezoneAndLocale(adminClient: Client4, user: UserProfile) {
    await adminClient.patchUser({
        id: user.id,
        locale: 'en',
        timezone: {useAutomaticTimezone: 'false', automaticTimezone: '', manualTimezone: 'Etc/UTC'},
    });
}

async function freezeClock(page: Page, instant: Date) {
    await page.clock.setFixedTime(instant);
}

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

// The viewers are pinned to UTC and English, so the card should show the end date like "Fri, Dec 25".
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
 * @objective Verify the RMFB-2 journey: the profile card shows "Out of office" with the end date, backup and note while the person's time off is active, hides it for people without time off, updates an open card when the window moves away and back, keeps the note's line break without cutting it off, and shows it on your own card.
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
    await pinTimezoneAndLocale(adminClient, userA);
    await pinTimezoneAndLocale(adminClient, userC);
    const {client: clientA} = await pw.makeClient(userA);
    const {client: clientD} = await pw.makeClient(userD);
    const postA = await clientA.createPost({channel_id: channel.id, message: 'Hello from A'} as any);
    const postD = await clientD.createPost({channel_id: channel.id, message: 'Hello from D'} as any);

    // Noon UTC of the run's date, so no step lands near midnight; the browsers' clocks are frozen at it.
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12));
    const activeWindow = {
        start_date: isoDate(today),
        end_date: isoDate(nextFriday(today)),
        backup_user_id: userB.id,
        note: 'Family trip',
    };

    // # 1. Give A active time off from today through next Friday, with B as backup and a note
    await setTimeOff(request, clientA.getToken(), activeWindow);

    // # 2. Sign in as C, open the channel and click A's avatar
    const {channelsPage, page: pageC} = await pw.testBrowser.login(userC);
    await freezeClock(pageC, today);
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

    // # 5. With A's card open, move A's window to start next month
    popover = await channelsPage.openProfilePopover(await channelsPage.centerView.getPostById(postA.id));
    await expect(popover.container.getByRole('group', {name: 'Out of office'})).toBeVisible();
    const nextMonth = firstOfNextMonth(today);
    await setTimeOff(request, clientA.getToken(), {
        ...activeWindow,
        start_date: isoDate(nextMonth),
        end_date: isoDate(addDays(nextMonth, 4)),
    });

    // * The section disappears from the open card, without reopening it
    await expect(popover.container.getByText(`@${userA.username}`, {exact: true})).toBeVisible();
    await expect(popover.container.getByRole('group', {name: 'Out of office'})).toHaveCount(0);
    await testInfo.attach('03-future-window-hidden-on-a', {body: await popover.container.screenshot(), contentType: 'image/png'});

    // # Restore A's active window with a 100-code-point note that has a line break and a long word
    await setTimeOff(request, clientA.getToken(), {...activeWindow, note: LONG_NOTE});

    // * The section comes back on the open card, and the note keeps its line break and isn't cut off
    const restored = popover.container.getByRole('group', {name: 'Out of office'});
    await expect(restored).toBeVisible();
    const note = restored.locator('.user-popover__time-off-note');
    expect(await note.evaluate((el: HTMLElement) => el.innerText)).toBe(LONG_NOTE);
    expect(await note.evaluate((el: HTMLElement) => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await restored.evaluate((el: HTMLElement) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await testInfo.attach('04-restored-long-note-on-a', {body: await popover.container.screenshot(), contentType: 'image/png'});
    await popover.close();

    // # 6. Sign in as A and open your own card
    const {channelsPage: pageA, page: browserPageA} = await pw.testBrowser.login(userA);
    await freezeClock(browserPageA, today);
    await pageA.goto(team.name, channel.name);
    await pageA.toBeVisible();
    const ownPopover = await pageA.openProfilePopover(await pageA.centerView.getPostById(postA.id));

    // * Your own card shows the section too
    const ownSection = ownPopover.container.getByRole('group', {name: 'Out of office'});
    await expect(ownSection).toBeVisible();
    await expect(ownSection.getByText(`Backup: @${userB.username}`)).toBeVisible();
    await testInfo.attach('05-own-card-on-a', {body: await ownPopover.container.screenshot(), contentType: 'image/png'});
});
