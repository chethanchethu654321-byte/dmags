# TalentOS — User manual (simple language)

This guide explains **where to click** in the app and **what each role** can do. Your live address will look like `https://your-site.vercel.app` — the paths below are the parts **after** that address.

---

## Two ideas to keep straight

| Idea | What it means | Where you manage it |
|------|----------------|---------------------|
| **Teammate / login account** | A person who can **sign in** with email and password. They have a **role**: Admin, HR, Recruiter, or Employee. | **Settings → Teammates** (Admin only). |
| **Employee record** | A person in the **HR system** (pay code, join date, payroll, shifts). Usually someone you **hired** from a candidate. | **HR → Hire a candidate** (Admin or HR). |

Someone can be a **Recruiter** login without being an **Employee** record. Someone can be an **Employee** after hire and have an **Employee** login.

---

## Pages everyone uses

| Page | Web address (path) | What it is for |
|------|--------------------|----------------|
| Home | `/` | Marketing / entry. |
| Sign up (new company) | `/signup` | First-time setup: creates your company and **Admin** account. |
| Sign in | `/login` | Returning users. Use **workspace slug** if the app says your email exists on more than one company. |
| Onboarding (first time) | `/onboarding` | Shown once to **Admin** after signup: shows **workspace slug** and trial info. Click **Go to dashboard** when ready. |
| Dashboard entry | `/dashboard` | Sends you to the correct dashboard for your role. |

---

## Top navigation bar (after you are signed in)

What you see depends on your **role**:

- **Everyone:** your **name** on the right, **Sign out**, and **Dashboard** (goes to your main dashboard).
- **Admin only:** **HR**, **Recruiting**, **Billing**, **Settings**.
- **HR only:** **Recruiting** (shortcut to the hiring board), plus **Dashboard**.

---

# Admin (company owner / IT lead)

**Who you are:** You control billing, workspace settings, and can open every area.

### After signup

1. You may land on **`/onboarding`**. Read your **workspace slug** — give it to anyone who might share the same email on another company.
2. Click **Go to dashboard** → you are on **`/dashboard/admin`**.

### Where to add teammates and assign roles

1. Click **Settings** in the top bar (`/dashboard/settings`).
2. Scroll to **“Teammates (logins & roles)”**.
3. Fill in **Full name**, **Work email**, **Temporary password**, and choose **Role** from the dropdown:
   - **Admin** — full control including billing and settings.
   - **HR** — hire people, policies, reimbursements, shifts, holidays.
   - **Recruiter** — jobs, candidates, pipeline, interviews, offers.
   - **Employee** — only their own HR self-service (after they also have an **employee record** from hiring).
4. Click **Add teammate**.
5. Tell that person: go to **Sign in**, use their email and password, and your **workspace slug** if the login page asks for it.

### Where to go for other tasks

| Task | Where to click |
|------|----------------|
| Charts and advanced HR forms on the Admin screen | **Dashboard** (stays on `/dashboard/admin`). |
| Hiring pipeline, jobs, candidates | **Recruiting** → `/dashboard/recruiter`. |
| Hire someone + employee directory + reimbursements / shifts | **HR** → `/dashboard/hr`. |
| Plans, invoices, payment | **Billing** → `/dashboard/billing`. |
| Company name, billing email, notifications, audit logs, **add teammates** | **Settings** → `/dashboard/settings`. |

---

# HR (people operations)

**Who you are:** You run day-to-day people tasks. You do **not** see Billing or full Settings (audit).

### Main screen

- Click **Dashboard** in the top bar → **`/dashboard/hr`**.

### What is on the HR dashboard (top to bottom)

1. **Team directory** — table of **Employee ID**s. Use these IDs in reimbursement and shift forms.
2. **Hire a candidate** — turns someone in the **pipeline** into an **employee** + **Employee** login:
   - **Candidate ID** — copy from the **Recruiting** board: each card shows **ID:** under the email (or ask your Recruiter).
   - **Employee code** — your company’s code (e.g. `EMP001`).
   - **Join date** — required.
   - Optional: designation, department, salary, email override, password. If you leave **password** blank, the app generates one — **copy the yellow message immediately**; it is not shown again.
   - Click **Hire candidate**.
3. **Reimbursements** — create or approve/reject claims (needs Employee ID).
4. **Holiday calendar** — add or delete holidays.
5. **Shift scheduling** — assign shifts (needs Employee ID).
6. **HR policy configuration** — edit the JSON text carefully or use **Reset**; ask someone technical if unsure.

### Recruiting shortcut

- Click **Recruiting** in the top bar → **`/dashboard/recruiter`** to manage jobs, candidates, and pipeline (same screen Recruiters use).

---

# Recruiter (hiring)

**Who you are:** You manage open roles and candidates. You do **not** approve reimbursements or use the full HR hire form (unless you are also given HR/Admin).

### Main screen

- Click **Dashboard** → **`/dashboard/recruiter`**.

### Typical order of work

1. **Your User ID** — gray box at the top. Copy it when you schedule an interview as the **Interviewer User ID** (or paste another interviewer’s ID if they send it to you).
2. **Open jobs** — click **Create job** with title and description. The list below shows each **Job ID** — copy the one you need.
3. **Bulk Candidate Upload** — paste JSON that includes a real **Job ID** from step 2, then **Upload**.
4. **ATS Kanban Pipeline** — drag cards between stages. Each card shows **ID:** = **Candidate ID** for offers, interviews, and for HR to **hire**.
5. **AI Assistant** — optional **Generate** for sample job text and interview questions (needs a paid plan feature on the server).
6. **Interview scheduling** — fill Candidate ID, Job ID, Interviewer User ID, date/time, then **Schedule Interview**.
7. **Offer letters** — fill Candidate ID and offer details, then **Create Offer Letter**; use **Send / Accept / Decline** buttons on rows as needed.

---

# Employee (workforce)

**Who you are:** You see **only your own** HR information. You must have been **hired** in the system so there is an **employee record** linked to your login.

### Main screen

- Click **Dashboard** → **`/dashboard/employee`**.

### What you see

- **My Profile** — your employee code (when loaded).
- **My shift schedule**, **My leaves**, **My reimbursements** — simple counts; more detail can be added in future versions.

### If it says “Profile loading…” forever

Your account may not be linked to an employee yet — ask **Admin** or **HR** to complete **Hire a candidate** for you or to check your user role is **Employee**.

---

# Quick answers (FAQ)

**Where do I create employees and assign roles?**

- **Roles (Admin / HR / Recruiter / Employee logins):** **Settings** → **Teammates** — **Admin only**.
- **Employee HR record + Employee login:** **HR** → **Hire a candidate** — **Admin or HR**, after a **candidate** exists on the **Recruiting** board.

**Why are my analytics numbers zero on the Admin dashboard?**

- There may be no employees, candidates, or activity in the last window the chart uses yet. Create jobs and candidates on **Recruiting**, then hire on **HR** as needed.

**I only see Dashboard / Sign out — where is Billing?**

- Only **Admin** sees **Billing** and **Settings**. Ask an Admin to change your role in **Settings → Teammates** (they remove your old account and add a new one with a different role, or you use a second email — depends how your company handles it).

---

*This manual matches the TalentOS screens in this repository. If your deployed site looks different, redeploy from the latest code.*
