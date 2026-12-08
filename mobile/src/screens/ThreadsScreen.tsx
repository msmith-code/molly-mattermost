import React from 'react';
import {StyleSheet, Text, View} from 'react-native';

import {Colors, Radii, Spacing} from '../theme/colors';

export function ThreadsScreen(): React.JSX.Element {
    return (
        <View style={styles.container}>
            <View style={styles.card}>
                <Text style={styles.badge}>Milestone 4</Text>
                <Text style={styles.title}>Followed Threads</Text>
                <Text style={styles.body}>
                    Conversations you participate in or follow will be collected here for quick replies.
                </Text>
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
    },
});
