// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createMemoryHistory} from 'history';
import React from 'react';

import {renderWithContext, screen} from 'tests/react_testing_utils';

import type {ProductComponent} from 'types/store/plugins';

import SidebarRight from './index';

jest.mock('./sidebar_right', () => ({
    __esModule: true,
    default: ({productId}: {productId: string | null}) => <div data-testid='sidebar-right'>{String(productId)}</div>,
}));

describe('components/sidebar_right/index', () => {
    const state = {
        plugins: {
            components: {
                Product: [{id: 'product_id', baseURL: '/product'} as ProductComponent],
            },
        },
    };

    test('should derive productId from the current pathname', () => {
        renderWithContext(
            <SidebarRight/>,
            state,
            {history: createMemoryHistory({initialEntries: ['/product/some/page']})},
        );

        expect(screen.getByTestId('sidebar-right')).toHaveTextContent('product_id');
    });

    test('should have no productId outside of a product', () => {
        renderWithContext(
            <SidebarRight/>,
            state,
            {history: createMemoryHistory({initialEntries: ['/team/channels/town-square']})},
        );

        expect(screen.getByTestId('sidebar-right')).toHaveTextContent('null');
    });
});
