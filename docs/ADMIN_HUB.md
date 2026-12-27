# Admin hub

The admin's shell, dashboard and work inbox, ported from the MedSkills Hub prototype (27 December 2026) onto live data.
Status: built and tested locally on `feat/admin-hub`. Not deployed; the production database has not been changed.

## What is live-connected

| Screen | Source |
|---|---|
| `/admin` | Follow-up counts, live "needs attention" counts (`src/modules/hub/signals.ts`), next follow-ups |
| `/admin/work` | Follow-ups in the new `work_items` table: search, filters, owner, deadline, notes, done, CSV |
| `/admin/leads/[id]` | Create and complete follow-ups on a lead; both are written to its timeline |
| `/admin/overview` | The previous dashboard (lead pipeline and sources), unchanged |
| `/admin/careers` | Now checks the role on the server. With individual logins it uses the staff session instead of asking for the passcode |

## Rules in the code

- `src/modules/hub/modules.ts` is the one list behind the menu, the dashboard and the inbox areas. Access comes from `src/lib/permissions.ts`.
- Admin, Accounts and Counselor can change and export follow-ups. Issuer and Viewer can only read them. Everyone is limited to areas their role can open.
- An owner must be active and able to open the area.
- A stale edit is refused (`version`), every change is written to `audit_logs`, and notes are never exported.
- "Today" is the calendar day in India.

## Release order (needs the owner's approval)

1. This branch sits on `codex/foundation-jan23-2027`. Merge the unfinished workshop changes there first.
2. Apply `20261227220000_work_items` **before** deploying. The dashboard and lead pages read the table and fail without it. The migration only adds a type and a table.
3. Deploy, then check with one Admin and one non-Admin login: add, edit, complete and export a follow-up.

Rollback: redeploy the previous version. The table can stay; nothing else uses it.

## Not built yet

- **Content calendar and approvals.** The menu opens the existing Claude page, which stays the only thing that writes to Buffer.
- **Automations.** All four prototype rules act on content posts, so they depend on where the calendar lives.
- **Stage boards for Hiring, Workshop and Masterclass.** The prototype's stages are examples and differ from the real ones. The existing pages are kept.
- Invoices still open the older billing page.
