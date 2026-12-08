import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import React from 'react';
import {SafeAreaProvider} from 'react-native-safe-area-context';

import {MattermostClient} from '../../api/client';
import type {
    Channel,
    ChannelMembership,
    PaginatedPostList,
    Post,
    PostList,
    Reaction,
    Team,
    UserProfile,
    WebSocketMessage,
} from '../../api/types';
import {MattermostWebSocketClient} from '../../api/websocket';
import type {WebSocketLike} from '../../api/websocket';
import {AuthProvider} from '../../auth/AuthContext';
import type {SessionStorage} from '../../auth/sessionStorage';
import type {ActiveTeamStorage} from '../../store/activeTeamStorage';
import {WorkspaceProvider} from '../../store/WorkspaceContext';
import {ChannelScreen} from '../ChannelScreen';
import {ThreadScreen} from '../ThreadScreen';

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

const team1: Team = {
    id: 'team-1',
    create_at: 1,
    update_at: 1,
    delete_at: 0,
    display_name: 'Engineering',
    name: 'engineering',
    description: '',
    email: '',
    type: 'O',
    company_name: '',
    allow_open_invite: true,
};

const channel1: Channel = {
    id: 'ch-1',
    create_at: 1,
    update_at: 1,
    delete_at: 0,
    team_id: 'team-1',
    type: 'O',
    display_name: 'Town Square',
    name: 'town-square',
    header: '',
    purpose: 'Team-wide announcements',
    last_post_at: 3000,
    creator_id: 'user-me',
    total_msg_count: 10,
};

const membership1: ChannelMembership = {
    channel_id: 'ch-1',
    user_id: 'user-me',
    roles: 'channel_user',
    last_viewed_at: 1000,
    msg_count: 8,
    mention_count: 0,
    last_update_at: 1000,
};

const baseTs = Date.now() - 120_000;

const rootPost: Post = {
    id: 'root-1',
    create_at: baseTs,
    update_at: baseTs,
    edit_at: 0,
    delete_at: 0,
    is_pinned: false,
    user_id: 'user-bob',
    channel_id: 'ch-1',
    root_id: '',
    message: 'Should we ship the mobile release today?',
    type: '',
    props: {},
    hashtags: '',
    reply_count: 1,
    metadata: {
        reactions: [
            {user_id: 'user-me', post_id: 'root-1', emoji_name: '+1', create_at: baseTs + 10},
        ],
    },
};

const reply1: Post = {
    id: 'reply-1',
    create_at: baseTs + 10_000,
    update_at: baseTs + 10_000,
    edit_at: 0,
    delete_at: 0,
    is_pinned: false,
    user_id: 'user-me',
    channel_id: 'ch-1',
    root_id: 'root-1',
    message: 'Yes, all tests are green!',
    type: '',
    props: {},
    hashtags: '',
    reply_count: 0,
    metadata: {reactions: []},
};

const reply2: Post = {
    id: 'reply-2',
    create_at: baseTs + 20_000,
    update_at: baseTs + 20_000,
    edit_at: 0,
    delete_at: 0,
    is_pinned: false,
    user_id: 'user-bob',
    channel_id: 'ch-1',
    root_id: 'root-1',
    message: 'Awesome, tagging the build now.',
    type: '',
    props: {},
    hashtags: '',
    reply_count: 0,
    metadata: {reactions: []},
};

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

describe('ThreadScreen', () => {
    function setup(threadResponseOverride?: PaginatedPostList) {
        const client = new MattermostClient();
        jest.spyOn(client, 'getMe').mockResolvedValue(currentUser);
        jest.spyOn(client, 'getMyTeams').mockResolvedValue([team1]);
        jest.spyOn(client, 'getMyTeamsUnread').mockResolvedValue([]);
        jest.spyOn(client, 'getMyChannels').mockResolvedValue([channel1]);
        jest.spyOn(client, 'getMyChannelMembers').mockResolvedValue([membership1]);
        jest.spyOn(client, 'getUsersByIds').mockResolvedValue([bobUser]);
        jest.spyOn(client, 'viewChannel').mockResolvedValue({status: 'OK'});

        const defaultThreadResponse: PaginatedPostList = threadResponseOverride ?? {
            order: ['root-1', 'reply-1'],
            posts: {
                'root-1': rootPost,
                'reply-1': reply1,
            },
            next_post_id: '',
            prev_post_id: '',
            has_next: false,
        };

        const getPostThreadSpy = jest.spyOn(client, 'getPostThread').mockImplementation(
            async (_postId, options) => {
                if (options?.fromPost === 'reply-1') {
                    return {
                        order: ['reply-2'],
                        posts: {
                            'reply-2': reply2,
                        },
                        next_post_id: '',
                        prev_post_id: '',
                        has_next: false,
                    };
                }
                return defaultThreadResponse;
            },
        );

        const defaultChannelPosts: PostList = {
            order: ['root-1'],
            posts: {
                'root-1': rootPost,
            },
            next_post_id: '',
            prev_post_id: '',
        };
        jest.spyOn(client, 'getChannelPosts').mockResolvedValue(defaultChannelPosts);

        const createPostSpy = jest.spyOn(client, 'createPost').mockImplementation(async (req) => ({
            id: 'reply-created-1',
            create_at: baseTs + 30_000,
            update_at: baseTs + 30_000,
            edit_at: 0,
            delete_at: 0,
            is_pinned: false,
            user_id: currentUser.id,
            channel_id: req.channel_id,
            root_id: req.root_id ?? '',
            message: req.message,
            type: '',
            props: {},
            hashtags: '',
            pending_post_id: req.pending_post_id,
            reply_count: 0,
            metadata: {reactions: []},
        }));

        const addReactionSpy = jest.spyOn(client, 'addReaction').mockImplementation(
            async (userId, postId, emojiName): Promise<Reaction> => ({
                user_id: userId,
                post_id: postId,
                emoji_name: emojiName,
                create_at: Date.now(),
            }),
        );
        const removeReactionSpy = jest.spyOn(client, 'removeReaction').mockResolvedValue({status: 'OK'});

        const {webSocket, emit} = createFakeSocketHarness();

        const sessionStorage: SessionStorage = {
            loadSession: async () => ({serverUrl: 'https://chat.example.com', token: 'tok-1'}),
            saveSession: async () => {},
            clearSession: async () => {},
        };

        const teamStorage: ActiveTeamStorage = {
            loadActiveTeamId: async () => 'team-1',
            saveActiveTeamId: async () => {},
            clearActiveTeamId: async () => {},
        };

        const setOptions = jest.fn();

        const renderThread = () => render(
            <SafeAreaProvider initialMetrics={initialMetrics}>
                <AuthProvider storage={sessionStorage} client={client} webSocket={webSocket}>
                    <WorkspaceProvider teamStorage={teamStorage}>
                        <ThreadScreen
                            route={{
                                key: 'ThreadDetail-1',
                                name: 'ThreadDetail',
                                params: {channelId: 'ch-1', rootId: 'root-1'},
                            }}
                            navigation={{setOptions}}
                        />
                    </WorkspaceProvider>
                </AuthProvider>
            </SafeAreaProvider>,
        );

        const renderChannelAndThread = () => render(
            <SafeAreaProvider initialMetrics={initialMetrics}>
                <AuthProvider storage={sessionStorage} client={client} webSocket={webSocket}>
                    <WorkspaceProvider teamStorage={teamStorage}>
                        <ChannelScreen
                            route={{
                                key: 'ChannelDetail-1',
                                name: 'ChannelDetail',
                                params: {channelId: 'ch-1'},
                            }}
                            navigation={{navigate: jest.fn(), setOptions: jest.fn()}}
                        />
                        <ThreadScreen
                            route={{
                                key: 'ThreadDetail-1',
                                name: 'ThreadDetail',
                                params: {channelId: 'ch-1', rootId: 'root-1'},
                            }}
                            navigation={{setOptions}}
                        />
                    </WorkspaceProvider>
                </AuthProvider>
            </SafeAreaProvider>,
        );

        return {
            client,
            getPostThreadSpy,
            createPostSpy,
            addReactionSpy,
            removeReactionSpy,
            emit,
            setOptions,
            renderThread,
            renderChannelAndThread,
        };
    }

    it('loads the root post and replies with reply count, avatars, reactions, and channel context', async () => {
        const {getPostThreadSpy, setOptions, renderThread} = setup();

        const {getByTestId, getByText} = await renderThread();

        await waitFor(() => {
            expect(getByText('Should we ship the mobile release today?')).toBeTruthy();
            expect(getByText('Yes, all tests are green!')).toBeTruthy();
            expect(getByText('Bob Jones')).toBeTruthy();
            expect(getByText('Alice Smith')).toBeTruthy();
        });

        expect(setOptions).toHaveBeenCalledWith({title: 'Thread'});
        expect(getPostThreadSpy).toHaveBeenCalledWith('root-1', {
            perPage: 30,
            direction: 'down',
        });

        expect(getByTestId('thread-root-post')).toBeTruthy();
        expect(getByText('1 reply')).toBeTruthy();
        expect(getByText('In # Town Square')).toBeTruthy();
        expect(getByTestId('reaction-chip-root-1-+1').props.accessibilityState).toEqual({selected: true});
    });

    it('paginates additional replies when has_next is true', async () => {
        const {getPostThreadSpy, renderThread} = setup({
            order: ['root-1', 'reply-1'],
            posts: {
                'root-1': {...rootPost, reply_count: 2},
                'reply-1': reply1,
            },
            next_post_id: 'reply-2',
            prev_post_id: '',
            has_next: true,
        });

        const {getByTestId, getByText} = await renderThread();

        await waitFor(() => {
            expect(getByTestId('thread-load-more')).toBeTruthy();
        });

        await fireEvent.press(getByTestId('thread-load-more'));

        await waitFor(() => {
            expect(getByText('Awesome, tagging the build now.')).toBeTruthy();
        });

        expect(getPostThreadSpy).toHaveBeenCalledWith('root-1', {
            perPage: 30,
            fromCreateAt: reply1.create_at,
            fromPost: 'reply-1',
            direction: 'down',
        });
    });

    it('posts optimistic replies with root_id, handles send failure, and supports retry', async () => {
        const {createPostSpy, renderThread} = setup();

        createPostSpy
            .mockRejectedValueOnce(new Error('Connection lost'))
            .mockImplementationOnce(async (req) => ({
                id: 'reply-retried-1',
                create_at: baseTs + 40_000,
                update_at: baseTs + 40_000,
                edit_at: 0,
                delete_at: 0,
                is_pinned: false,
                user_id: currentUser.id,
                channel_id: req.channel_id,
                root_id: req.root_id ?? '',
                message: req.message,
                type: '',
                props: {},
                hashtags: '',
                pending_post_id: req.pending_post_id,
                reply_count: 0,
                metadata: {reactions: []},
            }));

        const {getByTestId, getByText, queryByText} = await renderThread();

        await waitFor(() => {
            expect(getByText('Should we ship the mobile release today?')).toBeTruthy();
        });

        await fireEvent.changeText(getByTestId('message-composer-input'), 'Count me in for launch!');
        await fireEvent.press(getByTestId('message-send-button'));

        await waitFor(() => {
            expect(getByText('Count me in for launch!')).toBeTruthy();
            expect(getByText('Connection lost')).toBeTruthy();
        });

        await fireEvent.press(getByText('Retry'));

        await waitFor(() => {
            expect(getByTestId('message-item-reply-retried-1')).toBeTruthy();
            expect(queryByText('Connection lost')).toBeNull();
            expect(getByText('2 replies')).toBeTruthy();
        });

        expect(createPostSpy).toHaveBeenCalledWith(expect.objectContaining({
            channel_id: 'ch-1',
            root_id: 'root-1',
            message: 'Count me in for launch!',
        }));
    });

    it('toggles reactions on root post and replies via chip and picker modal', async () => {
        const {addReactionSpy, removeReactionSpy, renderThread} = setup();

        const {getByTestId} = await renderThread();

        await waitFor(() => {
            expect(getByTestId('reaction-chip-root-1-+1')).toBeTruthy();
        });

        // Remove existing +1 reaction on root post
        await fireEvent.press(getByTestId('reaction-chip-root-1-+1'));

        await waitFor(() => {
            expect(removeReactionSpy).toHaveBeenCalledWith('user-me', 'root-1', '+1');
        });

        // Add rocket reaction on reply-1 via picker modal
        await fireEvent.press(getByTestId('add-reaction-reply-1'));
        await waitFor(() => {
            expect(getByTestId('reaction-picker-modal')).toBeTruthy();
        });

        await fireEvent.press(getByTestId('reaction-picker-option-rocket'));

        await waitFor(() => {
            expect(addReactionSpy).toHaveBeenCalledWith('user-me', 'reply-1', 'rocket');
            expect(getByTestId('reaction-chip-reply-1-rocket')).toBeTruthy();
        });
    });

    it('handles live posted, post_edited, post_deleted, reaction_added, and reaction_removed events for the open thread', async () => {
        const {emit, renderThread} = setup();

        const {getByTestId, getByText, queryByTestId} = await renderThread();

        await waitFor(() => {
            expect(getByText('Yes, all tests are green!')).toBeTruthy();
        });

        // 1. Live posted reply in this thread
        await act(async () => {
            emit({
                event: 'posted',
                seq: 1,
                broadcast: {channel_id: 'ch-1'},
                data: {
                    post: JSON.stringify({
                        id: 'reply-live-1',
                        create_at: baseTs + 50_000,
                        update_at: baseTs + 50_000,
                        edit_at: 0,
                        delete_at: 0,
                        is_pinned: false,
                        user_id: 'user-bob',
                        channel_id: 'ch-1',
                        root_id: 'root-1',
                        message: 'Live reply from Bob',
                        type: '',
                        props: {},
                        hashtags: '',
                        reply_count: 0,
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(getByText('Live reply from Bob')).toBeTruthy();
            expect(getByText('2 replies')).toBeTruthy();
        });

        // 2. Live post_edited on the reply
        await act(async () => {
            emit({
                event: 'post_edited',
                seq: 2,
                broadcast: {channel_id: 'ch-1'},
                data: {
                    post: JSON.stringify({
                        id: 'reply-live-1',
                        create_at: baseTs + 50_000,
                        update_at: baseTs + 55_000,
                        edit_at: baseTs + 55_000,
                        delete_at: 0,
                        is_pinned: false,
                        user_id: 'user-bob',
                        channel_id: 'ch-1',
                        root_id: 'root-1',
                        message: 'Live reply from Bob (edited)',
                        type: '',
                        props: {},
                        hashtags: '',
                        reply_count: 0,
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(getByText('Live reply from Bob (edited)')).toBeTruthy();
            expect(getByTestId('message-edited-reply-live-1')).toBeTruthy();
        });

        // 3. Live reaction_added & reaction_removed
        await act(async () => {
            emit({
                event: 'reaction_added',
                seq: 3,
                broadcast: {channel_id: 'ch-1'},
                data: {
                    reaction: JSON.stringify({
                        user_id: 'user-bob',
                        post_id: 'reply-live-1',
                        emoji_name: 'tada',
                        create_at: baseTs + 56_000,
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(getByTestId('reaction-chip-reply-live-1-tada')).toBeTruthy();
        });

        await act(async () => {
            emit({
                event: 'reaction_removed',
                seq: 4,
                broadcast: {channel_id: 'ch-1'},
                data: {
                    reaction: JSON.stringify({
                        user_id: 'user-bob',
                        post_id: 'reply-live-1',
                        emoji_name: 'tada',
                        create_at: baseTs + 56_000,
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(queryByTestId('reaction-chip-reply-live-1-tada')).toBeNull();
        });

        // 4. Live post_deleted decrements reply count
        await act(async () => {
            emit({
                event: 'post_deleted',
                seq: 5,
                broadcast: {channel_id: 'ch-1'},
                data: {
                    post: JSON.stringify({
                        id: 'reply-live-1',
                        channel_id: 'ch-1',
                        root_id: 'root-1',
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(queryByTestId('message-item-reply-live-1')).toBeNull();
            expect(getByText('1 reply')).toBeTruthy();
        });
    });

    it('keeps channel timeline reply count in sync when replies are sent or deleted in the thread', async () => {
        const {emit, renderChannelAndThread} = setup();

        const {getByTestId, getAllByTestId} = await renderChannelAndThread();

        await waitFor(() => {
            expect(getByTestId('post-reply-count-root-1').props.children).toBe('1 reply');
        });

        // Send a reply from ThreadScreen's composer (the second composer in the tree)
        const inputs = getAllByTestId('message-composer-input');
        const sendButtons = getAllByTestId('message-send-button');
        await fireEvent.changeText(inputs[1], 'Reply from thread view');
        await fireEvent.press(sendButtons[1]);

        await waitFor(() => {
            expect(getByTestId('post-reply-count-root-1').props.children).toBe('2 replies');
        });

        // Delete that reply via WebSocket -> channel timeline count drops back to 1 reply
        await act(async () => {
            emit({
                event: 'post_deleted',
                seq: 1,
                broadcast: {channel_id: 'ch-1'},
                data: {
                    post: JSON.stringify({
                        id: 'reply-created-1',
                        channel_id: 'ch-1',
                        root_id: 'root-1',
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(getByTestId('post-reply-count-root-1').props.children).toBe('1 reply');
        });
    });
});
