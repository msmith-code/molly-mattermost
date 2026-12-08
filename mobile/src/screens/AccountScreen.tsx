import React, {useState} from 'react';
import {ActivityIndicator, Pressable, StyleSheet, Text, View} from 'react-native';

import {useAuth} from '../auth/AuthContext';
import {Colors, Radii, Spacing} from '../theme/colors';

function getInitials(firstName: string, lastName: string, username: string): string {
    const combined = `${firstName} ${lastName}`.trim();
    if (combined) {
        return combined
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase() ?? '')
            .join('');
    }
    return (username.slice(0, 2) || 'MM').toUpperCase();
}

export function AccountScreen(): React.JSX.Element {
    const {user, serverUrl, connectionStatus, logout} = useAuth();
    const [signingOut, setSigningOut] = useState(false);

    const displayName = user
        ? (`${user.first_name} ${user.last_name}`.trim() || user.nickname || user.username)
        : 'Unknown User';

    const initials = user
        ? getInitials(user.first_name, user.last_name, user.username)
        : 'MM';

    const statusColor = connectionStatus === 'connected'
        ? Colors.success
        : connectionStatus === 'disconnected'
            ? Colors.error
            : Colors.warning;

    const handleLogout = async () => {
        if (signingOut) {
            return;
        }
        setSigningOut(true);
        try {
            await logout();
        } finally {
            setSigningOut(false);
        }
    };

    return (
        <View style={styles.container}>
            <View style={styles.profileCard}>
                <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{initials}</Text>
                </View>
                <Text style={styles.displayName}>{displayName}</Text>
                {user ? <Text style={styles.username}>@{user.username}</Text> : null}
                {user?.email ? <Text style={styles.email}>{user.email}</Text> : null}
            </View>

            <View style={styles.infoCard}>
                <View style={styles.row}>
                    <Text style={styles.rowLabel}>Server</Text>
                    <Text style={styles.rowValue} numberOfLines={1}>{serverUrl}</Text>
                </View>
                <View style={[styles.row, styles.rowBorder]}>
                    <Text style={styles.rowLabel}>WebSocket</Text>
                    <View style={styles.statusPill}>
                        <View style={[styles.statusDot, {backgroundColor: statusColor}]} />
                        <Text style={styles.rowValue} numberOfLines={1}>{connectionStatus}</Text>
                    </View>
                </View>
            </View>

            <Pressable
                testID="logout-button"
                accessibilityRole="button"
                disabled={signingOut}
                onPress={() => {
                    void handleLogout();
                }}
                style={({pressed}) => [
                    styles.logoutButton,
                    pressed && !signingOut ? styles.logoutButtonPressed : null,
                ]}
            >
                {signingOut ? (
                    <ActivityIndicator color={Colors.error} size="small" />
                ) : (
                    <Text style={styles.logoutButtonText}>Sign Out</Text>
                )}
            </Pressable>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.background,
        padding: Spacing.lg,
        gap: Spacing.lg,
    },
    profileCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radii.lg,
        padding: Spacing.xl,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: Colors.divider,
    },
    avatar: {
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: Colors.navy,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: Spacing.md,
    },
    avatarText: {
        color: Colors.textOnDark,
        fontSize: 22,
        fontWeight: '700',
    },
    displayName: {
        fontSize: 19,
        fontWeight: '700',
        color: Colors.textPrimary,
    },
    username: {
        marginTop: Spacing.xs,
        fontSize: 14,
        color: Colors.textSecondary,
        fontWeight: '500',
    },
    email: {
        marginTop: Spacing.xs,
        fontSize: 13,
        color: Colors.textMuted,
    },
    infoCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radii.lg,
        paddingHorizontal: Spacing.lg,
        borderWidth: 1,
        borderColor: Colors.divider,
    },
    row: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: Spacing.md + 2,
    },
    rowBorder: {
        borderTopWidth: 1,
        borderTopColor: Colors.divider,
    },
    rowLabel: {
        fontSize: 14,
        color: Colors.textSecondary,
        fontWeight: '500',
    },
    rowValue: {
        fontSize: 14,
        color: Colors.textPrimary,
        fontWeight: '600',
        maxWidth: '68%',
    },
    statusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.xs + 2,
        flexShrink: 0,
    },
    statusDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
    },
    logoutButton: {
        height: 48,
        borderRadius: Radii.md,
        backgroundColor: Colors.surface,
        borderWidth: 1,
        borderColor: Colors.errorBorder,
        alignItems: 'center',
        justifyContent: 'center',
    },
    logoutButtonPressed: {
        backgroundColor: Colors.errorBg,
    },
    logoutButtonText: {
        color: Colors.error,
        fontSize: 15,
        fontWeight: '600',
    },
});
