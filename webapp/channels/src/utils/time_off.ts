// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

/* eslint-disable @typescript-eslint/no-unused-vars */

import type {TimeOff, UserProfile} from '@mattermost/types/users';

// RMFB-1 stubs: the signatures are final, the bodies are not implemented yet.
// They return sentinel values that no correct implementation returns, so every test fails on its assertions.

export const NOTE_MAX_CODE_POINTS = 100;

const NOT_IMPLEMENTED = 'not-implemented';

export function getUserTimeOff(user?: UserProfile): TimeOff | undefined {
    return {start_date: NOT_IMPLEMENTED, end_date: NOT_IMPLEMENTED, backup_user_id: NOT_IMPLEMENTED, note: NOT_IMPLEMENTED};
}

export function getLocalDateString(now: Date, timeZone: string): string {
    return NOT_IMPLEMENTED;
}

export function isTimeOffActive(timeOff: TimeOff | undefined, today: string): boolean {
    return false;
}

export function formatTimeOffDate(date: string, locale: string, today: string): string {
    return NOT_IMPLEMENTED;
}

export function countNoteCodePoints(note: string): number {
    return -1;
}
