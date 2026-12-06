import React, { useEffect } from 'react';
import { Alert } from 'react-native';

import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import HomeScreen from './screens/HomeScreen.js';
import CreateAlarmScreen from './screens/CreateAlarmScreen.js';
import MessagesScreen from './screens/MessagesScreen.js';
import AuthScreen from './screens/AuthScreen.js';
import SettingsScreen from './screens/SettingsScreen.js';

import { AuthProvider } from './context/AuthContext.js';
import { AlarmProvider } from './context/AlarmContext.js';
import { requestNotificationPermission } from './utils/notification.js';

const Stack = createNativeStackNavigator();

export default function App() {
  useEffect(() => {
    async function setupNotifications() {
      try {
        const granted = await requestNotificationPermission();

        console.log('Notification permission:', granted);

        if (!granted) {
          Alert.alert(
            'Notifications Disabled',
            'Allow notifications in your phone settings to receive alarm reminders.'
          );
        }
      } catch (error) {
        console.log('Notification setup error:', error);
      }
    }

    setupNotifications();
  }, []);

  return (
    <AuthProvider>
      <AlarmProvider>
        <NavigationContainer>
          <Stack.Navigator>
            <Stack.Screen
              name="Home"
              component={HomeScreen}
              options={{ title: 'Alarm Message App' }}
            />

            <Stack.Screen
              name="CreateAlarm"
              component={CreateAlarmScreen}
              options={{ title: 'Create / Edit Alarm' }}
            />

            <Stack.Screen
              name="Messages"
              component={MessagesScreen}
              options={{ title: 'WhatsApp Messages' }}
            />

            <Stack.Screen
              name="Auth"
              component={AuthScreen}
              options={{ title: 'Account Sign In' }}
            />

            <Stack.Screen
              name="Settings"
              component={SettingsScreen}
              options={{ title: 'Settings & Server' }}
            />
          </Stack.Navigator>
        </NavigationContainer>
      </AlarmProvider>
    </AuthProvider>
  );
}
