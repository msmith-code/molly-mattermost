import {Ionicons} from '@expo/vector-icons';
import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';

import {Colors, Radii, Spacing} from '../theme/colors';

export type ReplyTarget = {
    rootId: string;
    authorName: string;
    preview: string;
};

export type MessageComposerProps = {
    channelName: string;
    placeholder?: string;
    replyTarget?: ReplyTarget | null;
    onCancelReply?: () => void;
    onSend: (message: string, rootId?: string) => void;
    bottomInset?: number;
};

export function MessageComposer({
    channelName,
    placeholder: placeholderOverride,
    replyTarget,
    onCancelReply,
    onSend,
    bottomInset = 0,
}: MessageComposerProps): React.JSX.Element {
    const [text, setText] = useState('');
    const canSend = text.trim().length > 0;

    const handleSend = () => {
        const trimmed = text.trim();
        if (!trimmed) {
            return;
        }
        onSend(trimmed, replyTarget?.rootId);
        setText('');
        onCancelReply?.();
    };

    const placeholder = placeholderOverride
        ?? (replyTarget
            ? `Reply to ${replyTarget.authorName}...`
            : `Write to ${channelName}...`);

    return (
        <View
            style={[styles.wrapper, {paddingBottom: Math.max(bottomInset, Spacing.sm)}]}
            testID="message-composer"
        >
            {replyTarget ? (
                <View style={styles.replyBanner} testID="composer-reply-banner">
                    <Ionicons name="return-down-forward-outline" size={16} color={Colors.primary} />
                    <View style={styles.replyBannerText}>
                        <Text style={styles.replyBannerTitle} numberOfLines={1}>
                            Replying to {replyTarget.authorName}
                        </Text>
                        <Text style={styles.replyBannerPreview} numberOfLines={1}>
                            {replyTarget.preview}
                        </Text>
                    </View>
                    <Pressable
                        testID="composer-cancel-reply"
                        accessibilityRole="button"
                        accessibilityLabel="Cancel reply"
                        onPress={onCancelReply}
                        style={styles.cancelReplyButton}
                    >
                        <Ionicons name="close" size={18} color={Colors.textSecondary} />
                    </Pressable>
                </View>
            ) : null}

            <View style={styles.inputRow}>
                <TextInput
                    testID="message-composer-input"
                    style={styles.input}
                    placeholder={placeholder}
                    placeholderTextColor={Colors.textMuted}
                    value={text}
                    onChangeText={setText}
                    multiline
                    maxLength={4000}
                    accessibilityLabel="Message input"
                />
                <Pressable
                    testID="message-send-button"
                    accessibilityRole="button"
                    accessibilityLabel="Send message"
                    accessibilityState={{disabled: !canSend}}
                    disabled={!canSend}
                    onPress={handleSend}
                    style={({pressed}) => [
                        styles.sendButton,
                        canSend ? styles.sendButtonEnabled : styles.sendButtonDisabled,
                        pressed && canSend ? styles.sendButtonPressed : null,
                    ]}
                >
                    <Ionicons
                        name="send"
                        size={17}
                        color={canSend ? Colors.textOnDark : Colors.textMuted}
                    />
                </Pressable>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    wrapper: {
        backgroundColor: Colors.surface,
        borderTopWidth: 1,
        borderTopColor: Colors.divider,
        paddingHorizontal: Spacing.md,
        paddingTop: Spacing.sm,
    },
    replyBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        backgroundColor: Colors.primarySoft,
        borderRadius: Radii.sm,
        paddingHorizontal: Spacing.sm + 2,
        paddingVertical: Spacing.xs + 2,
        marginBottom: Spacing.sm,
    },
    replyBannerText: {
        flex: 1,
    },
    replyBannerTitle: {
        fontSize: 12,
        fontWeight: '700',
        color: Colors.primary,
    },
    replyBannerPreview: {
        fontSize: 12,
        color: Colors.textSecondary,
    },
    cancelReplyButton: {
        padding: 2,
    },
    inputRow: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: Spacing.sm,
    },
    input: {
        flex: 1,
        minHeight: 40,
        maxHeight: 110,
        backgroundColor: Colors.background,
        borderRadius: Radii.lg,
        borderWidth: 1,
        borderColor: Colors.border,
        paddingHorizontal: Spacing.md,
        paddingTop: Spacing.sm + 1,
        paddingBottom: Spacing.sm + 1,
        fontSize: 15,
        color: Colors.textPrimary,
    },
    sendButton: {
        width: 40,
        height: 40,
        borderRadius: Radii.pill,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sendButtonEnabled: {
        backgroundColor: Colors.primary,
    },
    sendButtonDisabled: {
        backgroundColor: Colors.background,
        borderWidth: 1,
        borderColor: Colors.divider,
    },
    sendButtonPressed: {
        backgroundColor: Colors.primaryPressed,
    },
});
