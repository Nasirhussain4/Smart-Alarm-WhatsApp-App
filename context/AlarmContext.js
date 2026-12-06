import React, {
  createContext,
  useState,
  useEffect,
  useContext,
  useCallback,
} from 'react';

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  scheduleAlarmNotification,
  cancelNotificationsForAlarm,
  getScheduledNotifications,
} from '../utils/notification';
import { api } from '../utils/api';
import { AuthContext } from './AuthContext';

export const AlarmContext = createContext();

// Convert old date + time fields into scheduledAt
function normalizeAlarm(alarm) {
  const base = {
    repeatType: 'once',
    selectedDays: [],
    autoSendWhatsApp: false,
    consentConfirmed: false,
    ...alarm,
  };

  if (base.scheduledAt) {
    const existingDate = new Date(base.scheduledAt);

    if (!isNaN(existingDate.getTime())) {
      return {
        ...base,
        scheduledAt: existingDate.toISOString(),
      };
    }
  }

  if (!base.date || !base.time) {
    return base;
  }

  const date = new Date(base.date);

  if (isNaN(date.getTime())) {
    return base;
  }

  const match = base.time.match(
    /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i
  );

  if (!match) {
    return base;
  }

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] || 0);
  const period = match[4]?.toUpperCase();

  if (period === 'PM' && hours !== 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;

  if (
    hours > 23 ||
    minutes > 59 ||
    seconds > 59
  ) {
    return base;
  }

  date.setHours(hours, minutes, seconds, 0);

  return {
    ...base,
    scheduledAt: date.toISOString(),
  };
}

export function AlarmProvider({ children }) {
  const [alarms, setAlarms] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const { token } = useContext(AuthContext);

  // Save alarms locally
  const saveAlarms = async (updatedAlarms) => {
    await AsyncStorage.setItem(
      'alarms',
      JSON.stringify(updatedAlarms)
    );

    setAlarms(updatedAlarms);
  };

  // Schedule notification safely
  const scheduleForAlarm = async (alarm) => {
    if (!alarm.active || !alarm.scheduledAt) return [];

    try {
      return await scheduleAlarmNotification(alarm);
    } catch (error) {
      console.log(
        'Alarm notification error:',
        alarm.id,
        error.message || error
      );

      return [];
    }
  };

  // Cancel notifications belonging to an alarm
  const cancelAlarm = async (alarmId) => {
    try {
      await cancelNotificationsForAlarm(alarmId);
    } catch (error) {
      console.log('Cancellation error:', error);
    }
  };

  // Restore alarms when app starts
  const loadAlarms = useCallback(async () => {
    try {
      const saved = await AsyncStorage.getItem('alarms');

      if (!saved) {
        setAlarms([]);
        return;
      }

      const savedAlarms = JSON.parse(saved);

      const normalizedAlarms = savedAlarms.map(
        normalizeAlarm
      );

      const scheduled =
        await getScheduledNotifications();

      const knownAlarmIds = new Set(
        normalizedAlarms.map((alarm) => alarm.id)
      );

      // Remove notifications belonging to deleted alarms
      for (const item of scheduled) {
        const alarmId = item.content?.data?.alarmId;

        if (alarmId && !knownAlarmIds.has(alarmId)) {
          await cancelAlarm(alarmId);
        }
      }

      const restoredAlarms = await Promise.all(
        normalizedAlarms.map(async (alarm) => {
          const matching = scheduled.filter(
            (item) =>
              item.content?.data?.alarmId === alarm.id
          );

          // Invalid old date/time: keep alarm but don't schedule
          if (!alarm.scheduledAt) {
            await cancelAlarm(alarm.id);

            return {
              ...alarm,
              notificationIds: [],
            };
          }

          // Disabled alarms
          if (!alarm.active) {
            await cancelAlarm(alarm.id);

            return {
              ...alarm,
              notificationIds: [],
            };
          }

          // Keep existing notifications
          if (matching.length > 0) {
            return {
              ...alarm,
              notificationIds: matching.map(
                (item) => item.identifier
              ),
            };
          }

          // Recreate missing notifications
          const notificationIds =
            await scheduleForAlarm(alarm);

          return {
            ...alarm,
            notificationIds,
          };
        })
      );

      await saveAlarms(restoredAlarms);

      console.log('Alarms restored successfully');
    } catch (error) {
      console.log('Loading error:', error);
    }
  }, []);

  useEffect(() => {
    loadAlarms();
  }, [loadAlarms]);

  // Sync alarms from backend
  const syncAlarmsFromBackend = useCallback(async () => {
    if (!token) return;
    setSyncing(true);
    try {
      const data = await api.getAlarms(token);
      const remoteAlarms = data.alarms || [];

      const localByBackendId = new Map(
        alarms
          .filter((a) => a.backendId)
          .map((a) => [a.backendId, a])
      );

      const unsyncedLocal = alarms.filter((a) => !a.backendId);

      const mergedRemote = await Promise.all(
        remoteAlarms.map(async (remote) => {
          const existingLocal = localByBackendId.get(remote.id);
          const localId = existingLocal?.id || remote.clientId || remote.id;

          const merged = normalizeAlarm({
            ...remote,
            id: localId,
            backendId: remote.id,
            notificationIds: existingLocal?.notificationIds || [],
          });

          if (merged.active && (!merged.notificationIds || merged.notificationIds.length === 0)) {
            merged.notificationIds = await scheduleForAlarm(merged);
          } else if (!merged.active) {
            await cancelAlarm(merged.id);
            merged.notificationIds = [];
          }

          return merged;
        })
      );

      await saveAlarms([...mergedRemote, ...unsyncedLocal]);
    } catch (error) {
      console.log('Backend sync skipped:', error.message || error);
    } finally {
      setSyncing(false);
    }
  }, [token, alarms]);

  // CREATE ALARM
  const addAlarm = async (newAlarm) => {
    const localId = Date.now().toString();
    const alarm = normalizeAlarm({
      ...newAlarm,
      id: localId,
      notificationIds: [],
    });

    const notificationIds = await scheduleForAlarm(alarm);
    let backendId = null;
    let scheduledMessageId = null;
    let syncWarning = null;

    if (token) {
      try {
        const res = await api.createAlarm(token, {
          clientId: localId,
          phone: alarm.phone,
          message: alarm.message,
          date: alarm.date,
          time: alarm.time,
          scheduledAt: alarm.scheduledAt,
          repeatType: alarm.repeatType,
          selectedDays: alarm.selectedDays,
          active: alarm.active,
          autoSendWhatsApp: alarm.autoSendWhatsApp,
          consentConfirmed: alarm.consentConfirmed,
          templateName: alarm.templateName || null,
        });
        backendId = res.alarm?.id || null;
        scheduledMessageId = res.scheduledMessageId || null;
      } catch (error) {
        syncWarning = error.message || 'Saved locally, but failed to sync to backend.';
      }
    } else if (alarm.autoSendWhatsApp) {
      syncWarning = 'Saved locally. Sign in to the backend in Settings to enable automatic WhatsApp delivery.';
    }

    const updatedAlarms = [
      ...alarms,
      {
        ...alarm,
        backendId,
        scheduledMessageId,
        notificationIds,
      },
    ];

    await saveAlarms(updatedAlarms);
    return { syncWarning };
  };

  // UPDATE ALARM
  const updateAlarm = async (id, updatedData) => {
    const existing = alarms.find(
      (alarm) => alarm.id === id
    );

    if (!existing) return { syncWarning: null };

    await cancelAlarm(id);

    const updatedAlarm = normalizeAlarm({
      ...existing,
      ...updatedData,
      notificationIds: [],
    });

    const notificationIds = await scheduleForAlarm(updatedAlarm);
    let backendId = updatedAlarm.backendId || null;
    let syncWarning = null;

    if (token) {
      try {
        if (backendId) {
          await api.updateAlarm(token, backendId, {
            phone: updatedAlarm.phone,
            message: updatedAlarm.message,
            date: updatedAlarm.date,
            time: updatedAlarm.time,
            scheduledAt: updatedAlarm.scheduledAt,
            repeatType: updatedAlarm.repeatType,
            selectedDays: updatedAlarm.selectedDays,
            active: updatedAlarm.active,
            autoSendWhatsApp: updatedAlarm.autoSendWhatsApp,
            consentConfirmed: updatedAlarm.consentConfirmed,
            templateName: updatedAlarm.templateName || null,
          });
        } else {
          const res = await api.createAlarm(token, {
            clientId: updatedAlarm.id,
            phone: updatedAlarm.phone,
            message: updatedAlarm.message,
            date: updatedAlarm.date,
            time: updatedAlarm.time,
            scheduledAt: updatedAlarm.scheduledAt,
            repeatType: updatedAlarm.repeatType,
            selectedDays: updatedAlarm.selectedDays,
            active: updatedAlarm.active,
            autoSendWhatsApp: updatedAlarm.autoSendWhatsApp,
            consentConfirmed: updatedAlarm.consentConfirmed,
            templateName: updatedAlarm.templateName || null,
          });
          backendId = res.alarm?.id || null;
        }
      } catch (error) {
        syncWarning = error.message || 'Updated locally, but failed to sync to backend.';
      }
    }

    const updatedAlarms = alarms.map((alarm) =>
      alarm.id === id
        ? { ...updatedAlarm, backendId, notificationIds }
        : alarm
    );

    await saveAlarms(updatedAlarms);
    return { syncWarning };
  };

  // DELETE ALARM
  const deleteAlarm = async (id) => {
    const existing = alarms.find((alarm) => alarm.id === id);
    await cancelAlarm(id);

    if (token && existing?.backendId) {
      try {
        await api.deleteAlarm(token, existing.backendId);
      } catch (error) {
        console.log('Backend delete error:', error.message || error);
      }
    }

    const updatedAlarms = alarms.filter(
      (alarm) => alarm.id !== id
    );

    await saveAlarms(updatedAlarms);
  };

  // ENABLE / DISABLE ALARM
  const toggleAlarm = async (id) => {
    const existing = alarms.find(
      (alarm) => alarm.id === id
    );

    if (!existing) return;

    const enabling = !existing.active;

    if (!enabling) {
      await cancelAlarm(id);
    }

    const updatedAlarm = {
      ...existing,
      active: enabling,
      notificationIds: [],
    };

    const notificationIds = enabling
      ? await scheduleForAlarm(updatedAlarm)
      : [];

    if (token && existing.backendId) {
      try {
        await api.toggleAlarm(token, existing.backendId, enabling);
      } catch (error) {
        console.log('Backend toggle error:', error.message || error);
      }
    }

    const updatedAlarms = alarms.map((alarm) =>
      alarm.id === id
        ? { ...updatedAlarm, notificationIds }
        : alarm
    );

    await saveAlarms(updatedAlarms);
  };

  return (
    <AlarmContext.Provider
      value={{
        alarms,
        syncing,
        addAlarm,
        updateAlarm,
        deleteAlarm,
        toggleAlarm,
        syncAlarmsFromBackend,
      }}
    >
      {children}
    </AlarmContext.Provider>
  );
}
