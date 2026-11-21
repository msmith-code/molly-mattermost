// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {countNoteCodePoints, NOTE_MAX_CODE_POINTS} from 'utils/time_off';

// Matches the server's TimeOffMaxDays, counted inclusively.
export const TIME_OFF_MAX_DAYS = 365;

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type TimeOffForm = {
    start_date: string;
    end_date: string;
    note: string;
};

export type TimeOffFormErrors = {
    start_date?: 'required';
    end_date?: 'required' | 'before_start' | 'too_long' | 'in_past';
    note?: 'too_long';
};

// Returns the UTC midnight timestamp of a real YYYY-MM-DD calendar date, or undefined.
function parseDate(value: string): number | undefined {
    if (!DATE_PATTERN.test(value)) {
        return undefined;
    }
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        return undefined;
    }
    return date.getTime();
}

// Mirrors model.TimeOff.IsValid on the server, in the same order within each field. With `today`
// (YYYY-MM-DD in the user's timezone), an end date before it is "in_past": stricter than the server,
// which allows yesterday in UTC, so the form can't save a window the account menu shows as over.
// The backup checks stay server-only; the modal shows their messages.
export function getTimeOffFormErrors(form: TimeOffForm, today?: string): TimeOffFormErrors {
    const errors: TimeOffFormErrors = {};

    const start = parseDate(form.start_date);
    const end = parseDate(form.end_date);
    const todayTime = today === undefined ? undefined : parseDate(today);
    if (start === undefined) {
        errors.start_date = 'required';
    }
    if (end === undefined) {
        errors.end_date = 'required';
    } else if (start !== undefined && end < start) {
        errors.end_date = 'before_start';
    } else if (start !== undefined && Math.round((end - start) / DAY_MS) + 1 > TIME_OFF_MAX_DAYS) {
        errors.end_date = 'too_long';
    } else if (todayTime !== undefined && end < todayTime) {
        errors.end_date = 'in_past';
    }

    if (countNoteCodePoints(form.note) > NOTE_MAX_CODE_POINTS) {
        errors.note = 'too_long';
    }

    return errors;
}
