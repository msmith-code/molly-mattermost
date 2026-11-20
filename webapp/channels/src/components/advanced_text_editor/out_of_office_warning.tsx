// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';
import {FormattedMessage} from 'react-intl';
import styled from 'styled-components';

import type {OutOfOfficeWarningInfo} from './use_out_of_office_warning';

const Container = styled.div`
    padding: 8px 24px;
    font-size: 12px;
    color: rgba(var(--center-channel-color-rgb), 0.75);

    & + .AdvancedTextEditor {
        padding-top: 0;
    }
`;

const Icon = styled.i`
    color: rgba(var(--center-channel-color-rgb), 0.64);
    font-size: 14px;
    margin-right: 2px;
`;

type Props = OutOfOfficeWarningInfo;

const OutOfOfficeWarning = ({displayName, endDate, backupUsername}: Props) => {
    return (
        <Container className='OutOfOfficeWarning'>
            <Icon
                className='icon-airplane-variant'
                aria-hidden='true'
            />
            <FormattedMessage
                id='advanced_create_post.outOfOfficeWarning'
                defaultMessage='{displayName} is out of office until {date}.'
                values={{displayName, date: endDate}}
            />
            {backupUsername && (
                <>
                    {' '}
                    <FormattedMessage
                        id='advanced_create_post.outOfOfficeWarning.backup'
                        defaultMessage='Backup: @{username}'
                        values={{username: backupUsername}}
                    />
                </>
            )}
        </Container>
    );
};

export default OutOfOfficeWarning;
