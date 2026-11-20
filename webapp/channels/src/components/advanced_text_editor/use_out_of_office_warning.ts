// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {useEffect, useMemo, useState} from 'react';
import {useSelector} from 'react-redux';

import {getDirectChannel} from 'mattermost-redux/selectors/entities/channels';
import {getCurrentTimezone} from 'mattermost-redux/selectors/entities/timezone';
import {getCurrentUserId, getUser, makeGetDisplayName} from 'mattermost-redux/selectors/entities/users';

import {getCurrentLocale} from 'selectors/i18n';

import {useUser} from 'components/common/hooks/useUser';

import {formatTimeOffDate, getLocalDateString, getUserTimeOff, isTimeOffActive} from 'utils/time_off';

import type {GlobalState} from 'types/store';

export type OutOfOfficeWarningInfo = {
    displayName: string;
    endDate: string;
    backupUsername?: string;
};

const MINUTE = 60 * 1000;

function useLocalDate(timezone: string, enabled: boolean) {
    const [today, setToday] = useState(() => getLocalDateString(new Date(), timezone));

    useEffect(() => {
        setToday(getLocalDateString(new Date(), timezone));
        if (!enabled) {
            return undefined;
        }

        const interval = setInterval(() => setToday(getLocalDateString(new Date(), timezone)), MINUTE);
        return () => clearInterval(interval);
    }, [timezone, enabled]);

    return today;
}

export default function useOutOfOfficeWarning(channelId: string): OutOfOfficeWarningInfo | undefined {
    const getDisplayName = useMemo(() => makeGetDisplayName(), []);

    const currentUserId = useSelector(getCurrentUserId);
    const teammateId = useSelector((state: GlobalState) => getDirectChannel(state, channelId)?.teammate_id || '');
    const teammate = useSelector((state: GlobalState) => (teammateId ? getUser(state, teammateId) : undefined));
    const displayName = useSelector((state: GlobalState) => (teammateId ? getDisplayName(state, teammateId) : ''));
    const timezone = useSelector(getCurrentTimezone);
    const locale = useSelector(getCurrentLocale);

    const canBeOut = Boolean(teammate) && teammateId !== currentUserId && !teammate?.is_bot && !teammate?.delete_at;
    const timeOffJson = canBeOut ? teammate?.props?.timeOff : undefined;
    const timeOff = useMemo(() => (timeOffJson ? getUserTimeOff({props: {timeOff: timeOffJson}}) : undefined), [timeOffJson]);

    const today = useLocalDate(timezone, Boolean(timeOff));
    const activeTimeOff = isTimeOffActive(timeOff, today) ? timeOff : undefined;

    // The time-off API checks the backup when the window is saved, but plugins and shared channel sync can write a window
    // without that check, and the backup can be deactivated or converted to a bot later.
    const backup = useUser(activeTimeOff?.backup_user_id ?? '');
    const backupUsername = backup && !backup.delete_at && !backup.is_bot ? backup.username : undefined;

    return useMemo(() => {
        if (!activeTimeOff) {
            return undefined;
        }

        return {
            displayName,
            endDate: formatTimeOffDate(activeTimeOff.end_date, locale, today),
            ...(backupUsername ? {backupUsername} : {}),
        };
    }, [activeTimeOff, displayName, locale, today, backupUsername]);
}
