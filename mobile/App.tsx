import {StatusBar} from 'expo-status-bar';
import React from 'react';
import {SafeAreaProvider} from 'react-native-safe-area-context';

import {AuthProvider} from './src/auth/AuthContext';
import {AppNavigator} from './src/navigation/AppNavigator';

export default function App(): React.JSX.Element {
    return (
        <SafeAreaProvider>
            <StatusBar style="light" />
            <AuthProvider>
                <AppNavigator />
            </AuthProvider>
        </SafeAreaProvider>
    );
}
