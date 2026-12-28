"""Studio AI: instalacja (dopiero po kliknięciu) i generowanie obrazów/muzyki przez lokalne ComfyUI."""
import array, base64, json, math, os, random, shutil, socket, struct, subprocess, sys, threading, time, urllib.parse, urllib.request, zipfile, zlib

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "studio")
PORTABLE = os.path.join(ROOT, "ComfyUI_windows_portable")
MODELS = os.path.join(PORTABLE, "ComfyUI", "models")
NODES = os.path.join(PORTABLE, "ComfyUI", "custom_nodes")
PYTHON = os.path.join(PORTABLE, "python_embeded", "python.exe")
OUT = os.path.join(ROOT, "outputs")
COMFY = "http://127.0.0.1:8188"
OLLAMA = "http://127.0.0.1:11434"
HF = "https://huggingface.co/"
GGUF_COMMIT = "6ea2651e7df66d7585f6ffee804b20e92fb38b8a"  # przypięta wersja dodatku do FLUX Q4
IMAGE_MODEL = "sd_xl_turbo_1.0_fp16.safetensors"
FLUX_MODEL = "flux1-schnell-Q4_K_S.gguf"
MUSIC_MODEL = "ace_step_v1_3.5b.safetensors"
SHAPE_MODEL = "hunyuan3d-dit-v2_fp16.safetensors"

# (folder, nazwa, adres, rozmiar w bajtach; sprawdzone 2026-12-27)
ENGINE = [
    ("", "7zr.exe", "https://www.7-zip.org/a/7zr.exe", 602624),
    ("", "comfy.7z", "https://github.com/comfyanonymous/ComfyUI/releases/latest/download/ComfyUI_windows_portable_nvidia.7z", 1970315900),
]
PARTS = {
    "turbo": [("checkpoints", IMAGE_MODEL, HF + "stabilityai/sdxl-turbo/resolve/main/" + IMAGE_MODEL, 6938081905)],
    "flux": [
        ("unet", FLUX_MODEL, HF + "city96/FLUX.1-schnell-gguf/resolve/main/" + FLUX_MODEL, 6783943712),
        ("text_encoders", "t5xxl_fp8_e4m3fn.safetensors", HF + "comfyanonymous/flux_text_encoders/resolve/main/t5xxl_fp8_e4m3fn.safetensors", 4893934904),
        ("text_encoders", "clip_l.safetensors", HF + "comfyanonymous/flux_text_encoders/resolve/main/clip_l.safetensors", 246144152),
        ("vae", "ae.safetensors", HF + "Comfy-Org/Lumina_Image_2.0_Repackaged/resolve/main/split_files/vae/ae.safetensors", 335304388),
    ],
    "music": [("checkpoints", MUSIC_MODEL, HF + "Comfy-Org/ACE-Step_ComfyUI_repackaged/resolve/main/all_in_one/" + MUSIC_MODEL, 7699743341)],
    "3d": [("checkpoints", SHAPE_MODEL, HF + "Comfy-Org/hunyuan3D_2.0_repackaged/resolve/main/split_files/" + SHAPE_MODEL, 4928151562)],
}
DEFAULT = ["turbo", "music"]
state = {"running": False, "step": "", "done": 0, "total": 1, "speed": 0, "error": ""}
lock = threading.Lock()
# to, co okno aplikacji pokazuje w trakcie generowania
live = {"stage": "", "value": 0, "max": 0, "preview": "", "source": ""}
comfy_process = None
stop = threading.Event()  # przycisk Stop w oknie

class Stopped(RuntimeError):
    pass

def interrupt():
    try:
        call(COMFY + "/interrupt", {})
    except (OSError, ValueError):
        pass  # studio jeszcze nie działa: wystarczy sama flaga

def cancel():
    stop.set()
    interrupt()

def unfinished():
    """Ostatni podgląd zapisany jako plik: tyle generator zdążył narysować."""
    head, _, data = live["preview"].partition(",")
    if not data:
        raise Stopped("Zatrzymano, zanim coś powstało")
    name = os.urandom(4).hex() + (".png" if "png" in head else ".jpg")
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, name), "wb") as f:
        f.write(base64.b64decode(data))
    return name

def marker(part):
    return os.path.join(ROOT, "gotowe-" + part)

def parts():
    return [p for p in PARTS if os.path.isfile(marker(p))]

def installed():
    return bool(parts())

def status():
    return dict(state, installed=installed(), parts=parts())

def fetch(url, path, base):
    """Pobiera z możliwością wznowienia po przerwaniu."""
    if os.path.isfile(path):
        state["done"] = base + os.path.getsize(path)
        return
    part = path + ".part"
    have = os.path.getsize(part) if os.path.exists(part) else 0
    headers = {"User-Agent": "ChickenAI-Studio"}
    if have:
        headers["Range"] = f"bytes={have}-"
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r:
        if have and r.status != 206:
            have = 0
        length = int(r.headers.get("Content-Length", 0))
        start, got = time.time(), 0
        with open(part, "ab" if have else "wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
                got += len(chunk)
                state["done"] = base + have + got
                state["speed"] = got / max(time.time() - start, 1)
    if length and got != length:
        raise RuntimeError("Pobieranie przerwane, kliknij jeszcze raz (dokończy od tego miejsca)")
    os.replace(part, path)

def install(wanted):
    try:
        os.makedirs(ROOT, exist_ok=True)
        files = [] if os.path.isfile(PYTHON) else list(ENGINE)
        for part in wanted:
            files += [f for f in PARTS[part] if not os.path.isfile(os.path.join(MODELS, f[0], f[1]))]
        state["total"] = max(sum(f[3] for f in files), 1)
        need = state["total"] + (10 * 10**9 if not os.path.isfile(PYTHON) else 10**9)
        if shutil.disk_usage(ROOT).free < need:
            raise RuntimeError(f"Za mało miejsca na dysku (potrzeba około {need // 10**9} GB)")
        base = 0
        for folder, name, url, size in files:
            target = os.path.join(MODELS, folder) if folder else ROOT
            os.makedirs(target, exist_ok=True)
            path = os.path.join(target, name)
            state["step"] = "Pobieram " + name
            fetch(url, path, base)
            if name == "comfy.7z":
                state["step"] = "Rozpakowuję silnik (kilka minut)"
                subprocess.run([os.path.join(ROOT, "7zr.exe"), "x", path, "-o" + ROOT, "-y"], check=True,
                               stdout=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
                os.remove(path)
            base += size
            state["done"] = base
        if "flux" in wanted:
            install_gguf()
        for part in wanted:
            open(marker(part), "w").close()
        state["step"] = "Gotowe"
    except Exception as e:
        state["error"] = str(e)
    finally:
        state["running"] = False

def install_gguf():
    target = os.path.join(NODES, "ComfyUI-GGUF")
    if not os.path.isdir(target):
        state["step"] = "Instaluję dodatek do FLUX"
        archive = os.path.join(ROOT, "gguf.zip")
        urllib.request.urlretrieve(f"https://github.com/city96/ComfyUI-GGUF/archive/{GGUF_COMMIT}.zip", archive)
        with zipfile.ZipFile(archive) as z:
            z.extractall(NODES)
        os.replace(os.path.join(NODES, "ComfyUI-GGUF-" + GGUF_COMMIT), target)
        os.remove(archive)
    subprocess.run([PYTHON, "-m", "pip", "install", "gguf"], check=True,
                   stdout=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)

def start_install(wanted=None):
    wanted = [p for p in (wanted or DEFAULT) if p in PARTS]
    if "3d" in wanted and "turbo" not in wanted and "turbo" not in parts():
        wanted.insert(0, "turbo")  # 3D powstaje z obrazka
    with lock:
        if not state["running"] and wanted:
            state.update(running=True, error="", speed=0, done=0)
            threading.Thread(target=install, args=(wanted,), daemon=True).start()

def call(url, data=None, timeout=30):
    body = None if data is None else json.dumps(data).encode()
    with urllib.request.urlopen(urllib.request.Request(url, body, {"Content-Type": "application/json"}), timeout=timeout) as r:
        raw = r.read()
    return json.loads(raw) if raw.strip() else {}

def english(prompt, kind):
    """Model tekstowy tłumaczy zlecenie, potem zwalnia kartę dla generatora."""
    ask = ("Translate into a short English " + ("comma-separated list of music style tags" if kind == "muzyka" else "image description")
           + ". Reply with the translation only.\n\n" + prompt)
    for model in ("qwen2.5vl:7b", "qwen2.5-coder:3b", "qwen2.5-coder:14b"):
        try:
            r = call(OLLAMA + "/api/generate", {"model": model, "prompt": ask, "stream": False, "keep_alive": 0}, 300)
            return r.get("response", "").strip() or prompt
        except OSError:
            pass  # tego modelu nie pobrano
    return prompt

def start_comfy():
    global comfy_process
    try:
        return call(COMFY + "/system_stats", timeout=3)
    except OSError:
        pass
    if comfy_process is None or comfy_process.poll() is not None:
        log = open(os.path.join(ROOT, "comfy.log"), "w")
        comfy_process = subprocess.Popen(
            [PYTHON, "-s", os.path.join(PORTABLE, "ComfyUI", "main.py"),
             "--windows-standalone-build", "--disable-auto-launch", "--listen", "127.0.0.1", "--port", "8188"],
            cwd=PORTABLE, stdout=log, stderr=log, creationflags=subprocess.CREATE_NO_WINDOW)
    for _ in range(180):
        time.sleep(1)
        try:
            return call(COMFY + "/system_stats", timeout=3)
        except OSError:
            if comfy_process.poll() is not None:
                break
    raise RuntimeError("Studio nie wystartowało, szczegóły w studio/comfy.log")

def node(kind, **inputs):
    return {"class_type": kind, "inputs": inputs}

def workflow(kind, text, exact):
    seed = random.randrange(2**31)
    save_image = node("SaveImage", images=["6", 0], filename_prefix="chicken")
    if kind == "turbo":
        return {
            "1": node("CheckpointLoaderSimple", ckpt_name=IMAGE_MODEL),
            "2": node("CLIPTextEncode", text=text, clip=["1", 1]),
            "3": node("CLIPTextEncode", text="", clip=["1", 1]),
            "4": node("EmptyLatentImage", width=512, height=512, batch_size=1),
            "5": node("KSampler", model=["1", 0], positive=["2", 0], negative=["3", 0], latent_image=["4", 0], seed=seed,
                      steps=6 if exact else 4, cfg=1.0, sampler_name="euler_ancestral", scheduler="sgm_uniform", denoise=1.0),
            "6": node("VAEDecode", samples=["5", 0], vae=["1", 2]),
            "7": save_image,
        }
    if kind == "flux":
        return {
            "1": node("UnetLoaderGGUF", unet_name=FLUX_MODEL),
            "2": node("CLIPTextEncode", text=text, clip=["8", 0]),
            "3": node("CLIPTextEncode", text="", clip=["8", 0]),
            "4": node("EmptySD3LatentImage", width=768, height=768, batch_size=1),
            "5": node("KSampler", model=["1", 0], positive=["2", 0], negative=["3", 0], latent_image=["4", 0], seed=seed,
                      steps=4, cfg=1.0, sampler_name="euler", scheduler="simple", denoise=1.0),
            "6": node("VAEDecode", samples=["5", 0], vae=["9", 0]),
            "7": save_image,
            "8": node("DualCLIPLoader", clip_name1="t5xxl_fp8_e4m3fn.safetensors", clip_name2="clip_l.safetensors", type="flux"),
            "9": node("VAELoader", vae_name="ae.safetensors"),
        }
    if kind == "3d":  # text to nazwa obrazka w folderze input
        return {
            "1": node("ImageOnlyCheckpointLoader", ckpt_name=SHAPE_MODEL),
            "2": node("LoadImage", image=text),
            "3": node("CLIPVisionEncode", clip_vision=["1", 1], image=["2", 0], crop="none"),
            "4": node("Hunyuan3Dv2Conditioning", clip_vision_output=["3", 0]),
            "5": node("EmptyLatentHunyuan3Dv2", resolution=3072, batch_size=1),
            "6": node("ModelSamplingAuraFlow", model=["1", 0], shift=1.0),
            "7": node("KSampler", model=["6", 0], positive=["4", 0], negative=["4", 1], latent_image=["5", 0], seed=seed,
                      steps=30 if exact else 15, cfg=5.5, sampler_name="euler", scheduler="normal", denoise=1.0),
            "8": node("VAEDecodeHunyuan3D", samples=["7", 0], vae=["1", 2], num_chunks=8000, octree_resolution=256 if exact else 160),
            "9": node("VoxelToMeshBasic", voxel=["8", 0], threshold=0.6),
            "10": node("SaveGLB", mesh=["9", 0], filename_prefix="chicken"),
        }
    return {
        "1": node("CheckpointLoaderSimple", ckpt_name=MUSIC_MODEL),
        "2": node("TextEncodeAceStepAudio", clip=["1", 1], tags=text, lyrics="[instrumental]", lyrics_strength=1.0),
        "3": node("ConditioningZeroOut", conditioning=["2", 0]),
        "4": node("EmptyAceStepLatentAudio", seconds=30.0, batch_size=1),
        "5": node("ModelSamplingSD3", model=["1", 0], shift=5.0),
        "6": node("KSampler", model=["5", 0], positive=["2", 0], negative=["3", 0], latent_image=["4", 0], seed=seed,
                  steps=50 if exact else 20, cfg=5.0, sampler_name="euler", scheduler="simple", denoise=1.0),
        "7": node("VAEDecodeAudio", samples=["6", 0], vae=["1", 2]),
        "8": node("SaveAudio", audio=["7", 0], filename_prefix="chicken"),
    }

def revise(graph, kind, picture):
    """Poprawka: generator startuje od poprzedniego obrazu, więc układ i postać zostają podobne."""
    graph["4"] = node("VAEEncode", pixels=["10", 0], vae=["9", 0] if kind == "flux" else ["1", 2])
    graph["10"] = node("LoadImage", image=picture)
    # mniej niż 1.0 zostawia część starego obrazu; przy większej wartości zmiany są mocniejsze
    graph["5"]["inputs"].update(denoise=0.7, steps=6 if kind == "flux" else 8)
    return graph

def to_input(picture):
    folder = os.path.join(PORTABLE, "ComfyUI", "input")
    os.makedirs(folder, exist_ok=True)
    shutil.copy(os.path.join(OUT, picture), os.path.join(folder, picture))

def listen(client):
    """Najprostszy klient WebSocket: komunikaty ComfyUI o postępie i podglądy."""
    sock = socket.create_connection(("127.0.0.1", 8188), timeout=1200)
    key = base64.b64encode(os.urandom(16)).decode()
    sock.sendall((f"GET /ws?clientId={client} HTTP/1.1\r\nHost: 127.0.0.1:8188\r\nUpgrade: websocket\r\n"
                  f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
    stream = sock.makefile("rb")
    if b"101" not in stream.readline():
        raise OSError("brak połączenia z podglądem")
    while stream.readline() not in (b"\r\n", b""):
        pass

    def messages():
        kind, data = 0, b""
        with sock, stream:
            while True:
                head = stream.read(2)
                if len(head) < 2 or head[0] & 15 == 8:
                    return
                size = head[1] & 127
                if size > 125:
                    size = int.from_bytes(stream.read(2 if size == 126 else 8), "big")
                chunk = stream.read(size)
                if head[0] & 15 > 8:
                    continue  # ping/pong
                kind, data = head[0] & 15 or kind, data + chunk
                if head[0] & 128:
                    yield kind, data
                    data = b""
    return messages()

def watch(events, job):
    """Przepisuje postęp do `live`, aż zadanie się skończy."""
    for kind, data in events:
        if kind == 2 and data[:4] == b"\x00\x00\x00\x01":  # klatka podglądu
            mime = "png" if data[4:8] == b"\x00\x00\x00\x02" else "jpeg"
            live["preview"] = f"data:image/{mime};base64," + base64.b64encode(data[8:]).decode()
        elif kind == 1:
            if stop.is_set():
                interrupt()  # Stop wciśnięty, zanim zadanie ruszyło
            msg = json.loads(data)
            info = msg.get("data", {})
            if info.get("prompt_id") != job:
                continue
            if msg["type"] == "progress":
                live.update(value=info["value"], max=info["max"])
            elif msg["type"] in ("execution_success", "execution_error", "execution_interrupted") or (msg["type"] == "executing" and info.get("node") is None):
                return

def run(graph, stage):
    """Zleca zadanie w ComfyUI i zapisuje wynik w studio/outputs."""
    live.update(stage=stage, value=0, max=0, preview="")
    if stop.is_set():
        raise Stopped("Zatrzymano")
    client = os.urandom(8).hex()
    try:
        events = listen(client)
    except OSError:
        events = []  # bez podglądu też wygeneruje
    job = call(COMFY + "/prompt", {"prompt": graph, "client_id": client,
                                   "extra_data": {"preview_method": "latent2rgb"}})["prompt_id"]
    try:
        watch(events, job)
    except (OSError, ValueError):
        pass  # wynik i tak sprawdzimy w historii
    for _ in range(1200):
        time.sleep(1)
        entry = call(f"{COMFY}/history/{job}").get(job)
        if not entry:
            continue
        for output in entry.get("outputs", {}).values():
            for f in output.get("images", []) + output.get("audio", []) + output.get("3d", []):
                query = urllib.parse.urlencode({k: f[k] for k in ("filename", "subfolder", "type")})
                name = f"{job[:8]}{os.path.splitext(f['filename'])[1]}"
                os.makedirs(OUT, exist_ok=True)
                urllib.request.urlretrieve(f"{COMFY}/view?{query}", os.path.join(OUT, name))
                return name
        if stop.is_set():
            raise Stopped("Zatrzymano")
        raise RuntimeError("Generowanie się nie udało, szczegóły w studio/comfy.log")
    raise RuntimeError("Generowanie trwa zbyt długo")

def image_model(exact):
    """Dokładny = FLUX, szybki = SDXL Turbo; gdy pobrano tylko jeden, używa jego."""
    order = ["flux", "turbo"] if exact else ["turbo", "flux"]
    return next((p for p in order if p in parts()), None)

# --- malowanie bryły: obrazek, z którego powstała, nałożony od strony, z której był narysowany
def read_png(path):
    """PNG 8-bit RGB/RGBA bez przeplotu (takie zapisuje ComfyUI) -> (szerokość, wysokość, kanały, bajty)."""
    with open(path, "rb") as f:
        data = f.read()
    at, packed = 8, b""
    while at < len(data):
        size, kind = struct.unpack(">I4s", data[at:at + 8])
        body = data[at + 8:at + 8 + size]
        if kind == b"IHDR":
            width, height, depth, color, _, _, lace = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            packed += body
        at += size + 12
    if depth != 8 or color not in (2, 6) or lace:
        raise ValueError("nieobsługiwany PNG")
    n = 3 if color == 2 else 4
    raw, step = zlib.decompress(packed), width * n
    out, prev = bytearray(), bytearray(step)
    for y in range(height):
        kind = raw[y * (step + 1)]
        row = bytearray(raw[y * (step + 1) + 1:(y + 1) * (step + 1)])
        for i in range(step):
            a = row[i - n] if i >= n else 0
            b = prev[i]
            if kind == 1:
                row[i] = (row[i] + a) & 255
            elif kind == 2:
                row[i] = (row[i] + b) & 255
            elif kind == 3:
                row[i] = (row[i] + (a + b) // 2) & 255
            elif kind == 4:
                c = prev[i - n] if i >= n else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                row[i] = (row[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        out += row
        prev = row
    return width, height, n, out

GRID = 48

def stretch(points):
    """Zarys na siatce GRID x GRID, rozciągnięty do ramki obiektu (porównujemy kształt, nie położenie)."""
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    w, h = (x1 - x0) or 1, (y1 - y0) or 1
    cells = {(int((x - x0) / w * (GRID - 1)), int((y - y0) / h * (GRID - 1))) for x, y in points}
    return cells, (x0, y0, w, h)

def subject(picture):
    """Piksele przedmiotu: wszystko, do czego nie da się dojść od brzegu po tle."""
    width, height, n, px = read_png(picture)
    step = max(1, width // 192)
    w, h = width // step, height // step
    color = lambda x, y: px[(y * step * width + x * step) * n:(y * step * width + x * step) * n + 3]
    back = color(0, 0)
    seen, todo = set(), [(x, y) for x in range(w) for y in (0, h - 1)] + [(x, y) for y in range(h) for x in (0, w - 1)]
    while todo:
        x, y = todo.pop()
        if (x, y) in seen or not (0 <= x < w and 0 <= y < h) or sum(abs(a - b) for a, b in zip(color(x, y), back)) > 36:
            continue
        seen.add((x, y))
        todo += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    points = [(x * step / width, y * step / height) for x in range(w) for y in range(h) if (x, y) not in seen]
    if len(points) < 50:
        raise ValueError("nie widać przedmiotu na obrazku")
    return points

def bleed(picture, reach=40):
    """Tekstura bez białego tła: kolory z brzegów przedmiotu rozlane na zewnątrz (inaczej boki mają białe łaty)."""
    width, height, n, px = read_png(picture)
    total = width * height
    color = [bytes(px[i * n:i * n + 3]) for i in range(total)]
    back = color[0]

    def near(i):
        x = i % width
        return [j for j, ok in ((i - 1, x > 0), (i + 1, x < width - 1), (i - width, i >= width), (i + width, i < total - width)) if ok]

    outside = bytearray(total)
    todo = [i for i in range(total) if i < width or i >= total - width or i % width in (0, width - 1)]
    while todo:
        i = todo.pop()
        if not outside[i] and sum(abs(a - b) for a, b in zip(color[i], back)) <= 36:
            outside[i] = 1
            todo += near(i)
    # jasna obwódka przy samym brzegu też jest tłem
    for _ in range(2):
        for i in [i for i in range(total) if not outside[i] and any(outside[j] for j in near(i))]:
            outside[i] = 1
    edge = [i for i in range(total) if not outside[i]]
    for _ in range(reach):
        following = []
        for i in edge:
            for j in near(i):
                if outside[j]:
                    outside[j], color[j] = 0, color[i]
                    following.append(j)
        edge = following

    raw = b"".join(b"\0" + b"".join(color[y * width:(y + 1) * width]) for y in range(height))
    chunk = lambda kind, body: struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))

def view(xyz, turn, tilt):
    """Rzut na ekran kamery obróconej o `turn` i patrzącej z góry pod kątem `tilt` (oś y w dół, jak na obrazku)."""
    ct, st = math.cos(turn), math.sin(turn)
    ce, se = math.cos(tilt), math.sin(tilt)
    return [(x * ct - z * st, (x * st + z * ct) * se - y * ce) for x, y, z in xyz]

def paint(model, picture):
    """Dokłada do pliku GLB obrazek jako teksturę. Boki i tył dostają przybliżone kolory."""
    with open(model, "rb") as f:
        data = f.read()
    size = struct.unpack("<I", data[12:16])[0]
    gltf, blob = json.loads(data[20:20 + size]), bytearray(data[28 + size:])
    part = gltf["meshes"][0]["primitives"][0]
    acc = gltf["accessors"][part["attributes"]["POSITION"]]
    where = gltf["bufferViews"][acc["bufferView"]].get("byteOffset", 0) + acc.get("byteOffset", 0)
    flat = array.array("f", bytes(blob[where:where + acc["count"] * 12]))
    xyz = list(zip(flat[0::3], flat[1::3], flat[2::3]))

    target, frame = stretch(subject(picture))
    ratio = frame[2] / frame[3]
    sample = xyz[::max(1, len(xyz) // 12000)]

    def fit(angle):
        turn, tilt = angle
        cells, box = stretch(view(sample, math.radians(turn), math.radians(tilt)))
        same = len(cells & target) / len(cells | target)
        return same - .25 * abs(math.log(box[2] / box[3] / ratio))  # proporcje też muszą się zgadzać

    # najpierw zgrubnie, potem dokładniej wokół najlepszego; przy remisie wygrywa widok od przodu
    turn, tilt = max(((a, e) for a in (0, 45, -45, 30, -30, 60, -60, 15, -15, 90, -90, 135, -135, 180)
                      for e in (0, 15, 30, 45)), key=fit)
    turn, tilt = max(((turn + a, max(0, tilt + e)) for a in (0, -8, 8) for e in (0, -8, 8)), key=fit)

    flat_view = view(xyz, math.radians(turn), math.radians(tilt))
    xs, ys = [p[0] for p in flat_view], [p[1] for p in flat_view]
    x0, y0 = min(xs), min(ys)
    kx, ky = frame[2] / (max(xs) - x0 or 1), frame[3] / (max(ys) - y0 or 1)
    uv = array.array("f", [v for x, y in flat_view for v in (frame[0] + (x - x0) * kx, frame[1] + (y - y0) * ky)])

    image = bleed(picture)
    for chunk, target_id in ((uv.tobytes(), 34962), (image, None)):
        blob += b"\0" * (-len(blob) % 4)
        entry = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(chunk)}
        if target_id:
            entry["target"] = target_id
        gltf["bufferViews"].append(entry)
        blob += chunk
    views = len(gltf["bufferViews"])
    gltf["accessors"].append({"bufferView": views - 2, "componentType": 5126, "count": len(xyz), "type": "VEC2"})
    part["attributes"]["TEXCOORD_0"] = len(gltf["accessors"]) - 1
    gltf["images"] = [{"bufferView": views - 1, "mimeType": "image/png"}]
    gltf["samplers"] = [{"wrapS": 33071, "wrapT": 33071}]
    gltf["textures"] = [{"source": 0, "sampler": 0}]
    gltf["materials"] = [{"doubleSided": True, "pbrMetallicRoughness": {
        "baseColorTexture": {"index": 0}, "metallicFactor": 0.0, "roughnessFactor": 0.9}}]
    blob += b"\0" * (-len(blob) % 4)
    gltf["buffers"] = [{"byteLength": len(blob)}]
    head = json.dumps(gltf, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    with open(model + ".tmp", "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(blob)))
        f.write(struct.pack("<I4s", len(head), b"JSON") + head)
        f.write(struct.pack("<I4s", len(blob), b"BIN\0") + blob)
    os.replace(model + ".tmp", model)
    return turn, tilt

def generate(kind, prompt, exact, ready="", source=""):
    """ready: gotowy opis po angielsku od modelu czatu; source: poprzedni obraz do poprawienia."""
    source = os.path.basename(source)
    needed = {"obraz": image_model(exact), "muzyka": "music" in parts(), "3d": "3d" in parts() and "turbo" in parts()}
    if not needed[kind]:
        raise RuntimeError("Tego generatora jeszcze nie pobrano. Uruchom instalator i zaznacz go.")
    with lock:  # jedna generacja naraz: 8 GB VRAM
        stop.clear()
        live.update(stage="Czytam opis", value=0, max=0, preview="", source="")
        if kind == "3d":
            prompt += ", single object, centered, plain white background"
            ready = ready and ready + ", single object, centered, plain white background"
        text = ready or english(prompt, kind)
        live["stage"] = "Uruchamiam studio"
        start_comfy()
        try:
            if kind == "obraz":
                graph = workflow(needed[kind], text, exact)
                if source.endswith((".png", ".jpg")) and os.path.isfile(os.path.join(OUT, source)):
                    to_input(source)
                    graph = revise(graph, needed[kind], source)
                return "media/" + run(graph, "Układam piksele")
            if kind == "muzyka":
                return "media/" + run(workflow("muzyka", text, exact), "Komponuję")
            picture = run(workflow("turbo", text, True), "Rysuję wzór dla bryły")
            live["source"] = "media/" + picture
            to_input(picture)
            model = run(workflow("3d", picture, exact), "Lepię bryłę")
            live["stage"] = "Lepię bryłę i maluję"
            try:
                paint(os.path.join(OUT, model), os.path.join(OUT, picture))
            except Exception as e:  # zostaje szara bryła, ale model nie przepada
                print("malowanie się nie udało:", e)
            return "media/" + model
        except Stopped:
            if kind != "obraz":
                raise
            return "media/" + unfinished()
        finally:
            # następne okno nie może odczytać końcówki tego zlecenia i utknąć na 99%
            live.update(stage="", value=0, max=0, preview="", source="")
            call(COMFY + "/free", {"unload_models": True, "free_memory": True})
