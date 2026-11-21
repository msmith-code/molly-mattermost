// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {TimeOff} from '@mattermost/types/users';

import type {ActionFuncAsync} from 'mattermost-redux/types/actions';

export function setMyTimeOff(_timeOff: TimeOff): ActionFuncAsync<TimeOff> { // eslint-disable-line @typescript-eslint/no-unused-vars
    return async () => {
        return {error: new Error('not implemented')};
    };
}

export function removeMyTimeOff(): ActionFuncAsync<boolean> {
    return async () => {
        return {error: new Error('not implemented')};
    };
}
