# BenchFlow

**From hypothesis to discovery.**

BenchFlow is a student research coordination workspace. It gives students and mentors a shared view of project tasks, review status, lab bookings, safety paperwork, and research writing. It complements a physical research notebook.

## Run the builder-event demo

The local demo runs without a ChatGPT or Supabase account.

Use Node.js 22.13 or later. There are no package dependencies.

```sh
npm start
```

You can also run `node server.mjs` directly. Open [the demo](http://127.0.0.1:4173/) or [the public landing page](http://127.0.0.1:4173/welcome). Port 4173 is the default. Set `PORT` to use a different port.

Meridian Research Lab and its records are fictional. The workspace menu switches between two sample students, a lab mentor, and a lab administrator. Demo changes and small attachments are stored in the current browser. Tabs on the same browser origin share the demo records. The live workspace uses a separate data source. Reset Demo in Settings clears the local demo.

### Lab references

This source distribution includes a sample stock entry. Add authorized lab protocol PDFs, material catalog entries, or historical records to your own private deployment as needed. The shared reference page and the project materials tracker are available with the sample configuration.

### Student home

Students land on **My Project** after sign-in. The student navigation shows My Project, Protocols, Cell Culture, and Lab Reports. Search, calendar, reservations, and other tools are under More tools. Today’s tasks and any configured protocol PDFs are accessible from My Project. The **Cell culture day** shortcut displays the day counted from a Day 0 date saved on a culture record. Set that date from the sample details. The culture page links to the specific approved plan if it is selected on the culture record. The student workspace displays one project and cultures matched to the student’s account. Mentors can pick a student assigned to the project from the Responsible student dropdown when adding a sample or editing culture tracking. Student and mentor workspaces default to dark navy unless an appearance preference is saved.

### Mentor overview

Mentor Overview puts today’s tasks and overdue work beside a culture panel. Each tracked culture shows its owner, project, location, and current day calculated from its recorded Day 0. The Mentor Portal also shows the culture panel alongside review and handoff tools.

### Demo walkthrough

1. Create a project, or use the first demo project. Open Experiment Planner and attach an optional source file. Enter coordination milestones on separate lines, for example `Day 1: Confirm project materials checklist`.
2. Preview the proposal and submit it. When the milestones depend on one another, select the sequential completion option before submitting. Submitted milestones stay out of the calendar.
3. In the workspace menu, switch to the mentor. Open the proposal in Mentor Portal and approve it. Check Lab Calendar. Switch back to the student and complete a newly scheduled task.
4. In Research Studio, create or open a plan, add a section, and save a draft. Submit it to a mentor when ready. Saved documents export as native Word files. The print dialog can save a PDF.
5. Open Safety Hub and search by chemical, product, CAS, or project. Add an official supplier URL or PDF. In the mentor view, check the product and enter the revision date before verifying the record.
6. Use the assistant to look up tasks, deadlines, upcoming reservations, missing SDS records, and incomplete writing sections. The demo answers from local records. The optional credentialed AI integration adds writing prompts and administrative briefings.

## What’s included

| Area | Implementation |
| --- | --- |
| Workspace | Responsive dashboard, search, task filters, comments, assistance requests, role switching in the demo, announcements, light and dark appearance, and notification badge preferences |
| Projects and planning | Project creation, original source attachments, explicit day milestone extraction, source line references, mentor approval, transactional task publication, and optional sequential dependencies |
| Shared calendar and resources | Day, week, and month views with project and event filters. Equipment conflict checks run locally and use a PostgreSQL exclusion constraint in connected mode |
| Research Studio | Plan and report outlines, draft and review states, ten previous saved versions, mentor feedback, supporting uploads, native DOCX export, printable views, and outline coaching |
| Safety Hub | Searchable project records, supplier directories, official URL or PDF storage, mentor verification, and printable SDS index. BenchFlow expects human verification of the actual supplier document |
| Additional tools | Basic sample registry, order requests, student competition countdown and STEM Wizard portal links, and PubMed and publisher metadata search with shared project reading lists |
| Connected mode | Supabase email/password Auth, project-scoped RLS, private Storage, Postgres Changes, and an optional Supabase Edge Function for administrative AI coaching |

The milestone parser reads explicit coordination entries. PDF, Word, images, and scans can be attached for reviewer access. OCR and AI extraction of experimental procedures are outside this MVP. Readiness summarizes the records on file and leaves experimental authorization with the lab.

Planned work includes QR labels, passage history and reagent inventory, qualification-based student handoffs, resource capacity optimization, semantic search with pgvector, automatic supplier SDS matching and document packets, and grant discovery. Account membership provisioning uses SQL in this version. Review comments and assistance follow-up work in the app.

## Connect Supabase

### Local development

1. Install the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) and start a compatible container runtime.
2. From this directory, run `supabase start`, then `supabase db reset` for a new disposable local database. The reset clears the selected local database and reapplies migrations.
3. Copy `.env.example` to `.env`. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` to the local API URL and its publishable key. A legacy anon key can also be used.
4. Run `node --env-file=.env server.mjs`. Use the public landing page to create an account. If email confirmation is enabled, confirm it using the local Supabase mail inbox.
5. Add your confirmed users to a lab using the procedure below. Sign in again to load their memberships.

### Account provisioning and roles

Use Supabase Studio or its SQL Editor with an administrative account. Create each student, mentor, or administrator account through sign-up or Supabase Auth first. The browser cannot create lab memberships, grant roles, or add someone to another project.

```sql
insert into public.laboratories(name) values ('My Research Lab') returning id;

-- Repeat for the accounts that belong to the laboratory.
insert into public.lab_memberships(lab_id,user_id,role)
select '<LAB_UUID>'::uuid,id,'mentor'
from auth.users where email='mentor@example.edu';

-- Add a student who is already a member of the same lab to an existing project.
insert into public.project_memberships(project_id,lab_id,user_id)
select '<PROJECT_UUID>'::uuid,'<LAB_UUID>'::uuid,id
from auth.users where email='student@example.edu';
```

Use `student`, `mentor`, or `admin` for the role. Project creators are automatically enrolled. Students have one project per lab, and task and SDS forms use it automatically. The student workspace opens the earliest visible project on older accounts that already have multiple assignments. Mentors and administrators have lab-wide project access. Students can see the projects they belong to. Apply the optional `supabase/demo-seed.sql` to an isolated Supabase project for a database-backed walkthrough after creating the three designated demo accounts.

### Hosted deployment

1. Create or select a Supabase project that is authorized for this app. Apply the twelve migrations with the CLI's linked mode or the SQL Editor. Configure the app URL in Supabase Auth URL configuration and set up production email as appropriate. Keep Realtime and the Storage bucket enabled.
2. Deploy this source directory to a Node-compatible host using `node server.mjs` as the start command. Set `HOST=0.0.0.0` for an ingress-managed host and use the host-provided `PORT`. Configure HTTPS at the hosting layer.
3. Set the public app environment variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. The app serves these values to the browser. Use a publishable or legacy anon key here.
4. Provision accounts in the target lab. In two independent browser sessions, verify the student cannot see an unrelated project and an approved task appears after the mentor approves its protocol. Check `/health` for the process health endpoint.

### Optional AI coaching

To enable the `research-coach` Edge Function, save `OPENAI_API_KEY` in your Supabase Edge Function secrets. The hosted app checks availability when a Supabase user opens the workspace or signs in. Refresh a signed-in workspace after adding or changing the key.

For a self-hosted instance, deploy the Edge Function and set `BENCHFLOW_AI_ENABLED=true` on the Node host. Set `BENCHFLOW_APP_ORIGINS` to a comma-separated list if your origin differs from the published site and local development defaults. The model defaults to `gpt-4.1-mini`. Optionally override it with the `OPENAI_MODEL` Edge Function secret using a Responses model that supports Structured Outputs. For local development, use `supabase functions serve research-coach --env-file <path-to-local-function-env>`.

The function verifies the caller’s Supabase access token with Auth, reads only the caller’s permitted project metadata, and sends outline completion counts and status totals to OpenAI. Project titles, questions, attachments, raw notes, citations, and protocols stay in the workspace. The model cannot modify records. The default quota permits 12 requests per account per hour. The in-app project assistant and outline checks run without a model key.

## Verify

```sh
node --test
psql "$BENCHFLOW_TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f test/permissions.sql
```

Run the SQL test on a disposable Supabase database with these migrations applied. It opens a transaction, tests cross-project RLS, mentor-only approval, dependency checks, and collision prevention, then rolls back. The browser demo was exercised locally. The SQL fixtures roll back their changes. Live authentication, Realtime delivery, Storage uploads, and paid AI calls were not exercised end to end. The local coaching tests use simulated Auth, database, quota, and model responses to verify access control and the outgoing payload. The deployed function was separately checked for readiness, CORS, and unauthenticated rejection.

## Source references

- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes)
- [Supabase Edge Function authentication](https://supabase.com/docs/guides/functions/auth)
- [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses)
- [NCBI E-utilities](https://www.ncbi.nlm.nih.gov/books/NBK25499/)
- [Crossref REST API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/)

## Review sessions

Students can open **Review sessions** from **My Project** and book an available day for their project group. Mentors open one slot per day on the Review Sessions calendar. Times are Pacific. Confirmed bookings appear on the mentor calendar by project name, and a group can release its slot by cancelling. The permission test in `test/review-sessions.sql` rolls back its fixtures.

Students can tell the **Research assistant** what they want to order. The request is saved in **Order requests** for mentor review. This uses BenchFlow’s workspace records and does not require the optional OpenAI coach or place a purchase.

Mentors can open a project’s **Review library** and share an article link, a note, or both. Students can open those items from **My Project**, alongside saved project publications.

In **Cell Culture**, select a culture by name or use **Add culture**. The student account names identify cultures. Set Day 0 in culture tracking when the run begins. **End culture** closes its reminders and retains the record under **Ended cultures**.

In **Students**, mentors can open each lab member’s active cultures, experiment tasks, protocol plans, and project review library. Both roles can save papers from PubMed, ACS Publications (via Crossref), and other Crossref-indexed journals, add links or private PDFs, and leave notes on saved items.

Students can set or update their competition date and STEM Wizard fair link in **My Project**. BenchFlow counts calendar days in Pacific time using the saved date. Opening the fair link takes the student to STEM Wizard.

The person who added a saved paper or a lab mentor can edit its title, link, and reading notes or delete it from the Review Library. Deleting a paper removes its notes and cleans up its private PDF when no other record references the file.
