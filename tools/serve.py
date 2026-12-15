"""Preview the built site locally with clean addresses (/rocket -> rocket.html),
the same way GitHub Pages serves it.

Usage (Windows):  py tools\\serve.py      then open http://localhost:8000
Usage (Linux):    python3 tools/serve.py
"""
import http.server
import os
import socketserver
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / "docs"
PORT = 8000


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DOCS), **kwargs)

    def send_head(self):
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        local = DOCS / path.lstrip("/")
        if path != "/" and not path.endswith("/") and not local.exists() and local.with_suffix(".html").exists():
            self.path = path + ".html" + self.path[len(path):]
        elif not local.exists() and not (path == "/" or path.endswith("/")):
            self.path = "/404.html"
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


os.chdir(DOCS)
with socketserver.ThreadingTCPServer(("", PORT), Handler) as server:
    print(f"Serving {DOCS} at http://localhost:{PORT}  (Ctrl+C to stop)")
    server.serve_forever()
