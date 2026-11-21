// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';
import {FormattedMessage} from 'react-intl';
import styled from 'styled-components';

const Container = styled.div`
    padding: 8px 24px;
    font-size: 12px;
    color: rgba(var(--center-channel-color-rgb), 0.75);

    & + .AdvancedTextEditor {
        padding-top: 0;
    }
`;

const Icon = styled.i`
    color: var(--away-indicator);
    font-size: 14px;
    margin-right: 2px;
`;

type Props = {
    displayName: string;
    endDate: string;
    backupUsername: string;
};

const OutOfOfficeWarning = ({displayName, endDate, backupUsername}: Props) => {
    return (
        <Container
            className='OutOfOfficeWarning'
            data-testid='out-of-office-warning'
        >
            <Icon className='icon-calendar-outline'/>
            {backupUsername ? (
                <FormattedMessage
                    id='advanced_create_post.outOfOfficeWarningWithBackup'
                    defaultMessage='{displayName} is out of office until {endDate}. Backup: @{backupUsername}'
                    values={{displayName, endDate, backupUsername}}
                />
            ) : (
                <FormattedMessage
                    id='advanced_create_post.outOfOfficeWarning'
                    defaultMessage='{displayName} is out of office until {endDate}.'
                    values={{displayName, endDate}}
                />
            )}
        </Container>
    );
};

export default OutOfOfficeWarning;
