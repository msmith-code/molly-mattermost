// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {TimeOff, UserProfile} from '@mattermost/types/users';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Server plugins and shared channel sync can write the user prop without the
// server's checks, so anything that isn't a well-formed window reads as none.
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
    if (!isCalendarDate(startDate) || !isCalendarDate(endDate) || endDate < startDate) {
        return undefined;
    }

    return {
        start_date: startDate,
        end_date: endDate,
        backup_user_id: typeof backupUserId === 'string' ? backupUserId : '',
        note: typeof note === 'string' ? note : '',
    };
}

function isCalendarDate(value: unknown): value is string {
    if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
        return false;
    }

    const [year, month, day] = value.split('-').map(Number);
    const date = utcDate(year, month, day);

    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// Date.UTC reads years 0 to 99 as 1900 to 1999; setUTCFullYear takes them as given.
function utcDate(year: number, month: number, day: number): Date {
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    return date;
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
    if (!timeOff || !isCalendarDate(timeOff.start_date) || !isCalendarDate(timeOff.end_date) || !isCalendarDate(today)) {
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
    }).format(utcDate(year, month, day));
}
