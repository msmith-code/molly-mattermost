import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import type {
    Channel,
    ChannelMembership,
    Post,
    Team,
    TeamUnread,
    UserProfile,
    WebSocketMessage,
} from '../api/types';
import {useAuth} from '../auth/AuthContext';
import {defaultActiveTeamStorage} from './activeTeamStorage';
import type {ActiveTeamStorage} from './activeTeamStorage';
import {
    getChannelUnreadInfo,
    getDirectChannelOtherUserId,
    parseWebSocketJson,
} from './channelUtils';

export type WorkspaceContextValue = {
    teams: Team[];
    teamUnreadsByTeam: Record<string, TeamUnread>;
    activeTeamId: string | null;
    activeTeam: Team | null;
    activeTeamChannels: Channel[];
    channelsById: Record<string, Channel>;
    membershipsByChannel: Record<string, ChannelMembership>;
    usersById: Record<string, UserProfile>;
    activeChannelId: string | null;
    otherTeamsHasUnread: boolean;
    activeTeamMentionCount: number;
    isLoadingTeams: boolean;
    isLoadingChannels: boolean;
    isRefreshing: boolean;
    error: string | null;
    selectTeam: (teamId: string) => Promise<void>;
    refresh: () => Promise<void>;
    markChannelViewed: (channelId: string) => Promise<void>;
    setActiveChannelId: (channelId: string | null) => void;
    ensureUsersLoaded: (userIds: string[]) => Promise<void>;
    notifyThreadReplyCount: (rootId: string, replyCount: number) => void;
    subscribeThreadReplyCount: (listener: (rootId: string, replyCount: number) => void) => () => void;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export type WorkspaceProviderProps = {
    children: React.ReactNode;
    teamStorage?: ActiveTeamStorage;
};

function mergeChannelsForTeam(
    prevChannelsById: Record<string, Channel>,
    prevIdsByTeam: Record<string, string[]>,
    teamId: string,
    incoming: Channel[],
): {
    channelsById: Record<string, Channel>;
    channelIdsByTeam: Record<string, string[]>;
} {
    const nextChannelsById: Record<string, Channel> = {...prevChannelsById};
    const teamChannelIds: string[] = [];

    for (const channel of incoming) {
        if (channel.delete_at > 0) {
            continue;
        }
        nextChannelsById[channel.id] = channel;
        teamChannelIds.push(channel.id);
    }

    return {
        channelsById: nextChannelsById,
        channelIdsByTeam: {
            ...prevIdsByTeam,
            [teamId]: teamChannelIds,
        },
    };
}

export function WorkspaceProvider({
    children,
    teamStorage = defaultActiveTeamStorage,
}: WorkspaceProviderProps): React.JSX.Element {
    const {status, user, client, webSocket} = useAuth();

    const [teams, setTeams] = useState<Team[]>([]);
    const [teamUnreadsByTeam, setTeamUnreadsByTeam] = useState<Record<string, TeamUnread>>({});
    const [activeTeamId, setActiveTeamId] = useState<string | null>(null);
    const [channelsById, setChannelsById] = useState<Record<string, Channel>>({});
    const [channelIdsByTeam, setChannelIdsByTeam] = useState<Record<string, string[]>>({});
    const [membershipsByChannel, setMembershipsByChannel] = useState<Record<string, ChannelMembership>>({});
    const [usersById, setUsersById] = useState<Record<string, UserProfile>>({});
    const [activeChannelId, setActiveChannelIdState] = useState<string | null>(null);

    const [isLoadingTeams, setIsLoadingTeams] = useState(false);
    const [isLoadingChannels, setIsLoadingChannels] = useState(false);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const activeTeamIdRef = useRef<string | null>(null);
    const activeChannelIdRef = useRef<string | null>(null);
    const prevViewedChannelIdRef = useRef<string>('');
    const usersByIdRef = useRef<Record<string, UserProfile>>({});
    const inFlightUserIdsRef = useRef<Set<string>>(new Set());
    const channelsByIdRef = useRef<Record<string, Channel>>({});
    const threadReplyCountListenersRef = useRef<Set<(rootId: string, replyCount: number) => void>>(new Set());
    const mountedRef = useRef(true);

    useEffect(() => {
        activeTeamIdRef.current = activeTeamId;
    }, [activeTeamId]);

    useEffect(() => {
        activeChannelIdRef.current = activeChannelId;
    }, [activeChannelId]);

    useEffect(() => {
        usersByIdRef.current = usersById;
    }, [usersById]);

    useEffect(() => {
        channelsByIdRef.current = channelsById;
    }, [channelsById]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const ensureUsersLoaded = useCallback(async (userIds: string[]) => {
        const missingIds = new Set<string>();
        for (const id of userIds) {
            if (
                id &&
                id !== user?.id &&
                !usersByIdRef.current[id] &&
                !inFlightUserIdsRef.current.has(id)
            ) {
                missingIds.add(id);
            }
        }

        if (missingIds.size === 0) {
            return;
        }

        const idsToFetch = Array.from(missingIds);
        for (const id of idsToFetch) {
            inFlightUserIdsRef.current.add(id);
        }

        try {
            const profiles = await client.getUsersByIds(idsToFetch);
            if (!mountedRef.current) {
                return;
            }
            setUsersById((prev) => {
                const next = {...prev};
                for (const profile of profiles) {
                    next[profile.id] = profile;
                }
                return next;
            });
        } catch {
            // Keep graceful fallback display names if user lookup fails.
        } finally {
            for (const id of idsToFetch) {
                inFlightUserIdsRef.current.delete(id);
            }
        }
    }, [client, user?.id]);

    const resolveDirectMessageUsers = useCallback(async (channels: Channel[]) => {
        const currentUserId = user?.id ?? '';
        const candidateIds: string[] = [];

        for (const channel of channels) {
            if (channel.type !== 'D') {
                continue;
            }
            const otherUserId = getDirectChannelOtherUserId(channel.name, currentUserId);
            if (otherUserId && otherUserId !== currentUserId) {
                candidateIds.push(otherUserId);
            }
        }

        await ensureUsersLoaded(candidateIds);
    }, [ensureUsersLoaded, user?.id]);

    const loadChannelsForTeam = useCallback(async (teamId: string, showSpinner = true) => {
        if (showSpinner) {
            setIsLoadingChannels(true);
        }

        try {
            const [channels, memberships] = await Promise.all([
                client.getMyChannels(teamId),
                client.getMyChannelMembers(teamId),
            ]);

            if (!mountedRef.current) {
                return;
            }

            setChannelsById((prevChannels) => {
                const merged = mergeChannelsForTeam(prevChannels, {}, teamId, channels);
                return merged.channelsById;
            });
            setChannelIdsByTeam((prevIds) => ({
                ...prevIds,
                [teamId]: channels.filter((c) => c.delete_at === 0).map((c) => c.id),
            }));
            setMembershipsByChannel((prevMemberships) => {
                const next = {...prevMemberships};
                for (const membership of memberships) {
                    next[membership.channel_id] = membership;
                }
                return next;
            });
            setError(null);

            void resolveDirectMessageUsers(channels);
        } catch (err) {
            if (!mountedRef.current) {
                return;
            }
            const message = err instanceof Error ? err.message : 'Unable to load channels.';
            setError(message);
        } finally {
            if (mountedRef.current && showSpinner) {
                setIsLoadingChannels(false);
            }
        }
    }, [client, resolveDirectMessageUsers]);

    const loadTeams = useCallback(async (showSpinner = true) => {
        if (showSpinner) {
            setIsLoadingTeams(true);
        }

        try {
            const [fetchedTeams, teamUnreads, persistedTeamId] = await Promise.all([
                client.getMyTeams(),
                client.getMyTeamsUnread().catch(() => [] as TeamUnread[]),
                teamStorage.loadActiveTeamId(),
            ]);

            if (!mountedRef.current) {
                return;
            }

            const activeTeams = fetchedTeams.filter((t) => t.delete_at === 0);
            setTeams(activeTeams);

            const unreadMap: Record<string, TeamUnread> = {};
            for (const item of teamUnreads) {
                unreadMap[item.team_id] = item;
            }
            setTeamUnreadsByTeam(unreadMap);

            const preferredTeamId = activeTeamIdRef.current ?? persistedTeamId;
            const resolvedTeam = activeTeams.find((t) => t.id === preferredTeamId) ?? activeTeams[0] ?? null;
            const nextTeamId = resolvedTeam?.id ?? null;

            setActiveTeamId(nextTeamId);
            activeTeamIdRef.current = nextTeamId;

            if (nextTeamId) {
                if (nextTeamId !== persistedTeamId) {
                    void teamStorage.saveActiveTeamId(nextTeamId);
                }
                await loadChannelsForTeam(nextTeamId, showSpinner);
            } else {
                setError(null);
            }
        } catch (err) {
            if (!mountedRef.current) {
                return;
            }
            const message = err instanceof Error ? err.message : 'Unable to load teams.';
            setError(message);
        } finally {
            if (mountedRef.current && showSpinner) {
                setIsLoadingTeams(false);
            }
        }
    }, [client, loadChannelsForTeam, teamStorage]);

    // Bootstrap teams and channels when authenticated; reset on logout.
    useEffect(() => {
        if (status !== 'authenticated' || !user) {
            if (status === 'unauthenticated') {
                void teamStorage.clearActiveTeamId();
            }
            return;
        }

        let cancelled = false;
        const bootstrap = async () => {
            if (!cancelled) {
                await loadTeams(true);
            }
        };
        void bootstrap();

        return () => {
            cancelled = true;
        };
    }, [status, user, loadTeams, teamStorage]);

    const selectTeam = useCallback(async (teamId: string) => {
        if (!teamId) {
            return;
        }
        setActiveTeamId(teamId);
        activeTeamIdRef.current = teamId;
        await teamStorage.saveActiveTeamId(teamId);
        await loadChannelsForTeam(teamId, true);
    }, [loadChannelsForTeam, teamStorage]);

    const refresh = useCallback(async () => {
        if (status !== 'authenticated') {
            return;
        }
        setIsRefreshing(true);
        try {
            await loadTeams(false);
        } finally {
            if (mountedRef.current) {
                setIsRefreshing(false);
            }
        }
    }, [loadTeams, status]);

    const applyChannelViewedLocally = useCallback((channelId: string) => {
        const channel = channelsByIdRef.current[channelId];
        setMembershipsByChannel((prev) => {
            const existing = prev[channelId];
            if (!existing && !channel) {
                return prev;
            }
            const totalMsgCount = channel?.total_msg_count ?? existing?.msg_count ?? 0;
            const now = Date.now();
            return {
                ...prev,
                [channelId]: {
                    channel_id: channelId,
                    user_id: existing?.user_id ?? user?.id ?? '',
                    roles: existing?.roles ?? 'channel_user',
                    last_viewed_at: now,
                    msg_count: Math.max(existing?.msg_count ?? 0, totalMsgCount),
                    mention_count: 0,
                    last_update_at: now,
                },
            };
        });
    }, [user?.id]);

    const markChannelViewed = useCallback(async (channelId: string) => {
        if (!channelId) {
            return;
        }

        const prevChannelId = prevViewedChannelIdRef.current;
        prevViewedChannelIdRef.current = channelId;
        applyChannelViewedLocally(channelId);

        try {
            await client.viewChannel(channelId, prevChannelId === channelId ? '' : prevChannelId);
        } catch {
            // Keep optimistic viewed state; next refresh or WS event will reconcile.
        }
    }, [applyChannelViewedLocally, client]);

    const setActiveChannelId = useCallback((channelId: string | null) => {
        setActiveChannelIdState(channelId);
        activeChannelIdRef.current = channelId;
    }, []);

    const notifyThreadReplyCount = useCallback((rootId: string, replyCount: number) => {
        if (!rootId) {
            return;
        }
        threadReplyCountListenersRef.current.forEach((listener) => {
            listener(rootId, Math.max(0, replyCount));
        });
    }, []);

    const subscribeThreadReplyCount = useCallback(
        (listener: (rootId: string, replyCount: number) => void) => {
            threadReplyCountListenersRef.current.add(listener);
            return () => {
                threadReplyCountListenersRef.current.delete(listener);
            };
        },
        [],
    );

    // Wire real-time WebSocket event stream
    useEffect(() => {
        if (status !== 'authenticated' || !user) {
            return;
        }

        const currentUserId = user.id;

        const handleEvent = (message: WebSocketMessage) => {
            switch (message.event) {
            case 'posted': {
                const post = parseWebSocketJson<Post>(message.data.post);
                if (!post) {
                    return;
                }
                const channelId = post.channel_id || message.broadcast.channel_id || '';
                if (!channelId) {
                    return;
                }

                const mentions = parseWebSocketJson<string[]>(message.data.mentions) ?? [];
                const isOwnPost = post.user_id === currentUserId;
                const isActiveChannel = activeChannelIdRef.current === channelId;
                const isMentioned = !isOwnPost && mentions.includes(currentUserId);
                const existingChannel = channelsByIdRef.current[channelId];

                if (existingChannel) {
                    const nextTotal = (existingChannel.total_msg_count ?? 0) + 1;
                    const nextLastPostAt = Math.max(existingChannel.last_post_at || 0, post.create_at || Date.now());

                    setChannelsById((prev) => {
                        const target = prev[channelId];
                        if (!target) {
                            return prev;
                        }
                        return {
                            ...prev,
                            [channelId]: {
                                ...target,
                                total_msg_count: nextTotal,
                                last_post_at: nextLastPostAt,
                            },
                        };
                    });

                    setMembershipsByChannel((prev) => {
                        const membership = prev[channelId];
                        if (!membership) {
                            return prev;
                        }
                        if (isOwnPost || isActiveChannel) {
                            return {
                                ...prev,
                                [channelId]: {
                                    ...membership,
                                    msg_count: nextTotal,
                                    mention_count: isActiveChannel ? 0 : membership.mention_count,
                                    last_viewed_at: post.create_at || Date.now(),
                                    last_update_at: post.create_at || Date.now(),
                                },
                            };
                        }
                        if (isMentioned) {
                            return {
                                ...prev,
                                [channelId]: {
                                    ...membership,
                                    mention_count: (membership.mention_count ?? 0) + 1,
                                    last_update_at: post.create_at || Date.now(),
                                },
                            };
                        }
                        return prev;
                    });

                    if (isActiveChannel && !isOwnPost) {
                        void client.viewChannel(channelId);
                    }
                } else {
                    const eventTeamId = typeof message.data.team_id === 'string'
                        ? message.data.team_id
                        : message.broadcast.team_id ?? '';
                    const channelType = typeof message.data.channel_type === 'string'
                        ? message.data.channel_type
                        : '';
                    if (
                        activeTeamIdRef.current &&
                        (eventTeamId === activeTeamIdRef.current || channelType === 'D' || channelType === 'G')
                    ) {
                        void loadChannelsForTeam(activeTeamIdRef.current, false);
                    }
                }

                // Track unread counts for non-active teams so team switcher badge stays live
                const teamId = (typeof message.data.team_id === 'string' ? message.data.team_id : '')
                    || message.broadcast.team_id
                    || existingChannel?.team_id
                    || '';
                if (teamId && teamId !== activeTeamIdRef.current && !isOwnPost) {
                    setTeamUnreadsByTeam((prev) => {
                        const current = prev[teamId] ?? {
                            team_id: teamId,
                            msg_count: 0,
                            mention_count: 0,
                        };
                        return {
                            ...prev,
                            [teamId]: {
                                ...current,
                                msg_count: current.msg_count + 1,
                                mention_count: current.mention_count + (isMentioned ? 1 : 0),
                            },
                        };
                    });
                }
                break;
            }

            case 'channel_viewed': {
                const channelId = (typeof message.data.channel_id === 'string' ? message.data.channel_id : '')
                    || message.broadcast.channel_id
                    || '';
                if (channelId) {
                    applyChannelViewedLocally(channelId);
                }
                break;
            }

            case 'channel_created': {
                const incomingChannel = parseWebSocketJson<Channel>(message.data.channel);
                const eventTeamId = (typeof message.data.team_id === 'string' ? message.data.team_id : '')
                    || incomingChannel?.team_id
                    || message.broadcast.team_id
                    || '';

                if (incomingChannel && incomingChannel.id) {
                    setChannelsById((prev) => ({
                        ...prev,
                        [incomingChannel.id]: incomingChannel,
                    }));
                    if (eventTeamId) {
                        setChannelIdsByTeam((prev) => {
                            const existingIds = prev[eventTeamId] ?? [];
                            if (existingIds.includes(incomingChannel.id)) {
                                return prev;
                            }
                            return {
                                ...prev,
                                [eventTeamId]: [...existingIds, incomingChannel.id],
                            };
                        });
                    }
                    if (incomingChannel.type === 'D') {
                        void resolveDirectMessageUsers([incomingChannel]);
                    }
                } else if (activeTeamIdRef.current && (!eventTeamId || eventTeamId === activeTeamIdRef.current)) {
                    void loadChannelsForTeam(activeTeamIdRef.current, false);
                }
                break;
            }

            case 'channel_updated': {
                const updatedChannel = parseWebSocketJson<Channel>(message.data.channel);
                if (!updatedChannel || !updatedChannel.id) {
                    return;
                }
                setChannelsById((prev) => {
                    const existing = prev[updatedChannel.id];
                    return {
                        ...prev,
                        [updatedChannel.id]: {
                            ...existing,
                            ...updatedChannel,
                            total_msg_count: updatedChannel.total_msg_count ?? existing?.total_msg_count,
                        },
                    };
                });
                break;
            }

            case 'channel_deleted': {
                const channelId = (typeof message.data.channel_id === 'string' ? message.data.channel_id : '')
                    || message.broadcast.channel_id
                    || '';
                if (!channelId) {
                    return;
                }
                setChannelsById((prev) => {
                    if (!prev[channelId]) {
                        return prev;
                    }
                    const next = {...prev};
                    delete next[channelId];
                    return next;
                });
                setChannelIdsByTeam((prev) => {
                    const next: Record<string, string[]> = {};
                    for (const [teamId, ids] of Object.entries(prev)) {
                        next[teamId] = ids.filter((id) => id !== channelId);
                    }
                    return next;
                });
                setMembershipsByChannel((prev) => {
                    if (!prev[channelId]) {
                        return prev;
                    }
                    const next = {...prev};
                    delete next[channelId];
                    return next;
                });
                break;
            }

            case 'direct_added':
            case 'group_added': {
                if (activeTeamIdRef.current) {
                    void loadChannelsForTeam(activeTeamIdRef.current, false);
                }
                break;
            }

            case 'user_added': {
                const addedUserId = typeof message.data.user_id === 'string'
                    ? message.data.user_id
                    : message.broadcast.user_id ?? '';
                const eventTeamId = typeof message.data.team_id === 'string'
                    ? message.data.team_id
                    : message.broadcast.team_id ?? '';
                if (
                    addedUserId === currentUserId &&
                    activeTeamIdRef.current &&
                    (!eventTeamId || eventTeamId === activeTeamIdRef.current)
                ) {
                    void loadChannelsForTeam(activeTeamIdRef.current, false);
                }
                break;
            }

            case 'user_removed': {
                const removedUserId = typeof message.data.user_id === 'string'
                    ? message.data.user_id
                    : message.broadcast.user_id ?? '';
                const channelId = (typeof message.data.channel_id === 'string' ? message.data.channel_id : '')
                    || message.broadcast.channel_id
                    || '';
                if (removedUserId === currentUserId && channelId) {
                    setChannelsById((prev) => {
                        if (!prev[channelId]) {
                            return prev;
                        }
                        const next = {...prev};
                        delete next[channelId];
                        return next;
                    });
                    setChannelIdsByTeam((prev) => {
                        const next: Record<string, string[]> = {};
                        for (const [teamId, ids] of Object.entries(prev)) {
                            next[teamId] = ids.filter((id) => id !== channelId);
                        }
                        return next;
                    });
                }
                break;
            }

            case 'update_team': {
                const updatedTeam = parseWebSocketJson<Team>(message.data.team);
                if (!updatedTeam || !updatedTeam.id) {
                    return;
                }
                setTeams((prev) => prev.map((t) => (t.id === updatedTeam.id ? updatedTeam : t)));
                break;
            }

            case 'leave_team': {
                const leftUserId = typeof message.data.user_id === 'string' ? message.data.user_id : '';
                const leftTeamId = typeof message.data.team_id === 'string' ? message.data.team_id : '';
                if (leftUserId === currentUserId && leftTeamId) {
                    setTeams((prev) => {
                        const remaining = prev.filter((t) => t.id !== leftTeamId);
                        if (activeTeamIdRef.current === leftTeamId) {
                            const fallbackTeamId = remaining[0]?.id ?? null;
                            setActiveTeamId(fallbackTeamId);
                            activeTeamIdRef.current = fallbackTeamId;
                            if (fallbackTeamId) {
                                void teamStorage.saveActiveTeamId(fallbackTeamId);
                                void loadChannelsForTeam(fallbackTeamId, false);
                            } else {
                                void teamStorage.clearActiveTeamId();
                            }
                        }
                        return remaining;
                    });
                }
                break;
            }

            case 'added_to_team': {
                void loadTeams(false);
                break;
            }

            default:
                break;
            }
        };

        const unsubscribeEvent = webSocket.onEvent(handleEvent);
        const unsubscribeMissed = webSocket.onMissedEvents(() => {
            void loadTeams(false);
        });

        return () => {
            unsubscribeEvent();
            unsubscribeMissed();
        };
    }, [
        applyChannelViewedLocally,
        client,
        loadChannelsForTeam,
        loadTeams,
        resolveDirectMessageUsers,
        status,
        teamStorage,
        user,
        webSocket,
    ]);

    const activeTeam = useMemo(
        () => teams.find((t) => t.id === activeTeamId) ?? null,
        [teams, activeTeamId],
    );

    const activeTeamChannels = useMemo(() => {
        if (!activeTeamId) {
            return [];
        }
        const ids = channelIdsByTeam[activeTeamId] ?? [];
        const list: Channel[] = [];
        for (const id of ids) {
            const channel = channelsById[id];
            if (channel && channel.delete_at === 0) {
                list.push(channel);
            }
        }
        return list;
    }, [activeTeamId, channelIdsByTeam, channelsById]);

    const otherTeamsHasUnread = useMemo(() => {
        return teams.some((team) => {
            if (team.id === activeTeamId) {
                return false;
            }
            const unread = teamUnreadsByTeam[team.id];
            return Boolean(unread && (unread.msg_count > 0 || unread.mention_count > 0));
        });
    }, [teams, activeTeamId, teamUnreadsByTeam]);

    const activeTeamMentionCount = useMemo(() => {
        let total = 0;
        for (const channel of activeTeamChannels) {
            const info = getChannelUnreadInfo(channel, membershipsByChannel[channel.id]);
            total += info.mentionCount;
        }
        return total;
    }, [activeTeamChannels, membershipsByChannel]);

    const usersByIdWithCurrentUser = useMemo<Record<string, UserProfile>>(() => {
        if (!user) {
            return usersById;
        }
        return usersById[user.id] === user ? usersById : {...usersById, [user.id]: user};
    }, [user, usersById]);

    const value = useMemo<WorkspaceContextValue>(() => ({
        teams,
        teamUnreadsByTeam,
        activeTeamId,
        activeTeam,
        activeTeamChannels,
        channelsById,
        membershipsByChannel,
        usersById: usersByIdWithCurrentUser,
        activeChannelId,
        otherTeamsHasUnread,
        activeTeamMentionCount,
        isLoadingTeams,
        isLoadingChannels,
        isRefreshing,
        error,
        selectTeam,
        refresh,
        markChannelViewed,
        setActiveChannelId,
        ensureUsersLoaded,
        notifyThreadReplyCount,
        subscribeThreadReplyCount,
    }), [
        teams,
        teamUnreadsByTeam,
        activeTeamId,
        activeTeam,
        activeTeamChannels,
        channelsById,
        membershipsByChannel,
        usersByIdWithCurrentUser,
        activeChannelId,
        otherTeamsHasUnread,
        activeTeamMentionCount,
        isLoadingTeams,
        isLoadingChannels,
        isRefreshing,
        error,
        selectTeam,
        refresh,
        markChannelViewed,
        setActiveChannelId,
        ensureUsersLoaded,
        notifyThreadReplyCount,
        subscribeThreadReplyCount,
    ]);

    return (
        <WorkspaceContext.Provider value={value}>
            {children}
        </WorkspaceContext.Provider>
    );
}

export function useWorkspace(): WorkspaceContextValue {
    const context = useContext(WorkspaceContext);
    if (!context) {
        throw new Error('useWorkspace must be used within a WorkspaceProvider.');
    }
    return context;
}
