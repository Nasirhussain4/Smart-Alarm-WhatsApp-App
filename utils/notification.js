import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const ANDROID_CHANNEL_ID = 'alarm-reminders';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

let channelReady = false;

export async function configureNotificationChannel() {
  if (Platform.OS !== 'android') {
    channelReady = true;
    return true;
  }

  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'Alarm Reminders',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#1976D2',
      sound: 'default',
    });
    channelReady = true;
    return true;
  } catch (error) {
    console.log('Notification channel setup warning:', error?.message || error);
    channelReady = false;
    return false;
  }
}

// Request notification permission (configure Android channel first per Android 13+ requirement)
export async function requestNotificationPermission() {
  await configureNotificationChannel();

  const permission = await Notifications.getPermissionsAsync();
  let status = permission.status;

  if (status !== 'granted') {
    const result = await Notifications.requestPermissionsAsync();
    status = result.status;
  }

  return status === 'granted';
}

function withAndroidChannel(trigger) {
  if (Platform.OS === 'android' && channelReady) {
    return { ...trigger, channelId: ANDROID_CHANNEL_ID };
  }
  return trigger;
}

// Test notification after 5 seconds
export async function scheduleTestNotification() {
  const granted = await requestNotificationPermission();

  if (!granted) {
    throw new Error('Notification permission not granted.');
  }

  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'Alarm App Test',
      body: 'Your notification system is working!',
      sound: 'default',
    },
    trigger: withAndroidChannel({
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 5,
    }),
  });
}

// Convert old or new alarm date/time
function getAlarmDateTime(alarm) {
  if (alarm.scheduledAt) {
    const date = new Date(alarm.scheduledAt);

    if (!isNaN(date.getTime())) {
      return date;
    }
  }

  if (!alarm.date || !alarm.time) {
    return null;
  }

  const date = new Date(alarm.date);

  if (isNaN(date.getTime())) {
    return null;
  }

  const match = alarm.time.match(
    /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i
  );

  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] || 0);
  const period = match[4]?.toUpperCase();

  if (period === 'PM' && hours !== 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;

  if (hours > 23 || minutes > 59 || seconds > 59) {
    return null;
  }

  date.setHours(hours, minutes, seconds, 0);

  return date;
}

// Schedule actual alarm notification
export async function scheduleAlarmNotification(alarm) {
  const granted = await requestNotificationPermission();

  if (!granted) {
    throw new Error('Notification permission not granted.');
  }

  const scheduledDate = getAlarmDateTime(alarm);

  if (!scheduledDate) {
    throw new Error(
      'Date or time is missing. Please edit this alarm.'
    );
  }

  const repeatType = alarm.repeatType || 'once';

  if (
    repeatType === 'once' &&
    scheduledDate <= new Date()
  ) {
    return [];
  }

  const content = {
    title: alarm.autoSendWhatsApp ? 'Alarm + WhatsApp Reminder' : 'Alarm Reminder',
    body: alarm.message || 'Your scheduled alarm is due.',
    sound: 'default',
    data: {
      alarmId: alarm.id,
    },
  };

  const notificationIds = [];

  try {
    // One-time alarm
    if (repeatType === 'once') {
      const id = await Notifications.scheduleNotificationAsync({
        content,
        trigger: withAndroidChannel({
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: scheduledDate,
        }),
      });

      notificationIds.push(id);
    }

    // Daily alarm
    else if (repeatType === 'daily') {
      const id = await Notifications.scheduleNotificationAsync({
        content,
        trigger: withAndroidChannel({
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: scheduledDate.getHours(),
          minute: scheduledDate.getMinutes(),
        }),
      });

      notificationIds.push(id);
    }

    // Weekly alarm
    else if (repeatType === 'weekly') {
      const weekdayNumbers = {
        Sunday: 1,
        Monday: 2,
        Tuesday: 3,
        Wednesday: 4,
        Thursday: 5,
        Friday: 6,
        Saturday: 7,
      };

      if (!alarm.selectedDays?.length) {
        throw new Error('Select at least one weekday.');
      }

      for (const day of alarm.selectedDays) {
        const weekday = weekdayNumbers[day];

        if (!weekday) continue;

        const id = await Notifications.scheduleNotificationAsync({
          content,
          trigger: withAndroidChannel({
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday,
            hour: scheduledDate.getHours(),
            minute: scheduledDate.getMinutes(),
          }),
        });

        notificationIds.push(id);
      }
    } else {
      throw new Error('Invalid alarm repeat type.');
    }

    return notificationIds;
  } catch (error) {
    await cancelNotification(notificationIds);
    throw error;
  }
}

// Cancel notification
export async function cancelNotification(ids) {
  if (!ids) return;

  const notificationIds = Array.isArray(ids) ? ids : [ids];

  for (const id of notificationIds) {
    if (id) {
      await Notifications.cancelScheduledNotificationAsync(id);
    }
  }
}

// Cancel all notifications for one alarm
export async function cancelNotificationsForAlarm(alarmId) {
  const scheduled =
    await Notifications.getAllScheduledNotificationsAsync();

  const matching = scheduled.filter(
    (item) => item.content?.data?.alarmId === alarmId
  );

  for (const item of matching) {
    await Notifications.cancelScheduledNotificationAsync(
      item.identifier
    );
  }
}

// Get scheduled notifications
export async function getScheduledNotifications() {
  return Notifications.getAllScheduledNotificationsAsync();
}
