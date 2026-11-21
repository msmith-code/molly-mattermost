// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {TimeOff, UserProfile} from '@mattermost/types/users';

import {UserTypes} from 'mattermost-redux/action_types';
import {Client4} from 'mattermost-redux/client';
import {getCurrentUser} from 'mattermost-redux/selectors/entities/users';
import type {ActionFuncAsync} from 'mattermost-redux/types/actions';

import {forceLogoutIfNecessary} from './helpers';

// Errors aren't sent to logError: the time off modal shows the server's message itself.
export function setMyTimeOff(timeOff: TimeOff): ActionFuncAsync<TimeOff> {
    return async (dispatch, getState) => {
        let saved: TimeOff;
        try {
            saved = await Client4.setUserTimeOff('me', timeOff);
        } catch (error) {
            forceLogoutIfNecessary(error, dispatch, getState);
            return {error};
        }

        // Updates the store right away rather than waiting for the user_updated websocket event.
        // The copy keeps its old update_at, so the event's newer copy still replaces it.
        const currentUser = getCurrentUser(getState());
        if (currentUser) {
            const user: UserProfile = {...currentUser, props: {...currentUser.props, timeOff: JSON.stringify(saved)}};
            dispatch({type: UserTypes.RECEIVED_ME, data: user});
        }
        return {data: saved};
    };
}

export function removeMyTimeOff(): ActionFuncAsync<boolean> {
    return async (dispatch, getState) => {
        try {
            await Client4.removeUserTimeOff('me');
        } catch (error) {
            forceLogoutIfNecessary(error, dispatch, getState);
            return {error};
        }

        const currentUser = getCurrentUser(getState());
        if (currentUser?.props && 'timeOff' in currentUser.props) {
            const props = {...currentUser.props};
            delete props.timeOff;
            dispatch({type: UserTypes.RECEIVED_ME, data: {...currentUser, props}});
        }
        return {data: true};
    };
}
