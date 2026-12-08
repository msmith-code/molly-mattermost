import type {Post, Reaction, UserProfile} from '../api/types';

export type PendingPostStatus = 'sending' | 'failed';

export type TimelinePost = Post & {
    pendingStatus?: PendingPostStatus;
    pendingError?: string;
};

export type ReactionSummary = {
    emojiName: string;
    count: number;
    reactedByMe: boolean;
    userIds: string[];
};

export type TimelineItem =
    | {
        type: 'post';
        id: string;
        post: TimelinePost;
    }
    | {
        type: 'day-separator';
        id: string;
        dateKey: string;
        label: string;
        timestamp: number;
    };

export type EmojiOption = {
    name: string;
    glyph: string;
    label: string;
};

export const QUICK_REACTION_EMOJIS: readonly EmojiOption[] = [
    {name: '+1', glyph: '👍', label: 'Thumbs up'},
    {name: 'heart', glyph: '❤️', label: 'Heart'},
    {name: 'tada', glyph: '🎉', label: 'Tada'},
    {name: 'joy', glyph: '😂', label: 'Joy'},
    {name: 'eyes', glyph: '👀', label: 'Eyes'},
    {name: 'rocket', glyph: '🚀', label: 'Rocket'},
    {name: 'fire', glyph: '🔥', label: 'Fire'},
    {name: 'white_check_mark', glyph: '✅', label: 'Check mark'},
    {name: 'clap', glyph: '👏', label: 'Clap'},
    {name: 'thinking', glyph: '🤔', label: 'Thinking'},
    {name: 'pray', glyph: '🙏', label: 'Thanks'},
    {name: '-1', glyph: '👎', label: 'Thumbs down'},
    {name: 'smile', glyph: '😊', label: 'Smile'},
    {name: 'wave', glyph: '👋', label: 'Wave'},
    {name: 'sparkles', glyph: '✨', label: 'Sparkles'},
    {name: '100', glyph: '💯', label: '100'},
];

const EMOJI_GLYPHS: Record<string, string> = {
    '+1': '👍',
    thumbsup: '👍',
    '-1': '👎',
    thumbsdown: '👎',
    heart: '❤️',
    tada: '🎉',
    joy: '😂',
    laughing: '😄',
    eyes: '👀',
    rocket: '🚀',
    fire: '🔥',
    white_check_mark: '✅',
    clap: '👏',
    raised_hands: '🙌',
    thinking: '🤔',
    pray: '🙏',
    smile: '😊',
    wave: '👋',
    sparkles: '✨',
    star: '⭐',
    '100': '💯',
    warning: '⚠️',
    bug: '🐛',
};

const AVATAR_PALETTE = [
    '#1C58D9',
    '#2B7A78',
    '#7C3AED',
    '#C2410C',
    '#0E7490',
    '#BE185D',
    '#3F6212',
    '#4338CA',
];

export function getEmojiGlyph(emojiName: string): string {
    return EMOJI_GLYPHS[emojiName] ?? `:${emojiName}:`;
}

export function getAvatarColor(seed: string): string {
    if (!seed) {
        return AVATAR_PALETTE[0];
    }
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) {
        hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
    }
    const index = Math.abs(hash) % AVATAR_PALETTE.length;
    return AVATAR_PALETTE[index];
}

export function getUserInitials(user?: UserProfile | null): string {
    if (!user) {
        return '?';
    }
    const first = user.first_name.trim();
    const last = user.last_name.trim();
    if (first && last) {
        return `${first[0]}${last[0]}`.toUpperCase();
    }
    const fallback = first || last || user.nickname.trim() || user.username.trim();
    if (!fallback) {
        return '?';
    }
    const parts = fallback.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return fallback.slice(0, 2).toUpperCase();
}

export function getLocalDateKey(timestamp: number): string {
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function formatDaySeparatorLabel(timestamp: number, now = Date.now()): string {
    const targetKey = getLocalDateKey(timestamp);
    const todayKey = getLocalDateKey(now);
    if (targetKey === todayKey) {
        return 'Today';
    }

    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (targetKey === getLocalDateKey(yesterday.getTime())) {
        return 'Yesterday';
    }

    const targetDate = new Date(timestamp);
    const nowDate = new Date(now);
    const sameYear = targetDate.getFullYear() === nowDate.getFullYear();

    return targetDate.toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        ...(sameYear ? {} : {year: 'numeric'}),
    });
}

export function formatPostTime(timestamp: number): string {
    const date = new Date(timestamp);
    return date.toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
    });
}

export function extractPostReactions(post: Post): Reaction[] {
    return Array.isArray(post.metadata?.reactions) ? post.metadata.reactions : [];
}

export function applyReactionAdded(reactions: Reaction[], reaction: Reaction): Reaction[] {
    const exists = reactions.some(
        (item) => item.user_id === reaction.user_id && item.emoji_name === reaction.emoji_name,
    );
    if (exists) {
        return reactions;
    }
    return [...reactions, reaction];
}

export function applyReactionRemoved(
    reactions: Reaction[],
    reaction: Pick<Reaction, 'user_id' | 'emoji_name'>,
): Reaction[] {
    const next = reactions.filter(
        (item) => !(item.user_id === reaction.user_id && item.emoji_name === reaction.emoji_name),
    );
    return next.length === reactions.length ? reactions : next;
}

export function aggregateReactions(
    reactions: Reaction[],
    currentUserId: string,
): ReactionSummary[] {
    if (reactions.length === 0) {
        return [];
    }

    const byEmoji = new Map<string, {userIds: Set<string>; reactedByMe: boolean}>();

    for (const reaction of reactions) {
        if (!reaction.emoji_name || !reaction.user_id) {
            continue;
        }
        let bucket = byEmoji.get(reaction.emoji_name);
        if (!bucket) {
            bucket = {userIds: new Set<string>(), reactedByMe: false};
            byEmoji.set(reaction.emoji_name, bucket);
        }
        bucket.userIds.add(reaction.user_id);
        if (reaction.user_id === currentUserId) {
            bucket.reactedByMe = true;
        }
    }

    const summaries: ReactionSummary[] = [];
    byEmoji.forEach((bucket, emojiName) => {
        summaries.push({
            emojiName,
            count: bucket.userIds.size,
            reactedByMe: bucket.reactedByMe,
            userIds: Array.from(bucket.userIds),
        });
    });

    return summaries;
}

/**
 * Builds items for an inverted FlatList (index 0 = newest post at the bottom).
 * Day separators are placed immediately after the oldest post of each day
 * so they appear above that day's first message when rendered inverted.
 */
export function buildTimelineItems(
    posts: TimelinePost[],
    now = Date.now(),
): TimelineItem[] {
    if (posts.length === 0) {
        return [];
    }

    const sortedNewestFirst = [...posts]
        .filter((post) => post.delete_at === 0)
        .sort((a, b) => {
            if (a.create_at !== b.create_at) {
                return b.create_at - a.create_at;
            }
            return b.id.localeCompare(a.id);
        });

    const items: TimelineItem[] = [];

    for (let i = 0; i < sortedNewestFirst.length; i += 1) {
        const post = sortedNewestFirst[i];
        items.push({
            type: 'post',
            id: post.id,
            post,
        });

        const currentDateKey = getLocalDateKey(post.create_at);
        const olderPost = sortedNewestFirst[i + 1];
        const olderDateKey = olderPost ? getLocalDateKey(olderPost.create_at) : null;

        if (currentDateKey !== olderDateKey) {
            items.push({
                type: 'day-separator',
                id: `day-${currentDateKey}`,
                dateKey: currentDateKey,
                label: formatDaySeparatorLabel(post.create_at, now),
                timestamp: post.create_at,
            });
        }
    }

    return items;
}
