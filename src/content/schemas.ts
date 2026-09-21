import { z } from 'zod';
export const schemas = {
  pages: {
    home: z.object({
      "kicker": z.string(),
      "platformName": z.string(),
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
    })
  }
};
export type Schemas = typeof schemas;