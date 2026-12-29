using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

class Setup : Form
{
    const string OllamaApi = "http://127.0.0.1:11434";
    static readonly string Local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    static readonly string Target = Path.Combine(Local, @"Programs\ChickenAICoding");

    readonly CheckBox fast = Box("szybki: Qwen2.5-Coder 3B (1,9 GB)", true);
    readonly CheckBox chat = Box("normalny: Qwen2.5-VL 7B (6,0 GB)", true);
    readonly CheckBox smart = Box("mądry (rozmowa i kod): Qwen2.5-Coder 14B (9,0 GB)", true);
    readonly CheckBox quick = Box("szybki kod: Qwen2.5-Coder 7B (4,7 GB)", true);
    readonly CheckBox better = Box("lepszy kod: Qwen3.5 4B (3,3 GB)", true);
    readonly CheckBox turbo = Box("szybki: SDXL Turbo (6,9 GB)", true);
    readonly CheckBox flux = Box("dokładny: FLUX.1 schnell Q4 (12,3 GB)", false);
    readonly CheckBox music = Box("szybki i dokładny: ACE-Step, jeden model (7,7 GB)", true);
    readonly CheckBox three = Box("szybki i dokładny: Hunyuan3D 2 (4,9 GB, wymaga SDXL Turbo)", true);
    readonly Label total = new Label { Width = 500, Height = 26, Font = new Font("Segoe UI", 11, FontStyle.Bold) };
    readonly ProgressBar bar = new ProgressBar { Width = 500, Height = 22, Maximum = 1000 };
    readonly Label status = new Label { Width = 500, Height = 48 };
    readonly Button go = new Button { Text = "Zainstaluj", Width = 500, Height = 40, BackColor = Color.FromArgb(253, 184, 19), FlatStyle = FlatStyle.Flat };
    Process child;

    static CheckBox Box(string text, bool on) { return new CheckBox { Text = text, Checked = on, Width = 500, Height = 24, Margin = new Padding(14, 0, 0, 0) }; }
    static Label Head(string text) { return new Label { Text = text, Width = 500, Height = 22, Font = new Font("Segoe UI", 10, FontStyle.Bold), Margin = new Padding(0, 6, 0, 0) }; }
    CheckBox[] Boxes() { return new[] { fast, chat, smart, quick, better, turbo, flux, music, three }; }
    void Lock(bool on) { go.Enabled = !on; foreach (var b in Boxes()) b.Enabled = !on; }

    double Total()
    {
        double[] sizes = { 1.9, 6.0, 9.0, 4.7, 3.3, 6.9, 12.3, 7.7, 4.9 };
        double sum = 0;
        var boxes = Boxes();
        for (int i = 0; i < boxes.Length; i++) if (boxes[i].Checked) sum += sizes[i];
        if (turbo.Checked || flux.Checked || music.Checked || three.Checked) sum += 2.0;  // silnik Studia
        return sum;
    }

    Setup()
    {
        Text = "Instalator Chicken AI Coding";
        ClientSize = new Size(540, 595);
        AutoScroll = true;
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        Font = new Font("Segoe UI", 10);
        BackColor = Color.FromArgb(253, 243, 230);
        var panel = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, Padding = new Padding(18), WrapContents = false };
        panel.AutoScroll = true;
        panel.Controls.Add(new Label { Text = "Chicken AI Coding: wybierz, co pobrać", Width = 500, Height = 34, Font = new Font("Segoe UI", 14, FontStyle.Bold) });
        panel.Controls.Add(new Label { Text = "Odznacz efforty, których nie chcesz, żeby zaoszczędzić miejsce.", Width = 500, Height = 22 });
        panel.Controls.AddRange(new Control[] { Head("Tekst i kod"), fast, chat, smart, quick, better, Head("Obrazy"), turbo, flux, Head("Muzyka"), music, Head("3D"), three });
        panel.Controls.Add(total);
        panel.Controls.Add(new Label { Text = "Brakujący Python i Ollama (ok. 2,1 GB) doinstalują się same.", Width = 500, Height = 22 });
        panel.Controls.AddRange(new Control[] { go, bar, status });
        Controls.Add(panel);
        EventHandler count = delegate
        {
            if (three.Checked && !turbo.Checked) turbo.Checked = true;
            total.Text = "Do pobrania około " + Total().ToString("0.0") + " GB";
        };
        foreach (var b in Boxes()) b.CheckedChanged += count;
        count(null, null);
        go.Click += delegate
        {
            var drive = new DriveInfo(Path.GetPathRoot(Local));
            double need = Total() + 8, free = drive.AvailableFreeSpace / 1e9;
            if (free < need) { status.Text = "Za mało miejsca: potrzeba ok. " + (int)need + " GB, wolne " + (int)free + " GB. Odznacz coś."; return; }
            Lock(true);
            var models = new List<string>();
            if (fast.Checked) models.Add("qwen2.5-coder:3b");
            if (chat.Checked) models.Add("qwen2.5vl:7b");
            if (smart.Checked) models.Add("qwen2.5-coder:14b");
            if (quick.Checked) models.Add("qwen2.5-coder:7b");
            if (better.Checked) models.Add("qwen3.5:4b");
            var parts = new List<string>();
            if (turbo.Checked) parts.Add("turbo");
            if (flux.Checked) parts.Add("flux");
            if (music.Checked) parts.Add("music");
            if (three.Checked) parts.Add("3d");
            new Thread(() => Install(models, parts)) { IsBackground = true }.Start();
        };
        FormClosing += delegate { try { if (child != null && !child.HasExited) child.Kill(); } catch { } };
    }

    void Show(string text, double part)
    {
        if (IsDisposed) return;
        BeginInvoke((Action)(() => { status.Text = text; if (part >= 0) bar.Value = (int)(Math.Min(1, part) * 1000); }));
    }

    static void Extract(string dir)
    {
        var me = Assembly.GetExecutingAssembly();
        foreach (var name in me.GetManifestResourceNames())
        {
            var path = Path.Combine(dir, name.Replace('/', '\\'));
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            using (var from = me.GetManifestResourceStream(name))
            using (var to = Create(path))
                from.CopyTo(to);
        }
    }

    // działającego .exe nie da się nadpisać, ale da się go przemianować
    static FileStream Create(string path)
    {
        try { return File.Create(path); }
        catch (Exception)
        {
            File.Delete(path + ".old");
            File.Move(path, path + ".old");
            return File.Create(path);
        }
    }

    static string FindPython()
    {
        for (int v = 313; v >= 310; v--)
        {
            var p = Path.Combine(Local, @"Programs\Python\Python" + v + @"\python.exe");
            if (File.Exists(p)) return p;
        }
        return null;
    }

    void Download(string url, string path, string what)
    {
        using (var web = new WebClient())
        {
            var done = new ManualResetEvent(false);
            Exception error = null;
            web.DownloadProgressChanged += (s, e) => Show("Pobieram " + what + ": " + e.ProgressPercentage + "%", e.ProgressPercentage / 100.0);
            web.DownloadFileCompleted += (s, e) => { error = e.Error; done.Set(); };
            web.DownloadFileAsync(new Uri(url), path);
            done.WaitOne();
            if (error != null) throw error;
        }
    }

    void Run(string file, string args, string what)
    {
        Show(what, -1);
        using (var p = Process.Start(new ProcessStartInfo(file, args) { UseShellExecute = false }))
        {
            p.WaitForExit();
            if (p.ExitCode != 0) throw new Exception(what + " nie powiodło się (kod " + p.ExitCode + ")");
        }
    }

    static bool OllamaUp()
    {
        try { using (var w = new WebClient()) w.DownloadString(OllamaApi + "/api/tags"); return true; }
        catch (WebException) { return false; }
    }

    void Pull(string model)
    {
        var request = (HttpWebRequest)WebRequest.Create(OllamaApi + "/api/pull");
        request.Method = "POST";
        request.ContentType = "application/json";
        request.Timeout = request.ReadWriteTimeout = 600000;
        var body = Encoding.UTF8.GetBytes("{\"model\":\"" + model + "\"}");
        using (var s = request.GetRequestStream()) s.Write(body, 0, body.Length);
        bool ok = false;
        using (var reader = new StreamReader(request.GetResponse().GetResponseStream()))
        {
            string line;
            while ((line = reader.ReadLine()) != null)
            {
                if (line.Contains("\"error\"")) throw new Exception(line);
                if (line.Contains("\"success\"")) ok = true;
                var total = Regex.Match(line, "\"total\":(\\d+)");
                var got = Regex.Match(line, "\"completed\":(\\d+)");
                if (total.Success && got.Success)
                {
                    double part = double.Parse(got.Groups[1].Value) / double.Parse(total.Groups[1].Value);
                    Show("Pobieram model " + model + ": " + (int)(part * 100) + "%", part);
                }
            }
        }
        if (!ok) throw new Exception("Pobieranie " + model + " przerwane. Uruchom instalator jeszcze raz.");
    }

    void InstallStudio(string python, List<string> parts)
    {
        const string script = "import sys, time, studio\nstudio.start_install(sys.argv[1:])\nwhile True:\n s = studio.status()\n print('%f|%s|%s' % (s['done'] / s['total'], s['step'], s['error'].replace(chr(10), ' ')), flush=True)\n if not s['running']: break\n time.sleep(1)\n";
        var file = Path.Combine(Target, "setup_studio.py");
        File.WriteAllText(file, script);
        var info = new ProcessStartInfo(python, "-u setup_studio.py " + string.Join(" ", parts.ToArray())) { UseShellExecute = false, RedirectStandardOutput = true, CreateNoWindow = true, WorkingDirectory = Target, StandardOutputEncoding = Encoding.UTF8 };
        info.EnvironmentVariables["PYTHONIOENCODING"] = "utf-8";
        string error = "";
        using (child = Process.Start(info))
        {
            string line;
            while ((line = child.StandardOutput.ReadLine()) != null)
            {
                var f = line.Split('|');
                if (f.Length < 3) continue;
                error = f[2];
                double part = double.Parse(f[0], System.Globalization.CultureInfo.InvariantCulture);
                Show("Studio AI: " + f[1] + " (" + (int)(part * 100) + "%)", part);
            }
            child.WaitForExit();
            if (child.ExitCode != 0 && error == "") error = "instalacja Studia przerwana";
        }
        File.Delete(file);
        if (error != "") throw new Exception("Studio AI: " + error);
    }

    static void Shortcut(string folder)
    {
        var type = Type.GetTypeFromProgID("WScript.Shell");
        dynamic shell = Activator.CreateInstance(type);
        dynamic link = shell.CreateShortcut(Path.Combine(folder, "Chicken AI Coding.lnk"));
        link.TargetPath = Path.Combine(Target, "ChickenAI.exe");
        link.Arguments = "";
        link.WorkingDirectory = Target;
        link.IconLocation = Path.Combine(Target, @"web\img\chicken.ico");
        link.Save();
    }

    void Install(List<string> models, List<string> parts)
    {
        try
        {
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            Show("Kopiuję aplikację…", 0);
            Extract(Target);

            var python = FindPython();
            if (python == null)
            {
                var setup = Path.Combine(Path.GetTempPath(), "python-setup.exe");
                Download("https://www.python.org/ftp/python/3.11.9/python-3.11.9-amd64.exe", setup, "Pythona");
                Run(setup, "/quiet InstallAllUsers=0 Include_launcher=0", "Instaluję Pythona");
                python = FindPython();
                if (python == null) throw new Exception("Nie znalazłem Pythona po instalacji");
            }

            if (models.Count > 0)
            {
                var ollama = Path.Combine(Local, @"Programs\Ollama\ollama.exe");
                if (!File.Exists(ollama) && !OllamaUp())
                {
                    var setup = Path.Combine(Path.GetTempPath(), "OllamaSetup.exe");
                    Download("https://ollama.com/download/OllamaSetup.exe", setup, "Ollamę");
                    Run(setup, "/VERYSILENT /NORESTART", "Instaluję Ollamę");
                }
                if (!OllamaUp())
                {
                    Process.Start(new ProcessStartInfo(ollama, "serve") { UseShellExecute = false, CreateNoWindow = true });
                    for (int i = 0; i < 30 && !OllamaUp(); i++) Thread.Sleep(1000);
                }
                foreach (var m in models) Pull(m);
            }

            if (parts.Count > 0) InstallStudio(python, parts);

            Shortcut(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory));
            Shortcut(Environment.GetFolderPath(Environment.SpecialFolder.Programs));
            Show("Gotowe! 🐔 Skrót „Chicken AI Coding” jest na pulpicie.", 1);
            Process.Start(Path.Combine(Target, "ChickenAI.exe"));
        }
        catch (Exception e)
        {
            Show("Błąd: " + e.Message, -1);
            BeginInvoke((Action)(() => { go.Text = "Spróbuj jeszcze raz (dokończy pobieranie)"; Lock(false); }));
        }
    }

    [STAThread]
    static void Main(string[] args)
    {
        if (args.Length == 2 && args[0] == "/tylko-pliki") { Extract(args[1]); return; }
        Application.EnableVisualStyles();
        Application.Run(new Setup());
    }
}
