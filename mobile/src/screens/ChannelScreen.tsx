import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import React, {useEffect} from 'react';
import {StyleSheet, Text, View} from 'react-native';

import type {ChannelType} from '../api/types';
import {useAuth} from '../auth/AuthContext';
import type {ChannelsStackParamList} from '../navigation/AppNavigator';
import {getChannelDisplayName} from '../store/channelUtils';
import {useWorkspace} from '../store/WorkspaceContext';
import {Colors, Radii, Spacing} from '../theme/colors';

export type ChannelScreenProps = NativeStackScreenProps<ChannelsStackParamList, 'ChannelDetail'>;

function getChannelTypeLabel(channelType: ChannelType): string {
    switch (channelType) {
    case 'O':
        return 'Public Channel';
    case 'P':
        return 'Private Channel';
    case 'D':
        return 'Direct Message';
    case 'G':
        return 'Group Message';
    default: {
        const exhaustive: never = channelType;
        throw new Error(`Unhandled channel type: ${exhaustive}`);
    }
    }
}

export function ChannelScreen({route, navigation}: ChannelScreenProps): React.JSX.Element {
    const {channelId} = route.params;
    const {user, connectionStatus} = useAuth();
    const {channelsById, usersById, setActiveChannelId} = useWorkspace();

    const channel = channelsById[channelId];
    const displayName = channel ? getChannelDisplayName(channel, user, usersById) : 'Channel';
    const headerTitle = channel?.type === 'O' ? `# ${displayName}` : displayName;

    useEffect(() => {
        navigation.setOptions({title: headerTitle});
    }, [headerTitle, navigation]);

    useEffect(() => {
        setActiveChannelId(channelId);
        return () => {
            setActiveChannelId(null);
        };
    }, [channelId, setActiveChannelId]);

    return (
        <View style={styles.container} testID="channel-detail-screen">
            <View style={styles.card}>
                <Text style={styles.badge}>Milestone 3</Text>
                <Text style={styles.title}>{headerTitle}</Text>
                <Text style={styles.body}>
                    {channel?.purpose || channel?.header || 'Channel timeline, message composer, and emoji reactions will appear here.'}
                </Text>

                {channel ? (
                    <View style={styles.metaList}>
                        <View style={styles.metaRow}>
                            <Text style={styles.metaLabel}>Type</Text>
                            <Text style={styles.metaValue}>{getChannelTypeLabel(channel.type)}</Text>
                        </View>
                        <View style={styles.metaRow}>
                            <Text style={styles.metaLabel}>Messages</Text>
                            <Text style={styles.metaValue}>{channel.total_msg_count ?? 0}</Text>
                        </View>
                        <View style={styles.metaRow}>
                            <Text style={styles.metaLabel}>Realtime</Text>
                            <Text style={styles.metaValue}>{connectionStatus}</Text>
                        </View>
                    </View>
                ) : null}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.background,
        padding: Spacing.lg,
        justifyContent: 'center',
    },
    card: {
        backgroundColor: Colors.surface,
        borderRadius: Radii.lg,
        padding: Spacing.xl,
        borderWidth: 1,
        borderColor: Colors.divider,
    },
    badge: {
        alignSelf: 'flex-start',
        backgroundColor: Colors.primarySoft,
        color: Colors.primary,
        fontSize: 12,
        fontWeight: '600',
        paddingHorizontal: Spacing.sm + 2,
        paddingVertical: Spacing.xs,
        borderRadius: Radii.pill,
        marginBottom: Spacing.md,
        overflow: 'hidden',
    },
    title: {
        fontSize: 20,
        fontWeight: '700',
        color: Colors.textPrimary,
        marginBottom: Spacing.sm,
    },
    body: {
        fontSize: 14,
        lineHeight: 20,
        color: Colors.textSecondary,
        marginBottom: Spacing.lg,
    },
    metaList: {
        marginTop: Spacing.xs,
    },
    metaRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: Spacing.sm,
        borderTopWidth: 1,
        borderTopColor: Colors.divider,
    },
    metaLabel: {
        fontSize: 13,
        color: Colors.textSecondary,
        fontWeight: '500',
    },
    metaValue: {
        fontSize: 13,
        color: Colors.textPrimary,
        fontWeight: '600',
    },
});
