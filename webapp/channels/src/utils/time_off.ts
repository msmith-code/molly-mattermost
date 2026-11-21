// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

// The timezone tests import this file in a plain Node process, so it must have no runtime imports.
import type {TimeOff, UserProfile} from '@mattermost/types/users';

// Matches the server's limit, which counts Unicode code points of the trimmed note.
export const NOTE_MAX_CODE_POINTS = 100;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Accepts only dates that exist on the calendar, like the server's parser, so 2026-02-30 is rejected.
function isDateString(value: unknown): value is string {
    if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
        return false;
    }
    const [year, month, day] = value.split('-').map(Number);

    // setUTCFullYear, unlike Date.UTC, doesn't map years 0 to 99 onto 1900 to 1999.
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// Returns the user's time-off window, or undefined when there is none, it is malformed, or the
// user is a bot. Never throws, because plugins and direct database writes can store anything.
export function getUserTimeOff(user?: UserProfile): TimeOff | undefined {
    if (!user || user.is_bot) {
        return undefined;
    }

    const raw = user.props?.timeOff;
    if (!raw) {
        return undefined;
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return undefined;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return undefined;
    }

    const value = parsed as Record<string, unknown>;
    if (!isDateString(value.start_date) || !isDateString(value.end_date)) {
        return undefined;
    }

    return {
        start_date: value.start_date,
        end_date: value.end_date,
        backup_user_id: typeof value.backup_user_id === 'string' ? value.backup_user_id : '',
        note: typeof value.note === 'string' ? value.note : '',
    };
}

function formatDateInTimeZone(now: Date, timeZone: string): string {
    const parts = new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(now);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
}

// Returns today's date (YYYY-MM-DD) in the given IANA timezone, falling back to UTC when the
// timezone is empty or invalid.
export function getLocalDateString(now: Date, timeZone: string): string {
    if (timeZone) {
        try {
            return formatDateInTimeZone(now, timeZone);
        } catch {
            // Invalid timezone: fall through to UTC.
        }
    }
    return formatDateInTimeZone(now, 'UTC');
}

// Dates are inclusive and YYYY-MM-DD, so string comparison orders them correctly.
export function isTimeOffActive(timeOff: TimeOff | undefined, today: string): boolean {
    if (!timeOff) {
        return false;
    }
    return timeOff.start_date <= today && today <= timeOff.end_date;
}

// Formats a YYYY-MM-DD date like "Mon, Dec 28", adding the year when it differs from today's.
// The date is built and formatted in UTC so the viewer's timezone can't shift the day.
export function formatTimeOffDate(date: string, locale: string, today: string): string {
    const [year, month, day] = date.split('-').map(Number);
    const options: Intl.DateTimeFormatOptions = {weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'};
    if (date.slice(0, 4) !== today.slice(0, 4)) {
        options.year = 'numeric';
    }
    return new Intl.DateTimeFormat(locale, options).format(new Date(Date.UTC(year, month - 1, day)));
}

// Counts code points, not UTF-16 units, after the same trim the server applies (String.trim also
// removes U+FEFF), so an emoji such as 😀 counts 1.
export function countNoteCodePoints(note: string): number {
    return Array.from(note.trim()).length;
}
