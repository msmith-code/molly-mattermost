import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import React from 'react';
import {Pressable, Text, View} from 'react-native';

import {MattermostClient} from '../../api/client';
import type {
    Channel,
    ChannelMembership,
    Team,
    TeamUnread,
    UserProfile,
    WebSocketMessage,
} from '../../api/types';
import {MattermostWebSocketClient} from '../../api/websocket';
import type {WebSocketLike} from '../../api/websocket';
import {AuthProvider} from '../../auth/AuthContext';
import type {SessionStorage} from '../../auth/sessionStorage';
import type {ActiveTeamStorage} from '../activeTeamStorage';
import {getChannelUnreadInfo} from '../channelUtils';
import {WorkspaceProvider, useWorkspace} from '../WorkspaceContext';

const meUser: UserProfile = {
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

const team1: Team = {
    id: 'team-1',
    create_at: 1,
    update_at: 1,
    delete_at: 0,
    display_name: 'Engineering',
    name: 'engineering',
    description: 'Core team',
    email: '',
    type: 'O',
    company_name: '',
    allow_open_invite: true,
};

const team2: Team = {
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
};

const team1Channels: Channel[] = [
    {
        id: 'ch-1',
        create_at: 1,
        update_at: 1,
        delete_at: 0,
        team_id: 'team-1',
        type: 'O',
        display_name: 'Town Square',
        name: 'town-square',
        header: '',
        purpose: '',
        last_post_at: 100,
        creator_id: 'user-me',
        total_msg_count: 10,
    },
    {
        id: 'dm-1',
        create_at: 1,
        update_at: 1,
        delete_at: 0,
        team_id: '',
        type: 'D',
        display_name: '',
        name: 'user-me__user-bob',
        header: '',
        purpose: '',
        last_post_at: 90,
        creator_id: 'user-me',
        total_msg_count: 5,
    },
];

const team1Memberships: ChannelMembership[] = [
    {
        channel_id: 'ch-1',
        user_id: 'user-me',
        roles: 'channel_user',
        last_viewed_at: 100,
        msg_count: 10,
        mention_count: 0,
        last_update_at: 100,
    },
    {
        channel_id: 'dm-1',
        user_id: 'user-me',
        roles: 'channel_user',
        last_viewed_at: 80,
        msg_count: 3,
        mention_count: 1,
        last_update_at: 90,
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
        display_name: 'Design Crit',
        name: 'design-crit',
        header: '',
        purpose: '',
        last_post_at: 200,
        creator_id: 'user-bob',
        total_msg_count: 4,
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

function createFakeSocketHarness() {
    let socket: WebSocketLike | null = null;
    const webSocket = new MattermostWebSocketClient({
        createWebSocket: () => {
            socket = {
                readyState: 1,
                onopen: null,
                onmessage: null,
                onerror: null,
                onclose: null,
                send: jest.fn(),
                close: jest.fn(),
            };
            return socket;
        },
    });

    const emit = (message: WebSocketMessage) => {
        if (!socket?.onmessage) {
            throw new Error('Fake socket is not connected');
        }
        socket.onmessage({data: JSON.stringify(message)});
    };

    return {webSocket, emit};
}

function createMemoryTeamStorage(initial: string | null = null): ActiveTeamStorage & {
    getValue: () => string | null;
} {
    let current = initial;
    return {
        loadActiveTeamId: jest.fn(async () => current),
        saveActiveTeamId: jest.fn(async (teamId: string) => {
            current = teamId;
        }),
        clearActiveTeamId: jest.fn(async () => {
            current = null;
        }),
        getValue: () => current,
    };
}

function WorkspaceConsumer(): React.JSX.Element {
    const {
        activeTeamId,
        activeTeamChannels,
        membershipsByChannel,
        usersById,
        selectTeam,
        markChannelViewed,
        setActiveChannelId,
    } = useWorkspace();

    const ch1 = activeTeamChannels.find((c) => c.id === 'ch-1');
    const ch1Unread = ch1 ? getChannelUnreadInfo(ch1, membershipsByChannel['ch-1']) : null;

    return (
        <View>
            <Text testID="active-team-id">{activeTeamId ?? 'none'}</Text>
            <Text testID="channel-ids">{activeTeamChannels.map((c) => c.id).join(',')}</Text>
            <Text testID="ch1-display-name">{ch1?.display_name ?? ''}</Text>
            <Text testID="ch1-unread">{ch1Unread ? `${ch1Unread.unreadCount}:${ch1Unread.mentionCount}` : ''}</Text>
            <Text testID="resolved-bob">{usersById['user-bob']?.username ?? 'missing'}</Text>
            <Pressable
                testID="switch-team-2"
                onPress={() => {
                    void selectTeam('team-2');
                }}
            >
                <Text>Switch</Text>
            </Pressable>
            <Pressable
                testID="view-ch-1"
                onPress={() => {
                    void markChannelViewed('ch-1');
                }}
            >
                <Text>View</Text>
            </Pressable>
            <Pressable
                testID="open-ch-1"
                onPress={() => setActiveChannelId('ch-1')}
            >
                <Text>Open</Text>
            </Pressable>
        </View>
    );
}

describe('WorkspaceProvider', () => {
    const sessionStorage: SessionStorage = {
        loadSession: async () => ({serverUrl: 'https://chat.example.com', token: 'tok-1'}),
        saveSession: async () => {},
        clearSession: async () => {},
    };

    function createMockClient() {
        const client = new MattermostClient();
        jest.spyOn(client, 'getMe').mockResolvedValue(meUser);
        jest.spyOn(client, 'getMyTeams').mockResolvedValue([team1, team2]);
        jest.spyOn(client, 'getMyTeamsUnread').mockResolvedValue([
            {team_id: 'team-2', msg_count: 2, mention_count: 1} as TeamUnread,
        ]);
        jest.spyOn(client, 'getMyChannels').mockImplementation(async (teamId: string) => {
            return teamId === 'team-2' ? team2Channels : team1Channels;
        });
        jest.spyOn(client, 'getMyChannelMembers').mockImplementation(async (teamId: string) => {
            return teamId === 'team-2' ? team2Memberships : team1Memberships;
        });
        jest.spyOn(client, 'getUsersByIds').mockResolvedValue([bobUser]);
        jest.spyOn(client, 'viewChannel').mockResolvedValue({status: 'OK'});
        return client;
    }

    it('loads teams, restores persisted active team, resolves DM users, and switches teams', async () => {
        const client = createMockClient();
        const {webSocket} = createFakeSocketHarness();
        const teamStorage = createMemoryTeamStorage('team-1');

        const {getByTestId} = await render(
            <AuthProvider storage={sessionStorage} client={client} webSocket={webSocket}>
                <WorkspaceProvider teamStorage={teamStorage}>
                    <WorkspaceConsumer />
                </WorkspaceProvider>
            </AuthProvider>,
        );

        await waitFor(() => {
            expect(getByTestId('active-team-id').props.children).toBe('team-1');
            expect(getByTestId('channel-ids').props.children).toBe('ch-1,dm-1');
            expect(getByTestId('resolved-bob').props.children).toBe('bob');
        });

        await fireEvent.press(getByTestId('switch-team-2'));

        await waitFor(() => {
            expect(getByTestId('active-team-id').props.children).toBe('team-2');
            expect(getByTestId('channel-ids').props.children).toBe('ch-design');
        });
        expect(teamStorage.getValue()).toBe('team-2');
    });

    it('updates unread counts, mentions, and channels from real-time WebSocket events', async () => {
        const client = createMockClient();
        const {webSocket, emit} = createFakeSocketHarness();
        const teamStorage = createMemoryTeamStorage(null);

        const {getByTestId} = await render(
            <AuthProvider storage={sessionStorage} client={client} webSocket={webSocket}>
                <WorkspaceProvider teamStorage={teamStorage}>
                    <WorkspaceConsumer />
                </WorkspaceProvider>
            </AuthProvider>,
        );

        await waitFor(() => {
            expect(getByTestId('ch1-unread').props.children).toBe('0:0');
        });

        // Incoming post from another user mentioning current user
        await act(async () => {
            emit({
                event: 'posted',
                seq: 1,
                broadcast: {channel_id: 'ch-1', team_id: 'team-1'},
                data: {
                    post: JSON.stringify({
                        id: 'post-1',
                        channel_id: 'ch-1',
                        user_id: 'user-bob',
                        message: 'Hey @alice',
                        create_at: 500,
                    }),
                    mentions: JSON.stringify(['user-me']),
                },
            });
        });

        await waitFor(() => {
            expect(getByTestId('ch1-unread').props.children).toBe('1:1');
        });

        // Own post should NOT increment unread count
        await act(async () => {
            emit({
                event: 'posted',
                seq: 2,
                broadcast: {channel_id: 'ch-1', team_id: 'team-1'},
                data: {
                    post: JSON.stringify({
                        id: 'post-2',
                        channel_id: 'ch-1',
                        user_id: 'user-me',
                        message: 'On it!',
                        create_at: 600,
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(getByTestId('ch1-unread').props.children).toBe('0:1');
        });

        // channel_viewed clears unreads and mentions
        await act(async () => {
            emit({
                event: 'channel_viewed',
                seq: 3,
                broadcast: {user_id: 'user-me'},
                data: {channel_id: 'ch-1'},
            });
        });

        await waitFor(() => {
            expect(getByTestId('ch1-unread').props.children).toBe('0:0');
        });

        // channel_updated renames channel while preserving message count
        await act(async () => {
            emit({
                event: 'channel_updated',
                seq: 4,
                broadcast: {channel_id: 'ch-1', team_id: 'team-1'},
                data: {
                    channel: JSON.stringify({
                        ...team1Channels[0],
                        display_name: 'Announcements',
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(getByTestId('ch1-display-name').props.children).toBe('Announcements');
        });

        // channel_created adds a new channel to the active team
        await act(async () => {
            emit({
                event: 'channel_created',
                seq: 5,
                broadcast: {team_id: 'team-1'},
                data: {
                    team_id: 'team-1',
                    channel: JSON.stringify({
                        id: 'ch-new',
                        create_at: 700,
                        update_at: 700,
                        delete_at: 0,
                        team_id: 'team-1',
                        type: 'P',
                        display_name: 'Incident Room',
                        name: 'incident-room',
                        header: '',
                        purpose: '',
                        last_post_at: 700,
                        creator_id: 'user-bob',
                        total_msg_count: 1,
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(getByTestId('channel-ids').props.children).toBe('ch-1,dm-1,ch-new');
        });

        // channel_deleted removes channel
        await act(async () => {
            emit({
                event: 'channel_deleted',
                seq: 6,
                broadcast: {team_id: 'team-1'},
                data: {channel_id: 'ch-new'},
            });
        });

        await waitFor(() => {
            expect(getByTestId('channel-ids').props.children).toBe('ch-1,dm-1');
        });
    });

    it('marks channel viewed optimistically and calls API', async () => {
        const client = createMockClient();
        const viewSpy = jest.spyOn(client, 'viewChannel');
        const {webSocket, emit} = createFakeSocketHarness();
        const teamStorage = createMemoryTeamStorage('team-1');

        const {getByTestId} = await render(
            <AuthProvider storage={sessionStorage} client={client} webSocket={webSocket}>
                <WorkspaceProvider teamStorage={teamStorage}>
                    <WorkspaceConsumer />
                </WorkspaceProvider>
            </AuthProvider>,
        );

        await waitFor(() => {
            expect(getByTestId('ch1-unread').props.children).toBe('0:0');
        });

        await act(async () => {
            emit({
                event: 'posted',
                seq: 1,
                broadcast: {channel_id: 'ch-1', team_id: 'team-1'},
                data: {
                    post: JSON.stringify({
                        id: 'post-99',
                        channel_id: 'ch-1',
                        user_id: 'user-bob',
                        message: 'Ping @alice',
                        create_at: 999,
                    }),
                    mentions: JSON.stringify(['user-me']),
                },
            });
        });

        await waitFor(() => {
            expect(getByTestId('ch1-unread').props.children).toBe('1:1');
        });

        await fireEvent.press(getByTestId('view-ch-1'));

        await waitFor(() => {
            expect(getByTestId('ch1-unread').props.children).toBe('0:0');
        });
        expect(viewSpy).toHaveBeenCalledWith('ch-1', '');
    });

    it('reloads channels on user_added and switches active team on leave_team', async () => {
        const client = createMockClient();
        const getMyChannelsSpy = jest.spyOn(client, 'getMyChannels');
        const {webSocket, emit} = createFakeSocketHarness();
        const teamStorage = createMemoryTeamStorage('team-1');

        const {getByTestId} = await render(
            <AuthProvider storage={sessionStorage} client={client} webSocket={webSocket}>
                <WorkspaceProvider teamStorage={teamStorage}>
                    <WorkspaceConsumer />
                </WorkspaceProvider>
            </AuthProvider>,
        );

        await waitFor(() => {
            expect(getByTestId('active-team-id').props.children).toBe('team-1');
            expect(getMyChannelsSpy).toHaveBeenCalledTimes(1);
        });

        await act(async () => {
            emit({
                event: 'user_added',
                seq: 1,
                broadcast: {channel_id: 'ch-new', team_id: 'team-1'},
                data: {user_id: 'user-me', team_id: 'team-1'},
            });
        });

        await waitFor(() => {
            expect(getMyChannelsSpy).toHaveBeenCalledTimes(2);
        });

        await act(async () => {
            emit({
                event: 'leave_team',
                seq: 2,
                broadcast: {user_id: 'user-me'},
                data: {user_id: 'user-me', team_id: 'team-1'},
            });
        });

        await waitFor(() => {
            expect(getByTestId('active-team-id').props.children).toBe('team-2');
        });
    });
});
