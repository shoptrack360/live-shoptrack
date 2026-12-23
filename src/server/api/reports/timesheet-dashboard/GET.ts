import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, aircraft } from '../../../db/schema.js';
import { eq, and, gte, or, isNotNull, sql, desc, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { period, line, sn } = req.query as Record<string, string | undefined>;
    const range = getPeriodRange(period);

    const baseConditions: SQL[] = [eq(taskTimesheets.tenantId, tenant.id) as SQL];

    if (line) {
      const tenantIdVal = tenant.id;
      baseConditions.push(
        sql`TRIM(REPLACE(${taskTimesheets.aircraftNumber}, 'S/N ', '')) IN (SELECT serial_number FROM aircraft WHERE tenant_id = ${tenantIdVal} AND TRIM(product_line) = TRIM(${line}))` as SQL,
      );
    }

    if (sn) {
      baseConditions.push(eq(taskTimesheets.aircraftNumber, sn) as SQL);
    }

    if (range) {
      if (period === 'daily') {
        baseConditions.push(
          or(
            gte(taskTimesheets.dateTimeIn, range.from),
            eq(taskTimesheets.status, 'IN PROGRESS'),
          ) as SQL,
        );
      } else {
        baseConditions.push(gte(taskTimesheets.dateTimeIn, range.from) as SQL);
      }
    }

    const rows = await db
      .select({
        id:             taskTimesheets.id,
        name:           taskTimesheets.name,
        stampNumber:    taskTimesheets.stampNumber,
        aircraftNumber: taskTimesheets.aircraftNumber,
        taskNumber:     taskTimesheets.taskNumber,
        workOrder:      taskTimesheets.workOrder,
        rework:         taskTimesheets.rework,
        status:         taskTimesheets.status,
        qaStatus:       taskTimesheets.qaStatus,
        totalHours:     taskTimesheets.totalHours,
        dateTimeIn:     taskTimesheets.dateTimeIn,
        dateTimeOut:    taskTimesheets.dateTimeOut,
      })
      .from(taskTimesheets)
      .where(and(...baseConditions))
      .orderBy(desc(taskTimesheets.dateTimeIn))
      .limit(2000);

    const isRework = (r: { rework: unknown }) => r.rework === 1 || (r.rework as unknown) === true;

    const totalLogs = rows.length;
    const completed = rows.filter((r) => r.status === 'COMPLETE').length;
    const inProgress = rows.filter((r) => r.status === 'IN PROGRESS').length;
    const reworkCount = rows.filter(isRework).length;
    const reworkRate = totalLogs > 0 ? (reworkCount / totalLogs) * 100 : 0;
    const totalDurationHrs = rows
      .filter((r) => r.totalHours != null)
      .reduce((sum, r) => sum + (Number(r.totalHours) || 0), 0);
    const avgHrsPerLog = completed > 0
      ? rows.filter((r) => r.status === 'COMPLETE' && r.totalHours != null)
          .reduce((s, r) => s + (Number(r.totalHours) || 0), 0) / completed
      : 0;

    // Duration by aircraft S/N
    const snMap: Record<string, { tasks: number; hours: number; rework: number }> = {};
    for (const r of rows) {
      const sn = (r.aircraftNumber ?? 'Unknown').replace(/^S\/N\s*/i, '').trim();
      if (!snMap[sn]) snMap[sn] = { tasks: 0, hours: 0, rework: 0 };
      snMap[sn].tasks += 1;
      snMap[sn].hours += Number(r.totalHours) || 0;
      if (isRework(r)) snMap[sn].rework += 1;
    }
    const durationBySn = Object.entries(snMap)
      .map(([sn, v]) => ({ sn, tasks: v.tasks, hours: v.hours, rework: v.rework }))
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 10);

    // Top tasks
    const taskMap: Record<string, { logs: number; rework: number; hours: number }> = {};
    for (const r of rows) {
      const t = r.taskNumber ?? 'Unknown';
      if (!taskMap[t]) taskMap[t] = { logs: 0, rework: 0, hours: 0 };
      taskMap[t].logs += 1;
      taskMap[t].hours += Number(r.totalHours) || 0;
      if (isRework(r)) taskMap[t].rework += 1;
    }
    const topTasks = Object.entries(taskMap)
      .map(([task, v]) => ({ task, logs: v.logs, rework: v.rework, hours: v.hours }))
      .sort((a, b) => b.logs - a.logs)
      .slice(0, 12);

    // Technician breakdown
    const techMap: Record<string, { logs: number; hours: number; rework: number; completed: number }> = {};
    for (const r of rows) {
      const name = r.name ?? 'Unknown';
      if (!techMap[name]) techMap[name] = { logs: 0, hours: 0, rework: 0, completed: 0 };
      techMap[name].logs += 1;
      techMap[name].hours += Number(r.totalHours) || 0;
      if (isRework(r)) techMap[name].rework += 1;
      if (r.status === 'COMPLETE') techMap[name].completed += 1;
    }
    const techBreakdown = Object.entries(techMap)
      .map(([name, v]) => ({ name, logs: v.logs, hours: v.hours, rework: v.rework, completed: v.completed }))
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 12);

    // QA breakdown
    const qaBreakdown = {
      pending:  rows.filter((r) => r.qaStatus === 'PENDING_QA').length,
      approved: rows.filter((r) => r.qaStatus === 'APPROVED').length,
      rejected: rows.filter((r) => r.qaStatus === 'REJECTED').length,
    };

    // Daily trend — last 14 days of activity bucketed by date (LA timezone)
    const dayMap: Record<string, { logs: number; hours: number; rework: number }> = {};
    for (const r of rows) {
      if (!r.dateTimeIn) continue;
      const d = new Date(r.dateTimeIn);
      const label = d.toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric' });
      if (!dayMap[label]) dayMap[label] = { logs: 0, hours: 0, rework: 0 };
      dayMap[label].logs += 1;
      dayMap[label].hours += Number(r.totalHours) || 0;
      if (isRework(r)) dayMap[label].rework += 1;
    }
    const dailyTrend = Object.entries(dayMap)
      .map(([date, v]) => ({ date, logs: v.logs, hours: Math.round(v.hours * 100) / 100, rework: v.rework }))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .slice(-14);

    // Unique S/Ns and product lines for filters
    // uniqueSns: when a product line filter is active, only show S/Ns for that line
    const snConditions = [eq(taskTimesheets.tenantId, tenant.id)];
    if (line) {
      const tenantIdVal2 = tenant.id;
      snConditions.push(
        sql`TRIM(REPLACE(${taskTimesheets.aircraftNumber}, 'S/N ', '')) IN (SELECT serial_number FROM aircraft WHERE tenant_id = ${tenantIdVal2} AND TRIM(product_line) = TRIM(${line}))` as SQL,
      );
    }
    const uniqueSns = await db
      .selectDistinct({ sn: taskTimesheets.aircraftNumber })
      .from(taskTimesheets)
      .where(and(...(snConditions as [SQL, ...SQL[]])))
      .orderBy(taskTimesheets.aircraftNumber);

    const productLines = await db
      .selectDistinct({ line: aircraft.productLine })
      .from(aircraft)
      .where(and(eq(aircraft.tenantId, tenant.id), isNotNull(aircraft.productLine)));

    res.json({
      kpis: {
        totalLogs,
        completed,
        inProgress,
        reworkCount,
        reworkRate:       Math.round(reworkRate * 10) / 10,
        totalDurationHrs: Math.round(totalDurationHrs * 100) / 100,
        finishRate:       totalLogs > 0 ? Math.round((completed / totalLogs) * 1000) / 10 : 0,
        avgHrsPerLog:     Math.round(avgHrsPerLog * 100) / 100,
      },
      durationBySn,
      topTasks,
      techBreakdown,
      qaBreakdown,
      dailyTrend,
      rows: rows.map((r) => ({
        id:             r.id,
        name:           r.name,
        stampNumber:    r.stampNumber,
        aircraftNumber: r.aircraftNumber,
        taskNumber:     r.taskNumber,
        workOrder:      r.workOrder,
        rework:         isRework(r) ? 1 : 0,
        status:         r.status,
        qaStatus:       r.qaStatus,
        totalHours:     r.totalHours,
        dateTimeIn:     r.dateTimeIn,
        dateTimeOut:    r.dateTimeOut,
      })),
      uniqueSns:    uniqueSns.map((r) => r.sn).filter(Boolean),
      productLines: productLines.map((r) => r.line).filter(Boolean),
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch timesheet dashboard', message: String(error) });
  }
}
