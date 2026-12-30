/**
 * POST /api/ai/chat
 * Streams a Gemini response back to the client.
 * Protected by requireAiEnabled middleware (registered in entry.ts).
 * Uses Application Default Credentials — no key file needed on Cloud Run.
 */
import type { Request, Response } from 'express';
import { VertexAI } from '@google-cloud/vertexai';

const PROJECT_ID = 'live-shoptrack-bq';
const LOCATION   = 'global';
const MODEL      = 'gemini-3-flash-preview';

// Lazy-init so the module loads even when ADC is unavailable (e.g. local dev
// without gcloud auth).
let vertexAi: VertexAI | null = null;
function getVertex(): VertexAI {
  if (!vertexAi) {
    vertexAi = new VertexAI({ project: PROJECT_ID, location: LOCATION, apiEndpoint: 'aiplatform.googleapis.com' });
  }
  return vertexAi;
}

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    const tenantId: number = (req as Request & { tenantId?: number }).tenantId ?? 1;
    const { message, history } = req.body as {
      message: string;
      history?: ChatMessage[];
    };

    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      res.status(400).json({ error: 'MISSING_MESSAGE', message: 'message is required' });
      return;
    }

    const vertex  = getVertex();
    const model   = vertex.preview.getGenerativeModel({ model: MODEL });

    // Build conversation history for multi-turn context
    const contents = [
      ...(history ?? []).map((m) => ({
        role:  m.role,
        parts: [{ text: m.text }],
      })),
      { role: 'user' as const, parts: [{ text: message.trim() }] },
    ];

    // System instruction scoped to this tenant
    const systemInstruction = {
      role: 'system' as const,
      parts: [{
        text: `You are the ShopTrack 360 AI Assistant for tenant ${tenantId}. ` +
              `You help manufacturing and MRO operations teams with work orders, NCRs, ` +
              `timesheets, quality assurance, and production planning. ` +
              `Be concise, professional, and focused on operational topics. ` +
              `Do not discuss topics unrelated to manufacturing, quality, or operations.`,
      }],
    };

    // Stream the response
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const streamResult = await model.generateContentStream({
      contents,
      systemInstruction,
      generationConfig: {
        maxOutputTokens: 1024,
        temperature:     0.4,
      },
    });

    for await (const chunk of streamResult.stream) {
      const text = chunk.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      if (text) {
        res.write(`data: ${JSON.stringify({ text })}\n\n`);
      }
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (err) {
    const msg = String(err);
    // If streaming already started, close gracefully
    if (res.headersSent) {
      res.write(`data: ${JSON.stringify({ error: msg })}\n\n`);
      res.end();
    } else {
      res.status(500).json({ error: 'AI_CHAT_ERROR', message: msg });
    }
  }
}
