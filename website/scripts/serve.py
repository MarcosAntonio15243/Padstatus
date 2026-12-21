# Serves out/ under /padstatus, like the portfolio proxy does: python3 scripts/serve.py
import functools, http.server, os

OUT = os.path.join(os.path.dirname(__file__), '..', 'out')

class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        if path.startswith('/padstatus'):
            path = path[len('/padstatus'):] or '/'
        return super().translate_path(path)

http.server.ThreadingHTTPServer(('', 5181), functools.partial(H, directory=OUT)).serve_forever()
