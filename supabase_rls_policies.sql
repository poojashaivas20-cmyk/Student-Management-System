-- ============================================================
-- Supabase Row Level Security (RLS) Policies
-- Run this in: Supabase Dashboard -> SQL Editor
-- ============================================================

-- STEP 1: Ensure user_id column exists on students and faculty tables
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='students' AND column_name='user_id') THEN
        ALTER TABLE students ADD COLUMN user_id UUID REFERENCES auth.users(id);
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='faculty' AND column_name='user_id') THEN
        ALTER TABLE faculty ADD COLUMN user_id UUID REFERENCES auth.users(id);
    END IF;
END $$;

-- STEP 2: Enable RLS on all tables
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE faculty ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE results ENABLE ROW LEVEL SECURITY;
ALTER TABLE fees ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- HELPER: Functions to get role and email from JWT
-- ============================================================
CREATE OR REPLACE FUNCTION get_user_role()
RETURNS TEXT AS $$
  SELECT COALESCE(
    auth.jwt() -> 'app_metadata' ->> 'role',
    auth.jwt() -> 'user_metadata' ->> 'role',
    'student'
  );
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION get_user_email()
RETURNS TEXT AS $$
  SELECT auth.jwt() ->> 'email';
$$ LANGUAGE SQL STABLE;

-- ============================================================
-- CLEANUP: Drop existing policies to avoid "already exists" errors
-- ============================================================
DROP POLICY IF EXISTS "Admin: full access to students" ON students;
DROP POLICY IF EXISTS "Faculty: read all students" ON students;
DROP POLICY IF EXISTS "Student: see own record" ON students;

DROP POLICY IF EXISTS "Admin: full access to faculty" ON faculty;
DROP POLICY IF EXISTS "Faculty: read faculty list" ON faculty;

DROP POLICY IF EXISTS "Admin: full access to courses" ON courses;
DROP POLICY IF EXISTS "Faculty/Student: read courses" ON courses;

DROP POLICY IF EXISTS "Admin: full access to attendance" ON attendance;
DROP POLICY IF EXISTS "Faculty: insert attendance" ON attendance;
DROP POLICY IF EXISTS "Faculty: update attendance" ON attendance;
DROP POLICY IF EXISTS "Faculty: read all attendance" ON attendance;
DROP POLICY IF EXISTS "Student: own attendance" ON attendance;

DROP POLICY IF EXISTS "Admin: full access to results" ON results;
DROP POLICY IF EXISTS "Faculty: insert results" ON results;
DROP POLICY IF EXISTS "Faculty: update results" ON results;
DROP POLICY IF EXISTS "Faculty: read all results" ON results;
DROP POLICY IF EXISTS "Student: own results" ON results;

DROP POLICY IF EXISTS "Admin: full access to fees" ON fees;
DROP POLICY IF EXISTS "Student: own fees" ON fees;

-- ============================================================
-- STUDENTS TABLE
-- ============================================================
CREATE POLICY "Admin: full access to students" ON students FOR ALL USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');
CREATE POLICY "Faculty: read all students" ON students FOR SELECT USING (get_user_role() = 'faculty');
CREATE POLICY "Student: see own record" ON students FOR SELECT USING (
  get_user_role() = 'student' AND (
    user_id = auth.uid() OR 
    (user_id IS NULL AND email = get_user_email())
  )
);

-- ============================================================
-- FACULTY TABLE
-- ============================================================
CREATE POLICY "Admin: full access to faculty" ON faculty FOR ALL USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');
CREATE POLICY "Faculty: read faculty list" ON faculty FOR SELECT USING (get_user_role() = 'faculty');

-- ============================================================
-- COURSES TABLE
-- ============================================================
CREATE POLICY "Admin: full access to courses" ON courses FOR ALL USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');
CREATE POLICY "Faculty/Student: read courses" ON courses FOR SELECT USING (get_user_role() IN ('faculty', 'student'));

-- ============================================================
-- ATTENDANCE TABLE
-- ============================================================
CREATE POLICY "Admin: full access to attendance" ON attendance FOR ALL USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');
CREATE POLICY "Faculty: insert attendance" ON attendance FOR INSERT WITH CHECK (get_user_role() = 'faculty');
CREATE POLICY "Faculty: update attendance" ON attendance FOR UPDATE USING (get_user_role() = 'faculty');
CREATE POLICY "Faculty: read all attendance" ON attendance FOR SELECT USING (get_user_role() = 'faculty');
CREATE POLICY "Student: own attendance" ON attendance FOR SELECT USING (
  get_user_role() = 'student' AND student_id IN (SELECT id FROM students WHERE user_id = auth.uid() OR (user_id IS NULL AND email = get_user_email()))
);

-- ============================================================
-- RESULTS TABLE
-- ============================================================
CREATE POLICY "Admin: full access to results" ON results FOR ALL USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');
CREATE POLICY "Faculty: insert results" ON results FOR INSERT WITH CHECK (get_user_role() = 'faculty');
CREATE POLICY "Faculty: update results" ON results FOR UPDATE USING (get_user_role() = 'faculty');
CREATE POLICY "Faculty: read all results" ON results FOR SELECT USING (get_user_role() = 'faculty');
CREATE POLICY "Student: own results" ON results FOR SELECT USING (
  get_user_role() = 'student' AND student_id IN (SELECT id FROM students WHERE user_id = auth.uid() OR (user_id IS NULL AND email = get_user_email()))
);

-- ============================================================
-- FEES TABLE
-- ============================================================
CREATE POLICY "Admin: full access to fees" ON fees FOR ALL USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');
CREATE POLICY "Student: own fees" ON fees FOR SELECT USING (
  get_user_role() = 'student' AND student_id IN (SELECT id FROM students WHERE user_id = auth.uid() OR (user_id IS NULL AND email = get_user_email()))
);
