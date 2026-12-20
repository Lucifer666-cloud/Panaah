"""Loopback-only, coordinator-gated exercise HTTP server. EXERCISE ONLY.

Run from repository root: python backend/local_v2.py
No public deployment, actual dispatch, or production authentication.
"""
import argparse
import hmac
import json
import re
import secrets
import socket
import tempfile
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from api_v2 import CORS_HEADERS, MAX_BODY, ROUTES, InvalidInput, decode_json, dispatch, error
from storage import StoredSession

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_ORIGIN = "http://localhost:5173"
# Transport cleanup only. The accepted JSON body limit remains MAX_BODY.
REJECT_DRAIN_LIMIT = 8192
REJECT_DRAIN_SECONDS = 0.5


def read_baseline():
    # Intentionally bypass app.seed(): TABLE/SEED can never cause AWS calls.
    return json.loads((ROOT / "frontend/public/scenario.json").read_text(encoding="utf-8"))


def validate_origin(origin):
    match = re.fullmatch(r"http://(?:localhost|127\.0\.0\.1):([0-9]{1,5})", origin)
    if not match or not 1 <= int(match.group(1)) <= 65535:
        raise ValueError("Select one exact local HTTP frontend origin")


class LocalExerciseServer(ThreadingHTTPServer):
    # Wait for active handlers to release their sockets and SQLite files
    # before server_close() returns (notably on Windows).
    daemon_threads = False
    block_on_close = True

    def __init__(self, store, baseline, token, port=8001, origin=DEFAULT_ORIGIN):
        validate_origin(origin)
        if not re.fullmatch(r"[A-Za-z0-9_-]{43,}", token):
            raise ValueError("Expected a high-entropy local capability")
        self.store = store
        self.road_ids = frozenset(f"{a}-{b}" for a, b, _ in baseline["edges"])
        self.token = token.encode("ascii")
        self.origin = origin
        # Never expose the operator API on a LAN or public interface.
        super().__init__(("127.0.0.1", port), LocalV2)


    def handle_error(self, request, client_address):
        # A dropped or malformed connection must not emit a raw traceback.
        pass


class LocalV2(BaseHTTPRequestHandler):
    # HTTP/1.0 closes each connection, including rejected/partially read bodies.
    protocol_version = "HTTP/1.0"
    server_version = "PanaahExercise"
    sys_version = ""

    def setup(self):
        self.request.settimeout(5)
        super().setup()

    def log_message(self, *args):
        # Never emit request lines, headers, bodies, identifiers or tokens.
        pass

    def _single(self, name):
        values = self.headers.get_all(name, [])
        if len(values) > 1:
            raise InvalidInput("Duplicate header")
        return values[0] if values else None

    def _origin_allowed(self):
        origins = self.headers.get_all("Origin", [])
        return not origins or origins == [self.server.origin]

    def _host_allowed(self):
        hosts = self.headers.get_all("Host", [])
        port = self.server.server_address[1]
        return hosts in ([f"127.0.0.1:{port}"], [f"localhost:{port}"])

    def _authorized(self):
        values = self.headers.get_all("Authorization", [])
        if len(values) != 1:
            return False
        scheme, sep, capability = values[0].partition(" ")
        return (scheme.lower() == "bearer" and bool(sep)
                and hmac.compare_digest(capability.encode("utf-8"), self.server.token))

    def _reply(self, status, result=None, allow=None):
        self.close_connection = True
        data = b"" if result is None else json.dumps(
            result, ensure_ascii=True, allow_nan=False, separators=(",", ":")
        ).encode("utf-8")
        self.send_response(status)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Vary", "Origin")
        self.send_header("Connection", "close")
        self.send_header("X-Content-Type-Options", "nosniff")
        if self.headers.get_all("Origin", []) == [self.server.origin]:
            self.send_header("Access-Control-Allow-Origin", self.server.origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", ", ".join(CORS_HEADERS))
        if allow:
            self.send_header("Allow", allow)
        if status == 401:
            self.send_header("WWW-Authenticate", "Bearer")
        if status != 204:
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if data and self.command != "HEAD":
            self.wfile.write(data)

    def _fail(self, status, allow=None):
        self._reply(status, error(status), allow)
        # On Windows, closing a TCP socket with unread request bytes can
        # abort the connection before the client receives our JSON error.
        # Send the response and FIN first, then discard remaining input
        # without decoding it, dispatching it, or trusting body framing.
        # Both byte count and elapsed time are bounded; HTTP stays closed.
        try:
            self.wfile.flush()
            self.connection.shutdown(socket.SHUT_WR)
            deadline = time.monotonic() + REJECT_DRAIN_SECONDS
            remaining = REJECT_DRAIN_LIMIT
            while remaining:
                timeout = deadline - time.monotonic()
                if timeout <= 0:
                    break
                self.connection.settimeout(timeout)
                chunk = self.rfile.read1(min(remaining, 4096))
                if not chunk:
                    break
                remaining -= len(chunk)
        except (OSError, ValueError):
            # A peer may already have closed or aborted; no second response.
            pass

    def _body(self, required):
        if self.headers.get_all("Transfer-Encoding", []):
            raise InvalidInput("Transfer encoding unsupported")
        encoding = self._single("Content-Encoding")
        if encoding not in (None, "identity"):
            raise InvalidInput("Content encoding unsupported")
        raw_length = self._single("Content-Length")
        if raw_length is None:
            length = 0
        elif not re.fullmatch(r"[0-9]{1,10}", raw_length):
            raise InvalidInput("Invalid length")
        else:
            length = int(raw_length)
        if not required:
            if length != 0:
                raise InvalidInput("No body allowed")
            return None
        if not 0 < length <= MAX_BODY:
            raise InvalidInput("Invalid body size")
        content_type = self._single("Content-Type")
        if (content_type is None or self.headers.get_content_type() != "application/json"
                or self.headers.get_content_charset() not in (None, "utf-8")):
            raise InvalidInput("Expected UTF-8 application/json")
        try:
            raw = self.rfile.read(length)
        except (TimeoutError, OSError) as exc:
            raise InvalidInput("Incomplete request") from exc
        if len(raw) != length:
            raise InvalidInput("Incomplete request")
        return decode_json(raw)

    def _preflight(self, path):
        if self.headers.get_all("Origin", []) != [self.server.origin]:
            return self._fail(403)
        if path not in ROUTES:
            return self._fail(404)
        requested = self._single("Access-Control-Request-Method")
        if requested != ROUTES[path]:
            return self._fail(405, ROUTES[path] + ", OPTIONS")
        headers = self._single("Access-Control-Request-Headers") or ""
        allowed = {name.lower() for name in CORS_HEADERS}
        if any(name.strip().lower() not in allowed
               for name in headers.split(",") if name.strip()):
            return self._fail(403)
        self._body(required=False)
        self._reply(204)

    def _run(self):
        try:
            if not self._origin_allowed() or not self._host_allowed():
                return self._fail(403)
            preflight = (self.command == "OPTIONS" and
                         self.headers.get("Access-Control-Request-Method") is not None)
            if not preflight and not self._authorized():
                return self._fail(401)
            if "?" in self.path or "#" in self.path:
                return self._fail(400)
            path = self.path
            if preflight:
                return self._preflight(path)
            if path not in ROUTES:
                return self._fail(404)
            if self.command != ROUTES[path]:
                return self._fail(405, ROUTES[path] + ", OPTIONS")
            body = self._body(required=self.command == "POST")
        except InvalidInput:
            return self._fail(400)
        status, result = dispatch(self.server.store, path, body, self.server.road_ids)
        self._reply(status, result)

    do_GET = do_POST = do_OPTIONS = do_HEAD = do_PUT = do_PATCH = do_DELETE = do_TRACE = do_CONNECT = _run

    def send_error(self, code, message=None, explain=None):
        # BaseHTTPRequestHandler sends errors for malformed HTTP and unknown
        # verbs. Never echo its raw request text or headers. Routing of valid
        # HTTP messages is handled above, including the auth gate.
        if not hasattr(self, "headers"):
            from email.message import Message
            self.headers = Message()
        if code == 501 and self.command:
            return self._run()
        self._fail(400)


def main():
    parser = argparse.ArgumentParser(description="EXERCISE ONLY local v2 API")
    parser.add_argument("--db", type=Path, default=ROOT / "build/exercise-v2/session.sqlite3")
    parser.add_argument("--port", type=int, default=8001)
    parser.add_argument("--origin", default=DEFAULT_ORIGIN)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("Choose a local port from 1 to 65535")
    token_dir = ROOT / "build/exercise-v2"
    token_file = None
    try:
        validate_origin(args.origin)
        args.db.parent.mkdir(parents=True, exist_ok=True)
        token_dir.mkdir(parents=True, exist_ok=True)
        baseline = read_baseline()
        store = StoredSession(args.db, baseline)
        token = secrets.token_urlsafe(32)
        with LocalExerciseServer(store, baseline, token, args.port, args.origin) as server:
            # mkstemp uses restrictive permissions where the OS supports them;
            # on Windows local file access also depends on the inherited ACL.
            with tempfile.NamedTemporaryFile(mode="w", encoding="ascii", newline="\n",
                                             dir=token_dir, prefix="operator-",
                                             suffix=".local", delete=False) as file:
                token_file = Path(file.name)
                file.write(token + "\n")
            print("EXERCISE ONLY — local coordinator API v2", flush=True)
            print(f"API: http://127.0.0.1:{args.port}", flush=True)
            print(f"Frontend origin: {args.origin}", flush=True)
            print(f"Database: {store.path}", flush=True)
            print(f"Operator token file (do not share contents): {token_file}", flush=True)
            print("Ctrl+C stops the server. No AWS services are called.", flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        print("\nExercise API stopped.", flush=True)
    except Exception:
        # Safe diagnostic; no exception arguments, credentials or SQL.
        print("Cannot start exercise API. Check local port, database and origin.", flush=True)
        return 1
    finally:
        if token_file is not None:
            try:
                token_file.unlink(missing_ok=True)
            except OSError:
                print("Remove the stale local token file after shutdown.", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
