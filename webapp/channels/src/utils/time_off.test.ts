// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {TimeOff} from '@mattermost/types/users';

import {formatTimeOffDate, getLocalDateString, getUserTimeOff, isTimeOffActive} from './time_off';

const timeOff: TimeOff = {
    start_date: '2026-12-21',
    end_date: '2026-12-28',
    backup_user_id: 'backup1',
    note: 'Family trip',
};

describe('getUserTimeOff', () => {
    test('returns the parsed window from user props', () => {
        expect(getUserTimeOff({props: {timeOff: JSON.stringify(timeOff)}})).toEqual(timeOff);
    });

    test('fills in an empty backup and note when they are absent', () => {
        const value = JSON.stringify({start_date: '2026-12-21', end_date: '2026-12-28'});

        expect(getUserTimeOff({props: {timeOff: value}})).toEqual({
            start_date: '2026-12-21',
            end_date: '2026-12-28',
            backup_user_id: '',
            note: '',
        });
    });

    test.each([
        ['no user', undefined],
        ['no props', {} as {props: Record<string, string>}],
        ['no time off', {props: {}}],
        ['an empty value', {props: {timeOff: ''}}],
        ['invalid JSON', {props: {timeOff: '{not json'}}],
        ['a JSON number', {props: {timeOff: '42'}}],
        ['JSON null', {props: {timeOff: 'null'}}],
        ['a JSON array', {props: {timeOff: '[]'}}],
        ['a missing end date', {props: {timeOff: JSON.stringify({start_date: '2026-12-21'})}}],
        ['a non-string start date', {props: {timeOff: JSON.stringify({start_date: 20261221, end_date: '2026-12-28'})}}],
        ['a date that is not YYYY-MM-DD', {props: {timeOff: JSON.stringify({start_date: 'next monday', end_date: '2026-12-28'})}}],
        ['an impossible start date', {props: {timeOff: JSON.stringify({start_date: '2026-02-30', end_date: '2026-12-28'})}}],
        ['an impossible end date', {props: {timeOff: JSON.stringify({start_date: '2026-12-21', end_date: '2026-13-01'})}}],
        ['an end date before the start date', {props: {timeOff: JSON.stringify({start_date: '2026-12-28', end_date: '2026-12-21'})}}],
    ])('returns undefined for %s', (_, user) => {
        expect(getUserTimeOff(user)).toBeUndefined();
    });

    test('accepts a leap day', () => {
        const leapDay = {...timeOff, start_date: '2028-02-29', end_date: '2028-02-29'};

        expect(getUserTimeOff({props: {timeOff: JSON.stringify(leapDay)}})).toEqual(leapDay);
    });

    test('keeps a window that is already over', () => {
        const pastWindow = {...timeOff, start_date: '2020-01-01', end_date: '2020-01-02'};

        expect(getUserTimeOff({props: {timeOff: JSON.stringify(pastWindow)}})).toEqual(pastWindow);
    });

    test('reads years before 100 as real years', () => {
        const ancientWindow = {...timeOff, start_date: '0050-01-01', end_date: '2030-01-01'};

        expect(getUserTimeOff({props: {timeOff: JSON.stringify(ancientWindow)}})).toEqual(ancientWindow);
    });
});

describe('getLocalDateString', () => {
    const lateEveningInLosAngeles = new Date('2026-12-28T03:00:00Z');

    test.each([
        ['UTC', '2026-12-28'],
        ['America/Los_Angeles', '2026-12-27'],
        ['Asia/Tokyo', '2026-12-28'],
    ])('returns the calendar date in %s', (timeZone, expected) => {
        expect(getLocalDateString(lateEveningInLosAngeles, timeZone)).toBe(expected);
    });

    test('handles timezones a day ahead of UTC', () => {
        expect(getLocalDateString(new Date('2026-12-28T20:00:00Z'), 'Pacific/Kiritimati')).toBe('2026-12-29');
    });

    test('pads single digit months and days', () => {
        expect(getLocalDateString(new Date('2027-01-04T12:00:00Z'), 'UTC')).toBe('2027-01-04');
    });

    test.each([
        ['no timezone', undefined],
        ['an empty timezone', ''],
        ['an unknown timezone', 'Not/AZone'],
    ])('falls back to the runtime timezone for %s', (_, timeZone) => {
        const runtimeTimeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;

        expect(getLocalDateString(lateEveningInLosAngeles, timeZone)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(getLocalDateString(lateEveningInLosAngeles, timeZone)).toBe(getLocalDateString(lateEveningInLosAngeles, runtimeTimeZone));
    });
});

describe('isTimeOffActive', () => {
    test.each([
        {day: 'the day before', today: '2026-12-20', expected: false},
        {day: 'the first day', today: '2026-12-21', expected: true},
        {day: 'a day in the middle', today: '2026-12-24', expected: true},
        {day: 'the last day', today: '2026-12-28', expected: true},
        {day: 'the day after', today: '2026-12-29', expected: false},
    ])('returns $expected on $day', ({today, expected}) => {
        expect(isTimeOffActive(timeOff, today)).toBe(expected);
    });

    test('works for a single day window', () => {
        const oneDay = {...timeOff, start_date: '2026-12-24', end_date: '2026-12-24'};

        expect(isTimeOffActive(oneDay, '2026-12-24')).toBe(true);
        expect(isTimeOffActive(oneDay, '2026-12-25')).toBe(false);
    });

    test('is false without a window', () => {
        expect(isTimeOffActive(undefined, '2026-12-24')).toBe(false);
    });

    test.each([
        {name: 'an impossible start date', window: {...timeOff, start_date: '2026-02-30', end_date: '2026-03-05'}, today: '2026-03-01'},
        {name: 'a blank start date', window: {...timeOff, start_date: '', end_date: '9999-99-99'}, today: '2026-12-24'},
        {name: 'a start date without zero padding', window: {...timeOff, start_date: '2026-12-1'}, today: '2026-12-24'},
        {name: 'an end date before the start date', window: {...timeOff, start_date: '2026-12-28', end_date: '2026-12-21'}, today: '2026-12-24'},
        {name: 'a date with a time', window: timeOff, today: '2026-12-24T00:00:00Z'},
    ])('is false for $name', ({window, today}) => {
        expect(isTimeOffActive(window, today)).toBe(false);
    });

    test('treats years before 100 as real years', () => {
        expect(isTimeOffActive({...timeOff, start_date: '0050-01-01', end_date: '2030-01-01'}, '2026-06-01')).toBe(true);
    });
});

describe('formatTimeOffDate', () => {
    test('formats a date in the current year without the year', () => {
        expect(formatTimeOffDate('2026-12-28', 'en', '2026-11-19')).toBe('Mon, Dec 28');
    });

    test('adds the year when it differs from today', () => {
        expect(formatTimeOffDate('2027-01-04', 'en', '2026-11-19')).toBe('Mon, Jan 4, 2027');
    });

    test('formats for other locales', () => {
        expect(formatTimeOffDate('2026-12-28', 'es', '2026-11-19')).toBe('lun, 28 dic');
    });

    test('keeps years before 100', () => {
        expect(formatTimeOffDate('0050-01-01', 'en', '2026-11-19')).toBe('Sat, Jan 1, 50');
    });

    describe('when the runtime timezone is west of UTC', () => {
        useRuntimeTimeZone('America/Los_Angeles');

        test('never shifts the day', () => {
            expect(formatTimeOffDate('2026-12-28', 'en', '2026-11-19')).toBe('Mon, Dec 28');
            expect(formatTimeOffDate('2027-01-01', 'en', '2026-11-19')).toBe('Fri, Jan 1, 2027');
        });
    });
});

describe('getLocalDateString without a timezone', () => {
    useRuntimeTimeZone('America/Los_Angeles');

    test('uses the runtime timezone', () => {
        expect(getLocalDateString(new Date('2026-12-28T03:00:00Z'))).toBe('2026-12-27');
    });
});

// Jest sandboxes process.env, so setting TZ inside a test file has no effect.
// Changing the default timeZone of Intl.DateTimeFormat is what a browser in that
// timezone would do.
function useRuntimeTimeZone(timeZone: string) {
    beforeEach(() => {
        const RealDateTimeFormat = Intl.DateTimeFormat;
        jest.spyOn(Intl, 'DateTimeFormat').mockImplementation((locales, options) => (
            new RealDateTimeFormat(locales, {...options, timeZone: options?.timeZone ?? timeZone})
        ));

        expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(timeZone);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });
}
