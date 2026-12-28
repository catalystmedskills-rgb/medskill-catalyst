# Admin hub

The admin's shell, dashboard and work inbox, ported from the MedSkills Hub prototype (27 December 2026) onto live data.
Status: the shell, dashboard and work inbox went live on 28 December 2026 (production has `20261224130000_workshop` and `20261227220000_work_items`).
The content calendar is built and tested locally. It is **not live**: its tables, its posts and its deploy still need the owner's approval.

## What is live-connected

| Screen | Source |
|---|---|
| `/admin` | Follow-up counts, live "needs attention" counts (`src/modules/hub/signals.ts`), next follow-ups |
| `/admin/work` | Follow-ups in the new `work_items` table: search, filters, owner, deadline, notes, done, CSV |
| `/admin/leads/[id]` | Create and complete follow-ups on a lead; both are written to its timeline |
| `/admin/overview` | The previous dashboard (lead pipeline and sources), unchanged |
| `/admin/content` | The content calendar: overview, calendar, board, review, ideas, media, results, settings (not live yet) |
| `/admin/careers` | Now checks the role on the server. With individual logins it uses the staff session instead of asking for the passcode |

## Rules in the code

- `src/modules/hub/modules.ts` is the one list behind the menu, the dashboard and the inbox areas. Access comes from `src/lib/permissions.ts`.
- Admin, Accounts and Counselor can change and export follow-ups. Issuer and Viewer can only read them. Everyone is limited to areas their role can open.
- An owner must be active and able to open the area.
- A stale edit is refused (`version`), every change is written to `audit_logs`, and notes are never exported.
- "Today" is the calendar day in India.

## Content calendar

- The prototype's own code and styles run in a shadow root (`src/app/admin/content/`), so the admin's styles can't change its look.
- Every rule is enforced on the server (`src/modules/content/service.ts`). An approval belongs to the exact content approved; any change cancels it.
- Admin, Accounts and Counselor can edit. Issuer and Viewer can read, comment and ask to be an approver. Only an Admin chooses approvers.
- Files go to the private `content-media` bucket: PNG, JPEG, WebP, GIF or MP4, up to 50 MB.
- **Nothing here talks to Buffer.** The earlier calendar page is still the only thing that publishes. "Mark as scheduled" only records what someone did by hand.
- Differences from the prototype: Settings is reachable, an unchanged slot is confirmed rather than booked, and the Buffer buttons are a link to the earlier page.

### Going live (needs the owner's approval)

1. Agree a moment when editing stops on the earlier page. The two calendars do not sync.
2. Back up the production database, then apply `20261228000000_content_calendar` **before** deploying. It only adds a type and eight tables.
3. Export the earlier calendar again and run `scripts/import-content-calendar.ts <export folder> <owner email>`. It can be repeated: posts already edited in the admin are left alone and listed.
4. Deploy. Check an upload (the Supabase upload path has only been tested against local storage), an approval, and one read-only login.

Rollback: promote the previous Vercel deployment. The tables can stay; nothing else uses them.

## Content planning and production

Built and tested locally, **not live**. `/admin/content/plan` holds planning, shoots, production, automations, results and setup; the calendar shows only approved ideas.

- `content_posts` holds one row per item from idea to published. `src/modules/content/plan-rules.ts` works out the step from facts, `plan.ts` holds every action, `access.ts` the content roles.
- Migration `20261229000000_content_operations` goes after the calendar's, before the deploy. It only adds, and can be repeated.
- `scripts/import-content-campaign.ts <plan.json> <owner email>` adds a campaign as proposals. Keep the plan file out of this repository.
- Twelve rules add follow-ups to the work inbox. `/api/cron/content` runs daily and needs `CRON_SECRET`.

## Not built yet

- **Publishing to Buffer from the admin.** Needs a Buffer API key stored as a server-side variable in Vercel.
- **Stage boards for Hiring, Workshop and Masterclass.** The prototype's stages are examples and differ from the real ones. The existing pages are kept.
- Invoices still open the older billing page.
