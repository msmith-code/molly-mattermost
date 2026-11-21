// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {execFileSync} from 'child_process';
import path from 'path';
import {pathToFileURL} from 'url';

import type {TimeOff} from '@mattermost/types/users';

import {TestHelper} from 'utils/test_helper';

import {
    NOTE_MAX_CODE_POINTS,
    countNoteCodePoints,
    formatTimeOffDate,
    getUserTimeOff,
    isTimeOffActive,
} from './time_off';

const window: TimeOff = {start_date: '2026-12-21', end_date: '2026-12-28', backup_user_id: 'backup1', note: 'Family trip'};

const timeOffModuleURL = pathToFileURL(path.join(__dirname, 'time_off.ts')).href;

// Jest runs with TZ=Etc/UTC, and assigning process.env.TZ inside a test does not change how Date or Intl
// resolve the local timezone. Timezone tests therefore evaluate the helper in a fresh Node process
// started with the given TZ (Node strips the TypeScript types on import).
function evaluateInTimezone(processTimeZone: string, expression: string): unknown {
    const script = `import(${JSON.stringify(timeOffModuleURL)}).then((m) => process.stdout.write(JSON.stringify(${expression}) ?? 'null'));`;
    const output = execFileSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', script], {
        encoding: 'utf8',
        env: {...process.env, TZ: processTimeZone}, // eslint-disable-line no-process-env
    });
    return JSON.parse(output);
}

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

        test('should return undefined for dates that do not exist on the calendar', () => {
            const windows: Record<string, [string, string]> = {
                'valid window': ['2026-12-21', '2026-12-28'],
                'valid leap day': ['2028-02-29', '2028-03-01'],
                'start February 30': ['2026-02-30', '2026-03-02'],
                'start month 13': ['2026-13-01', '2026-12-28'],
                'start month 00': ['2026-00-10', '2026-12-28'],
                'end day 00': ['2026-12-21', '2026-12-00'],
                'end day 32': ['2026-12-21', '2026-12-32'],
                'end February 29 in 2027': ['2027-02-20', '2027-02-29'],
            };
            const found = Object.fromEntries(Object.entries(windows).map(([name, [start, end]]) => {
                const user = TestHelper.getUserMock({props: {timeOff: JSON.stringify({start_date: start, end_date: end})}});
                return [name, getUserTimeOff(user) !== undefined];
            }));
            expect(found).toEqual({
                'valid window': true,
                'valid leap day': true,
                'start February 30': false,
                'start month 13': false,
                'start month 00': false,
                'end day 00': false,
                'end day 32': false,
                'end February 29 in 2027': false,
            });
        });

        test('should ignore time off on bots', () => {
            const bot = TestHelper.getUserMock({is_bot: true, props: {timeOff: JSON.stringify(window)}});
            expect(getUserTimeOff(bot)).toBeUndefined();
        });
    });

    describe('getLocalDateString', () => {
        // Each case runs in a process timezone whose local date differs from the expected one,
        // so an implementation that ignores the timeZone argument (or falls back to local time) fails.
        test.each([
            ['UTC', '2026-11-20T23:30:00Z', 'UTC', 'Pacific/Kiritimati', '2026-11-20'],
            ['UTC+14 is already tomorrow', '2026-11-20T23:30:00Z', 'Pacific/Kiritimati', 'Etc/GMT+12', '2026-11-21'],
            ['UTC-12 is still yesterday', '2026-11-21T03:00:00Z', 'Etc/GMT+12', 'Pacific/Kiritimati', '2026-11-20'],
            ['Los Angeles in the evening', '2026-11-21T05:00:00Z', 'America/Los_Angeles', 'Pacific/Kiritimati', '2026-11-20'],
            ['across a year boundary', '2027-01-01T02:00:00Z', 'America/New_York', 'Pacific/Kiritimati', '2026-12-31'],
            ['invalid timezone falls back to UTC, not local time', '2026-11-20T23:30:00Z', 'Not/AZone', 'Pacific/Kiritimati', '2026-11-20'],
            ['empty timezone falls back to UTC, not local time', '2026-11-20T23:30:00Z', '', 'Pacific/Kiritimati', '2026-11-20'],
        ])('%s', (_, instant, timeZone, processTimeZone, expected) => {
            const result = evaluateInTimezone(processTimeZone, `m.getLocalDateString(new Date(${JSON.stringify(instant)}), ${JSON.stringify(timeZone)})`);
            expect(result).toBe(expected);
        });
    });

    describe('isTimeOffActive', () => {
        test('should be active from the start date to the end date inclusive', () => {
            const days = ['2026-12-20', '2026-12-21', '2026-12-24', '2026-12-28', '2026-12-29'];
            expect(days.map((today) => isTimeOffActive(window, today))).toEqual([false, true, true, true, false]);
        });

        test('should be false without time off, even on a day an actual window covers', () => {
            expect([isTimeOffActive(undefined, '2026-12-24'), isTimeOffActive(window, '2026-12-24')]).toEqual([false, true]);
        });

        test('should work across a year boundary', () => {
            const newYear = {...window, start_date: '2026-12-30', end_date: '2027-01-02'};
            expect([isTimeOffActive(newYear, '2027-01-01'), isTimeOffActive(newYear, '2027-01-03')]).toEqual([true, false]);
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

        // West of UTC, a date parsed as UTC midnight and formatted in local time shows the previous day.
        // East of UTC, a date built at local midnight and formatted in UTC shows the previous day.
        test.each(['America/Los_Angeles', 'Etc/GMT+12', 'Pacific/Kiritimati', 'Asia/Tokyo'])(
            'should never shift the day when the viewer is in %s',
            (processTimeZone) => {
                const result = evaluateInTimezone(processTimeZone, "m.formatTimeOffDate('2026-01-01', 'en', '2026-06-01')");
                expect(result).toBe('Thu, Jan 1');
            },
        );
    });

    describe('countNoteCodePoints', () => {
        test.each([
            ['plain ASCII', 'Family trip', 11],
            ['an astral emoji counts once, not as two UTF-16 units', '😀', 1],
            ['a ZWJ family emoji counts each code point', '👨‍👩‍👧', 5],
            ['a combining accent counts separately', 'e\u0301', 2],
            ['surrounding whitespace is trimmed', '  Family trip \n', 11],
            ['a byte order mark is trimmed like the server does', '\uFEFFFamily trip', 11],
        ])('%s', (_, note, expected) => {
            expect(countNoteCodePoints(note)).toBe(expected);
        });

        test('100 emoji are exactly at the server limit', () => {
            expect(NOTE_MAX_CODE_POINTS).toBe(100);
            expect(countNoteCodePoints('😀'.repeat(100))).toBe(NOTE_MAX_CODE_POINTS);
        });
    });
});
