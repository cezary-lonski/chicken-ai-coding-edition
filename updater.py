"""Aktualizacje: pobiera z GitHuba nowsze wydanie i podmienia pliki aplikacji."""
import hashlib, io, json, os, re, urllib.request, zipfile

REPO = "cezary-lonski/chicken-ai-coding-edition"
DIR = os.path.dirname(os.path.abspath(__file__))
# tylko te pliki wolno podmienić
ALLOWED = re.compile(r"(app|studio|updater)\.py|version\.txt|ChickenAI\.exe|[\w.]+\.dll|web/(?:(?!\.\.)[\w.-]+/)*(?!\.\.)[\w.-]+")

def number(version):
    return tuple(int(x) for x in re.findall(r"\d+", version))

def say(*words):
    """Postęp dla okna aplikacji, które czyta te linijki i pokazuje animację."""
    try:
        print(*words, flush=True)
    except OSError:  # okno zamknięte w trakcie: instalacja idzie dalej
        pass

def get(url, progress=None):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "ChickenAI"}), timeout=20) as r:
        total = int(r.headers.get("Content-Length") or 0)
        if not progress or not total:
            return r.read()
        data = bytearray()
        while chunk := r.read(65536):
            data += chunk
            progress(len(data) / total)
        return bytes(data)

def replace(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    try:
        with open(path, "wb") as f:
            f.write(data)
    except PermissionError:  # działający .exe/.dll da się tylko przemianować
        os.replace(path, path + ".old")
        with open(path, "wb") as f:
            f.write(data)

def update():
    if os.path.isdir(os.path.join(DIR, ".git")):
        return  # folder programisty
    with open(os.path.join(DIR, "version.txt"), encoding="utf-8") as f:
        mine = f.read()
    release = json.loads(get(f"https://api.github.com/repos/{REPO}/releases/latest"))
    if number(release["tag_name"]) <= number(mine):
        return
    asset = next(a for a in release["assets"] if a["name"] == "update.zip")
    version = release["tag_name"].lstrip("v")
    say("NEW", version)
    last = [0]
    def progress(part):  # pobieranie to pierwsze 90%
        if int(part * 90) > last[0]:
            last[0] = int(part * 90)
            say("PERCENT", last[0])
    data = get(asset["browser_download_url"], progress)
    if asset.get("digest") and asset["digest"] != "sha256:" + hashlib.sha256(data).hexdigest():
        say("FAIL")
        return  # uszkodzone pobieranie
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        files = {n: z.read(n) for n in z.namelist() if ALLOWED.fullmatch(n)}
    # numer wersji na końcu: przerwana aktualizacja powtórzy się następnym razem
    for i, name in enumerate(sorted(files, key=lambda n: n == "version.txt"), 1):
        replace(os.path.join(DIR, name), files[name])
        say("PERCENT", 90 + i * 10 // len(files))
    say("DONE", version)

if __name__ == "__main__":
    try:
        update()
    except Exception:
        say("FAIL")  # brak internetu nie może blokować aplikacji
