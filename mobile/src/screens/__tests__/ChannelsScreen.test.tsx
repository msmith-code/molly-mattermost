import {fireEvent, render, waitFor} from '@testing-library/react-native';
import React from 'react';
import {SafeAreaProvider} from 'react-native-safe-area-context';

import {MattermostClient} from '../../api/client';
import type {
    Channel,
    ChannelMembership,
    Team,
    TeamUnread,
    UserProfile,
} from '../../api/types';
import {MattermostWebSocketClient} from '../../api/websocket';
import {AuthProvider} from '../../auth/AuthContext';
import type {SessionStorage} from '../../auth/sessionStorage';
import type {ActiveTeamStorage} from '../../store/activeTeamStorage';
import {WorkspaceProvider} from '../../store/WorkspaceContext';
import {ChannelsScreen} from '../ChannelsScreen';

jest.mock('@expo/vector-icons', () => ({
    Ionicons: () => null,
}));

const initialMetrics = {
    frame: {x: 0, y: 0, width: 390, height: 844},
    insets: {top: 44, left: 0, right: 0, bottom: 34},
};

const currentUser: UserProfile = {
    id: 'user-me',
    create_at: 1,
    update_at: 1,
    delete_at: 0,
    username: 'alice',
    email: 'alice@example.com',
    nickname: '',
    first_name: 'Alice',
    last_name: 'Smith',
    position: '',
    roles: 'system_user',
    locale: 'en',
};

const bobUser: UserProfile = {
    id: 'user-bob',
    create_at: 1,
    update_at: 1,
    delete_at: 0,
    username: 'bob',
    email: 'bob@example.com',
    nickname: '',
    first_name: 'Bob',
    last_name: 'Jones',
    position: '',
    roles: 'system_user',
    locale: 'en',
};

const teams: Team[] = [
    {
        id: 'team-1',
        create_at: 1,
        update_at: 1,
        delete_at: 0,
        display_name: 'Engineering',
        name: 'engineering',
        description: 'Core engineering team',
        email: '',
        type: 'O',
        company_name: '',
        allow_open_invite: true,
    },
    {
        id: 'team-2',
        create_at: 1,
        update_at: 1,
        delete_at: 0,
        display_name: 'Design',
        name: 'design',
        description: 'Product design',
        email: '',
        type: 'O',
        company_name: '',
        allow_open_invite: true,
    },
];

const team1Channels: Channel[] = [
    {
        id: 'ch-pub',
        create_at: 1,
        update_at: 1,
        delete_at: 0,
        team_id: 'team-1',
        type: 'O',
        display_name: 'Town Square',
        name: 'town-square',
        header: '',
        purpose: 'Company announcements',
        last_post_at: 300,
        creator_id: 'user-me',
        total_msg_count: 14,
    },
    {
        id: 'ch-priv',
        create_at: 1,
        update_at: 1,
        delete_at: 0,
        team_id: 'team-1',
        type: 'P',
        display_name: 'Release Ops',
        name: 'release-ops',
        header: '',
        purpose: 'Release coordination',
        last_post_at: 200,
        creator_id: 'user-me',
        total_msg_count: 10,
    },
    {
        id: 'ch-dm',
        create_at: 1,
        update_at: 1,
        delete_at: 0,
        team_id: '',
        type: 'D',
        display_name: '',
        name: 'user-me__user-bob',
        header: '',
        purpose: '',
        last_post_at: 400,
        creator_id: 'user-me',
        total_msg_count: 7,
    },
];

const team1Memberships: ChannelMembership[] = [
    {
        channel_id: 'ch-pub',
        user_id: 'user-me',
        roles: 'channel_user',
        last_viewed_at: 100,
        msg_count: 10,
        mention_count: 0,
        last_update_at: 100,
    },
    {
        channel_id: 'ch-priv',
        user_id: 'user-me',
        roles: 'channel_user',
        last_viewed_at: 200,
        msg_count: 10,
        mention_count: 0,
        last_update_at: 200,
    },
    {
        channel_id: 'ch-dm',
        user_id: 'user-me',
        roles: 'channel_user',
        last_viewed_at: 300,
        msg_count: 5,
        mention_count: 2,
        last_update_at: 400,
    },
];

const team2Channels: Channel[] = [
    {
        id: 'ch-design',
        create_at: 1,
        update_at: 1,
        delete_at: 0,
        team_id: 'team-2',
        type: 'O',
        display_name: 'Design System',
        name: 'design-system',
        header: '',
        purpose: 'Tokens and components',
        last_post_at: 100,
        creator_id: 'user-bob',
        total_msg_count: 2,
    },
];

const team2Memberships: ChannelMembership[] = [
    {
        channel_id: 'ch-design',
        user_id: 'user-me',
        roles: 'channel_user',
        last_viewed_at: 100,
        msg_count: 2,
        mention_count: 0,
        last_update_at: 100,
    },
];

describe('ChannelsScreen', () => {
    function setup() {
        const client = new MattermostClient();
        jest.spyOn(client, 'getMe').mockResolvedValue(currentUser);
        jest.spyOn(client, 'getMyTeams').mockResolvedValue(teams);
        jest.spyOn(client, 'getMyTeamsUnread').mockResolvedValue([
            {team_id: 'team-2', msg_count: 3, mention_count: 1} as TeamUnread,
        ]);
        jest.spyOn(client, 'getMyChannels').mockImplementation(async (teamId: string) => {
            return teamId === 'team-2' ? team2Channels : team1Channels;
        });
        jest.spyOn(client, 'getMyChannelMembers').mockImplementation(async (teamId: string) => {
            return teamId === 'team-2' ? team2Memberships : team1Memberships;
        });
        jest.spyOn(client, 'getUsersByIds').mockResolvedValue([bobUser]);
        const viewChannelSpy = jest.spyOn(client, 'viewChannel').mockResolvedValue({status: 'OK'});

        const webSocket = new MattermostWebSocketClient();
        jest.spyOn(webSocket, 'connect').mockImplementation(() => {});
        jest.spyOn(webSocket, 'disconnect').mockImplementation(() => {});

        const sessionStorage: SessionStorage = {
            loadSession: async () => ({serverUrl: 'https://chat.example.com', token: 'tok-1'}),
            saveSession: async () => {},
            clearSession: async () => {},
        };

        let storedTeamId: string | null = 'team-1';
        const teamStorage: ActiveTeamStorage = {
            loadActiveTeamId: async () => storedTeamId,
            saveActiveTeamId: async (id: string) => {
                storedTeamId = id;
            },
            clearActiveTeamId: async () => {
                storedTeamId = null;
            },
        };

        const navigate = jest.fn();

        return {client, viewChannelSpy, webSocket, sessionStorage, teamStorage, navigate};
    }

    it('renders categorized channels, resolved DM names, unread dots, and mention badges', async () => {
        const {client, webSocket, sessionStorage, teamStorage, navigate} = setup();

        const {getByTestId, getByText, queryByTestId} = await render(
            <SafeAreaProvider initialMetrics={initialMetrics}>
                <AuthProvider storage={sessionStorage} client={client} webSocket={webSocket}>
                    <WorkspaceProvider teamStorage={teamStorage}>
                        <ChannelsScreen navigation={{navigate}} />
                    </WorkspaceProvider>
                </AuthProvider>
            </SafeAreaProvider>,
        );

        await waitFor(() => {
            expect(getByTestId('active-team-name').props.children).toBe('Engineering');
            expect(getByTestId('channel-section-public')).toBeTruthy();
            expect(getByTestId('channel-section-private')).toBeTruthy();
            expect(getByTestId('channel-section-direct')).toBeTruthy();
            expect(getByText('Town Square')).toBeTruthy();
            expect(getByText('Release Ops')).toBeTruthy();
            expect(getByText('Bob Jones')).toBeTruthy();
        });

        expect(getByTestId('channel-unread-indicator-ch-pub')).toBeTruthy();
        expect(queryByTestId('channel-unread-indicator-ch-priv')).toBeNull();
        expect(getByTestId('channel-mention-badge-ch-dm')).toBeTruthy();
        expect(getByTestId('other-teams-unread-dot')).toBeTruthy();
    });

    it('switches teams via the team switcher modal and updates the channel list', async () => {
        const {client, webSocket, sessionStorage, teamStorage, navigate} = setup();

        const {getByTestId, getByText} = await render(
            <SafeAreaProvider initialMetrics={initialMetrics}>
                <AuthProvider storage={sessionStorage} client={client} webSocket={webSocket}>
                    <WorkspaceProvider teamStorage={teamStorage}>
                        <ChannelsScreen navigation={{navigate}} />
                    </WorkspaceProvider>
                </AuthProvider>
            </SafeAreaProvider>,
        );

        await waitFor(() => {
            expect(getByText('Town Square')).toBeTruthy();
        });

        await fireEvent.press(getByTestId('team-switcher-button'));

        await waitFor(() => {
            expect(getByTestId('team-switcher-modal')).toBeTruthy();
            expect(getByTestId('team-mention-badge-team-2')).toBeTruthy();
        });

        await fireEvent.press(getByTestId('team-option-team-2'));

        await waitFor(() => {
            expect(getByTestId('active-team-name').props.children).toBe('Design');
            expect(getByText('Design System')).toBeTruthy();
        });
    });

    it('filters channels with search and navigates + marks viewed on channel press', async () => {
        const {client, viewChannelSpy, webSocket, sessionStorage, teamStorage, navigate} = setup();

        const {getByTestId, queryByText, getByText, queryByTestId} = await render(
            <SafeAreaProvider initialMetrics={initialMetrics}>
                <AuthProvider storage={sessionStorage} client={client} webSocket={webSocket}>
                    <WorkspaceProvider teamStorage={teamStorage}>
                        <ChannelsScreen navigation={{navigate}} />
                    </WorkspaceProvider>
                </AuthProvider>
            </SafeAreaProvider>,
        );

        await waitFor(() => {
            expect(getByText('Town Square')).toBeTruthy();
            expect(getByText('Bob Jones')).toBeTruthy();
        });

        await fireEvent.changeText(getByTestId('channel-search-input'), 'bob');

        await waitFor(() => {
            expect(queryByText('Town Square')).toBeNull();
            expect(getByText('Bob Jones')).toBeTruthy();
        });

        await fireEvent.press(getByTestId('channel-item-ch-dm'));

        expect(navigate).toHaveBeenCalledWith('ChannelDetail', {channelId: 'ch-dm'});
        await waitFor(() => {
            expect(viewChannelSpy).toHaveBeenCalledWith('ch-dm', '');
            expect(queryByTestId('channel-mention-badge-ch-dm')).toBeNull();
        });
    });

    it('refetches teams and channels when the header refresh button is pressed', async () => {
        const {client, webSocket, sessionStorage, teamStorage, navigate} = setup();
        const getMyChannelsSpy = jest.spyOn(client, 'getMyChannels');

        const {getByTestId, getByText} = await render(
            <SafeAreaProvider initialMetrics={initialMetrics}>
                <AuthProvider storage={sessionStorage} client={client} webSocket={webSocket}>
                    <WorkspaceProvider teamStorage={teamStorage}>
                        <ChannelsScreen navigation={{navigate}} />
                    </WorkspaceProvider>
                </AuthProvider>
            </SafeAreaProvider>,
        );

        await waitFor(() => {
            expect(getByText('Town Square')).toBeTruthy();
            expect(getMyChannelsSpy).toHaveBeenCalledTimes(1);
        });

        await fireEvent.press(getByTestId('channels-refresh-button'));

        await waitFor(() => {
            expect(getMyChannelsSpy).toHaveBeenCalledTimes(2);
        });
    });
});
