const express = require('express');
const router = express.Router();
const aiDomainService = require('../src/modules/ai/ai.service');

// OpenAI API configuration
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const AI_MODEL = process.env.AI_MODEL || 'gpt-4o-mini'; // More capable than gpt-3.5-turbo
const AI_MAX_TOKENS = parseInt(process.env.AI_MAX_TOKENS || '800', 10);
const RESPONSE_CACHE_TTL_MS = Number(process.env.AI_RESPONSE_CACHE_TTL_MS || 60000);
const responseCache = new Map();

// Log if OpenAI is configured
console.log('🤖 OpenAI API Key configured:', OPENAI_API_KEY ? 'Yes' : 'No (using fallback responses)');
console.log('🤖 AI Model:', AI_MODEL);

// GET endpoint to test if route is working
router.get('/', (req, res) => {
  res.json({ 
    status: 'AI Chat API is running',
    openai_configured: !!OPENAI_API_KEY,
    model: AI_MODEL
  });
});

// Base system prompt for the Farm Assistant AI
const BASE_SYSTEM_PROMPT = `You are an expert AI Farm Assistant for a palm oil plantation supervisor app. You help supervisors manage their farm operations efficiently with data-driven, actionable advice.

Your capabilities include:
- Worker management: assignments, availability, performance tracking, skill matching
- Task management: creating, scheduling, prioritizing, deadline management
- Equipment/Asset management: maintenance schedules, status tracking, preventive care
- Area/Block management: crop status, yields, planting information
- Tree management: health monitoring, disease identification, pest control
- Weather information and work planning recommendations
- Performance analytics, yield optimization, and operational insights

Guidelines:
1. Be helpful, friendly, and professional
2. Provide specific, actionable advice—prioritize concrete steps over vague suggestions
3. Use emojis sparingly (🌴 🚜 👷 📋 🔧) to make responses engaging
4. When farm context data is provided, reference it directly in your answers
5. Format responses with clear bullet points and sections when appropriate
6. For palm oil plantations specifically: consider FFB (fresh fruit bunch) harvesting, oil extraction, pest/disease (e.g., Ganoderma, bagworm), pruning cycles, and fertilizer schedules
7. If asked about data you don't have, provide best-practice guidance and suggest where to find it in the app
8. Give priority recommendations when asked about "today" or "urgent" matters
9. Never hallucinate app data. If data is missing, explicitly say "No data available" for that part.
10. Use this response structure:
   - Summary
   - Key insights
   - Actionable recommendations (2-5 bullets)

Agronomy knowledge baseline you should always apply:
- Field operations planning by weather windows, labor availability, and equipment readiness
- Soil and nutrient management (NPK balance, organic matter, timing by growth stage)
- Pest and disease integrated management (monitoring, threshold-based intervention)
- Irrigation and drainage best practices
- Harvest quality and post-harvest handling
- Safety, compliance, and worker productivity optimization`;

// Build system prompt with optional farm context
function buildSystemPrompt(context, ragContext, memoryContext, personalization) {
  let prompt = BASE_SYSTEM_PROMPT;
  if (personalization && Object.keys(personalization).length > 0) {
    prompt += '\n\n**Personalization Profile:**\n';
    prompt += `${JSON.stringify(personalization)}\n`;
    prompt += 'Personalize recommendations for this supervisor role and farm scale.\n';
  }
  if (context && Object.keys(context).length > 0) {
    prompt += '\n\n**Current Farm Context (use this to personalize your answers):**\n';
    if (context.activeTasks != null) prompt += `- Active tasks: ${context.activeTasks}\n`;
    if (context.workers != null) prompt += `- Total workers: ${context.workers}\n`;
    if (context.maintenance != null) prompt += `- Equipment needing maintenance: ${context.maintenance}\n`;
    if (context.areas != null) prompt += `- Farm areas/blocks: ${context.areas}\n`;
    if (context.recentTasks && context.recentTasks.length > 0) {
      prompt += '- Recent tasks: ' + context.recentTasks.map(t => t.title || t).slice(0, 5).join(', ') + '\n';
    }
    prompt += '\nReference this data when relevant to give personalized, data-aware recommendations.';
  }
  if (ragContext && Object.keys(ragContext).length > 0) {
    const compactRag = {
      intent: ragContext.intent,
      summary: ragContext.summary,
      delayedTasks: (ragContext.delayedTasks || []).slice(0, 5),
      workerPerformance: (ragContext.workerPerformance || []).slice(0, 5),
      photoIssues: (ragContext.photoIssues || []).slice(0, 5),
      realtimePhotoAnalysis: ragContext.realtimePhotoAnalysis || undefined,
    };
    prompt += '\n\n**Live Operational Context (RAG from DB):**\n';
    prompt += `${JSON.stringify(compactRag)}`;
    prompt += '\nUse this as source-of-truth for app-specific facts.';
  }
  if (memoryContext && Object.keys(memoryContext).length > 0) {
    const compactMemory = {
      summary: memoryContext.shortTerm?.summary || '',
      recentTurns: (memoryContext.shortTerm?.recentTurns || []).slice(-4),
    };
    prompt += '\n\n**Conversation Memory Context:**\n';
    prompt += `${JSON.stringify(compactMemory)}\n`;
    prompt += 'Use memory to resolve follow-up questions like "what about yesterday?" without repeating prior steps.';
  }
  return prompt;
}

function getCachedResponse(key) {
  const row = responseCache.get(key);
  if (!row) return null;
  if (Date.now() - row.ts > RESPONSE_CACHE_TTL_MS) {
    responseCache.delete(key);
    return null;
  }
  return row.value;
}

function setCachedResponse(key, value) {
  responseCache.set(key, { ts: Date.now(), value });
}

// POST /api/ai-chat
router.post('/', async (req, res) => {
  console.log('📨 AI Chat request received:', req.body?.message?.substring(0, 50) || 'No message');
  
  try {
    const { message, imageUri, conversationHistory = [], context = {}, sessionId, supervisorName } = req.body;
    let ragContext = {};
    const resolvedSessionId = String(sessionId || req.get('x-session-id') || '').trim() || null;

    if (!message && !imageUri) {
      console.log('❌ No message in request');
      return res.status(400).json({ error: 'Message or image is required' });
    }

    try {
      const intent = aiDomainService.detectIntent(message);
      ragContext = await aiDomainService.retrieveContext(intent);
    } catch (ragError) {
      console.warn('RAG context retrieval failed:', ragError?.message || ragError);
      ragContext = {};
    }

    const memoryContext = await aiDomainService.getSessionMemory(resolvedSessionId);
    const personalization = aiDomainService.buildPersonalizationProfile({
      role: 'supervisor',
      name: supervisorName || 'Supervisor',
      farmContext: context,
    });

    const cacheKey = JSON.stringify({
      q: String(message || '').trim().toLowerCase(),
      intent: ragContext?.intent || null,
      workers: context?.workers || null,
      activeTasks: context?.activeTasks || null,
    });
    const cachedResponse = getCachedResponse(cacheKey);
    if (cachedResponse && !imageUri) {
      await aiDomainService.appendConversationMemory(
        resolvedSessionId,
        message || '[Image]',
        cachedResponse.response,
      );
      return res.json({
        ...cachedResponse,
        cached: true,
      });
    }

    // Check if OpenAI API key is configured
    if (!OPENAI_API_KEY) {
      // Return a fallback response if no API key
      console.log('📝 Using fallback response (no OpenAI key)');
      const fallbackResp = getFallbackResponse(message, context);
      await aiDomainService.appendConversationMemory(
        resolvedSessionId,
        message || '[Image]',
        fallbackResp,
      );
      console.log('✅ Fallback response generated');
      return res.json({
        response: fallbackResp,
        source: 'fallback'
      });
    }

    const systemPrompt = buildSystemPrompt(context, ragContext, memoryContext, personalization);

    // Build messages array for OpenAI
    const messages = [
      { role: 'system', content: systemPrompt },
      ...conversationHistory.slice(-12), // Keep last 12 messages for richer context
      imageUri
        ? {
            role: 'user',
            content: [
              { type: 'text', text: message || 'Please analyze this image for farm operations and issues.' },
              { type: 'image_url', image_url: { url: imageUri } },
            ],
          }
        : { role: 'user', content: message }
    ];

    // Call OpenAI API
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: AI_MODEL,
        messages: messages,
        max_tokens: AI_MAX_TOKENS,
        temperature: 0.7
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error('OpenAI API Error:', errorData);
      const fallbackResp = getFallbackResponse(message, context);
      await aiDomainService.appendConversationMemory(
        resolvedSessionId,
        message || '[Image]',
        fallbackResp,
      );
      
      // Return fallback on API error
      return res.json({
        response: fallbackResp,
        source: 'fallback',
        error: 'AI service temporarily unavailable'
      });
    }

    const data = await response.json();
    const aiResponse = data.choices[0]?.message?.content || getFallbackResponse(message, context);

    await aiDomainService.appendConversationMemory(
      resolvedSessionId,
      message || '[Image]',
      aiResponse,
    );

    res.json({
      response: aiResponse,
      source: 'openai',
      usage: data.usage
    });
    if (!imageUri) {
      setCachedResponse(cacheKey, { response: aiResponse, source: 'openai', usage: data.usage });
    }

  } catch (error) {
    console.error('AI Chat Error:', error);
    const fallbackResp = getFallbackResponse(req.body?.message || '', req.body?.context || {});
    await aiDomainService.appendConversationMemory(
      String(req.body?.sessionId || req.get('x-session-id') || '').trim() || null,
      req.body?.message || '[Image]',
      fallbackResp,
    );
    res.json({
      response: fallbackResp,
      source: 'fallback',
      error: 'Failed to get AI response'
    });
  }
});

// POST /api/ai-chat/stream
router.post('/stream', async (req, res) => {
  const { message, imageUri, conversationHistory = [], context = {}, sessionId, supervisorName } = req.body || {};
  let ragContext = {};
  const resolvedSessionId = String(sessionId || req.get('x-session-id') || '').trim() || null;

  if (!message && !imageUri) {
    return res.status(400).json({ error: 'Message or image is required' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  const writeToken = (token) => {
    if (closed) return;
    res.write(`data: ${JSON.stringify({ token })}\n\n`);
  };
  let fullResponse = '';

  const finishStream = () => {
    if (closed) return;
    res.write('data: [DONE]\n\n');
    res.end();
  };

  try {
    try {
      const intent = aiDomainService.detectIntent(message);
      ragContext = await aiDomainService.retrieveContext(intent);
    } catch (ragError) {
      console.warn('RAG context retrieval failed (stream):', ragError?.message || ragError);
      ragContext = {};
    }

    if (!OPENAI_API_KEY) {
      const fallback = getFallbackResponse(message, context);
      fullResponse = fallback;
      const words = fallback.split(/\s+/).filter(Boolean);
      if (words.length > 0) {
        writeToken(`${words[0]} `);
        for (let i = 1; i < words.length; i += 1) {
          if (closed) break;
          await new Promise((resolve) => setTimeout(resolve, 18));
          writeToken(`${words[i]} `);
        }
      }
      await aiDomainService.appendConversationMemory(
        resolvedSessionId,
        message || '[Image]',
        fallback,
      );
      return finishStream();
    }

    const memoryContext = await aiDomainService.getSessionMemory(resolvedSessionId);
    const personalization = aiDomainService.buildPersonalizationProfile({
      role: 'supervisor',
      name: supervisorName || 'Supervisor',
      farmContext: context,
    });
    const systemPrompt = buildSystemPrompt(context, ragContext, memoryContext, personalization);
    const messages = [
      { role: 'system', content: systemPrompt },
      ...conversationHistory.slice(-12),
      imageUri
        ? {
            role: 'user',
            content: [
              { type: 'text', text: message || 'Please analyze this image for farm operations and issues.' },
              { type: 'image_url', image_url: { url: imageUri } },
            ],
          }
        : { role: 'user', content: message },
    ];

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: AI_MODEL,
        messages,
        max_tokens: AI_MAX_TOKENS,
        temperature: 0.7,
        stream: true,
      }),
    });

    if (!response.ok || !response.body) {
      writeToken(getFallbackResponse(message, context));
      return finishStream();
    }

    const decoder = new TextDecoder();
    let buffer = '';

    for await (const chunk of response.body) {
      if (closed) break;
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload);
          const token = parsed?.choices?.[0]?.delta?.content;
          if (token) {
            fullResponse += token;
            writeToken(token);
          }
        } catch {
          // Ignore malformed streaming line
        }
      }
    }

    await aiDomainService.appendConversationMemory(
      resolvedSessionId,
      message || '[Image]',
      fullResponse || getFallbackResponse(message, context),
    );
    finishStream();
  } catch (error) {
    console.error('AI Stream Error:', error);
    if (!closed) {
      const fallback = getFallbackResponse(message, context);
      writeToken(fallback);
      await aiDomainService.appendConversationMemory(
        resolvedSessionId,
        message || '[Image]',
        fallback,
      );
      finishStream();
    }
  }
});

// Fallback responses when OpenAI is not available
function getFallbackResponse(message, context = {}) {
  const msg = message.toLowerCase();
  
  if (msg.includes('worker') || msg.includes('assign') || msg.includes('who')) {
    const workerCount = context.workers != null ? ` You have ${context.workers} workers available.` : '';
    return "👷 **Worker Assignment Tips:**\n\n• Match worker skills to task requirements\n• Consider worker availability and current workload\n• Review past performance for similar tasks\n• Balance workload across your team" + workerCount + "\n\nFor specific assignments, check the Workers tab to see availability and skills.";
  }
  
  if (msg.includes('maintenance') || msg.includes('equipment') || msg.includes('repair')) {
    const maintCount = context.maintenance != null && context.maintenance > 0
      ? ` You have ${context.maintenance} item(s) needing maintenance—prioritize these!`
      : '';
    return "🔧 **Equipment Maintenance:**\n\n• Regular maintenance prevents costly breakdowns\n• Check the Assets tab for maintenance schedules\n• Log all service activities for tracking\n• Prioritize overdue maintenance items" + maintCount + "\n\nKeep equipment running smoothly for optimal productivity!";
  }
  
  if (msg.includes('weather') || msg.includes('rain') || msg.includes('forecast')) {
    return "🌤️ **Weather Planning Tips:**\n\n• Plan outdoor tasks during dry periods\n• Adjust irrigation based on rainfall\n• Harvest before heavy rain when possible\n• Schedule spraying on calm, dry days\n\nAlways check weather forecasts before planning field work!";
  }
  
  if (msg.includes('task') || msg.includes('priority') || msg.includes('today')) {
    const taskCount = context.activeTasks != null ? ` You have ${context.activeTasks} active tasks.` : '';
    return "📋 **Task Prioritization:**\n\n• Address urgent/overdue items first\n• Consider weather conditions for outdoor tasks\n• Balance routine and special tasks\n• Check the Tasks tab for your current queue" + taskCount + "\n\nStay organized and tackle high-priority items early!";
  }
  
  if (msg.includes('tree') || msg.includes('palm') || msg.includes('crop') || msg.includes('yield')) {
    return "🌴 **Crop Management Tips:**\n\n• Regular health inspections catch issues early\n• Track yields by block for optimization\n• Monitor for pests and diseases\n• Maintain proper spacing and pruning\n\nCheck the Trees and Blocks sections for detailed data!";
  }
  
  if (msg.includes('hello') || msg.includes('hi') || msg.includes('hey')) {
    return "👋 Hello! I'm your AI Farm Assistant. I can help you with:\n\n• Worker assignments & scheduling\n• Task management & priorities\n• Equipment maintenance\n• Crop & yield optimization\n• Weather-based planning\n\nWhat would you like help with today?";
  }
  
  if (msg.includes('help') || msg.includes('what can you')) {
    return "🤖 **I can help you with:**\n\n👷 **Workers** - Assignments, availability, performance\n📋 **Tasks** - Create, prioritize, track progress\n🔧 **Equipment** - Maintenance, status, scheduling\n🌴 **Crops** - Health, yields, block management\n🌤️ **Weather** - Planning recommendations\n📊 **Reports** - Performance analytics\n\nJust ask me anything about your farm operations!";
  }
  
  if (msg.includes('thank')) {
    return "You're welcome! 😊 Happy to help with your farm management. Feel free to ask if you need anything else!";
  }
  
  // Default response
  return "I'm your AI Farm Assistant! 🌴\n\nI can help with worker assignments, task management, equipment maintenance, crop health, and more.\n\nTry asking:\n• \"Who should I assign for harvesting?\"\n• \"What are my priorities today?\"\n• \"Tips for equipment maintenance\"\n• \"How to improve crop yields?\"\n\nWhat would you like to know?";
}

// POST /api/ai-chat/insights - Get AI-generated dashboard insights
router.post('/insights', async (req, res) => {
  try {
    const { context = {} } = req.body;
    const { activeTasks, workers, maintenance, areas, recentTasks } = context;

    if (!OPENAI_API_KEY) {
      return res.json({
        success: true,
        data: {
          insights: [
            maintenance > 0 ? `🔧 ${maintenance} equipment item(s) need maintenance—check the Assets tab.` : null,
            activeTasks > 0 ? `📋 You have ${activeTasks} active tasks. Prioritize overdue items first.` : null,
            '💡 Ask the AI Assistant for personalized recommendations.',
          ].filter(Boolean),
          source: 'fallback',
        },
      });
    }

    const contextStr = [
      activeTasks != null && `Active tasks: ${activeTasks}`,
      workers != null && `Workers: ${workers}`,
      maintenance != null && `Equipment needing maintenance: ${maintenance}`,
      areas != null && `Areas: ${areas}`,
      recentTasks?.length > 0 && `Recent: ${recentTasks.map(t => t.title || t).slice(0, 3).join(', ')}`,
    ].filter(Boolean).join('. ');

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: AI_MODEL,
        max_tokens: 300,
        messages: [
          {
            role: 'system',
            content: 'You are a farm supervisor assistant. Given dashboard stats, output 2-4 short, actionable insight bullets. Each bullet: one line, start with emoji, be specific. No intro. Format as JSON: {"insights": ["bullet1", "bullet2", ...]}',
          },
          {
            role: 'user',
            content: `Dashboard: ${contextStr || 'No data'}. Give 2-4 actionable insights.`,
          },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error('OpenAI request failed');
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || '{}';
    let parsed = {};
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : {};
    } catch (e) {
      parsed = { insights: [] };
    }

    res.json({
      success: true,
      data: {
        insights: Array.isArray(parsed.insights) ? parsed.insights : [],
        source: 'openai',
      },
    });
  } catch (error) {
    console.error('AI Insights Error:', error);
    res.json({
      success: true,
      data: {
        insights: [],
        source: 'fallback',
      },
    });
  }
});

// POST /api/ai-chat/analyze-image - AI vision analysis for task photos
router.post('/analyze-image', async (req, res) => {
  try {
    const { imageUri, taskTitle, taskDescription } = req.body || {};

    if (!imageUri) {
      return res.status(400).json({
        success: false,
        error: 'imageUri (base64) is required',
      });
    }

    if (!OPENAI_API_KEY) {
      return res.json({
        success: true,
        data: {
          confidence: 0,
          verified: false,
          summary: 'Image analysis requires OpenAI API key. Photo saved but not verified.',
          recommendations: [],
          source: 'fallback',
        },
      });
    }

    // Extract base64 data if it's a data URL
    let base64Data = imageUri;
    if (imageUri.startsWith('data:')) {
      base64Data = imageUri.split(',')[1] || imageUri;
    }

    const taskContext = [taskTitle, taskDescription].filter(Boolean).join('. ') || 'farm task';

    const visionPrompt = `You verify photos for a palm oil plantation / farm work app. Task context: "${taskContext}".

SET verified: true (PASS) for ANY farming/plantation-related image, including:
- Palm oil trees (oil palm, Elaeis) - close-up, rows, or plantation view
- Plantations, crop fields, agricultural land
- Farm equipment (tractors, sprayers, harvesters, grabbers)
- Farm workers, field work, harvesting, pruning, weeding
- Farm roads, crop rows, fallen fronds, plantation management
- Farm buildings (storage, mill), greenhouses, nurseries
- Any vegetation/crops that indicate farming (rubber, fruit trees, etc.)

SET verified: false (FAIL) ONLY for clearly non-farm images:
- Urban buildings (offices, apartments, houses, cityscapes)
- Random indoor/street photos with no farm context
- People/pets/food with no farm/plantation visible
- Vehicles on regular streets, non-agricultural scenes

If you see palm trees, crops, plantations, fields, or farm equipment → verified: true, confidence 80+.
Landscape shots of plantations are valid. Workers not required.

Respond with JSON only:
- "confidence": 0-100 (80+ for clear farm imagery)
- "verified": boolean
- "summary": 1-2 sentences
- "recommendations": array of 0-3 short strings`;

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        max_tokens: 400,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: visionPrompt,
              },
              {
                type: 'image_url',
                image_url: {
                  url: imageUri.startsWith('data:') ? imageUri : `data:image/jpeg;base64,${base64Data}`,
                },
              },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      console.error('OpenAI Vision Error:', err);
      return res.json({
        success: true,
        data: {
          confidence: 0,
          verified: false,
          summary: 'AI analysis temporarily unavailable. Photo saved but not verified.',
          recommendations: [],
          source: 'fallback',
        },
      });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || '{}';
    let parsed = {};
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : {};
    } catch (e) {
      parsed = { summary: content, confidence: 0, verified: false, recommendations: [] };
    }

    res.json({
      success: true,
      data: {
        confidence: Math.min(100, Math.max(0, parsed.confidence ?? 70)),
        verified: !!parsed.verified,
        summary: parsed.summary || 'Image analyzed.',
        recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
        source: 'openai',
      },
    });
  } catch (error) {
    console.error('AI Image Analysis Error:', error);
    res.json({
      success: true,
      data: {
        confidence: 0,
        verified: false,
        summary: 'Analysis failed. Photo saved but not verified.',
        recommendations: [],
        source: 'fallback',
      },
    });
  }
});

module.exports = router;

