import {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import type {PaginatedPostList, Post, Reaction, WebSocketMessage} from '../api/types';
import {useAuth} from '../auth/AuthContext';
import {parseWebSocketJson} from '../store/channelUtils';
import {
    applyReactionAdded,
    applyReactionRemoved,
    extractPostReactions,
} from '../store/postUtils';
import type {TimelinePost} from '../store/postUtils';
import {useWorkspace} from '../store/WorkspaceContext';

const DEFAULT_THREAD_PAGE_SIZE = 30;

export type PostThreadState = {
    rootPost: Post | null;
    replies: TimelinePost[];
    replyCount: number;
    reactionsByPostId: Record<string, Reaction[]>;
    isLoadingInitial: boolean;
    isRefreshing: boolean;
    isLoadingMore: boolean;
    hasMore: boolean;
    error: string | null;
    paginationError: string | null;
    actionError: string | null;
    loadInitial: () => Promise<void>;
    refresh: () => Promise<void>;
    loadMore: () => Promise<void>;
    sendReply: (message: string) => Promise<void>;
    retryPendingPost: (pendingPostId: string) => Promise<void>;
    dismissPendingPost: (pendingPostId: string) => void;
    toggleReaction: (postId: string, emojiName: string) => Promise<void>;
    clearActionError: () => void;
};

function findLastReply(posts: Post[], rootId: string): Post | null {
    let last: Post | null = null;
    for (const post of posts) {
        if (post.delete_at > 0 || post.id === rootId || post.root_id !== rootId) {
            continue;
        }
        if (!last || post.create_at > last.create_at) {
            last = post;
        }
    }
    return last;
}

function computeConfirmedReplyCount(postsById: Record<string, Post>, rootId: string): number {
    const rootPost = postsById[rootId];
    let loadedReplies = 0;
    for (const post of Object.values(postsById)) {
        if (post.delete_at === 0 && post.root_id === rootId) {
            loadedReplies += 1;
        }
    }
    return Math.max(rootPost?.reply_count ?? 0, loadedReplies);
}

export function usePostThread(channelId: string, rootId: string): PostThreadState {
    const {status, user, client, webSocket} = useAuth();
    const {ensureUsersLoaded, notifyThreadReplyCount} = useWorkspace();

    const [postsById, setPostsById] = useState<Record<string, Post>>({});
    const [pendingPostsById, setPendingPostsById] = useState<Record<string, TimelinePost>>({});
    const [reactionsByPostId, setReactionsByPostId] = useState<Record<string, Reaction[]>>({});
    const [hasMore, setHasMore] = useState(false);
    const [isLoadingInitial, setIsLoadingInitial] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [paginationError, setPaginationError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const postsByIdRef = useRef<Record<string, Post>>({});
    const pendingPostsByIdRef = useRef<Record<string, TimelinePost>>({});
    const reactionsByPostIdRef = useRef<Record<string, Reaction[]>>({});
    const lastReplyCursorRef = useRef<{id: string; createAt: number} | null>(null);
    const hasMoreRef = useRef<boolean>(false);
    const isLoadingMoreRef = useRef<boolean>(false);
    const pendingCounterRef = useRef<number>(0);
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

    const mergeThreadPage = useCallback((postList: PaginatedPostList, mode: 'replace' | 'append') => {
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

        const nextPostsById: Record<string, Post> = mode === 'replace' ? {} : {...postsByIdRef.current};
        for (const post of incomingPosts) {
            nextPostsById[post.id] = post;
        }

        const syncedCount = computeConfirmedReplyCount(nextPostsById, rootId);
        if (nextPostsById[rootId] && nextPostsById[rootId].reply_count < syncedCount) {
            nextPostsById[rootId] = {
                ...nextPostsById[rootId],
                reply_count: syncedCount,
            };
        }

        postsByIdRef.current = nextPostsById;
        setPostsById(nextPostsById);

        if (nextPostsById[rootId]) {
            notifyThreadReplyCount(rootId, syncedCount);
        }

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

        const lastReply = findLastReply(Object.values(nextPostsById), rootId);
        lastReplyCursorRef.current = lastReply
            ? {id: lastReply.id, createAt: lastReply.create_at}
            : null;

        const more = Boolean(postList.has_next);
        hasMoreRef.current = more;
        setHasMore(more);
    }, [ensureUsersLoaded, notifyThreadReplyCount, rootId]);

    const upsertConfirmedPost = useCallback((post: Post) => {
        if (post.delete_at > 0) {
            return;
        }
        if (post.id !== rootId && post.root_id !== rootId) {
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

        const prevPosts = postsByIdRef.current;
        const alreadyExists = Boolean(prevPosts[post.id]);
        const nextPosts: Record<string, Post> = {
            ...prevPosts,
            [post.id]: post,
        };

        if (!alreadyExists && post.root_id === rootId && nextPosts[rootId]) {
            const existingRoot = nextPosts[rootId];
            nextPosts[rootId] = {
                ...existingRoot,
                reply_count: (existingRoot.reply_count ?? 0) + 1,
                last_reply_at: Math.max(existingRoot.last_reply_at ?? 0, post.create_at),
            };
        }

        postsByIdRef.current = nextPosts;
        setPostsById(nextPosts);

        if (nextPosts[rootId]) {
            notifyThreadReplyCount(rootId, computeConfirmedReplyCount(nextPosts, rootId));
        }

        if (post.metadata?.reactions !== undefined) {
            setReactionsByPostId((prev) => ({
                ...prev,
                [post.id]: extractPostReactions(post),
            }));
        }

        if (post.root_id === rootId) {
            const currentCursor = lastReplyCursorRef.current;
            if (!currentCursor || post.create_at >= currentCursor.createAt) {
                lastReplyCursorRef.current = {id: post.id, createAt: post.create_at};
            }
        }

        if (post.user_id) {
            void ensureUsersLoaded([post.user_id]);
        }
    }, [ensureUsersLoaded, notifyThreadReplyCount, rootId]);

    const loadInitial = useCallback(async (resetExisting = false) => {
        if (!rootId || status !== 'authenticated') {
            return;
        }

        if (resetExisting) {
            postsByIdRef.current = {};
            setPostsById({});
            setPendingPostsById({});
            setReactionsByPostId({});
            setHasMore(false);
            setActionError(null);
            lastReplyCursorRef.current = null;
            hasMoreRef.current = false;
            isLoadingMoreRef.current = false;
        }

        setIsLoadingInitial(true);
        setError(null);
        setPaginationError(null);

        try {
            const postList = await client.getPostThread(rootId, {
                perPage: DEFAULT_THREAD_PAGE_SIZE,
                direction: 'down',
            });

            if (!mountedRef.current) {
                return;
            }

            mergeThreadPage(postList, 'replace');
        } catch (err) {
            if (!mountedRef.current) {
                return;
            }
            const message = err instanceof Error ? err.message : 'Unable to load thread.';
            setError(message);
        } finally {
            if (mountedRef.current) {
                setIsLoadingInitial(false);
            }
        }
    }, [client, mergeThreadPage, rootId, status]);

    const refresh = useCallback(async () => {
        if (!rootId || status !== 'authenticated') {
            return;
        }

        setIsRefreshing(true);
        setPaginationError(null);

        try {
            const postList = await client.getPostThread(rootId, {
                perPage: DEFAULT_THREAD_PAGE_SIZE,
                direction: 'down',
            });

            if (!mountedRef.current) {
                return;
            }

            setError(null);
            mergeThreadPage(postList, 'replace');
        } catch (err) {
            if (!mountedRef.current) {
                return;
            }
            const message = err instanceof Error ? err.message : 'Unable to refresh thread.';
            setActionError(message);
        } finally {
            if (mountedRef.current) {
                setIsRefreshing(false);
            }
        }
    }, [client, mergeThreadPage, rootId, status]);

    const loadMore = useCallback(async () => {
        const cursor = lastReplyCursorRef.current;
        if (
            !rootId ||
            status !== 'authenticated' ||
            !hasMoreRef.current ||
            isLoadingMoreRef.current ||
            !cursor
        ) {
            return;
        }

        isLoadingMoreRef.current = true;
        setIsLoadingMore(true);
        setPaginationError(null);

        try {
            const postList = await client.getPostThread(rootId, {
                perPage: DEFAULT_THREAD_PAGE_SIZE,
                fromCreateAt: cursor.createAt,
                fromPost: cursor.id,
                direction: 'down',
            });

            if (!mountedRef.current) {
                return;
            }

            mergeThreadPage(postList, 'append');
        } catch (err) {
            if (!mountedRef.current) {
                return;
            }
            const message = err instanceof Error ? err.message : 'Unable to load more replies.';
            setPaginationError(message);
        } finally {
            isLoadingMoreRef.current = false;
            if (mountedRef.current) {
                setIsLoadingMore(false);
            }
        }
    }, [client, mergeThreadPage, rootId, status]);

    // Reset and load thread when rootId changes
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
    }, [rootId, loadInitial]);

    const submitPendingReply = useCallback(async (pendingPost: TimelinePost) => {
        try {
            const created = await client.createPost({
                channel_id: pendingPost.channel_id,
                message: pendingPost.message,
                root_id: pendingPost.root_id,
                pending_post_id: pendingPost.pending_post_id,
            });

            if (!mountedRef.current) {
                return;
            }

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
            const message = err instanceof Error ? err.message : 'Failed to send reply.';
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

    const sendReply = useCallback(async (rawMessage: string) => {
        const trimmed = rawMessage.trim();
        const targetChannelId = postsByIdRef.current[rootId]?.channel_id || channelId;
        if (!trimmed || !user || !targetChannelId || !rootId) {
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
            channel_id: targetChannelId,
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

        await submitPendingReply(optimisticPost);
    }, [channelId, rootId, submitPendingReply, user]);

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

        await submitPendingReply(retryingPost);
    }, [submitPendingReply]);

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

    // Live WebSocket events for the open thread
    useEffect(() => {
        if (status !== 'authenticated' || !rootId) {
            return;
        }

        const handleEvent = (message: WebSocketMessage) => {
            switch (message.event) {
            case 'posted': {
                const post = parseWebSocketJson<Post>(message.data.post);
                if (!post || (post.root_id !== rootId && post.id !== rootId)) {
                    return;
                }
                upsertConfirmedPost(post);
                break;
            }

            case 'post_edited': {
                const post = parseWebSocketJson<Post>(message.data.post);
                if (!post || (post.id !== rootId && post.root_id !== rootId)) {
                    return;
                }
                setPostsById((prev) => {
                    const existing = prev[post.id];
                    if (!existing) {
                        return prev;
                    }
                    const next = {
                        ...prev,
                        [post.id]: {
                            ...existing,
                            ...post,
                            reply_count: post.reply_count ?? existing.reply_count ?? 0,
                        },
                    };
                    postsByIdRef.current = next;
                    return next;
                });
                break;
            }

            case 'post_deleted': {
                const post = parseWebSocketJson<Post>(message.data.post);
                const postId = post?.id || (typeof message.data.post_id === 'string' ? message.data.post_id : '');
                if (!postId) {
                    return;
                }

                const prevPosts = postsByIdRef.current;
                const existing = prevPosts[postId];
                if (!existing) {
                    return;
                }

                const nextPosts = {...prevPosts};
                delete nextPosts[postId];

                if (existing.root_id === rootId && nextPosts[rootId]) {
                    const rootPost = nextPosts[rootId];
                    const decremented = Math.max(0, (rootPost.reply_count ?? 0) - 1);
                    nextPosts[rootId] = {
                        ...rootPost,
                        reply_count: decremented,
                    };
                    notifyThreadReplyCount(rootId, decremented);
                }

                postsByIdRef.current = nextPosts;
                setPostsById(nextPosts);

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
            void refresh();
        });

        return () => {
            unsubscribeEvent();
            unsubscribeMissed();
        };
    }, [notifyThreadReplyCount, refresh, rootId, status, upsertConfirmedPost, webSocket]);

    const rootPost = postsById[rootId] ?? null;

    const replies = useMemo<TimelinePost[]>(() => {
        const confirmed = Object.values(postsById).filter(
            (post) => post.delete_at === 0 && post.root_id === rootId,
        );
        const pending = Object.values(pendingPostsById);
        return [...confirmed, ...pending].sort((a, b) => {
            if (a.create_at !== b.create_at) {
                return a.create_at - b.create_at;
            }
            return a.id.localeCompare(b.id);
        });
    }, [postsById, pendingPostsById, rootId]);

    const replyCount = useMemo(
        () => computeConfirmedReplyCount(postsById, rootId),
        [postsById, rootId],
    );

    return {
        rootPost,
        replies,
        replyCount,
        reactionsByPostId,
        isLoadingInitial,
        isRefreshing,
        isLoadingMore,
        hasMore,
        error,
        paginationError,
        actionError,
        loadInitial,
        refresh,
        loadMore,
        sendReply,
        retryPendingPost,
        dismissPendingPost,
        toggleReaction,
        clearActionError,
    };
}
