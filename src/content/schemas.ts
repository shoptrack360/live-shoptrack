import { z } from 'zod';
export const schemas = {
  pages: {
    home: z.object({
      "seoTitle": z.string(),
      "heading": z.string(),
      "subheading": z.string(),
      "kicker": z.string(),
      "usernameLabel": z.string(),
      "usernamePlaceholder": z.string(),
      "passcodePlaceholder": z.string(),
      "authorizeButton": z.string(),
      "statusText": z.string(),
      "footerNote": z.string(),
      "helpTitle": z.string(),
      "helpQrLoginTitle": z.string(),
      "helpQrLoginSteps": z.array(z.object({
        "id": z.string(),
        "text": z.string()
      })),
      "helpQrClockTitle": z.string(),
      "helpQrClockSteps": z.array(z.object({
        "id": z.string(),
        "text": z.string()
      })),
      "helpNote": z.string()
    }),
    workspace: z.object({
      "taskTrackerButton": z.string(),
      "qaTrackerButton": z.string(),
      "guideTitle": z.string(),
      "metrics": z.array(z.object({
        "id": z.string(),
        "label": z.string(),
        "value": z.string(),
        "unit": z.string(),
        "delta": z.string()
      })),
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
      }),
      "hoursPivot": z.object({
        "title": z.string(),
        "subtitle": z.string(),
        "colNo": z.string(),
        "colYes": z.string(),
        "colGrandTotal": z.string(),
        "colAircraft": z.string(),
        "colTask": z.string(),
        "colRework": z.string(),
        "grandTotalLabel": z.string(),
        "emptyLabel": z.string(),
        "loadingLabel": z.string(),
        "recordsLabel": z.string()
      })
    }),
    timesheet: z.object({
      "heading": z.object({
        "title": z.string()
      }),
      "form": z.object({
        "sectionLabel": z.string(),
        "fields": z.object({
          "nameLabel": z.string(),
          "namePlaceholder": z.string(),
          "stampLabel": z.string(),
          "stampPlaceholder": z.string(),
          "aircraftLabel": z.string(),
          "aircraftPlaceholder": z.string(),
          "taskLabel": z.string(),
          "taskPlaceholder": z.string()
        }),
        "reworkOn": z.string(),
        "reworkOff": z.string(),
        "submittingLabel": z.string(),
        "submitLabel": z.string()
      }),
      "activeSessions": z.object({
        "sectionLabel": z.string(),
        "elapsedLabel": z.string(),
        "clockingOutLabel": z.string(),
        "emptyLabel": z.string(),
        "fields": z.object({
          "aircraft": z.string(),
          "task": z.string(),
          "rework": z.string(),
          "reworkYes": z.string(),
          "reworkNo": z.string(),
          "timeIn": z.string()
        })
      }),
      "log": z.object({
        "sectionLabel": z.string(),
        "emptyLabel": z.string(),
        "columns": z.array(z.string())
      }),
      "footer": z.string()
    }),
    admin: z.object({
      "pageTitle": z.string(),
      "footerNote": z.string(),
      "tabs": z.array(z.object({
        "id": z.string(),
        "label": z.string(),
        "icon": z.string()
      })),
      "authGate": z.object({
        "title": z.string(),
        "subtitle": z.string()
      })
    }),
    admin_profile: z.object({
      "heading": z.string(),
      "body": z.string(),
      "ctaLabel": z.string(),
      "seoTitle": z.string(),
      "seoDescription": z.string()
    }),
    planning: z.object({
      "seoTitle": z.string(),
      "gateTitle": z.string(),
      "gateSubtitle": z.string(),
      "gateVerifying": z.string(),
      "lockSession": z.string(),
      "footerNote": z.string(),
      "tabAircraftIcon": z.string(),
      "tabAircraftLabel": z.string(),
      "tabTasksIcon": z.string(),
      "tabTasksLabel": z.string(),
      "tabWorkOrdersIcon": z.string(),
      "tabWorkOrdersLabel": z.string(),
      "tabRecordsIcon": z.string(),
      "tabRecordsLabel": z.string()
    }),
    ncr: z.object({
      "pageTitle": z.string(),
      "tabShop": z.string(),
      "tabRec": z.string()
    }),
    wo_tracker: z.object({
      "heading": z.object({
        "title": z.string()
      }),
      "form": z.object({
        "sectionLabel": z.string(),
        "fields": z.object({
          "nameLabel": z.string(),
          "namePlaceholder": z.string(),
          "stampLabel": z.string(),
          "stampPlaceholder": z.string(),
          "woLabel": z.string(),
          "woPlaceholder": z.string(),
          "aircraftLabel": z.string(),
          "aircraftPlaceholder": z.string(),
          "stepLabel": z.string(),
          "stepPlaceholder": z.string()
        }),
        "reworkOn": z.string(),
        "reworkOff": z.string(),
        "submittingLabel": z.string(),
        "submitLabel": z.string()
      }),
      "activeSessions": z.object({
        "sectionLabel": z.string(),
        "elapsedLabel": z.string(),
        "clockingOutLabel": z.string(),
        "emptyLabel": z.string(),
        "fields": z.object({
          "workOrder": z.string(),
          "aircraft": z.string(),
          "step": z.string(),
          "rework": z.string(),
          "reworkYes": z.string(),
          "reworkNo": z.string(),
          "timeIn": z.string()
        })
      }),
      "log": z.object({
        "sectionLabel": z.string(),
        "emptyLabel": z.string(),
        "columns": z.array(z.string())
      }),
      "footer": z.string()
    }),
    qa_tracker: z.object({
      "meta": z.object({
        "pageTitle": z.string(),
        "brandLabel": z.string(),
        "roleNote": z.string()
      })
    }),
    receiving: z.object({
      "meta": z.object({
        "pageTitle": z.string(),
        "brandLabel": z.string(),
        "roleNote": z.string()
      })
    }),
    employee_training: z.object({
      "pageTitle": z.string(),
      "pageSubtitle": z.string()
    }),
    tooling_cert: z.object({
      "pageTitle": z.string(),
      "brandLabel": z.string(),
      "addButtonLabel": z.string(),
      "lockButtonLabel": z.string(),
      "emptyStateMessage": z.string()
    }),
    wo_template: z.object({
      "pageTitle": z.string(),
      "srHeading": z.string(),
      "footer": z.object({
        "brand": z.string(),
        "auditNote": z.string(),
        "confidential": z.string()
      })
    }),
    tenant_admin: z.object({
      "pageTitle": z.string(),
      "pageDescription": z.string(),
      "topBarTitle": z.string(),
      "superAdminBadge": z.string(),
      "backToPortalLabel": z.string(),
      "signOutLabel": z.string(),
      "impersonateBanner": z.string(),
      "impersonateBannerSuffix": z.string(),
      "clearImpersonateLabel": z.string(),
      "footerText": z.string(),
      "tabs": z.object({
        "tenants": z.object({
          "icon": z.string(),
          "label": z.string()
        }),
        "create": z.object({
          "icon": z.string(),
          "label": z.string()
        }),
        "domains": z.object({
          "icon": z.string(),
          "label": z.string()
        })
      }),
      "tenantsTable": z.object({
        "columns": z.array(z.string()),
        "activeLabel": z.string(),
        "suspendedLabel": z.string(),
        "auditButton": z.string(),
        "impersonateButton": z.string(),
        "confirmButton": z.string(),
        "cancelButton": z.string(),
        "suspendButton": z.string(),
        "reactivateButton": z.string()
      }),
      "createForm": z.object({
        "tenantSectionHeading": z.string(),
        "nameLabel": z.string(),
        "namePlaceholder": z.string(),
        "slugLabel": z.string(),
        "slugLabelNote": z.string(),
        "slugPlaceholder": z.string(),
        "planLabel": z.string(),
        "ownerUsernameLabel": z.string(),
        "ownerUsernamePlaceholder": z.string(),
        "ownerBadgeLabel": z.string(),
        "ownerBadgePlaceholder": z.string(),
        "ownerPasscodeLabel": z.string(),
        "ownerPasscodePlaceholder": z.string(),
        "submitButton": z.string(),
        "submitButtonLoading": z.string()
      }),
      "auditDrawer": z.object({
        "heading": z.string(),
        "closeButton": z.string(),
        "noEvents": z.string(),
        "beforeLabel": z.string(),
        "afterLabel": z.string(),
        "prevButton": z.string(),
        "nextButton": z.string(),
        "content": z.string()
      })
    }),
    onboarding: z.object({
      "pageTitle": z.string(),
      "pageDescription": z.string(),
      "topBarBrand": z.string(),
      "topBarTagline": z.string(),
      "backToLoginLabel": z.string(),
      "footerText": z.string(),
      "steps": z.array(z.object({
        "id": z.string(),
        "number": z.number(),
        "label": z.string()
      })),
      "step1": z.object({
        "heading": z.string(),
        "subheading": z.string(),
        "nameLabel": z.string(),
        "namePlaceholder": z.string(),
        "slugLabel": z.string(),
        "slugNote": z.string(),
        "slugLabelNote": z.string(),
        "slugPlaceholder": z.string(),
        "slugAvailable": z.string(),
        "slugTaken": z.string(),
        "slugChecking": z.string(),
        "nextButton": z.string(),
        "nextLabel": z.string()
      }),
      "step2": z.object({
        "heading": z.string(),
        "subheading": z.string(),
        "usernameLabel": z.string(),
        "usernamePlaceholder": z.string(),
        "badgeLabel": z.string(),
        "badgePlaceholder": z.string(),
        "passcodeLabel": z.string(),
        "passcodePlaceholder": z.string(),
        "emailLabel": z.string(),
        "emailPlaceholder": z.string(),
        "backButton": z.string(),
        "nextButton": z.string(),
        "nextLabel": z.string()
      }),
      "step3": z.object({
        "heading": z.string(),
        "subheading": z.string(),
        "backButton": z.string(),
        "creatingLabel": z.string(),
        "nextButton": z.string(),
        "nextLabel": z.string(),
        "plans": z.array(z.object({
          "id": z.string(),
          "name": z.string(),
          "price": z.string(),
          "description": z.string(),
          "features": z.array(z.string())
        }))
      }),
      "step4": z.object({
        "heading": z.string(),
        "subheading": z.string(),
        "nextLabel": z.string(),
        "backButton": z.string(),
        "creatingLabel": z.string(),
        "nextButton": z.string(),
        "summaryLabels": z.object({
          "company": z.string(),
          "slug": z.string(),
          "plan": z.string(),
          "username": z.string()
        }),
        "seedNote": z.string(),
        "loginHref": z.string(),
        "loginButton": z.string()
      })
    }),
    qr_login: z.object({
      "verifyingMessage": z.string(),
      "errorFallback": z.string(),
      "connectionError": z.string(),
      "backToLogin": z.string()
    }),
    qr_generate: z.object({
      "pageTitle": z.string(),
      "pageDescription": z.string(),
      "heading": z.string(),
      "subheading": z.string(),
      "usernameLabel": z.string(),
      "usernamePlaceholder": z.string(),
      "generateBtn": z.string(),
      "refreshBtn": z.string(),
      "instructions": z.string(),
      "singleUseNote": z.string(),
      "backLink": z.string(),
      "steps": z.array(z.object({
        "id": z.string(),
        "text": z.string()
      }))
    }),
    system_status: z.object({
      "STACK_CARDS": z.array(z.object({
        "icon": z.string(),
        "title": z.string(),
        "subtitle": z.string(),
        "accentVar": z.string(),
        "points": z.array(z.string()),
        "id": z.string()
      })),
      "MODULES": z.array(z.object({
        "icon": z.string(),
        "name": z.string(),
        "desc": z.string(),
        "id": z.string()
      })),
      "ONBOARDING_STEPS": z.array(z.object({
        "id": z.string(),
        "number": z.string(),
        "phase": z.string(),
        "title": z.string(),
        "accentVar": z.string(),
        "tasks": z.array(z.string())
      }))
    }),
    metrics: z.object({
      "header": z.object({
        "title": z.string(),
        "backLabel": z.string(),
        "footer": z.string()
      }),
      "authGate": z.object({
        "message": z.string(),
        "backButton": z.string()
      }),
      "errorBanner": z.string(),
      "emptyState": z.string(),
      "kpis": z.object({
        "avgProd": z.string(),
        "openNcrs": z.string(),
        "tasksDone": z.string(),
        "totalTasks": z.string(),
        "snsActive": z.string()
      }),
      "charts": z.object({
        "productivity": z.string(),
        "taskDonut": z.string(),
        "taskPerSn": z.string(),
        "ncrWorkflow": z.string(),
        "hours": z.string(),
        "inventory": z.string(),
        "qaStatus": z.string(),
        "scheduleAttainment": z.string(),
        "delivery": z.string()
      })
    }),
    gdash: z.object({
      "header": z.object({
        "title": z.string()
      }),
      "empty": z.object({
        "noAircraft": z.string()
      }),
      "kpis": z.object({
        "avgProd": z.string(),
        "openNcrs": z.string(),
        "tasksDone": z.string(),
        "totalTasks": z.string(),
        "snsActive": z.string()
      }),
      "panels": z.object({
        "delivery": z.string(),
        "productivity": z.string(),
        "taskDonut": z.string(),
        "taskPerSn": z.string(),
        "ncrWorkflow": z.string(),
        "hours": z.string(),
        "inventory": z.string(),
        "qaStatus": z.string(),
        "scheduleAttainment": z.string(),
        "woLog": z.string(),
        "recNcr": z.string(),
        "qaLive": z.string(),
        "recInsp": z.string(),
        "qaNcr": z.string(),
        "tooling": z.string(),
        "ncrPerSn": z.string(),
        "teamHours": z.string()
      })
    }),
    inventory: z.object({
      "meta": z.object({
        "pageTitle": z.string(),
        "brandLabel": z.string()
      }),
      "header": z.object({
        "title": z.string(),
        "backButton": z.string(),
        "refreshLabel": z.string()
      }),
      "table": z.object({
        "emptyFiltered": z.string(),
        "loadingLabel": z.string(),
        "partHint": z.string()
      }),
      "filters": z.object({
        "allSns": z.string(),
        "searchPlaceholder": z.string()
      })
    }),
    support_kb: z.object({
      "meta": z.object({
        "pageTitle": z.string(),
        "heading": z.string(),
        "subheading": z.string()
      }),
      "accessDenied": z.object({
        "title": z.string(),
        "body": z.string(),
        "backLabel": z.string()
      }),
      "search": z.object({
        "placeholder": z.string(),
        "clearLabel": z.string(),
        "noResults": z.string()
      })
    }),
    rec_inspection_report: z.object({
      "meta": z.object({
        "pageTitle": z.string(),
        "brandLabel": z.string()
      }),
      "header": z.object({
        "backButton": z.string()
      }),
      "filters": z.object({
        "searchPlaceholder": z.string()
      }),
      "table": z.object({
        "loadingLabel": z.string(),
        "emptyLabel": z.string()
      })
    }),
    stockroom: z.object({
      "meta": z.object({
        "pageTitle": z.string(),
        "brandLabel": z.string()
      })
    }),
    stockroom_report: z.object({
      "meta": z.object({
        "pageTitle": z.string(),
        "brandLabel": z.string()
      }),
      "header": z.object({
        "backButton": z.string()
      }),
      "filters": z.object({
        "allSns": z.string(),
        "searchPlaceholder": z.string(),
        "periods": z.array(z.string())
      }),
      "table": z.object({
        "loadingLabel": z.string(),
        "emptyLabel": z.string(),
        "columns": z.object({
          "logId": z.string(),
          "itemName": z.string(),
          "aircraftSn": z.string(),
          "poNumber": z.string(),
          "action": z.string(),
          "quantity": z.string(),
          "movedBy": z.string(),
          "dateTime": z.string()
        })
      })
    }),
    platform_guide: z.object({
      "ROLES": z.array(z.object({
        "id": z.string(),
        "label": z.string(),
        "cssVar": z.string(),
        "desc": z.string()
      })),
      "TRACKERS": z.array(z.object({
        "id": z.string(),
        "icon": z.string(),
        "name": z.string(),
        "route": z.string(),
        "who": z.array(z.string()),
        "what": z.string(),
        "whyItMatters": z.string()
      })),
      "REPORTS": z.array(z.object({
        "id": z.string(),
        "icon": z.string(),
        "name": z.string(),
        "route": z.string(),
        "who": z.array(z.string()),
        "what": z.string()
      })),
      "OTHER_AREAS": z.array(z.object({
        "id": z.string(),
        "icon": z.string(),
        "name": z.string(),
        "route": z.string(),
        "who": z.array(z.string()),
        "what": z.string(),
        "note": z.string()
      }))
    }),
    kpis_dash: z.object({
      "announcementBar": z.string(),
      "headerTitle": z.string(),
      "headerSubtitle": z.string(),
      "authGateMessage": z.string(),
      "perfSummaryTitle": z.string(),
      "perfSummaryBody": z.string(),
      "perfTableTitle": z.string(),
      "perfTableSubtitle": z.string(),
      "attrSummaryTitle": z.string(),
      "attrSummaryBody": z.string(),
      "attrBreakdownTitle": z.string(),
      "attrBreakdownSubtitle": z.string(),
      "deptHeadcountTitle": z.string(),
      "deptHeadcountSubtitle": z.string(),
      "safetySummaryTitle": z.string(),
      "safetySummaryBody": z.string(),
      "safetyMetricsTitle": z.string(),
      "safetyMetricsSubtitle": z.string(),
      "oshaTitle": z.string(),
      "oshaSubtitle": z.string()
    }),
    rec_ncr_report: z.object({
      "meta": z.object({
        "pageTitle": z.string(),
        "brandLabel": z.string()
      }),
      "header": z.object({
        "backButton": z.string()
      }),
      "filters": z.object({
        "searchPlaceholder": z.string()
      }),
      "table": z.object({
        "loadingLabel": z.string(),
        "emptyLabel": z.string()
      })
    }),
    inventory_report: z.object({
      "meta": z.object({
        "pageTitle": z.string(),
        "brandLabel": z.string()
      }),
      "header": z.object({
        "backButton": z.string()
      }),
      "filters": z.object({
        "searchPlaceholder": z.string(),
        "lowStockButton": z.string()
      }),
      "table": z.object({
        "loadingLabel": z.string(),
        "emptyLabel": z.string()
      })
    }),
    reports: z.object({
      "authGate": z.object({
        "message": z.string(),
        "signInButton": z.string()
      })
    }),
    team_hours_report: z.object({
      "pageTitle": z.string(),
      "pageSubtitle": z.string()
    }),
    workspace_concept: z.object({
      "title": z.string(),
      "description": z.string(),
      "bannerLabel": z.string(),
      "bannerNote": z.string(),
      "userName": z.string(),
      "userRole": z.string(),
      "userStamp": z.string(),
      "tenantName": z.string(),
      "dbStatus": z.string(),
      "openNcrs": z.string(),
      "reworkHrs": z.string(),
      "productivity": z.string(),
      "qaFirstPass": z.string(),
      "systemVersion": z.string(),
      "passkeyButtonLabel": z.string(),
      "logoutButtonLabel": z.string(),
      "adminLabel": z.string(),
      "footerAuditNote": z.string(),
      "footerBackLink": z.string()
    }),
    system_overview: z.object({
      "heading": z.string(),
      "subheading": z.string(),
      "subtitle": z.string(),
      "eyebrow": z.string(),
      "backLabel": z.string(),
      "breadcrumb": z.string()
    }),
    instructions: z.object({
      "heading": z.string(),
      "subheading": z.string(),
      "subtitle": z.string(),
      "backLabel": z.string(),
      "breadcrumb": z.string(),
      "SECTIONS": z.array(z.object({
        "id": z.string(),
        "title": z.string(),
        "subtitle": z.string(),
        "steps": z.array(z.object({
          "label": z.string(),
          "detail": z.string(),
          "id": z.string()
        })),
        "footer": z.string()
      })),
      "CATEGORIES": z.array(z.object({
        "label": z.string(),
        "color": z.string(),
        "sectionIds": z.array(z.string()),
        "id": z.string()
      }))
    }),
    delivery_readiness: z.object({
      "pageTitle": z.string(),
      "eyebrow": z.string(),
      "eyebrowAccent": z.string(),
      "loginTitle": z.string(),
      "loginSubtitle": z.string(),
      "stampLabel": z.string(),
      "stampPlaceholder": z.string(),
      "passcodeLabel": z.string(),
      "enterButton": z.string(),
      "filterLabel": z.string(),
      "snPlaceholder": z.string(),
      "allTimeLabel": z.string(),
      "weeklyLabel": z.string(),
      "monthlyLabel": z.string(),
      "noItemsTitle": z.string(),
      "noItemsBody": z.string(),
      "sendQaButton": z.string(),
      "footerText": z.string()
    }),
    hub_prototype: z.object({
      "heading": z.string(),
      "badge": z.string(),
      "eyebrow": z.string(),
      "backLabel": z.string(),
      "footerNote": z.string(),
      "pageTitle": z.string()
    })
  }
};
export type Schemas = typeof schemas;