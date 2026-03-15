# EduFlow - Student Management System

EduFlow is a modern, responsive Student Management System built with a Flask backend, Vanilla JS frontend, and Supabase for authentication and database management.

## Features
- **RBAC (Role-Based Access Control)**: Separate flows for Admin, Faculty, and Students.
- **Supabase Authentication**: Secure login and sign-up.
- **RLS (Row Level Security)**: Database-level security ensuring data privacy.
- **Automatic Linking**: Automatically links student records to Auth users via email.

## Tech Stack
- **Frontend**: HTML5, CSS3 (Glassmorphism), JavaScript (ES6+).
- **Backend**: Python, Flask, Supabase-py.
- **Database**: PostgreSQL (Supabase).

## Setup
1. Clone the repository.
2. Install Python dependencies: `pip install -r backend/requirements.txt`.
3. Create a `.env` file in the `backend/` directory using the `.env.example` template.
4. Run the SQL script `supabase_rls_policies.sql` in your Supabase dashboard.
5. Start the server: `python backend/app.py`.
