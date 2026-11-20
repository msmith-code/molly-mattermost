// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {TimeOff} from '@mattermost/types/users';

import {TestHelper} from 'utils/test_helper';

import {
    NOTE_MAX_CODE_POINTS,
    countNoteCodePoints,
    formatTimeOffDate,
    getLocalDateString,
    getUserTimeOff,
    isTimeOffActive,
} from './time_off';

const window: TimeOff = {start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: 'backup1', note: 'Family trip'};

describe('utils/time_off', () => {
    describe('getUserTimeOff', () => {
        test('should parse props.timeOff', () => {
            const user = TestHelper.getUserMock({props: {timeOff: JSON.stringify(window)}});
            expect(getUserTimeOff(user)).toEqual(window);
        });

        test('should fill missing optional fields with empty strings', () => {
            const user = TestHelper.getUserMock({props: {timeOff: '{"start_date":"2026-12-21","end_date":"2026-12-28"}'}});
            expect(getUserTimeOff(user)).toEqual({start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: '', note: ''});
        });

        test.each([
            ['no user', undefined],
            ['no props.timeOff', TestHelper.getUserMock({props: {}})],
            ['empty string', TestHelper.getUserMock({props: {timeOff: ''}})],
            ['not JSON', TestHelper.getUserMock({props: {timeOff: 'out next week'}})],
            ['JSON null', TestHelper.getUserMock({props: {timeOff: 'null'}})],
            ['JSON array', TestHelper.getUserMock({props: {timeOff: '[]'}})],
            ['dates of the wrong type', TestHelper.getUserMock({props: {timeOff: '{"start_date":1,"end_date":2}'}})],
            ['missing start date', TestHelper.getUserMock({props: {timeOff: '{"end_date":"2026-12-28"}'}})],
            ['malformed date', TestHelper.getUserMock({props: {timeOff: '{"start_date":"next monday","end_date":"2026-12-28"}'}})],
        ])('should return undefined and never throw for %s', (_, user) => {
            expect(() => getUserTimeOff(user)).not.toThrow();
            expect(getUserTimeOff(user)).toBeUndefined();
        });

        test('should ignore time off on bots', () => {
            const bot = TestHelper.getUserMock({is_bot: true, props: {timeOff: JSON.stringify(window)}});
            expect(getUserTimeOff(bot)).toBeUndefined();
        });
    });

    describe('getLocalDateString', () => {
        test.each([
            ['UTC', '2026-11-20T23:30:00Z', 'UTC', '2026-11-20'],
            ['UTC+14 is already tomorrow', '2026-11-20T23:30:00Z', 'Pacific/Kiritimati', '2026-11-21'],
            ['UTC-12 is still yesterday', '2026-11-21T03:00:00Z', 'Etc/GMT+12', '2026-11-20'],
            ['Los Angeles in the evening', '2026-11-21T05:00:00Z', 'America/Los_Angeles', '2026-11-20'],
            ['across a year boundary', '2027-01-01T02:00:00Z', 'America/New_York', '2026-12-31'],
        ])('%s', (_, instant, timeZone, expected) => {
            expect(getLocalDateString(new Date(instant), timeZone)).toBe(expected);
        });

        test.each(['Not/AZone', ''])('should fall back to UTC for the invalid timezone %p', (timeZone) => {
            expect(getLocalDateString(new Date('2026-11-20T23:30:00Z'), timeZone)).toBe('2026-11-20');
        });
    });

    describe('isTimeOffActive', () => {
        test.each([
            ['the day before the start', '2026-12-20', false],
            ['the start date (inclusive)', '2026-12-21', true],
            ['a day in the middle', '2026-12-24', true],
            ['the end date (inclusive)', '2026-12-28', true],
            ['the day after the end', '2026-12-29', false],
        ])('%s', (_, today, expected) => {
            expect(isTimeOffActive(window, today)).toBe(expected);
        });

        test('should be false without time off', () => {
            expect(isTimeOffActive(undefined, '2026-12-24')).toBe(false);
        });

        test('should work across a year boundary', () => {
            const newYear = {...window, start_date: '2026-12-30', end_date: '2027-01-02'};
            expect(isTimeOffActive(newYear, '2027-01-01')).toBe(true);
            expect(isTimeOffActive(newYear, '2027-01-03')).toBe(false);
        });
    });

    describe('formatTimeOffDate', () => {
        test('should format as weekday, month and day for en', () => {
            expect(formatTimeOffDate('2026-12-28', 'en', '2026-11-20')).toBe('Mon, Dec 28');
        });

        test('should add the year only when it differs from today', () => {
            expect(formatTimeOffDate('2027-01-04', 'en', '2026-12-30')).toBe('Mon, Jan 4, 2027');
            expect(formatTimeOffDate('2027-01-04', 'en', '2027-01-01')).toBe('Mon, Jan 4');
        });

        test('should use the given locale', () => {
            const expected = new Intl.DateTimeFormat('fr', {weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'}).format(new Date(Date.UTC(2026, 11, 28)));
            expect(formatTimeOffDate('2026-12-28', 'fr', '2026-11-20')).toBe(expected);
        });

        test('should never shift the day because of the viewer timezone', () => {
            /* eslint-disable no-process-env */
            const originalTZ = process.env.TZ;
            try {
                for (const tz of ['America/Los_Angeles', 'Etc/GMT+12', 'Pacific/Kiritimati']) {
                    process.env.TZ = tz;
                    expect(formatTimeOffDate('2026-01-01', 'en', '2026-06-01')).toBe('Thu, Jan 1');
                }
            } finally {
                process.env.TZ = originalTZ;
            }
            /* eslint-enable no-process-env */
        });
    });

    describe('countNoteCodePoints', () => {
        test('should expose the server limit', () => {
            expect(NOTE_MAX_CODE_POINTS).toBe(100);
        });

        test.each([
            ['plain ASCII', 'Family trip', 11],
            ['an astral emoji counts once, not as two UTF-16 units', '😀', 1],
            ['a ZWJ family emoji counts each code point', '👨‍👩‍👧', 5],
            ['a combining accent counts separately', 'e\u0301', 2],
            ['surrounding whitespace is trimmed', '  Family trip \n', 11],
            ['a byte order mark is trimmed like the server does', '\uFEFFFamily trip', 11],
            ['100 emoji are exactly at the limit', '😀'.repeat(100), 100],
        ])('%s', (_, note, expected) => {
            expect(countNoteCodePoints(note)).toBe(expected);
        });
    });
});
