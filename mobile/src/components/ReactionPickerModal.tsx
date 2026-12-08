import {Ionicons} from '@expo/vector-icons';
import React from 'react';
import {Modal, Pressable, StyleSheet, Text, View} from 'react-native';

import {QUICK_REACTION_EMOJIS} from '../store/postUtils';
import {Colors, Radii, Spacing} from '../theme/colors';

export type ReactionPickerModalProps = {
    visible: boolean;
    activeEmojiNames: Set<string>;
    onSelectEmoji: (emojiName: string) => void;
    onClose: () => void;
};

export function ReactionPickerModal({
    visible,
    activeEmojiNames,
    onSelectEmoji,
    onClose,
}: ReactionPickerModalProps): React.JSX.Element {
    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onClose}
        >
            <View style={styles.backdrop} testID="reaction-picker-modal">
                <Pressable
                    style={styles.backdropTouch}
                    onPress={onClose}
                    accessibilityLabel="Close reaction picker"
                />
                <View style={styles.sheet}>
                    <View style={styles.header}>
                        <Text style={styles.title}>Add Reaction</Text>
                        <Pressable
                            testID="reaction-picker-close"
                            accessibilityRole="button"
                            accessibilityLabel="Close reaction picker"
                            onPress={onClose}
                            style={styles.closeButton}
                        >
                            <Ionicons name="close" size={20} color={Colors.textSecondary} />
                        </Pressable>
                    </View>

                    <View style={styles.grid}>
                        {QUICK_REACTION_EMOJIS.map((emoji) => {
                            const isSelected = activeEmojiNames.has(emoji.name);
                            return (
                                <Pressable
                                    key={emoji.name}
                                    testID={`reaction-picker-option-${emoji.name}`}
                                    accessibilityRole="button"
                                    accessibilityLabel={emoji.label}
                                    accessibilityState={{selected: isSelected}}
                                    onPress={() => {
                                        onSelectEmoji(emoji.name);
                                        onClose();
                                    }}
                                    style={({pressed}) => [
                                        styles.emojiButton,
                                        isSelected ? styles.emojiButtonSelected : null,
                                        pressed ? styles.emojiButtonPressed : null,
                                    ]}
                                >
                                    <Text style={styles.emojiGlyph}>{emoji.glyph}</Text>
                                </Pressable>
                            );
                        })}
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(22, 37, 71, 0.45)',
        justifyContent: 'flex-end',
    },
    backdropTouch: {
        flex: 1,
    },
    sheet: {
        backgroundColor: Colors.surface,
        borderTopLeftRadius: Radii.lg,
        borderTopRightRadius: Radii.lg,
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.md,
        paddingBottom: Spacing.xl,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: Spacing.md,
    },
    title: {
        fontSize: 16,
        fontWeight: '700',
        color: Colors.textPrimary,
    },
    closeButton: {
        padding: Spacing.xs,
    },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: Spacing.sm,
    },
    emojiButton: {
        width: 52,
        height: 48,
        borderRadius: Radii.md,
        borderWidth: 1,
        borderColor: Colors.divider,
        backgroundColor: Colors.background,
        alignItems: 'center',
        justifyContent: 'center',
    },
    emojiButtonSelected: {
        backgroundColor: Colors.primarySoft,
        borderColor: Colors.primary,
    },
    emojiButtonPressed: {
        opacity: 0.7,
    },
    emojiGlyph: {
        fontSize: 22,
    },
});
