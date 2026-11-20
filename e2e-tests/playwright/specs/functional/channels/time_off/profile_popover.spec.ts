// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {Locator, Page, Route, TestInfo} from '@playwright/test';
import {DateTime} from 'luxon';
import type {TimeOff, UserProfile} from '@mattermost/types/users';

import type {ChannelsPage, PlaywrightExtended} from '@mattermost/playwright-lib';
import {expect, test} from '@mattermost/playwright-lib';

const RUNNER_ZONE = new Intl.DateTimeFormat().resolvedOptions().timeZone;

function inZone(timezone: string): Partial<UserProfile> {
    return {timezone: {useAutomaticTimezone: 'false', automaticTimezone: '', manualTimezone: timezone}};
}

function untilLabel(endDate: string, today: string) {
    const end = DateTime.fromISO(endDate, {zone: 'utc'}).setLocale('en-US');
    const format = end.year === DateTime.fromISO(today).year ? 'ccc, LLL d' : 'ccc, LLL d, yyyy';
    return `Until ${end.toFormat(format)}`;
}

async function saveCard(testInfo: TestInfo, card: Locator, name: string) {
    const path = testInfo.outputPath(`${name}.png`);
    await card.screenshot({path, animations: 'disabled'});
    await testInfo.attach(name, {path, contentType: 'image/png'});
}

async function setUp(pw: PlaywrightExtended) {
    const {adminClient, user: userA, userClient: clientA, team} = await pw.initSetup();
    await clientA.patchMe(inZone(RUNNER_ZONE));
    const townSquare = await adminClient.getChannelByName(team.id, 'town-square');

    const userB = await pw.createNewUserProfile(adminClient, {prefix: 'backup'});

    const userC = await pw.createNewUserProfile(adminClient, {
        prefix: 'viewer',
        disableTutorial: true,
        disableOnboarding: true,
    });
    await adminClient.addToTeam(team.id, userC.id);
    const {client: clientC} = await pw.makeClient(userC);
    await clientC.patchMe(inZone(RUNNER_ZONE));

    const today = DateTime.now().setZone(RUNNER_ZONE).startOf('day');

    return {adminClient, team, townSquare, userA, clientA, userB, userC, today};
}

async function openCard(channelsPage: ChannelsPage, postId: string) {
    const post = await channelsPage.centerView.getPostById(postId);
    await post.container.locator('.post__header button.user-popover').click();
    await channelsPage.userProfilePopover.toBeVisible();
    return channelsPage.userProfilePopover.container;
}

function isBackupRequest(url: string, postData: string | null, backupId: string) {
    return new URL(url).pathname === '/api/v4/users/ids' && Boolean(postData?.includes(backupId));
}

// Two animation frames give the app time to render whatever a response changed before the test checks the page.
async function afterTwoFrames(page: Page) {
    await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
}

// The center channel preloads the first page of all users (GET /api/v4/users), which on a small server holds every
// user. Leaving a user out of those lists makes the browser start without them, as it would on a larger server.
async function leaveOutOfUserLists(page: Page, userId: string) {
    await page.route(
        (url) => url.pathname === '/api/v4/users',
        async (route) => {
            const response = await route.fetch();
            const users = await response.json();
            await route.fulfill({
                response,
                json: Array.isArray(users) ? users.filter((user: UserProfile) => user.id !== userId) : users,
            });
        },
    );
}

/**
 * @objective Verify the profile card shows Out of office with the end date, backup, and note while time off is active, on a teammate card and on your own, and hides it for someone without time off and once the window moves to next month
 * @precondition Time off is set through the time-off API; the users who sign in have their time zone set to the time zone of the test runner
 */
test('shows out of office on the profile card while time off is active', {tag: '@time_off'}, async ({pw}, testInfo) => {
    test.setTimeout(180000);
    const {adminClient, team, townSquare, userA, clientA, userB, userC, today} = await setUp(pw);

    // # Give user A time off from today through the next Friday, with backup B and a note, and post as A
    const friday = today.plus({days: (5 - today.weekday + 7) % 7 || 7});
    const familyTrip: TimeOff = {
        start_date: today.toISODate()!,
        end_date: friday.toISODate()!,
        backup_user_id: userB.id,
        note: 'Family trip',
    };
    await clientA.setTimeOff(userA.id, familyTrip);
    const postA = await clientA.createPost({channel_id: townSquare.id, message: 'Off until next week'});

    // # Sign in as user C, with B left out of the user lists the browser preloads, and open Town Square
    const {channelsPage, page} = await pw.testBrowser.login(userC);
    await leaveOutOfUserLists(page, userB.id);
    await channelsPage.goto(team.name, 'town-square');
    await channelsPage.toBeVisible();

    // # Click the name of user A on their post, watching for the request that loads backup B
    const backupRequest = page.waitForRequest((request) =>
        isBackupRequest(request.url(), request.postData(), userB.id),
    );
    const card = await openCard(channelsPage, postA.id);

    // * B was not loaded yet, so the card requests B
    await backupRequest;

    // * The card shows the Out of office group with the end date, backup B, and the note
    const outOfOffice = card.getByRole('group', {name: 'Out of office'});
    await expect(outOfOffice).toBeVisible();
    await expect(
        outOfOffice.getByText(untilLabel(familyTrip.end_date, familyTrip.start_date), {exact: true}),
    ).toBeVisible();
    await expect(outOfOffice.getByText(`Backup: @${userB.username}`, {exact: true})).toBeVisible();
    await expect(outOfOffice.getByText('Family trip', {exact: true})).toBeVisible();
    await saveCard(testInfo, card, '1-teammate-out-of-office');

    // # Close the card, add B to the team, and post as B
    await channelsPage.userProfilePopover.close();
    await adminClient.addToTeam(team.id, userB.id);
    const {client: clientB} = await pw.makeClient(userB);
    const postB = await clientB.createPost({channel_id: townSquare.id, message: 'Covering for A'});

    // # Open the profile card of B, who has no time off
    await openCard(channelsPage, postB.id);

    // * The card has no Out of office group
    await expect(card.getByText(`@${userB.username}`, {exact: true})).toBeVisible();
    await expect(card.getByRole('group', {name: 'Out of office'})).toHaveCount(0);
    await saveCard(testInfo, card, '2-teammate-without-time-off');
    await channelsPage.userProfilePopover.close();

    // # Sign in as user A and open their own profile card
    const {channelsPage: channelsPageA} = await pw.testBrowser.login(userA);
    await channelsPageA.goto(team.name, 'town-square');
    await channelsPageA.toBeVisible();
    const ownCard = await openCard(channelsPageA, postA.id);

    // * The own card shows the same Out of office group
    const ownOutOfOffice = ownCard.getByRole('group', {name: 'Out of office'});
    await expect(
        ownOutOfOffice.getByText(untilLabel(familyTrip.end_date, familyTrip.start_date), {exact: true}),
    ).toBeVisible();
    await expect(ownOutOfOffice.getByText(`Backup: @${userB.username}`, {exact: true})).toBeVisible();
    await expect(ownOutOfOffice.getByText('Family trip', {exact: true})).toBeVisible();
    await saveCard(testInfo, ownCard, '3-own-card');

    // # As user C, reopen the card of A, then move the time off of A to start on the first of next month
    await openCard(channelsPage, postA.id);
    await expect(outOfOffice).toBeVisible();
    const nextMonth = today.plus({months: 1}).startOf('month');
    await clientA.setTimeOff(userA.id, {
        ...familyTrip,
        start_date: nextMonth.toISODate()!,
        end_date: nextMonth.plus({days: 4}).toISODate()!,
    });

    // * The group disappears from the open card without a reload
    await expect(card.getByRole('group', {name: 'Out of office'})).toHaveCount(0);
    await expect(card.getByText(`@${userA.username}`, {exact: true})).toBeVisible();
    await saveCard(testInfo, card, '4-window-moved-to-next-month');

    // # Close and reopen the card of A
    await channelsPage.userProfilePopover.close();
    await openCard(channelsPage, postA.id);

    // * There is still no Out of office group
    await expect(card.getByText(`@${userA.username}`, {exact: true})).toBeVisible();
    await expect(card.getByRole('group', {name: 'Out of office'})).toHaveCount(0);
});

/**
 * @objective Verify the backup line stays out of the profile card while the backup is loading and when the backup cannot be loaded, and that the id of the backup is never shown
 * @precondition The browser of the viewer starts without the backup: the backup is left out of the user lists it preloads
 */
test(
    'leaves out the backup line until the backup loads and when it cannot be loaded',
    {tag: '@time_off'},
    async ({pw}, testInfo) => {
        test.setTimeout(120000);
        const {team, townSquare, userA, clientA, userB, userC, today} = await setUp(pw);

        // # Give user A time off with backup B and a note, and post as A
        const familyTrip: TimeOff = {
            start_date: today.toISODate()!,
            end_date: today.plus({days: 3}).toISODate()!,
            backup_user_id: userB.id,
            note: 'Family trip',
        };
        await clientA.setTimeOff(userA.id, familyTrip);
        const postA = await clientA.createPost({channel_id: townSquare.id, message: 'Off this week'});

        // # Sign in as user C, with B left out of the user lists the browser preloads, open Town Square, and hold every request that loads B
        const {channelsPage, page} = await pw.testBrowser.login(userC);
        await leaveOutOfUserLists(page, userB.id);
        await channelsPage.goto(team.name, 'town-square');
        await channelsPage.toBeVisible();
        const heldRequests: Route[] = [];
        await page.route('**/api/v4/users/ids', async (route) => {
            if (isBackupRequest(route.request().url(), route.request().postData(), userB.id)) {
                heldRequests.push(route);
                return;
            }
            await route.continue();
        });

        // # Open the profile card of A
        const card = await openCard(channelsPage, postA.id);
        await expect.poll(() => heldRequests.length).toBe(1);

        // * While B is loading, the group shows the end date and note, no backup line, and no id of B
        const outOfOffice = card.getByRole('group', {name: 'Out of office'});
        await expect(
            outOfOffice.getByText(untilLabel(familyTrip.end_date, familyTrip.start_date), {exact: true}),
        ).toBeVisible();
        await expect(outOfOffice.getByText('Family trip', {exact: true})).toBeVisible();
        await expect(outOfOffice.getByText(/^Backup:/)).toHaveCount(0);
        await expect(card).not.toContainText(userB.id);
        await saveCard(testInfo, card, '1-backup-loading');

        // # Answer the held request as if B could not be loaded, and wait until the browser has handled the answer
        const emptyAnswer = page.waitForResponse((response) =>
            isBackupRequest(response.url(), response.request().postData(), userB.id),
        );
        await heldRequests[0].fulfill({json: []});
        await (await emptyAnswer).finished();
        await afterTwoFrames(page);

        // * There is still no backup line and no id of B
        await expect(outOfOffice.getByText('Family trip', {exact: true})).toBeVisible();
        await expect(outOfOffice.getByText(/^Backup:/)).toHaveCount(0);
        await expect(card).not.toContainText(userB.id);
        await saveCard(testInfo, card, '2-backup-cannot-be-loaded');

        // # Let requests through again, then close and reopen the card of A
        await page.unroute('**/api/v4/users/ids');
        await channelsPage.userProfilePopover.close();
        await openCard(channelsPage, postA.id);

        // * B loads this time and the backup line appears
        await expect(outOfOffice.getByText(`Backup: @${userB.username}`, {exact: true})).toBeVisible();
        await saveCard(testInfo, card, '3-backup-loaded-after-reopening');
    },
);

/**
 * @objective Verify whether someone is out today is decided in the time zone of the viewer
 * @precondition Two viewers in Pacific/Kiritimati (UTC+14) and Pacific/Pago_Pago (UTC-11), whose local dates always differ
 */
test(
    'decides whether someone is out today in the time zone of the viewer',
    {tag: '@time_off'},
    async ({pw}, testInfo) => {
        test.setTimeout(120000);
        const {adminClient, team, townSquare, userA, clientA} = await setUp(pw);

        // # Give user A time off on the single day that is today in Kiritimati, and post as A
        const kiritimatiToday = DateTime.now().setZone('Pacific/Kiritimati').toISODate()!;
        expect(DateTime.now().setZone('Pacific/Pago_Pago').toISODate()).not.toBe(kiritimatiToday);
        await clientA.setTimeOff(userA.id, {
            start_date: kiritimatiToday,
            end_date: kiritimatiToday,
            backup_user_id: '',
            note: '',
        });
        const postA = await clientA.createPost({channel_id: townSquare.id, message: 'Off today'});

        async function openCardInZone(zone: string) {
            const viewer = await pw.createNewUserProfile(adminClient, {
                prefix: 'viewer',
                disableTutorial: true,
                disableOnboarding: true,
            });
            await adminClient.addToTeam(team.id, viewer.id);
            const {client} = await pw.makeClient(viewer);
            await client.patchMe(inZone(zone));

            const {channelsPage} = await pw.testBrowser.login(viewer);
            await channelsPage.goto(team.name, 'town-square');
            await channelsPage.toBeVisible();
            const card = await openCard(channelsPage, postA.id);
            await expect(card.getByText(`@${userA.username}`, {exact: true})).toBeVisible();
            return card;
        }

        // # Sign in as a viewer in Kiritimati and open the profile card of A
        const kiritimatiCard = await openCardInZone('Pacific/Kiritimati');

        // * It is that day in Kiritimati, so the card shows the Out of office group
        await expect(
            kiritimatiCard
                .getByRole('group', {name: 'Out of office'})
                .getByText(untilLabel(kiritimatiToday, kiritimatiToday), {exact: true}),
        ).toBeVisible();
        await saveCard(testInfo, kiritimatiCard, 'viewer-in-kiritimati');

        // # Sign in as a viewer in Pago Pago and open the profile card of A
        const pagoPagoCard = await openCardInZone('Pacific/Pago_Pago');

        // * That day has not started in Pago Pago, so the card has no Out of office group
        await expect(pagoPagoCard.getByRole('group', {name: 'Out of office'})).toHaveCount(0);
        await saveCard(testInfo, pagoPagoCard, 'viewer-in-pago-pago');
    },
);

/**
 * @objective Verify a note of the maximum length and a long backup username wrap inside the profile card instead of being cut off
 */
test(
    'wraps a long note and a long backup username inside the profile card',
    {tag: '@time_off'},
    async ({pw}, testInfo) => {
        test.setTimeout(120000);
        const {adminClient, team, townSquare, userA, clientA, userC, today} = await setUp(pw);

        // # Create a backup with a 64-character username and give user A a 100-character note with no spaces
        const randomUser = await pw.random.user('backup');
        const longBackup = await adminClient.createUser(
            {...randomUser, username: randomUser.username.padEnd(64, 'x')},
            '',
            '',
        );
        const note = 'W'.repeat(100);
        await clientA.setTimeOff(userA.id, {
            start_date: today.toISODate()!,
            end_date: today.plus({days: 3}).toISODate()!,
            backup_user_id: longBackup.id,
            note,
        });
        const postA = await clientA.createPost({channel_id: townSquare.id, message: 'Off this week'});

        // # Sign in as user C and open the profile card of A
        const {channelsPage} = await pw.testBrowser.login(userC);
        await channelsPage.goto(team.name, 'town-square');
        await channelsPage.toBeVisible();
        const card = await openCard(channelsPage, postA.id);

        // * The group shows the whole backup username and the whole note
        const outOfOffice = card.getByRole('group', {name: 'Out of office'});
        await expect(outOfOffice.getByText(`Backup: @${longBackup.username}`, {exact: true})).toBeVisible();
        await expect(outOfOffice.getByText(note, {exact: true})).toBeVisible();

        // * No line is wider than the card, so nothing is cut off
        for (const element of [outOfOffice, ...(await outOfOffice.locator('p').all())]) {
            expect(await element.evaluate((el: Element) => el.scrollWidth <= el.clientWidth)).toBe(true);
        }
        await saveCard(testInfo, card, 'long-note-and-backup-username');
    },
);

/**
 * @objective Verify a note with a line break shows on two lines in the profile card, and that a long line of the note still wraps inside the card
 */
test('keeps the line breaks of a note in the profile card', {tag: '@time_off'}, async ({pw}, testInfo) => {
    test.setTimeout(120000);
    const {team, townSquare, userA, clientA, userB, userC, today} = await setUp(pw);

    // # Give user A time off with backup B and a two-line note whose second line is wider than the card, and post as A
    const note = 'Back on Monday.\nAsk Sam for access to the shared drive and the release calendar.';
    await clientA.setTimeOff(userA.id, {
        start_date: today.toISODate()!,
        end_date: today.plus({days: 3}).toISODate()!,
        backup_user_id: userB.id,
        note,
    });
    const postA = await clientA.createPost({channel_id: townSquare.id, message: 'Off this week'});

    // # Sign in as user C and open the profile card of A
    const {channelsPage} = await pw.testBrowser.login(userC);
    await channelsPage.goto(team.name, 'town-square');
    await channelsPage.toBeVisible();
    const card = await openCard(channelsPage, postA.id);

    // * The note keeps its line break: the text the browser renders has the same two lines
    const outOfOffice = card.getByRole('group', {name: 'Out of office'});
    await expect(outOfOffice.getByText(`Backup: @${userB.username}`, {exact: true})).toBeVisible();
    const noteLine = outOfOffice.getByText(note.replace('\n', ' '), {exact: true});
    await expect(noteLine).toBeVisible();
    expect(await noteLine.evaluate((element: HTMLElement) => element.innerText)).toBe(note);

    // * The long second line wraps inside the card: the note takes at least three lines and none is cut off
    const lineCount = await noteLine.evaluate((element: HTMLElement) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size;
    });
    expect(lineCount).toBeGreaterThanOrEqual(3);
    expect(await noteLine.evaluate((element: HTMLElement) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await saveCard(testInfo, card, 'two-line-note');
});

/**
 * @objective Verify a run of line breaks in a note shows as one blank line in the profile card: a, 98 line breaks, and b show as a, one blank line, and b, three lines tall, with Local Time still in view
 * @precondition The note is the longest the time-off API accepts: a, 98 line breaks, and b (100 code points)
 */
test(
    'shows a run of line breaks in a note as one blank line in the profile card',
    {tag: '@time_off'},
    async ({pw}, testInfo) => {
        test.setTimeout(120000);
        const {team, townSquare, userA, clientA, userB, userC, today} = await setUp(pw);

        // # Give user A time off with backup B and a note of a, 98 line breaks, and b, and post as A
        const note = `a${'\n'.repeat(98)}b`;
        await clientA.setTimeOff(userA.id, {
            start_date: today.toISODate()!,
            end_date: today.plus({days: 3}).toISODate()!,
            backup_user_id: userB.id,
            note,
        });
        const postA = await clientA.createPost({channel_id: townSquare.id, message: 'Off this week'});

        // * The time-off API stored the note with all 98 line breaks
        const {props} = await clientA.getMe();
        expect(JSON.parse(props.timeOff).note).toBe(note);

        // # Sign in as user C and open the profile card of A
        const {channelsPage} = await pw.testBrowser.login(userC);
        await channelsPage.goto(team.name, 'town-square');
        await channelsPage.toBeVisible();
        const card = await openCard(channelsPage, postA.id);

        // * The note shows a, one blank line, and b: three lines, each as tall as the one-line backup line
        const outOfOffice = card.getByRole('group', {name: 'Out of office'});
        const backupLine = outOfOffice.getByText(`Backup: @${userB.username}`, {exact: true});
        await expect(backupLine).toBeVisible();
        const noteLine = outOfOffice.getByText('a b', {exact: true});
        await expect(noteLine).toBeVisible();
        expect(await noteLine.evaluate((element: HTMLElement) => element.innerText)).toBe('a\n\nb');
        const lineHeight = (await backupLine.boundingBox())!.height;
        const noteHeight = (await noteLine.boundingBox())!.height;
        expect(Math.round(noteHeight / lineHeight)).toBe(3);

        // * The card keeps a normal height: the Local Time row below the note is in view without scrolling the card
        await expect(card.getByText(/^Local Time/)).toBeInViewport();
        await saveCard(testInfo, card, 'note-mostly-line-breaks');
    },
);
