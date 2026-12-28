"""Studio AI: instalacja (dopiero po kliknięciu) i generowanie obrazów/muzyki przez lokalne ComfyUI."""
import base64, json, os, random, shutil, socket, subprocess, sys, threading, time, urllib.parse, urllib.request, zipfile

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
            msg = json.loads(data)
            info = msg.get("data", {})
            if info.get("prompt_id") != job:
                continue
            if msg["type"] == "progress":
                live.update(value=info["value"], max=info["max"])
            elif msg["type"] in ("execution_success", "execution_error") or (msg["type"] == "executing" and info.get("node") is None):
                return

def run(graph, stage):
    """Zleca zadanie w ComfyUI i zapisuje wynik w studio/outputs."""
    live.update(stage=stage, value=0, max=0, preview="")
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
        raise RuntimeError("Generowanie się nie udało, szczegóły w studio/comfy.log")
    raise RuntimeError("Generowanie trwa zbyt długo")

def image_model(exact):
    """Dokładny = FLUX, szybki = SDXL Turbo; gdy pobrano tylko jeden, używa jego."""
    order = ["flux", "turbo"] if exact else ["turbo", "flux"]
    return next((p for p in order if p in parts()), None)

def generate(kind, prompt, exact, ready="", source=""):
    """ready: gotowy opis po angielsku od modelu czatu; source: poprzedni obraz do poprawienia."""
    source = os.path.basename(source)
    needed = {"obraz": image_model(exact), "muzyka": "music" in parts(), "3d": "3d" in parts() and "turbo" in parts()}
    if not needed[kind]:
        raise RuntimeError("Tego generatora jeszcze nie pobrano. Uruchom instalator i zaznacz go.")
    with lock:  # jedna generacja naraz: 8 GB VRAM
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
                if source.endswith(".png") and os.path.isfile(os.path.join(OUT, source)):
                    to_input(source)
                    graph = revise(graph, needed[kind], source)
                return "media/" + run(graph, "Układam piksele")
            if kind == "muzyka":
                return "media/" + run(workflow("muzyka", text, exact), "Komponuję")
            picture = run(workflow("turbo", text, True), "Rysuję wzór dla bryły")
            live["source"] = "media/" + picture
            to_input(picture)
            return "media/" + run(workflow("3d", picture, exact), "Lepię bryłę")
        finally:
            call(COMFY + "/free", {"unload_models": True, "free_memory": True})
