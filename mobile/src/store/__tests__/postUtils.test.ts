import type {Post, Reaction, UserProfile} from '../../api/types';
import {
    aggregateReactions,
    applyReactionAdded,
    applyReactionRemoved,
    buildTimelineItems,
    formatDaySeparatorLabel,
    getAvatarColor,
    getEmojiGlyph,
    getLocalDateKey,
    getUserInitials,
} from '../postUtils';

function makePost(overrides: Partial<Post> & {id: string; create_at: number}): Post {
    return {
        update_at: overrides.create_at,
        edit_at: 0,
        delete_at: 0,
        is_pinned: false,
        user_id: 'user-1',
        channel_id: 'ch-1',
        root_id: '',
        message: `Message ${overrides.id}`,
        type: '',
        props: {},
        hashtags: '',
        reply_count: 0,
        ...overrides,
    };
}

describe('postUtils', () => {
    it('builds inverted timeline items newest-first with day separators after each day oldest post', () => {
        const day1Morning = new Date(2026, 11, 6, 9, 0, 0).getTime();
        const day1Evening = new Date(2026, 11, 6, 18, 30, 0).getTime();
        const day2Morning = new Date(2026, 11, 7, 10, 15, 0).getTime();
        const day3Noon = new Date(2026, 11, 8, 12, 0, 0).getTime();

        const posts = [
            makePost({id: 'p1', create_at: day1Morning}),
            makePost({id: 'p2', create_at: day1Evening}),
            makePost({id: 'p3', create_at: day2Morning}),
            makePost({id: 'p4', create_at: day3Noon}),
            makePost({id: 'p-deleted', create_at: day3Noon + 1000, delete_at: day3Noon + 2000}),
        ];

        const items = buildTimelineItems(posts, day3Noon);

        expect(items.map((item) => (item.type === 'post' ? item.post.id : item.label))).toEqual([
            'p4',
            'Today',
            'p3',
            'Yesterday',
            'p2',
            'p1',
            formatDaySeparatorLabel(day1Morning, day3Noon),
        ]);
    });

    it('formats day separator labels for today, yesterday, and earlier dates', () => {
        const now = new Date(2026, 11, 8, 15, 0, 0).getTime();
        const today = new Date(2026, 11, 8, 8, 0, 0).getTime();
        const yesterday = new Date(2026, 11, 7, 20, 0, 0).getTime();
        const older = new Date(2025, 5, 10, 12, 0, 0).getTime();

        expect(formatDaySeparatorLabel(today, now)).toBe('Today');
        expect(formatDaySeparatorLabel(yesterday, now)).toBe('Yesterday');
        expect(formatDaySeparatorLabel(older, now)).toContain('2025');
        expect(getLocalDateKey(today)).toBe('2026-12-08');
    });

    it('aggregates, adds idempotently, and removes reactions', () => {
        const r1: Reaction = {user_id: 'u1', post_id: 'p1', emoji_name: '+1', create_at: 10};
        const r2: Reaction = {user_id: 'u2', post_id: 'p1', emoji_name: '+1', create_at: 20};
        const r3: Reaction = {user_id: 'u2', post_id: 'p1', emoji_name: 'rocket', create_at: 30};

        let list = applyReactionAdded([], r1);
        list = applyReactionAdded(list, r1); // duplicate ignored
        list = applyReactionAdded(list, r2);
        list = applyReactionAdded(list, r3);

        expect(list).toHaveLength(3);

        const summary = aggregateReactions(list, 'u1');
        expect(summary).toEqual([
            {emojiName: '+1', count: 2, reactedByMe: true, userIds: ['u1', 'u2']},
            {emojiName: 'rocket', count: 1, reactedByMe: false, userIds: ['u2']},
        ]);

        const afterRemove = applyReactionRemoved(list, {user_id: 'u1', emoji_name: '+1'});
        expect(aggregateReactions(afterRemove, 'u1')).toEqual([
            {emojiName: '+1', count: 1, reactedByMe: false, userIds: ['u2']},
            {emojiName: 'rocket', count: 1, reactedByMe: false, userIds: ['u2']},
        ]);
    });

    it('resolves emoji glyphs, user initials, and deterministic avatar colors', () => {
        expect(getEmojiGlyph('+1')).toBe('👍');
        expect(getEmojiGlyph('rocket')).toBe('🚀');
        expect(getEmojiGlyph('custom_parrot')).toBe(':custom_parrot:');

        const fullUser: UserProfile = {
            id: 'u1',
            create_at: 1,
            update_at: 1,
            delete_at: 0,
            username: 'asmith',
            email: 'a@example.com',
            nickname: '',
            first_name: 'Alice',
            last_name: 'Smith',
            position: '',
            roles: 'system_user',
            locale: 'en',
        };
        expect(getUserInitials(fullUser)).toBe('AS');
        expect(getUserInitials({...fullUser, first_name: '', last_name: '', username: 'bob'})).toBe('BO');
        expect(getUserInitials(null)).toBe('?');

        expect(getAvatarColor('u1')).toBe(getAvatarColor('u1'));
    });
});
