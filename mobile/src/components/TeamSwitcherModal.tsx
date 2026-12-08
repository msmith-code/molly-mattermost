import {Ionicons} from '@expo/vector-icons';
import React from 'react';
import {
    FlatList,
    Modal,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';

import type {Team, TeamUnread} from '../api/types';
import {getTeamInitials} from '../store/channelUtils';
import {Colors, Radii, Spacing} from '../theme/colors';

export type TeamSwitcherModalProps = {
    visible: boolean;
    teams: Team[];
    activeTeamId: string | null;
    teamUnreadsByTeam: Record<string, TeamUnread>;
    onSelectTeam: (teamId: string) => void;
    onClose: () => void;
};

export function TeamSwitcherModal({
    visible,
    teams,
    activeTeamId,
    teamUnreadsByTeam,
    onSelectTeam,
    onClose,
}: TeamSwitcherModalProps): React.JSX.Element {
    return (
        <Modal
            visible={visible}
            animationType="slide"
            transparent
            onRequestClose={onClose}
        >
            <View style={styles.backdrop} testID="team-switcher-modal">
                <Pressable
                    style={styles.backdropDismissArea}
                    accessibilityLabel="Close team switcher"
                    onPress={onClose}
                />
                <View style={styles.sheet}>
                    <View style={styles.handle} />
                    <View style={styles.header}>
                        <Text style={styles.title}>Switch Team</Text>
                        <Pressable
                            testID="team-switcher-close"
                            accessibilityRole="button"
                            accessibilityLabel="Close team switcher"
                            onPress={onClose}
                            style={styles.closeButton}
                        >
                            <Ionicons name="close" size={22} color={Colors.textSecondary} />
                        </Pressable>
                    </View>

                    <FlatList
                        data={teams}
                        keyExtractor={(item) => item.id}
                        contentContainerStyle={styles.listContent}
                        ListEmptyComponent={(
                            <View style={styles.emptyState}>
                                <Text style={styles.emptyText}>No teams available.</Text>
                            </View>
                        )}
                        renderItem={({item}) => {
                            const isActive = item.id === activeTeamId;
                            const unread = teamUnreadsByTeam[item.id];
                            const mentionCount = unread?.mention_count ?? 0;
                            const hasUnread = Boolean(unread && (unread.msg_count > 0 || mentionCount > 0));
                            const initials = getTeamInitials(item.display_name, item.name);

                            return (
                                <Pressable
                                    testID={`team-option-${item.id}`}
                                    accessibilityRole="button"
                                    accessibilityState={{selected: isActive}}
                                    onPress={() => onSelectTeam(item.id)}
                                    style={({pressed}) => [
                                        styles.teamRow,
                                        isActive ? styles.teamRowActive : null,
                                        pressed ? styles.teamRowPressed : null,
                                    ]}
                                >
                                    <View style={[styles.teamBadge, isActive ? styles.teamBadgeActive : null]}>
                                        <Text style={styles.teamBadgeText}>{initials}</Text>
                                    </View>

                                    <View style={styles.teamInfo}>
                                        <Text
                                            style={[
                                                styles.teamName,
                                                isActive || hasUnread ? styles.teamNameEmphasis : null,
                                            ]}
                                            numberOfLines={1}
                                        >
                                            {item.display_name || item.name}
                                        </Text>
                                        {item.description ? (
                                            <Text style={styles.teamDescription} numberOfLines={1}>
                                                {item.description}
                                            </Text>
                                        ) : null}
                                    </View>

                                    <View style={styles.trailing}>
                                        {mentionCount > 0 ? (
                                            <View
                                                style={styles.mentionBadge}
                                                testID={`team-mention-badge-${item.id}`}
                                            >
                                                <Text style={styles.mentionBadgeText}>
                                                    {mentionCount > 99 ? '99+' : mentionCount}
                                                </Text>
                                            </View>
                                        ) : hasUnread && !isActive ? (
                                            <View
                                                style={styles.unreadDot}
                                                testID={`team-unread-dot-${item.id}`}
                                            />
                                        ) : null}

                                        {isActive ? (
                                            <Ionicons
                                                name="checkmark-circle"
                                                size={22}
                                                color={Colors.primary}
                                            />
                                        ) : null}
                                    </View>
                                </Pressable>
                            );
                        }}
                    />
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.5)',
        justifyContent: 'flex-end',
    },
    backdropDismissArea: {
        flex: 1,
    },
    sheet: {
        backgroundColor: Colors.surface,
        borderTopLeftRadius: Radii.lg + 4,
        borderTopRightRadius: Radii.lg + 4,
        maxHeight: '72%',
        paddingBottom: Spacing.xl,
    },
    handle: {
        alignSelf: 'center',
        width: 40,
        height: 4,
        borderRadius: 2,
        backgroundColor: Colors.border,
        marginTop: Spacing.sm,
        marginBottom: Spacing.xs,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.md,
        borderBottomWidth: 1,
        borderBottomColor: Colors.divider,
    },
    title: {
        fontSize: 17,
        fontWeight: '700',
        color: Colors.textPrimary,
    },
    closeButton: {
        padding: Spacing.xs,
    },
    listContent: {
        padding: Spacing.md,
        gap: Spacing.xs,
    },
    teamRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.md,
        borderRadius: Radii.md,
        gap: Spacing.md,
    },
    teamRowActive: {
        backgroundColor: Colors.primarySoft,
    },
    teamRowPressed: {
        opacity: 0.85,
    },
    teamBadge: {
        width: 40,
        height: 40,
        borderRadius: Radii.md,
        backgroundColor: Colors.navy,
        alignItems: 'center',
        justifyContent: 'center',
    },
    teamBadgeActive: {
        backgroundColor: Colors.primary,
    },
    teamBadgeText: {
        color: Colors.textOnDark,
        fontSize: 14,
        fontWeight: '700',
    },
    teamInfo: {
        flex: 1,
    },
    teamName: {
        fontSize: 15,
        fontWeight: '500',
        color: Colors.textPrimary,
    },
    teamNameEmphasis: {
        fontWeight: '700',
    },
    teamDescription: {
        marginTop: 2,
        fontSize: 12,
        color: Colors.textSecondary,
    },
    trailing: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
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
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: Colors.primary,
    },
    emptyState: {
        paddingVertical: Spacing.xl,
        alignItems: 'center',
    },
    emptyText: {
        fontSize: 14,
        color: Colors.textSecondary,
    },
});
