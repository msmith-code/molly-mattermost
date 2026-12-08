import type {Channel, ChannelMembership, ChannelType, UserProfile} from '../api/types';

export type ChannelCategory = 'public' | 'private' | 'direct';

export type ChannelUnreadInfo = {
    unreadCount: number;
    mentionCount: number;
    hasUnread: boolean;
};

export type ChannelListItemModel = {
    channel: Channel;
    membership?: ChannelMembership;
    displayName: string;
    unread: ChannelUnreadInfo;
    category: ChannelCategory;
};

export type ChannelSection = {
    key: ChannelCategory;
    title: string;
    data: ChannelListItemModel[];
};

export function getChannelUnreadInfo(
    channel: Channel,
    membership?: ChannelMembership,
): ChannelUnreadInfo {
    const totalMsgCount = channel.total_msg_count ?? 0;
    const memberMsgCount = membership?.msg_count ?? totalMsgCount;
    const unreadCount = Math.max(0, totalMsgCount - memberMsgCount);
    const mentionCount = Math.max(0, membership?.mention_count ?? 0);

    return {
        unreadCount,
        mentionCount,
        hasUnread: unreadCount > 0 || mentionCount > 0,
    };
}

export function getDirectChannelOtherUserId(
    channelName: string,
    currentUserId: string,
): string | null {
    const parts = channelName.split('__');
    if (parts.length !== 2) {
        return null;
    }
    const [firstId, secondId] = parts;
    if (!firstId || !secondId) {
        return null;
    }
    if (firstId === currentUserId && secondId === currentUserId) {
        return currentUserId;
    }
    if (firstId === currentUserId) {
        return secondId;
    }
    if (secondId === currentUserId) {
        return firstId;
    }
    return firstId;
}

export function formatUserDisplayName(user: UserProfile): string {
    const fullName = `${user.first_name} ${user.last_name}`.trim();
    if (fullName) {
        return fullName;
    }
    if (user.nickname.trim()) {
        return user.nickname.trim();
    }
    return user.username;
}

export function getChannelDisplayName(
    channel: Channel,
    currentUser: UserProfile | null,
    usersById: Record<string, UserProfile>,
): string {
    const channelType: ChannelType = channel.type;
    switch (channelType) {
    case 'O':
    case 'P':
        return channel.display_name || channel.name;
    case 'D': {
        const currentUserId = currentUser?.id ?? '';
        const otherUserId = getDirectChannelOtherUserId(channel.name, currentUserId);
        if (otherUserId && otherUserId === currentUserId && currentUser) {
            return `${formatUserDisplayName(currentUser)} (you)`;
        }
        if (otherUserId && usersById[otherUserId]) {
            return formatUserDisplayName(usersById[otherUserId]);
        }
        return channel.display_name || 'Direct Message';
    }
    case 'G': {
        if (!channel.display_name) {
            return 'Group Message';
        }
        if (!currentUser?.username) {
            return channel.display_name;
        }
        const names = channel.display_name
            .split(',')
            .map((part) => part.trim())
            .filter((part) => part.length > 0 && part !== currentUser.username);
        return names.length > 0 ? names.join(', ') : channel.display_name;
    }
    default: {
        const exhaustive: never = channelType;
        throw new Error(`Unhandled channel type: ${exhaustive}`);
    }
    }
}

export function getChannelCategory(channelType: ChannelType): ChannelCategory {
    switch (channelType) {
    case 'O':
        return 'public';
    case 'P':
        return 'private';
    case 'D':
    case 'G':
        return 'direct';
    default: {
        const exhaustive: never = channelType;
        throw new Error(`Unhandled channel type: ${exhaustive}`);
    }
    }
}

export function getTeamInitials(displayName: string, name: string): string {
    const source = displayName.trim() || name.trim();
    if (!source) {
        return 'TM';
    }
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
}

export function parseWebSocketJson<T>(value: unknown): T | null {
    if (value === null || value === undefined) {
        return null;
    }
    if (typeof value === 'string') {
        try {
            return JSON.parse(value) as T;
        } catch {
            return null;
        }
    }
    if (typeof value === 'object') {
        return value as T;
    }
    return null;
}

function compareStandardChannels(a: ChannelListItemModel, b: ChannelListItemModel): number {
    if (a.unread.hasUnread !== b.unread.hasUnread) {
        return a.unread.hasUnread ? -1 : 1;
    }
    if (a.unread.hasUnread && b.unread.hasUnread && a.channel.last_post_at !== b.channel.last_post_at) {
        return b.channel.last_post_at - a.channel.last_post_at;
    }
    return a.displayName.localeCompare(b.displayName, undefined, {sensitivity: 'base'});
}

function compareDirectChannels(a: ChannelListItemModel, b: ChannelListItemModel): number {
    if (a.unread.hasUnread !== b.unread.hasUnread) {
        return a.unread.hasUnread ? -1 : 1;
    }
    if (a.channel.last_post_at !== b.channel.last_post_at) {
        return b.channel.last_post_at - a.channel.last_post_at;
    }
    return a.displayName.localeCompare(b.displayName, undefined, {sensitivity: 'base'});
}

export function buildChannelSections(
    channels: Channel[],
    membershipsByChannel: Record<string, ChannelMembership>,
    currentUser: UserProfile | null,
    usersById: Record<string, UserProfile>,
    filterQuery = '',
): ChannelSection[] {
    const normalizedQuery = filterQuery.trim().toLowerCase();

    const buckets: Record<ChannelCategory, ChannelListItemModel[]> = {
        public: [],
        private: [],
        direct: [],
    };

    for (const channel of channels) {
        if (channel.delete_at > 0) {
            continue;
        }

        const displayName = getChannelDisplayName(channel, currentUser, usersById);
        if (normalizedQuery) {
            const matchesDisplay = displayName.toLowerCase().includes(normalizedQuery);
            const matchesName = channel.name.toLowerCase().includes(normalizedQuery);
            if (!matchesDisplay && !matchesName) {
                continue;
            }
        }

        const membership = membershipsByChannel[channel.id];
        const unread = getChannelUnreadInfo(channel, membership);
        const category = getChannelCategory(channel.type);

        buckets[category].push({
            channel,
            membership,
            displayName,
            unread,
            category,
        });
    }

    buckets.public.sort(compareStandardChannels);
    buckets.private.sort(compareStandardChannels);
    buckets.direct.sort(compareDirectChannels);

    const sections: ChannelSection[] = [];
    if (buckets.public.length > 0) {
        sections.push({
            key: 'public',
            title: 'Public Channels',
            data: buckets.public,
        });
    }
    if (buckets.private.length > 0) {
        sections.push({
            key: 'private',
            title: 'Private Channels',
            data: buckets.private,
        });
    }
    if (buckets.direct.length > 0) {
        sections.push({
            key: 'direct',
            title: 'Direct Messages',
            data: buckets.direct,
        });
    }

    return sections;
}
