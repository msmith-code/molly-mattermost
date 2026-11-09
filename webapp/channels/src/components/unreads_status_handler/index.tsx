// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';
import {connect} from 'react-redux';
import {useMatch} from 'react-router-dom-v5-compat';

import type {GlobalState} from '@mattermost/types/store';

import {getCurrentChannel, getUnreadStatus} from 'mattermost-redux/selectors/entities/channels';
import {getConfig} from 'mattermost-redux/selectors/entities/general';
import {getCurrentTeam} from 'mattermost-redux/selectors/entities/teams';

import UnreadsStatusHandler from './unreads_status_handler';

function mapStateToProps(state: GlobalState) {
    const config = getConfig(state);
    const currentChannel = getCurrentChannel(state);
    const currentTeammate = (currentChannel && currentChannel.teammate_id) ? currentChannel : null;
    const currentTeam = getCurrentTeam(state);

    return {
        currentChannel,
        currentTeam,
        currentTeammate,
        siteName: config.SiteName,
        unreadStatus: getUnreadStatus(state),
    };
}

const ConnectedUnreadsStatusHandler = connect(mapStateToProps)(UnreadsStatusHandler);

export default function UnreadsStatusHandlerWithRouteMatch() {
    const inGlobalThreads = useMatch({path: '/:team/threads/:threadIdentifier?', end: false}) != null;
    const inDrafts = useMatch({path: '/:team/drafts', end: false}) != null;
    const inScheduledPosts = useMatch({path: '/:team/scheduled_posts', end: false}) != null;

    return (
        <ConnectedUnreadsStatusHandler
            inGlobalThreads={inGlobalThreads}
            inDrafts={inDrafts}
            inScheduledPosts={inScheduledPosts}
        />
    );
}
