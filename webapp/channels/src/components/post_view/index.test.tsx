// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createMemoryHistory} from 'history';
import React from 'react';
import {Route} from 'react-router-dom';

import type {Channel} from '@mattermost/types/channels';
import type {Team, TeamMembership} from '@mattermost/types/teams';
import type {UserProfile} from '@mattermost/types/users';

import {renderWithContext, screen} from 'tests/react_testing_utils';
import {Constants} from 'utils/constants';
import {TestHelper} from 'utils/test_helper';

import PostView, {isChannelLoading} from './index';

jest.mock('./post_view', () => ({
    __esModule: true,
    default: ({channelLoading}: {channelLoading: boolean}) => <div data-testid='post-view'>{String(channelLoading)}</div>,
}));

describe('components/post_view/index', () => {
    test('should return false if loading a permalink view', () => {
        expect(isChannelLoading({postid: 'postId'})).toEqual(false);
    });

    test('should return true if channel or if team data is not present', () => {
        expect(isChannelLoading({}, {id: 'channelId'} as Channel)).toEqual(true);
        expect(isChannelLoading({}, undefined, {id: 'teamId'} as Team)).toEqual(true);
    });

    test('should return true if channel is a DM and indetifier is not the same as teammate name', () => {
        const channel = {type: Constants.DM_CHANNEL, name: 'myname'} as Channel;
        expect(isChannelLoading({identifier: 'otherUsername'}, channel, {id: 'teamId'} as Team, {username: 'diffrentName'} as UserProfile)).toEqual(true);
    });

    test('should return true if channel is a GM and indetifier is not the same as channel name', () => {
        const channel = {type: Constants.GM_CHANNEL, name: 'username'} as Channel;
        expect(isChannelLoading({identifier: 'notTheSameName'}, channel, {id: 'teamId'} as Team)).toEqual(true);
    });

    test('should return true if channel team id is not the same as current team id', () => {
        const channel = {type: Constants.DM_CHANNEL, name: 'username'} as Channel;
        expect(isChannelLoading({identifier: 'username'}, channel, {id: 'teamId'} as Team)).toEqual(false);
    });

    test('should return true if teamMemberships exist but team is not part of membership', () => {
        const channel = {type: Constants.DM_CHANNEL, name: 'username'} as Channel;
        expect(isChannelLoading({identifier: 'username'}, channel, {id: 'teamId'} as Team, undefined, {differentTeamId: {} as TeamMembership})).toEqual(true);
    });

    describe('route params', () => {
        const team = TestHelper.getTeamMock({id: 'team_id', name: 'team-name'});
        const channel = TestHelper.getChannelMock({id: 'channel_id', name: 'town-square', team_id: team.id, type: Constants.OPEN_CHANNEL as Channel['type']});
        const state = {
            entities: {
                teams: {
                    teams: {[team.id]: team},
                    myMembers: {[team.id]: TestHelper.getTeamMembershipMock({team_id: team.id})},
                },
                channels: {
                    channels: {[channel.id]: channel},
                },
            },
        };

        test.each([
            ['/team-name/channels/town-square', 'false'],
            ['/team-name/channels/other-channel', 'true'],
            ['/team-name/channels/other-channel/post_id', 'false'],
        ])('should compute channelLoading from the route params at %s', (pathname, expected) => {
            renderWithContext(
                <Route path='/:team/:path(channels|messages)/:identifier/:postid?'>
                    <PostView channelId={channel.id}/>
                </Route>,
                state,
                {history: createMemoryHistory({initialEntries: [pathname]})},
            );

            expect(screen.getByTestId('post-view')).toHaveTextContent(expected);
        });
    });
});
