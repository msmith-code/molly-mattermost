// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {IncomingWebhook, IncomingWebhooksWithCount, OutgoingWebhook, DialogSubmission, SubmitDialogResponse} from '@mattermost/types/integrations';

import * as IntegrationActions from 'mattermost-redux/actions/integrations';
import {getProfilesByIds} from 'mattermost-redux/actions/users';
import {appsEnabled} from 'mattermost-redux/selectors/entities/apps';
import {getDialogArguments} from 'mattermost-redux/selectors/entities/integrations';
import {getCurrentTeamId} from 'mattermost-redux/selectors/entities/teams';
import {getCurrentUserId, getUser} from 'mattermost-redux/selectors/entities/users';

import type {ActionFuncAsync} from 'types/store';

const DEFAULT_PAGE_SIZE = 100;

function loadProfiles<T>(items: T[], getUserId: (item: T) => string): ActionFuncAsync {
    return async (dispatch, getState) => {
        const state = getState();
        const profilesToLoad: {[key: string]: boolean} = {};
        for (let i = 0; i < items.length; i++) {
            const userId = getUserId(items[i]);
            if (!getUser(state, userId)) {
                profilesToLoad[userId] = true;
            }
        }

        const list = Object.keys(profilesToLoad);
        if (list.length === 0) {
            return {data: null};
        }

        dispatch(getProfilesByIds(list));
        return {data: null};
    };
}

export function loadIncomingHooksAndProfilesForTeam(teamId: string, page = 0, perPage = DEFAULT_PAGE_SIZE, includeTotalCount = false): ActionFuncAsync<IncomingWebhook[] | IncomingWebhooksWithCount> {
    return async (dispatch) => {
        const {data} = await dispatch(IntegrationActions.getIncomingHooks(teamId, page, perPage, includeTotalCount));
        if (data) {
            const isWebhooksWithCount = IntegrationActions.isIncomingWebhooksWithCount(data);
            const hooks = isWebhooksWithCount ? (data as IncomingWebhooksWithCount).incoming_webhooks : data;
            dispatch(loadProfiles(hooks as IncomingWebhook[], (hook) => hook.user_id));
        }
        return {data};
    };
}

export function loadOutgoingHooksAndProfilesForTeam(teamId: string, page = 0, perPage = DEFAULT_PAGE_SIZE): ActionFuncAsync<OutgoingWebhook[]> {
    return async (dispatch) => {
        const {data} = await dispatch(IntegrationActions.getOutgoingHooks('', teamId, page, perPage));
        if (data) {
            dispatch(loadProfiles(data, (hook) => hook.creator_id));
        }
        return {data};
    };
}

export function loadCommandsAndProfilesForTeam(teamId: string): ActionFuncAsync {
    return async (dispatch) => {
        const {data} = await dispatch(IntegrationActions.getCustomTeamCommands(teamId));
        if (data) {
            dispatch(loadProfiles(data, (command) => command.creator_id));
        }
        return {data};
    };
}

export function loadOAuthAppsAndProfiles(page = 0, perPage = DEFAULT_PAGE_SIZE): ActionFuncAsync {
    return async (dispatch, getState) => {
        if (appsEnabled(getState())) {
            dispatch(IntegrationActions.getAppsOAuthAppIDs());
        }
        const {data} = await dispatch(IntegrationActions.getOAuthApps(page, perPage));
        if (data) {
            dispatch(loadProfiles(data, (app) => app.creator_id));
        }
        return {data: null};
    };
}

export function loadOutgoingOAuthConnectionsAndProfiles(teamId: string, page = 0, perPage = DEFAULT_PAGE_SIZE): ActionFuncAsync<null> {
    return async (dispatch) => {
        const {data} = await dispatch(IntegrationActions.getOutgoingOAuthConnections(teamId, page, perPage));
        if (data) {
            dispatch(loadProfiles(data, (connection) => connection.creator_id));
        }
        return {data: null};
    };
}

/**
 * Proxy action for submitting an interactive dialog
 * This enhances the base Redux action by checking for dialog arguments in the state
 * before falling back to the current channel ID
 */
export function submitInteractiveDialog(submission: DialogSubmission): ActionFuncAsync<SubmitDialogResponse> {
    return async (dispatch, getState) => {
        const state = getState();

        // Get dialog arguments from state if available
        const dialogArguments = getDialogArguments(state);

        // Use channel_id from dialog arguments if available
        if (dialogArguments && dialogArguments.channel_id) {
            submission.channel_id = dialogArguments.channel_id;
        }

        // Populate user_id and team_id from current state (matching base implementation)
        submission.user_id = getCurrentUserId(state);
        submission.team_id = getCurrentTeamId(state);

        // Dispatch the base action with our enhanced submission
        const {data, error} = await dispatch(IntegrationActions.submitInteractiveDialog(submission));
        if (error) {
            return {error};
        }
        return {data};
    };
}

/**
 * Proxy action for looking up dynamic options in an interactive dialog
 * This enhances the base Redux action by checking for dialog arguments in the state
 * before falling back to the current channel ID
 */
export function lookupInteractiveDialog(submission: DialogSubmission): ActionFuncAsync<{items: Array<{text: string; value: string}>}> {
    return async (dispatch, getState) => {
        const state = getState();

        // Get dialog arguments from state if available
        const dialogArguments = getDialogArguments(state);

        // Use channel_id from dialog arguments if available
        if (dialogArguments && dialogArguments.channel_id) {
            submission.channel_id = dialogArguments.channel_id;
        }

        // Dispatch the base action with our enhanced submission
        const {data, error} = await dispatch(IntegrationActions.lookupInteractiveDialog(submission));
        if (error) {
            return {error};
        }
        return {data};
    };
}
