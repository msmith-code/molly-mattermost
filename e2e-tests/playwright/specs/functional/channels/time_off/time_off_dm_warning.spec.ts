// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {APIRequestContext} from '@playwright/test';

import {expect, test, testConfig} from '@mattermost/playwright-lib';

// The viewer's timezone is pinned to UTC+14 (no daylight saving), so at the frozen browser time the
// viewer's date is a day ahead of UTC: code that decided "today" in UTC or the browser's zone would hide the notice.
const VIEWER_TIMEZONE = 'Pacific/Kiritimati';
const VIEWER_UTC_OFFSET = '+14:00';

function dateInZone(instant: Date, timeZone: string) {
    const parts = new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
}

function addDays(date: string, days: number) {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

// The viewer's locale is pinned to English, so the end date reads like "Mon, Dec 28" (with the year when it differs).
function expectedEndDate(endDate: string, today: string) {
    const [year, month, day] = endDate.split('-').map(Number);
    const options: Intl.DateTimeFormatOptions = {weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'};
    if (endDate.slice(0, 4) !== today.slice(0, 4)) {
        options.year = 'numeric';
    }
    return new Intl.DateTimeFormat('en', options).format(new Date(Date.UTC(year, month - 1, day)));
}

async function timeOffRequest(request: APIRequestContext, token: string, method: 'PUT' | 'DELETE', body?: object) {
    const response = await request.fetch(`${testConfig.baseURL}/api/v4/users/me/time_off`, {
        method,
        headers: {Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest'},
        data: body,
        failOnStatusCode: false,
    });
    expect(response.status()).toBe(200);
}

/**
 * @objective Verify the RMFB-3 journey: in a DM with a person whose time off is active for the viewer today, a notice above the message box shows their name, end date and backup, replaces the Do Not Disturb notice, never blocks sending, disappears without a reload when the time off is cleared, and doesn't appear in a DM with someone who has no time off.
 *
 * @precondition
 * A running server reachable at PW_BASE_URL with a system admin whose credentials are in PW_ADMIN_USERNAME and PW_ADMIN_PASSWORD.
 */
test('DM composer warns that the person is out of office with their backup, and updates without a reload', {tag: '@time_off'}, async ({pw, request}, testInfo) => {
    // # Set up A (out of office, Do Not Disturb), B (backup, no time off) and C (viewer) on one team
    const {adminClient} = await pw.getAdminClient();
    const team = await pw.createNewTeam(adminClient);
    const [userA, userB, userC] = await Promise.all([
        pw.createNewUserProfile(adminClient),
        pw.createNewUserProfile(adminClient),
        pw.createNewUserProfile(adminClient),
    ]);
    for (const user of [userA, userB, userC]) {
        await adminClient.addToTeam(team.id, user.id);
    }
    const {client: clientA} = await pw.makeClient(userA);
    const {client: clientC} = await pw.makeClient(userC);

    // # Pin the viewer's timezone, locale and name display, so the expected text doesn't depend on the runner
    await clientC.patchMe({
        locale: 'en',
        timezone: {useAutomaticTimezone: 'false', automaticTimezone: '', manualTimezone: VIEWER_TIMEZONE},
    });
    // # Open the DM with A in C's sidebar beforehand, so the webapp loads A's status when C signs in
    const dm = await clientC.createDirectChannel([userC.id, userA.id]);
    await clientC.savePreferences(userC.id, [
        {user_id: userC.id, category: 'display_settings', name: 'name_format', value: 'username'},
        {user_id: userC.id, category: 'direct_channel_show', name: userA.id, value: 'true'},
    ]);

    const today = dateInZone(new Date(), VIEWER_TIMEZONE);
    const endDate = addDays(today, 7);

    // # 1. Give A active time off from today through a week from today (viewer's date), with B as backup; set A to Do Not Disturb
    await timeOffRequest(request, clientA.getToken(), 'PUT', {
        start_date: today,
        end_date: endDate,
        backup_user_id: userB.id,
        note: 'Family trip',
    });
    await clientA.updateStatus({user_id: userA.id, status: 'dnd'} as any);

    // # 2. Sign in as C with the browser clock frozen at noon of the viewer's today, and open the DM with A
    const {page, channelsPage} = await pw.testBrowser.login(userC);
    await page.clock.setFixedTime(new Date(`${today}T12:00:00${VIEWER_UTC_OFFSET}`));
    await channelsPage.goto(team.name, `@${userA.username}`);
    await channelsPage.toBeVisible();

    // * The notice shows A's name, the end date and @B, and the Do Not Disturb notice is not shown
    const notice = page.getByTestId('out-of-office-warning');
    await expect(notice).toHaveText(
        `${userA.username} is out of office until ${expectedEndDate(endDate, today)}. Backup: @${userB.username}`,
    );
    await expect(page.locator('.DoNotDisturbWarning')).toHaveCount(0);
    await testInfo.attach('01-dm-with-a-shows-out-of-office', {body: await page.screenshot(), contentType: 'image/png'});

    // # 3. Send "Are you around?"
    await page.evaluate(() => {
        (window as any).rmfb3NoReload = true;
    });
    await channelsPage.postMessage('Are you around?');

    // * The message posts normally, and the notice stays
    await channelsPage.centerView.waitUntilLastPostContains('Are you around?');
    const posts = await clientC.getPosts(dm.id);
    expect(Object.values(posts.posts).map((post) => post.message)).toContain('Are you around?');
    await expect(notice).toBeVisible();
    await testInfo.attach('02-message-sent', {body: await page.screenshot(), contentType: 'image/png'});

    // # 4. Clear A's time off through the API while C keeps the DM open
    await timeOffRequest(request, clientA.getToken(), 'DELETE');

    // * The notice disappears without a reload, and the Do Not Disturb notice takes its place
    await expect(notice).toHaveCount(0);
    await expect(page.locator('.DoNotDisturbWarning')).toContainText(`${userA.username} is set to Do Not Disturb`);
    expect(await page.evaluate(() => (window as any).rmfb3NoReload)).toBe(true);
    await testInfo.attach('03-cleared-without-reload', {body: await page.screenshot(), contentType: 'image/png'});

    // # 5. Open the DM with B, who has no time off
    await channelsPage.goto(team.name, `@${userB.username}`);
    await channelsPage.toBeVisible();

    // * There is no notice
    await expect(page.getByTestId('post_textbox')).toBeVisible();
    await expect(page.getByTestId('out-of-office-warning')).toHaveCount(0);
    await testInfo.attach('04-dm-with-b-no-notice', {body: await page.screenshot(), contentType: 'image/png'});
});
