# Servidor local de desarrollo: como «python -m http.server 8765», pero sin caché,
# para que el navegador recargue siempre los módulos ES tras un cambio.
#   python servidor.py [puerto]
import sys
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path


class SinCache(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


puerto = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
raiz = Path(__file__).resolve().parent
print(f'Simulador en http://localhost:{puerto}/ (sin caché)')
ThreadingHTTPServer(('', puerto), partial(SinCache, directory=str(raiz))).serve_forever()
