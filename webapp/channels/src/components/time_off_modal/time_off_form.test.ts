// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {getTimeOffFormErrors} from './time_off_form';

const VALID = {start_date: '2026-12-21', end_date: '2026-12-28', note: ''};

describe('getTimeOffFormErrors', () => {
    test('a valid form has no errors', () => {
        expect(getTimeOffFormErrors(VALID)).toEqual({});
    });

    test('both dates are required, and an impossible calendar date counts as missing', () => {
        expect([
            getTimeOffFormErrors({...VALID, start_date: ''}),
            getTimeOffFormErrors({...VALID, end_date: ''}),
            getTimeOffFormErrors({...VALID, start_date: '', end_date: ''}),
            getTimeOffFormErrors({...VALID, start_date: '2026-02-30', end_date: '2026-03-02'}),
            getTimeOffFormErrors({...VALID, end_date: '2026-13-01'}),
            getTimeOffFormErrors({...VALID, start_date: '2026-02-28', end_date: '2026-03-02'}),
        ]).toEqual([
            {start_date: 'required'},
            {end_date: 'required'},
            {start_date: 'required', end_date: 'required'},
            {start_date: 'required'},
            {end_date: 'required'},
            {},
        ]);
    });

    test('the end date must be on or after the start date', () => {
        expect([
            getTimeOffFormErrors({...VALID, start_date: '2026-12-28', end_date: '2026-12-27'}),
            getTimeOffFormErrors({...VALID, start_date: '2026-12-28', end_date: '2026-12-28'}),
            getTimeOffFormErrors({...VALID, start_date: '2027-01-01', end_date: '2026-12-31'}),
        ]).toEqual([
            {end_date: 'before_start'},
            {},
            {end_date: 'before_start'},
        ]);
    });

    test('the window is at most 365 days, counted inclusively, including across a leap day', () => {
        expect([
            getTimeOffFormErrors({...VALID, start_date: '2026-01-01', end_date: '2026-12-31'}),
            getTimeOffFormErrors({...VALID, start_date: '2026-01-01', end_date: '2027-01-01'}),
            getTimeOffFormErrors({...VALID, start_date: '2028-01-01', end_date: '2028-12-30'}),
            getTimeOffFormErrors({...VALID, start_date: '2028-01-01', end_date: '2028-12-31'}),
        ]).toEqual([
            {},
            {end_date: 'too_long'},
            {},
            {end_date: 'too_long'},
        ]);
    });

    test('the note is at most 100 code points after trimming', () => {
        expect([
            getTimeOffFormErrors({...VALID, note: 'a'.repeat(100)}),
            getTimeOffFormErrors({...VALID, note: 'a'.repeat(101)}),
            getTimeOffFormErrors({...VALID, note: '😀'.repeat(100)}),
            getTimeOffFormErrors({...VALID, note: '😀'.repeat(101)}),
            getTimeOffFormErrors({...VALID, note: `  ${'a'.repeat(100)}\n\t\uFEFF`}),
        ]).toEqual([
            {},
            {note: 'too_long'},
            {},
            {note: 'too_long'},
            {},
        ]);
    });

    test('given today, an end date before today is in the past, today and later are fine, and earlier end-date rules win', () => {
        expect([
            getTimeOffFormErrors({...VALID, start_date: '2026-11-20', end_date: '2026-11-30'}, '2026-12-01'),
            getTimeOffFormErrors({...VALID, start_date: '2026-11-20', end_date: '2026-12-01'}, '2026-12-01'),
            getTimeOffFormErrors({...VALID, start_date: '2026-12-01', end_date: '2026-12-02'}, '2026-12-01'),
            getTimeOffFormErrors({...VALID, start_date: '2026-11-30', end_date: '2026-11-29'}, '2026-12-01'),
            getTimeOffFormErrors({...VALID, start_date: '2025-01-01', end_date: '2026-01-01'}, '2026-12-01'),
            getTimeOffFormErrors({...VALID, start_date: '2026-11-20', end_date: '2026-11-30'}),
        ]).toEqual([
            {end_date: 'in_past'},
            {},
            {},
            {end_date: 'before_start'},
            {end_date: 'too_long'},
            {},
        ]);
    });

    test('reports a problem on every field at once', () => {
        expect(getTimeOffFormErrors({start_date: '', end_date: '2026-12-28', note: 'a'.repeat(101)})).toEqual({
            start_date: 'required',
            note: 'too_long',
        });
    });
});
