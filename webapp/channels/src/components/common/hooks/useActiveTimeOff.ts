// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {useSelector} from 'react-redux';

import type {TimeOff, UserProfile} from '@mattermost/types/users';

import {getCurrentTimezone} from 'mattermost-redux/selectors/entities/timezone';

import {getCurrentLocale} from 'selectors/i18n';

import {formatTimeOffDate, getLocalDateString, getUserTimeOff, isTimeOffActive} from 'utils/time_off';

import {useUser} from './useUser';

export type ActiveTimeOff = {
    timeOff: TimeOff;
    endDate: string;
    backup?: UserProfile;
};

export function useActiveTimeOff(user?: UserProfile): ActiveTimeOff | undefined {
    const timezone = useSelector(getCurrentTimezone);
    const locale = useSelector(getCurrentLocale);

    const timeOff = getUserTimeOff(user);
    const today = getLocalDateString(new Date(), timezone);
    const activeTimeOff = isTimeOffActive(timeOff, today) ? timeOff : undefined;

    const backup = useUser(activeTimeOff?.backup_user_id ?? '');

    if (!activeTimeOff) {
        return undefined;
    }

    return {
        timeOff: activeTimeOff,
        endDate: formatTimeOffDate(activeTimeOff.end_date, locale, today),

        // The time-off API checks that the backup is an active, non-bot user when the window is saved, but plugins and shared
        // channel sync can write a window without that check, and the backup can be deactivated or converted to a bot later.
        backup: backup && backup.delete_at === 0 && !backup.is_bot ? backup : undefined,
    };
}
