import React from 'react';
import {StyleSheet, Text, View} from 'react-native';

import {useAuth} from '../auth/AuthContext';
import {Colors, Radii, Spacing} from '../theme/colors';

export function ChannelsScreen(): React.JSX.Element {
    const {serverUrl, connectionStatus} = useAuth();

    return (
        <View style={styles.container}>
            <View style={styles.card}>
                <Text style={styles.badge}>Milestone 2</Text>
                <Text style={styles.title}>Teams & Channels</Text>
                <Text style={styles.body}>
                    Your teams, public and private channels, and direct messages will appear here.
                </Text>
                <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Server</Text>
                    <Text style={styles.metaValue} numberOfLines={1}>{serverUrl}</Text>
                </View>
                <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Realtime</Text>
                    <Text style={styles.metaValue}>{connectionStatus}</Text>
                </View>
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
        maxWidth: '70%',
    },
});
