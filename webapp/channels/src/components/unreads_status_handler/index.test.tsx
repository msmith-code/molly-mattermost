// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createMemoryHistory} from 'history';
import React from 'react';

import {renderWithContext, screen} from 'tests/react_testing_utils';

import UnreadsStatusHandler from './index';

jest.mock('./unreads_status_handler', () => ({
    __esModule: true,
    default: ({inGlobalThreads, inDrafts, inScheduledPosts}: {inGlobalThreads: boolean; inDrafts: boolean; inScheduledPosts: boolean}) => (
        <div data-testid='unreads-status-handler'>{JSON.stringify({inGlobalThreads, inDrafts, inScheduledPosts})}</div>
    ),
}));

describe('components/unreads_status_handler/index', () => {
    test.each([
        ['/team/channels/town-square', {inGlobalThreads: false, inDrafts: false, inScheduledPosts: false}],
        ['/team/threads', {inGlobalThreads: true, inDrafts: false, inScheduledPosts: false}],
        ['/team/threads/thread_id', {inGlobalThreads: true, inDrafts: false, inScheduledPosts: false}],
        ['/team/drafts', {inGlobalThreads: false, inDrafts: true, inScheduledPosts: false}],
        ['/team/scheduled_posts', {inGlobalThreads: false, inDrafts: false, inScheduledPosts: true}],
    ])('should derive route flags for %s', (pathname, expected) => {
        renderWithContext(
            <UnreadsStatusHandler/>,
            {},
            {history: createMemoryHistory({initialEntries: [pathname]})},
        );

        expect(screen.getByTestId('unreads-status-handler')).toHaveTextContent(JSON.stringify(expected));
    });
});
