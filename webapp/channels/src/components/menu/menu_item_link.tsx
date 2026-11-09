// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React, {useCallback} from 'react';
import {useSelector, useDispatch} from 'react-redux';
import {useLocation} from 'react-router-dom';
import {useNavigate} from 'react-router-dom-v5-compat';

import {deferNavigation} from 'actions/admin_actions';

import type {GlobalState} from 'types/store';

import type {Props as MenuItemProps} from './menu_item';
import {MenuItem} from './menu_item';

import {getNavigationBlocked} from '../../selectors/views/admin';

type Props = MenuItemProps & {
    to: string;
    onClick?: MenuItemProps['onClick'];
};

export function MenuItemLink({
    to,
    onClick,
    ...otherProps
}: Props) {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const {pathname} = useLocation();

    const blocked = useSelector((state: GlobalState) => pathname.startsWith('/admin_console') && getNavigationBlocked(state));

    const handleClick = useCallback((e: React.MouseEvent<HTMLLIElement> | React.KeyboardEvent<HTMLLIElement>) => {
        onClick?.(e);

        if (blocked) {
            e.preventDefault();
            dispatch(deferNavigation(() => {
                navigate(to);
            }));
        } else {
            navigate(to);
        }
    }, [blocked, onClick, deferNavigation, navigate, to]);

    return (
        <MenuItem
            onClick={handleClick}
            {...otherProps}
        />
    );
}
