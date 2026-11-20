// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';
import {FormattedMessage} from 'react-intl';

import type {UserProfile} from '@mattermost/types/users';

import {useActiveTimeOff} from 'components/common/hooks/useActiveTimeOff';

type Props = {
    user: UserProfile;
    haveOverrideProp: boolean;
};

// The time-off API trims only the ends of the note, so a note within its limit can still be mostly line breaks.
function tidyNote(note: string) {
    return note.replace(/\r\n/g, '\n').replace(/\n(?:[^\S\n]*\n)+/g, '\n\n').trim();
}

const ProfilePopoverTimeOff = ({user, haveOverrideProp}: Props) => {
    const activeTimeOff = useActiveTimeOff(haveOverrideProp ? undefined : user);

    if (!activeTimeOff) {
        return null;
    }

    const {timeOff, endDate, backup} = activeTimeOff;
    const note = tidyNote(timeOff.note);

    return (
        <div
            role='group'
            aria-labelledby='user-popover__time-off-title'
            className='user-popover__time-status-container user-popover__time-off'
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
                    values={{date: endDate}}
                />
            </p>
            {backup && (
                <p className='user-popover__subtitle-text'>
                    <FormattedMessage
                        id='user_profile.time_off.backup'
                        defaultMessage='Backup: @{username}'
                        values={{username: backup.username}}
                    />
                </p>
            )}
            {note && (
                <p className='user-popover__subtitle-text user-popover__time-off-note'>
                    {note}
                </p>
            )}
        </div>
    );
};

export default ProfilePopoverTimeOff;
