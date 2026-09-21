import { type ReactNode } from 'react';
import { motion, AnimatePresence } from 'motion/react';

interface ReportingPanelProps {
  tabBar: ReactNode;
  rowCount: number;
  activeTabId: string;
  children: ReactNode;
}

export default function ReportingPanel({
  tabBar,
  rowCount,
  activeTabId,
  children,
}: ReportingPanelProps) {
  return (
    <motion.div
      className="w-full rounded-sm overflow-hidden"
      style={{
        border: '1px solid hsl(var(--primary) / 0.25)',
        background: 'hsl(var(--background))',
      }}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.45, ease: 'easeOut' as const }}
    >
      {/* Tab switcher bar — rendered by page */}
      <div
        className="flex items-stretch border-b overflow-x-auto"
        style={{
          borderColor: 'hsl(var(--primary) / 0.2)',
          background: 'hsl(var(--card))',
        }}
        role="tablist"
        aria-label="Reporting tabs"
      >
        {tabBar}

        {/* Live indicator */}
        <div className="flex-1 flex items-center justify-end px-4 shrink-0">
          <span
            className="flex items-center gap-1.5 text-[9px] tracking-[0.2em] uppercase font-mono"
            style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}
          >
            <span
              className="inline-block w-1.5 h-1.5 rounded-full"
              style={{ background: 'hsl(var(--portal-status-green))' }}
            />
            Live · Read-only
          </span>
        </div>
      </div>

      {/* Grid viewport */}
      <div
        className="relative"
        style={{ maxHeight: '340px', overflowY: 'auto', overflowX: 'auto' }}
        role="tabpanel"
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTabId}
            initial={{ opacity: 0, x: 6 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -6 }}
            transition={{ duration: 0.18, ease: 'easeOut' as const }}
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Footer bar */}
      <div
        className="flex items-center justify-between px-4 py-2 border-t"
        style={{
          borderColor: 'hsl(var(--primary) / 0.15)',
          background: 'hsl(var(--card))',
        }}
      >
        <span
          className="text-[9px] tracking-[0.2em] uppercase font-mono"
          style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}
        >
          {rowCount} rows · auto-refresh 30s
        </span>
        <span
          className="text-[9px] tracking-[0.2em] uppercase font-mono"
          style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}
        >
          Editing disabled
        </span>
      </div>
    </motion.div>
  );
}
