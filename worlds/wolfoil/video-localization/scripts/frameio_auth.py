#!/usr/bin/env python3
r"""Adobe IMS OAuth for the Frame.io V4 API -- get a token, keep it fresh.

V4 dropped developer tokens, so every request needs an IMS access token that
expires in about a day.  This does the authorization-code dance once, stores
the refresh token, and hands out a live access token thereafter, so the upload
script never has to think about it.

No Flask, no SDK: a one-shot handler on localhost is enough for a login that
happens once a fortnight.

SETUP (once, in the Adobe Developer Console at developer.adobe.com/console):
  1. Create a Project, "Add API", choose "Frame.io API".
  2. Credential type "OAuth Web App".
  3. Put https in BOTH redirect fields:

         Default redirect URI    https://localhost:8737/callback
         Redirect URI pattern    https://localhost:8737/.*

     The console says it also accepts `http://localhost` and `http://127.0.0.1`,
     but it means those literal strings: it rejects `http://localhost:8737/.*`
     (a port follows the host) and `http://127\.0\.0\.1:8737/.*` (the regex
     escaping the field's own hint demands stops the string starting with the
     literal `http://127.0.0.1` it is looking for).  Both were tried.  `https`
     is the one prefix that passes unconditionally, so the callback below
     serves TLS with a self-signed certificate -- generated on first run into
     ~/.frameio_cert, never checked in.  The browser will warn once about that
     certificate; accepting it is safe, the server is this script on your own
     machine and it lives for one request.
  4. Copy the Client ID and Client Secret into the environment:

        setx FRAMEIO_CLIENT_ID     <id>
        setx FRAMEIO_CLIENT_SECRET <secret>

     (a new shell picks them up; they are never printed or logged here)

THEN:
    python scripts/frameio_auth.py            # opens the browser, stores tokens
    python scripts/frameio_auth.py --check    # is the stored token still good?

Other scripts call `access_token()`.
"""
import http.server
import json
import os
import secrets
import ssl
import stat
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import webbrowser

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STORE = os.path.join(os.path.expanduser("~"), ".frameio_tokens.json")
IMS = "https://ims-na1.adobelogin.com/ims"
PORT = 8737
# Overridable, because the exact string has to match whatever the Adobe
# console accepted -- 127.0.0.1 instead of localhost, or another port.
REDIRECT = os.environ.get("FRAMEIO_REDIRECT",
                          "https://localhost:%d/callback" % PORT)
CERTDIR = os.path.join(os.path.expanduser("~"), ".frameio_cert")
SCOPES = "openid email profile offline_access additional_info.roles"


CLIENT = os.path.join(os.path.expanduser("~"), ".frameio_client.json")


def _creds():
    """Client id and secret, from the environment or ~/.frameio_client.json.

    The file exists so the secret never has to travel on a command line, where
    it would land in shell history and in every process listing.
    """
    cid = os.environ.get("FRAMEIO_CLIENT_ID", "").strip()
    sec = os.environ.get("FRAMEIO_CLIENT_SECRET", "").strip()
    if (not cid or not sec) and os.path.exists(CLIENT):
        try:
            doc = json.load(open(CLIENT, encoding="utf-8"))
            cid = cid or doc.get("client_id", "").strip()
            sec = sec or doc.get("client_secret", "").strip()
        except ValueError:
            pass
    if not cid or not sec:
        sys.exit("no client credentials: set FRAMEIO_CLIENT_ID and "
                 "FRAMEIO_CLIENT_SECRET, or write %s "
                 "(see the setup notes at the top of this file)" % CLIENT)
    return cid, sec


def client_id():
    """Just the id.  Adobe's gateway wants it as x-api-key on every call,
    alongside the bearer token; without it the answer is a bare 403."""
    return _creds()[0]


def _post(path, fields):
    data = urllib.parse.urlencode(fields).encode()
    req = urllib.request.Request(IMS + path, data=data, method="POST")
    req.add_header("Content-Type", "application/x-www-form-urlencoded")
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


def _save(tok):
    tok["obtained_at"] = int(time.time())
    with open(STORE, "w", encoding="utf-8") as fh:
        json.dump(tok, fh)
    # the refresh token is a long-lived credential; keep it to this user
    try:
        os.chmod(STORE, stat.S_IRUSR | stat.S_IWUSR)
    except OSError:
        pass


def _load():
    if not os.path.exists(STORE):
        return None
    try:
        return json.load(open(STORE, encoding="utf-8"))
    except ValueError:
        return None


def _cert():
    """A self-signed localhost certificate, made once and reused.

    Only needed because Adobe will not register an http redirect URI that
    carries a port.  openssl ships with Git for Windows, which is already a
    dependency of this workspace.
    """
    crt = os.path.join(CERTDIR, "cert.pem")
    key = os.path.join(CERTDIR, "key.pem")
    if os.path.exists(crt) and os.path.exists(key):
        return crt, key
    os.makedirs(CERTDIR, exist_ok=True)
    rc = subprocess.call([
        "openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
        "-keyout", key, "-out", crt, "-days", "3650",
        "-subj", "/CN=localhost",
        "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if rc or not os.path.exists(crt):
        sys.exit("could not generate a certificate with openssl (rc=%s). "
                 "Install openssl, or register an https redirect you can "
                 "serve yourself and set FRAMEIO_REDIRECT." % rc)
    try:
        os.chmod(key, stat.S_IRUSR | stat.S_IWUSR)
    except OSError:
        pass
    return crt, key


class _Callback(http.server.BaseHTTPRequestHandler):
    code = None
    state = None

    def do_GET(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        _Callback.code = (q.get("code") or [None])[0]
        _Callback.state = (q.get("state") or [None])[0]
        body = ("Frame.io authorised - you can close this tab."
                if _Callback.code else
                "No code returned: " + self.path)
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.end_headers()
        self.wfile.write(body.encode())

    def log_message(self, *a):            # keep the console clean
        pass


def login():
    cid, sec = _creds()
    state = secrets.token_urlsafe(24)
    url = IMS + "/authorize/v2?" + urllib.parse.urlencode({
        "client_id": cid, "redirect_uri": REDIRECT, "scope": SCOPES,
        "response_type": "code", "state": state,
    })
    print("Opening the Adobe sign-in page. If it does not open, visit:\n\n%s\n" % url)
    webbrowser.open(url)
    host = "127.0.0.1" if "127.0.0.1" in REDIRECT else "localhost"
    srv = http.server.HTTPServer((host, PORT), _Callback)
    if REDIRECT.startswith("https:"):
        crt, key = _cert()
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(crt, key)
        srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
    srv.timeout = 5
    # the browser also asks for /favicon.ico, so serve requests until the real
    # callback lands or the user gives up -- never spin forever
    deadline = time.time() + 300
    while _Callback.code is None and _Callback.state is None:
        if time.time() > deadline:
            srv.server_close()
            sys.exit("timed out waiting for the Adobe redirect")
        srv.handle_request()
    srv.server_close()
    if not _Callback.code:
        sys.exit("no authorization code came back")
    if _Callback.state != state:
        sys.exit("state mismatch - aborting rather than trusting the response")
    tok = _post("/token/v3", {"grant_type": "authorization_code",
                              "client_id": cid, "client_secret": sec,
                              "code": _Callback.code})
    _save(tok)
    print("signed in; token stored in %s" % STORE)
    return tok


def access_token(interactive=True):
    """A live access token, refreshing or re-authorising as needed."""
    env = os.environ.get("FRAMEIO_TOKEN", "").strip()
    if env:
        return env                        # a token pasted in by hand wins
    tok = _load()
    if tok:
        age = time.time() - tok.get("obtained_at", 0)
        if age < tok.get("expires_in", 86400) - 300:
            return tok["access_token"]
        if tok.get("refresh_token"):
            cid, sec = _creds()
            try:
                new = _post("/token/v3", {"grant_type": "refresh_token",
                                          "client_id": cid, "client_secret": sec,
                                          "refresh_token": tok["refresh_token"]})
                new.setdefault("refresh_token", tok["refresh_token"])
                _save(new)
                return new["access_token"]
            except Exception as e:
                print("refresh failed (%s); signing in again" % e)
    if not interactive:
        raise RuntimeError("no usable token; run scripts/frameio_auth.py")
    return login()["access_token"]


if __name__ == "__main__":
    if "--check" in sys.argv:
        t = _load()
        if not t:
            sys.exit("no stored token")
        left = t.get("expires_in", 0) - (time.time() - t.get("obtained_at", 0))
        print("stored token, %s; refresh token %s"
              % ("valid for %.1f h" % (left / 3600) if left > 0 else "EXPIRED",
                 "present" if t.get("refresh_token") else "ABSENT"))
    else:
        access_token()
