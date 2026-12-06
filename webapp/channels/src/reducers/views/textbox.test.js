// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import textboxReducer from 'reducers/views/textbox';

import {ActionTypes} from 'utils/constants';

describe('Reducers.RHS', () => {
    const initialState = {
        shouldShowPreviewOnChannelSettingsPurposeModal: false,
    };

    test('Initial state', () => {
        const nextState = textboxReducer(
            {},
            {},
        );

        expect(nextState).toEqual(initialState);
    });

    test('update show preview value on channel settings purpose modal', () => {
        const nextState = textboxReducer(
            {},
            {
                type: ActionTypes.SET_SHOW_PREVIEW_ON_CHANNEL_SETTINGS_PURPOSE_MODAL,
                showPreview: true,
            },
        );

        expect(nextState).toEqual({
            ...initialState,
            shouldShowPreviewOnChannelSettingsPurposeModal: true,
        });
    });
});
