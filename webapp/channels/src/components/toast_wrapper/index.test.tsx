// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createMemoryHistory} from 'history';
import React from 'react';
import {Route} from 'react-router-dom';

import {renderWithContext, screen} from 'tests/react_testing_utils';

import ToastWrapper from './index';

jest.mock('./toast_wrapper', () => ({
    __esModule: true,
    default: ({teamName, channelPath, channelIdentifier}: {teamName: string; channelPath?: string; channelIdentifier?: string}) => (
        <div data-testid='toast-wrapper'>{[teamName, channelPath, channelIdentifier].join('|')}</div>
    ),
}));

describe('components/toast_wrapper/index', () => {
    test('should pass route params from the enclosing route', () => {
        renderWithContext(
            <Route path='/:team/:path(channels|messages)/:identifier'>
                <ToastWrapper
                    channelId='channel_id'
                    postListIds={[]}
                    atBottom={false}
                    lastViewedBottom={0}
                    width={1000}
                    initScrollOffsetFromBottom={0}
                    updateNewMessagesAtInChannel={jest.fn()}
                    scrollToNewMessage={jest.fn()}
                    scrollToLatestMessages={jest.fn()}
                    scrollToUnreadMessages={jest.fn()}
                    updateLastViewedBottomAt={jest.fn()}
                    showSearchHintToast={false}
                    onSearchHintDismiss={jest.fn()}
                    showScrollToBottomToast={false}
                    onScrollToBottomToastDismiss={jest.fn()}
                    hideScrollToBottomToast={jest.fn()}
                    shouldStartFromBottomWhenUnread={false}
                    isNewMessageLineReached={false}
                />
            </Route>,
            {},
            {history: createMemoryHistory({initialEntries: ['/team-name/channels/town-square']})},
        );

        expect(screen.getByTestId('toast-wrapper')).toHaveTextContent('team-name|channels|town-square');
    });
});
