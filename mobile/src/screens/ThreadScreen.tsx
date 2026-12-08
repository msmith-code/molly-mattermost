import {Ionicons} from '@expo/vector-icons';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
    ActivityIndicator,
    FlatList,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {useAuth} from '../auth/AuthContext';
import {MessageComposer} from '../components/MessageComposer';
import {MessageItem} from '../components/MessageItem';
import {ReactionPickerModal} from '../components/ReactionPickerModal';
import {usePostThread} from '../hooks/usePostThread';
import type {ChannelsStackParamList} from '../navigation/AppNavigator';
import {getChannelDisplayName} from '../store/channelUtils';
import type {TimelinePost} from '../store/postUtils';
import {useWorkspace} from '../store/WorkspaceContext';
import {Colors, Radii, Spacing} from '../theme/colors';

export type ThreadScreenProps = {
    route: NativeStackScreenProps<ChannelsStackParamList, 'ThreadDetail'>['route'];
    navigation: Pick<
        NativeStackScreenProps<ChannelsStackParamList, 'ThreadDetail'>['navigation'],
        'setOptions'
    >;
};

export function ThreadScreen({route, navigation}: ThreadScreenProps): React.JSX.Element {
    const {channelId, rootId} = route.params;
    const insets = useSafeAreaInsets();
    const {user} = useAuth();
    const {channelsById, usersById} = useWorkspace();

    const {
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
    } = usePostThread(channelId, rootId);

    const [reactionPickerState, setReactionPickerState] = useState<{
        rootId: string;
        postId: string;
    } | null>(null);

    const reactionPickerPostId = reactionPickerState?.rootId === rootId
        ? reactionPickerState.postId
        : null;

    const channel = channelsById[rootPost?.channel_id ?? channelId];
    const channelDisplayName = channel ? getChannelDisplayName(channel, user, usersById) : '';
    const channelLabel = channel
        ? (channel.type === 'O' ? `# ${channelDisplayName}` : channelDisplayName)
        : '';
    const currentUserId = user?.id ?? '';

    useEffect(() => {
        navigation.setOptions({title: 'Thread'});
    }, [navigation]);

    const activeEmojiNamesForPicker = useMemo(() => {
        const active = new Set<string>();
        if (!reactionPickerPostId || !currentUserId) {
            return active;
        }
        const postReactions = reactionsByPostId[reactionPickerPostId] ?? [];
        for (const reaction of postReactions) {
            if (reaction.user_id === currentUserId) {
                active.add(reaction.emoji_name);
            }
        }
        return active;
    }, [currentUserId, reactionPickerPostId, reactionsByPostId]);

    const handleOpenReactionPicker = useCallback((postId: string) => {
        setReactionPickerState({rootId, postId});
    }, [rootId]);

    const handleToggleReaction = useCallback((postId: string, emojiName: string) => {
        void toggleReaction(postId, emojiName);
    }, [toggleReaction]);

    const handleRetryPending = useCallback((pendingPostId: string) => {
        void retryPendingPost(pendingPostId);
    }, [retryPendingPost]);

    const handleSendReply = useCallback((message: string) => {
        void sendReply(message);
    }, [sendReply]);

    const renderReplyItem = useCallback(({item}: {item: TimelinePost}) => {
        const author = usersById[item.user_id]
            ?? (item.user_id === user?.id ? user : undefined);
        return (
            <MessageItem
                post={item}
                author={author}
                currentUserId={currentUserId}
                reactions={reactionsByPostId[item.id] ?? []}
                onToggleReaction={handleToggleReaction}
                onOpenReactionPicker={handleOpenReactionPicker}
                onRetryPendingPost={handleRetryPending}
                onDismissPendingPost={dismissPendingPost}
                hideReplyContext
            />
        );
    }, [
        currentUserId,
        dismissPendingPost,
        handleOpenReactionPicker,
        handleRetryPending,
        handleToggleReaction,
        reactionsByPostId,
        user,
        usersById,
    ]);

    const listHeader = useMemo(() => {
        if (!rootPost) {
            return undefined;
        }
        const rootAuthor = usersById[rootPost.user_id]
            ?? (rootPost.user_id === user?.id ? user : undefined);
        const countLabel = replyCount === 0
            ? 'No replies yet'
            : (replyCount === 1 ? '1 reply' : `${replyCount} replies`);

        return (
            <View testID="thread-root-post">
                <View style={styles.rootPostContainer}>
                    <MessageItem
                        post={rootPost}
                        author={rootAuthor}
                        currentUserId={currentUserId}
                        reactions={reactionsByPostId[rootPost.id] ?? []}
                        onToggleReaction={handleToggleReaction}
                        onOpenReactionPicker={handleOpenReactionPicker}
                        onRetryPendingPost={handleRetryPending}
                        onDismissPendingPost={dismissPendingPost}
                        hideReplyContext
                    />
                </View>
                <View style={styles.repliesDividerRow} testID="thread-reply-count-header">
                    <Text style={styles.repliesDividerText}>{countLabel}</Text>
                    <View style={styles.repliesDividerLine} />
                </View>
            </View>
        );
    }, [
        currentUserId,
        dismissPendingPost,
        handleOpenReactionPicker,
        handleRetryPending,
        handleToggleReaction,
        reactionsByPostId,
        replyCount,
        rootPost,
        user,
        usersById,
    ]);

    const listFooter = useMemo(() => {
        if (isLoadingMore) {
            return (
                <View style={styles.paginationFooter} testID="thread-loading-more">
                    <ActivityIndicator size="small" color={Colors.primary} />
                    <Text style={styles.paginationText}>Loading more replies...</Text>
                </View>
            );
        }
        if (paginationError) {
            return (
                <View style={styles.paginationFooter} testID="thread-pagination-error">
                    <Text style={styles.paginationErrorText}>{paginationError}</Text>
                    <Pressable
                        testID="thread-pagination-retry"
                        accessibilityRole="button"
                        onPress={() => {
                            void loadMore();
                        }}
                        style={styles.smallRetryButton}
                    >
                        <Text style={styles.smallRetryText}>Retry</Text>
                    </Pressable>
                </View>
            );
        }
        if (hasMore) {
            return (
                <View style={styles.paginationFooter}>
                    <Pressable
                        testID="thread-load-more"
                        accessibilityRole="button"
                        onPress={() => {
                            void loadMore();
                        }}
                        style={styles.smallRetryButton}
                    >
                        <Text style={styles.smallRetryText}>Load more replies</Text>
                    </Pressable>
                </View>
            );
        }
        return undefined;
    }, [hasMore, isLoadingMore, loadMore, paginationError]);

    return (
        <KeyboardAvoidingView
            style={styles.container}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
            testID="thread-detail-screen"
        >
            {channelLabel ? (
                <View style={styles.channelBar} testID="thread-channel-bar">
                    <Text style={styles.channelBarText} numberOfLines={1}>
                        In {channelLabel}
                    </Text>
                </View>
            ) : null}

            {actionError ? (
                <View style={styles.actionErrorBar} testID="thread-action-error">
                    <Ionicons name="alert-circle-outline" size={16} color={Colors.error} />
                    <Text style={styles.actionErrorText} numberOfLines={2}>
                        {actionError}
                    </Text>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Dismiss error"
                        onPress={clearActionError}
                        style={styles.dismissErrorButton}
                    >
                        <Ionicons name="close" size={16} color={Colors.error} />
                    </Pressable>
                </View>
            ) : null}

            {isLoadingInitial && !rootPost ? (
                <View style={styles.centeredState} testID="thread-loading">
                    <ActivityIndicator size="large" color={Colors.primary} />
                    <Text style={styles.stateBody}>Loading thread...</Text>
                </View>
            ) : error && !rootPost ? (
                <View style={styles.centeredState} testID="thread-error">
                    <Ionicons name="alert-circle-outline" size={36} color={Colors.error} />
                    <Text style={styles.stateTitle}>Unable to load thread</Text>
                    <Text style={styles.stateBody}>{error}</Text>
                    <Pressable
                        testID="thread-retry"
                        accessibilityRole="button"
                        onPress={() => {
                            void loadInitial();
                        }}
                        style={styles.retryButton}
                    >
                        <Text style={styles.retryButtonText}>Retry</Text>
                    </Pressable>
                </View>
            ) : (
                <FlatList<TimelinePost>
                    testID="thread-replies-list"
                    data={replies}
                    keyExtractor={(item) => item.id}
                    renderItem={renderReplyItem}
                    ListHeaderComponent={listHeader}
                    ListFooterComponent={listFooter}
                    refreshing={isRefreshing}
                    onRefresh={() => {
                        void refresh();
                    }}
                    onEndReached={() => {
                        void loadMore();
                    }}
                    onEndReachedThreshold={0.3}
                    contentContainerStyle={styles.listContent}
                    ListEmptyComponent={(
                        <View style={styles.emptyReplies} testID="thread-replies-empty">
                            <Text style={styles.emptyRepliesText}>
                                No replies yet. Start the thread below.
                            </Text>
                        </View>
                    )}
                />
            )}

            <MessageComposer
                channelName={channelLabel || 'thread'}
                placeholder="Reply to thread..."
                onSend={handleSendReply}
                bottomInset={insets.bottom}
            />

            <ReactionPickerModal
                visible={reactionPickerPostId !== null}
                activeEmojiNames={activeEmojiNamesForPicker}
                onSelectEmoji={(emojiName) => {
                    if (reactionPickerPostId) {
                        handleToggleReaction(reactionPickerPostId, emojiName);
                    }
                }}
                onClose={() => setReactionPickerState(null)}
            />
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.surface,
    },
    channelBar: {
        backgroundColor: Colors.background,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: Colors.divider,
    },
    channelBarText: {
        fontSize: 12,
        fontWeight: '600',
        color: Colors.textSecondary,
    },
    actionErrorBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        backgroundColor: Colors.errorBg,
        borderBottomWidth: 1,
        borderBottomColor: Colors.errorBorder,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm,
    },
    actionErrorText: {
        flex: 1,
        fontSize: 13,
        color: Colors.error,
    },
    dismissErrorButton: {
        padding: 2,
    },
    listContent: {
        paddingBottom: Spacing.md,
    },
    rootPostContainer: {
        backgroundColor: Colors.surface,
        paddingTop: Spacing.xs,
    },
    repliesDividerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm,
        backgroundColor: Colors.background,
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: Colors.divider,
    },
    repliesDividerText: {
        fontSize: 12,
        fontWeight: '700',
        color: Colors.textSecondary,
    },
    repliesDividerLine: {
        flex: 1,
        height: 1,
        backgroundColor: Colors.divider,
    },
    emptyReplies: {
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.xl,
        alignItems: 'center',
    },
    emptyRepliesText: {
        fontSize: 13,
        color: Colors.textMuted,
        textAlign: 'center',
    },
    paginationFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: Spacing.sm,
        paddingVertical: Spacing.md,
        paddingHorizontal: Spacing.lg,
    },
    paginationText: {
        fontSize: 13,
        color: Colors.textSecondary,
    },
    paginationErrorText: {
        fontSize: 13,
        color: Colors.error,
    },
    smallRetryButton: {
        backgroundColor: Colors.primarySoft,
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.xs + 1,
        borderRadius: Radii.sm,
    },
    smallRetryText: {
        fontSize: 12,
        fontWeight: '600',
        color: Colors.primary,
    },
    centeredState: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: Spacing.xl,
        gap: Spacing.sm,
    },
    stateTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: Colors.textPrimary,
        textAlign: 'center',
    },
    stateBody: {
        fontSize: 14,
        color: Colors.textSecondary,
        textAlign: 'center',
        lineHeight: 20,
    },
    retryButton: {
        marginTop: Spacing.sm,
        backgroundColor: Colors.primary,
        paddingHorizontal: Spacing.xl,
        paddingVertical: Spacing.sm + 2,
        borderRadius: Radii.md,
    },
    retryButtonText: {
        color: Colors.textOnDark,
        fontSize: 14,
        fontWeight: '600',
    },
});
