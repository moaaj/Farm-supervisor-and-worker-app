import React, { useEffect, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  FlatList,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { io } from 'socket.io-client';
import { SOCKET_URL } from '../shared/config.js';

/**
 * Worker app entry:
 * - Connects to Socket.IO using shared SOCKET_URL
 * - Lets the user set this device's workerId
 * - Listens for "newTask" events
 * - Shows only tasks where payload.workerId matches this worker's id
 */
function WorkerApp() {
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [workerId, setWorkerId] = useState('');
  const [tasks, setTasks] = useState([]);

  useEffect(() => {
    const s = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });

    s.on('connect', () => {
      setConnected(true);
      setConnecting(false);
    });

    s.on('connect_error', (err) => {
      console.warn('Worker socket connect_error:', err.message);
      setConnected(false);
      setConnecting(false);
    });

    s.on('disconnect', () => {
      setConnected(false);
    });

    // Listen for newTask events from backend/supervisor
    s.on('newTask', (payload) => {
      try {
        if (!payload) return;
        const { workerId: targetId, task } = payload;
        if (!targetId || !task) return;

        // Only add tasks for this worker
        if (!workerId || targetId !== workerId.trim()) {
          return;
        }

        setTasks((prev) => [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            workerId: targetId,
            ...task,
          },
          ...prev,
        ]);
      } catch (e) {
        console.warn('WorkerApp: invalid newTask payload', e);
      }
    });

    setSocket(s);

    return () => {
      s.removeAllListeners();
      s.disconnect();
    };
  }, [workerId]);

  const renderItem = useCallback(({ item }) => {
    return (
      <View style={styles.taskCard}>
        <Text style={styles.taskTitle}>{item.title || 'Task'}</Text>
        {item.description ? <Text style={styles.taskDescription}>{item.description}</Text> : null}
        {item.assignedAt ? (
          <Text style={styles.taskMeta}>Assigned at: {new Date(item.assignedAt).toLocaleString()}</Text>
        ) : null}
      </View>
    );
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Worker</Text>
        <View style={styles.statusRow}>
          {connecting ? (
            <ActivityIndicator size="small" color="#1565C0" />
          ) : (
            <View style={[styles.badge, connected ? styles.badgeConnected : styles.badgeDisconnected]} />
          )}
          <Text style={styles.statusText}>
            {connecting ? 'Connecting…' : connected ? 'Connected' : 'Disconnected'}
          </Text>
        </View>
      </View>

      <View style={styles.content}>
        <Text style={styles.label}>Worker ID</Text>
        <TextInput
          style={styles.input}
          value={workerId}
          onChangeText={setWorkerId}
          placeholder="e.g. worker-1"
          placeholderTextColor="#999"
          autoCapitalize="none"
        />
        <Text style={styles.hint}>
          This app will only display tasks where payload.workerId matches this ID on \"newTask\" events.
        </Text>

        <View style={styles.listHeader}>
          <Text style={styles.listTitle}>Received tasks</Text>
          <TouchableOpacity
            style={styles.clearButton}
            onPress={() => setTasks([])}
            disabled={tasks.length === 0}
          >
            <Text style={[styles.clearButtonText, tasks.length === 0 && styles.clearButtonTextDisabled]}>
              Clear
            </Text>
          </TouchableOpacity>
        </View>

        {tasks.length === 0 ? (
          <Text style={styles.emptyText}>No tasks received yet.</Text>
        ) : (
          <FlatList
            data={tasks}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.list}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1a1a1a',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  badgeConnected: {
    backgroundColor: '#2E7D32',
  },
  badgeDisconnected: {
    backgroundColor: '#c62828',
  },
  statusText: {
    fontSize: 12,
    color: '#555',
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 16,
    color: '#1a1a1a',
  },
  hint: {
    fontSize: 12,
    color: '#666',
    marginTop: 8,
    marginBottom: 16,
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 8,
  },
  listTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  clearButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  clearButtonText: {
    fontSize: 12,
    color: '#1565C0',
    fontWeight: '600',
  },
  clearButtonTextDisabled: {
    color: '#aaa',
  },
  emptyText: {
    fontSize: 14,
    color: '#777',
    marginTop: 12,
  },
  list: {
    paddingTop: 8,
    paddingBottom: 24,
  },
  taskCard: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  taskTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 4,
  },
  taskDescription: {
    fontSize: 14,
    color: '#555',
    marginBottom: 4,
  },
  taskMeta: {
    fontSize: 12,
    color: '#777',
  },
});

export default WorkerApp;

