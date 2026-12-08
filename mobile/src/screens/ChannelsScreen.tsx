import {Ionicons} from '@expo/vector-icons';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import React, {useMemo, useState} from 'react';
import {
    ActivityIndicator,
    Pressable,
    RefreshControl,
    SectionList,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {useAuth} from '../auth/AuthContext';
import {ChannelListItem} from '../components/ChannelListItem';
import {TeamSwitcherModal} from '../components/TeamSwitcherModal';
import type {ChannelsStackParamList} from '../navigation/AppNavigator';
import {buildChannelSections, getTeamInitials} from '../store/channelUtils';
import type {ChannelListItemModel, ChannelSection} from '../store/channelUtils';
import {useWorkspace} from '../store/WorkspaceContext';
import {Colors, Radii, Spacing} from '../theme/colors';

export type ChannelsScreenProps = {
    navigation?: Pick<
        NativeStackScreenProps<ChannelsStackParamList, 'ChannelsList'>['navigation'],
        'navigate'
    >;
};

export function ChannelsScreen({navigation}: ChannelsScreenProps): React.JSX.Element {
    const insets = useSafeAreaInsets();
    const {user, connectionStatus} = useAuth();
    const {
        teams,
        teamUnreadsByTeam,
        activeTeamId,
        activeTeam,
        activeTeamChannels,
        membershipsByChannel,
        usersById,
        otherTeamsHasUnread,
        isLoadingTeams,
        isLoadingChannels,
        isRefreshing,
        error,
        selectTeam,
        refresh,
        markChannelViewed,
    } = useWorkspace();

    const [switcherVisible, setSwitcherVisible] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');

    const sections = useMemo<ChannelSection[]>(
        () => buildChannelSections(
            activeTeamChannels,
            membershipsByChannel,
            user,
            usersById,
            searchQuery,
        ),
        [activeTeamChannels, membershipsByChannel, user, usersById, searchQuery],
    );

    const statusColor = connectionStatus === 'connected'
        ? Colors.success
        : connectionStatus === 'disconnected'
            ? Colors.error
            : Colors.warning;

    const handleSelectTeam = (teamId: string) => {
        setSwitcherVisible(false);
        if (teamId !== activeTeamId) {
            void selectTeam(teamId);
        }
    };

    const handleSelectChannel = (channelId: string) => {
        void markChannelViewed(channelId);
        navigation?.navigate('ChannelDetail', {channelId});
    };

    const isInitialLoading = (isLoadingTeams || isLoadingChannels) && activeTeamChannels.length === 0;
    const teamInitials = activeTeam
        ? getTeamInitials(activeTeam.display_name, activeTeam.name)
        : 'MM';

    return (
        <View style={styles.container} testID="channels-screen">
            <View style={[styles.header, {paddingTop: Math.max(insets.top, Spacing.md)}]}>
                <Pressable
                    testID="team-switcher-button"
                    accessibilityRole="button"
                    accessibilityLabel={`Switch team, current team ${activeTeam?.display_name ?? 'Teams'}`}
                    onPress={() => setSwitcherVisible(true)}
                    style={({pressed}) => [
                        styles.teamButton,
                        pressed ? styles.teamButtonPressed : null,
                    ]}
                >
                    <View style={styles.teamAvatar}>
                        <Text style={styles.teamAvatarText}>{teamInitials}</Text>
                        {otherTeamsHasUnread ? (
                            <View style={styles.otherTeamUnreadDot} testID="other-teams-unread-dot" />
                        ) : null}
                    </View>
                    <Text style={styles.teamTitle} numberOfLines={1} testID="active-team-name">
                        {activeTeam?.display_name || activeTeam?.name || 'Teams'}
                    </Text>
                    <Ionicons name="chevron-down" size={18} color={Colors.textOnDarkMuted} />
                </Pressable>

                <View style={styles.headerActions}>
                    <Pressable
                        testID="channels-refresh-button"
                        accessibilityRole="button"
                        accessibilityLabel="Refresh channels"
                        disabled={isRefreshing}
                        onPress={() => {
                            void refresh();
                        }}
                        style={({pressed}) => [
                            styles.refreshButton,
                            pressed && !isRefreshing ? styles.teamButtonPressed : null,
                        ]}
                    >
                        {isRefreshing ? (
                            <ActivityIndicator size="small" color={Colors.textOnDark} />
                        ) : (
                            <Ionicons name="refresh" size={18} color={Colors.textOnDarkMuted} />
                        )}
                    </Pressable>

                    <View
                        style={styles.connectionIndicator}
                        accessibilityLabel={`Realtime connection ${connectionStatus}`}
                    >
                        <View style={[styles.statusDot, {backgroundColor: statusColor}]} />
                    </View>
                </View>
            </View>

            <View style={styles.searchContainer}>
                <View style={styles.searchInputWrapper}>
                    <Ionicons name="search" size={16} color={Colors.textMuted} />
                    <TextInput
                        testID="channel-search-input"
                        style={styles.searchInput}
                        placeholder="Find channels or people..."
                        placeholderTextColor={Colors.textMuted}
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="search"
                    />
                    {searchQuery.length > 0 ? (
                        <Pressable
                            testID="channel-search-clear"
                            accessibilityRole="button"
                            accessibilityLabel="Clear search"
                            onPress={() => setSearchQuery('')}
                            style={styles.clearButton}
                        >
                            <Ionicons name="close-circle" size={17} color={Colors.textMuted} />
                        </Pressable>
                    ) : null}
                </View>
            </View>

            {isInitialLoading ? (
                <View style={styles.centeredState} testID="channels-loading">
                    <ActivityIndicator size="large" color={Colors.primary} />
                    <Text style={styles.stateBody}>Loading channels...</Text>
                </View>
            ) : error && activeTeamChannels.length === 0 ? (
                <View style={styles.centeredState} testID="channels-error">
                    <Ionicons name="alert-circle-outline" size={36} color={Colors.error} />
                    <Text style={styles.stateTitle}>Unable to load channels</Text>
                    <Text style={styles.stateBody}>{error}</Text>
                    <Pressable
                        testID="channels-retry-button"
                        accessibilityRole="button"
                        onPress={() => {
                            void refresh();
                        }}
                        style={styles.retryButton}
                    >
                        <Text style={styles.retryButtonText}>Retry</Text>
                    </Pressable>
                </View>
            ) : (
                <SectionList<ChannelListItemModel, ChannelSection>
                    testID="channels-section-list"
                    sections={sections}
                    keyExtractor={(item) => item.channel.id}
                    stickySectionHeadersEnabled={false}
                    contentContainerStyle={
                        sections.length === 0 ? styles.emptyListContainer : styles.listContent
                    }
                    refreshControl={(
                        <RefreshControl
                            refreshing={isRefreshing}
                            onRefresh={() => {
                                void refresh();
                            }}
                            tintColor={Colors.primary}
                            colors={[Colors.primary]}
                        />
                    )}
                    renderSectionHeader={({section}) => (
                        <View
                            style={styles.sectionHeader}
                            testID={`channel-section-${section.key}`}
                        >
                            <Text style={styles.sectionHeaderText}>{section.title}</Text>
                            <Text style={styles.sectionCount}>{section.data.length}</Text>
                        </View>
                    )}
                    renderItem={({item}) => (
                        <ChannelListItem item={item} onPress={handleSelectChannel} />
                    )}
                    ListEmptyComponent={(
                        <View style={styles.centeredState} testID="channels-empty">
                            <Ionicons name="chatbubbles-outline" size={36} color={Colors.textMuted} />
                            <Text style={styles.stateTitle}>
                                {searchQuery.trim()
                                    ? 'No matching channels'
                                    : teams.length === 0
                                        ? 'No teams yet'
                                        : 'No channels in this team'}
                            </Text>
                            <Text style={styles.stateBody}>
                                {searchQuery.trim()
                                    ? `No channels or direct messages match "${searchQuery.trim()}".`
                                    : 'Pull down to refresh your workspace.'}
                            </Text>
                        </View>
                    )}
                />
            )}

            <TeamSwitcherModal
                visible={switcherVisible}
                teams={teams}
                activeTeamId={activeTeamId}
                teamUnreadsByTeam={teamUnreadsByTeam}
                onSelectTeam={handleSelectTeam}
                onClose={() => setSwitcherVisible(false)}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.background,
    },
    header: {
        backgroundColor: Colors.navy,
        paddingHorizontal: Spacing.lg,
        paddingBottom: Spacing.md,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: Spacing.md,
    },
    teamButton: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
        gap: Spacing.sm + 2,
        paddingVertical: Spacing.xs,
    },
    teamButtonPressed: {
        opacity: 0.8,
    },
    teamAvatar: {
        width: 32,
        height: 32,
        borderRadius: Radii.sm + 2,
        backgroundColor: Colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
    },
    teamAvatarText: {
        color: Colors.textOnDark,
        fontSize: 12,
        fontWeight: '700',
    },
    otherTeamUnreadDot: {
        position: 'absolute',
        top: -3,
        right: -3,
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: Colors.error,
        borderWidth: 2,
        borderColor: Colors.navy,
    },
    teamTitle: {
        color: Colors.textOnDark,
        fontSize: 18,
        fontWeight: '700',
        flexShrink: 1,
    },
    headerActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.xs,
    },
    refreshButton: {
        width: 32,
        height: 32,
        borderRadius: Radii.sm,
        alignItems: 'center',
        justifyContent: 'center',
    },
    connectionIndicator: {
        width: 28,
        height: 28,
        alignItems: 'center',
        justifyContent: 'center',
    },
    statusDot: {
        width: 9,
        height: 9,
        borderRadius: 4.5,
    },
    searchContainer: {
        backgroundColor: Colors.surface,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm + 2,
        borderBottomWidth: 1,
        borderBottomColor: Colors.divider,
    },
    searchInputWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.background,
        borderRadius: Radii.md,
        paddingHorizontal: Spacing.md,
        height: 38,
        gap: Spacing.sm,
    },
    searchInput: {
        flex: 1,
        fontSize: 14,
        color: Colors.textPrimary,
        paddingVertical: 0,
    },
    clearButton: {
        padding: 2,
    },
    listContent: {
        paddingBottom: Spacing.xl,
    },
    emptyListContainer: {
        flexGrow: 1,
    },
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: Colors.background,
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.lg,
        paddingBottom: Spacing.sm,
    },
    sectionHeaderText: {
        fontSize: 12,
        fontWeight: '700',
        color: Colors.textSecondary,
        textTransform: 'uppercase',
        letterSpacing: 0.6,
    },
    sectionCount: {
        fontSize: 12,
        fontWeight: '600',
        color: Colors.textMuted,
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
