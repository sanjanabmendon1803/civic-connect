# Civic Connect — Accountable Civic Grievance Resolution System

## Project Structure

- `frontend/` — React + Vite + Leaflet + OpenStreetMap + Supabase client application
- `backend/supabase/migrations/001_initial_schema.sql` — Starter database schema
- `backend/supabase/migrations/002_complete_civic_connect.sql` — Complete non-destructive migration adding automatic department assignment, public map/stats/tracking RPCs, government RBAC profiles, audit history, duplicate detection, SLA deadlines, and resolution evidence storage

## Database Setup (Supabase SQL Editor)

1. Open your Supabase project dashboard -> **SQL Editor**.
2. If you already ran `001_initial_schema.sql`, paste and run `backend/supabase/migrations/002_complete_civic_connect.sql` (it preserves all existing complaints and data).
3. Create your first **Administrator** account:
   - Go to **Authentication -> Users -> Add user** (or use the "Officer Account Setup" tab on the Government Portal) to create an Auth user (e.g. `admin@civicconnect.gov.in`).
   - Run the following SQL in **SQL Editor**, replacing the email with your created user's email:
   ```sql
   insert into public.government_profiles (id, email, full_name, role, is_active)
   select id, email, 'Municipal Administrator', 'admin', true
   from auth.users
   where lower(email) = lower('admin@civicconnect.gov.in')
   on conflict (id) do update
     set role = 'admin', is_active = true;
   ```
4. Once logged in as Administrator, you can link and manage Department Officers directly from the **Manage Officers** tab in the Government Portal.

## Running the Frontend

```bash
cd frontend
npm install
npm run dev
```
