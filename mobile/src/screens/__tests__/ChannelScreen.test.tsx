import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import React from 'react';
import {SafeAreaProvider} from 'react-native-safe-area-context';

import {MattermostClient} from '../../api/client';
import type {
    Channel,
    ChannelMembership,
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
import {getLocalDateKey} from '../../store/postUtils';
import {WorkspaceProvider} from '../../store/WorkspaceContext';
import {ChannelScreen} from '../ChannelScreen';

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

const now = Date.now();
const yesterdayTs = now - 24 * 60 * 60 * 1000;
const twoDaysAgoTs = now - 48 * 60 * 60 * 1000;

const initialPost1: Post = {
    id: 'post-1',
    create_at: yesterdayTs,
    update_at: yesterdayTs,
    edit_at: 0,
    delete_at: 0,
    is_pinned: false,
    user_id: 'user-bob',
    channel_id: 'ch-1',
    root_id: '',
    message: 'Welcome to Town Square!',
    type: '',
    props: {},
    hashtags: '',
    reply_count: 1,
    metadata: {
        reactions: [
            {user_id: 'user-me', post_id: 'post-1', emoji_name: '+1', create_at: yesterdayTs + 10},
            {user_id: 'user-bob', post_id: 'post-1', emoji_name: '+1', create_at: yesterdayTs + 20},
        ],
    },
};

const initialPost2: Post = {
    id: 'post-2',
    create_at: now - 60_000,
    update_at: now - 60_000,
    edit_at: 0,
    delete_at: 0,
    is_pinned: false,
    user_id: 'user-me',
    channel_id: 'ch-1',
    root_id: '',
    message: 'Ready for the release!',
    type: '',
    props: {},
    hashtags: '',
    reply_count: 0,
    metadata: {reactions: []},
};

const olderPost0: Post = {
    id: 'post-0',
    create_at: twoDaysAgoTs,
    update_at: twoDaysAgoTs,
    edit_at: 0,
    delete_at: 0,
    is_pinned: false,
    user_id: 'user-bob',
    channel_id: 'ch-1',
    root_id: '',
    message: 'Earlier archive message',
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

describe('ChannelScreen', () => {
    function setup(initialPostsOverride?: PostList) {
        const client = new MattermostClient();
        jest.spyOn(client, 'getMe').mockResolvedValue(currentUser);
        jest.spyOn(client, 'getMyTeams').mockResolvedValue([team1]);
        jest.spyOn(client, 'getMyTeamsUnread').mockResolvedValue([]);
        jest.spyOn(client, 'getMyChannels').mockResolvedValue([channel1]);
        jest.spyOn(client, 'getMyChannelMembers').mockResolvedValue([membership1]);
        jest.spyOn(client, 'getUsersByIds').mockResolvedValue([bobUser]);
        const viewChannelSpy = jest.spyOn(client, 'viewChannel').mockResolvedValue({status: 'OK'});

        const defaultInitialList: PostList = initialPostsOverride ?? {
            order: ['post-2', 'post-1'],
            posts: {
                'post-2': initialPost2,
                'post-1': initialPost1,
            },
            next_post_id: '',
            prev_post_id: 'post-0',
        };

        const getChannelPostsSpy = jest.spyOn(client, 'getChannelPosts').mockImplementation(
            async (_channelId, options) => {
                if (options?.before === 'post-1') {
                    return {
                        order: ['post-0'],
                        posts: {'post-0': olderPost0},
                        next_post_id: 'post-1',
                        prev_post_id: '',
                    };
                }
                if (options?.after) {
                    return {
                        order: ['post-caught-up'],
                        posts: {
                            'post-caught-up': {
                                ...initialPost2,
                                id: 'post-caught-up',
                                create_at: now + 5000,
                                message: 'Caught up after reconnect',
                            },
                        },
                        next_post_id: '',
                        prev_post_id: '',
                    };
                }
                return defaultInitialList;
            },
        );

        const createPostSpy = jest.spyOn(client, 'createPost').mockImplementation(async (req) => ({
            id: 'post-created-1',
            create_at: now + 1000,
            update_at: now + 1000,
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
        const navigate = jest.fn();

        const renderScreen = () => render(
            <SafeAreaProvider initialMetrics={initialMetrics}>
                <AuthProvider storage={sessionStorage} client={client} webSocket={webSocket}>
                    <WorkspaceProvider teamStorage={teamStorage}>
                        <ChannelScreen
                            route={{key: 'ChannelDetail-1', name: 'ChannelDetail', params: {channelId: 'ch-1'}}}
                            navigation={{navigate, setOptions}}
                        />
                    </WorkspaceProvider>
                </AuthProvider>
            </SafeAreaProvider>,
        );

        return {
            client,
            viewChannelSpy,
            getChannelPostsSpy,
            createPostSpy,
            addReactionSpy,
            removeReactionSpy,
            emit,
            navigate,
            setOptions,
            renderScreen,
        };
    }

    it('loads posts with day separators, author avatars, reactions, reply counts, and marks channel viewed', async () => {
        const {getChannelPostsSpy, viewChannelSpy, setOptions, renderScreen} = setup();

        const {getByTestId, getByText} = await renderScreen();

        await waitFor(() => {
            expect(getByText('Welcome to Town Square!')).toBeTruthy();
            expect(getByText('Ready for the release!')).toBeTruthy();
            expect(getByText('Bob Jones')).toBeTruthy();
            expect(getByText('Alice Smith')).toBeTruthy();
        });

        expect(setOptions).toHaveBeenCalledWith({title: '# Town Square'});
        expect(getChannelPostsSpy).toHaveBeenCalledWith('ch-1', {
            perPage: 30,
            collapsedThreads: true,
        });
        expect(viewChannelSpy).toHaveBeenCalledWith('ch-1', '');

        // Day separators rendered for both days
        expect(getByTestId(`day-separator-${getLocalDateKey(now - 60_000)}`)).toBeTruthy();
        expect(getByTestId(`day-separator-${getLocalDateKey(yesterdayTs)}`)).toBeTruthy();

        // Reaction chip highlighted for current user
        const thumbsChip = getByTestId('reaction-chip-post-1-+1');
        expect(thumbsChip.props.accessibilityState).toEqual({selected: true});

        // Reply count badge on post-1
        expect(getByTestId('post-reply-count-post-1').props.children).toBe('1 reply');
    });

    it('paginates older posts on scroll using before cursor', async () => {
        const {getChannelPostsSpy, renderScreen} = setup();

        const {getByTestId, getByText} = await renderScreen();

        await waitFor(() => {
            expect(getByText('Welcome to Town Square!')).toBeTruthy();
        });

        await act(async () => {
            fireEvent(getByTestId('channel-timeline-list'), 'endReached');
        });

        await waitFor(() => {
            expect(getByText('Earlier archive message')).toBeTruthy();
            expect(getByTestId('timeline-beginning')).toBeTruthy();
        });

        expect(getChannelPostsSpy).toHaveBeenCalledWith('ch-1', {
            before: 'post-1',
            perPage: 30,
            collapsedThreads: true,
        });
    });

    it('sends optimistic messages with pending state, handles error, and supports retry', async () => {
        const {createPostSpy, renderScreen} = setup();

        createPostSpy
            .mockRejectedValueOnce(new Error('Network offline'))
            .mockImplementationOnce(async (req) => ({
                id: 'post-retried-1',
                create_at: now + 2000,
                update_at: now + 2000,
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

        const {getByTestId, getByText, queryByText} = await renderScreen();

        await waitFor(() => {
            expect(getByText('Ready for the release!')).toBeTruthy();
        });

        await fireEvent.changeText(getByTestId('message-composer-input'), 'Shipping mobile v1');
        await fireEvent.press(getByTestId('message-send-button'));

        // Failed optimistic state appears with retry option
        await waitFor(() => {
            expect(getByText('Shipping mobile v1')).toBeTruthy();
            expect(getByText('Network offline')).toBeTruthy();
        });

        // Press Retry on the failed pending post
        const retryButton = getByText('Retry');
        await fireEvent.press(retryButton);

        await waitFor(() => {
            expect(getByTestId('message-item-post-retried-1')).toBeTruthy();
            expect(queryByText('Network offline')).toBeNull();
        });

        expect(createPostSpy).toHaveBeenCalledTimes(2);
    });

    it('supports reply-count-aware post creation from the composer', async () => {
        const {createPostSpy, renderScreen} = setup();

        const {getByTestId, queryByText} = await renderScreen();

        await waitFor(() => {
            expect(getByTestId('post-reply-count-post-1').props.children).toBe('1 reply');
        });

        await fireEvent.press(getByTestId('reply-post-post-1'));

        await waitFor(() => {
            expect(getByTestId('composer-reply-banner')).toBeTruthy();
        });

        await fireEvent.changeText(getByTestId('message-composer-input'), 'Count me in!');
        await fireEvent.press(getByTestId('message-send-button'));

        await waitFor(() => {
            expect(getByTestId('post-reply-count-post-1').props.children).toBe('2 replies');
            expect(queryByText('Count me in!')).toBeNull();
        });

        expect(createPostSpy).toHaveBeenCalledWith(expect.objectContaining({
            channel_id: 'ch-1',
            message: 'Count me in!',
            root_id: 'post-1',
        }));
    });

    it('navigates to ThreadDetail when tapping a post or its reply count', async () => {
        const {navigate, renderScreen} = setup({
            order: ['post-reply', 'post-2', 'post-1'],
            posts: {
                'post-reply': {
                    ...initialPost2,
                    id: 'post-reply',
                    create_at: now - 30_000,
                    root_id: 'post-1',
                    message: 'A thread reply in channel',
                },
                'post-2': initialPost2,
                'post-1': initialPost1,
            },
            next_post_id: '',
            prev_post_id: '',
        });

        const {getByTestId} = await renderScreen();

        await waitFor(() => {
            expect(getByTestId('thread-replies-button-post-1')).toBeTruthy();
        });

        // Tapping the reply count pill opens the root post's thread
        await fireEvent.press(getByTestId('thread-replies-button-post-1'));
        expect(navigate).toHaveBeenCalledWith('ThreadDetail', {
            channelId: 'ch-1',
            rootId: 'post-1',
        });

        // Tapping a post without replies opens a thread for that post
        await fireEvent.press(getByTestId('open-thread-post-2'));
        expect(navigate).toHaveBeenCalledWith('ThreadDetail', {
            channelId: 'ch-1',
            rootId: 'post-2',
        });

        // Tapping a reply post opens its root thread
        await fireEvent.press(getByTestId('open-thread-post-reply'));
        expect(navigate).toHaveBeenLastCalledWith('ThreadDetail', {
            channelId: 'ch-1',
            rootId: 'post-1',
        });
    });

    it('derives reply count pill from inline replies when server returns reply_count 0', async () => {
        const {renderScreen} = setup({
            order: ['reply-2', 'reply-1', 'root-0'],
            posts: {
                'root-0': {
                    ...initialPost1,
                    id: 'root-0',
                    reply_count: 0,
                },
                'reply-1': {
                    ...initialPost2,
                    id: 'reply-1',
                    create_at: yesterdayTs + 1000,
                    root_id: 'root-0',
                    message: 'First inline reply',
                },
                'reply-2': {
                    ...initialPost2,
                    id: 'reply-2',
                    create_at: yesterdayTs + 2000,
                    root_id: 'root-0',
                    message: 'Second inline reply',
                },
            },
            next_post_id: '',
            prev_post_id: '',
        });

        const {getByTestId} = await renderScreen();

        await waitFor(() => {
            expect(getByTestId('thread-replies-button-root-0')).toBeTruthy();
            expect(getByTestId('post-reply-count-root-0').props.children).toBe('2 replies');
        });
    });

    it('updates root reply count without rendering live WebSocket thread replies inline', async () => {
        const {emit, renderScreen} = setup();

        const {getByTestId, queryByText} = await renderScreen();

        await waitFor(() => {
            expect(getByTestId('post-reply-count-post-1').props.children).toBe('1 reply');
        });

        // Live thread reply arrives from another client (e.g. web app)
        await act(async () => {
            emit({
                event: 'posted',
                seq: 1,
                broadcast: {channel_id: 'ch-1', team_id: 'team-1'},
                data: {
                    post: JSON.stringify({
                        id: 'reply-ws-1',
                        create_at: now + 3000,
                        update_at: now + 3000,
                        edit_at: 0,
                        delete_at: 0,
                        is_pinned: false,
                        user_id: 'user-bob',
                        channel_id: 'ch-1',
                        root_id: 'post-1',
                        message: 'Reply from web app',
                        type: '',
                        props: {},
                        hashtags: '',
                        reply_count: 0,
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(getByTestId('post-reply-count-post-1').props.children).toBe('2 replies');
        });
        expect(queryByText('Reply from web app')).toBeNull();

        // Editing that reply also must not insert it inline in the channel timeline
        await act(async () => {
            emit({
                event: 'post_edited',
                seq: 2,
                broadcast: {channel_id: 'ch-1'},
                data: {
                    post: JSON.stringify({
                        id: 'reply-ws-1',
                        create_at: now + 3000,
                        update_at: now + 4000,
                        edit_at: now + 4000,
                        delete_at: 0,
                        is_pinned: false,
                        user_id: 'user-bob',
                        channel_id: 'ch-1',
                        root_id: 'post-1',
                        message: 'Reply from web app (edited)',
                        type: '',
                        props: {},
                        hashtags: '',
                        reply_count: 0,
                    }),
                },
            });
        });

        expect(queryByText('Reply from web app (edited)')).toBeNull();
        expect(getByTestId('post-reply-count-post-1').props.children).toBe('2 replies');
    });

    it('toggles reactions via chip tap and reaction picker modal, and rolls back on failure', async () => {
        const {addReactionSpy, removeReactionSpy, renderScreen} = setup();

        const {getByTestId, queryByTestId, getByText} = await renderScreen();

        await waitFor(() => {
            expect(getByTestId('reaction-chip-post-1-+1')).toBeTruthy();
        });

        // Current user already reacted with +1 -> tapping removes it
        await fireEvent.press(getByTestId('reaction-chip-post-1-+1'));

        await waitFor(() => {
            expect(removeReactionSpy).toHaveBeenCalledWith('user-me', 'post-1', '+1');
            expect(getByTestId('reaction-chip-post-1-+1').props.accessibilityState).toEqual({selected: false});
        });

        // Open reaction picker on post-2 and add rocket reaction
        await fireEvent.press(getByTestId('add-reaction-post-2'));
        await waitFor(() => {
            expect(getByTestId('reaction-picker-modal')).toBeTruthy();
        });

        await fireEvent.press(getByTestId('reaction-picker-option-rocket'));

        await waitFor(() => {
            expect(addReactionSpy).toHaveBeenCalledWith('user-me', 'post-2', 'rocket');
            expect(getByTestId('reaction-chip-post-2-rocket')).toBeTruthy();
        });

        // Simulate failed add reaction -> rolls back chip and shows error banner
        addReactionSpy.mockRejectedValueOnce(new Error('Reaction failed'));
        await fireEvent.press(getByTestId('add-reaction-post-2'));
        await fireEvent.press(getByTestId('reaction-picker-option-fire'));

        await waitFor(() => {
            expect(queryByTestId('reaction-chip-post-2-fire')).toBeNull();
            expect(getByText('Reaction failed')).toBeTruthy();
        });
    });

    it('handles live posted, post_edited, post_deleted, reaction_added, reaction_removed, and catch-up events', async () => {
        const {emit, viewChannelSpy, getChannelPostsSpy, renderScreen} = setup();

        const {getByTestId, getByText, queryByTestId} = await renderScreen();

        await waitFor(() => {
            expect(getByText('Welcome to Town Square!')).toBeTruthy();
        });

        // 1. Live posted event from Bob in open channel
        await act(async () => {
            emit({
                event: 'posted',
                seq: 1,
                broadcast: {channel_id: 'ch-1', team_id: 'team-1'},
                data: {
                    post: JSON.stringify({
                        id: 'post-live-1',
                        create_at: now + 3000,
                        update_at: now + 3000,
                        edit_at: 0,
                        delete_at: 0,
                        is_pinned: false,
                        user_id: 'user-bob',
                        channel_id: 'ch-1',
                        root_id: '',
                        message: 'Live update from Bob',
                        type: '',
                        props: {},
                        hashtags: '',
                        reply_count: 0,
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(getByText('Live update from Bob')).toBeTruthy();
            expect(viewChannelSpy).toHaveBeenCalledWith('ch-1');
        });

        // 2. Live post_edited event
        await act(async () => {
            emit({
                event: 'post_edited',
                seq: 2,
                broadcast: {channel_id: 'ch-1'},
                data: {
                    post: JSON.stringify({
                        id: 'post-live-1',
                        create_at: now + 3000,
                        update_at: now + 4000,
                        edit_at: now + 4000,
                        delete_at: 0,
                        is_pinned: false,
                        user_id: 'user-bob',
                        channel_id: 'ch-1',
                        root_id: '',
                        message: 'Live update from Bob (fixed)',
                        type: '',
                        props: {},
                        hashtags: '',
                        reply_count: 0,
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(getByText('Live update from Bob (fixed)')).toBeTruthy();
            expect(getByTestId('message-edited-post-live-1')).toBeTruthy();
        });

        // 3. Live reaction_added & reaction_removed events
        await act(async () => {
            emit({
                event: 'reaction_added',
                seq: 3,
                broadcast: {channel_id: 'ch-1'},
                data: {
                    reaction: JSON.stringify({
                        user_id: 'user-bob',
                        post_id: 'post-live-1',
                        emoji_name: 'tada',
                        create_at: now + 4500,
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(getByTestId('reaction-chip-post-live-1-tada')).toBeTruthy();
        });

        await act(async () => {
            emit({
                event: 'reaction_removed',
                seq: 4,
                broadcast: {channel_id: 'ch-1'},
                data: {
                    reaction: JSON.stringify({
                        user_id: 'user-bob',
                        post_id: 'post-live-1',
                        emoji_name: 'tada',
                        create_at: now + 4500,
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(queryByTestId('reaction-chip-post-live-1-tada')).toBeNull();
        });

        // 4. Live post_deleted event
        await act(async () => {
            emit({
                event: 'post_deleted',
                seq: 5,
                broadcast: {channel_id: 'ch-1'},
                data: {
                    post: JSON.stringify({
                        id: 'post-live-1',
                        channel_id: 'ch-1',
                    }),
                },
            });
        });

        await waitFor(() => {
            expect(queryByTestId('message-item-post-live-1')).toBeNull();
        });

        // 5. Sequence gap triggers catch-up via after cursor
        await act(async () => {
            emit({
                event: 'typing',
                seq: 99,
                broadcast: {channel_id: 'ch-1'},
                data: {},
            });
        });

        await waitFor(() => {
            expect(getByText('Caught up after reconnect')).toBeTruthy();
        });
        expect(getChannelPostsSpy).toHaveBeenCalledWith(
            'ch-1',
            expect.objectContaining({after: expect.any(String), perPage: 30}),
        );
    });
});
