#!/usr/bin/env python3
"""One-time Spotify connect for the portfolio's now-playing function.

Asks for your Spotify app's Client ID and Secret, opens Spotify's login page,
catches the redirect on http://127.0.0.1:8888/callback, and stores the three
secrets straight into Supabase. Nothing is printed or written to the repo.

Run:  python3 scripts/spotify_connect.py
"""
import base64, getpass, http.server, json, os, secrets, subprocess, tempfile, urllib.parse, urllib.request, webbrowser

PROJECT_REF = 'calzhhohetkgoiqfdvjb'
REDIRECT = 'http://127.0.0.1:8888/callback'
SCOPES = 'user-read-currently-playing user-read-recently-played user-top-read'

client_id = input('Spotify Client ID: ').strip()
client_secret = getpass.getpass('Spotify Client Secret (hidden): ').strip()
state = secrets.token_urlsafe(16)
result = {}

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        if q.get('state', [''])[0] == state and 'code' in q:
            result['code'] = q['code'][0]
            msg = 'Connected. You can close this tab.'
        else:
            result['error'] = q.get('error', ['bad state'])[0]
            msg = 'Something went wrong: ' + result['error']
        self.send_response(200); self.send_header('Content-Type', 'text/plain'); self.end_headers()
        self.wfile.write(msg.encode())
    def log_message(self, *a): pass

auth_url = 'https://accounts.spotify.com/authorize?' + urllib.parse.urlencode({
    'client_id': client_id, 'response_type': 'code', 'redirect_uri': REDIRECT, 'scope': SCOPES, 'state': state,
})
server = http.server.HTTPServer(('127.0.0.1', 8888), Handler)
print('Opening Spotify login in your browser...')
webbrowser.open(auth_url)
while not result:
    server.handle_request()
if 'code' not in result:
    raise SystemExit('Spotify login failed: ' + result['error'])

req = urllib.request.Request('https://accounts.spotify.com/api/token', data=urllib.parse.urlencode({
    'grant_type': 'authorization_code', 'code': result['code'], 'redirect_uri': REDIRECT,
}).encode(), headers={'Authorization': 'Basic ' + base64.b64encode(f'{client_id}:{client_secret}'.encode()).decode()})
refresh = json.load(urllib.request.urlopen(req))['refresh_token']

fd, path = tempfile.mkstemp(suffix='.env')
try:
    with os.fdopen(fd, 'w') as f:
        f.write(f'SPOTIFY_CLIENT_ID={client_id}\nSPOTIFY_CLIENT_SECRET={client_secret}\nSPOTIFY_REFRESH_TOKEN={refresh}\n')
    subprocess.run(['supabase', 'secrets', 'set', '--env-file', path, '--project-ref', PROJECT_REF], check=True)
finally:
    os.remove(path)
print('Done: Spotify secrets saved to Supabase.')
