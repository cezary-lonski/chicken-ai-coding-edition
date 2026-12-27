"""Aktualizacje: pobiera z GitHuba nowsze wydanie i podmienia pliki aplikacji."""
import hashlib, io, json, os, re, urllib.request, zipfile

REPO = "cezary-lonski/chicken-ai-coding-edition"
DIR = os.path.dirname(os.path.abspath(__file__))
# tylko te pliki wolno podmienić
ALLOWED = re.compile(r"(app|studio|updater)\.py|version\.txt|ChickenAI\.exe|[\w.]+\.dll|web/(?:(?!\.\.)[\w.-]+/)*(?!\.\.)[\w.-]+")

def number(version):
    return tuple(int(x) for x in re.findall(r"\d+", version))

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "ChickenAI"}), timeout=20) as r:
        return r.read()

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
    data = get(asset["browser_download_url"])
    if asset.get("digest") and asset["digest"] != "sha256:" + hashlib.sha256(data).hexdigest():
        return  # uszkodzone pobieranie
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        files = {n: z.read(n) for n in z.namelist() if ALLOWED.fullmatch(n)}
    # numer wersji na końcu: przerwana aktualizacja powtórzy się następnym razem
    for name in sorted(files, key=lambda n: n == "version.txt"):
        replace(os.path.join(DIR, name), files[name])

if __name__ == "__main__":
    try:
        update()
    except Exception:
        pass  # brak internetu nie może blokować aplikacji
