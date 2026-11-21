// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {expect, test} from '@mattermost/playwright-lib';

// The menu decides "today" from the user's timezone setting and the browser clock, so both are pinned:
// the user is set to Asia/Tokyo (no daylight saving) and the browser clock is frozen at noon there.
const USER_TIMEZONE = 'Asia/Tokyo';

function dateInZone(instant: Date, timeZone: string) {
    return new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(instant);
}

function addDays(date: string, days: number) {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

function nextMonday(today: string) {
    const day = new Date(`${today}T00:00:00Z`).getUTCDay();
    return addDays(today, ((8 - day) % 7) || 7);
}

function expectedMenuDate(date: string, today: string) {
    const options: Intl.DateTimeFormatOptions = {weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'};
    if (date.slice(0, 4) !== today.slice(0, 4)) {
        options.year = 'numeric';
    }
    return new Intl.DateTimeFormat('en', options).format(new Date(`${date}T00:00:00Z`));
}

/**
 * @objective Verify a user can set, edit and clear their own time off from the account menu without a reload.
 *
 * @precondition
 * A running server reachable at PW_BASE_URL with a system admin whose credentials are in PW_ADMIN_USERNAME and PW_ADMIN_PASSWORD.
 */
test('set, edit and clear time off from the account menu', {tag: '@time_off'}, async ({pw}) => {
    const {adminClient} = await pw.getAdminClient();
    const team = await pw.createNewTeam(adminClient);
    const userA = await pw.createNewUserProfile(adminClient);
    const userB = await pw.createNewUserProfile(adminClient);
    await adminClient.addToTeam(team.id, userA.id);
    await adminClient.addToTeam(team.id, userB.id);
    await adminClient.patchUser({
        id: userA.id,
        locale: 'en',
        timezone: {useAutomaticTimezone: 'false', automaticTimezone: '', manualTimezone: USER_TIMEZONE},
    });
    const {client: clientA} = await pw.makeClient(userA);

    const today = dateInZone(new Date(), USER_TIMEZONE);
    const monday = nextMonday(today);
    const friday = addDays(monday, 4);
    const sunday = addDays(monday, -1);

    const {page, channelsPage} = await pw.testBrowser.login(userA);
    await page.clock.setFixedTime(new Date(`${today}T12:00:00+09:00`));
    await channelsPage.goto(team.name);
    await channelsPage.toBeVisible();

    const menuButton = page.getByRole('button', {name: "User's account menu"});
    const menu = page.locator('#userAccountMenu');
    const dialog = page.getByRole('dialog');

    // # 1. Open the account menu and choose "Set time off"
    await menuButton.click();
    await expect(menu.getByRole('menuitem', {name: /Out of office/})).toHaveCount(0);
    await expect(menu.getByRole('menuitem', {name: /Clear time off/})).toHaveCount(0);
    const setTimeOff = menu.getByRole('menuitem', {name: /Set time off/});
    await expect(setTimeOff).toBeVisible();
    await setTimeOff.click();

    // * The modal opens with focus in the first field
    await expect(dialog.getByLabel('Start date')).toBeFocused();

    // # 2. Pick next Monday to Friday, choose B as backup, type a note and save
    await dialog.getByLabel('Start date').fill(monday);
    await dialog.getByLabel('End date').fill(friday);
    await dialog.getByLabel('Backup (optional)').fill(userB.username);
    await page.getByRole('option', {name: new RegExp(userB.username)}).click();
    await dialog.getByLabel('Note (optional)').fill('Family trip');
    await dialog.getByRole('button', {name: 'Save'}).click();
    await expect(dialog).toHaveCount(0);

    // * 3. The account menu shows "Out of office" until Friday, without a reload
    await menuButton.click();
    const outOfOffice = menu.getByRole('menuitem', {name: /Out of office/});
    await expect(outOfOffice).toBeVisible();
    await expect(outOfOffice).toContainText(`Until ${expectedMenuDate(friday, today)}`);
    await expect(menu.getByRole('menuitem', {name: /Clear time off/})).toBeVisible();

    // * GET /api/v4/users/me shows the same window in props.timeOff
    const saved = await clientA.getMe();
    expect(JSON.parse(saved.props?.timeOff ?? 'null')).toEqual({start_date: monday, end_date: friday, backup_user_id: userB.id, note: 'Family trip'});

    // # 4. Reopen the modal: it is pre-filled
    await outOfOffice.click();
    await expect(dialog.getByLabel('Start date')).toHaveValue(monday);
    await expect(dialog.getByLabel('End date')).toHaveValue(friday);
    await expect(dialog.getByLabel('Note (optional)')).toHaveValue('Family trip');
    await expect(dialog.getByText(userB.username, {exact: false})).toBeVisible();

    // # Set the end date before the start date
    await dialog.getByLabel('End date').fill(sunday);

    // * Save is disabled and the end date explains why
    await expect(dialog.getByRole('button', {name: 'Save'})).toBeDisabled();
    await expect(dialog.getByLabel('End date')).toHaveAccessibleDescription('The end date can\'t be before the start date.');

    // # Escape closes the modal without saving
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    const unchanged = await clientA.getMe();
    expect(JSON.parse(unchanged.props?.timeOff ?? 'null')).toEqual({start_date: monday, end_date: friday, backup_user_id: userB.id, note: 'Family trip'});

    // # 5. Choose "Clear time off"
    await menuButton.click();
    await menu.getByRole('menuitem', {name: /Clear time off/}).click();

    // * The menu shows "Set time off" again without a reload, and props.timeOff is gone
    await expect.poll(async () => (await clientA.getMe()).props?.timeOff ?? null).toBeNull();
    if (!(await menu.isVisible())) {
        await menuButton.click();
    }
    await expect(menu.getByRole('menuitem', {name: /Set time off/})).toBeVisible();
    await expect(menu.getByRole('menuitem', {name: /Out of office/})).toHaveCount(0);
    await expect(menu.getByRole('menuitem', {name: /Clear time off/})).toHaveCount(0);
});
