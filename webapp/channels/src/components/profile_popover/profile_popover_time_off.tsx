// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';

import type {UserProfile} from '@mattermost/types/users';

type Props = {
    user: UserProfile;
    currentUserTimezone: string | undefined;
    haveOverrideProp: boolean;
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const ProfilePopoverTimeOff = (_props: Props) => {
    return <span>{'not-implemented'}</span>;
};

export default ProfilePopoverTimeOff;
