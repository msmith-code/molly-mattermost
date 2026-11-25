// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {PropertyField} from '@mattermost/types/properties';

import {Client4} from 'mattermost-redux/client';

import {fetchPropertyFields, fetchSystemPropertyValues} from './properties';

import configureStore from '../../test/test_store';

describe('Actions.Properties', () => {
    const loggedOutState = {
        entities: {
            users: {
                currentUserId: '',
            },
        },
    };
    const loggedInState = {
        entities: {
            users: {
                currentUserId: 'user-id',
            },
        },
    };

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('does not fetch property fields without a logged-in user', async () => {
        const store = configureStore(loggedOutState);
        const spy = jest.spyOn(Client4, 'getPropertyFields');

        const result = await store.dispatch(fetchPropertyFields('access_control', 'system', 'system', ''));

        expect(spy).not.toHaveBeenCalled();
        expect(result).toEqual({data: []});
    });

    it('fetches property fields for a logged-in user and stores them', async () => {
        const store = configureStore(loggedInState);
        const field = {
            id: 'field1',
            group_id: 'access_control',
            name: 'classification',
            type: 'select',
            object_type: 'system',
            target_type: 'system',
            target_id: '',
            create_at: 1,
            update_at: 1,
            delete_at: 0,
        } as PropertyField;
        const spy = jest.spyOn(Client4, 'getPropertyFields').mockResolvedValueOnce([field]).mockResolvedValueOnce([]);

        const result = await store.dispatch(fetchPropertyFields('access_control', 'system', 'system', ''));

        expect(spy).toHaveBeenCalledWith('access_control', 'system', 'system', '', expect.any(Object));
        expect(result).toEqual({data: [field]});
        expect(store.getState().entities.properties.fields.byId.field1).toEqual(field);
    });

    it('returns a session error from property fields instead of rejecting', async () => {
        const store = configureStore(loggedInState);
        const error = {
            message: 'Invalid or expired session, please login again.',
            server_error_id: 'api.context.session_expired.app_error',
            status_code: 401,
            url: 'http://localhost:8065/api/v4/properties/groups/access_control/system/fields?target_type=system',
        };
        jest.spyOn(Client4, 'getPropertyFields').mockRejectedValue(error);

        const result = await store.dispatch(fetchPropertyFields('access_control', 'system', 'system'));

        expect(result).toEqual({error});
    });

    it('does not fetch system property values without a logged-in user', async () => {
        const store = configureStore(loggedOutState);
        const spy = jest.spyOn(Client4, 'getSystemPropertyValues');

        const result = await store.dispatch(fetchSystemPropertyValues('access_control'));

        expect(spy).not.toHaveBeenCalled();
        expect(result).toEqual({data: []});
    });

    it('returns a session error from system property values instead of rejecting', async () => {
        const store = configureStore(loggedInState);
        const error = {
            message: 'Invalid or expired session, please login again.',
            server_error_id: 'api.context.session_expired.app_error',
            status_code: 401,
            url: 'http://localhost:8065/api/v4/properties/groups/access_control/system/values',
        };
        jest.spyOn(Client4, 'getSystemPropertyValues').mockRejectedValue(error);

        const result = await store.dispatch(fetchSystemPropertyValues('access_control'));

        expect(result).toEqual({error});
    });
});
