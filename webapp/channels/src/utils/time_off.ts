// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

/* eslint-disable @typescript-eslint/no-unused-vars */

import type {TimeOff, UserProfile} from '@mattermost/types/users';

// RMFB-1 stubs: the signatures are final, the bodies are not implemented yet.

export const NOTE_MAX_CODE_POINTS = 100;

export function getUserTimeOff(user?: UserProfile): TimeOff | undefined {
    return undefined;
}

export function getLocalDateString(now: Date, timeZone: string): string {
    return '';
}

export function isTimeOffActive(timeOff: TimeOff | undefined, today: string): boolean {
    return false;
}

export function formatTimeOffDate(date: string, locale: string, today: string): string {
    return '';
}

export function countNoteCodePoints(note: string): number {
    return -1;
}
