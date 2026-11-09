// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createMemoryHistory} from 'history';
import React from 'react';

import {renderWithContext, screen} from 'tests/react_testing_utils';

import MobileChannelHeader from './index';

jest.mock('./mobile_channel_header', () => ({
    __esModule: true,
    default: ({inGlobalThreads, inDrafts}: {inGlobalThreads?: boolean; inDrafts?: boolean}) => (
        <div data-testid='mobile-channel-header'>{JSON.stringify({inGlobalThreads, inDrafts})}</div>
    ),
}));

describe('components/mobile_channel_header/index', () => {
    test.each([
        ['/team/channels/town-square', {inGlobalThreads: false, inDrafts: false}],
        ['/team/threads', {inGlobalThreads: true, inDrafts: false}],
        ['/team/threads/thread_id', {inGlobalThreads: true, inDrafts: false}],
        ['/team/drafts', {inGlobalThreads: false, inDrafts: true}],
    ])('should derive route flags for %s', (pathname, expected) => {
        renderWithContext(
            <MobileChannelHeader/>,
            {},
            {history: createMemoryHistory({initialEntries: [pathname]})},
        );

        expect(screen.getByTestId('mobile-channel-header')).toHaveTextContent(JSON.stringify(expected));
    });
});
