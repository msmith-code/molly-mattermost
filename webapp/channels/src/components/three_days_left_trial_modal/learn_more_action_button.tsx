// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React, {useCallback} from 'react';
import {useNavigate} from 'react-router-dom-v5-compat';

import './three_days_left_trial_modal.scss';

export type LearnMoreActionButtonProps = {
    route: string;
    message: string;
    onClick?: () => void;
    styleLink?: boolean; // show as a anchor link
};

const LearnMoreActionButton = (
    {
        route,
        message,
        onClick,
        styleLink = false,
    }: LearnMoreActionButtonProps) => {
    const navigate = useNavigate();

    const redirect = useCallback(() => {
        if (route.indexOf('http://') === 0 || route.indexOf('https://') === 0) {
            window.open(route);
        } else {
            navigate(route);
        }

        if (onClick) {
            onClick();
        }
    }, [route, onClick]);

    return (
        <a
            className={`LearnMoreActionButton ${styleLink ? '' : 'learn-more-button'}`}
            onClick={redirect}
        >
            {message}
        </a>
    );
};

export default LearnMoreActionButton;
