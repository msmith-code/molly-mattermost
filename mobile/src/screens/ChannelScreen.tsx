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
import type {ReplyTarget} from '../components/MessageComposer';
import {MessageItem} from '../components/MessageItem';
import {ReactionPickerModal} from '../components/ReactionPickerModal';
import {useChannelTimeline} from '../hooks/useChannelTimeline';
import type {ChannelsStackParamList} from '../navigation/AppNavigator';
import {formatUserDisplayName, getChannelDisplayName} from '../store/channelUtils';
import type {TimelineItem, TimelinePost} from '../store/postUtils';
import {useWorkspace} from '../store/WorkspaceContext';
import {Colors, Radii, Spacing} from '../theme/colors';

export type ChannelScreenProps = {
    route: NativeStackScreenProps<ChannelsStackParamList, 'ChannelDetail'>['route'];
    navigation: Pick<
        NativeStackScreenProps<ChannelsStackParamList, 'ChannelDetail'>['navigation'],
        'navigate' | 'setOptions'
    >;
};

export function ChannelScreen({route, navigation}: ChannelScreenProps): React.JSX.Element {
    const {channelId} = route.params;
    const insets = useSafeAreaInsets();
    const {user} = useAuth();
    const {channelsById, usersById, markChannelViewed, setActiveChannelId} = useWorkspace();

    const {
        timelineItems,
        reactionsByPostId,
        isLoadingInitial,
        isLoadingOlder,
        hasMoreOlder,
        error,
        paginationError,
        actionError,
        loadInitial,
        loadOlder,
        sendMessage,
        retryPendingPost,
        dismissPendingPost,
        toggleReaction,
        clearActionError,
    } = useChannelTimeline(channelId);

    const [reactionPickerState, setReactionPickerState] = useState<{
        channelId: string;
        postId: string;
    } | null>(null);
    const [replyTargetState, setReplyTargetState] = useState<{
        channelId: string;
        target: ReplyTarget;
    } | null>(null);

    const reactionPickerPostId = reactionPickerState?.channelId === channelId
        ? reactionPickerState.postId
        : null;
    const replyTarget = replyTargetState?.channelId === channelId
        ? replyTargetState.target
        : null;

    const channel = channelsById[channelId];
    const displayName = channel ? getChannelDisplayName(channel, user, usersById) : 'Channel';
    const headerTitle = channel?.type === 'O' ? `# ${displayName}` : displayName;
    const channelSubtitle = channel?.purpose || channel?.header || '';
    const currentUserId = user?.id ?? '';

    useEffect(() => {
        navigation.setOptions({title: headerTitle});
    }, [headerTitle, navigation]);

    useEffect(() => {
        setActiveChannelId(channelId);
        void markChannelViewed(channelId);
        return () => {
            setActiveChannelId(null);
        };
    }, [channelId, markChannelViewed, setActiveChannelId]);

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

    const handleReplyPress = useCallback((post: TimelinePost) => {
        const rootId = post.root_id || post.id;
        const author = usersById[post.user_id] ?? (post.user_id === user?.id ? user : undefined);
        const authorName = author ? formatUserDisplayName(author) : 'Unknown User';
        setReplyTargetState({
            channelId,
            target: {
                rootId,
                authorName,
                preview: post.message,
            },
        });
    }, [channelId, user, usersById]);

    const handleOpenThread = useCallback((post: TimelinePost) => {
        const rootId = post.root_id || post.id;
        navigation.navigate('ThreadDetail', {
            channelId: post.channel_id || channelId,
            rootId,
        });
    }, [channelId, navigation]);

    const handleOpenReactionPicker = useCallback((postId: string) => {
        setReactionPickerState({channelId, postId});
    }, [channelId]);

    const handleSend = useCallback((message: string, rootId?: string) => {
        void sendMessage(message, rootId);
    }, [sendMessage]);

    const handleToggleReaction = useCallback((postId: string, emojiName: string) => {
        void toggleReaction(postId, emojiName);
    }, [toggleReaction]);

    const handleRetryPending = useCallback((pendingPostId: string) => {
        void retryPendingPost(pendingPostId);
    }, [retryPendingPost]);

    const renderItem = useCallback(({item}: {item: TimelineItem}) => {
        switch (item.type) {
        case 'day-separator':
            return (
                <View
                    style={styles.daySeparatorRow}
                    testID={`day-separator-${item.dateKey}`}
                >
                    <View style={styles.daySeparatorLine} />
                    <View style={styles.daySeparatorPill}>
                        <Text style={styles.daySeparatorText}>{item.label}</Text>
                    </View>
                    <View style={styles.daySeparatorLine} />
                </View>
            );
        case 'post': {
            const author = usersById[item.post.user_id]
                ?? (item.post.user_id === user?.id ? user : undefined);
            return (
                <MessageItem
                    post={item.post}
                    author={author}
                    currentUserId={currentUserId}
                    reactions={reactionsByPostId[item.post.id] ?? []}
                    onToggleReaction={handleToggleReaction}
                    onOpenReactionPicker={handleOpenReactionPicker}
                    onReplyPress={handleReplyPress}
                    onOpenThread={handleOpenThread}
                    onRetryPendingPost={handleRetryPending}
                    onDismissPendingPost={dismissPendingPost}
                />
            );
        }
        default: {
            const exhaustive: never = item;
            throw new Error(`Unhandled timeline item type: ${exhaustive}`);
        }
        }
    }, [
        currentUserId,
        dismissPendingPost,
        handleOpenReactionPicker,
        handleOpenThread,
        handleReplyPress,
        handleRetryPending,
        handleToggleReaction,
        reactionsByPostId,
        user,
        usersById,
    ]);

    const listFooter = useMemo(() => {
        if (isLoadingOlder) {
            return (
                <View style={styles.paginationFooter} testID="timeline-loading-older">
                    <ActivityIndicator size="small" color={Colors.primary} />
                    <Text style={styles.paginationText}>Loading older messages...</Text>
                </View>
            );
        }
        if (paginationError) {
            return (
                <View style={styles.paginationFooter} testID="timeline-pagination-error">
                    <Text style={styles.paginationErrorText}>{paginationError}</Text>
                    <Pressable
                        testID="timeline-pagination-retry"
                        accessibilityRole="button"
                        onPress={() => {
                            void loadOlder();
                        }}
                        style={styles.smallRetryButton}
                    >
                        <Text style={styles.smallRetryText}>Retry</Text>
                    </Pressable>
                </View>
            );
        }
        if (!hasMoreOlder && timelineItems.length > 0) {
            return (
                <View style={styles.beginningHeader} testID="timeline-beginning">
                    <Text style={styles.beginningTitle}>Beginning of {headerTitle}</Text>
                    {channelSubtitle ? (
                        <Text style={styles.beginningSubtitle}>{channelSubtitle}</Text>
                    ) : null}
                </View>
            );
        }
        return undefined;
    }, [
        channelSubtitle,
        hasMoreOlder,
        headerTitle,
        isLoadingOlder,
        loadOlder,
        paginationError,
        timelineItems.length,
    ]);

    return (
        <KeyboardAvoidingView
            style={styles.container}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
            testID="channel-detail-screen"
        >
            {channelSubtitle ? (
                <View style={styles.purposeBar} testID="channel-purpose-bar">
                    <Text style={styles.purposeText} numberOfLines={1}>
                        {channelSubtitle}
                    </Text>
                </View>
            ) : null}

            {actionError ? (
                <View style={styles.actionErrorBar} testID="channel-action-error">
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

            {isLoadingInitial && timelineItems.length === 0 ? (
                <View style={styles.centeredState} testID="channel-timeline-loading">
                    <ActivityIndicator size="large" color={Colors.primary} />
                    <Text style={styles.stateBody}>Loading messages...</Text>
                </View>
            ) : error && timelineItems.length === 0 ? (
                <View style={styles.centeredState} testID="channel-timeline-error">
                    <Ionicons name="alert-circle-outline" size={36} color={Colors.error} />
                    <Text style={styles.stateTitle}>Unable to load messages</Text>
                    <Text style={styles.stateBody}>{error}</Text>
                    <Pressable
                        testID="channel-timeline-retry"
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
                <FlatList<TimelineItem>
                    testID="channel-timeline-list"
                    data={timelineItems}
                    keyExtractor={(item) => item.id}
                    renderItem={renderItem}
                    inverted
                    onEndReached={() => {
                        void loadOlder();
                    }}
                    onEndReachedThreshold={0.3}
                    contentContainerStyle={
                        timelineItems.length === 0 ? styles.emptyListContainer : styles.listContent
                    }
                    ListFooterComponent={listFooter}
                    ListEmptyComponent={(
                        <View style={styles.centeredState} testID="channel-timeline-empty">
                            <Ionicons name="chatbubble-ellipses-outline" size={36} color={Colors.textMuted} />
                            <Text style={styles.stateTitle}>No messages yet</Text>
                            <Text style={styles.stateBody}>
                                Start the conversation in {headerTitle}.
                            </Text>
                        </View>
                    )}
                />
            )}

            <MessageComposer
                channelName={headerTitle}
                replyTarget={replyTarget}
                onCancelReply={() => setReplyTargetState(null)}
                onSend={handleSend}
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
    purposeBar: {
        backgroundColor: Colors.background,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: Colors.divider,
    },
    purposeText: {
        fontSize: 12,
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
        paddingVertical: Spacing.sm,
    },
    emptyListContainer: {
        flexGrow: 1,
        justifyContent: 'center',
    },
    daySeparatorRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.md,
        gap: Spacing.sm,
        backgroundColor: Colors.surface,
    },
    daySeparatorLine: {
        flex: 1,
        height: 1,
        backgroundColor: Colors.divider,
    },
    daySeparatorPill: {
        paddingHorizontal: Spacing.md,
        paddingVertical: 3,
        borderRadius: Radii.pill,
        backgroundColor: Colors.background,
        borderWidth: 1,
        borderColor: Colors.divider,
    },
    daySeparatorText: {
        fontSize: 11,
        fontWeight: '700',
        color: Colors.textSecondary,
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
    beginningHeader: {
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.lg,
        paddingBottom: Spacing.md,
        borderBottomWidth: 1,
        borderBottomColor: Colors.divider,
        marginBottom: Spacing.xs,
    },
    beginningTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: Colors.textPrimary,
        marginBottom: 4,
    },
    beginningSubtitle: {
        fontSize: 13,
        color: Colors.textSecondary,
        lineHeight: 18,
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
