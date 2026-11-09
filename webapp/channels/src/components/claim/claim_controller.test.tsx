// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createMemoryHistory} from 'history';
import React from 'react';

import {renderWithContext, screen} from 'tests/react_testing_utils';

import ClaimController from './claim_controller';

jest.mock('components/claim/components/oauth_to_email', () => ({
    __esModule: true,
    default: (props: {currentType: string; email: string}) => (
        <div
            data-testid='oauth_to_email'
            data-current-type={props.currentType}
            data-email={props.email}
        />
    ),
}));

jest.mock('components/claim/components/email_to_oauth', () => ({
    __esModule: true,
    default: (props: {newType: string; email: string}) => (
        <div
            data-testid='email_to_oauth'
            data-new-type={props.newType}
            data-email={props.email}
        />
    ),
}));

jest.mock('components/claim/components/ldap_to_email', () => ({
    __esModule: true,
    default: (props: {email: string | null}) => (
        <div
            data-testid='ldap_to_email'
            data-email={props.email}
        />
    ),
}));

jest.mock('components/claim/components/email_to_ldap', () => ({
    __esModule: true,
    default: (props: {email: string | null; ldapLoginFieldName?: string}) => (
        <div
            data-testid='email_to_ldap'
            data-email={props.email}
            data-ldap-login-field-name={props.ldapLoginFieldName}
        />
    ),
}));

describe('components/claim/ClaimController', () => {
    const childTestIds = ['oauth_to_email', 'email_to_oauth', 'ldap_to_email', 'email_to_ldap'];

    function renderAt(path: string) {
        const history = createMemoryHistory({initialEntries: [path]});
        const props = {
            location: {search: history.location.search},
            siteName: 'Mattermost',
            ldapLoginFieldName: 'AD username',
            actions: {
                switchLdapToEmail: jest.fn(),
            },
        };

        renderWithContext(<ClaimController {...props}/>, {}, {history});
    }

    test.each(childTestIds)('should render only the %s child at its claim path', (testId) => {
        renderAt(`/claim/${testId}`);

        expect(screen.getByTestId(testId)).toBeInTheDocument();
        for (const otherId of childTestIds.filter((id) => id !== testId)) {
            expect(screen.queryByTestId(otherId)).not.toBeInTheDocument();
        }
    });

    test('should pass query params to oauth_to_email', () => {
        renderAt('/claim/oauth_to_email?email=user%40example.com&old_type=gitlab');

        const child = screen.getByTestId('oauth_to_email');
        expect(child).toHaveAttribute('data-current-type', 'gitlab');
        expect(child).toHaveAttribute('data-email', 'user@example.com');
    });

    test('should pass query params to email_to_oauth', () => {
        renderAt('/claim/email_to_oauth?email=user%40example.com&new_type=google');

        const child = screen.getByTestId('email_to_oauth');
        expect(child).toHaveAttribute('data-new-type', 'google');
        expect(child).toHaveAttribute('data-email', 'user@example.com');
    });

    test('should pass email and ldap field name to email_to_ldap', () => {
        renderAt('/claim/email_to_ldap?email=user%40example.com');

        const child = screen.getByTestId('email_to_ldap');
        expect(child).toHaveAttribute('data-email', 'user@example.com');
        expect(child).toHaveAttribute('data-ldap-login-field-name', 'AD username');
    });
});
