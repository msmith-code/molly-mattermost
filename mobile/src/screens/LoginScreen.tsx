import React, {useState} from 'react';
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

import {MattermostApiError, normalizeServerUrl} from '../api/client';
import {useAuth} from '../auth/AuthContext';
import {Colors, Radii, Spacing} from '../theme/colors';

type FieldErrors = {
    serverUrl?: string;
    loginId?: string;
    password?: string;
};

export function LoginScreen(): React.JSX.Element {
    const {login, serverUrl: initialServerUrl} = useAuth();

    const [serverUrl, setServerUrl] = useState(initialServerUrl);
    const [loginId, setLoginId] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [focusedField, setFocusedField] = useState<'serverUrl' | 'loginId' | 'password' | null>(null);
    const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const validate = (): FieldErrors => {
        const errors: FieldErrors = {};

        if (!serverUrl.trim()) {
            errors.serverUrl = 'Enter your Mattermost server URL.';
        } else {
            try {
                normalizeServerUrl(serverUrl);
            } catch (err) {
                errors.serverUrl = err instanceof Error ? err.message : 'Enter a valid server URL.';
            }
        }

        if (!loginId.trim()) {
            errors.loginId = 'Enter your username or email.';
        }

        if (!password) {
            errors.password = 'Enter your password.';
        }

        return errors;
    };

    const handleSubmit = async () => {
        if (submitting) {
            return;
        }

        const errors = validate();
        setFieldErrors(errors);
        setSubmitError(null);

        if (Object.keys(errors).length > 0) {
            return;
        }

        setSubmitting(true);
        try {
            await login({
                serverUrl,
                loginId,
                password,
            });
        } catch (err) {
            if (err instanceof MattermostApiError) {
                setSubmitError(err.message);
            } else if (err instanceof Error) {
                setSubmitError(err.message);
            } else {
                setSubmitError('Unable to sign in. Please try again.');
            }
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <View style={styles.root}>
            <SafeAreaView style={styles.headerSafeArea} edges={['top']}>
                <View style={styles.brandHeader}>
                    <View style={styles.logoMark} accessibilityElementsHidden={true}>
                        <View style={styles.logoRing} />
                        <View style={styles.logoNeedle} />
                    </View>
                    <Text style={styles.brandTitle}>Mattermost</Text>
                    <Text style={styles.brandSubtitle}>
                        Sign in to connect to your workspace
                    </Text>
                </View>
            </SafeAreaView>

            <KeyboardAvoidingView
                style={styles.flex}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
                <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    keyboardShouldPersistTaps="handled"
                >
                    <View style={styles.card}>
                        <Text style={styles.cardHeading}>Server & Credentials</Text>

                        {submitError ? (
                            <View
                                style={styles.errorBanner}
                                accessibilityRole="alert"
                                testID="login-error-banner"
                            >
                                <Text style={styles.errorBannerText}>{submitError}</Text>
                            </View>
                        ) : null}

                        <View style={styles.fieldGroup}>
                            <Text style={styles.label}>Server URL</Text>
                            <TextInput
                                testID="server-url-input"
                                style={[
                                    styles.input,
                                    focusedField === 'serverUrl' && styles.inputFocused,
                                    fieldErrors.serverUrl ? styles.inputError : null,
                                ]}
                                placeholder="https://chat.example.com"
                                placeholderTextColor={Colors.textMuted}
                                value={serverUrl}
                                onChangeText={(text) => {
                                    setServerUrl(text);
                                    if (fieldErrors.serverUrl) {
                                        setFieldErrors((prev) => ({...prev, serverUrl: undefined}));
                                    }
                                }}
                                onFocus={() => setFocusedField('serverUrl')}
                                onBlur={() => setFocusedField(null)}
                                autoCapitalize="none"
                                autoCorrect={false}
                                keyboardType="url"
                                textContentType="URL"
                                returnKeyType="next"
                                editable={!submitting}
                            />
                            {fieldErrors.serverUrl ? (
                                <Text style={styles.fieldErrorText} testID="server-url-error">
                                    {fieldErrors.serverUrl}
                                </Text>
                            ) : null}
                        </View>

                        <View style={styles.fieldGroup}>
                            <Text style={styles.label}>Username or Email</Text>
                            <TextInput
                                testID="login-id-input"
                                style={[
                                    styles.input,
                                    focusedField === 'loginId' && styles.inputFocused,
                                    fieldErrors.loginId ? styles.inputError : null,
                                ]}
                                placeholder="name@company.com"
                                placeholderTextColor={Colors.textMuted}
                                value={loginId}
                                onChangeText={(text) => {
                                    setLoginId(text);
                                    if (fieldErrors.loginId) {
                                        setFieldErrors((prev) => ({...prev, loginId: undefined}));
                                    }
                                }}
                                onFocus={() => setFocusedField('loginId')}
                                onBlur={() => setFocusedField(null)}
                                autoCapitalize="none"
                                autoCorrect={false}
                                keyboardType="email-address"
                                textContentType="username"
                                returnKeyType="next"
                                editable={!submitting}
                            />
                            {fieldErrors.loginId ? (
                                <Text style={styles.fieldErrorText} testID="login-id-error">
                                    {fieldErrors.loginId}
                                </Text>
                            ) : null}
                        </View>

                        <View style={styles.fieldGroup}>
                            <View style={styles.passwordLabelRow}>
                                <Text style={styles.label}>Password</Text>
                                <Pressable
                                    onPress={() => setShowPassword((prev) => !prev)}
                                    hitSlop={8}
                                    disabled={submitting}
                                    accessibilityRole="button"
                                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                                >
                                    <Text style={styles.togglePasswordText}>
                                        {showPassword ? 'Hide' : 'Show'}
                                    </Text>
                                </Pressable>
                            </View>
                            <TextInput
                                testID="password-input"
                                style={[
                                    styles.input,
                                    focusedField === 'password' && styles.inputFocused,
                                    fieldErrors.password ? styles.inputError : null,
                                ]}
                                placeholder="Enter your password"
                                placeholderTextColor={Colors.textMuted}
                                value={password}
                                onChangeText={(text) => {
                                    setPassword(text);
                                    if (fieldErrors.password) {
                                        setFieldErrors((prev) => ({...prev, password: undefined}));
                                    }
                                }}
                                onFocus={() => setFocusedField('password')}
                                onBlur={() => setFocusedField(null)}
                                secureTextEntry={!showPassword}
                                autoCapitalize="none"
                                autoCorrect={false}
                                textContentType="password"
                                returnKeyType="done"
                                onSubmitEditing={() => {
                                    void handleSubmit();
                                }}
                                editable={!submitting}
                            />
                            {fieldErrors.password ? (
                                <Text style={styles.fieldErrorText} testID="password-error">
                                    {fieldErrors.password}
                                </Text>
                            ) : null}
                        </View>

                        <Pressable
                            testID="sign-in-button"
                            accessibilityRole="button"
                            accessibilityState={{disabled: submitting, busy: submitting}}
                            disabled={submitting}
                            onPress={() => {
                                void handleSubmit();
                            }}
                            style={({pressed}) => [
                                styles.submitButton,
                                pressed && !submitting ? styles.submitButtonPressed : null,
                                submitting ? styles.submitButtonDisabled : null,
                            ]}
                        >
                            {submitting ? (
                                <View style={styles.loadingRow}>
                                    <ActivityIndicator color={Colors.textOnDark} size="small" />
                                    <Text style={styles.submitButtonText}>Signing in...</Text>
                                </View>
                            ) : (
                                <Text style={styles.submitButtonText}>Sign In</Text>
                            )}
                        </Pressable>
                    </View>

                    <Text style={styles.footerNote}>
                        Your session token is stored securely on this device.
                    </Text>
                </ScrollView>
            </KeyboardAvoidingView>
        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
        backgroundColor: Colors.background,
    },
    flex: {
        flex: 1,
    },
    headerSafeArea: {
        backgroundColor: Colors.navy,
    },
    brandHeader: {
        backgroundColor: Colors.navy,
        paddingHorizontal: Spacing.xl,
        paddingTop: Spacing.xl,
        paddingBottom: Spacing.xxl + Spacing.sm,
        alignItems: 'center',
    },
    logoMark: {
        width: 52,
        height: 52,
        borderRadius: 26,
        backgroundColor: Colors.navyDark,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: Spacing.md,
        borderWidth: 2,
        borderColor: 'rgba(255, 255, 255, 0.2)',
    },
    logoRing: {
        width: 28,
        height: 28,
        borderRadius: 14,
        borderWidth: 4,
        borderColor: Colors.textOnDark,
    },
    logoNeedle: {
        position: 'absolute',
        width: 5,
        height: 14,
        borderRadius: 3,
        backgroundColor: Colors.textOnDark,
        top: 10,
        right: 15,
        transform: [{rotate: '28deg'}],
    },
    brandTitle: {
        fontSize: 26,
        fontWeight: '700',
        color: Colors.textOnDark,
        letterSpacing: -0.3,
    },
    brandSubtitle: {
        marginTop: Spacing.xs,
        fontSize: 14,
        color: Colors.textOnDarkMuted,
        textAlign: 'center',
    },
    scrollContent: {
        paddingHorizontal: Spacing.lg,
        paddingBottom: Spacing.xxl,
    },
    card: {
        marginTop: -Spacing.lg,
        backgroundColor: Colors.surface,
        borderRadius: Radii.lg,
        padding: Spacing.xl,
        borderWidth: 1,
        borderColor: Colors.divider,
        shadowColor: '#0F172A',
        shadowOpacity: 0.08,
        shadowRadius: 12,
        shadowOffset: {width: 0, height: 4},
        elevation: 3,
    },
    cardHeading: {
        fontSize: 18,
        fontWeight: '600',
        color: Colors.textPrimary,
        marginBottom: Spacing.lg,
    },
    errorBanner: {
        backgroundColor: Colors.errorBg,
        borderColor: Colors.errorBorder,
        borderWidth: 1,
        borderRadius: Radii.md,
        padding: Spacing.md,
        marginBottom: Spacing.lg,
    },
    errorBannerText: {
        color: Colors.error,
        fontSize: 13,
        lineHeight: 18,
        fontWeight: '500',
    },
    fieldGroup: {
        marginBottom: Spacing.lg,
    },
    passwordLabelRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    label: {
        fontSize: 13,
        fontWeight: '600',
        color: Colors.textPrimary,
        marginBottom: Spacing.xs + 2,
    },
    togglePasswordText: {
        fontSize: 13,
        fontWeight: '600',
        color: Colors.primary,
        marginBottom: Spacing.xs + 2,
    },
    input: {
        height: 46,
        borderWidth: 1,
        borderColor: Colors.border,
        borderRadius: Radii.md,
        paddingHorizontal: Spacing.md,
        fontSize: 15,
        color: Colors.textPrimary,
        backgroundColor: Colors.surface,
    },
    inputFocused: {
        borderColor: Colors.borderFocused,
    },
    inputError: {
        borderColor: Colors.error,
    },
    fieldErrorText: {
        marginTop: Spacing.xs,
        fontSize: 12,
        color: Colors.error,
    },
    submitButton: {
        height: 48,
        borderRadius: Radii.md,
        backgroundColor: Colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: Spacing.xs,
    },
    submitButtonPressed: {
        backgroundColor: Colors.primaryPressed,
    },
    submitButtonDisabled: {
        opacity: 0.75,
    },
    loadingRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
    },
    submitButtonText: {
        color: Colors.textOnDark,
        fontSize: 16,
        fontWeight: '600',
    },
    footerNote: {
        marginTop: Spacing.lg,
        fontSize: 12,
        color: Colors.textSecondary,
        textAlign: 'center',
    },
});
