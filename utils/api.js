import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const API_URL_STORAGE_KEY = 'api_base_url';

export function getDefaultApiBaseUrl() {
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:5000';
  }
  return 'http://localhost:5000';
}

export async function getStoredApiBaseUrl() {
  const saved = await AsyncStorage.getItem(API_URL_STORAGE_KEY);
  return saved?.trim() || getDefaultApiBaseUrl();
}

export async function setStoredApiBaseUrl(url) {
  const cleaned = String(url || '').trim().replace(/\/+$/, '');
  if (!cleaned) {
    await AsyncStorage.removeItem(API_URL_STORAGE_KEY);
    return getDefaultApiBaseUrl();
  }
  await AsyncStorage.setItem(API_URL_STORAGE_KEY, cleaned);
  return cleaned;
}

async function apiRequest(path, { method = 'GET', body, token, baseUrl, timeoutMs = 10000 } = {}) {
  const resolvedBaseUrl = (baseUrl || (await getStoredApiBaseUrl())).replace(/\/+$/, '');
  const url = `${resolvedBaseUrl}${path}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = {
    'Content-Type': 'application/json',
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const err = new Error(data?.error || `Request failed (${response.status})`);
      err.status = response.status;
      err.data = data;
      throw err;
    }

    return data;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error(`Request timed out connecting to ${resolvedBaseUrl}`);
    }
    if (error.message === 'Network request failed') {
      throw new Error(
        `Cannot reach backend at ${resolvedBaseUrl}. Make sure the Node.js server is running and the URL in Settings is correct.`
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  checkHealth: (baseUrl) => apiRequest('/api/health', { baseUrl }),

  // Auth
  register: (payload, baseUrl) =>
    apiRequest('/api/users/register', { method: 'POST', body: payload, baseUrl }),
  login: (payload, baseUrl) =>
    apiRequest('/api/users/login', { method: 'POST', body: payload, baseUrl }),
  getProfile: (token) =>
    apiRequest('/api/users/me', { token }),

  // Alarms
  getAlarms: (token) =>
    apiRequest('/api/alarms', { token }),
  createAlarm: (token, payload) =>
    apiRequest('/api/alarms', { method: 'POST', body: payload, token }),
  updateAlarm: (token, id, payload) =>
    apiRequest(`/api/alarms/${id}`, { method: 'PUT', body: payload, token }),
  toggleAlarm: (token, id, active) =>
    apiRequest(`/api/alarms/${id}/toggle`, { method: 'PATCH', body: { active }, token }),
  deleteAlarm: (token, id) =>
    apiRequest(`/api/alarms/${id}`, { method: 'DELETE', token }),

  // Scheduled WhatsApp Messages & History
  getScheduledMessages: (token, status) =>
    apiRequest(status ? `/api/messages?status=${encodeURIComponent(status)}` : '/api/messages', { token }),
  createScheduledMessage: (token, payload) =>
    apiRequest('/api/messages', { method: 'POST', body: payload, token }),
  updateScheduledMessage: (token, id, payload) =>
    apiRequest(`/api/messages/${id}`, { method: 'PUT', body: payload, token }),
  cancelScheduledMessage: (token, id) =>
    apiRequest(`/api/messages/${id}/cancel`, { method: 'POST', token }),
  retryScheduledMessage: (token, id) =>
    apiRequest(`/api/messages/${id}/retry`, { method: 'POST', token }),
  deleteScheduledMessage: (token, id) =>
    apiRequest(`/api/messages/${id}`, { method: 'DELETE', token }),
  sendTestMessage: (token, payload) =>
    apiRequest('/api/messages/send-test', { method: 'POST', body: payload, token }),
  getMessageHistory: (token) =>
    apiRequest('/api/messages/history', { token }),
  manageOptOut: (token, payload) =>
    apiRequest('/api/messages/opt-out', { method: 'POST', body: payload, token }),
  getOptOuts: (token) =>
    apiRequest('/api/messages/opt-outs', { token }),
  triggerSchedulerRun: (token) =>
    apiRequest('/api/messages/scheduler/run', { method: 'POST', token }),
};
