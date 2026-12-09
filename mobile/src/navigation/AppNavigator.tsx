import {Ionicons} from '@expo/vector-icons';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import React from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';

import {useAuth} from '../auth/AuthContext';
import {AccountScreen} from '../screens/AccountScreen';
import {ChannelScreen} from '../screens/ChannelScreen';
import {ChannelsScreen} from '../screens/ChannelsScreen';
import {LoginScreen} from '../screens/LoginScreen';
import {ThreadScreen} from '../screens/ThreadScreen';
import {ThreadsScreen} from '../screens/ThreadsScreen';
import {WorkspaceProvider, useWorkspace} from '../store/WorkspaceContext';
import {Colors, Spacing} from '../theme/colors';

export type AuthStackParamList = {
    Login: undefined;
};

export type ChannelsStackParamList = {
    ChannelsList: undefined;
    ChannelDetail: {channelId: string};
    ThreadDetail: {channelId: string; rootId: string};
};

export type MainTabParamList = {
    Channels: undefined;
    Threads: undefined;
    Account: undefined;
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const ChannelsStack = createNativeStackNavigator<ChannelsStackParamList>();
const MainTabs = createBottomTabNavigator<MainTabParamList>();

function ChannelsStackNavigator(): React.JSX.Element {
    return (
        <ChannelsStack.Navigator
            screenOptions={{
                headerStyle: {backgroundColor: Colors.navy},
                headerTintColor: Colors.textOnDark,
                headerTitleStyle: {fontWeight: '600'},
            }}
        >
            <ChannelsStack.Screen
                name="ChannelsList"
                component={ChannelsScreen}
                options={{headerShown: false}}
            />
            <ChannelsStack.Screen
                name="ChannelDetail"
                component={ChannelScreen}
                options={{title: 'Channel'}}
            />
            <ChannelsStack.Screen
                name="ThreadDetail"
                component={ThreadScreen}
                options={{title: 'Thread'}}
            />
        </ChannelsStack.Navigator>
    );
}

function MainTabNavigatorContent(): React.JSX.Element {
    const {activeTeamMentionCount} = useWorkspace();

    return (
        <MainTabs.Navigator
            screenOptions={({route}) => ({
                headerStyle: {backgroundColor: Colors.navy},
                headerTintColor: Colors.textOnDark,
                headerTitleStyle: {fontWeight: '600'},
                tabBarActiveTintColor: Colors.primary,
                tabBarInactiveTintColor: Colors.textSecondary,
                tabBarStyle: {
                    backgroundColor: Colors.surface,
                    borderTopColor: Colors.divider,
                },
                tabBarIcon: ({color, size, focused}) => {
                    const routeName: keyof MainTabParamList = route.name;
                    let iconName: keyof typeof Ionicons.glyphMap;
                    switch (routeName) {
                    case 'Channels':
                        iconName = focused ? 'chatbubbles' : 'chatbubbles-outline';
                        break;
                    case 'Threads':
                        iconName = focused ? 'chatbox-ellipses' : 'chatbox-ellipses-outline';
                        break;
                    case 'Account':
                        iconName = focused ? 'person-circle' : 'person-circle-outline';
                        break;
                    default: {
                        const exhaustive: never = routeName;
                        throw new Error(`Unhandled tab route: ${exhaustive}`);
                    }
                    }
                    return <Ionicons name={iconName} size={size} color={color} />;
                },
            })}
        >
            <MainTabs.Screen
                name="Channels"
                component={ChannelsStackNavigator}
                options={{
                    headerShown: false,
                    tabBarBadge: activeTeamMentionCount > 0 ? activeTeamMentionCount : undefined,
                }}
            />
            <MainTabs.Screen name="Threads" component={ThreadsScreen} />
            <MainTabs.Screen name="Account" component={AccountScreen} />
        </MainTabs.Navigator>
    );
}

function MainTabNavigator(): React.JSX.Element {
    return (
        <WorkspaceProvider>
            <MainTabNavigatorContent />
        </WorkspaceProvider>
    );
}

export function AppNavigator(): React.JSX.Element {
    const {status} = useAuth();

    if (status === 'restoring') {
        return (
            <View style={styles.splash} testID="auth-restoring-screen">
                <ActivityIndicator size="large" color={Colors.textOnDark} />
                <Text style={styles.splashText}>Restoring session...</Text>
            </View>
        );
    }

    return (
        <NavigationContainer>
            {status === 'authenticated' ? (
                <MainTabNavigator />
            ) : (
                <AuthStack.Navigator screenOptions={{headerShown: false}}>
                    <AuthStack.Screen name="Login" component={LoginScreen} />
                </AuthStack.Navigator>
            )}
        </NavigationContainer>
    );
}

const styles = StyleSheet.create({
    splash: {
        flex: 1,
        backgroundColor: Colors.navy,
        alignItems: 'center',
        justifyContent: 'center',
        gap: Spacing.md,
    },
    splashText: {
        color: Colors.textOnDark,
        fontSize: 15,
        fontWeight: '500',
    },
});
