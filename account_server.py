"""Run behind HTTPS in production. Set ACCOUNT_DB outside the published directory."""
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from datetime import timedelta
from pathlib import Path
from urllib.parse import parse_qsl, urlencode
from base64 import urlsafe_b64encode

import requests
from flask import Flask, abort, g, jsonify, redirect, request, send_from_directory, session
from werkzeug.security import generate_password_hash, check_password_hash

ROOT = Path(__file__).resolve().parent
app = Flask(__name__, static_folder=None)
app.config.update(SECRET_KEY=os.environ['SESSION_SECRET'], SESSION_COOKIE_HTTPONLY=True,
                  SESSION_COOKIE_SAMESITE='Lax', SESSION_COOKIE_SECURE=os.getenv('LOCAL_HTTP') != '1',
                  MAX_CONTENT_LENGTH=16384, PERMANENT_SESSION_LIFETIME=timedelta(days=7))
DB = os.environ['ACCOUNT_DB']
SHELL = {'index.html','login.html','school.html','forum.html','app.js','spg-logo.js','login.js','styles.css'}
DUMMY = generate_password_hash(secrets.token_hex(24))


def db():
    if 'conn' not in g:
        g.conn = sqlite3.connect(DB)
        g.conn.row_factory = sqlite3.Row
    return g.conn


with sqlite3.connect(DB) as connection:
    connection.executescript("""
    CREATE TABLE IF NOT EXISTS clubs(id INTEGER PRIMARY KEY, method TEXT, login TEXT,
        name TEXT NOT NULL, password TEXT, UNIQUE(method, login));
    CREATE TABLE IF NOT EXISTS attempts(ip TEXT PRIMARY KEY, window INTEGER, count INTEGER);
    CREATE TABLE IF NOT EXISTS launches(signature TEXT PRIMARY KEY, expires INTEGER);
    """)


@app.teardown_appcontext
def close(_):
    if 'conn' in g:
        g.conn.close()


@app.before_request
def limit():
    if request.method != 'POST':
        return
    if not request.is_json or request.headers.get('Sec-Fetch-Site') == 'cross-site':
        abort(403)
    now = int(time.time())
    with db() as c:
        c.execute('DELETE FROM attempts WHERE window < ?', (now-600,))
        c.execute('INSERT INTO attempts VALUES(?,?,1) ON CONFLICT(ip) DO UPDATE SET count=count+1',
                  (request.remote_addr, now))
        count = c.execute('SELECT count FROM attempts WHERE ip=?',(request.remote_addr,)).fetchone()[0]
    if count > 40:
        return jsonify(error='Слишком много попыток. Попробуйте через 10 минут.'), 429


@app.after_request
def no_cache(response):
    if request.path.startswith('/api/'):
        response.headers['Cache-Control'] = 'no-store'
    return response


@app.get('/')
@app.get('/<path:file>')
def site(file='index.html'):
    if file not in SHELL and not re.fullmatch(r'media/[a-z]+\.(jpg|webm)', file):
        abort(404)
    return send_from_directory(ROOT, file)


def normalize(method, value):
    if method == 'phone':
        digits = re.sub(r'[ ()+\-]', '', value)
        if re.fullmatch(r'[78][0-9]{10}',digits):
            return '+7' + digits[1:]
    if method == 'email' and re.fullmatch(r'[^@\s]+@(mail\.ru|inbox\.ru|list\.ru|bk\.ru|internet\.ru|yandex\.(ru|com)|ya\.ru)',value,re.I):
        return value.lower()
    if method == 'inn' and re.fullmatch(r'[0-9]{10}|[0-9]{12}',value) and len(set(value)) > 1:
        weights = [[2,4,10,3,5,9,4,6,8]] if len(value)==10 else [
            [7,2,4,10,3,5,9,4,6,8], [3,7,2,4,10,3,5,9,4,6,8]]
        if all(sum(w*int(d) for w,d in zip(row,value)) % 11 % 10 == int(value[len(row)]) for row in weights):
            return value
    return None


def signed_in(row):
    session.clear()
    session.permanent = True
    session['club'] = row['id']
    return jsonify(name=row['name'])


@app.get('/api/me')
def me():
    row = db().execute('SELECT name FROM clubs WHERE id=?',(session.get('club'),)).fetchone()
    return jsonify(dict(row) if row else None)


@app.post('/api/logout')
def logout():
    session.clear()
    return jsonify(ok=True)


@app.post('/api/register')
@app.post('/api/login')
def credentials():
    data = request.get_json()
    if not isinstance(data,dict) or not all(isinstance(data.get(k),str) for k in ('identity','method','password')):
        abort(400)
    method, password = data['method'], data['password']
    login = normalize(method,data['identity'].strip())
    if not login or len(password)>128:
        return jsonify(error='Проверьте номер, ИНН или адрес почты.'),400
    if request.path.endswith('/register'):
        name = data.get('name')
        if not isinstance(name,str) or not 1<=len(name.strip())<=100 or len(password)<12:
            return jsonify(error='Введите название клуба и пароль от 12 символов.'),400
        try:
            with db() as c:
                c.execute('INSERT INTO clubs(method,login,name,password) VALUES(?,?,?,?)',
                          (method,login,name.strip(),generate_password_hash(password)))
        except sqlite3.IntegrityError:
            return jsonify(error='Не удалось создать профиль с такими данными.'),409
    row = db().execute('SELECT * FROM clubs WHERE method=? AND login=?',(method,login)).fetchone()
    if not check_password_hash(row['password'] if row else DUMMY,password) or not row:
        return jsonify(error='Проверьте данные для входа.'),401
    return signed_in(row)


def external(method, identifier, name):
    with db() as c:
        c.execute('INSERT OR IGNORE INTO clubs(method,login,name) VALUES(?,?,?)',(method,identifier,name))
        row = c.execute('SELECT * FROM clubs WHERE method=? AND login=?',(method,identifier)).fetchone()
    return signed_in(row)


@app.get('/api/providers')
def providers():
    return jsonify(vk=bool(os.getenv('VK_CLIENT_ID') and os.getenv('VK_REDIRECT_URI')),
                   max_url=os.getenv('MAX_APP_URL') if os.getenv('MAX_BOT_TOKEN') else None)


@app.get('/api/vk')
def vk():
    if not (os.getenv('VK_CLIENT_ID') and os.getenv('VK_REDIRECT_URI')):
        abort(503)
    verifier = secrets.token_urlsafe(48)
    state = secrets.token_urlsafe(32)
    session['vk'] = [state,verifier,int(time.time())]
    challenge = urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
    return redirect('https://id.vk.com/authorize?' + urlencode(dict(response_type='code',
        client_id=os.environ['VK_CLIENT_ID'],redirect_uri=os.environ['VK_REDIRECT_URI'],
        state=state,code_challenge=challenge,code_challenge_method='S256')))


@app.get('/api/vk/callback')
def vk_callback():
    flow = session.pop('vk',None)
    if not flow or not hmac.compare_digest(flow[0],request.args.get('state','')) or time.time()-flow[2]>600:
        abort(403)
    try:
        token = requests.post('https://id.vk.com/oauth2/auth', data=dict(grant_type='authorization_code',
            client_id=os.environ['VK_CLIENT_ID'],redirect_uri=os.environ['VK_REDIRECT_URI'],
            code_verifier=flow[1],code=request.args['code'],device_id=request.args['device_id'],
            state=flow[0]),timeout=10).json()
        uid = str(token['user_id'])
        if not uid.isdecimal() or not token.get('access_token'):
            abort(403)
    except (requests.RequestException,KeyError,ValueError):
        abort(403)
    external('vk',uid,'Клуб VK')
    return redirect('/login.html')


@app.post('/api/max')
def max_login():
    token = os.getenv('MAX_BOT_TOKEN')
    if not token:
        abort(503)
    try:
        fields = dict(parse_qsl(request.json['initData'],strict_parsing=True))
        signature = fields.pop('hash')
        payload = '\n'.join(f'{k}={v}' for k,v in sorted(fields.items()))
        key = hmac.digest(b'WebAppData',token.encode(),'sha256')
        if not hmac.compare_digest(hmac.digest(key,payload.encode(),'sha256').hex(),signature):
            abort(403)
        if not 0 <= time.time()-int(fields['auth_date']) <= 300:
            abort(403)
        uid = str(json.loads(fields['user'])['id'])
        with db() as c:
            c.execute('DELETE FROM launches WHERE expires<?',(time.time(),))
            c.execute('INSERT INTO launches VALUES(?,?)',(signature,int(time.time())+300))
    except (KeyError,ValueError,TypeError,sqlite3.IntegrityError):
        abort(403)
    return external('max',uid,'Клуб MAX')
