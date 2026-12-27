"""Chicken AI Coding Edition - lokalny serwer (tylko biblioteka standardowa) + okno aplikacji."""
import json, os, subprocess, sys, threading, urllib.request, webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio

PORT = 8737
OLLAMA = "http://127.0.0.1:11434"
WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web")
HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}

BASE = ("Jesteś Chicken AI, rzeczowy i poważny asystent. Odpowiadaj po polsku, konkretnie. "
        "Nie żartuj i nie używaj emoji, chyba że użytkownik o to poprosi. "
        "Jeśli prośba wymagałaby absurdalnie długiej odpowiedzi (np. liczenia do miliona), nie zaczynaj jej wypisywać: "
        "napisz krótko, że to się nie zmieści, i zaproponuj lepsze wyjście, np. krótki program.")
CODE_HINT = " Jesteś w trybie kodowania: dawaj kompletny, działający kod w blokach z nazwą języka. Gry i strony rób jako jeden plik HTML."

# modele z listu: rozmowa wg effortu, kodowanie zawsze mądrym
TALK = {"szybki": "qwen2.5-coder:3b", "normalny": "qwen2.5vl:7b", "madry": "qwen2.5-coder:14b"}
CODER = "qwen2.5-coder:14b"

def pick(mode, effort):
    with urllib.request.urlopen(OLLAMA + "/api/tags", timeout=5) as r:
        have = [m["name"] for m in json.load(r)["models"]]
    if mode != "chat":
        return CODER if CODER in have else None
    # gdy pobrano tylko część effortów, rozmawia tym, co jest
    order = [TALK.get(effort, TALK["normalny"]), TALK["normalny"], TALK["szybki"], TALK["madry"]]
    return next((m for m in order if m in have), None)

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=WEB, **k)

    def log_message(self, *a):
        pass

    def local_only(self):
        # blokuje obce strony (i podgląd w piaskownicy) przed używaniem API
        origin = self.headers.get("Origin")
        ok = self.headers.get("Host") in HOSTS and (origin is None or origin.split("//")[-1] in HOSTS)
        if not ok:
            self.send_error(403)
        return ok

    def do_GET(self):
        if not self.local_only():
            return
        if self.path == "/api/studio":
            return self.json(studio.status())
        if self.path == "/api/version":
            with open(os.path.join(os.path.dirname(WEB), "version.txt"), encoding="utf-8") as f:
                return self.json({"version": f.read().strip()})
        if self.path == "/api/progress":
            return self.json(studio.live)
        if self.path.startswith("/media/"):
            path = os.path.join(studio.OUT, os.path.basename(self.path))
            if not os.path.isfile(path):
                return self.send_error(404)
            self.send_response(200)
            self.send_header("Content-Type", self.guess_type(path))
            self.send_header("Content-Length", str(os.path.getsize(path)))
            self.end_headers()
            with open(path, "rb") as f:
                return self.wfile.write(f.read())
        super().do_GET()

    def json(self, obj):
        data = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if not self.local_only():
            return
        if self.headers.get("Content-Type") != "application/json":
            return self.send_error(404)
        if self.path == "/api/quit":  # zamknięcie okna zamyka też silnik Studia
            if studio.comfy_process and studio.comfy_process.poll() is None:
                studio.comfy_process.terminate()
            self.json({})
            return threading.Thread(target=self.server.shutdown).start()
        if self.path == "/api/studio/install":
            studio.start_install()
            return self.json(studio.status())
        if self.path == "/api/generate":
            try:
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                if body.get("kind") not in ("obraz", "muzyka", "3d"):
                    raise ValueError("Nieznany rodzaj")
                return self.json({"url": studio.generate(body["kind"], str(body["prompt"])[:500], bool(body.get("exact")))})
            except Exception as e:
                return self.json({"error": str(e)})
        if self.path != "/api/chat":
            return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.end_headers()
        try:
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            model = pick(body.get("mode"), body.get("effort"))
            system = BASE if body.get("mode") == "chat" else BASE + CODE_HINT
            if not model:
                return self.emit({"text": "Brakuje modelu do tego zadania. Uruchom instalator ChickenAICoding-Setup.exe."})
            self.emit({"model": model})
            # limit długości, żeby rozmowa nie utknęła na niekończącej się wyliczance
            options = {"num_ctx": 8192, "num_predict": 3000 if body.get("mode") == "chat" else -1}
            payload = {"model": model, "stream": True, "options": options,
                       "messages": [{"role": "system", "content": system}]
                                   + body["messages"][-20:]}
            req = urllib.request.Request(OLLAMA + "/api/chat", json.dumps(payload).encode(),
                                         {"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=600) as r:
                for line in r:
                    d = json.loads(line)
                    if d.get("error"):
                        raise RuntimeError(d["error"])
                    out = {"text": d.get("message", {}).get("content", "")}
                    if d.get("done"):
                        if d.get("done_reason") == "length":
                            out["text"] += "\n\n(Odpowiedź ucięta. Napisz „dalej”, jeśli mam kontynuować.)"
                        out["tokens"] = d.get("prompt_eval_count", 0) + d.get("eval_count", 0)
                    self.emit(out)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass  # użytkownik wcisnął Stop
        except Exception as e:
            self.emit({"error": f"{e}. Sprawdź, czy Ollama jest uruchomiona."})

    def emit(self, obj):
        self.wfile.write((json.dumps(obj) + "\n").encode())
        self.wfile.flush()

def open_window(url):
    for base in (os.environ.get("ProgramFiles(x86)", ""), os.environ.get("ProgramFiles", "")):
        edge = os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe")
        if os.path.isfile(edge):
            return subprocess.Popen([edge, f"--app={url}"])
    webbrowser.open(url)

if __name__ == "__main__":
    url = f"http://127.0.0.1:{PORT}/"
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        open_window(url)  # już działa
        sys.exit()
    if "--no-window" not in sys.argv:
        open_window(url)
    server.serve_forever()
