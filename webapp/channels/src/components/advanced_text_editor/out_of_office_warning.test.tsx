// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';

import {renderWithContext, screen} from 'tests/react_testing_utils';

import OutOfOfficeWarning from './out_of_office_warning';

describe('OutOfOfficeWarning', () => {
    test('says who is out, until when, and who the backup is', () => {
        const {container} = renderWithContext(
            <OutOfOfficeWarning
                displayName='Alex Rivera'
                endDate='Mon, Dec 28'
                backupUsername='jordan'
            />,
        );

        expect(container.querySelector('.OutOfOfficeWarning')).toHaveTextContent(/^Alex Rivera is out of office until Mon, Dec 28\. Backup: @jordan$/);
        expect(screen.getByText('Alex Rivera is out of office until Mon, Dec 28.', {exact: false})).toBeInTheDocument();
    });

    test('leaves out the backup sentence when there is no backup', () => {
        const {container} = renderWithContext(
            <OutOfOfficeWarning
                displayName='Alex Rivera'
                endDate='Mon, Dec 28'
            />,
        );

        expect(container.querySelector('.OutOfOfficeWarning')).toHaveTextContent(/^Alex Rivera is out of office until Mon, Dec 28\.$/);
        expect(screen.queryByText(/Backup/)).not.toBeInTheDocument();
    });
});
