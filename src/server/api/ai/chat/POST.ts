/**
 * POST /api/ai/chat
 * Vertex AI Gemini with Function Calling — tenant-scoped data tools.
 * Protected by requireAiEnabled middleware (registered in entry.ts).
 * Uses Application Default Credentials — no key file needed on Cloud Run.
 */
import type { Request, Response } from 'express';
import { VertexAI, type FunctionDeclaration, type Tool } from '@google-cloud/vertexai';
import { db } from '../../../db/index.js';
import { taskTimesheets, ncrWorkflow, workOrders } from '../../../db/schema.js';
import { sql } from 'drizzle-orm';

const PROJECT_ID = 'live-shoptrack-bq';
const LOCATION   = 'global';
const MODEL      = 'gemini-3-flash-preview';

// Lazy-init so the module loads even when ADC is unavailable (e.g. local dev)
let vertexAi: VertexAI | null = null;
function getVertex(): VertexAI {
  if (!vertexAi) {
    vertexAi = new VertexAI({ project: PROJECT_ID, location: LOCATION, apiEndpoint: 'aiplatform.googleapis.com' });
  }
  return vertexAi;
}

// ── Tool declarations ────────────────────────────────────────────────────────

const toolDeclarations: FunctionDeclaration[] = [
  {
    name: 'query_timesheets',
    description: 'Query task timesheet records for this tenant. Returns employee clock-in/out data, hours, rework flags, and task details.',
    parameters: {
      type: 'OBJECT' as const,
      properties: {
        employee:  { type: 'STRING' as const, description: 'Filter by employee username (partial match)' },
        workOrder: { type: 'STRING' as const, description: 'Filter by work order number (partial match)' },
        startDate: { type: 'STRING' as const, description: 'Start date filter in YYYY-MM-DD format' },
        endDate:   { type: 'STRING' as const, description: 'End date filter in YYYY-MM-DD format' },
        limit:     { type: 'NUMBER' as const, description: 'Max rows to return (default 20, max 50)' },
      },
      required: [],
    },
  },
  {
    name: 'query_ncrs',
    description: 'Query Non-Conformance Reports (NCRs) for this tenant. Excludes RNCR and SUPERSEDED records.',
    parameters: {
      type: 'OBJECT' as const,
      properties: {
        status:     { type: 'STRING' as const, description: 'Filter by NCR status: OPEN, CLOSED, IN_PROGRESS' },
        aircraftSN: { type: 'STRING' as const, description: 'Filter by aircraft serial number (partial match)' },
        workOrder:  { type: 'STRING' as const, description: 'Filter by work order number (partial match)' },
        limit:      { type: 'NUMBER' as const, description: 'Max rows to return (default 20, max 50)' },
      },
      required: [],
    },
  },
  {
    name: 'query_work_orders',
    description: 'Query work orders for this tenant.',
    parameters: {
      type: 'OBJECT' as const,
      properties: {
        aircraftSN: { type: 'STRING' as const, description: 'Filter by aircraft serial number (partial match)' },
        status:     { type: 'STRING' as const, description: 'Filter by status: RELEASED, CLOSED, DRAFT' },
        limit:      { type: 'NUMBER' as const, description: 'Max rows to return (default 20, max 50)' },
      },
      required: [],
    },
  },
  {
    name: 'query_kpis',
    description: 'Get live KPI summary metrics: open NCR count, closed NCR count, active timesheet count, rework hours, total actual hours.',
    parameters: {
      type: 'OBJECT' as const,
      properties: {},
      required: [],
    },
  },
  {
    name: 'navigate_to_page',
    description: 'Navigate the user to a specific page in the ShopTrack application. Use when the user asks to open, go to, or view a page.',
    parameters: {
      type: 'OBJECT' as const,
      properties: {
        path: {
          type: 'STRING' as const,
          description: 'App route path, e.g. /timesheet, /ncr, /wo-tracker, /gdash, /metrics, /qa, /receiving, /inventory, /stockroom, /training',
        },
        description: { type: 'STRING' as const, description: 'Human-readable description of what the user will see' },
      },
      required: ['path'],
    },
  },
];

const tools: Tool[] = [{ functionDeclarations: toolDeclarations }];

// ── Tool executors ───────────────────────────────────────────────────────────

async function execQueryTimesheets(args: Record<string, unknown>, tenantId: number): Promise<unknown> {
  const limit = Math.min(Number(args.limit ?? 20), 50);
  const rows = await db.select({
    id:             taskTimesheets.id,
    employee:       taskTimesheets.employeeId,
    aircraftNumber: taskTimesheets.aircraftNumber,
    taskNumber:     taskTimesheets.taskNumber,
    status:         taskTimesheets.status,
    totalHours:     taskTimesheets.totalHours,
    rework:         taskTimesheets.rework,
    dateTimeIn:     taskTimesheets.dateTimeIn,
    dateTimeOut:    taskTimesheets.dateTimeOut,
  })
  .from(taskTimesheets)
  .where(sql`
    ${taskTimesheets.tenantId} = ${tenantId}
    ${args.employee  ? sql`AND ${taskTimesheets.employeeId}  LIKE ${'%' + String(args.employee) + '%'}` : sql``}
    ${args.workOrder ? sql`AND ${taskTimesheets.taskNumber}  LIKE ${'%' + String(args.workOrder) + '%'}` : sql``}
    ${args.startDate ? sql`AND DATE(${taskTimesheets.dateTimeIn}) >= ${String(args.startDate)}` : sql``}
    ${args.endDate   ? sql`AND DATE(${taskTimesheets.dateTimeIn}) <= ${String(args.endDate)}` : sql``}
  `)
  .orderBy(sql`${taskTimesheets.dateTimeIn} DESC`)
  .limit(limit);
  return { count: rows.length, rows };
}

async function execQueryNcrs(args: Record<string, unknown>, tenantId: number): Promise<unknown> {
  const limit = Math.min(Number(args.limit ?? 20), 50);
  const rows = await db.select({
    id:             ncrWorkflow.id,
    ncrNumber:      ncrWorkflow.ncrNumber,
    ncrStatus:      ncrWorkflow.ncrStatus,
    aircraftNumber: ncrWorkflow.aircraftNumber,
    workOrder:      ncrWorkflow.workOrderNumber,
    disposition:    ncrWorkflow.disposition,
    createdAt:      ncrWorkflow.createdAt,
  })
  .from(ncrWorkflow)
  .where(sql`
    ${ncrWorkflow.tenantId} = ${tenantId}
    AND ${ncrWorkflow.ncrNumber} NOT LIKE 'RNCR-%'
    AND UPPER(${ncrWorkflow.ncrStatus}) != 'SUPERSEDED'
    ${args.status     ? sql`AND UPPER(${ncrWorkflow.ncrStatus})    = ${String(args.status).toUpperCase()}` : sql``}
    ${args.aircraftSN ? sql`AND ${ncrWorkflow.aircraftNumber}       LIKE ${'%' + String(args.aircraftSN) + '%'}` : sql``}
    ${args.workOrder  ? sql`AND ${ncrWorkflow.workOrderNumber}      LIKE ${'%' + String(args.workOrder) + '%'}` : sql``}
  `)
  .orderBy(sql`${ncrWorkflow.createdAt} DESC`)
  .limit(limit);
  return { count: rows.length, rows };
}

async function execQueryWorkOrders(args: Record<string, unknown>, tenantId: number): Promise<unknown> {
  const limit = Math.min(Number(args.limit ?? 20), 50);
  const rows = await db.select({
    id:           workOrders.id,
    workOrderNum: workOrders.workOrderNumber,
    aircraftNum:  workOrders.aircraftNumber,
    status:       workOrders.status,
    description:  workOrders.description,
    createdAt:    workOrders.createdAt,
  })
  .from(workOrders)
  .where(sql`
    ${workOrders.tenantId} = ${tenantId}
    ${args.aircraftSN ? sql`AND ${workOrders.aircraftNumber} LIKE ${'%' + String(args.aircraftSN) + '%'}` : sql``}
    ${args.status     ? sql`AND UPPER(${workOrders.status})  = ${String(args.status).toUpperCase()}` : sql``}
  `)
  .orderBy(sql`${workOrders.createdAt} DESC`)
  .limit(limit);
  return { count: rows.length, rows };
}

async function execQueryKpis(tenantId: number): Promise<unknown> {
  const [openNcr, closedNcr, activeTasks, reworkHrs, actualHrs] = await Promise.all([
    db.select({ count: sql<number>`COUNT(*)` }).from(ncrWorkflow)
      .where(sql`${ncrWorkflow.tenantId} = ${tenantId} AND UPPER(${ncrWorkflow.ncrStatus}) = 'OPEN' AND ${ncrWorkflow.ncrNumber} NOT LIKE 'RNCR-%'`),
    db.select({ count: sql<number>`COUNT(*)` }).from(ncrWorkflow)
      .where(sql`${ncrWorkflow.tenantId} = ${tenantId} AND UPPER(${ncrWorkflow.ncrStatus}) = 'CLOSED' AND ${ncrWorkflow.ncrNumber} NOT LIKE 'RNCR-%'`),
    db.select({ count: sql<number>`COUNT(*)` }).from(taskTimesheets)
      .where(sql`${taskTimesheets.tenantId} = ${tenantId} AND ${taskTimesheets.status} = 'IN_PROGRESS'`),
    db.select({ total: sql<number>`COALESCE(SUM(${taskTimesheets.totalHours}), 0)` }).from(taskTimesheets)
      .where(sql`${taskTimesheets.tenantId} = ${tenantId} AND ${taskTimesheets.rework} = 1 AND ${taskTimesheets.status} = 'COMPLETE'`),
    db.select({ total: sql<number>`COALESCE(SUM(${taskTimesheets.totalHours}), 0)` }).from(taskTimesheets)
      .where(sql`${taskTimesheets.tenantId} = ${tenantId} AND ${taskTimesheets.status} = 'COMPLETE'`),
  ]);
  return {
    openNcrs:       Number(openNcr[0]?.count    ?? 0),
    closedNcrs:     Number(closedNcr[0]?.count   ?? 0),
    activeTasks:    Number(activeTasks[0]?.count  ?? 0),
    reworkHours:    parseFloat(String(reworkHrs[0]?.total  ?? 0)).toFixed(1),
    totalActualHrs: parseFloat(String(actualHrs[0]?.total  ?? 0)).toFixed(1),
  };
}

// ── Dispatch ─────────────────────────────────────────────────────────────────

async function dispatchTool(name: string, args: Record<string, unknown>, tenantId: number): Promise<unknown> {
  switch (name) {
    case 'query_timesheets':  return execQueryTimesheets(args, tenantId);
    case 'query_ncrs':        return execQueryNcrs(args, tenantId);
    case 'query_work_orders': return execQueryWorkOrders(args, tenantId);
    case 'query_kpis':        return execQueryKpis(tenantId);
    case 'navigate_to_page':  return { type: 'navigate', path: args.path, description: args.description ?? '' };
    default:                  return { error: 'Unknown tool: ' + name };
  }
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

// ── Handler ───────────────────────────────────────────────────────────────────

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

    const systemText =
      'You are the ShopTrack 360 AI Assistant for tenant ' + String(tenantId) + '. ' +
      'You help manufacturing and MRO operations teams with work orders, NCRs, timesheets, quality assurance, and production planning. ' +
      'RULES: ' +
      '1. ALWAYS call the appropriate tool before reporting any numbers or data — never fabricate figures. ' +
      '2. Only report numbers that were actually returned by a tool call. ' +
      '3. When the user asks to open or navigate to a page, call navigate_to_page with the correct path. ' +
      '4. Be concise and professional. Do not discuss topics unrelated to manufacturing, quality, or operations. ' +
      '5. If a tool returns no rows, say so clearly rather than guessing.';

    const vertex = getVertex();
    const model  = vertex.preview.getGenerativeModel({
      model: MODEL,
      tools,
      generationConfig: { maxOutputTokens: 1024, temperature: 0.3 },
      systemInstruction: {
        role:  'system' as const,
        parts: [{ text: systemText }],
      },
    });

    // Build conversation history
    const baseContents = [
      ...(history ?? []).map((m) => ({
        role:  m.role,
        parts: [{ text: m.text }],
      })),
      { role: 'user' as const, parts: [{ text: message.trim() }] },
    ];

    // Set up SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    // Agentic loop — Gemini may request tool calls before producing a final answer
    let currentContents = baseContents;
    const MAX_TOOL_ROUNDS = 4;

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const result    = await model.generateContent({ contents: currentContents });
      const candidate = result.response.candidates?.[0];
      if (!candidate) break;

      const parts         = candidate.content?.parts ?? [];
      const functionCalls = parts.filter((p) => p.functionCall);
      const textParts     = parts.filter((p) => p.text);

      if (functionCalls.length > 0) {
        // Execute all tool calls in parallel
        const toolResults = await Promise.all(
          functionCalls.map(async (p) => {
            const fc     = p.functionCall!;
            const args   = (fc.args ?? {}) as Record<string, unknown>;
            const output = await dispatchTool(fc.name, args, tenantId);

            // Stream navigate actions immediately so the panel can act
            if (
              fc.name === 'navigate_to_page' &&
              typeof output === 'object' &&
              output !== null &&
              'type' in output
            ) {
              res.write('data: ' + JSON.stringify({ navigate: output }) + '\n\n');
            }

            return {
              role:  'tool' as const,
              parts: [{
                functionResponse: {
                  name:     fc.name,
                  response: { output: JSON.stringify(output) },
                },
              }],
            };
          })
        );

        // Append model turn + tool results and loop
        currentContents = [
          ...currentContents,
          { role: 'model' as const, parts },
          ...toolResults,
        ];
        continue;
      }

      // No function calls — stream the final text answer
      for (const p of textParts) {
        if (p.text) {
          res.write('data: ' + JSON.stringify({ text: p.text }) + '\n\n');
        }
      }
      break;
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (err) {
    const msg = String(err);
    if (res.headersSent) {
      res.write('data: ' + JSON.stringify({ error: msg }) + '\n\n');
      res.end();
    } else {
      res.status(500).json({ error: 'AI_CHAT_ERROR', message: msg });
    }
  }
}
