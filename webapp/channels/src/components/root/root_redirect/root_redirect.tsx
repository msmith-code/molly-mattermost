// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React, {useEffect} from 'react';
import {Navigate, useLocation, useNavigate} from 'react-router-dom-v5-compat';

import type {ActionResult} from 'mattermost-redux/types/actions';

import * as GlobalActions from 'actions/global_actions';

export type Props = {
    isElegibleForFirstAdmingOnboarding: boolean;
    currentUserId: string;
    isFirstAdmin: boolean;
    areThereTeams: boolean;
    actions: {
        getFirstAdminSetupComplete: () => Promise<ActionResult>;
    };
};

export default function RootRedirect(props: Props) {
    const navigate = useNavigate();
    const location = useLocation();

    useEffect(() => {
        if (props.currentUserId) {
            if (props.isElegibleForFirstAdmingOnboarding) {
                props.actions.getFirstAdminSetupComplete().then((firstAdminCompletedSignup) => {
                    // root.tsx ensures admin profiles are eventually loaded
                    if (firstAdminCompletedSignup.data === false && props.isFirstAdmin && !props.areThereTeams) {
                        navigate('/preparing-workspace');
                    } else {
                        GlobalActions.redirectUserToDefaultTeam(new URLSearchParams(location.search));
                    }
                });
            } else {
                GlobalActions.redirectUserToDefaultTeam(new URLSearchParams(location.search));
            }
        }
    }, [props.currentUserId, props.isElegibleForFirstAdmingOnboarding]);

    if (props.currentUserId) {
        // Ideally, this would be a Redirect like below, but since we need to call an action, this redirect is done above
        return null;
    }

    return (
        <Navigate
            to={{
                pathname: '/login',
                search: location.search,
                hash: location.hash,
            }}
            state={location.state}
            replace={true}
        />
    );
}
