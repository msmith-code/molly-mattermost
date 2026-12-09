import {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import type {Post, PostList, Reaction, WebSocketMessage} from '../api/types';
import {useAuth} from '../auth/AuthContext';
import {parseWebSocketJson} from '../store/channelUtils';
import {
    applyReactionAdded,
    applyReactionRemoved,
    buildTimelineItems,
    extractPostReactions,
} from '../store/postUtils';
import type {TimelineItem, TimelinePost} from '../store/postUtils';
import {useWorkspace} from '../store/WorkspaceContext';

const DEFAULT_PAGE_SIZE = 30;

export type ChannelTimelineState = {
    timelineItems: TimelineItem[];
    postsById: Record<string, Post>;
    reactionsByPostId: Record<string, Reaction[]>;
    isLoadingInitial: boolean;
    isLoadingOlder: boolean;
    hasMoreOlder: boolean;
    error: string | null;
    paginationError: string | null;
    actionError: string | null;
    loadInitial: () => Promise<void>;
    loadOlder: () => Promise<void>;
    loadNewer: () => Promise<void>;
    sendMessage: (message: string, rootId?: string) => Promise<void>;
    retryPendingPost: (pendingPostId: string) => Promise<void>;
    dismissPendingPost: (pendingPostId: string) => void;
    toggleReaction: (postId: string, emojiName: string) => Promise<void>;
    clearActionError: () => void;
};

function findBoundaryPostIds(postList: PostList): {oldestId: string; newestId: string} {
    const validPosts = postList.order
        .map((id) => postList.posts[id])
        .filter((post): post is Post => Boolean(post && post.delete_at === 0));

    if (validPosts.length === 0) {
        return {oldestId: '', newestId: ''};
    }

    let oldest = validPosts[0];
    let newest = validPosts[0];
    for (const post of validPosts) {
        if (post.create_at < oldest.create_at) {
            oldest = post;
        }
        if (post.create_at > newest.create_at) {
            newest = post;
        }
    }

    return {oldestId: oldest.id, newestId: newest.id};
}

export function useChannelTimeline(channelId: string): ChannelTimelineState {
    const {status, user, client, webSocket} = useAuth();
    const {ensureUsersLoaded, subscribeThreadReplyCount} = useWorkspace();

    const [postsById, setPostsById] = useState<Record<string, Post>>({});
    const [pendingPostsById, setPendingPostsById] = useState<Record<string, TimelinePost>>({});
    const [reactionsByPostId, setReactionsByPostId] = useState<Record<string, Reaction[]>>({});
    const [hasMoreOlder, setHasMoreOlder] = useState(false);
    const [isLoadingInitial, setIsLoadingInitial] = useState(true);
    const [isLoadingOlder, setIsLoadingOlder] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [paginationError, setPaginationError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const postsByIdRef = useRef<Record<string, Post>>({});
    const pendingPostsByIdRef = useRef<Record<string, TimelinePost>>({});
    const reactionsByPostIdRef = useRef<Record<string, Reaction[]>>({});
    const oldestPostIdRef = useRef<string>('');
    const newestPostIdRef = useRef<string>('');
    const hasMoreOlderRef = useRef<boolean>(false);
    const isLoadingOlderRef = useRef<boolean>(false);
    const pendingCounterRef = useRef<number>(0);
    const seenReplyIdsRef = useRef<Set<string>>(new Set());
    const mountedRef = useRef<boolean>(true);

    useEffect(() => {
        postsByIdRef.current = postsById;
    }, [postsById]);

    useEffect(() => {
        pendingPostsByIdRef.current = pendingPostsById;
    }, [pendingPostsById]);

    useEffect(() => {
        reactionsByPostIdRef.current = reactionsByPostId;
    }, [reactionsByPostId]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const mergePostList = useCallback((postList: PostList, mode: 'replace' | 'older' | 'newer') => {
        const incomingPosts = Object.values(postList.posts).filter((post) => post.delete_at === 0);
        const authorIds: string[] = [];

        for (const post of incomingPosts) {
            if (post.user_id) {
                authorIds.push(post.user_id);
            }
        }

        if (authorIds.length > 0) {
            void ensureUsersLoaded(authorIds);
        }

        setPostsById((prev) => {
            const next: Record<string, Post> = mode === 'replace' ? {} : {...prev};
            for (const post of incomingPosts) {
                next[post.id] = post;
            }
            // Derive reply counts from any inline replies when the server omits reply_count.
            const replyCountsByRoot: Record<string, number> = {};
            for (const post of Object.values(next)) {
                if (post.delete_at === 0 && post.root_id) {
                    replyCountsByRoot[post.root_id] = (replyCountsByRoot[post.root_id] ?? 0) + 1;
                }
            }
            for (const [rootId, inlineCount] of Object.entries(replyCountsByRoot)) {
                const rootPost = next[rootId];
                if (rootPost && (rootPost.reply_count ?? 0) < inlineCount) {
                    next[rootId] = {
                        ...rootPost,
                        reply_count: inlineCount,
                    };
                }
            }
            return next;
        });

        setReactionsByPostId((prev) => {
            const next: Record<string, Reaction[]> = mode === 'replace' ? {} : {...prev};
            for (const post of incomingPosts) {
                if (post.metadata?.reactions !== undefined) {
                    next[post.id] = extractPostReactions(post);
                } else if (!next[post.id]) {
                    next[post.id] = [];
                }
            }
            return next;
        });

        const {oldestId, newestId} = findBoundaryPostIds(postList);
        if (mode === 'replace') {
            oldestPostIdRef.current = oldestId;
            newestPostIdRef.current = newestId;
            const more = Boolean(postList.prev_post_id);
            hasMoreOlderRef.current = more;
            setHasMoreOlder(more);
        } else if (mode === 'older') {
            if (oldestId) {
                oldestPostIdRef.current = oldestId;
            }
            const more = Boolean(postList.prev_post_id) && incomingPosts.length > 0;
            hasMoreOlderRef.current = more;
            setHasMoreOlder(more);
        } else if (mode === 'newer') {
            if (newestId) {
                newestPostIdRef.current = newestId;
            }
        }
    }, [ensureUsersLoaded]);

    const upsertConfirmedPost = useCallback((post: Post) => {
        if (post.channel_id !== channelId || post.delete_at > 0) {
            return;
        }

        if (post.pending_post_id) {
            const pendingId = post.pending_post_id;
            setPendingPostsById((prev) => {
                if (!prev[pendingId]) {
                    return prev;
                }
                const next = {...prev};
                delete next[pendingId];
                return next;
            });
        }

        // With collapsedThreads=true, thread replies stay collapsed into their root post
        // rather than appearing inline in the channel timeline.
        if (post.root_id) {
            if (seenReplyIdsRef.current.has(post.id)) {
                return;
            }
            seenReplyIdsRef.current.add(post.id);

            setPostsById((prev) => {
                const rootPost = prev[post.root_id];
                if (!rootPost) {
                    return prev;
                }
                return {
                    ...prev,
                    [post.root_id]: {
                        ...rootPost,
                        reply_count: (rootPost.reply_count ?? 0) + 1,
                        last_reply_at: Math.max(rootPost.last_reply_at ?? 0, post.create_at),
                    },
                };
            });
            return;
        }

        setPostsById((prev) => ({
            ...prev,
            [post.id]: post,
        }));

        if (post.metadata?.reactions !== undefined) {
            setReactionsByPostId((prev) => ({
                ...prev,
                [post.id]: extractPostReactions(post),
            }));
        }

        const currentNewest = newestPostIdRef.current
            ? postsByIdRef.current[newestPostIdRef.current]
            : undefined;
        if (!currentNewest || post.create_at >= currentNewest.create_at) {
            newestPostIdRef.current = post.id;
        }

        if (post.user_id) {
            void ensureUsersLoaded([post.user_id]);
        }
    }, [channelId, ensureUsersLoaded]);

    const loadInitial = useCallback(async (resetExisting = false) => {
        if (!channelId || status !== 'authenticated') {
            return;
        }

        if (resetExisting) {
            setPostsById({});
            setPendingPostsById({});
            setReactionsByPostId({});
            setHasMoreOlder(false);
            setActionError(null);
            oldestPostIdRef.current = '';
            newestPostIdRef.current = '';
            hasMoreOlderRef.current = false;
            isLoadingOlderRef.current = false;
            seenReplyIdsRef.current.clear();
        }

        setIsLoadingInitial(true);
        setError(null);
        setPaginationError(null);

        try {
            const postList = await client.getChannelPosts(channelId, {
                perPage: DEFAULT_PAGE_SIZE,
                collapsedThreads: true,
            });

            if (!mountedRef.current) {
                return;
            }

            mergePostList(postList, 'replace');
        } catch (err) {
            if (!mountedRef.current) {
                return;
            }
            const message = err instanceof Error ? err.message : 'Unable to load messages.';
            setError(message);
        } finally {
            if (mountedRef.current) {
                setIsLoadingInitial(false);
            }
        }
    }, [channelId, client, mergePostList, status]);

    const loadOlder = useCallback(async () => {
        if (
            !channelId ||
            status !== 'authenticated' ||
            !hasMoreOlderRef.current ||
            isLoadingOlderRef.current ||
            !oldestPostIdRef.current
        ) {
            return;
        }

        isLoadingOlderRef.current = true;
        setIsLoadingOlder(true);
        setPaginationError(null);

        try {
            const postList = await client.getChannelPosts(channelId, {
                before: oldestPostIdRef.current,
                perPage: DEFAULT_PAGE_SIZE,
                collapsedThreads: true,
            });

            if (!mountedRef.current) {
                return;
            }

            mergePostList(postList, 'older');
        } catch (err) {
            if (!mountedRef.current) {
                return;
            }
            const message = err instanceof Error ? err.message : 'Unable to load older messages.';
            setPaginationError(message);
        } finally {
            isLoadingOlderRef.current = false;
            if (mountedRef.current) {
                setIsLoadingOlder(false);
            }
        }
    }, [channelId, client, mergePostList, status]);

    const loadNewer = useCallback(async () => {
        if (!channelId || status !== 'authenticated') {
            return;
        }
        if (!newestPostIdRef.current) {
            await loadInitial();
            return;
        }

        try {
            const postList = await client.getChannelPosts(channelId, {
                after: newestPostIdRef.current,
                perPage: DEFAULT_PAGE_SIZE,
                collapsedThreads: true,
            });

            if (!mountedRef.current) {
                return;
            }

            mergePostList(postList, 'newer');
        } catch {
            // Non-fatal catch-up failure; live WS stream or next manual retry will recover.
        }
    }, [channelId, client, loadInitial, mergePostList, status]);

    // Reset and load posts when switching channels
    useEffect(() => {
        let cancelled = false;
        const bootstrap = async () => {
            if (!cancelled) {
                await loadInitial(true);
            }
        };
        void bootstrap();

        return () => {
            cancelled = true;
        };
    }, [channelId, loadInitial]);

    const submitPendingPost = useCallback(async (pendingPost: TimelinePost) => {
        try {
            const created = await client.createPost({
                channel_id: pendingPost.channel_id,
                message: pendingPost.message,
                root_id: pendingPost.root_id || undefined,
                pending_post_id: pendingPost.pending_post_id,
            });

            if (!mountedRef.current) {
                return;
            }

            // Ensure the pending post is cleared even if server omits pending_post_id
            setPendingPostsById((prev) => {
                if (!prev[pendingPost.id]) {
                    return prev;
                }
                const next = {...prev};
                delete next[pendingPost.id];
                return next;
            });

            upsertConfirmedPost(created);
        } catch (err) {
            if (!mountedRef.current) {
                return;
            }
            const message = err instanceof Error ? err.message : 'Failed to send message.';
            setPendingPostsById((prev) => {
                const existing = prev[pendingPost.id];
                if (!existing) {
                    return prev;
                }
                return {
                    ...prev,
                    [pendingPost.id]: {
                        ...existing,
                        pendingStatus: 'failed',
                        pendingError: message,
                    },
                };
            });
        }
    }, [client, upsertConfirmedPost]);

    const sendMessage = useCallback(async (rawMessage: string, rootId = '') => {
        const trimmed = rawMessage.trim();
        if (!trimmed || !user || !channelId) {
            return;
        }

        const now = Date.now();
        pendingCounterRef.current += 1;
        const pendingPostId = `${user.id}:${now}:${pendingCounterRef.current}`;

        const optimisticPost: TimelinePost = {
            id: pendingPostId,
            create_at: now,
            update_at: now,
            edit_at: 0,
            delete_at: 0,
            is_pinned: false,
            user_id: user.id,
            channel_id: channelId,
            root_id: rootId,
            message: trimmed,
            type: '',
            props: {},
            hashtags: '',
            pending_post_id: pendingPostId,
            reply_count: 0,
            pendingStatus: 'sending',
        };

        setPendingPostsById((prev) => ({
            ...prev,
            [pendingPostId]: optimisticPost,
        }));

        await submitPendingPost(optimisticPost);
    }, [channelId, submitPendingPost, user]);

    const retryPendingPost = useCallback(async (pendingPostId: string) => {
        const target = pendingPostsByIdRef.current[pendingPostId];
        if (!target) {
            return;
        }

        const retryingPost: TimelinePost = {
            ...target,
            pendingStatus: 'sending',
            pendingError: undefined,
        };

        setPendingPostsById((prev) => ({
            ...prev,
            [pendingPostId]: retryingPost,
        }));

        await submitPendingPost(retryingPost);
    }, [submitPendingPost]);

    const dismissPendingPost = useCallback((pendingPostId: string) => {
        setPendingPostsById((prev) => {
            if (!prev[pendingPostId]) {
                return prev;
            }
            const next = {...prev};
            delete next[pendingPostId];
            return next;
        });
    }, []);

    const toggleReaction = useCallback(async (postId: string, emojiName: string) => {
        if (!user || !emojiName || !postsByIdRef.current[postId]) {
            return;
        }

        setActionError(null);
        const currentReactions = reactionsByPostIdRef.current[postId] ?? [];
        const alreadyReacted = currentReactions.some(
            (reaction) => reaction.user_id === user.id && reaction.emoji_name === emojiName,
        );

        const optimisticReaction: Reaction = {
            user_id: user.id,
            post_id: postId,
            emoji_name: emojiName,
            create_at: Date.now(),
        };

        setReactionsByPostId((prev) => {
            const existing = prev[postId] ?? [];
            const updated = alreadyReacted
                ? applyReactionRemoved(existing, optimisticReaction)
                : applyReactionAdded(existing, optimisticReaction);
            return {
                ...prev,
                [postId]: updated,
            };
        });

        try {
            if (alreadyReacted) {
                await client.removeReaction(user.id, postId, emojiName);
            } else {
                await client.addReaction(user.id, postId, emojiName);
            }
        } catch (err) {
            if (!mountedRef.current) {
                return;
            }
            // Roll back optimistic toggle
            setReactionsByPostId((prev) => {
                const existing = prev[postId] ?? [];
                const rolledBack = alreadyReacted
                    ? applyReactionAdded(existing, optimisticReaction)
                    : applyReactionRemoved(existing, optimisticReaction);
                return {
                    ...prev,
                    [postId]: rolledBack,
                };
            });
            const message = err instanceof Error ? err.message : 'Unable to update reaction.';
            setActionError(message);
        }
    }, [client, user]);

    const clearActionError = useCallback(() => {
        setActionError(null);
    }, []);

    // Live WebSocket events for open channel posts & reactions
    useEffect(() => {
        if (status !== 'authenticated' || !channelId) {
            return;
        }

        const handleEvent = (message: WebSocketMessage) => {
            switch (message.event) {
            case 'posted': {
                const post = parseWebSocketJson<Post>(message.data.post);
                if (!post || post.channel_id !== channelId) {
                    return;
                }
                upsertConfirmedPost(post);
                break;
            }

            case 'post_edited': {
                const post = parseWebSocketJson<Post>(message.data.post);
                if (!post || post.channel_id !== channelId) {
                    return;
                }
                setPostsById((prev) => {
                    const existing = prev[post.id];
                    if (!existing) {
                        return prev;
                    }
                    return {
                        ...prev,
                        [post.id]: {
                            ...existing,
                            ...post,
                            reply_count: post.reply_count ?? existing.reply_count ?? 0,
                        },
                    };
                });
                break;
            }

            case 'post_deleted': {
                const post = parseWebSocketJson<Post>(message.data.post);
                const postId = post?.id || (typeof message.data.post_id === 'string' ? message.data.post_id : '');
                if (!postId) {
                    return;
                }
                if (post?.channel_id && post.channel_id !== channelId) {
                    return;
                }

                seenReplyIdsRef.current.delete(postId);

                setPostsById((prev) => {
                    const existing = prev[postId];
                    const deletedRootId = existing?.root_id || post?.root_id || '';
                    if (!existing && (!deletedRootId || !prev[deletedRootId])) {
                        return prev;
                    }
                    const next = {...prev};
                    if (existing) {
                        delete next[postId];
                    }

                    if (deletedRootId && next[deletedRootId]) {
                        const rootPost = next[deletedRootId];
                        next[deletedRootId] = {
                            ...rootPost,
                            reply_count: Math.max(0, (rootPost.reply_count ?? 0) - 1),
                        };
                    }
                    return next;
                });

                setReactionsByPostId((prev) => {
                    if (!prev[postId]) {
                        return prev;
                    }
                    const next = {...prev};
                    delete next[postId];
                    return next;
                });
                break;
            }

            case 'reaction_added': {
                const reaction = parseWebSocketJson<Reaction>(message.data.reaction);
                if (!reaction || !reaction.post_id || !postsByIdRef.current[reaction.post_id]) {
                    return;
                }
                setReactionsByPostId((prev) => ({
                    ...prev,
                    [reaction.post_id]: applyReactionAdded(prev[reaction.post_id] ?? [], reaction),
                }));
                break;
            }

            case 'reaction_removed': {
                const reaction = parseWebSocketJson<Reaction>(message.data.reaction);
                if (!reaction || !reaction.post_id || !postsByIdRef.current[reaction.post_id]) {
                    return;
                }
                setReactionsByPostId((prev) => ({
                    ...prev,
                    [reaction.post_id]: applyReactionRemoved(prev[reaction.post_id] ?? [], reaction),
                }));
                break;
            }

            default:
                break;
            }
        };

        const unsubscribeEvent = webSocket.onEvent(handleEvent);
        const unsubscribeMissed = webSocket.onMissedEvents(() => {
            void loadNewer();
        });
        const unsubscribeThreadCount = subscribeThreadReplyCount((rootId, replyCount) => {
            setPostsById((prev) => {
                const target = prev[rootId];
                if (!target || target.reply_count === replyCount) {
                    return prev;
                }
                return {
                    ...prev,
                    [rootId]: {
                        ...target,
                        reply_count: replyCount,
                    },
                };
            });
        });

        return () => {
            unsubscribeEvent();
            unsubscribeMissed();
            unsubscribeThreadCount();
        };
    }, [channelId, loadNewer, status, subscribeThreadReplyCount, upsertConfirmedPost, webSocket]);

    const timelineItems = useMemo(() => {
        const combinedPosts: TimelinePost[] = [
            ...Object.values(postsById),
            ...Object.values(pendingPostsById),
        ];
        return buildTimelineItems(combinedPosts);
    }, [postsById, pendingPostsById]);

    return {
        timelineItems,
        postsById,
        reactionsByPostId,
        isLoadingInitial,
        isLoadingOlder,
        hasMoreOlder,
        error,
        paginationError,
        actionError,
        loadInitial,
        loadOlder,
        loadNewer,
        sendMessage,
        retryPendingPost,
        dismissPendingPost,
        toggleReaction,
        clearActionError,
    };
}
