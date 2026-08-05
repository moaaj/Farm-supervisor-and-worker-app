import { API_BASE_URL } from '@/config/api';
import { parseApiJson } from '@/services/authenticatedFetch';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface FarmContext {
  activeTasks?: number;
  workers?: number;
  maintenance?: number;
  areas?: number;
  recentTasks?: { title?: string }[];
}

interface AIChatResponse {
  response: string;
  source: 'openai' | 'fallback';
  error?: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

interface StreamAIOptions {
  message: string;
  imageUri?: string;
  conversationHistory?: ChatMessage[];
  context?: FarmContext;
  signal?: AbortSignal;
  onFirstToken?: (ttftMs: number) => void;
  onToken?: (chunk: string) => void;
  onDone?: (fullText: string) => void;
  onError?: (errorMessage: string) => void;
}

export interface AnalyzeImageResult {
  confidence: number;
  verified: boolean;
  summary: string;
  recommendations: string[];
  source: 'openai' | 'fallback';
}

/**
 * Send a message to the AI chat backend with optional farm context
 */
export async function sendAIMessage(
  message: string,
  conversationHistory: ChatMessage[] = [],
  context?: FarmContext,
  imageUri?: string
): Promise<AIChatResponse> {
  const apiUrl = `${API_BASE_URL}/ai-chat`;
  if (__DEV__) {
    console.log('🚀 Sending AI message to:', apiUrl);
    console.log('📝 Message:', message);
    if (context && Object.keys(context).length > 0) {
      console.log('📊 Context:', context);
    }
  }
  
  try {
    // Add timeout using AbortController
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000); // 20 second timeout for stronger models
    
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message,
        imageUri,
        conversationHistory: conversationHistory.slice(-8),
        context: context || {},
      }),
      signal: controller.signal,
    });
    
    clearTimeout(timeoutId);

    if (__DEV__) console.log('📥 Response status:', response.status);

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data: AIChatResponse = await response.json();
    if (__DEV__) console.log('✅ AI Response received:', data.source);
    return data;
  } catch (error: any) {
    console.error('❌ AI Chat Service Error:', error?.message || error);
    
    // Return a fallback response on network error
    return {
      response: getLocalFallbackResponse(message),
      source: 'fallback',
      error: error?.name === 'AbortError' ? 'Request timeout' : 'Network error - using offline mode',
    };
  }
}

/**
 * Stream AI response from backend SSE endpoint.
 */
export async function streamAIMessage({
  message,
  imageUri,
  conversationHistory = [],
  context = {},
  signal,
  onFirstToken,
  onToken,
  onDone,
  onError,
}: StreamAIOptions): Promise<void> {
  const apiUrl = `${API_BASE_URL}/ai-chat/stream`;
  const startedAt = Date.now();
  let firstTokenSent = false;
  let fullText = '';
  let streamClosed = false;
  const streamController = new AbortController();
  const MAX_STREAM_MS = 30000;
  const FIRST_TOKEN_TIMEOUT_MS = 8000;
  let firstTokenTimeoutId: ReturnType<typeof setTimeout> | null = null;
  let maxStreamTimeoutId: ReturnType<typeof setTimeout> | null = null;
  const externalAbortHandler = () => streamController.abort();

  try {
    if (signal) {
      if (signal.aborted) {
        streamController.abort();
      } else {
        signal.addEventListener('abort', externalAbortHandler, { once: true });
      }
    }

    maxStreamTimeoutId = setTimeout(() => {
      streamController.abort();
    }, MAX_STREAM_MS);

    firstTokenTimeoutId = setTimeout(() => {
      if (!firstTokenSent) {
        streamController.abort();
      }
    }, FIRST_TOKEN_TIMEOUT_MS);

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message,
        imageUri,
        conversationHistory: conversationHistory.slice(-8),
        context,
      }),
      signal: streamController.signal,
    });

    if (!response.ok) {
      throw new Error(`Streaming request failed: ${response.status}`);
    }

    // React Native runtimes may not expose a readable stream body consistently.
    // Fall back to regular non-stream response so users still get an answer.
    if (!response.body || typeof response.body.getReader !== 'function') {
      const fallback = await sendAIMessage(message, conversationHistory, context, imageUri);
      const text = String(fallback?.response || '').trim();
      if (!firstTokenSent && text) {
        firstTokenSent = true;
        if (firstTokenTimeoutId) {
          clearTimeout(firstTokenTimeoutId);
          firstTokenTimeoutId = null;
        }
        onFirstToken?.(Date.now() - startedAt);
      }
      if (text) {
        onToken?.(text);
      }
      if (!streamClosed) {
        streamClosed = true;
        onDone?.(text);
      }
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data) continue;

        if (data === '[DONE]') {
          if (streamClosed) continue;
          streamClosed = true;
          onDone?.(fullText.trim());
          return;
        }

        try {
          const payload = JSON.parse(data);
          const chunk = String(payload?.token || '');
          if (!chunk) continue;

          if (!firstTokenSent) {
            firstTokenSent = true;
            if (firstTokenTimeoutId) {
              clearTimeout(firstTokenTimeoutId);
              firstTokenTimeoutId = null;
            }
            onFirstToken?.(Date.now() - startedAt);
          }

          fullText += chunk;
          onToken?.(chunk);
        } catch {
          // Ignore malformed SSE chunks
        }
      }
    }

    if (!streamClosed) {
      streamClosed = true;
      onDone?.(fullText.trim());
    }
  } catch (error: any) {
    // Automatic fallback path: if streaming fails, use normal chat endpoint.
    try {
      const fallback = await sendAIMessage(message, conversationHistory, context, imageUri);
      const text = String(fallback?.response || '').trim();
      if (text) {
        if (!firstTokenSent) {
          firstTokenSent = true;
          onFirstToken?.(Date.now() - startedAt);
        }
        onToken?.(text);
      }
      if (!streamClosed) {
        streamClosed = true;
        onDone?.(text || getLocalFallbackResponse(message));
      }
      return;
    } catch {
      // Continue to original error handling below.
    }

    const messageText =
      error?.name === 'AbortError'
        ? (!firstTokenSent ? 'AI took too long to start. Please try again.' : 'Request cancelled')
        : error?.message || 'Streaming failed';
    onError?.(messageText);
    throw error;
  } finally {
    if (firstTokenTimeoutId) clearTimeout(firstTokenTimeoutId);
    if (maxStreamTimeoutId) clearTimeout(maxStreamTimeoutId);
    if (signal) {
      signal.removeEventListener('abort', externalAbortHandler);
    }
  }
}

/**
 * Local fallback responses when backend is unavailable
 */
function getLocalFallbackResponse(message: string): string {
  const msg = message.toLowerCase();
  
  if (msg.includes('worker') || msg.includes('assign')) {
    return "👷 For worker assignments, check the Workers tab to see availability and skills. Match workers to tasks based on their experience and current workload.";
  }
  
  if (msg.includes('task') || msg.includes('priority')) {
    return "📋 Check the Tasks tab to view and manage your priorities. Focus on urgent items first and plan ahead for upcoming deadlines.";
  }
  
  if (msg.includes('equipment') || msg.includes('maintenance')) {
    return "🔧 Visit the Assets tab to check equipment status and maintenance schedules. Regular maintenance prevents costly breakdowns!";
  }
  
  if (msg.includes('weather')) {
    return "🌤️ Plan outdoor work during favorable weather. Check local forecasts and adjust irrigation schedules based on expected rainfall.";
  }
  
  if (msg.includes('hello') || msg.includes('hi') || msg.includes('hey')) {
    return "👋 Hello! I'm your Farm Assistant. I can help with workers, tasks, equipment, and more. What do you need help with?";
  }
  
  return "I'm here to help with your farm management! Try asking about workers, tasks, equipment, or crop management. What would you like to know?";
}

/**
 * Fetch AI-generated dashboard insights
 */
export async function fetchAIInsights(context: FarmContext): Promise<{ insights: string[]; source: string }> {
  const apiUrl = `${API_BASE_URL}/ai-chat/insights`;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context }),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    const json = await parseApiJson(response);
    if (json?.success && json.data) {
      return { insights: json.data.insights || [], source: json.data.source || 'fallback' };
    }
    return { insights: [], source: 'fallback' };
  } catch (error) {
    console.error('AI Insights error:', error);
    return { insights: [], source: 'fallback' };
  }
}

/**
 * Analyze a task photo using AI vision
 */
export async function analyzeTaskImage(
  imageUri: string,
  taskTitle?: string,
  taskDescription?: string
): Promise<AnalyzeImageResult> {
  const apiUrl = `${API_BASE_URL}/ai-chat/analyze-image`;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageUri,
        taskTitle,
        taskDescription,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    const json = await parseApiJson(response);
    if (json?.success && json.data) {
      return json.data;
    }
    return {
      confidence: 0,
      verified: false,
      summary: 'Analysis unavailable',
      recommendations: [],
      source: 'fallback',
    };
  } catch (error) {
    console.error('Image analysis error:', error);
    return {
      confidence: 0,
      verified: false,
      summary: 'Analysis failed',
      recommendations: [],
      source: 'fallback',
    };
  }
}

