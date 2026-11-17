// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';

import {Permissions} from 'mattermost-redux/constants';

import {renderWithContext, screen, userEvent, waitFor} from 'tests/react_testing_utils';
import {CloudProducts} from 'utils/constants';
import {FileSizes} from 'utils/file_utils';
import {TestHelper} from 'utils/test_helper';

import SidebarHeader from './sidebar_header';
import type {Props} from './sidebar_header';

describe('SidebarHeader', () => {
    const defaultProps: Props = {
        showNewChannelModal: jest.fn(),
        showMoreChannelsModal: jest.fn(),
        invitePeopleModal: jest.fn(),
        showCreateCategoryModal: jest.fn(),
        canCreateChannel: true,
        canJoinPublicChannel: true,
        handleOpenDirectMessagesModal: jest.fn(),
        unreadFilterEnabled: true,
        showCreateUserGroupModal: jest.fn(),
        canCreateCustomGroups: true,
    };

    const team = TestHelper.getTeamMock({
        display_name: 'Steadfast',
    });

    const initialState = {
        entities: {
            general: {
                config: {},
            },
            preferences: {
                myPreferences: {},
            },
            teams: {
                currentTeamId: team.id,
                teams: {
                    [team.id]: team,
                },
                myMembers: {
                    [team.id]: {
                        roles: 'team_user',
                    },
                },
            },
            users: {
                profiles: {
                    uid: {
                        id: 'uid',
                        roles: 'system_user system_admin',
                    },
                },
                currentUserId: 'uid',
            },
            roles: {
                roles: {
                    system_admin: {
                        permissions: [Permissions.MANAGE_TEAM],
                    },
                    system_user: {
                        permissions: [],
                    },
                    team_user: {
                        permissions: [],
                    },
                },
            },
            usage: {
                integrations: {
                    enabled: 11,
                    enabledLoaded: true,
                },
                messages: {
                    history: 10000,
                    historyLoaded: true,
                },
                files: {
                    totalStorage: FileSizes.Gigabyte,
                    totalStorageLoaded: true,
                },
                teams: {
                    active: 1,
                    teamsLoaded: true,
                },
                boards: {
                    cards: 500,
                    cardsLoaded: true,
                },
            },
            cloud: {
                subscription: {
                    product_id: 'test_prod_1',
                    trial_end_at: 1652807380,
                    is_free_trial: 'false',
                },
                products: {
                    test_prod_1: {
                        id: 'test_prod_1',
                        sku: CloudProducts.STARTER,
                        price_per_seat: 0,
                    },
                },
                limits: {
                    limitsLoaded: true,
                    limits: {
                        integrations: {
                            enabled: 10,
                        },
                        messages: {
                            history: 10000,
                        },
                        files: {
                            total_storage: FileSizes.Gigabyte,
                        },
                        teams: {
                            active: 1,
                        },
                        boards: {
                            cards: 500,
                            views: 5,
                        },
                    },
                },
            },
        },
    };

    test('should render the team menu button', () => {
        renderWithContext(<SidebarHeader {...defaultProps}/>, initialState);

        expect(screen.getByText('Steadfast')).toBeInTheDocument();
        expect(screen.getByRole('button', {name: team.display_name})).toBeInTheDocument();
    });

    test('should render the \'Browse or create channels\' menu button', () => {
        renderWithContext(<SidebarHeader {...defaultProps}/>, initialState);

        expect(screen.getByRole('button', {name: /Browse or create channels/i})).toBeInTheDocument();
    });

    test('should not render anything when team is empty', () => {
        const state = {
            ...initialState,
            entities: {
                ...initialState.entities,
                teams: {
                    ...initialState.entities.teams,
                    currentTeamId: '',
                },
            },
        };
        renderWithContext(<SidebarHeader {...defaultProps}/>, state);

        expect(screen.queryByRole('button', {name: team.display_name})).toBeNull();
        expect(screen.queryByRole('button', {name: /Add Channel Dropdown/i})).toBeNull();
    });

    test('should open browse channels from Browse channels and creation from Create new channel', async () => {
        const showNewChannelModal = jest.fn();
        const showMoreChannelsModal = jest.fn();

        renderWithContext(
            <SidebarHeader
                {...defaultProps}
                showNewChannelModal={showNewChannelModal}
                showMoreChannelsModal={showMoreChannelsModal}
            />,
            initialState,
        );

        const openMenu = () => userEvent.click(screen.getByRole('button', {name: /Browse or create channels/i}));

        await openMenu();
        await userEvent.click(screen.getByRole('menuitem', {name: /Browse channels/i}));

        await waitFor(() => {
            expect(showMoreChannelsModal).toHaveBeenCalledTimes(1);
        });
        expect(showNewChannelModal).not.toHaveBeenCalled();

        await openMenu();
        await userEvent.click(screen.getByRole('menuitem', {name: /Create new channel/i}));

        await waitFor(() => {
            expect(showNewChannelModal).toHaveBeenCalledTimes(1);
        });
        expect(showMoreChannelsModal).toHaveBeenCalledTimes(1);
    });

    test('should keep browse and create items gated by the existing channel permissions', async () => {
        const joinOnly = renderWithContext(
            <SidebarHeader
                {...defaultProps}
                canCreateChannel={false}
                canJoinPublicChannel={true}
            />,
            initialState,
        );

        await userEvent.click(screen.getByRole('button', {name: /Browse or create channels/i}));
        expect(screen.getByRole('menuitem', {name: /Browse channels/i})).toBeInTheDocument();
        expect(screen.queryByRole('menuitem', {name: /Create new channel/i})).not.toBeInTheDocument();
        joinOnly.unmount();

        const createOnly = renderWithContext(
            <SidebarHeader
                {...defaultProps}
                canCreateChannel={true}
                canJoinPublicChannel={false}
            />,
            initialState,
        );

        await userEvent.click(screen.getByRole('button', {name: /Browse or create channels/i}));
        expect(screen.getByRole('menuitem', {name: /Create new channel/i})).toBeInTheDocument();
        expect(screen.queryByRole('menuitem', {name: /Browse channels/i})).not.toBeInTheDocument();
        createOnly.unmount();

        renderWithContext(
            <SidebarHeader
                {...defaultProps}
                canCreateChannel={false}
                canJoinPublicChannel={false}
            />,
            initialState,
        );

        expect(screen.queryByRole('button', {name: /Browse or create channels/i})).not.toBeInTheDocument();
    });
});
