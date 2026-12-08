import type {Channel, ChannelMembership, UserProfile} from '../../api/types';
import {
    buildChannelSections,
    formatUserDisplayName,
    getChannelDisplayName,
    getChannelUnreadInfo,
    getDirectChannelOtherUserId,
    getTeamInitials,
} from '../channelUtils';

const currentUser: UserProfile = {
    id: 'user-me',
    create_at: 1,
    update_at: 1,
    delete_at: 0,
    username: 'alice',
    email: 'alice@example.com',
    nickname: 'Ali',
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
    nickname: 'Bobby',
    first_name: 'Bob',
    last_name: 'Jones',
    position: '',
    roles: 'system_user',
    locale: 'en',
};

const nickOnlyUser: UserProfile = {
    id: 'user-nick',
    create_at: 1,
    update_at: 1,
    delete_at: 0,
    username: 'charlie',
    email: 'charlie@example.com',
    nickname: 'Chuck',
    first_name: '',
    last_name: '',
    position: '',
    roles: 'system_user',
    locale: 'en',
};

function makeChannel(overrides: Partial<Channel> & Pick<Channel, 'id' | 'type' | 'name'>): Channel {
    return {
        create_at: 1,
        update_at: 1,
        delete_at: 0,
        team_id: 'team-1',
        display_name: overrides.name,
        header: '',
        purpose: '',
        last_post_at: 100,
        creator_id: 'user-me',
        total_msg_count: 10,
        ...overrides,
    };
}

function makeMembership(
    channelId: string,
    overrides: Partial<ChannelMembership> = {},
): ChannelMembership {
    return {
        channel_id: channelId,
        user_id: 'user-me',
        roles: 'channel_user',
        last_viewed_at: 100,
        msg_count: 10,
        mention_count: 0,
        last_update_at: 100,
        ...overrides,
    };
}

describe('channelUtils', () => {
    describe('getChannelUnreadInfo', () => {
        it('computes unread and mention counts from total_msg_count and membership', () => {
            const channel = makeChannel({id: 'ch-1', type: 'O', name: 'town-square', total_msg_count: 25});
            const membership = makeMembership('ch-1', {msg_count: 20, mention_count: 3});

            expect(getChannelUnreadInfo(channel, membership)).toEqual({
                unreadCount: 5,
                mentionCount: 3,
                hasUnread: true,
            });
        });

        it('clamps negative unread counts to 0', () => {
            const channel = makeChannel({id: 'ch-1', type: 'O', name: 'town-square', total_msg_count: 10});
            const membership = makeMembership('ch-1', {msg_count: 12, mention_count: 0});

            expect(getChannelUnreadInfo(channel, membership)).toEqual({
                unreadCount: 0,
                mentionCount: 0,
                hasUnread: false,
            });
        });

        it('treats missing membership as read', () => {
            const channel = makeChannel({id: 'ch-1', type: 'O', name: 'town-square', total_msg_count: 15});
            expect(getChannelUnreadInfo(channel, undefined)).toEqual({
                unreadCount: 0,
                mentionCount: 0,
                hasUnread: false,
            });
        });
    });

    describe('DM and GM display name resolution', () => {
        it('extracts the other user ID from a DM channel name', () => {
            expect(getDirectChannelOtherUserId('user-me__user-bob', 'user-me')).toBe('user-bob');
            expect(getDirectChannelOtherUserId('user-bob__user-me', 'user-me')).toBe('user-bob');
            expect(getDirectChannelOtherUserId('user-me__user-me', 'user-me')).toBe('user-me');
            expect(getDirectChannelOtherUserId('invalid-name', 'user-me')).toBeNull();
        });

        it('formats user display names with full name, nickname, then username fallback', () => {
            expect(formatUserDisplayName(bobUser)).toBe('Bob Jones');
            expect(formatUserDisplayName(nickOnlyUser)).toBe('Chuck');
            expect(formatUserDisplayName({...nickOnlyUser, nickname: ''})).toBe('charlie');
        });

        it('resolves DM, self-DM, and GM channel display names cleanly', () => {
            const usersById = {'user-bob': bobUser};

            const dmChannel = makeChannel({
                id: 'dm-1',
                type: 'D',
                name: 'user-me__user-bob',
                display_name: '',
            });
            expect(getChannelDisplayName(dmChannel, currentUser, usersById)).toBe('Bob Jones');

            const selfDm = makeChannel({
                id: 'dm-self',
                type: 'D',
                name: 'user-me__user-me',
                display_name: '',
            });
            expect(getChannelDisplayName(selfDm, currentUser, usersById)).toBe('Alice Smith (you)');

            const unknownDm = makeChannel({
                id: 'dm-unknown',
                type: 'D',
                name: 'user-me__user-999',
                display_name: '',
            });
            expect(getChannelDisplayName(unknownDm, currentUser, usersById)).toBe('Direct Message');

            const gmChannel = makeChannel({
                id: 'gm-1',
                type: 'G',
                name: 'gm-hash',
                display_name: 'alice, bob, charlie',
            });
            expect(getChannelDisplayName(gmChannel, currentUser, usersById)).toBe('bob, charlie');
        });
    });

    describe('buildChannelSections', () => {
        it('categorizes channels, excludes deleted ones, and orders unread channels first', () => {
            const channels: Channel[] = [
                makeChannel({id: 'pub-z', type: 'O', name: 'zebra', display_name: 'Zebra', total_msg_count: 10, last_post_at: 200}),
                makeChannel({id: 'pub-a', type: 'O', name: 'alpha', display_name: 'Alpha', total_msg_count: 10, last_post_at: 100}),
                makeChannel({id: 'pub-unread', type: 'O', name: 'general', display_name: 'General', total_msg_count: 15, last_post_at: 300}),
                makeChannel({id: 'priv-1', type: 'P', name: 'secret', display_name: 'Secret', total_msg_count: 5, last_post_at: 150}),
                makeChannel({id: 'dm-old', type: 'D', name: 'user-me__user-nick', display_name: '', total_msg_count: 4, last_post_at: 50}),
                makeChannel({id: 'dm-new', type: 'D', name: 'user-me__user-bob', display_name: '', total_msg_count: 8, last_post_at: 400}),
                makeChannel({id: 'deleted', type: 'O', name: 'archived', display_name: 'Archived', delete_at: 999}),
            ];

            const memberships: Record<string, ChannelMembership> = {
                'pub-z': makeMembership('pub-z', {msg_count: 10}),
                'pub-a': makeMembership('pub-a', {msg_count: 10}),
                'pub-unread': makeMembership('pub-unread', {msg_count: 12, mention_count: 1}),
                'priv-1': makeMembership('priv-1', {msg_count: 5}),
                'dm-old': makeMembership('dm-old', {msg_count: 4}),
                'dm-new': makeMembership('dm-new', {msg_count: 8}),
            };

            const sections = buildChannelSections(
                channels,
                memberships,
                currentUser,
                {'user-bob': bobUser, 'user-nick': nickOnlyUser},
            );

            expect(sections.map((s) => s.key)).toEqual(['public', 'private', 'direct']);
            expect(sections[0].data.map((i) => i.channel.id)).toEqual(['pub-unread', 'pub-a', 'pub-z']);
            expect(sections[1].data.map((i) => i.channel.id)).toEqual(['priv-1']);
            expect(sections[2].data.map((i) => i.channel.id)).toEqual(['dm-new', 'dm-old']);
        });

        it('filters channels by display name or channel name', () => {
            const channels: Channel[] = [
                makeChannel({id: 'pub-1', type: 'O', name: 'town-square', display_name: 'Town Square'}),
                makeChannel({id: 'dm-1', type: 'D', name: 'user-me__user-bob', display_name: ''}),
            ];

            const sections = buildChannelSections(
                channels,
                {},
                currentUser,
                {'user-bob': bobUser},
                'bob',
            );

            expect(sections).toHaveLength(1);
            expect(sections[0].key).toBe('direct');
            expect(sections[0].data[0].displayName).toBe('Bob Jones');
        });
    });

    describe('getTeamInitials', () => {
        it('extracts two-letter initials cleanly', () => {
            expect(getTeamInitials('Core Engineering', 'core-eng')).toBe('CE');
            expect(getTeamInitials('Mattermost', 'mm')).toBe('MA');
            expect(getTeamInitials('', 'alpha')).toBe('AL');
        });
    });
});
