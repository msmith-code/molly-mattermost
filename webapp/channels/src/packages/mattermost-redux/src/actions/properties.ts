// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {ServerError} from '@mattermost/types/errors';
import type {
    PropertyField,
    PropertyValue,
} from '@mattermost/types/properties';

import {Client4} from 'mattermost-redux/client';
import {getCurrentUserId} from 'mattermost-redux/selectors/entities/users';
import type {ActionFuncAsync} from 'mattermost-redux/types/actions';

import {logError} from './errors';
import {forceLogoutIfNecessary} from './helpers';

import PropertyTypes from '../action_types/properties';

/**
 * Fetches property fields for a given group, object type, and target scope,
 * then stores them in the Redux property fields state.
 */
export function fetchPropertyFields(
    groupName: string,
    objectType: string,
    targetType: string,
    targetId?: string,
): ActionFuncAsync<PropertyField[]> {
    return async (dispatch, getState) => {
        // Property field routes require a session. Callers such as the global
        // classification banners stay mounted through logout and the subsequent
        // full-page reload, so skip the request when nobody is logged in.
        if (!getCurrentUserId(getState())) {
            return {data: []};
        }

        let fields: PropertyField[] = [];
        const maxItems = 500;
        let fetched = 0;
        let cursorId: string | undefined;
        let cursorCreateAt: number | undefined;

        try {
            while (fetched < maxItems) {
                // eslint-disable-next-line no-await-in-loop
                const page = await Client4.getPropertyFields(
                    groupName,
                    objectType,
                    targetType,
                    targetId,
                    {cursorId, cursorCreateAt},
                );
                fields = fields.concat(page);

                if (page.length === 0) {
                    break;
                }

                fetched += page.length;
                const last = page[page.length - 1];
                cursorId = last.id;
                cursorCreateAt = last.create_at;
            }
        } catch (error) {
            const serverError = error as ServerError;
            forceLogoutIfNecessary(serverError, dispatch, getState);
            dispatch(logError(serverError));
            return {error: serverError};
        }

        dispatch({
            type: PropertyTypes.RECEIVED_PROPERTY_FIELDS,
            data: {fields},
        });

        return {data: fields};
    };
}

/**
 * Fetches all system-scoped property values for a given group via the
 * dedicated `/system/values` endpoint, then stores them in Redux.
 */
export function fetchSystemPropertyValues<T = unknown>(
    groupName: string,
): ActionFuncAsync<Array<PropertyValue<T>>> {
    return async (dispatch, getState) => {
        if (!getCurrentUserId(getState())) {
            return {data: []};
        }

        let values: Array<PropertyValue<T>>;
        try {
            values = (await Client4.getSystemPropertyValues<T>(groupName)) ?? [];
        } catch (error) {
            const serverError = error as ServerError;
            forceLogoutIfNecessary(serverError, dispatch, getState);
            dispatch(logError(serverError));
            return {error: serverError};
        }

        dispatch({
            type: PropertyTypes.RECEIVED_PROPERTY_VALUES,
            data: {values},
        });

        return {data: values};
    };
}
