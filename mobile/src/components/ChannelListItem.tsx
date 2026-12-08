import {Ionicons} from '@expo/vector-icons';
import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';

import type {ChannelType} from '../api/types';
import type {ChannelListItemModel} from '../store/channelUtils';
import {Colors, Radii, Spacing} from '../theme/colors';

export type ChannelListItemProps = {
    item: ChannelListItemModel;
    onPress: (channelId: string) => void;
};

function getInitials(label: string): string {
    const cleaned = label.replace(/\(you\)$/i, '').trim();
    if (!cleaned) {
        return '?';
    }
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
    }
    return cleaned.slice(0, 2).toUpperCase();
}

function ChannelLeadingIcon({
    channelType,
    displayName,
    hasUnread,
}: {
    channelType: ChannelType;
    displayName: string;
    hasUnread: boolean;
}): React.JSX.Element {
    const iconColor = hasUnread ? Colors.textPrimary : Colors.textSecondary;

    switch (channelType) {
    case 'O':
        return (
            <View style={styles.iconContainer}>
                <Text style={[styles.hashGlyph, hasUnread ? styles.hashGlyphUnread : null]}>#</Text>
            </View>
        );
    case 'P':
        return (
            <View style={styles.iconContainer}>
                <Ionicons name="lock-closed" size={16} color={iconColor} />
            </View>
        );
    case 'D':
        return (
            <View style={[styles.avatar, hasUnread ? styles.avatarUnread : null]}>
                <Text style={styles.avatarText}>{getInitials(displayName)}</Text>
            </View>
        );
    case 'G':
        return (
            <View style={[styles.avatar, styles.groupAvatar]}>
                <Ionicons name="people" size={15} color={Colors.navy} />
            </View>
        );
    default: {
        const exhaustive: never = channelType;
        throw new Error(`Unhandled channel type: ${exhaustive}`);
    }
    }
}

export function ChannelListItem({item, onPress}: ChannelListItemProps): React.JSX.Element {
    const {channel, displayName, unread} = item;

    return (
        <Pressable
            testID={`channel-item-${channel.id}`}
            accessibilityRole="button"
            accessibilityLabel={
                unread.mentionCount > 0
                    ? `${displayName}, ${unread.mentionCount} mentions`
                    : unread.hasUnread
                        ? `${displayName}, ${unread.unreadCount} unread messages`
                        : displayName
            }
            onPress={() => onPress(channel.id)}
            style={({pressed}) => [
                styles.row,
                pressed ? styles.rowPressed : null,
            ]}
        >
            <ChannelLeadingIcon
                channelType={channel.type}
                displayName={displayName}
                hasUnread={unread.hasUnread}
            />

            <View style={styles.content}>
                <Text
                    style={[
                        styles.name,
                        unread.hasUnread ? styles.nameUnread : null,
                    ]}
                    numberOfLines={1}
                >
                    {displayName}
                </Text>
                {channel.purpose && (channel.type === 'O' || channel.type === 'P') ? (
                    <Text style={styles.purpose} numberOfLines={1}>
                        {channel.purpose}
                    </Text>
                ) : null}
            </View>

            <View style={styles.trailing}>
                {unread.mentionCount > 0 ? (
                    <View
                        style={styles.mentionBadge}
                        testID={`channel-mention-badge-${channel.id}`}
                    >
                        <Text style={styles.mentionBadgeText}>
                            {unread.mentionCount > 99 ? '99+' : unread.mentionCount}
                        </Text>
                    </View>
                ) : unread.unreadCount > 0 ? (
                    <View
                        style={styles.unreadDot}
                        testID={`channel-unread-indicator-${channel.id}`}
                    />
                ) : null}
            </View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.md,
        gap: Spacing.md,
        borderBottomWidth: 1,
        borderBottomColor: Colors.divider,
    },
    rowPressed: {
        backgroundColor: Colors.primarySoft,
    },
    iconContainer: {
        width: 28,
        height: 28,
        borderRadius: Radii.sm,
        backgroundColor: Colors.background,
        alignItems: 'center',
        justifyContent: 'center',
    },
    hashGlyph: {
        fontSize: 17,
        fontWeight: '600',
        color: Colors.textSecondary,
    },
    hashGlyphUnread: {
        color: Colors.textPrimary,
        fontWeight: '700',
    },
    avatar: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: Colors.navy,
        alignItems: 'center',
        justifyContent: 'center',
    },
    avatarUnread: {
        backgroundColor: Colors.primary,
    },
    groupAvatar: {
        backgroundColor: Colors.primarySoft,
    },
    avatarText: {
        color: Colors.textOnDark,
        fontSize: 11,
        fontWeight: '700',
    },
    content: {
        flex: 1,
    },
    name: {
        fontSize: 15,
        fontWeight: '500',
        color: Colors.textSecondary,
    },
    nameUnread: {
        fontWeight: '700',
        color: Colors.textPrimary,
    },
    purpose: {
        marginTop: 2,
        fontSize: 12,
        color: Colors.textMuted,
    },
    trailing: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        minWidth: 24,
    },
    mentionBadge: {
        minWidth: 22,
        height: 22,
        borderRadius: 11,
        backgroundColor: Colors.error,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 6,
    },
    mentionBadgeText: {
        color: Colors.textOnDark,
        fontSize: 11,
        fontWeight: '700',
    },
    unreadDot: {
        width: 9,
        height: 9,
        borderRadius: 4.5,
        backgroundColor: Colors.primary,
    },
});
