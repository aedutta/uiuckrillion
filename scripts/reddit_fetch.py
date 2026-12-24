"""Read-only r/UIUC research through Reddit's official Data API, for finding prompt ideas and missing answers.

Setup (once, done by a person, not by a script):
  1. Signed in to Reddit, open https://www.reddit.com/prefs/apps -> "create another app...".
     Type: script. Name: anything (e.g. cornillion-research). Redirect uri: http://localhost:8080 (unused).
     Reddit may ask you to accept its Data API terms or request access first.
  2. Put the two values in environment variables (never in the repo):
       PowerShell:  $env:REDDIT_CLIENT_ID = "the id under the app name"
                    $env:REDDIT_CLIENT_SECRET = "the secret"
     or a file scripts/.cache/reddit.env with lines REDDIT_CLIENT_ID=... and REDDIT_CLIENT_SECRET=...
     (scripts/.cache/ is git-ignored).

This uses app-only OAuth (client credentials): no Reddit password, read-only, public posts only.

Usage:
  python scripts/reddit_fetch.py search "best late night food" [--sub UIUC] [--limit 25] [--sort top] [--time all] [--comments 50]
  python scripts/reddit_fetch.py top [--sub UIUC] [--time all] [--limit 100]
Results go to scripts/.cache/reddit/<slug>.json: posts with title, score, url, text and their top comments.
"""
import argparse
import base64
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, '.cache')
OUT = os.path.join(CACHE, 'reddit')
UA = 'script:cornillion-campus-trivia-research:0.1'
PAUSE = 1.1  # stay well under the free tier's rate limit


def creds():
    cid, secret = os.environ.get('REDDIT_CLIENT_ID'), os.environ.get('REDDIT_CLIENT_SECRET')
    path = os.path.join(CACHE, 'reddit.env')
    if (not cid or not secret) and os.path.exists(path):
        for line in open(path, encoding='utf-8'):
            k, _, v = line.strip().partition('=')
            if k == 'REDDIT_CLIENT_ID':
                cid = cid or v.strip()
            if k == 'REDDIT_CLIENT_SECRET':
                secret = secret or v.strip()
    if not cid or not secret:
        sys.exit('Set REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET (see the top of this file).')
    return cid, secret


def token():
    cid, secret = creds()
    req = urllib.request.Request(
        'https://www.reddit.com/api/v1/access_token',
        data=urllib.parse.urlencode({'grant_type': 'client_credentials'}).encode(),
        headers={'User-Agent': UA, 'Authorization': 'Basic ' + base64.b64encode(f'{cid}:{secret}'.encode()).decode()},
    )
    with urllib.request.urlopen(req) as r:
        body = json.load(r)
    if 'access_token' not in body:
        sys.exit(f'No token from Reddit: {body}')
    return body['access_token']


def get(tok, path, **params):
    url = 'https://oauth.reddit.com' + path + '?' + urllib.parse.urlencode({**params, 'raw_json': 1})
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Authorization': 'Bearer ' + tok})
    time.sleep(PAUSE)
    with urllib.request.urlopen(req) as r:
        return json.load(r)


def comments(tok, post_id, n):
    data = get(tok, f'/comments/{post_id}', limit=n, depth=2, sort='top')
    out = []

    def walk(children, depth):
        for c in children:
            d = c.get('data', {})
            if c.get('kind') != 't1':
                continue
            out.append({'score': d.get('score'), 'depth': depth, 'body': d.get('body', '')})
            replies = d.get('replies')
            if replies and depth < 1:
                walk(replies['data']['children'], depth + 1)

    walk(data[1]['data']['children'], 0)
    return out[:n]


def post_row(d):
    return {'id': d['id'], 'title': d['title'], 'score': d['score'], 'num_comments': d['num_comments'],
            'created_utc': d['created_utc'], 'url': 'https://www.reddit.com' + d['permalink'], 'text': d.get('selftext', '')}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('mode', choices=['search', 'top'])
    ap.add_argument('query', nargs='?', default='')
    ap.add_argument('--sub', default='UIUC')
    ap.add_argument('--limit', type=int, default=25)
    ap.add_argument('--sort', default='top')
    ap.add_argument('--time', default='all')
    ap.add_argument('--comments', type=int, default=50, help='top comments to keep per post (0 = none)')
    a = ap.parse_args()
    tok = token()
    if a.mode == 'search':
        if not a.query:
            sys.exit('search needs a query')
        listing = get(tok, f'/r/{a.sub}/search', q=a.query, restrict_sr=1, sort=a.sort, t=a.time, limit=a.limit)
        slug = re.sub(r'[^a-z0-9]+', '-', a.query.lower()).strip('-')
    else:
        listing = get(tok, f'/r/{a.sub}/top', t=a.time, limit=a.limit)
        slug = f'top-{a.time}'
    posts = [post_row(c['data']) for c in listing['data']['children']]
    if a.comments:
        for p in posts:
            p['comments'] = comments(tok, p['id'], a.comments)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f'{a.sub.lower()}-{slug}.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump({'sub': a.sub, 'mode': a.mode, 'query': a.query, 'posts': posts}, f, indent=1, ensure_ascii=False)
    print(f'{len(posts)} posts -> {path}')


if __name__ == '__main__':
    main()
