// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React, {useEffect} from 'react';
import {FormattedMessage} from 'react-intl';
import {useDispatch, useSelector} from 'react-redux';

import type {UserProfile} from '@mattermost/types/users';

import {getMissingProfilesByIds} from 'mattermost-redux/actions/users';
import {getUser} from 'mattermost-redux/selectors/entities/users';

import {getCurrentLocale} from 'selectors/i18n';

import {formatTimeOffDate, getLocalDateString, getUserTimeOff, isTimeOffActive} from 'utils/time_off';

import type {GlobalState} from 'types/store';

type Props = {
    user: UserProfile;
    currentUserTimezone: string | undefined;
    haveOverrideProp: boolean;
};

const ProfilePopoverTimeOff = ({
    user,
    currentUserTimezone,
    haveOverrideProp,
}: Props) => {
    const dispatch = useDispatch();
    const locale = useSelector(getCurrentLocale);

    const timeOff = haveOverrideProp ? undefined : getUserTimeOff(user);
    const today = getLocalDateString(new Date(), currentUserTimezone ?? '');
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
        return null;
    }

    return (
        <div
            id='user-popover-time-off'
            className='user-popover__time-status-container'
            role='group'
            aria-labelledby='user-popover__time-off-title'
        >
            <strong
                id='user-popover__time-off-title'
                className='user-popover__subtitle'
            >
                <FormattedMessage
                    id='user_profile.time_off.title'
                    defaultMessage='Out of office'
                />
            </strong>
            <p className='user-popover__subtitle-text'>
                <FormattedMessage
                    id='user_profile.time_off.until'
                    defaultMessage='Until {date}'
                    values={{date: formatTimeOffDate(timeOff.end_date, locale, today)}}
                />
            </p>
            {backupUser && !backupUser.delete_at && (
                <p className='user-popover__subtitle-text'>
                    <FormattedMessage
                        id='user_profile.time_off.backup'
                        defaultMessage='Backup: @{username}'
                        values={{username: backupUser.username}}
                    />
                </p>
            )}
            {timeOff.note && (
                <p className='user-popover__subtitle-text user-popover__time-off-note'>
                    {timeOff.note}
                </p>
            )}
        </div>
    );
};

export default ProfilePopoverTimeOff;
