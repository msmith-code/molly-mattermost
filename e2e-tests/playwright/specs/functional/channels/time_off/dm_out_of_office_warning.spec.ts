// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {Locator, Page, TestInfo} from '@playwright/test';
import {DateTime} from 'luxon';
import type {TimeOff, UserProfile} from '@mattermost/types/users';

import {expect, test} from '@mattermost/playwright-lib';

const RUNNER_ZONE = new Intl.DateTimeFormat().resolvedOptions().timeZone;

function inZone(timezone: string): Partial<UserProfile> {
    return {timezone: {useAutomaticTimezone: 'false', automaticTimezone: '', manualTimezone: timezone}};
}

function dateLabel(endDate: string, today: string) {
    const end = DateTime.fromISO(endDate, {zone: 'utc'}).setLocale('en-US');
    const format = end.year === DateTime.fromISO(today).year ? 'ccc, LLL d' : 'ccc, LLL d, yyyy';
    return end.toFormat(format);
}

function displayName(user: UserProfile, teammateNameDisplay?: string) {
    const fullName = `${user.first_name} ${user.last_name}`.trim();
    if (teammateNameDisplay === 'full_name') {
        return fullName || user.username;
    }
    if (teammateNameDisplay === 'nickname_full_name') {
        return user.nickname || fullName || user.username;
    }
    return user.username;
}

async function saveScreenshot(testInfo: TestInfo, target: Page | Locator, name: string) {
    const path = testInfo.outputPath(`${name}.png`);
    await target.screenshot({path, animations: 'disabled'});
    await testInfo.attach(name, {path, contentType: 'image/png'});
}

/**
 * @objective Verify a direct message with someone out of office shows who is out, until when, and their backup above the message box, instead of the Do Not Disturb notice; that sending still works; that the notice goes away live when the time off is cleared; and that a DM with someone who is not out shows no notice
 * @precondition Time off is set and cleared through the time-off API; the viewer's time zone is set to the time zone of the test runner
 */
test('warns before messaging someone who is out of office', {tag: '@time_off'}, async ({pw}, testInfo) => {
    test.setTimeout(180000);
    const {adminClient, user, userClient: clientA, team} = await pw.initSetup();
    const userA = await adminClient.patchUser({id: user.id, first_name: 'Alex', last_name: 'Rivera', nickname: ''});

    const userB = await pw.createNewUserProfile(adminClient, {prefix: 'backup'});
    await adminClient.addToTeam(team.id, userB.id);

    const userC = await pw.createNewUserProfile(adminClient, {
        prefix: 'viewer',
        disableTutorial: true,
        disableOnboarding: true,
    });
    await adminClient.addToTeam(team.id, userC.id);
    const {client: clientC} = await pw.makeClient(userC);
    await clientC.patchMe(inZone(RUNNER_ZONE));

    const {TeammateNameDisplay} = (await adminClient.getConfig()).TeamSettings;
    const today = DateTime.now().setZone(RUNNER_ZONE).startOf('day');

    // # Give user A time off from yesterday through five days from now with backup B
    const timeOff: TimeOff = {
        start_date: today.minus({days: 1}).toISODate()!,
        end_date: today.plus({days: 5}).toISODate()!,
        backup_user_id: userB.id,
        note: 'Family trip',
    };
    await clientA.setTimeOff(userA.id, timeOff);

    // # Sign in as user C and open the DM with A
    const {channelsPage, page} = await pw.testBrowser.login(userC);
    await channelsPage.goto(team.name, `@${userA.username}`);
    await channelsPage.toBeVisible();

    // * The out-of-office notice shows A's name, the end date, and @B above the message box
    const outOfOffice = page.locator('.OutOfOfficeWarning');
    const expectedNotice = `${displayName(userA, TeammateNameDisplay)} is out of office until ${dateLabel(timeOff.end_date, today.toISODate()!)}. Backup: @${userB.username}`;
    await expect(outOfOffice).toHaveText(expectedNotice);
    const noticeBox = await outOfOffice.boundingBox();
    const editorBox = await channelsPage.centerView.postCreate.input.boundingBox();
    expect(noticeBox!.y).toBeLessThan(editorBox!.y);

    // # Set A to Do Not Disturb while C has the DM open
    await clientA.updateStatus({user_id: userA.id, status: 'dnd'} as Parameters<typeof clientA.updateStatus>[0]);

    // * Once C's page shows A as Do Not Disturb in the channel header, only the out-of-office notice is shown
    const channelHeader = page.getByRole('banner', {name: 'channel header region'});
    // The server sends status_change only to the user whose status changed; other clients poll statuses once a minute,
    // so wait for one full 60 s poll plus margin.
    await expect(channelHeader.getByRole('img', {name: 'Do Not Disturb'})).toBeVisible({timeout: 75000});
    await expect(outOfOffice).toHaveText(expectedNotice);
    await expect(page.locator('.DoNotDisturbWarning')).toHaveCount(0);
    await saveScreenshot(testInfo, page, '1-dm-out-of-office-notice');

    // # Mark the page so a reload would be visible, then send "Are you around?"
    await page.evaluate(() => {
        (window as unknown as {ptoNoReload: boolean}).ptoNoReload = true;
    });
    await channelsPage.postMessage('Are you around?');

    // * The message posts normally and the notice stays
    const lastPost = await channelsPage.centerView.getLastPost();
    await lastPost.toContainText('Are you around?');
    await expect(channelsPage.centerView.postCreate.input).toHaveValue('');
    const dmChannel = await clientC.createDirectChannel([userC.id, userA.id]);
    const posts = await clientC.getPosts(dmChannel.id);
    expect(Object.values(posts.posts).map((post) => post.message)).toContain('Are you around?');
    await expect(outOfOffice).toHaveText(expectedNotice);
    await saveScreenshot(testInfo, page, '2-message-sent-with-notice');

    // # Clear A's time off through the API while C keeps the DM open
    await clientA.removeTimeOff(userA.id);

    // * Without a reload, the Do Not Disturb notice comes back and the out-of-office notice is gone
    await expect(page.locator('.DoNotDisturbWarning')).toBeVisible();
    await expect(outOfOffice).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as {ptoNoReload?: boolean}).ptoNoReload)).toBe(true);
    await saveScreenshot(testInfo, page, '3-time-off-cleared-live');

    // # Open the DM with B, who has no time off
    await channelsPage.goto(team.name, `@${userB.username}`);
    await channelsPage.toBeVisible();
    await expect(
        page.getByPlaceholder(new RegExp(`^Write to ${displayName(userB, TeammateNameDisplay)}`)),
    ).toBeVisible();
    await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );

    // * No out-of-office notice
    await expect(outOfOffice).toHaveCount(0);
    await saveScreenshot(testInfo, page, '4-dm-without-time-off');
});
