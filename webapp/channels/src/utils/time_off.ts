// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {TimeOff, UserProfile} from '@mattermost/types/users';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Time off is stored as JSON in a user prop that can also be written raw through
// the user patch API, so anything that isn't a well-formed window reads as none.
export function getUserTimeOff(user?: Pick<UserProfile, 'props'>): TimeOff | undefined {
    const value = user?.props?.timeOff;
    if (!value) {
        return undefined;
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(value);
    } catch {
        return undefined;
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return undefined;
    }

    const {start_date: startDate, end_date: endDate, backup_user_id: backupUserId, note} = parsed as Record<string, unknown>;
    if (!isDateString(startDate) || !isDateString(endDate)) {
        return undefined;
    }

    return {
        start_date: startDate,
        end_date: endDate,
        backup_user_id: typeof backupUserId === 'string' ? backupUserId : '',
        note: typeof note === 'string' ? note : '',
    };
}

function isDateString(value: unknown): value is string {
    return typeof value === 'string' && DATE_PATTERN.test(value);
}

export function getLocalDateString(now: Date, timeZone?: string): string {
    let formatter: Intl.DateTimeFormat;
    try {
        formatter = new Intl.DateTimeFormat('en-US', {timeZone: timeZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit'});
    } catch {
        formatter = new Intl.DateTimeFormat('en-US', {year: 'numeric', month: '2-digit', day: '2-digit'});
    }

    const parts = formatter.formatToParts(now);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;

    return `${part('year')}-${part('month')}-${part('day')}`;
}

export function isTimeOffActive(timeOff: TimeOff | undefined, today: string): boolean {
    if (!timeOff) {
        return false;
    }

    return timeOff.start_date <= today && today <= timeOff.end_date;
}

// Dates are formatted in UTC because they are calendar days, not instants;
// formatting them in the viewer's zone would shift them by a day west of UTC.
export function formatTimeOffDate(date: string, locale: string, today: string): string {
    const [year, month, day] = date.split('-').map(Number);
    const sameYear = date.slice(0, 4) === today.slice(0, 4);

    return new Intl.DateTimeFormat(locale, {
        timeZone: 'UTC',
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: sameYear ? undefined : 'numeric',
    }).format(new Date(Date.UTC(year, month - 1, day)));
}
