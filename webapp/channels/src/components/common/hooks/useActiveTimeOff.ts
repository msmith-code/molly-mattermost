// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {TimeOff, UserProfile} from '@mattermost/types/users';

export type ActiveTimeOff = {
    timeOff: TimeOff;
    endDate: string;
    backup?: UserProfile;
};

export function useActiveTimeOff(user?: UserProfile): ActiveTimeOff | undefined {
    return undefined;
}
