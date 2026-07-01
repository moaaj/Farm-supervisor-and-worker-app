import { IconSymbol } from '@/components/ui/icon-symbol';
import { streamAIMessage, type FarmContext } from '@/services/aiChatService';
import { fetchTasks } from '@/services/taskService';
import { fetchWorkers } from '@/services/workerService';
import { fetchAssets } from '@/services/assetService';
import { fetchAreas } from '@/services/areaService';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface ChatMessage {
  id: string;
  text: string;
  isUser: boolean;
  timestamp: Date;
  typing?: boolean;
  imageUri?: string;
}

interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
}

export default function AIChatScreen() {
  const router = useRouter();
  const scrollViewRef = useRef<ScrollView>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: '1',
      text: "Hi! I'm your AI Farm Assistant. I can help you with task assignments, equipment maintenance, worker scheduling, and operational insights. What would you like to know?",
      isUser: false,
      timestamp: new Date(),
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [streamedText, setStreamedText] = useState('');
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [timeToFirstTokenMs, setTimeToFirstTokenMs] = useState<number | null>(null);
  const [conversationHistory, setConversationHistory] = useState<ConversationMessage[]>([]);
  const [farmContext, setFarmContext] = useState<FarmContext>({});
  const [quickQuestionsCollapsed, setQuickQuestionsCollapsed] = useState(true);
  const [selectedImageUri, setSelectedImageUri] = useState<string | null>(null);
  const [lastFailedDraft, setLastFailedDraft] = useState<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const pendingWordBufferRef = useRef('');
  const cursorOpacity = useRef(new Animated.Value(1)).current;

  // Load farm context for personalized AI responses
  useEffect(() => {
    let cancelled = false;
    async function loadContext() {
      try {
        const [tasksRes, workersRes, assetsRes, areasRes] = await Promise.all([
          fetchTasks({}),
          fetchWorkers(),
          fetchAssets(),
          fetchAreas(),
        ]);
        if (cancelled) return;
        const tasks = tasksRes.success && tasksRes.data ? tasksRes.data : [];
        const activeTasks = tasks.filter((t: { status: string }) => t.status === 'Pending' || t.status === 'In Progress').length;
        const workers = workersRes.success && workersRes.data ? workersRes.data.length : 0;
        const maintenance = assetsRes.success && assetsRes.data
          ? assetsRes.data.filter((a: { status: string }) => a.status === 'Maintenance Required').length
          : 0;
        const areas = areasRes.success && areasRes.data ? areasRes.data.length : 0;
        const recentTasks = tasks.slice(0, 5).map((t: { title?: string }) => ({ title: t.title }));
        setFarmContext({ activeTasks, workers, maintenance, areas, recentTasks });
      } catch (e) {
        if (!cancelled) setFarmContext({});
      }
    }
    loadContext();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  const quickQuestions = [
    "Who should I assign for harvesting?",
    "What are today's priorities?",
    "How to maintain farm equipment?",
    "Tips for improving crop yield",
    "Help me manage my workers",
    "What should I do if I find diseased trees?",
  ];

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    if (!isTyping) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(cursorOpacity, {
          toValue: 0,
          duration: 450,
          useNativeDriver: true,
        }),
        Animated.timing(cursorOpacity, {
          toValue: 1,
          duration: 450,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
      cursorOpacity.setValue(1);
    };
  }, [cursorOpacity, isTyping]);

  useEffect(() => {
    if (!streamingMessageId) return;
    setMessages((prev) =>
      prev.map((msg) =>
        msg.id === streamingMessageId ? { ...msg, text: streamedText } : msg,
      ),
    );
  }, [streamedText, streamingMessageId]);

  const scrollToBottom = () => {
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

const sendMessage = async (text: string) => {
  if ((!text.trim() && !selectedImageUri) || isTyping) return;

  const userMessage: ChatMessage = {
    id: Date.now().toString(),
    text: text.trim() || '📷 Photo attached',
    isUser: true,
    timestamp: new Date(),
    imageUri: selectedImageUri || undefined,
  };

  // Update UI immediately
  setMessages(prev => [...prev, userMessage]);
  setLastFailedDraft(null);
  setInputText('');
  setIsTyping(true);
  setTimeToFirstTokenMs(null);

  const updatedHistory: ConversationMessage[] = [
    ...conversationHistory,
    { role: 'user', content: text.trim() || '[Photo attached]' }
  ];

  const assistantMessageId = `${Date.now()}-assistant`;
  setStreamingMessageId(assistantMessageId);
  setStreamedText('');
  pendingWordBufferRef.current = '';
  setMessages(prev => [
    ...prev,
    {
      id: assistantMessageId,
      text: '',
      isUser: false,
      timestamp: new Date(),
      typing: true,
    }
  ]);

  try {
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
    }
    streamAbortRef.current = new AbortController();

    await streamAIMessage({
      message: text.trim(),
      imageUri: selectedImageUri || undefined,
      conversationHistory: updatedHistory,
      context: farmContext,
      signal: streamAbortRef.current.signal,
      onFirstToken: (ttft) => {
        setTimeToFirstTokenMs(ttft);
      },
      onToken: (chunk) => {
        pendingWordBufferRef.current += chunk;
        const parts = pendingWordBufferRef.current.split(/\s+/);
        if (parts.length > 1) {
          const complete = parts.slice(0, -1).join(' ');
          pendingWordBufferRef.current = parts[parts.length - 1] || '';
          if (complete) {
            setStreamedText((prev) => `${prev}${complete} `);
          }
        }
      },
      onDone: (fullText) => {
        const tail = pendingWordBufferRef.current.trim();
        const finalText = tail
          ? `${(fullText || streamedText).trim()}`
          : (fullText || streamedText).trim();
        setStreamedText(finalText);
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId
              ? { ...msg, text: finalText, typing: false }
              : msg,
          ),
        );
        setConversationHistory([
          ...updatedHistory,
          { role: 'assistant', content: finalText }
        ]);
      },
      onError: () => {
        // handled in catch
      },
    });
  } catch (error) {
    const fallbackText = "⚠️ Sorry, I couldn’t respond right now. Please try again.";
    setLastFailedDraft(text.trim() || '[Photo attached]');
    setMessages((prev) =>
      prev.map((msg) =>
        msg.id === assistantMessageId
          ? { ...msg, text: fallbackText, typing: false }
          : msg,
      ),
    );
  } finally {
    pendingWordBufferRef.current = '';
    streamAbortRef.current = null;
    setSelectedImageUri(null);
    setStreamingMessageId(null);
    setIsTyping(false);
  }
};

  const pickChatImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
        base64: true,
      });
      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        if (asset.base64) {
          const mime = asset.mimeType || 'image/jpeg';
          setSelectedImageUri(`data:${mime};base64,${asset.base64}`);
        } else if (asset.uri) {
          setSelectedImageUri(asset.uri);
        }
      }
    } catch (error) {
      // ignore picker errors and keep chat usable
    }
  };


  const handleQuickQuestion = (question: string) => {
    sendMessage(question);
  };

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  // Formatter for structured AI sections + basic bold support
  const renderFormattedText = (text: string, isUser: boolean) => {
    if (!isUser) {
      const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
      const hasStructured =
        lines.some((l) => l.toLowerCase().startsWith('summary:')) ||
        lines.some((l) => l.toLowerCase().startsWith('key insights:')) ||
        lines.some((l) => l.toLowerCase().startsWith('actionable recommendations:'));

      if (hasStructured) {
        return (
          <View>
            {lines.map((line, idx) => {
              const lower = line.toLowerCase();
              if (lower.startsWith('summary:')) {
                return (
                  <View key={`s-${idx}`} style={styles.sectionBlock}>
                    <Text style={styles.sectionTitle}>Summary</Text>
                    <Text style={[styles.messageText, styles.aiText]}>
                      {line.replace(/^summary:\s*/i, '') || 'No data available'}
                    </Text>
                  </View>
                );
              }
              if (lower.startsWith('key insights:')) {
                return (
                  <View key={`k-${idx}`} style={styles.sectionBlock}>
                    <Text style={styles.sectionTitle}>Key Insights</Text>
                    <Text style={[styles.messageText, styles.aiText]}>
                      {line.replace(/^key insights:\s*/i, '') || 'No data available'}
                    </Text>
                  </View>
                );
              }
              if (lower.startsWith('actionable recommendations:')) {
                return (
                  <View key={`a-${idx}`} style={styles.sectionBlock}>
                    <Text style={styles.sectionTitle}>Actionable Recommendations</Text>
                    <Text style={[styles.messageText, styles.aiText]}>
                      {line.replace(/^actionable recommendations:\s*/i, '') || 'No data available'}
                    </Text>
                  </View>
                );
              }
              return (
                <Text key={`l-${idx}`} style={[styles.messageText, styles.aiText]}>
                  {line}
                </Text>
              );
            })}
          </View>
        );
      }
    }

    const parts: React.ReactNode[] = [];
    let remaining = text;
    let key = 0;
    while (remaining.length > 0) {
      const boldStart = remaining.indexOf('**');
      if (boldStart === -1) {
        parts.push(<Text key={key++} style={isUser ? styles.userText : styles.aiText}>{remaining}</Text>);
        break;
      }
      if (boldStart > 0) {
        parts.push(<Text key={key++} style={isUser ? styles.userText : styles.aiText}>{remaining.slice(0, boldStart)}</Text>);
      }
      const boldEnd = remaining.indexOf('**', boldStart + 2);
      if (boldEnd === -1) {
        parts.push(<Text key={key++} style={isUser ? styles.userText : styles.aiText}>{remaining.slice(boldStart)}</Text>);
        break;
      }
      parts.push(
        <Text key={key++} style={[isUser ? styles.userText : styles.aiText, { fontWeight: '700' }]}>
          {remaining.slice(boldStart + 2, boldEnd)}
        </Text>
      );
      remaining = remaining.slice(boldEnd + 2);
    }
    return <Text style={[styles.messageText, isUser ? styles.userText : styles.aiText]}>{parts}</Text>;
  };

  const renderMessage = (message: ChatMessage) => (
    <View
      key={message.id}
      style={[
        styles.messageContainer,
        message.isUser ? styles.userMessage : styles.aiMessage
      ]}
    >
      {!message.isUser && (
        <View style={styles.aiAvatar}>
          <IconSymbol name="brain.head.profile" size={16} color="#9C27B0" />
        </View>
      )}
      
      <View
        style={[
          styles.messageBubble,
          message.isUser ? styles.userBubble : styles.aiBubble
        ]}
      >
        {message.isUser ? (
          <View>
            {message.imageUri ? (
              <Image source={{ uri: message.imageUri }} style={styles.chatImage} />
            ) : null}
            <Text style={[styles.messageText, styles.userText]}>{message.text}</Text>
          </View>
        ) : (
          <View style={styles.aiTextRow}>
            <View style={styles.aiTextContent}>
              {renderFormattedText(message.text, false)}
            </View>
            {message.typing && isTyping && (
              <Animated.Text style={[styles.streamingCursor, { opacity: cursorOpacity }]}>
                |
              </Animated.Text>
            )}
          </View>
        )}
        <Text
          style={[
            styles.messageTime,
            message.isUser ? styles.userTime : styles.aiTime
          ]}
        >
          {formatTime(message.timestamp)}
        </Text>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <IconSymbol name="chevron.left" size={24} color="#9C27B0" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>AI Farm Assistant</Text>
          <View style={styles.statusIndicator}>
            <View style={styles.onlineDot} />
            <Text style={styles.statusText}>
              {timeToFirstTokenMs != null ? `TTFT ${timeToFirstTokenMs}ms` : 'Online'}
            </Text>
          </View>
        </View>
        <TouchableOpacity style={styles.moreButton} activeOpacity={0.7}>
          <IconSymbol name="sparkles" size={20} color="#9C27B0" />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* Messages */}
        <ScrollView
          ref={scrollViewRef}
          style={styles.messagesContainer}
          contentContainerStyle={styles.messagesContent}
          showsVerticalScrollIndicator={false}
        >
          {messages.map(renderMessage)}
        </ScrollView>

        {/* Optional suggestions panel (collapsed by default for ChatGPT-like flow) */}
        <View style={styles.quickQuestionsContainer}>
          <TouchableOpacity
            style={styles.quickToggleButton}
            onPress={() => setQuickQuestionsCollapsed((prev) => !prev)}
            activeOpacity={0.8}
          >
            <Text style={styles.quickQuestionsTitle}>
              {quickQuestionsCollapsed ? 'Show suggestions' : 'Hide suggestions'}
            </Text>
            <IconSymbol
              name={quickQuestionsCollapsed ? 'chevron.down' : 'chevron.up'}
              size={16}
              color="#9C27B0"
            />
          </TouchableOpacity>

          {!quickQuestionsCollapsed && (
            <View style={styles.quickQuestionsGrid}>
              {quickQuestions.map((question, index) => (
                <TouchableOpacity
                  key={index}
                  style={styles.quickQuestionButton}
                  onPress={() => handleQuickQuestion(question)}
                  activeOpacity={0.8}
                  disabled={isTyping}
                >
                  <Text style={styles.quickQuestionText}>{question}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {/* Input */}
        <View style={styles.inputContainer}>
          {lastFailedDraft ? (
            <TouchableOpacity
              style={styles.retryBanner}
              onPress={() => sendMessage(lastFailedDraft)}
              activeOpacity={0.8}
              disabled={isTyping}
            >
              <Text style={styles.retryBannerText}>Retry last message</Text>
            </TouchableOpacity>
          ) : null}
          {selectedImageUri ? (
            <View style={styles.attachmentPreviewRow}>
              <Image source={{ uri: selectedImageUri }} style={styles.attachmentPreview} />
              <TouchableOpacity
                style={styles.attachmentRemove}
                onPress={() => setSelectedImageUri(null)}
                activeOpacity={0.8}
              >
                <IconSymbol name="trash.fill" size={16} color="#9C27B0" />
              </TouchableOpacity>
            </View>
          ) : null}
          <View style={styles.inputWrapper}>
            <TouchableOpacity
              style={styles.attachButton}
              onPress={pickChatImage}
              disabled={isTyping}
              activeOpacity={0.8}
            >
              <IconSymbol name="photo.fill" size={20} color="#9C27B0" />
            </TouchableOpacity>
            <TextInput
              style={styles.textInput}
              placeholder="Ask me anything about your farm..."
              placeholderTextColor="#999999"
              value={inputText}
              onChangeText={setInputText}
              multiline
              maxLength={500}
            />
            <TouchableOpacity
              style={[
                styles.sendButton,
                (inputText.trim() || selectedImageUri) ? styles.sendButtonActive : styles.sendButtonDisabled
              ]}
              onPress={() => sendMessage(inputText)}
              disabled={(!inputText.trim() && !selectedImageUri) || isTyping}
              activeOpacity={0.8}
            >
              {isTyping ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <IconSymbol name="paperplane.fill" size={20} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFE',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3E5F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1A237E',
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#4CAF50',
    marginRight: 4,
  },
  statusText: {
    fontSize: 12,
    color: '#4CAF50',
    fontWeight: '500',
  },
  moreButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3E5F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  keyboardView: {
    flex: 1,
  },
  messagesContainer: {
    flex: 1,
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 32,
  },
  messageContainer: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  userMessage: {
    justifyContent: 'flex-end',
  },
  aiMessage: {
    justifyContent: 'flex-start',
  },
  aiAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3E5F5',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
    marginTop: 4,
  },
  messageBubble: {
    maxWidth: '75%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
  },
  userBubble: {
    backgroundColor: '#9C27B0',
    marginLeft: 'auto',
  },
  aiBubble: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F0F0F0',
  },
  typingBubble: {
    paddingVertical: 16,
  },
  messageText: {
    fontSize: 16,
    lineHeight: 22,
  },
  userText: {
    color: '#FFFFFF',
  },
  aiText: {
    color: '#333333',
  },
  aiTextRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  aiTextContent: {
    flexShrink: 1,
  },
  sectionBlock: {
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#7B1FA2',
    marginBottom: 2,
    textTransform: 'uppercase',
  },
  streamingCursor: {
    color: '#9C27B0',
    marginLeft: 3,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '700',
  },
  chatImage: {
    width: 180,
    height: 140,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: '#EEE',
  },
  messageTime: {
    fontSize: 11,
    marginTop: 4,
  },
  userTime: {
    color: 'rgba(255, 255, 255, 0.7)',
    textAlign: 'right',
  },
  aiTime: {
    color: '#999999',
  },
  typingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  typingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#9C27B0',
    marginRight: 4,
  },
  typingText: {
    fontSize: 12,
    color: '#666666',
    fontStyle: 'italic',
  },
  quickQuestionsContainer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  quickToggleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  quickQuestionsTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666666',
    marginBottom: 8,
  },
  quickQuestionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickQuestionButton: {
    backgroundColor: '#F3E5F5',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    marginBottom: 8,
  },
  quickQuestionText: {
    fontSize: 12,
    color: '#9C27B0',
    fontWeight: '500',
  },
  inputContainer: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
    padding: 16,
  },
  retryBanner: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFF3E0',
    borderWidth: 1,
    borderColor: '#FFCC80',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 10,
  },
  retryBannerText: {
    color: '#8A4B08',
    fontSize: 12,
    fontWeight: '600',
  },
  attachmentPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 10,
  },
  attachmentPreview: {
    width: 72,
    height: 72,
    borderRadius: 10,
    backgroundColor: '#EEE',
  },
  attachmentRemove: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F3E5F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: '#F8F9FA',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  attachButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F3E5F5',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    marginBottom: 2,
  },
  textInput: {
    flex: 1,
    fontSize: 16,
    color: '#333333',
    maxHeight: 100,
    paddingVertical: 8,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  sendButtonActive: {
    backgroundColor: '#9C27B0',
  },
  sendButtonDisabled: {
    backgroundColor: '#CCCCCC',
  },
});