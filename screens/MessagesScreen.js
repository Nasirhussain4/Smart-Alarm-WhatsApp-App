import React, { useContext, useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Alert,
  Switch,
  ScrollView,
  RefreshControl,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { AuthContext } from '../context/AuthContext';
import { api } from '../utils/api';

const STATUS_COLORS = {
  PENDING: { bg: '#fff8e1', text: '#f57f17' },
  PROCESSING: { bg: '#e3f2fd', text: '#1565c0' },
  SENT: { bg: '#e8f5e9', text: '#2e7d32' },
  DELIVERED: { bg: '#c8e6c9', text: '#1b5e20' },
  READ: { bg: '#b2dfdb', text: '#004d40' },
  FAILED: { bg: '#ffebee', text: '#c62828' },
  CANCELLED: { bg: '#eeeeee', text: '#616161' },
};

export default function MessagesScreen({ navigation }) {
  const { token, isAuthenticated } = useContext(AuthContext);

  const [activeTab, setActiveTab] = useState('scheduled');
  const [scheduledMessages, setScheduledMessages] = useState([]);
  const [historyList, setHistoryList] = useState([]);
  const [optOuts, setOptOuts] = useState([]);
  const [loading, setLoading] = useState(false);

  // Compose / Edit state
  const [showComposer, setShowComposer] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [recipient, setRecipient] = useState('');
  const [messageText, setMessageText] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [repeatType, setRepeatType] = useState('once');
  const [consentConfirmed, setConsentConfirmed] = useState(true);
  const [scheduleDate, setScheduleDate] = useState(new Date(Date.now() + 5 * 60000));
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);

  // Test send & opt-out
  const [testPhone, setTestPhone] = useState('');
  const [testMsg, setTestMsg] = useState('Hello! This is a test message from AlarmApp.');
  const [optOutPhone, setOptOutPhone] = useState('');

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [msgRes, histRes, optRes] = await Promise.all([
        api.getScheduledMessages(token),
        api.getMessageHistory(token),
        api.getOptOuts(token),
      ]);
      setScheduledMessages(msgRes.messages || []);
      setHistoryList(histRes.history || []);
      setOptOuts(optRes.optOuts || []);
    } catch (error) {
      Alert.alert('Load Error', error.message || 'Could not load WhatsApp messages.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const resetComposer = () => {
    setEditingId(null);
    setRecipient('');
    setMessageText('');
    setTemplateName('');
    setRepeatType('once');
    setConsentConfirmed(true);
    setScheduleDate(new Date(Date.now() + 5 * 60000));
    setShowComposer(false);
  };

  const handleSaveScheduled = async () => {
    if (!recipient.trim()) {
      Alert.alert('Validation', 'Recipient phone number is required.');
      return;
    }
    if (!templateName.trim() && !messageText.trim()) {
      Alert.alert('Validation', 'Enter a message or a WhatsApp template name.');
      return;
    }
    if (!consentConfirmed) {
      Alert.alert('Consent Required', 'Recipient consent must be confirmed.');
      return;
    }

    try {
      const payload = {
        recipient: recipient.trim(),
        message: messageText.trim(),
        templateName: templateName.trim() || null,
        scheduledAt: scheduleDate.toISOString(),
        repeatType,
        consentConfirmed,
      };

      if (editingId) {
        await api.updateScheduledMessage(token, editingId, payload);
        Alert.alert('Updated', 'Scheduled WhatsApp message updated.');
      } else {
        await api.createScheduledMessage(token, payload);
        Alert.alert('Scheduled', 'WhatsApp message scheduled successfully.');
      }
      resetComposer();
      await loadData();
    } catch (error) {
      Alert.alert('Error', error.message);
    }
  };

  const handleEdit = (item) => {
    setEditingId(item.id);
    setRecipient(item.recipient);
    setMessageText(item.message);
    setTemplateName(item.templateName || '');
    setRepeatType(item.repeatType || 'once');
    setConsentConfirmed(true);
    const parsed = new Date(item.scheduledAt);
    setScheduleDate(isNaN(parsed.getTime()) ? new Date() : parsed);
    setShowComposer(true);
  };

  const handleCancelMessage = async (id) => {
    try {
      await api.cancelScheduledMessage(token, id);
      await loadData();
    } catch (error) {
      Alert.alert('Error', error.message);
    }
  };

  const handleRetryMessage = async (id) => {
    try {
      await api.retryScheduledMessage(token, id);
      await loadData();
    } catch (error) {
      Alert.alert('Error', error.message);
    }
  };

  const handleDeleteMessage = async (id) => {
    try {
      await api.deleteScheduledMessage(token, id);
      await loadData();
    } catch (error) {
      Alert.alert('Error', error.message);
    }
  };

  const handleRunSchedulerNow = async () => {
    try {
      const res = await api.triggerSchedulerRun(token);
      Alert.alert(
        'Scheduler Executed',
        `Processed ${res.processed?.length || 0} due message(s).`
      );
      await loadData();
    } catch (error) {
      Alert.alert('Scheduler Error', error.message);
    }
  };

  const handleSendTest = async () => {
    if (!testPhone.trim()) {
      Alert.alert('Error', 'Enter a recipient WhatsApp number.');
      return;
    }
    try {
      const res = await api.sendTestMessage(token, {
        recipient: testPhone.trim(),
        message: testMsg.trim(),
        consentConfirmed: true,
      });
      Alert.alert(
        'Sent!',
        `Message ID: ${res.result?.messageId}${res.result?.dryRun ? ' (Dry-Run Simulation)' : ''}`
      );
      await loadData();
    } catch (error) {
      Alert.alert('Send Failed', error.message);
    }
  };

  const handleAddOptOut = async () => {
    if (!optOutPhone.trim()) return;
    try {
      await api.manageOptOut(token, { phone: optOutPhone.trim(), optedOut: true });
      setOptOutPhone('');
      await loadData();
    } catch (error) {
      Alert.alert('Error', error.message);
    }
  };

  const handleRemoveOptOut = async (phone) => {
    try {
      await api.manageOptOut(token, { phone, optedOut: false });
      await loadData();
    } catch (error) {
      Alert.alert('Error', error.message);
    }
  };

  if (!isAuthenticated) {
    return (
      <View style={styles.unauthContainer}>
        <Text style={styles.heading}>WhatsApp Automation</Text>
        <Text style={styles.unauthText}>
          Sign in to your backend account to schedule automatic WhatsApp messages, view delivery history, and manage recipients.
        </Text>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => navigation.navigate('Auth')}
        >
          <Text style={styles.btnText}>Sign In / Register</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const renderStatusBadge = (status) => {
    const palette = STATUS_COLORS[status] || STATUS_COLORS.PENDING;
    return (
      <Text style={[styles.badge, { backgroundColor: palette.bg, color: palette.text }]}>
        {status}
      </Text>
    );
  };

  const renderScheduledItem = ({ item }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.recipient}>To: +{item.recipient}</Text>
        {renderStatusBadge(item.status)}
      </View>

      <Text style={styles.msgBody}>{item.message}</Text>
      <Text style={styles.metaText}>
        Scheduled: {new Date(item.scheduledAt).toLocaleString()} ({item.repeatType})
      </Text>
      {item.metaMessageId ? (
        <Text style={styles.metaText}>Meta ID: {item.metaMessageId}</Text>
      ) : null}
      {item.error ? <Text style={styles.errorText}>Error: {item.error}</Text> : null}

      <View style={styles.actionRow}>
        {item.status === 'PENDING' && (
          <>
            <TouchableOpacity style={styles.editBtn} onPress={() => handleEdit(item)}>
              <Text style={styles.smallBtnText}>Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.warnBtn}
              onPress={() => handleCancelMessage(item.id)}
            >
              <Text style={styles.smallBtnText}>Cancel</Text>
            </TouchableOpacity>
          </>
        )}
        {['FAILED', 'CANCELLED'].includes(item.status) && (
          <TouchableOpacity
            style={styles.primarySmallBtn}
            onPress={() => handleRetryMessage(item.id)}
          >
            <Text style={styles.smallBtnText}>Retry Now</Text>
          </TouchableOpacity>
        )}
        {item.status !== 'PROCESSING' && (
          <TouchableOpacity
            style={styles.dangerBtn}
            onPress={() => handleDeleteMessage(item.id)}
          >
            <Text style={styles.smallBtnText}>Delete</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  const renderHistoryItem = ({ item }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.recipient}>To: +{item.recipient}</Text>
        {renderStatusBadge(item.status)}
      </View>
      <Text style={styles.msgBody}>{item.message}</Text>
      <Text style={styles.metaText}>
        Sent At: {new Date(item.sentAt).toLocaleString()}
        {item.dryRun ? ' (Dry-Run)' : ''}
      </Text>
      {item.metaMessageId ? (
        <Text style={styles.metaText}>Meta ID: {item.metaMessageId}</Text>
      ) : null}
      {item.error ? <Text style={styles.errorText}>Error: {item.error}</Text> : null}
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.topActions}>
        <TouchableOpacity
          style={styles.greenBtn}
          onPress={() => setShowComposer((prev) => !prev)}
        >
          <Text style={styles.btnText}>
            {showComposer ? 'Close Form' : '+ Schedule Message'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.blueBtn} onPress={handleRunSchedulerNow}>
          <Text style={styles.btnText}>Run Due Now</Text>
        </TouchableOpacity>
      </View>

      {showComposer && (
        <ScrollView style={styles.composerCard}>
          <Text style={styles.composerTitle}>
            {editingId ? 'Edit Scheduled Message' : 'New Scheduled WhatsApp Message'}
          </Text>
          <TextInput
            style={styles.input}
            placeholder="Recipient WhatsApp (e.g. +919876543210)"
            keyboardType="phone-pad"
            value={recipient}
            onChangeText={setRecipient}
          />
          <TextInput
            style={[styles.input, { minHeight: 60 }]}
            placeholder="Message text"
            multiline
            value={messageText}
            onChangeText={setMessageText}
          />
          <TextInput
            style={styles.input}
            placeholder="Optional Meta Template Name"
            value={templateName}
            onChangeText={setTemplateName}
          />

          <View style={styles.pickerRow}>
            <TouchableOpacity
              style={styles.pickerBtn}
              onPress={() => setShowDatePicker(true)}
            >
              <Text style={styles.pickerBtnText}>{scheduleDate.toDateString()}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.pickerBtn}
              onPress={() => setShowTimePicker(true)}
            >
              <Text style={styles.pickerBtnText}>
                {scheduleDate.toLocaleTimeString()}
              </Text>
            </TouchableOpacity>
          </View>

          {showDatePicker && (
            <DateTimePicker
              value={scheduleDate}
              mode="date"
              minimumDate={new Date()}
              onChange={(e, selected) => {
                setShowDatePicker(false);
                if (selected) {
                  const next = new Date(scheduleDate);
                  next.setFullYear(
                    selected.getFullYear(),
                    selected.getMonth(),
                    selected.getDate()
                  );
                  setScheduleDate(next);
                }
              }}
            />
          )}

          {showTimePicker && (
            <DateTimePicker
              value={scheduleDate}
              mode="time"
              onChange={(e, selected) => {
                setShowTimePicker(false);
                if (selected) {
                  const next = new Date(scheduleDate);
                  next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
                  setScheduleDate(next);
                }
              }}
            />
          )}

          <View style={styles.repeatRow}>
            {['once', 'daily'].map((r) => (
              <TouchableOpacity
                key={r}
                style={[styles.repeatChip, repeatType === r && styles.repeatChipActive]}
                onPress={() => setRepeatType(r)}
              >
                <Text
                  style={[
                    styles.repeatChipText,
                    repeatType === r && styles.repeatChipTextActive,
                  ]}
                >
                  {r.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.consentRow}>
            <Text style={styles.consentLabel}>Recipient consent confirmed</Text>
            <Switch value={consentConfirmed} onValueChange={setConsentConfirmed} />
          </View>

          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.greenBtn} onPress={handleSaveScheduled}>
              <Text style={styles.btnText}>{editingId ? 'Update' : 'Schedule'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.grayBtn} onPress={resetComposer}>
              <Text style={styles.btnText}>Discard</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}

      <View style={styles.tabs}>
        {[
          { key: 'scheduled', label: `Scheduled (${scheduledMessages.length})` },
          { key: 'history', label: `History (${historyList.length})` },
          { key: 'tools', label: 'Test & Opt-Outs' },
        ].map((tab) => (
          <TouchableOpacity
            key={tab.key}
            style={[styles.tab, activeTab === tab.key && styles.tabActive]}
            onPress={() => setActiveTab(tab.key)}
          >
            <Text style={[styles.tabText, activeTab === tab.key && styles.tabTextActive]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {activeTab === 'scheduled' && (
        <FlatList
          data={scheduledMessages}
          keyExtractor={(item) => item.id}
          renderItem={renderScheduledItem}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={loadData} />
          }
          ListEmptyComponent={
            <Text style={styles.empty}>No scheduled WhatsApp messages yet.</Text>
          }
        />
      )}

      {activeTab === 'history' && (
        <FlatList
          data={historyList}
          keyExtractor={(item) => item.id}
          renderItem={renderHistoryItem}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={loadData} />
          }
          ListEmptyComponent={
            <Text style={styles.empty}>No sent message history yet.</Text>
          }
        />
      )}

      {activeTab === 'tools' && (
        <ScrollView>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Send Immediate Test Message</Text>
            <TextInput
              style={styles.input}
              placeholder="Recipient WhatsApp (+919876543210)"
              keyboardType="phone-pad"
              value={testPhone}
              onChangeText={setTestPhone}
            />
            <TextInput
              style={styles.input}
              placeholder="Test message"
              value={testMsg}
              onChangeText={setTestMsg}
            />
            <TouchableOpacity style={styles.greenBtn} onPress={handleSendTest}>
              <Text style={styles.btnText}>Send Test WhatsApp Message</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Opt-Out Blocklist</Text>
            <TextInput
              style={styles.input}
              placeholder="Phone number to opt out"
              keyboardType="phone-pad"
              value={optOutPhone}
              onChangeText={setOptOutPhone}
            />
            <TouchableOpacity style={styles.warnBtn} onPress={handleAddOptOut}>
              <Text style={styles.btnText}>Add to Opt-Out List</Text>
            </TouchableOpacity>

            {optOuts.map((o) => (
              <View key={o.phone} style={styles.optOutRow}>
                <Text style={styles.metaText}>+{o.phone} ({o.reason})</Text>
                <TouchableOpacity onPress={() => handleRemoveOptOut(o.phone)}>
                  <Text style={styles.reEnableText}>Re-enable</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  unauthContainer: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heading: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  unauthText: {
    textAlign: 'center',
    color: '#555',
    marginBottom: 20,
    lineHeight: 20,
  },
  topActions: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  greenBtn: {
    flex: 1,
    backgroundColor: '#2e7d32',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  blueBtn: {
    flex: 1,
    backgroundColor: '#1976D2',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  grayBtn: {
    flex: 1,
    backgroundColor: '#757575',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  primaryBtn: {
    backgroundColor: '#1976D2',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 8,
  },
  btnText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  composerCard: {
    maxHeight: 340,
    backgroundColor: '#f5f5f5',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#ccc',
    marginBottom: 12,
  },
  composerTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#aaa',
    borderRadius: 8,
    padding: 10,
    backgroundColor: '#fff',
    marginBottom: 8,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  pickerBtn: {
    flex: 1,
    backgroundColor: '#e3eaf5',
    padding: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  pickerBtnText: {
    color: '#174c91',
    fontWeight: '600',
    fontSize: 12,
  },
  repeatRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  repeatChip: {
    flex: 1,
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#1976D2',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  repeatChipActive: {
    backgroundColor: '#1976D2',
  },
  repeatChipText: {
    color: '#1976D2',
    fontWeight: 'bold',
    fontSize: 12,
  },
  repeatChipTextActive: {
    color: '#fff',
  },
  consentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  consentLabel: {
    fontSize: 13,
    color: '#333',
  },
  tabs: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12,
  },
  tab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#e0e0e0',
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: '#174c91',
  },
  tabText: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#333',
  },
  tabTextActive: {
    color: '#fff',
  },
  card: {
    backgroundColor: '#f5f5f5',
    padding: 14,
    borderRadius: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  recipient: {
    fontWeight: 'bold',
    fontSize: 15,
  },
  badge: {
    fontSize: 11,
    fontWeight: 'bold',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  msgBody: {
    fontSize: 14,
    marginBottom: 6,
    color: '#222',
  },
  metaText: {
    fontSize: 12,
    color: '#555',
    marginTop: 2,
  },
  errorText: {
    fontSize: 12,
    color: '#c62828',
    marginTop: 4,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  editBtn: {
    flex: 1,
    backgroundColor: '#1976D2',
    padding: 9,
    borderRadius: 6,
    alignItems: 'center',
  },
  warnBtn: {
    flex: 1,
    backgroundColor: '#ef6c00',
    padding: 10,
    borderRadius: 6,
    alignItems: 'center',
  },
  primarySmallBtn: {
    flex: 1,
    backgroundColor: '#2e7d32',
    padding: 9,
    borderRadius: 6,
    alignItems: 'center',
  },
  dangerBtn: {
    flex: 1,
    backgroundColor: '#e53935',
    padding: 9,
    borderRadius: 6,
    alignItems: 'center',
  },
  smallBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 12,
  },
  empty: {
    textAlign: 'center',
    marginTop: 40,
    color: 'gray',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  optOutRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#ddd',
  },
  reEnableText: {
    color: '#1976D2',
    fontWeight: 'bold',
    fontSize: 12,
  },
});
