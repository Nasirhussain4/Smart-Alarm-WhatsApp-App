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

export default function AuthScreen({ navigation }) {
  const { apiBaseUrl, login, register } = useContext(AuthContext);

  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [serverUrl, setServerUrl] = useState(apiBaseUrl);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (mode === 'register' && name.trim().length < 2) {
      Alert.alert('Validation Error', 'Please enter your full name.');
      return;
    }

    if (!email.trim() || !password) {
      Alert.alert('Validation Error', 'Please enter email and password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password, serverUrl.trim());
        Alert.alert('Welcome Back', 'Signed in successfully!');
      } else {
        await register(name.trim(), email.trim(), password, serverUrl.trim());
        Alert.alert('Account Created', 'Registered and signed in successfully!');
      }
      navigation.goBack();
    } catch (error) {
      Alert.alert('Authentication Failed', error.message || 'Please check your credentials and server URL.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>
        {mode === 'login' ? 'Sign In' : 'Create Account'}
      </Text>
      <Text style={styles.subtitle}>
        Connect to the backend server to schedule automatic WhatsApp messages and sync alarms.
      </Text>

      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tab, mode === 'login' && styles.tabActive]}
          onPress={() => setMode('login')}
        >
          <Text style={[styles.tabText, mode === 'login' && styles.tabTextActive]}>
            Login
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, mode === 'register' && styles.tabActive]}
          onPress={() => setMode('register')}
        >
          <Text style={[styles.tabText, mode === 'register' && styles.tabTextActive]}>
            Register
          </Text>
        </TouchableOpacity>
      </View>

      {mode === 'register' && (
        <>
          <Text style={styles.label}>Full Name</Text>
          <TextInput
            style={styles.input}
            placeholder="Your name"
            value={name}
            onChangeText={setName}
          />
        </>
      )}

      <Text style={styles.label}>Email Address</Text>
      <TextInput
        style={styles.input}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        value={email}
        onChangeText={setEmail}
      />

      <Text style={styles.label}>Password</Text>
      <TextInput
        style={styles.input}
        placeholder="Minimum 6 characters"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />

      <Text style={styles.label}>Backend Server URL</Text>
      <TextInput
        style={styles.input}
        placeholder="http://10.0.2.2:5000"
        autoCapitalize="none"
        value={serverUrl}
        onChangeText={setServerUrl}
      />
      <Text style={styles.helper}>
        Android Emulator: http://10.0.2.2:5000 | Physical Phone on same Wi-Fi: http://YOUR_PC_IP:5000
      </Text>

      <TouchableOpacity
        style={styles.submitButton}
        onPress={handleSubmit}
        disabled={submitting}
      >
        <Text style={styles.submitText}>
          {submitting
            ? 'Please wait...'
            : mode === 'login'
            ? 'Sign In'
            : 'Create Account'}
        </Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    paddingBottom: 40,
  },
  heading: {
    fontSize: 26,
    fontWeight: 'bold',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    color: '#555',
    marginBottom: 20,
  },
  tabRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1976D2',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  tabActive: {
    backgroundColor: '#1976D2',
  },
  tabText: {
    color: '#1976D2',
    fontWeight: 'bold',
  },
  tabTextActive: {
    color: '#fff',
  },
  label: {
    fontSize: 14,
    fontWeight: 'bold',
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#aaa',
    borderRadius: 8,
    padding: 12,
    backgroundColor: '#fff',
  },
  helper: {
    fontSize: 11,
    color: '#666',
    marginTop: 4,
  },
  submitButton: {
    backgroundColor: '#1976D2',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 24,
  },
  submitText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
});
