import { IconSymbol } from '@/features/worker/components/ui/icon-symbol';
import { BorderRadius, Colors, FontSizes, FontWeights, Spacing } from '@/features/worker/constants/theme';
import { API_BASE_URL } from '@/features/worker/constants/config';
import { useAuth } from '@/features/worker/contexts/AuthContext';
import { useColorScheme } from '@/features/worker/hooks/use-color-scheme';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';

interface Message {
  id: string;
  text: string;
  sender: 'user' | 'ai';
  timestamp: Date;
  image?: string; // Optional image attachment
}

interface ChatHistoryItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

// Comprehensive fallback responses for when backend is unavailable
const FALLBACK_RESPONSES: Record<string, { keywords: string[]; response: string }> = {
  harvest: {
    keywords: ['harvest', 'ffb', 'fruit', 'bunch', 'cut', 'ripe', 'chisel', 'sickle'],
    response: `🌴 **FFB Harvesting Guide**

**When to Harvest:**
• Fruit bunches should be ripe (orange-red color)
• At least 10 loose fruits on the ground
• Avoid harvesting unripe bunches

**Tools & Technique:**
• Use chisel for palms under 3 meters
• Use sickle on pole for taller palms
• Cut at the base of the bunch stalk
• Make clean cuts to prevent disease

**Steps:**
1. Check ripeness before cutting
2. Position yourself safely
3. Cut the bunch stalk cleanly
4. Collect ALL loose fruits
5. Stack bunches at collection points

⚠️ Always wear safety helmet and boots!`
  },
  fertilizer: {
    keywords: ['fertilizer', 'manure', 'npk', 'nutrient', 'apply', 'spread', 'application'],
    response: `🧪 **Fertilizer Application Guide**

**Standard Application:**
• Amount: 3kg NPK compound per palm
• Spread in a circle around trunk (1.5m radius)
• Apply in the weeded circle area

**Best Timing:**
• Early morning (6-9 AM) or late afternoon (4-6 PM)
• Avoid midday heat
• Don't apply before heavy rain

**Steps:**
1. Ensure circle is weeded first
2. Measure correct amount (3kg/palm)
3. Spread evenly in the circle
4. Don't pile against trunk
5. Record application in your log

🧤 Always wear gloves and wash hands after!`
  },
  pest: {
    keywords: ['pest', 'beetle', 'bagworm', 'insect', 'damage', 'attack', 'rat', 'rodent'],
    response: `🐛 **Pest Control Guide**

**Common Pests:**

**1. Rhinoceros Beetle**
• Signs: V-shaped cuts on fronds, bore holes
• Action: Set pheromone traps
• Prevention: Remove rotting logs

**2. Bagworms**
• Signs: Small bags on fronds, defoliation
• Action: Apply Bacillus thuringiensis spray
• Prevention: Regular monitoring

**3. Rats**
• Signs: Gnaw marks, damaged bunches
• Action: Place bait stations
• Prevention: Keep area clean

📸 Report unusual pest activity with photos!`
  },
  disease: {
    keywords: ['disease', 'ganoderma', 'sick', 'fungus', 'yellow', 'rot', 'infection', 'health'],
    response: `🔬 **Disease Detection Guide**

**Ganoderma (Most Serious)**
• Signs: Bracket fungi at trunk base, yellowing fronds
• Action: Mark infected palms, isolate area
• Prevention: Early detection, proper sanitation

**Nutrient Deficiency Signs:**
• Yellow fronds = Nitrogen deficiency
• Orange spots = Magnesium deficiency
• Pale fronds = Potassium deficiency

**What To Do:**
1. Take clear photos of symptoms
2. Note the palm location/number
3. Report to supervisor immediately
4. Don't move soil from infected areas
5. Clean tools after working on sick palms

⚡ Early detection saves palms!`
  },
  safety: {
    keywords: ['safety', 'ppe', 'protect', 'accident', 'injury', 'careful', 'danger', 'equipment'],
    response: `⚠️ **Safety Guidelines**

**Required PPE:**
• Safety helmet (always when harvesting)
• Safety boots with steel toe
• Long sleeves and pants
• Gloves (for chemicals)
• Eye protection (when spraying)

**Safety Rules:**
1. Never work alone in remote areas
2. Stay hydrated - drink water regularly
3. Take breaks in shade during hot hours
4. Report ALL injuries within 24 hours
5. Know location of first aid kit

**Chemical Safety:**
• Read labels before use
• Wear full PPE when spraying
• Don't eat/drink while handling chemicals

🚨 Call supervisor for serious injuries!`
  },
  weather: {
    keywords: ['weather', 'rain', 'storm', 'thunder', 'hot', 'sun', 'climate'],
    response: `🌦️ **Weather Guidelines**

**Rainy Conditions:**
• Avoid harvesting during heavy rain
• Postpone spraying if rain expected in 4 hours
• Be careful on wet slopes

**Hot Weather:**
• Start work early (6 AM)
• Take breaks every 2 hours
• Drink water frequently (2L/day minimum)
• Rest in shade during peak heat (12-2 PM)

**Thunderstorms:**
• Stop work when thunder heard
• Move away from tall palms
• Don't shelter under single trees
• Wait 30 minutes after last thunder

📱 Check weather forecast daily!`
  },
  upload: {
    keywords: ['upload', 'photo', 'picture', 'camera', 'report', 'submit', 'image'],
    response: `📸 **How to Upload Work Photos**

**Steps:**
1. Go to the **Upload** tab
2. Select your task from the dropdown
3. Tap "Take Photo" or "Choose from Gallery"
4. Add a caption describing your work
5. GPS location captures automatically
6. Tap "Submit" to upload

**Photo Tips:**
• Take clear, well-lit photos
• Include the work area in frame
• For harvesting: show the cut bunch
• For fertilizing: show the spread pattern
• For pest/disease: close-up of symptoms

**AI Verification:**
• Photos are verified automatically
• Ensure you're at correct location
• Blurry photos will be flagged

✅ Your uploads help track progress!`
  },
  task: {
    keywords: ['task', 'job', 'work', 'assignment', 'todo', 'today', 'schedule'],
    response: `📋 **Task Management Guide**

**Viewing Tasks:**
• Go to **Tasks** tab for all assignments
• Tasks sorted by priority and due date
• Tap any task for full details

**Task Status:**
• 🔴 Pending - Not started
• 🟡 In Progress - Currently working
• 🟢 Completed - Finished

**Completing a Task:**
1. Start working on the task
2. Upload progress photos
3. Update status when done
4. Add any notes if needed

**Tips:**
• Complete high-priority tasks first
• Upload photos as proof of work
• Report issues to supervisor
• Check for new tasks daily

💪 Need help with a specific task? Just ask!`
  },
  greeting: {
    keywords: ['hello', 'hi', 'hey', 'good morning', 'good afternoon', 'good evening'],
    response: `Hello! 👋 I'm your AI plantation assistant.

I can help you with:
• 🌴 Harvesting techniques
• 🧪 Fertilizer application
• 🐛 Pest control
• 🔬 Disease detection
• ⚠️ Safety guidelines
• 📸 Photo uploads
• 📋 Task management

Just ask me anything about plantation work!`
  },
  thanks: {
    keywords: ['thank', 'thanks', 'appreciate', 'helpful'],
    response: `You're welcome! 😊 

I'm always here to help with your plantation work. Feel free to ask if you need any more assistance.

Stay safe out there! 🌴`
  },
  help: {
    keywords: ['help', 'what can you do', 'features', 'options', 'menu'],
    response: `🤖 **How I Can Help You**

**For Workers:**
• 🌴 "How to harvest FFB?" - Harvesting guide
• 🧪 "Fertilizer tips" - Application methods
• 🐛 "Pest control" - Identification & treatment
• 🔬 "Disease detection" - Symptoms & reporting
• ⚠️ "Safety guidelines" - PPE & procedures
• 📸 "How to upload photos?" - Step by step
• 📋 "My tasks" - Task management

**Quick Tips:**
• Be specific in your questions
• I remember our conversation
• Ask follow-up questions anytime

What would you like to know?`
  }
};

const QUICK_PROMPTS = [
  "How to harvest FFB?",
  "Fertilizer application tips",
  "Pest control methods",
  "Safety guidelines",
];

export default function ChatScreen() {
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme];
  const scrollViewRef = useRef<ScrollView>(null);
  const { user, token } = useAuth();
  
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [isTyping, setIsTyping] = useState(false);
  const [conversationLoaded, setConversationLoaded] = useState(false);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);

  // Load chat history on mount
  useEffect(() => {
    loadChatHistory();
  }, []);

  // Scroll to bottom when messages change
  useEffect(() => {
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 100);
  }, [messages]);

  // Load chat history from backend or local storage
  const loadChatHistory = async () => {
    try {
      if (token) {
        const response = await fetch(`${API_BASE_URL}/chatbot/history?limit=50`, {
          headers: {
            'Authorization': `Bearer ${token}`,
          },
        });

        if (response.ok) {
          const history: ChatHistoryItem[] = await response.json();
          
          if (history.length > 0) {
            const loadedMessages: Message[] = history.map((item, index) => ({
              id: `history_${index}`,
              text: item.content,
              sender: item.role === 'user' ? 'user' : 'ai',
              timestamp: new Date(item.created_at),
            }));
            
            setMessages(loadedMessages);
            setConversationLoaded(true);
            return;
          }
        }
      }
    } catch (error) {
      console.log('Could not load chat history from server');
    }

    // Show welcome message if no history
    setMessages([
      {
        id: '1',
        text: getWelcomeMessage(),
        sender: 'ai',
        timestamp: new Date(),
      },
    ]);
    setConversationLoaded(true);
  };

  // Get personalized welcome message
  const getWelcomeMessage = () => {
    const hour = new Date().getHours();
    let greeting = 'Hello';
    if (hour < 12) greeting = 'Good morning';
    else if (hour < 17) greeting = 'Good afternoon';
    else greeting = 'Good evening';

    const name = user?.name?.split(' ')[0] || '';
    
    return `${greeting}${name ? `, ${name}` : ''}! 👋

I'm your AI plantation assistant. I can help you with:

• 🌴 Harvesting techniques
• 🧪 Fertilizer application  
• 🐛 Pest & disease control
• ⚠️ Safety guidelines
• 📸 Photo uploads
• 📋 Task management

How can I assist you today?`;
  };

  // Get fallback response based on keywords
  const getFallbackResponse = (userMessage: string): string => {
    const lowerMessage = userMessage.toLowerCase();
    
    // Check each category for keyword matches
    for (const [, data] of Object.entries(FALLBACK_RESPONSES)) {
      for (const keyword of data.keywords) {
        if (lowerMessage.includes(keyword)) {
          return data.response;
        }
      }
    }
    
    // Default response for unrecognized queries
    return `I understand you're asking about "${userMessage.substring(0, 40)}${userMessage.length > 40 ? '...' : ''}".

I can help you with:
• 🌴 Harvesting - "How to harvest FFB?"
• 🧪 Fertilizer - "Fertilizer application tips"
• 🐛 Pest Control - "How to control pests?"
• 🔬 Disease - "How to detect disease?"
• ⚠️ Safety - "Safety guidelines"
• 📸 Uploads - "How to upload photos?"

Could you please rephrase your question or choose one of the topics above?`;
  };

  // Send message to backend or use fallback
  const sendMessage = async (text?: string) => {
    const messageText = text || inputText.trim();
    if ((!messageText && !attachedImage) || isTyping) return;

    // Add user message immediately
    const userMessage: Message = {
      id: `user_${Date.now()}`,
      text: messageText || (attachedImage ? '📷 Image attached' : ''),
      sender: 'user',
      timestamp: new Date(),
      image: attachedImage || undefined,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputText('');
    const currentImage = attachedImage;
    setAttachedImage(null);
    setIsTyping(true);

    // Simulate typing delay like ChatGPT
    const typingDelay = Math.min(1000 + messageText.length * 20, 3000);

    try {
      // Try to send to backend
      const response = await fetch(`${API_BASE_URL}/chatbot/message`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: messageText,
          context: {
            user_name: user?.name,
            user_role: user?.role,
          },
        }),
      });

      if (response.ok) {
        const data = await response.json();
        
        // Add slight delay for natural feel
        await new Promise(resolve => setTimeout(resolve, 500));
        
        const aiResponse: Message = {
          id: `ai_${Date.now()}`,
          text: data.message,
          sender: 'ai',
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, aiResponse]);
      } else {
        throw new Error('Backend error');
      }
    } catch (error) {
      // Use fallback response
      await new Promise(resolve => setTimeout(resolve, typingDelay));
      
      // If image was attached, acknowledge it
      let responseText = getFallbackResponse(messageText);
      if (currentImage) {
        responseText = `📸 I received your image! 

${messageText ? responseText : `I can see the image you've shared. If this is related to:

• 🌴 **Harvesting** - I can help identify ripe bunches
• 🐛 **Pest issues** - Describe what you see for identification
• 🔬 **Disease symptoms** - Tell me about the affected area
• 📋 **Work proof** - Go to Upload tab to submit officially

What would you like to know about this image?`}`;
      }
      
      const aiResponse: Message = {
        id: `ai_${Date.now()}`,
        text: responseText,
        sender: 'ai',
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, aiResponse]);
    } finally {
      setIsTyping(false);
    }
  };

  // Clear chat history
  const clearChat = () => {
    const confirmClear = async () => {
      // Clear on backend
      if (token) {
        try {
          await fetch(`${API_BASE_URL}/chatbot/history`, {
            method: 'DELETE',
            headers: {
              'Authorization': `Bearer ${token}`,
            },
          });
        } catch (e) {}
      }

      // Reset to welcome message
      setMessages([
        {
          id: Date.now().toString(),
          text: `Chat cleared! 🧹\n\n${getWelcomeMessage()}`,
          sender: 'ai',
          timestamp: new Date(),
        },
      ]);
    };

    if (Platform.OS === 'web') {
      if (confirm('Clear all chat history?')) {
        confirmClear();
      }
    } else {
      Alert.alert(
        'Clear Chat',
        'Are you sure you want to clear all chat history?',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Clear', style: 'destructive', onPress: confirmClear },
        ]
      );
    }
  };

  // Attach image from gallery
  const attachImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'Please allow access to your photo library to attach images.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      setAttachedImage(result.assets[0].uri);
    }
  };

  // Take photo with camera
  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'Please allow access to your camera to take photos.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      setAttachedImage(result.assets[0].uri);
    }
  };

  // Show attachment options
  const showAttachmentOptions = () => {
    if (Platform.OS === 'web') {
      // On web, directly open gallery
      attachImage();
    } else {
      Alert.alert(
        'Attach Image',
        'Choose an option',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: '📷 Take Photo', onPress: takePhoto },
          { text: '🖼️ Choose from Gallery', onPress: attachImage },
        ]
      );
    }
  };

  // Remove attached image
  const removeAttachedImage = () => {
    setAttachedImage(null);
  };

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  };

  const formatDate = (date: Date) => {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (date.toDateString() === today.toDateString()) {
      return 'Today';
    } else if (date.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    } else {
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header - ChatGPT style */}
      <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <View style={styles.headerLeft}>
          <View style={[styles.aiAvatar, { backgroundColor: '#10a37f' }]}>
            <IconSymbol name="sparkles" size={20} color="#FFF" />
          </View>
          <View style={styles.headerInfo}>
            <Text style={[styles.headerTitle, { color: colors.text }]}>Plantation AI</Text>
            <Text style={[styles.headerSubtitle, { color: colors.textMuted }]}>
              Always here to help
            </Text>
          </View>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity 
            style={[styles.headerBtn, { backgroundColor: colors.backgroundSecondary }]}
            onPress={showAttachmentOptions}
          >
            <IconSymbol name="plus" size={18} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.headerBtn, { backgroundColor: colors.backgroundSecondary }]}
            onPress={clearChat}
          >
            <IconSymbol name="trash" size={18} color={colors.error} />
          </TouchableOpacity>
        </View>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.chatContainer}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}
      >
        <ScrollView
          ref={scrollViewRef}
          style={styles.messagesContainer}
          contentContainerStyle={styles.messagesContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Date separator for first message */}
          {messages.length > 0 && (
            <View style={styles.dateSeparator}>
              <Text style={[styles.dateText, { color: colors.textMuted }]}>
                {formatDate(messages[0].timestamp)}
              </Text>
            </View>
          )}

          {messages.map((message, index) => (
            <View key={message.id}>
              {/* Show date separator if day changed */}
              {index > 0 && 
                formatDate(message.timestamp) !== formatDate(messages[index - 1].timestamp) && (
                <View style={styles.dateSeparator}>
                  <Text style={[styles.dateText, { color: colors.textMuted }]}>
                    {formatDate(message.timestamp)}
                  </Text>
                </View>
              )}
              
              <View
                style={[
                  styles.messageRow,
                  message.sender === 'user' ? styles.userMessageRow : styles.aiMessageRow,
                ]}
              >
                {message.sender === 'ai' && (
                  <View style={[styles.messageAvatar, { backgroundColor: '#10a37f' }]}>
                    <IconSymbol name="sparkles" size={14} color="#FFF" />
                  </View>
                )}
                <View
                  style={[
                    styles.messageBubble,
                    message.sender === 'user'
                      ? [styles.userBubble, { backgroundColor: colors.primary }]
                      : [styles.aiBubble, { backgroundColor: colors.card }],
                  ]}
                >
                  {/* Show attached image if present */}
                  {message.image && (
                    <Image 
                      source={{ uri: message.image }} 
                      style={styles.messageImage}
                      resizeMode="cover"
                    />
                  )}
                  <Text
                    style={[
                      styles.messageText,
                      { color: message.sender === 'user' ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {message.text}
                  </Text>
                  <Text
                    style={[
                      styles.messageTime,
                      { color: message.sender === 'user' ? 'rgba(255,255,255,0.6)' : colors.textMuted },
                    ]}
                  >
                    {formatTime(message.timestamp)}
                  </Text>
                </View>
                {message.sender === 'user' && (
                  <View style={styles.userAvatarContainer}>
                    {user?.avatar_url ? (
                      <Image source={{ uri: user.avatar_url }} style={styles.userAvatar} />
                    ) : (
                      <View style={[styles.userAvatarPlaceholder, { backgroundColor: colors.primary }]}>
                        <Text style={styles.userAvatarInitial}>
                          {user?.name?.charAt(0)?.toUpperCase() || 'U'}
                        </Text>
                      </View>
                    )}
                  </View>
                )}
              </View>
            </View>
          ))}

          {/* Typing indicator */}
          {isTyping && (
            <View style={[styles.messageRow, styles.aiMessageRow]}>
              <View style={[styles.messageAvatar, { backgroundColor: '#10a37f' }]}>
                <IconSymbol name="sparkles" size={14} color="#FFF" />
              </View>
              <View style={[styles.typingBubble, { backgroundColor: colors.card }]}>
                <View style={styles.typingIndicator}>
                  <View style={[styles.typingDot, styles.typingDot1]} />
                  <View style={[styles.typingDot, styles.typingDot2]} />
                  <View style={[styles.typingDot, styles.typingDot3]} />
                </View>
                <Text style={[styles.typingText, { color: colors.textMuted }]}>
                  Thinking...
                </Text>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Quick Prompts - Show when few messages */}
        {messages.length <= 1 && !isTyping && (
          <View style={styles.quickPromptsSection}>
            <Text style={[styles.quickPromptsTitle, { color: colors.textMuted }]}>
              Try asking:
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quickPromptsContent}
            >
              {QUICK_PROMPTS.map((prompt, index) => (
                <TouchableOpacity
                  key={index}
                  style={[styles.quickPrompt, { backgroundColor: colors.card, borderColor: colors.border }]}
                  onPress={() => sendMessage(prompt)}
                >
                  <Text style={[styles.quickPromptText, { color: colors.text }]}>{prompt}</Text>
                  <IconSymbol name="arrow.right" size={14} color={colors.textMuted} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Attached Image Preview */}
        {attachedImage && (
          <View style={[styles.attachmentPreview, { backgroundColor: colors.card }]}>
            <Image source={{ uri: attachedImage }} style={styles.attachmentImage} />
            <View style={styles.attachmentInfo}>
              <Text style={[styles.attachmentText, { color: colors.text }]}>Image attached</Text>
              <Text style={[styles.attachmentHint, { color: colors.textMuted }]}>Add a message or send as is</Text>
            </View>
            <TouchableOpacity onPress={removeAttachedImage} style={styles.removeAttachment}>
              <IconSymbol name="xmark" size={18} color={colors.error} />
            </TouchableOpacity>
          </View>
        )}

        {/* Input Area - ChatGPT style */}
        <View style={[styles.inputContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.inputWrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {/* Attach button inside input */}
            <TouchableOpacity
              style={styles.attachButton}
              onPress={showAttachmentOptions}
              disabled={isTyping}
            >
              <IconSymbol name="plus" size={20} color={colors.primary} />
            </TouchableOpacity>
            <TextInput
              style={[styles.textInput, { color: colors.text }]}
              placeholder="Message Plantation AI..."
              placeholderTextColor={colors.textMuted}
              value={inputText}
              onChangeText={setInputText}
              multiline
              maxLength={1000}
              editable={!isTyping}
            />
            <TouchableOpacity
              style={[
                styles.sendButton,
                { 
                  backgroundColor: (inputText.trim() || attachedImage) && !isTyping ? '#10a37f' : colors.backgroundSecondary,
                },
              ]}
              onPress={() => sendMessage()}
              disabled={(!inputText.trim() && !attachedImage) || isTyping}
            >
              {isTyping ? (
                <ActivityIndicator size="small" color={colors.textMuted} />
              ) : (
                <IconSymbol
                  name="arrow.up"
                  size={18}
                  color={(inputText.trim() || attachedImage) ? '#FFFFFF' : colors.textMuted}
                />
              )}
            </TouchableOpacity>
          </View>
          <Text style={[styles.disclaimer, { color: colors.textMuted }]}>
            AI can make mistakes. Verify important information.
          </Text>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    paddingTop: Platform.OS === 'ios' ? 50 : Spacing.md,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  aiAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerInfo: {
    marginLeft: Spacing.sm,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatContainer: {
    flex: 1,
  },
  messagesContainer: {
    flex: 1,
  },
  messagesContent: {
    padding: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  dateSeparator: {
    alignItems: 'center',
    marginVertical: Spacing.md,
  },
  dateText: {
    fontSize: 12,
    fontWeight: '500',
  },
  messageRow: {
    flexDirection: 'row',
    marginBottom: Spacing.md,
    alignItems: 'flex-start',
  },
  userMessageRow: {
    justifyContent: 'flex-end',
  },
  aiMessageRow: {
    justifyContent: 'flex-start',
  },
  messageAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.sm,
    marginTop: 2,
  },
  userAvatarContainer: {
    marginLeft: Spacing.sm,
    marginTop: 2,
  },
  userAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  userAvatarPlaceholder: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarInitial: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
  messageBubble: {
    maxWidth: '80%',
    padding: Spacing.md,
    borderRadius: 16,
  },
  userBubble: {
    borderBottomRightRadius: 4,
  },
  aiBubble: {
    borderBottomLeftRadius: 4,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 22,
  },
  messageTime: {
    fontSize: 11,
    marginTop: 6,
    alignSelf: 'flex-end',
  },
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    gap: 8,
  },
  typingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  typingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10a37f',
  },
  typingDot1: {
    opacity: 0.4,
  },
  typingDot2: {
    opacity: 0.6,
  },
  typingDot3: {
    opacity: 0.8,
  },
  typingText: {
    fontSize: 13,
    fontStyle: 'italic',
  },
  quickPromptsSection: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  quickPromptsTitle: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 8,
  },
  quickPromptsContent: {
    gap: Spacing.sm,
  },
  quickPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    gap: 8,
  },
  quickPromptText: {
    fontSize: 13,
    fontWeight: '500',
  },
  inputContainer: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Platform.OS === 'ios' ? 100 : 90,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: 24,
    borderWidth: 1,
    paddingLeft: 6,
    paddingRight: 6,
    paddingVertical: 6,
  },
  attachButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    maxHeight: 120,
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  sendButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disclaimer: {
    fontSize: 11,
    textAlign: 'center',
    marginTop: 8,
  },
  // Attachment preview styles
  attachmentPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: 12,
    gap: 12,
  },
  attachmentImage: {
    width: 50,
    height: 50,
    borderRadius: 8,
  },
  attachmentInfo: {
    flex: 1,
  },
  attachmentText: {
    fontSize: 14,
    fontWeight: '600',
  },
  attachmentHint: {
    fontSize: 12,
    marginTop: 2,
  },
  removeAttachment: {
    padding: 8,
  },
  // Message image style
  messageImage: {
    width: 200,
    height: 150,
    borderRadius: 8,
    marginBottom: 8,
  },
});
