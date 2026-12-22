"""Local dev server: like `python -m http.server`, but tells the browser to re-check every file,
so edits show up on a normal reload (matches the no-cache rule in _headers on Cloudflare).

Usage (from the repo root): python scripts/serve.py [port]
"""
import http.server
import sys
from functools import partial
from pathlib import Path


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    root = Path(__file__).resolve().parent.parent
    handler = partial(NoCache, directory=str(root))
    print(f"Serving {root} at http://127.0.0.1:{port}/")
    http.server.ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()
