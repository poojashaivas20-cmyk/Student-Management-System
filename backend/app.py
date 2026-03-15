import os
from dotenv import load_dotenv

# 1. Load environment variables FIRST before any local imports
load_dotenv()

from flask import Flask, request, jsonify, send_from_directory, g
from flask_cors import CORS
from supabase import create_client, Client

from config import ROLE_ADMIN, ROLE_FACULTY, ROLE_STUDENT
from middleware.auth import require_role, extract_user

app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": "*"}})

# Supabase configuration
url: str = os.environ.get("SUPABASE_URL")
key: str = os.environ.get("SUPABASE_KEY")

if not url or not key:
    print("Warning: SUPABASE_URL or SUPABASE_KEY not found in environment variables.")

supabase: Client = create_client(url, key) if url and key else None

def get_supabase_client():
    """Helper to get a supabase client with the user's JWT if available.
    This ensures RLS policies correctly identify the user.
    """
    if hasattr(g, 'auth_token') and g.auth_token:
        # Clone client with user auth
        return create_client(
            os.environ.get("SUPABASE_URL"),
            os.environ.get("SUPABASE_KEY")
        ).postgrest.auth(g.auth_token)
    return supabase

def get_current_student_id(db):
    """
    Helper to find the student ID for the currently logged-in student.
    Handles linking manually created student records to the authentication account.
    """
    user_id = getattr(g, 'user_id', None)
    user_email = getattr(g, 'user_email', None)

    if not user_id:
        return None

    # 1. Try to find by user_id link
    student = db.table('students').select('id').eq('user_id', user_id).execute()
    if student.data:
        return student.data[0]['id']

    # 2. Try to find by email fallback (manual link)
    if user_email:
        student = db.table('students').select('id, user_id').eq('email', user_email).execute()
        if student.data:
            sid = student.data[0]['id']
            # If found but not linked, link it now!
            # Use the global client (admin) for the update to bypass restrictive RLS
            if not student.data[0]['user_id']:
                supabase.table('students').update({'user_id': user_id}).eq('id', sid).execute()
            return sid
    
    return None

# ─────────────────────────────────────────
# System / Static routes
# ─────────────────────────────────────────
@app.route('/config')
def get_config():
    return jsonify({
        "url": os.environ.get("SUPABASE_URL"),
        "key": os.environ.get("SUPABASE_KEY")
    })

@app.route('/')
def home():
    return send_from_directory('../frontend', 'index.html')

@app.route('/<path:path>')
def serve_static(path):
    return send_from_directory('../frontend', path)

# ─────────────────────────────────────────
# Student routes
# ─────────────────────────────────────────
@app.route('/api/students', methods=['GET'])
@extract_user()
def get_students():
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500

    try:
        db = get_supabase_client()
        role = getattr(g, 'user_role', None)
        
        if role == ROLE_ADMIN or role == ROLE_FACULTY:
            # Admin and faculty can see all students
            response = db.table('students').select("*").execute()
        elif role == ROLE_STUDENT:
            # Use helper to handle email linking
            sid = get_current_student_id(db)
            if sid:
                response = db.table('students').select("*").eq('id', sid).execute()
            else:
                return jsonify([]), 200
        else:
            return jsonify({"error": "Unauthorized"}), 403

        return jsonify(response.data), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/students', methods=['POST'])
@require_role(ROLE_ADMIN)
def add_student():
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500

    data = request.json
    try:
        db = get_supabase_client()
        response = db.table('students').insert(data).execute()
        return jsonify(response.data[0] if response.data else response.error), 201
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/students/<student_id>', methods=['PUT'])
@require_role(ROLE_ADMIN)
def update_student(student_id):
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500

    data = request.json
    try:
        db = get_supabase_client()
        response = db.table('students').update(data).eq('id', student_id).execute()
        return jsonify(response.data[0] if response.data else response.error), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/students/<student_id>', methods=['DELETE'])
@require_role(ROLE_ADMIN)
def delete_student(student_id):
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500

    try:
        db = get_supabase_client()
        response = db.table('students').delete().eq('id', student_id).execute()
        return jsonify(response.data if response.data else response.error), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ─────────────────────────────────────────
# Faculty routes (Admin only for management)
# ─────────────────────────────────────────
@app.route('/api/faculty', methods=['GET'])
@require_role(ROLE_ADMIN, ROLE_FACULTY)
def get_faculty():
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    try:
        db = get_supabase_client()
        response = db.table('faculty').select("*").execute()
        return jsonify(response.data), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/faculty', methods=['POST'])
@require_role(ROLE_ADMIN)
def add_faculty():
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    data = request.json
    try:
        db = get_supabase_client()
        response = db.table('faculty').insert(data).execute()
        return jsonify(response.data[0] if response.data else response.error), 201
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/faculty/<faculty_id>', methods=['PUT'])
@require_role(ROLE_ADMIN)
def update_faculty(faculty_id):
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    data = request.json
    try:
        db = get_supabase_client()
        response = db.table('faculty').update(data).eq('id', faculty_id).execute()
        return jsonify(response.data[0] if response.data else response.error), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/faculty/<faculty_id>', methods=['DELETE'])
@require_role(ROLE_ADMIN)
def delete_faculty(faculty_id):
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    try:
        db = get_supabase_client()
        response = db.table('faculty').delete().eq('id', faculty_id).execute()
        return jsonify(response.data if response.data else response.error), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ─────────────────────────────────────────
# Attendance routes (Faculty can add, Student sees own)
# ─────────────────────────────────────────
@app.route('/api/attendance', methods=['GET'])
@extract_user()
def get_attendance():
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    try:
        db = get_supabase_client()
        role = getattr(g, 'user_role', None)
        user_id = getattr(g, 'user_id', None)

        if role in [ROLE_ADMIN, ROLE_FACULTY]:
            response = db.table('attendance').select("*").execute()
        elif role == ROLE_STUDENT:
            sid = get_current_student_id(db)
            if not sid: return jsonify([]), 200
            response = db.table('attendance').select("*").eq('student_id', sid).execute()
        else:
            return jsonify({"error": "Unauthorized"}), 403

        return jsonify(response.data), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/attendance', methods=['POST'])
@require_role(ROLE_ADMIN, ROLE_FACULTY)
def add_attendance():
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    data = request.json
    try:
        db = get_supabase_client()
        response = db.table('attendance').insert(data).execute()
        return jsonify(response.data[0] if response.data else response.error), 201
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ─────────────────────────────────────────
# Results routes
# ─────────────────────────────────────────
@app.route('/api/results', methods=['GET'])
@extract_user()
def get_results():
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    try:
        db = get_supabase_client()
        role = getattr(g, 'user_role', None)
        user_id = getattr(g, 'user_id', None)

        if role in [ROLE_ADMIN, ROLE_FACULTY]:
            response = db.table('results').select("*").execute()
        elif role == ROLE_STUDENT:
            sid = get_current_student_id(db)
            if not sid: return jsonify([]), 200
            response = db.table('results').select("*").eq('student_id', sid).execute()
        else:
            return jsonify({"error": "Unauthorized"}), 403

        return jsonify(response.data), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/results', methods=['POST'])
@require_role(ROLE_ADMIN, ROLE_FACULTY)
def add_result():
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    data = request.json
    try:
        db = get_supabase_client()
        response = db.table('results').insert(data).execute()
        return jsonify(response.data[0] if response.data else response.error), 201
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ─────────────────────────────────────────
# Fees routes (Admin only)
# ─────────────────────────────────────────
@app.route('/api/fees', methods=['GET'])
@extract_user()
def get_fees():
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    try:
        db = get_supabase_client()
        role = getattr(g, 'user_role', None)
        user_id = getattr(g, 'user_id', None)

        if role == ROLE_ADMIN:
            response = db.table('fees').select("*").execute()
        elif role == ROLE_STUDENT:
            sid = get_current_student_id(db)
            if not sid: return jsonify([]), 200
            response = db.table('fees').select("*").eq('student_id', sid).execute()
        else:
            return jsonify({"error": "Unauthorized"}), 403

        return jsonify(response.data), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/fees', methods=['POST'])
@require_role(ROLE_ADMIN)
def add_fee():
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    data = request.json
    try:
        db = get_supabase_client()
        response = db.table('fees').insert(data).execute()
        return jsonify(response.data[0] if response.data else response.error), 201
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ─────────────────────────────────────────
# Courses routes
# ─────────────────────────────────────────
@app.route('/api/courses', methods=['GET'])
@require_role(ROLE_ADMIN, ROLE_FACULTY, ROLE_STUDENT)
def get_courses():
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    try:
        db = get_supabase_client()
        response = db.table('courses').select("*").execute()
        return jsonify(response.data), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/courses', methods=['POST'])
@require_role(ROLE_ADMIN)
def add_course():
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    data = request.json
    try:
        db = get_supabase_client()
        response = db.table('courses').insert(data).execute()
        return jsonify(response.data[0] if response.data else response.error), 201
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/courses/<course_id>', methods=['PUT'])
@require_role(ROLE_ADMIN)
def update_course(course_id):
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    data = request.json
    try:
        db = get_supabase_client()
        response = db.table('courses').update(data).eq('id', course_id).execute()
        return jsonify(response.data[0] if response.data else response.error), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/courses/<course_id>', methods=['DELETE'])
@require_role(ROLE_ADMIN)
def delete_course(course_id):
    if not supabase:
        return jsonify({"error": "Supabase client not initialized"}), 500
    try:
        db = get_supabase_client()
        response = db.table('courses').delete().eq('id', course_id).execute()
        return jsonify(response.data if response.data else response.error), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


if __name__ == '__main__':
    app.run(debug=True, port=5000)
