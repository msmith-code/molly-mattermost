// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';
import {connect} from 'react-redux';
import {useParams} from 'react-router-dom';

import type {Channel} from '@mattermost/types/channels';
import type {Team, TeamMembership} from '@mattermost/types/teams';
import type {UserProfile} from '@mattermost/types/users';

import {getChannel} from 'mattermost-redux/selectors/entities/channels';
import {getUnreadScrollPositionPreference} from 'mattermost-redux/selectors/entities/preferences';
import {getTeamByName, getTeamMemberships} from 'mattermost-redux/selectors/entities/teams';
import {getUser} from 'mattermost-redux/selectors/entities/users';

import {Constants} from 'utils/constants';

import type {GlobalState} from 'types/store';

import PostView from './post_view';

export const isChannelLoading = (params: RouteViewParams, channel?: Channel, team?: Team, teammate?: UserProfile, teamMemberships?: Record<string, TeamMembership>) => {
    if (params.postid) {
        return false;
    }

    const identifier = params.identifier?.toLowerCase();

    if (channel && team) {
        if (channel.type !== Constants.DM_CHANNEL && channel.name !== identifier) {
            return true;
        } else if (channel.type === Constants.DM_CHANNEL && teammate && identifier !== `@${teammate.username}`) {
            return true;
        }

        const teamId = team.id;
        if ((channel.team_id && channel.team_id !== teamId) || (teamMemberships && !teamMemberships[teamId])) {
            return true;
        }

        return false;
    }

    return true;
};

type RouteViewParams = {
    team?: string;
    identifier?: string;
    postid?: string;
};

type OwnProps = {
    channelId: string;
    teamName?: string;
    channelIdentifier?: string;
    permalinkPostId?: string;
};

function makeMapStateToProps() {
    return function mapStateToProps(state: GlobalState, ownProps: OwnProps) {
        const params: RouteViewParams = {
            team: ownProps.teamName,
            identifier: ownProps.channelIdentifier,
            postid: ownProps.permalinkPostId,
        };
        const team = getTeamByName(state, params.team || '');
        let teammate;

        const channel = getChannel(state, ownProps.channelId);
        let lastViewedAt = state.views.channel.lastChannelViewTime[ownProps.channelId];
        if (channel) {
            if (channel.type === Constants.DM_CHANNEL && channel.teammate_id) {
                teammate = getUser(state, channel.teammate_id);
            }
            lastViewedAt = channel.last_post_at ? lastViewedAt : channel.last_post_at;
        }

        const teamMemberships = getTeamMemberships(state);
        const channelLoading = isChannelLoading(params, channel, team, teammate, teamMemberships);
        const unreadScrollPosition = getUnreadScrollPositionPreference(state);
        return {
            unreadScrollPosition,
            lastViewedAt,
            channelLoading,
        };
    };
}

const ConnectedPostView = connect(makeMapStateToProps)(PostView);

type Props = {
    channelId: string;
    focusedPostId?: string;
};

export default function PostViewWithRouteParams(props: Props) {
    const {team, identifier, postid} = useParams<RouteViewParams>();

    return (
        <ConnectedPostView
            {...props}
            teamName={team}
            channelIdentifier={identifier}
            permalinkPostId={postid}
        />
    );
}
