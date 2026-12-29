// ChickenAI.exe - własne okno aplikacji: aktualizuje, uruchamia serwer i pokazuje go w WebView2.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class ChickenAI : Form
{
    const string Url = "http://127.0.0.1:8737/";
    static readonly string Dir = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    readonly Label info = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 14) };
    bool started, saving, saved;
    string newVersion;  // ustawione, gdy updater znalazł nowsze wydanie
    // wbudowana przeglądarka: panel z prawej, z osobnym profilem (bez kont i haseł użytkownika)
    readonly Panel pane = new Panel { Dock = DockStyle.Right, Visible = false };
    readonly Splitter splitter = new Splitter { Dock = DockStyle.Right, Width = 6, Visible = false, BackColor = Color.FromArgb(228, 218, 195) };
    readonly WebView2 site = new WebView2 { Dock = DockStyle.Fill };
    readonly TextBox address = new TextBox { Dock = DockStyle.Fill, Font = new Font("Segoe UI", 11) };
    Task siteReady;

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int command);

    ChickenAI()
    {
        Text = "Chicken AI Coding";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        var screen = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1600, screen.Width * 9 / 10), Math.Min(1000, screen.Height * 9 / 10));
        MinimumSize = new Size(700, 500);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(253, 243, 230);
        info.Text = "Sprawdzam aktualizacje…";
        Controls.Add(info);
        Shown += async (s, e) => await Start();
        // usypianie: Windows daje tylko chwilę, więc reszta dośle się po obudzeniu
        Microsoft.Win32.SystemEvents.PowerModeChanged += (s, e) =>
        {
            if (e.Mode != Microsoft.Win32.PowerModes.StatusChange && !IsDisposed)
                BeginInvoke(new Action(() => { if (view.CoreWebView2 != null) view.CoreWebView2.ExecuteScriptAsync("window.chickenSync && window.chickenSync()"); }));
        };
        FormClosing += async (s, e) =>
        {
            if (saved || view.CoreWebView2 == null) return;
            e.Cancel = true;
            if (saving) return;
            saving = true;
            // ostatnia kopia projektu w chmurze, najwyżej 20 sekund
            try
            {
                await view.CoreWebView2.ExecuteScriptAsync("window.chickenSynced = false; Promise.resolve(window.chickenSync && window.chickenSync()).finally(() => window.chickenSynced = true)");
                for (int i = 0; i < 40 && await view.CoreWebView2.ExecuteScriptAsync("window.chickenSynced") != "true"; i++) await Task.Delay(500);
            }
            catch (Exception) { }
            saved = true;
            BeginInvoke(new Action(Close));
        };
        FormClosed += (s, e) => { if (started) Get("api/quit", "{}"); };
    }

    static string Get(string path, string post = null)
    {
        try
        {
            using (var web = new WebClient())
            {
                web.Encoding = System.Text.Encoding.UTF8;
                if (post == null) return web.DownloadString(Url + path);
                web.Headers["Content-Type"] = "application/json";
                return web.UploadString(Url + path, post);
            }
        }
        catch (WebException) { return null; }
    }

    // linijki z updater.py: NEW wersja, PERCENT liczba, DONE wersja, FAIL
    void Progress(string line)
    {
        var words = (line ?? "").Split(' ');
        int percent;
        if (words[0] == "NEW" && words.Length > 1)
        {
            newVersion = words[1] + " beta";
            Splash("install", "Instaluję aktualizację " + newVersion, "Nie zamykaj aplikacji", 0);
        }
        else if (words[0] == "PERCENT" && words.Length > 1 && int.TryParse(words[1], out percent))
            Splash("install", "Instaluję aktualizację " + newVersion, percent + "%", percent);
        else if (words[0] == "DONE")
            Splash("done", "Zainstalowano " + newVersion, "", 100);
        else if (words[0] == "FAIL" && newVersion != null)
            Splash("check", "Nie udało się zainstalować aktualizacji", "Uruchamiam obecną wersję", 0);
    }

    // tytuł i opis nie mogą zawierać apostrofów: trafiają do skryptu strony
    void Splash(string state, string title, string note, int percent)
    {
        if (IsDisposed) return;
        try
        {
            BeginInvoke(new Action(() =>
            {
                info.Text = title;
                if (view.CoreWebView2 != null)
                    view.CoreWebView2.ExecuteScriptAsync("window.show && show('" + state + "', '" + title.Replace("'", "") + "', '" + note + "', " + percent + ")");
            }));
        }
        catch (InvalidOperationException) { }  // okno właśnie się zamyka
    }

    static Process Python(string args, Action<string> output = null)
    {
        var exe = "pythonw.exe";
        for (int v = 313; v >= 310; v--)
        {
            var p = Path.Combine(Local, @"Programs\Python\Python" + v + @"\pythonw.exe");
            if (File.Exists(p)) { exe = p; break; }
        }
        var process = Process.Start(new ProcessStartInfo(exe, args) { WorkingDirectory = Dir, UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = output != null });
        if (output != null)
        {
            process.OutputDataReceived += (s, e) => output(e.Data);
            process.BeginOutputReadLine();
        }
        return process;
    }

    string Server()
    {
        if (Get("") != null)  // serwer został po poprzednim razie: wyłącz go, żeby aktualizacja mogła wejść
        {
            Get("api/quit", "{}");
            for (int i = 0; i < 20 && Get("") != null; i++) Thread.Sleep(500);
            if (Get("") != null) return "W tle działa jeszcze stara wersja. Uruchom komputer ponownie i włącz aplikację.";
        }
        var clock = Stopwatch.StartNew();
        using (var update = Python("updater.py", Progress))
            if (!update.WaitForExit(120000)) update.Kill();
            else update.WaitForExit();  // doczytaj ostatnie linijki
        // animacja nie może tylko mignąć, a "Zainstalowano" ma dać się przeczytać
        Thread.Sleep(newVersion != null ? 1500 : (int)Math.Max(0, 1200 - clock.ElapsedMilliseconds));
        Splash("check", "Uruchamiam Chicken AI…", "", 0);
        Python("app.py --no-window");
        started = true;
        for (int i = 0; i < 60; i++)
        {
            if (Get("api/version") != null) return null;
            Thread.Sleep(500);
        }
        return "Aplikacja nie wystartowała. Uruchom instalator jeszcze raz.";
    }

    static Button Tool(string text, DockStyle dock, Action click)
    {
        var b = new Button { Text = text, Dock = dock, Width = 40, FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 11) };
        b.FlatAppearance.BorderSize = 0;
        b.Click += (s, e) => click();
        return b;
    }

    async Task PrepareSite()
    {
        var bar = new Panel { Dock = DockStyle.Top, Height = 40, Padding = new Padding(6), BackColor = Color.FromArgb(243, 237, 224) };
        // ostatni dodany dokuje się pierwszy
        bar.Controls.Add(address);
        bar.Controls.Add(Tool("⟳", DockStyle.Left, () => site.CoreWebView2.Reload()));
        bar.Controls.Add(Tool("→", DockStyle.Left, () => site.CoreWebView2.GoForward()));
        bar.Controls.Add(Tool("←", DockStyle.Left, () => site.CoreWebView2.GoBack()));
        bar.Controls.Add(Tool("✕", DockStyle.Right, () => ShowSite(false)));
        pane.Controls.Add(site);
        pane.Controls.Add(bar);
        var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Local, @"ChickenAICoding\przegladarka"));
        await site.EnsureCoreWebView2Async(env);
        var core = site.CoreWebView2;
        core.NewWindowRequested += (s, e) => { e.Handled = true; Open(e.Uri); };
        // strony z internetu nie mają czego szukać w samej aplikacji
        core.NavigationStarting += (s, e) => { if (e.Uri.Contains("//127.0.0.1:8737") || e.Uri.Contains("//localhost:8737")) e.Cancel = true; };
        core.SourceChanged += (s, e) => { address.Text = core.Source == "about:blank" ? "" : core.Source; };
        address.KeyDown += (s, e) =>
        {
            if (e.KeyCode != Keys.Enter) return;
            e.SuppressKeyPress = true;
            var text = address.Text.Trim();
            if (text.Length == 0) return;
            if (!text.StartsWith("http://") && !text.StartsWith("https://"))
                text = text.Contains(".") && !text.Contains(" ") ? "https://" + text : "https://duckduckgo.com/?q=" + Uri.EscapeDataString(text);
            Open(text);
        };
    }

    void ShowSite(bool show)
    {
        if (show && !pane.Visible) pane.Width = ClientSize.Width * 45 / 100;
        pane.Visible = splitter.Visible = show;
    }

    void Open(string url)
    {
        if (url.StartsWith("https://") || url.StartsWith("http://")) site.CoreWebView2.Navigate(url);
    }

    async Task Browse(string url)
    {
        ShowSite(true);
        if (siteReady == null) siteReady = PrepareSite();
        await siteReady;
        if (url.Length > 0) Open(url);
    }

    // AI steruje stroną w panelu: aplikacja przysyła {"id":1,"method":"…","params":{…}}, a tylko te polecenia wolno wykonać
    static readonly string[] Allowed = { "Runtime.evaluate", "Page.captureScreenshot", "Input.dispatchMouseEvent", "Input.dispatchKeyEvent", "Input.insertText" };

    async Task Control(string message)
    {
        var head = Regex.Match(message, "^\\{\"id\":(\\d+),\"method\":\"([A-Za-z.]+)\",\"params\":");
        if (!head.Success || Array.IndexOf(Allowed, head.Groups[2].Value) < 0) return;
        string id = head.Groups[1].Value, reply;
        try
        {
            await Browse("");
            var args = message.Substring(head.Length, message.Length - head.Length - 1);
            reply = "{\"id\":" + id + ",\"result\":" + await site.CoreWebView2.CallDevToolsProtocolMethodAsync(head.Groups[2].Value, args) + "}";
        }
        catch (Exception x) { reply = "{\"id\":" + id + ",\"error\":\"" + x.Message.Replace("\\", " ").Replace("\"", "'").Replace("\r", " ").Replace("\n", " ") + "\"}"; }
        view.CoreWebView2.PostWebMessageAsString(reply);
    }

    async Task Start()
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Local, @"ChickenAICoding\okno"));
            Controls.Add(view);
            await view.EnsureCoreWebView2Async(env);
            // ekran startowy z plików na dysku, zanim ruszy serwer
            var loaded = new TaskCompletionSource<bool>();
            view.CoreWebView2.NavigationCompleted += (s, e) => loaded.TrySetResult(e.IsSuccess);
            view.CoreWebView2.SetVirtualHostNameToFolderMapping("chicken.splash", Path.Combine(Dir, "web"), CoreWebView2HostResourceAccessKind.Allow);
            view.CoreWebView2.Navigate("https://chicken.splash/splash.html");
            view.BringToFront();
            await Task.WhenAny(loaded.Task, Task.Delay(5000));
            var problem = await Task.Run(() => Server());
            if (problem != null) { info.Text = problem; info.BringToFront(); return; }
            // linki na zewnątrz otwierają się w zwykłej przeglądarce
            view.CoreWebView2.NewWindowRequested += (s, e) =>
            {
                e.Handled = true;
                if (e.Uri.StartsWith("https://") || e.Uri.StartsWith("http://")) Process.Start(e.Uri);
            };
            // aplikacja wie, że to okno ma przeglądarkę, i tylko od niej przyjmuje prośby
            await view.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync("window.chickenBrowser = true");
            view.CoreWebView2.WebMessageReceived += async (s, e) =>
            {
                var message = e.TryGetWebMessageAsString();
                if (!e.Source.StartsWith(Url)) return;
                if (message.StartsWith("cdp:")) { await Control(message.Substring(4)); return; }
                if (!message.StartsWith("browser:")) return;
                try { await Browse(message.Substring(8)); }
                catch (Exception x) { MessageBox.Show(this, "Przeglądarka nie wystartowała: " + x.Message); }
            };
            Controls.Add(splitter);
            Controls.Add(pane);
            view.CoreWebView2.Navigate(Url);
            view.BringToFront();
        }
        catch (Exception e) { info.Text = "Błąd: " + e.Message; info.BringToFront(); }
    }

    [STAThread]
    static void Main()
    {
        bool first;
        using (new Mutex(true, "ChickenAICoding", out first))
        {
            if (!first)
            {
                foreach (var p in Process.GetProcessesByName("ChickenAI"))
                    if (p.Id != Process.GetCurrentProcess().Id) { ShowWindow(p.MainWindowHandle, 9); SetForegroundWindow(p.MainWindowHandle); }
                return;
            }
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            Application.Run(new ChickenAI());
        }
    }
}
