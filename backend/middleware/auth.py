import os
import jwt
import base64
from functools import wraps
from flask import request, jsonify, g

# supabase infrastructure can use ES256 (asymmetric) or HS256 (symmetric)
# We fetch the JWKS URL for asymmetric keys
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip('/')
JWKS_URL = f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json"
ANON_KEY = os.environ.get("SUPABASE_KEY")

def get_user_from_token():
    """Decode the Supabase JWT from the Authorization header and return user info."""
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return None, "Missing or invalid Authorization header"

    token = auth_header.split(" ")[1]
    raw_secret = os.environ.get("SUPABASE_JWT_SECRET", "").strip()
    
    try:
        header = jwt.get_unverified_header(token)
        alg = header.get('alg', 'HS256')
    except Exception:
        return None, "Malformed token header"

    # CASE 1: Asymmetric ES256 (Modern Supabase setup)
    if alg == 'ES256':
        try:
            # We need to provide the anon key in headers for Supabase to allow JWKS access
            jwks_client = jwt.PyJWKClient(JWKS_URL, headers={"apikey": ANON_KEY})
            signing_key = jwks_client.get_signing_key_from_jwt(token)
            decoded = jwt.decode(
                token,
                signing_key.key,
                algorithms=["ES256"],
                options={"verify_aud": False}
            )
            return decoded, None
        except Exception as e:
            print(f"DEBUG: ES256 Decode Failed: {str(e)}")
            return None, f"Invalid ES256 token: {str(e)}"

    # CASE 2: Symmetric HS256 (Legacy / Custom setup)
    if not raw_secret or raw_secret == "your_jwt_secret_here":
        return None, "Server configuration error: SUPABASE_JWT_SECRET not set for HS256 token"

    secrets_to_try = [raw_secret]
    try:
        padded_secret = raw_secret
        missing_padding = len(padded_secret) % 4
        if missing_padding: padded_secret += '=' * (4 - missing_padding)
        decoded_bytes = base64.b64decode(padded_secret)
        if decoded_bytes not in secrets_to_try: secrets_to_try.append(decoded_bytes)
    except Exception: pass

    last_err = ""
    for secret in secrets_to_try:
        try:
            decoded = jwt.decode(
                token,
                secret,
                algorithms=["HS256", "HS384", "HS512"],
                options={"verify_aud": False}
            )
            return decoded, None
        except Exception as e:
            last_err = str(e)
            continue

    print(f"DEBUG: HS256 Decode Failed. Msg: {last_err}")
    return None, f"Invalid HS256 token: {last_err}"





def require_role(*allowed_roles):

    """Decorator to protect routes based on the user's role extracted from the JWT."""
    def decorator(f):
        @wraps(f)
        def decorated_function(*args, **kwargs):
            decoded, error = get_user_from_token()
            if error:
                return jsonify({"error": error}), 401

            # Store on Flask's g object for use in route handlers
            auth_header = request.headers.get("Authorization", "")
            g.auth_token = auth_header.split(" ")[1] if " " in auth_header else None
            
            # Supabase stores custom claims in app_metadata
            user_role = (
                decoded.get("app_metadata", {}).get("role") or
                decoded.get("user_metadata", {}).get("role") or
                "student"
            )

            if user_role not in allowed_roles:
                return jsonify({"error": f"Forbidden. Required role: {list(allowed_roles)}, your role: {user_role}"}), 403

            # Store on Flask's g object for use in route handlers
            g.user_id = decoded.get("sub")
            g.user_email = decoded.get("email")
            g.user_role = user_role
            g.auth_token = request.headers.get("Authorization", "").split(" ")[1] if " " in request.headers.get("Authorization", "") else None
            return f(*args, **kwargs)
        return decorated_function
    return decorator


def extract_user():
    """Decorator to attach user info to g without blocking the request."""
    def decorator(f):
        @wraps(f)
        def decorated_function(*args, **kwargs):
            decoded, _ = get_user_from_token()
            if decoded:
                g.user_id = decoded.get("sub")
                g.user_email = decoded.get("email")
                g.user_role = (
                    decoded.get("app_metadata", {}).get("role") or
                    decoded.get("user_metadata", {}).get("role") or
                    "student"
                )
                g.auth_token = request.headers.get("Authorization", "").split(" ")[1] if " " in request.headers.get("Authorization", "") else None
            else:
                g.user_id = None
                g.user_email = None
                g.user_role = None
                g.auth_token = None
            return f(*args, **kwargs)
        return decorated_function
    return decorator
