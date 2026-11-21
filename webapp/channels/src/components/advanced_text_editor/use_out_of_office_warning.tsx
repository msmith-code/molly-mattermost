// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {useEffect} from 'react';
import {useDispatch, useSelector} from 'react-redux';

import {getMissingProfilesByIds} from 'mattermost-redux/actions/users';
import {getDirectChannel} from 'mattermost-redux/selectors/entities/channels';
import {getCurrentTimezone} from 'mattermost-redux/selectors/entities/timezone';
import {getCurrentUserId, getUser} from 'mattermost-redux/selectors/entities/users';

import {getCurrentLocale} from 'selectors/i18n';

import {formatTimeOffDate, getLocalDateString, getUserTimeOff, isTimeOffActive} from 'utils/time_off';

import type {GlobalState} from 'types/store';

export type OutOfOfficeWarningInfo = {
    endDate: string;
    backupUsername: string;
};

export default function useOutOfOfficeWarning(channelId: string): OutOfOfficeWarningInfo | undefined {
    const dispatch = useDispatch();

    const teammateId = useSelector((state: GlobalState) => getDirectChannel(state, channelId)?.teammate_id || '');
    const teammate = useSelector((state: GlobalState) => (teammateId ? getUser(state, teammateId) : undefined));
    const currentUserId = useSelector(getCurrentUserId);
    const timezone = useSelector(getCurrentTimezone);
    const locale = useSelector(getCurrentLocale);

    const isPerson = Boolean(teammate) && teammate?.id !== currentUserId && !teammate?.is_bot;
    const timeOff = isPerson ? getUserTimeOff(teammate) : undefined;
    const today = getLocalDateString(new Date(), timezone);
    const isActive = isTimeOffActive(timeOff, today);

    const backupUserId = isActive ? timeOff?.backup_user_id ?? '' : '';
    const backupUser = useSelector((state: GlobalState) => (backupUserId ? getUser(state, backupUserId) : undefined));
    const isBackupLoaded = Boolean(backupUser);

    useEffect(() => {
        if (backupUserId && !isBackupLoaded) {
            dispatch(getMissingProfilesByIds([backupUserId]));
        }
    }, [backupUserId, isBackupLoaded, dispatch]);

    if (!timeOff || !isActive) {
        return undefined;
    }

    return {
        endDate: formatTimeOffDate(timeOff.end_date, locale, today),
        backupUsername: backupUser && !backupUser.delete_at ? backupUser.username : '',
    };
}
