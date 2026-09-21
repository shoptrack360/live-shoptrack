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
    })
  }
};
export type Schemas = typeof schemas;