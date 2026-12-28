"""Nowa wersja: python installer/wydaj.py "co nowego"  - po tym aplikacje same się zaktualizują."""
import os, subprocess, sys
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
run = lambda *a: subprocess.run(a, check=True)
note = sys.argv[1]
# bez APK w wydaniu znika przycisk Androida na stronie
apk = "mobile-apk/ChickenAI.apk"
if not os.path.exists(apk):  # sprawdzane przed commitem i wysłaniem
    sys.exit("Brak " + apk + ": najpierw python mobile-apk/build.py")
# apka na telefon sama pobiera mobile.html z najnowszego wydania
with open("version.txt") as f:
    major, minor, patch = map(int, f.read().strip().split("."))
version = f"{major}.{minor}.{patch + 1}"
with open("version.txt", "w") as f:
    f.write(version + "\n")
run(sys.executable, "mobile-apk/build.py")  # po podbiciu wersji: APK i mobile.html
run(sys.executable, "installer/zbuduj.py")
run("git", "add", "-u")
run("git", "add", "--", "web", "installer", ":(glob)*.py", ":(glob)*.md", "version.txt")  # nowe pliki tylko stąd
run("git", "commit", "-m", f"v{version}: {note}")
run("git", "push")
run("gh", "release", "create", "v" + version, "update.zip", "ChickenAICoding-Setup.exe", apk, "mobile-apk/mobile.html", "--title", "v" + version, "--notes", note)
