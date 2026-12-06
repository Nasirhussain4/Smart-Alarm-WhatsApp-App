import React, { useContext, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
} from 'react-native';
import { AuthContext } from '../context/AuthContext';
import { AlarmContext } from '../context/AlarmContext';
import { api } from '../utils/api';
import { scheduleTestNotification } from '../utils/notification';

export default function SettingsScreen({ navigation }) {
  const { user, isAuthenticated, apiBaseUrl, updateApiBaseUrl, logout } =
    useContext(AuthContext);
  const { syncAlarmsFromBackend } = useContext(AlarmContext);

  const [urlInput, setUrlInput] = useState(apiBaseUrl);
  const [healthResult, setHealthResult] = useState(null);
  const [testingHealth, setTestingHealth] = useState(false);

  const handleSaveUrl = async () => {
    const saved = await updateApiBaseUrl(urlInput);
    setUrlInput(saved);
    Alert.alert('Saved', `Backend URL set to ${saved}`);
  };

  const handleTestConnection = async () => {
    setTestingHealth(true);
    setHealthResult(null);
    try {
      const saved = await updateApiBaseUrl(urlInput);
      setUrlInput(saved);
      const data = await api.checkHealth(saved);
      setHealthResult({ ok: true, data });
    } catch (error) {
      setHealthResult({ ok: false, error: error.message });
    } finally {
      setTestingHealth(false);
    }
  };

  const handleTestNotification = async () => {
    try {
      await scheduleTestNotification();
      Alert.alert('Scheduled', 'A test local notification will appear in 5 seconds.');
    } catch (error) {
      Alert.alert('Notification Error', error.message);
    }
  };

  const handleLogout = async () => {
    await logout();
    Alert.alert('Signed Out', 'You have been signed out.');
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>Settings & Backend</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Account Status</Text>
        {isAuthenticated ? (
          <>
            <Text style={styles.info}>Name: {user?.name}</Text>
            <Text style={styles.info}>Email: {user?.email}</Text>
            <View style={styles.rowButtons}>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={syncAlarmsFromBackend}
              >
                <Text style={styles.btnText}>Sync Alarms</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.dangerBtn}
                onPress={handleLogout}
              >
                <Text style={styles.btnText}>Sign Out</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <>
            <Text style={styles.info}>
              You are currently in offline mode. Sign in to enable automatic WhatsApp message scheduling and cloud sync.
            </Text>
            <TouchableOpacity
              style={[styles.primaryBtn, { marginTop: 12 }]}
              onPress={() => navigation.navigate('Auth')}
            >
              <Text style={styles.btnText}>Sign In / Create Account</Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Backend Server Configuration</Text>
        <Text style={styles.helper}>
          Android Emulator: http://10.0.2.2:5000{'\n'}
          Physical Phone (same Wi-Fi): http://YOUR_PC_LAN_IP:5000
        </Text>
        <TextInput
          style={styles.input}
          value={urlInput}
          onChangeText={setUrlInput}
          autoCapitalize="none"
          placeholder="http://10.0.2.2:5000"
        />

        <View style={styles.rowButtons}>
          <TouchableOpacity style={styles.secondaryBtn} onPress={handleSaveUrl}>
            <Text style={styles.btnText}>Save URL</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleTestConnection}
            disabled={testingHealth}
          >
            <Text style={styles.btnText}>
              {testingHealth ? 'Checking...' : 'Test Connection'}
            </Text>
          </TouchableOpacity>
        </View>

        {healthResult && (
          <View
            style={[
              styles.healthBox,
              healthResult.ok ? styles.healthOk : styles.healthFail,
            ]}
          >
            {healthResult.ok ? (
              <Text style={styles.healthText}>
                Connected!{'\n'}
                Database: {healthResult.data.database}{'\n'}
                WhatsApp API Configured: {healthResult.data.whatsappConfigured ? 'Yes' : 'No (use .env or Dry-Run)'}{'\n'}
                Dry-Run Mode: {healthResult.data.whatsappDryRun ? 'ON' : 'OFF'}{'\n'}
                Scheduler Running: {healthResult.data.scheduler?.running ? 'Yes' : 'No'}
              </Text>
            ) : (
              <Text style={styles.healthText}>
                Connection Failed: {healthResult.error}
              </Text>
            )}
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Local Notification Diagnostics</Text>
        <Text style={styles.info}>
          Verify Android notification channel and permissions are working properly.
        </Text>
        <TouchableOpacity
          style={[styles.greenBtn, { marginTop: 10 }]}
          onPress={handleTestNotification}
        >
          <Text style={styles.btnText}>Send 5-Second Test Notification</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 18,
    paddingBottom: 40,
  },
  heading: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 14,
  },
  card: {
    backgroundColor: '#f5f5f5',
    padding: 15,
    borderRadius: 10,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  info: {
    fontSize: 14,
    color: '#333',
    marginBottom: 4,
  },
  helper: {
    fontSize: 12,
    color: '#555',
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#aaa',
    borderRadius: 8,
    padding: 10,
    backgroundColor: '#fff',
    marginBottom: 12,
  },
  rowButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: '#1976D2',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: '#455a64',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  dangerBtn: {
    flex: 1,
    backgroundColor: '#e53935',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  greenBtn: {
    backgroundColor: '#2e7d32',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  btnText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  healthBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
  },
  healthOk: {
    backgroundColor: '#e8f5e9',
  },
  healthFail: {
    backgroundColor: '#ffebee',
  },
  healthText: {
    fontSize: 13,
    color: '#222',
  },
});
