"""Buduje ChickenAI.exe, ChickenAICoding-Setup.exe i update.zip kompilatorem C# wbudowanym w Windows."""
import glob, os, shutil, subprocess, zipfile
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(root)
os.makedirs("build", exist_ok=True)
csc = os.path.join(os.environ["WINDIR"], "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe")
base = [csc, "/nologo", "/codepage:65001", "/target:winexe", "/win32icon:web\\img\\chicken.ico",
        "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll"]
dlls = ["Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll", "WebView2Loader.dll"]
for d in dlls:
    shutil.copy(os.path.join("installer", "webview2", d), "build")
subprocess.run(base + ["/platform:x64", "/out:build\\ChickenAI.exe", "/r:build\\" + dlls[0], "/r:build\\" + dlls[1],
                       "installer\\Launcher.cs"], check=True)

# nazwa w aplikacji -> plik na dysku
files = {n: n for n in ["app.py", "studio.py", "updater.py", "version.txt"]}
files.update({p.replace("\\", "/"): p for p in glob.glob("web/**/*", recursive=True) if os.path.isfile(p)})
files.update({n: os.path.join("build", n) for n in ["ChickenAI.exe"] + dlls})
subprocess.run(base + ["/out:ChickenAICoding-Setup.exe", "/r:Microsoft.CSharp.dll"]
               + [f"/resource:{path},{name}" for name, path in files.items()] + ["installer\\Setup.cs"], check=True)
with zipfile.ZipFile("update.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for name, path in files.items():
        z.write(path, name)
print("Gotowe:", len(files), "plików w instalatorze i update.zip")
