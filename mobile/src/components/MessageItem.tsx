import {Ionicons} from '@expo/vector-icons';
import React, {useMemo} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';

import type {Reaction, UserProfile} from '../api/types';
import {formatUserDisplayName} from '../store/channelUtils';
import {
    aggregateReactions,
    formatPostTime,
    getAvatarColor,
    getEmojiGlyph,
    getUserInitials,
} from '../store/postUtils';
import type {TimelinePost} from '../store/postUtils';
import {Colors, Radii, Spacing} from '../theme/colors';

export type MessageItemProps = {
    post: TimelinePost;
    author?: UserProfile;
    currentUserId: string;
    reactions: Reaction[];
    onToggleReaction: (postId: string, emojiName: string) => void;
    onOpenReactionPicker: (postId: string) => void;
    onReplyPress?: (post: TimelinePost) => void;
    onOpenThread?: (post: TimelinePost) => void;
    onRetryPendingPost: (pendingPostId: string) => void;
    onDismissPendingPost: (pendingPostId: string) => void;
    hideReplyContext?: boolean;
};

export function MessageItem({
    post,
    author,
    currentUserId,
    reactions,
    onToggleReaction,
    onOpenReactionPicker,
    onReplyPress,
    onOpenThread,
    onRetryPendingPost,
    onDismissPendingPost,
    hideReplyContext = false,
}: MessageItemProps): React.JSX.Element {
    const isPending = Boolean(post.pendingStatus);
    const isSending = post.pendingStatus === 'sending';
    const isFailed = post.pendingStatus === 'failed';

    const authorName = author ? formatUserDisplayName(author) : 'Unknown User';
    const initials = getUserInitials(author);
    const avatarBg = getAvatarColor(post.user_id || authorName);
    const timeLabel = formatPostTime(post.create_at);

    const reactionSummaries = useMemo(
        () => aggregateReactions(reactions, currentUserId),
        [reactions, currentUserId],
    );

    const isEdited = post.edit_at > 0;
    const isReply = Boolean(post.root_id);
    const replyCount = post.reply_count ?? 0;

    return (
        <View
            style={[styles.container, isFailed ? styles.containerFailed : null]}
            testID={`message-item-${post.id}`}
        >
            <View style={[styles.avatar, {backgroundColor: avatarBg}]} testID={`message-avatar-${post.id}`}>
                <Text style={styles.avatarText}>{initials}</Text>
            </View>

            <View style={styles.content}>
                <View style={styles.headerRow}>
                    <Text style={styles.authorName} numberOfLines={1}>
                        {authorName}
                    </Text>
                    <Text style={styles.timestamp}>{timeLabel}</Text>
                    {isEdited ? (
                        <Text style={styles.editedTag} testID={`message-edited-${post.id}`}>
                            (edited)
                        </Text>
                    ) : null}
                </View>

                {!isPending && onOpenThread ? (
                    <Pressable
                        testID={`open-thread-${post.id}`}
                        accessibilityRole="button"
                        accessibilityLabel="Open thread"
                        onPress={() => onOpenThread(post)}
                        style={({pressed}) => (pressed ? styles.bodyPressed : null)}
                    >
                        {isReply && !hideReplyContext ? (
                            <View style={styles.replyContextRow}>
                                <Ionicons name="return-down-forward-outline" size={13} color={Colors.textMuted} />
                                <Text style={styles.replyContextText}>Replied to a thread</Text>
                            </View>
                        ) : null}

                        <Text
                            style={styles.messageText}
                            testID={`message-body-${post.id}`}
                        >
                            {post.message}
                        </Text>
                    </Pressable>
                ) : (
                    <>
                        {isReply && !hideReplyContext ? (
                            <View style={styles.replyContextRow}>
                                <Ionicons name="return-down-forward-outline" size={13} color={Colors.textMuted} />
                                <Text style={styles.replyContextText}>Replied to a thread</Text>
                            </View>
                        ) : null}

                        <Text
                            style={[styles.messageText, isSending ? styles.messageTextSending : null]}
                            testID={`message-body-${post.id}`}
                        >
                            {post.message}
                        </Text>
                    </>
                )}

                {isSending ? (
                    <Text style={styles.sendingStatus} testID={`message-sending-${post.id}`}>
                        Sending...
                    </Text>
                ) : null}

                {isFailed ? (
                    <View style={styles.failedBanner} testID={`message-failed-${post.id}`}>
                        <Ionicons name="alert-circle" size={15} color={Colors.error} />
                        <Text style={styles.failedText} numberOfLines={2}>
                            {post.pendingError || 'Failed to send message.'}
                        </Text>
                        <Pressable
                            testID={`retry-post-${post.id}`}
                            accessibilityRole="button"
                            accessibilityLabel="Retry sending message"
                            onPress={() => onRetryPendingPost(post.id)}
                            style={styles.retryChip}
                        >
                            <Text style={styles.retryChipText}>Retry</Text>
                        </Pressable>
                        <Pressable
                            testID={`dismiss-post-${post.id}`}
                            accessibilityRole="button"
                            accessibilityLabel="Remove failed message"
                            onPress={() => onDismissPendingPost(post.id)}
                            style={styles.dismissButton}
                        >
                            <Ionicons name="close" size={16} color={Colors.textSecondary} />
                        </Pressable>
                    </View>
                ) : null}

                {!isPending && !isReply && replyCount > 0 && onOpenThread ? (
                    <Pressable
                        testID={`thread-replies-button-${post.id}`}
                        accessibilityRole="button"
                        accessibilityLabel={replyCount === 1 ? 'View 1 reply' : `View ${replyCount} replies`}
                        onPress={() => onOpenThread(post)}
                        style={({pressed}) => [
                            styles.threadBar,
                            pressed ? styles.chipPressed : null,
                        ]}
                    >
                        <Ionicons name="chatbubbles-outline" size={14} color={Colors.primary} />
                        <Text
                            style={styles.replyCountText}
                            testID={`post-reply-count-${post.id}`}
                        >
                            {replyCount === 1 ? '1 reply' : `${replyCount} replies`}
                        </Text>
                        <Ionicons name="chevron-forward" size={14} color={Colors.primary} />
                    </Pressable>
                ) : null}

                {!isPending ? (
                    <View style={styles.footerRow}>
                        {reactionSummaries.map((summary) => (
                            <Pressable
                                key={summary.emojiName}
                                testID={`reaction-chip-${post.id}-${summary.emojiName}`}
                                accessibilityRole="button"
                                accessibilityLabel={`${summary.emojiName} reaction, ${summary.count}`}
                                accessibilityState={{selected: summary.reactedByMe}}
                                onPress={() => onToggleReaction(post.id, summary.emojiName)}
                                style={({pressed}) => [
                                    styles.reactionChip,
                                    summary.reactedByMe ? styles.reactionChipActive : null,
                                    pressed ? styles.chipPressed : null,
                                ]}
                            >
                                <Text style={styles.reactionGlyph}>
                                    {getEmojiGlyph(summary.emojiName)}
                                </Text>
                                <Text
                                    style={[
                                        styles.reactionCount,
                                        summary.reactedByMe ? styles.reactionCountActive : null,
                                    ]}
                                >
                                    {summary.count}
                                </Text>
                            </Pressable>
                        ))}

                        <Pressable
                            testID={`add-reaction-${post.id}`}
                            accessibilityRole="button"
                            accessibilityLabel="Add reaction"
                            onPress={() => onOpenReactionPicker(post.id)}
                            style={({pressed}) => [
                                styles.actionChip,
                                pressed ? styles.chipPressed : null,
                            ]}
                        >
                            <Ionicons name="happy-outline" size={15} color={Colors.textSecondary} />
                        </Pressable>

                        {onReplyPress ? (
                            <Pressable
                                testID={`reply-post-${post.id}`}
                                accessibilityRole="button"
                                accessibilityLabel="Reply to message"
                                onPress={() => onReplyPress(post)}
                                style={({pressed}) => [
                                    styles.actionChip,
                                    pressed ? styles.chipPressed : null,
                                ]}
                            >
                                <Ionicons name="chatbubble-outline" size={14} color={Colors.textSecondary} />
                                {!onOpenThread && !isReply && replyCount > 0 ? (
                                    <Text
                                        style={styles.replyCountText}
                                        testID={`post-reply-count-${post.id}`}
                                    >
                                        {replyCount === 1 ? '1 reply' : `${replyCount} replies`}
                                    </Text>
                                ) : null}
                            </Pressable>
                        ) : null}
                    </View>
                ) : null}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm + 2,
        backgroundColor: Colors.surface,
        gap: Spacing.md,
    },
    containerFailed: {
        backgroundColor: Colors.errorBg,
    },
    avatar: {
        width: 36,
        height: 36,
        borderRadius: Radii.pill,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 2,
    },
    avatarText: {
        color: Colors.textOnDark,
        fontSize: 13,
        fontWeight: '700',
    },
    content: {
        flex: 1,
    },
    headerRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: Spacing.sm,
        marginBottom: 2,
    },
    authorName: {
        fontSize: 14,
        fontWeight: '700',
        color: Colors.textPrimary,
        flexShrink: 1,
    },
    timestamp: {
        fontSize: 11,
        color: Colors.textMuted,
    },
    editedTag: {
        fontSize: 11,
        color: Colors.textMuted,
        fontStyle: 'italic',
    },
    replyContextRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        marginBottom: 2,
    },
    replyContextText: {
        fontSize: 12,
        color: Colors.textMuted,
    },
    messageText: {
        fontSize: 15,
        lineHeight: 21,
        color: Colors.textPrimary,
    },
    messageTextSending: {
        opacity: 0.6,
    },
    sendingStatus: {
        fontSize: 11,
        color: Colors.textMuted,
        marginTop: Spacing.xs,
    },
    failedBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.xs + 2,
        marginTop: Spacing.sm,
        paddingHorizontal: Spacing.sm,
        paddingVertical: Spacing.xs + 2,
        borderRadius: Radii.sm,
        borderWidth: 1,
        borderColor: Colors.errorBorder,
        backgroundColor: Colors.surface,
    },
    failedText: {
        flex: 1,
        fontSize: 12,
        color: Colors.error,
    },
    retryChip: {
        backgroundColor: Colors.error,
        paddingHorizontal: Spacing.sm + 2,
        paddingVertical: 4,
        borderRadius: Radii.sm,
    },
    retryChipText: {
        color: Colors.textOnDark,
        fontSize: 12,
        fontWeight: '600',
    },
    dismissButton: {
        padding: 2,
    },
    footerRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: Spacing.xs + 2,
        marginTop: Spacing.sm,
    },
    reactionChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: Spacing.sm,
        paddingVertical: 3,
        borderRadius: Radii.pill,
        borderWidth: 1,
        borderColor: Colors.divider,
        backgroundColor: Colors.background,
    },
    reactionChipActive: {
        backgroundColor: Colors.primarySoft,
        borderColor: Colors.primary,
    },
    reactionGlyph: {
        fontSize: 13,
    },
    reactionCount: {
        fontSize: 12,
        fontWeight: '600',
        color: Colors.textSecondary,
    },
    reactionCountActive: {
        color: Colors.primary,
    },
    actionChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: Spacing.sm,
        paddingVertical: 4,
        borderRadius: Radii.pill,
        borderWidth: 1,
        borderColor: Colors.divider,
        backgroundColor: Colors.surface,
    },
    replyCountText: {
        fontSize: 12,
        fontWeight: '600',
        color: Colors.primary,
    },
    threadBar: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: Spacing.xs + 2,
        paddingHorizontal: Spacing.sm + 2,
        paddingVertical: 5,
        borderRadius: Radii.sm,
        backgroundColor: Colors.primarySoft,
    },
    bodyPressed: {
        opacity: 0.75,
    },
    chipPressed: {
        opacity: 0.7,
    },
});
