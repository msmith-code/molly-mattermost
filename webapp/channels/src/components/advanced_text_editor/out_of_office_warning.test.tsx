// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';

import {renderWithContext} from 'tests/react_testing_utils';

import OutOfOfficeWarning from './out_of_office_warning';

describe('components/advanced_text_editor/out_of_office_warning', () => {
    test('shows the name, the end date and the backup', () => {
        const {container} = renderWithContext(
            <OutOfOfficeWarning
                displayName='Alex Rivera'
                endDate='Mon, Dec 28'
                backupUsername='jordan'
            />,
        );

        expect(container.textContent).toBe('Alex Rivera is out of office until Mon, Dec 28. Backup: @jordan');
        expect(container.querySelector('.OutOfOfficeWarning')).not.toBeNull();
    });

    test('omits the backup sentence when there is no backup username', () => {
        const {container} = renderWithContext(
            <OutOfOfficeWarning
                displayName='Alex Rivera'
                endDate='Mon, Dec 28'
                backupUsername=''
            />,
        );

        expect(container.textContent).toBe('Alex Rivera is out of office until Mon, Dec 28.');
    });
});
