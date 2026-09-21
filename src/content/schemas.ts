import { z } from 'zod';
export const schemas = {
  pages: {
    home: z.object({
      "seoTitle": z.string(),
      "kicker": z.string(),
      "usernamePlaceholder": z.string(),
      "passcodePlaceholder": z.string(),
      "authorizeButton": z.string(),
      "statusText": z.string(),
      "footerNote": z.string()
    }),
    workspace: z.object({
      "metrics": z.array(z.object({
        "id": z.string(),
        "label": z.string(),
        "value": z.string(),
        "delta": z.string()
      })),
      "taskTrackerButton": z.string(),
      "qaTrackerButton": z.string(),
      "guideTitle": z.string(),
      "guideInstructions": z.array(z.object({
        "id": z.string(),
        "text": z.string()
      }))
    }),
    reporting: z.object({
      "tabs": z.array(z.object({
        "id": z.string(),
        "label": z.string()
      })),
      "shopFloorLogs": z.object({
        "columns": z.array(z.string()),
        "rows": z.array(z.object({
          "id": z.string(),
          "cells": z.array(z.string())
        }))
      }),
      "qaMetrics": z.object({
        "columns": z.array(z.string()),
        "rows": z.array(z.object({
          "id": z.string(),
          "cells": z.array(z.string())
        }))
      }),
      "activeHours": z.object({
        "columns": z.array(z.string()),
        "rows": z.array(z.object({
          "id": z.string(),
          "cells": z.array(z.string())
        }))
      }),
      "ncrTracker": z.object({
        "columns": z.array(z.string()),
        "rows": z.array(z.object({
          "id": z.string(),
          "cells": z.array(z.string())
        }))
      })
    })
  }
};
export type Schemas = typeof schemas;