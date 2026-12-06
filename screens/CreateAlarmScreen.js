import React, { useState, useContext, useEffect } from 'react';

import {
  View,
  Text,
  TextInput,
  Button,
  StyleSheet,
  Alert,
  ScrollView,
  TouchableOpacity,
  Switch,
} from 'react-native';

import DateTimePicker from '@react-native-community/datetimepicker';
import { AlarmContext } from '../context/AlarmContext';
import { AuthContext } from '../context/AuthContext';

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const REPEAT_OPTIONS = [
  { key: 'once', label: 'One Time' },
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
];

export default function CreateAlarmScreen({ route, navigation }) {
  const { addAlarm, updateAlarm } = useContext(AlarmContext);
  const { isAuthenticated } = useContext(AuthContext);

  const editingAlarm = route.params?.alarm;

  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [date, setDate] = useState(new Date());
  const [time, setTime] = useState(new Date());
  const [repeatType, setRepeatType] = useState('once');
  const [selectedDays, setSelectedDays] = useState([]);
  const [autoSendWhatsApp, setAutoSendWhatsApp] = useState(false);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [templateName, setTemplateName] = useState('');

  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [saving, setSaving] = useState(false);

  // Load existing alarm details when editing
  useEffect(() => {
    if (editingAlarm) {
      setPhone(editingAlarm.phone || '');
      setMessage(editingAlarm.message || '');
      setRepeatType(editingAlarm.repeatType || 'once');
      setSelectedDays(editingAlarm.selectedDays || []);
      setAutoSendWhatsApp(Boolean(editingAlarm.autoSendWhatsApp));
      setConsentConfirmed(Boolean(editingAlarm.consentConfirmed));
      setTemplateName(editingAlarm.templateName || '');

      if (editingAlarm.scheduledAt) {
        const parsed = new Date(editingAlarm.scheduledAt);
        if (!isNaN(parsed.getTime())) {
          setDate(parsed);
          setTime(parsed);
          return;
        }
      }

      const savedDate = new Date(editingAlarm.date);
      const savedTime = new Date();

      const timeParts = editingAlarm.time?.match(
        /(\d+):(\d+)(?::(\d+))?\s*(AM|PM)?/i
      );

      if (timeParts) {
        let hours = Number(timeParts[1]);
        const minutes = Number(timeParts[2]);
        const seconds = Number(timeParts[3] || 0);

        if (timeParts[4]?.toUpperCase() === 'PM' && hours < 12) {
          hours += 12;
        } else if (timeParts[4]?.toUpperCase() === 'AM' && hours === 12) {
          hours = 0;
        }

        savedTime.setHours(hours, minutes, seconds, 0);
      }

      if (!isNaN(savedDate.getTime())) {
        setDate(savedDate);
      }

      setTime(savedTime);
    }
  }, [editingAlarm]);

  const toggleDay = (day) => {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const buildScheduledDate = () => {
    const combined = new Date(date);
    combined.setHours(time.getHours(), time.getMinutes(), 0, 0);
    return combined;
  };

  const saveAlarm = async () => {
    if (!phone.trim() || !message.trim()) {
      Alert.alert('Error', 'Please enter phone number and message');
      return;
    }

    if (repeatType === 'weekly' && selectedDays.length === 0) {
      Alert.alert('Error', 'Please select at least one weekday for weekly repeat.');
      return;
    }

    if (autoSendWhatsApp && !consentConfirmed) {
      Alert.alert(
        'Consent Required',
        'Please confirm that the recipient has consented to receive automated WhatsApp messages.'
      );
      return;
    }

    const scheduledDate = buildScheduledDate();
    if (repeatType === 'once' && scheduledDate <= new Date()) {
      Alert.alert(
        'Invalid Time',
        'Please choose a future date and time for a one-time alarm.'
      );
      return;
    }

    const alarmData = {
      phone: phone.trim(),
      message: message.trim(),
      date: scheduledDate.toDateString(),
      time: scheduledDate.toLocaleTimeString(),
      scheduledAt: scheduledDate.toISOString(),
      repeatType,
      selectedDays: repeatType === 'weekly' ? selectedDays : [],
      active: editingAlarm ? editingAlarm.active : true,
      autoSendWhatsApp,
      consentConfirmed,
      templateName: templateName.trim() || null,
    };

    setSaving(true);
    try {
      const result = editingAlarm
        ? await updateAlarm(editingAlarm.id, alarmData)
        : await addAlarm(alarmData);

      if (result?.syncWarning) {
        Alert.alert('Saved with Notice', result.syncWarning);
      } else {
        Alert.alert(
          'Success',
          editingAlarm ? 'Alarm updated successfully!' : 'Alarm created successfully!'
        );
      }

      navigation.goBack();
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not save alarm.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>
        {editingAlarm ? 'Update Alarm' : 'Create New Alarm'}
      </Text>

      <Text style={styles.label}>Recipient WhatsApp Number</Text>
      <TextInput
        style={styles.input}
        placeholder="e.g. +919876543210"
        keyboardType="phone-pad"
        value={phone}
        onChangeText={setPhone}
      />

      <Text style={styles.label}>Alarm / WhatsApp Message</Text>
      <TextInput
        style={[styles.input, styles.messageInput]}
        placeholder="Enter your reminder or WhatsApp message"
        multiline
        value={message}
        onChangeText={setMessage}
      />

      <Text style={styles.label}>Select Date</Text>
      <Button
        title={date.toDateString()}
        onPress={() => setShowDatePicker(true)}
      />

      {showDatePicker && (
        <DateTimePicker
          value={date}
          mode="date"
          display="calendar"
          minimumDate={new Date()}
          onChange={(event, selectedDate) => {
            setShowDatePicker(false);
            if (selectedDate) setDate(selectedDate);
          }}
        />
      )}

      <Text style={styles.label}>Select Time</Text>
      <Button
        title={time.toLocaleTimeString()}
        onPress={() => setShowTimePicker(true)}
      />

      {showTimePicker && (
        <DateTimePicker
          value={time}
          mode="time"
          display="clock"
          onChange={(event, selectedTime) => {
            setShowTimePicker(false);
            if (selectedTime) setTime(selectedTime);
          }}
        />
      )}

      <Text style={styles.label}>Repeat Schedule</Text>
      <View style={styles.repeatRow}>
        {REPEAT_OPTIONS.map((opt) => {
          const active = repeatType === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              style={[styles.repeatChip, active && styles.repeatChipActive]}
              onPress={() => setRepeatType(opt.key)}
            >
              <Text style={[styles.repeatText, active && styles.repeatTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {repeatType === 'weekly' && (
        <View style={styles.daysContainer}>
          {WEEKDAYS.map((day) => {
            const selected = selectedDays.includes(day);
            return (
              <TouchableOpacity
                key={day}
                style={[styles.dayChip, selected && styles.dayChipActive]}
                onPress={() => toggleDay(day)}
              >
                <Text style={[styles.dayText, selected && styles.dayTextActive]}>
                  {day.slice(0, 3)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      <View style={styles.whatsappBox}>
        <View style={styles.switchRow}>
          <View style={styles.switchLabelWrap}>
            <Text style={styles.whatsappTitle}>Auto-Send WhatsApp Message</Text>
            <Text style={styles.whatsappSub}>
              Backend sends this message automatically at scheduled time
            </Text>
          </View>
          <Switch
            value={autoSendWhatsApp}
            onValueChange={setAutoSendWhatsApp}
          />
        </View>

        {autoSendWhatsApp && (
          <>
            <View style={[styles.switchRow, { marginTop: 12 }]}>
              <Text style={styles.consentText}>
                Recipient has consented to receive automated WhatsApp messages
              </Text>
              <Switch
                value={consentConfirmed}
                onValueChange={setConsentConfirmed}
              />
            </View>

            <TextInput
              style={[styles.input, { marginTop: 12, marginBottom: 0 }]}
              placeholder="Optional WhatsApp Template Name (e.g. hello_world)"
              value={templateName}
              onChangeText={setTemplateName}
            />

            {!isAuthenticated && (
              <TouchableOpacity
                style={styles.authHintBtn}
                onPress={() => navigation.navigate('Auth')}
              >
                <Text style={styles.authHintText}>
                  Not signed in to backend. Tap here to Sign In / Register so auto-send syncs to server.
                </Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </View>

      <View style={styles.saveButton}>
        <Button
          title={saving ? 'Saving...' : editingAlarm ? 'Update Alarm' : 'Save Alarm'}
          disabled={saving}
          onPress={saveAlarm}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    paddingBottom: 40,
  },
  heading: {
    fontSize: 25,
    fontWeight: 'bold',
    marginBottom: 18,
  },
  label: {
    fontSize: 16,
    fontWeight: 'bold',
    marginTop: 16,
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#999',
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#fff',
  },
  messageInput: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  repeatRow: {
    flexDirection: 'row',
    gap: 8,
  },
  repeatChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1976D2',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  repeatChipActive: {
    backgroundColor: '#1976D2',
  },
  repeatText: {
    color: '#1976D2',
    fontWeight: '600',
  },
  repeatTextActive: {
    color: '#fff',
  },
  daysContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  dayChip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#888',
    backgroundColor: '#fff',
  },
  dayChipActive: {
    backgroundColor: '#174c91',
    borderColor: '#174c91',
  },
  dayText: {
    color: '#333',
    fontWeight: '600',
  },
  dayTextActive: {
    color: '#fff',
  },
  whatsappBox: {
    marginTop: 20,
    padding: 14,
    borderRadius: 10,
    backgroundColor: '#e8f5e9',
    borderWidth: 1,
    borderColor: '#a5d6a7',
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  switchLabelWrap: {
    flex: 1,
  },
  whatsappTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#1b5e20',
  },
  whatsappSub: {
    fontSize: 12,
    color: '#2e7d32',
    marginTop: 2,
  },
  consentText: {
    flex: 1,
    fontSize: 13,
    color: '#1b5e20',
  },
  authHintBtn: {
    marginTop: 10,
    padding: 10,
    borderRadius: 6,
    backgroundColor: '#fff3e0',
  },
  authHintText: {
    fontSize: 12,
    color: '#e65100',
    fontWeight: '600',
  },
  saveButton: {
    marginTop: 26,
  },
});
