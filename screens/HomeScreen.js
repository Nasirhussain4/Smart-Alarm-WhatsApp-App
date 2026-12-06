import React, {
  useContext,
  useState,
  useEffect
} from 'react';

import {
  View,
  Text,
  Button,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Switch,
  Alert
} from 'react-native';

import { AlarmContext } from '../context/AlarmContext';
import { AuthContext } from '../context/AuthContext';

const getNextOccurrence = (alarm, now = new Date()) => {
  const scheduled = new Date(alarm.scheduledAt);

  if (isNaN(scheduled.getTime())) return null;

  if (!alarm.repeatType || alarm.repeatType === 'once') {
    return scheduled > now ? scheduled : null;
  }

  const candidate = new Date(scheduled);

  if (alarm.repeatType === 'daily') {
    candidate.setFullYear(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );

    if (candidate <= now) {
      candidate.setDate(candidate.getDate() + 1);
    }

    return candidate;
  }

  if (alarm.repeatType === 'weekly') {
    for (let i = 0; i <= 7; i++) {
      const next = new Date(now);
      next.setDate(now.getDate() + i);

      if (alarm.selectedDays?.includes(
        ['Sunday', 'Monday', 'Tuesday', 'Wednesday',
         'Thursday', 'Friday', 'Saturday'][next.getDay()]
      )) {
        next.setHours(
          scheduled.getHours(),
          scheduled.getMinutes(),
          0,
          0
        );

        if (next > now) return next;
      }
    }
  }

  return null;
};

const getCountdown = (target, now) => {
  if (!target) return 'Completed';

  const difference = target.getTime() - now.getTime();

  if (difference <= 0) return 'Due now';

  const totalSeconds = Math.floor(difference / 1000);

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return `${days}d ${hours}h ${minutes}m ${seconds}s`;
};

export default function HomeScreen({ navigation }) {
  const {
    alarms,
    syncing,
    deleteAlarm,
    toggleAlarm,
    syncAlarmsFromBackend,
  } = useContext(AlarmContext);

  const { isAuthenticated, user } = useContext(AuthContext);

  const [search, setSearch] = useState('');
  const [sortType, setSortType] = useState('upcoming');
  const [now, setNow] = useState(new Date());

  // Refresh countdown every second
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const confirmDelete = (id) => {
    Alert.alert(
      'Delete Alarm',
      'Are you sure you want to delete this alarm?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteAlarm(id)
        }
      ]
    );
  };

  const getStatus = (alarm) => {
    if (!alarm.active) return 'Inactive';

    if (
      (!alarm.repeatType || alarm.repeatType === 'once') &&
      !getNextOccurrence(alarm, now)
    ) {
      return 'Completed';
    }

    return 'Active';
  };

  const filteredAlarms = alarms.filter((alarm) => {
    const searchText = search.toLowerCase();

    return (
      alarm.phone?.toLowerCase().includes(searchText) ||
      alarm.message?.toLowerCase().includes(searchText)
    );
  });

  const sortedAlarms = [...filteredAlarms].sort((a, b) => {
    if (sortType === 'newest') {
      return Number(b.id) - Number(a.id);
    }

    if (sortType === 'oldest') {
      return Number(a.id) - Number(b.id);
    }

    const nextA = a.active ? getNextOccurrence(a, now) : null;
    const nextB = b.active ? getNextOccurrence(b, now) : null;

    return (nextA?.getTime() ?? Infinity) -
           (nextB?.getTime() ?? Infinity);
  });

  const nextSort = () => {
    setSortType((current) => {
      if (current === 'upcoming') return 'oldest';
      if (current === 'oldest') return 'newest';
      return 'upcoming';
    });
  };

  const renderAlarm = ({ item }) => {
    const next = getNextOccurrence(item, now);
    const status = getStatus(item);

    return (
      <View style={styles.card}>
        <View style={styles.topRow}>
          <Text style={styles.time}>
            {item.time}
          </Text>

          <Switch
            value={item.active}
            onValueChange={() => toggleAlarm(item.id)}
          />
        </View>

        <View style={styles.badgeRow}>
          <Text
            style={[
              styles.waBadge,
              item.autoSendWhatsApp ? styles.waBadgeActive : styles.waBadgeLocal,
            ]}
          >
            {item.autoSendWhatsApp ? 'WhatsApp Auto-Send: ON' : 'Local Notification Only'}
          </Text>
          {item.backendId ? (
            <Text style={styles.syncedBadge}>Synced</Text>
          ) : null}
        </View>

        <Text style={styles.info}>Date: {item.date}</Text>

        <Text style={styles.info}>
          Phone: {item.phone}
        </Text>

        <Text style={styles.info}>
          Message: {item.message}
        </Text>

        <Text style={styles.info}>
          Repeat: {
            item.repeatType === 'daily'
              ? 'Daily'
              : item.repeatType === 'weekly'
              ? item.selectedDays?.join(', ')
              : 'One Time'
          }
        </Text>

        <Text style={styles.status}>
          Status: {status}
        </Text>

        {item.active && status === 'Active' && (
          <Text style={styles.countdown}>
            Time remaining: {getCountdown(next, now)}
          </Text>
        )}

        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.editButton}
            onPress={() =>
              navigation.navigate('CreateAlarm', { alarm: item })
            }
          >
            <Text style={styles.buttonText}>Edit</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.deleteButton}
            onPress={() => confirmDelete(item.id)}
          >
            <Text style={styles.buttonText}>Delete</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>My Alarms</Text>
        <Text style={styles.accountBadge}>
          {isAuthenticated ? `Hi, ${user?.name?.split(' ')[0]}` : 'Offline Mode'}
        </Text>
      </View>

      <View style={styles.navBar}>
        <TouchableOpacity
          style={styles.waNavButton}
          onPress={() => navigation.navigate('Messages')}
        >
          <Text style={styles.navButtonText}>WhatsApp Messages</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.settingsNavButton}
          onPress={() => navigation.navigate('Settings')}
        >
          <Text style={styles.navButtonText}>
            {isAuthenticated ? 'Settings' : 'Sign In / Settings'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.primaryActions}>
        <View style={{ flex: 1 }}>
          <Button
            title="+ Create New Alarm"
            onPress={() => navigation.navigate('CreateAlarm')}
          />
        </View>
        {isAuthenticated && (
          <TouchableOpacity
            style={styles.syncButton}
            onPress={syncAlarmsFromBackend}
            disabled={syncing}
          >
            <Text style={styles.syncButtonText}>
              {syncing ? 'Syncing...' : 'Sync'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <TextInput
        style={styles.search}
        placeholder="Search phone number or message..."
        value={search}
        onChangeText={setSearch}
      />

      <TouchableOpacity
        style={styles.sortButton}
        onPress={nextSort}
      >
        <Text style={styles.sortText}>
          Sort: {sortType.toUpperCase()} (Tap to change)
        </Text>
      </TouchableOpacity>

      <FlatList
        data={sortedAlarms}
        keyExtractor={(item) => item.id}
        renderItem={renderAlarm}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {search
              ? 'No matching alarms found.'
              : 'No alarms created yet!'}
          </Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 18
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  heading: {
    fontSize: 27,
    fontWeight: 'bold',
  },
  accountBadge: {
    fontSize: 12,
    fontWeight: '600',
    color: '#174c91',
    backgroundColor: '#e3eaf5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  navBar: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  waNavButton: {
    flex: 1,
    backgroundColor: '#2e7d32',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  settingsNavButton: {
    flex: 1,
    backgroundColor: '#455a64',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  navButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 13,
  },
  primaryActions: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  syncButton: {
    backgroundColor: '#174c91',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 6,
  },
  syncButtonText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  search: {
    borderWidth: 1,
    borderColor: '#aaa',
    borderRadius: 8,
    padding: 12,
    marginTop: 14
  },
  sortButton: {
    backgroundColor: '#e3eaf5',
    padding: 12,
    borderRadius: 8,
    marginTop: 12,
    alignItems: 'center'
  },
  sortText: {
    fontWeight: 'bold',
    color: '#174c91'
  },
  card: {
    backgroundColor: '#f0f0f0',
    padding: 15,
    marginTop: 15,
    borderRadius: 12
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  time: {
    fontSize: 23,
    fontWeight: 'bold'
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  waBadge: {
    fontSize: 11,
    fontWeight: 'bold',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  waBadgeActive: {
    backgroundColor: '#c8e6c9',
    color: '#1b5e20',
  },
  waBadgeLocal: {
    backgroundColor: '#e0e0e0',
    color: '#424242',
  },
  syncedBadge: {
    fontSize: 11,
    fontWeight: 'bold',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#bbdefb',
    color: '#0d47a1',
  },
  info: {
    marginTop: 8,
    fontSize: 14
  },
  status: {
    marginTop: 12,
    fontWeight: 'bold'
  },
  countdown: {
    marginTop: 8,
    color: '#1976D2',
    fontWeight: 'bold'
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 15
  },
  editButton: {
    flex: 1,
    backgroundColor: '#1976D2',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center'
  },
  deleteButton: {
    flex: 1,
    backgroundColor: '#e53935',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center'
  },
  buttonText: {
    color: 'white',
    fontWeight: 'bold'
  },
  empty: {
    textAlign: 'center',
    marginTop: 40,
    color: 'gray'
  }
});
