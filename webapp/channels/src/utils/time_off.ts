// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {TimeOff, UserProfile} from '@mattermost/types/users';

export function getUserTimeOff(user?: Pick<UserProfile, 'props'>): TimeOff | undefined {
    return undefined;
}

export function getLocalDateString(now: Date, timeZone?: string): string {
    return '';
}

export function isTimeOffActive(timeOff: TimeOff | undefined, today: string): boolean {
    return false;
}

export function formatTimeOffDate(date: string, locale: string, today: string): string {
    return '';
}
