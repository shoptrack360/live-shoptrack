# ShopTrack 360 — Client Support & Service Level Agreement

**Version:** 1.0  
**Effective:** October 2026  
**Platform:** ShopTrack 360 (shoptrack360.com)

---

## 1. Overview

ShopTrack 360 is a managed, multi-tenant SaaS platform. Each client organization
accesses the platform through a dedicated tenant (subdomain or custom domain).
All support is handled directly by the ShopTrack 360 team — clients have a single
point of contact and never interact with underlying infrastructure providers.

---

## 2. Support Contact

Clients report all issues directly to their designated ShopTrack 360 contact.
There is no ticketing portal — communication is direct (email or phone as
established at onboarding).

**Support hours:** Monday – Friday, 6:00 AM – 6:00 PM PT  
*(Extended coverage available by arrangement for clients operating second shifts.)*

---

## 3. Issue Classification

| Severity | Definition | Examples |
|---|---|---|
| **Critical** | Platform is unusable or data integrity is at risk | Login failures, NCR submissions not saving, QA queue not loading, module completely inaccessible |
| **High** | Core workflow is impaired but a workaround exists | Report not generating, RNCR not auto-creating, incorrect data displayed |
| **Medium** | Non-blocking issue affecting usability | UI layout problem, filter not working, minor display error |
| **Low** | Cosmetic or informational | Label wording, column order preference, color/style request |

---

## 4. Response & Resolution Targets

| Severity | Initial Response | Target Resolution |
|---|---|---|
| **Critical** | Within 2 business hours | Same business day |
| **High** | Within 2 business hours | Next business day |
| **Medium** | Within 4 business hours | Within 3 business days |
| **Low** | Within 1 business day | Scheduled at next release |

*Response time = acknowledgment that the issue has been received and is being investigated.*  
*Resolution time = fix deployed or confirmed workaround provided.*

---

## 5. Uptime Commitment

ShopTrack 360 targets **99.5% monthly uptime**, measured across the platform's
core modules (authentication, workspace, NCR workflow, QA queue, receiving,
reports).

Scheduled maintenance windows (typically off-hours) are excluded from uptime
calculations and communicated at least 24 hours in advance when possible.

---

## 6. Support Tiers — Who Does What

### Client
- Reports issues to their ShopTrack 360 contact
- Provides screenshots, steps to reproduce, and affected user/tenant info
- Does not contact any third-party vendor or infrastructure provider

### ShopTrack 360 Team (Tier 1 — You)
- Receives and triages all client reports
- Resolves data issues, user access problems, and configuration changes directly
- Escalates application bugs for development resolution
- Communicates status and resolution back to the client

### Development (Tier 2 — Behind the Scenes)
- Investigates and fixes application-level bugs
- Deploys patches and updates
- The client never interacts with this layer

### Infrastructure (Tier 3 — Invisible to Client)
- Hosting, DNS, database connectivity
- Escalated through internal channels only
- The client never sees or contacts this layer

---

## 7. Out of Scope

The following are not covered under this SLA:

- Issues caused by client-side network or device problems
- Feature requests (handled separately through the product roadmap)
- Data entry errors made by client users
- Third-party integrations not managed by ShopTrack 360

---

## 8. Onboarding

Upon signing up, each client receives:

- Tenant provisioning (subdomain or custom domain)
- Admin credentials and initial user setup
- A walkthrough of the platform modules relevant to their operation
- Direct contact information for their ShopTrack 360 support contact

---

## 9. Data & Confidentiality

All client data is stored in an isolated tenant partition. ShopTrack 360 does not
share data between tenants. Access to client data by the ShopTrack 360 team is
limited to support and maintenance purposes only.

---

*This document is intended for client-facing use and internal reference.  
For technical architecture details, see the developer documentation in this repository.*
