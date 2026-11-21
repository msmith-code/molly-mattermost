// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

export type TimeOffForm = {
    start_date: string;
    end_date: string;
    note: string;
};

export type TimeOffFormErrors = {
    start_date?: 'required';
    end_date?: 'required' | 'before_start' | 'too_long';
    note?: 'too_long';
};

export function getTimeOffFormErrors(_form: TimeOffForm): TimeOffFormErrors { // eslint-disable-line @typescript-eslint/no-unused-vars
    return {start_date: 'not-implemented'} as unknown as TimeOffFormErrors;
}
