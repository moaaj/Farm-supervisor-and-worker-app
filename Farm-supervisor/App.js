import React, { useState, useEffect, useCallback } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from "react-native";
import { io } from "socket.io-client";
import axios from "axios";
import { SOCKET_URL, BASE_URL } from "../shared/config.js";

/**
 * Supervisor app entry: connects to Socket.IO and allows assigning a task
 * to a worker by workerId via "newTask" event.
 */
function SupervisorApp() {
  const [socket, setSocket] = useState(null);
  const [workerId, setWorkerId] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(true);

  useEffect(() => {
    const s = io(SOCKET_URL, {
      transports: ["websocket", "polling"],
      autoConnect: true,
    });

    s.on("connect", () => {
      setConnected(true);
      setConnecting(false);
      // Join supervisor room to receive jobAssigned/jobUpdated events
      try {
        s.emit("joinSupervisor");
      } catch (e) {
        console.warn("Failed to join supervisor room:", e);
      }
    });

    s.on("connect_error", (err) => {
      setConnected(false);
      setConnecting(false);
      console.warn("Socket connect_error:", err.message);
    });

    s.on("disconnect", () => {
      setConnected(false);
    });

    s.on("jobAssigned", (payload) => {
      console.log("Supervisor received jobAssigned:", payload);
      Alert.alert(
        "Job assigned",
        `New job assigned: ${payload?.title || payload?.task?.title || ""}`,
      );
    });

    s.on("jobUpdated", (payload) => {
      console.log("Supervisor received jobUpdated:", payload);
      Alert.alert("Job updated", `Job updated: ${payload?.title || ""}`);
    });

    setSocket(s);
    return () => {
      s.removeAllListeners();
      s.disconnect();
    };
  }, []);

  const saveTaskToApi = useCallback(async (id, task) => {
    try {
      await axios.post(`${BASE_URL}/tasks`, {
        workerId: id,
        task,
      });
    } catch (error) {
      console.warn("Failed to save task to API:", error?.message || error);
    }
  }, []);

  const handleAssignTask = useCallback(() => {
    const id = workerId.trim();
    if (!id) {
      Alert.alert("Error", "Please enter a worker ID.");
      return;
    }
    if (!socket?.connected) {
      Alert.alert(
        "Not connected",
        "Socket is not connected. Check server and SOCKET_URL.",
      );
      return;
    }

    const task = {
      title: taskTitle.trim() || "New task",
      assignedAt: new Date().toISOString(),
    };

    socket.emit("newTask", { workerId: id, task });
    // Also persist task via REST API
    void saveTaskToApi(id, task);
    Alert.alert("Sent", `Task "${task.title}" assigned to worker ${id}.`);
  }, [workerId, taskTitle, socket, saveTaskToApi]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Supervisor</Text>

        <View style={styles.statusRow}>
          {connecting ? (
            <ActivityIndicator size="small" color="#2E7D32" />
          ) : (
            <View
              style={[
                styles.badge,
                connected ? styles.badgeConnected : styles.badgeDisconnected,
              ]}
            />
          )}
          <Text style={styles.statusText}>
            {connecting
              ? "Connecting…"
              : connected
                ? "Connected"
                : "Disconnected"}
          </Text>
        </View>

        <Text style={styles.label}>Worker ID</Text>
        <TextInput
          style={styles.input}
          value={workerId}
          onChangeText={setWorkerId}
          placeholder="e.g. worker-1"
          placeholderTextColor="#999"
          autoCapitalize="none"
          editable={true}
        />

        <Text style={styles.label}>Task title (optional)</Text>
        <TextInput
          style={styles.input}
          value={taskTitle}
          onChangeText={setTaskTitle}
          placeholder="e.g. Prune block A"
          placeholderTextColor="#999"
          editable={true}
        />

        <TouchableOpacity
          style={[
            styles.button,
            (!connected || !workerId.trim()) && styles.buttonDisabled,
          ]}
          onPress={handleAssignTask}
          disabled={!connected || !workerId.trim()}
          activeOpacity={0.8}
        >
          <Text style={styles.buttonText}>Assign task to worker</Text>
        </TouchableOpacity>

        <Text style={styles.hint}>
          Emits "newTask" with workerId and task. Backend should forward to
          worker room (e.g. newWork).
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
  },
  content: {
    flex: 1,
    padding: 24,
    justifyContent: "center",
    maxWidth: 400,
    alignSelf: "center",
    width: "100%",
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    color: "#1a1a1a",
    marginBottom: 24,
    textAlign: "center",
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 24,
    gap: 8,
  },
  badge: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  badgeConnected: {
    backgroundColor: "#2E7D32",
  },
  badgeDisconnected: {
    backgroundColor: "#c62828",
  },
  statusText: {
    fontSize: 14,
    color: "#555",
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: "#333",
    marginBottom: 8,
  },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 20,
    color: "#1a1a1a",
  },
  button: {
    backgroundColor: "#2E7D32",
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 8,
  },
  buttonDisabled: {
    backgroundColor: "#9e9e9e",
    opacity: 0.8,
  },
  buttonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  hint: {
    fontSize: 12,
    color: "#666",
    marginTop: 20,
    textAlign: "center",
    lineHeight: 18,
  },
});

export default SupervisorApp;
