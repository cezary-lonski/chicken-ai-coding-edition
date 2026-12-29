// ChickenAI.exe - własne okno aplikacji: aktualizuje, uruchamia serwer i pokazuje go w WebView2.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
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
    static bool restart;
    // wbudowana przeglądarka: panel z prawej, z osobnym profilem (bez kont i haseł użytkownika)
    static readonly Color Cream = Color.FromArgb(243, 237, 224);
    readonly Panel pane = new Panel { Dock = DockStyle.Right, Visible = false, BackColor = Color.FromArgb(243, 237, 224) };
    readonly Splitter splitter = new Splitter { Dock = DockStyle.Right, Width = 6, Visible = false, BackColor = Color.FromArgb(243, 237, 224) };
    readonly WebView2 bar = new WebView2 { Dock = DockStyle.Top };  // karty i adres: web/browser.html
    readonly Panel frame = new Panel { Dock = DockStyle.Fill, Padding = new Padding(4, 2, 10, 10) };
    readonly Panel host = new Panel { Dock = DockStyle.Fill, BackColor = Color.White };
    readonly List<WebView2> tabs = new List<WebView2>();
    int active;
    CoreWebView2Environment siteEnv;
    Task siteReady;

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int command);
    [StructLayout(LayoutKind.Sequential)] struct FlashInfo { public uint size; public IntPtr window; public uint flags, count, timeout; }
    [DllImport("user32.dll")] static extern bool FlashWindowEx(ref FlashInfo info);
    // wysuwanie przeglądarki
    readonly System.Windows.Forms.Timer slide = new System.Windows.Forms.Timer { Interval = 15 };
    readonly Stopwatch slideClock = new Stopwatch();
    readonly HashSet<object> loading = new HashSet<object>();
    int siteWidth, slideFrom, slideTo;
    bool showing;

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
        slide.Tick += Slide;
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
        var built = File.GetLastWriteTimeUtc(Application.ExecutablePath);
        using (var update = Python("updater.py", Progress))
            if (!update.WaitForExit(120000)) update.Kill();
            else update.WaitForExit();  // doczytaj ostatnie linijki
        // animacja nie może tylko mignąć, a "Zainstalowano" ma dać się przeczytać
        Thread.Sleep(newVersion != null ? 1500 : (int)Math.Max(0, 1200 - clock.ElapsedMilliseconds));
        Splash("check", "Uruchamiam Chicken AI…", "", 0);
        // aktualizacja podmieniła też to okno: stary program nie zna nowych poleceń, więc startuje od nowa
        if (File.GetLastWriteTimeUtc(Application.ExecutablePath) != built) { restart = true; return null; }
        Python("app.py --no-window");
        started = true;
        for (int i = 0; i < 60; i++)
        {
            if (Get("api/version") != null) return null;
            Thread.Sleep(500);
        }
        return "Aplikacja nie wystartowała. Uruchom instalator jeszcze raz.";
    }

    const string NewTabPage = "<!DOCTYPE html><meta charset=utf-8><title>Nowa karta</title><body style='margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:#fbf7ee;color:#33261a;font:16px Segoe UI,sans-serif'><h1 style='margin:0'>Chicken AI</h1><form action='https://duckduckgo.com/' style='width:min(440px,80vw)'><input name=q autofocus placeholder='Szukaj w internecie' style='box-sizing:border-box;width:100%;height:46px;border-radius:23px;border:1.5px solid #e4dac3;padding:0 20px;font:inherit;outline-color:#fdb913'></form>";

    static void Round(Control control, int radius)
    {
        if (control.Width <= radius * 2 || control.Height <= radius * 2) return;
        int d = radius * 2;
        using (var path = new GraphicsPath())
        {
            path.AddArc(0, 0, d, d, 180, 90);
            path.AddArc(control.Width - d, 0, d, d, 270, 90);
            path.AddArc(control.Width - d, control.Height - d, d, d, 0, 90);
            path.AddArc(0, control.Height - d, d, d, 90, 90);
            path.CloseFigure();
            control.Region = new Region(path);
        }
    }

    async Task PrepareSite()
    {
        float scale;
        using (var g = CreateGraphics()) scale = g.DpiX / 96f;
        bar.Height = (int)(90 * scale);
        host.Resize += (s, e) => Round(host, (int)(14 * scale));
        frame.Controls.Add(host);
        // ostatni dodany dokuje się pierwszy
        pane.Controls.Add(frame);
        pane.Controls.Add(bar);
        siteEnv = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Local, @"ChickenAICoding\przegladarka"));
        await bar.EnsureCoreWebView2Async(siteEnv);
        bar.CoreWebView2.SetVirtualHostNameToFolderMapping("chicken.splash", Path.Combine(Dir, "web"), CoreWebView2HostResourceAccessKind.Allow);
        bar.CoreWebView2.WebMessageReceived += (s, e) =>
        {
            if (!e.Source.StartsWith("https://chicken.splash/browser.html")) return;
            var message = e.TryGetWebMessageAsString();
            BeginInvoke(new Action(async () => await Command(message)));
        };
        bar.CoreWebView2.Navigate("https://chicken.splash/browser.html");
        await NewTab("");
    }

    // przyciski z paska przeglądarki
    async Task Command(string message)
    {
        var colon = message.IndexOf(':');
        var name = colon < 0 ? message : message.Substring(0, colon);
        var value = colon < 0 ? "" : message.Substring(colon + 1);
        int n;
        bool tab = int.TryParse(value, out n) && n >= 0 && n < tabs.Count;
        var core = tabs.Count > 0 ? tabs[active].CoreWebView2 : null;
        if (name == "ready") Push();
        else if (name == "new") await NewTab("");
        else if (name == "tab" && tab) Choose(n);
        else if (name == "close" && tab) await CloseTab(n);
        else if (name == "hide") ShowSite(false);
        else if (core == null) return;
        else if (name == "back") core.GoBack();
        else if (name == "forward") core.GoForward();
        else if (name == "reload") core.Reload();
        else if (name == "go")
        {
            var text = value.Trim();
            if (text.Length == 0) return;
            if (!text.StartsWith("http://") && !text.StartsWith("https://"))
                text = text.Contains(".") && !text.Contains(" ") ? "https://" + text : "https://duckduckgo.com/?q=" + Uri.EscapeDataString(text);
            Open(text);
        }
    }

    async Task NewTab(string url)
    {
        if (tabs.Count >= 8) { Open(url); return; }
        var tab = new WebView2 { Dock = DockStyle.Fill };
        host.Controls.Add(tab);
        tabs.Add(tab);
        Choose(tabs.Count - 1);
        await tab.EnsureCoreWebView2Async(siteEnv);
        var core = tab.CoreWebView2;
        core.NewWindowRequested += (s, e) =>
        {
            e.Handled = true;
            var target = e.Uri;
            if (target.StartsWith("https://") || target.StartsWith("http://")) BeginInvoke(new Action(async () => await NewTab(target)));
        };
        // strony z internetu nie mają czego szukać w samej aplikacji
        core.NavigationStarting += (s, e) => { if (e.Uri.Contains("//127.0.0.1:8737") || e.Uri.Contains("//localhost:8737")) e.Cancel = true; };
        core.NavigationStarting += (s, e) => { if (!e.Cancel) { loading.Add(core); Push(); } };
        core.NavigationCompleted += (s, e) => { loading.Remove(core); Push(); };
        core.SourceChanged += (s, e) => Push();
        core.HistoryChanged += (s, e) => Push();
        core.DocumentTitleChanged += (s, e) => Push();
        if (url.StartsWith("https://") || url.StartsWith("http://")) core.Navigate(url);
        else core.NavigateToString(NewTabPage);
        Push();
    }

    void Choose(int n)
    {
        active = n;
        for (int i = 0; i < tabs.Count; i++) tabs[i].Visible = i == n;
        tabs[n].BringToFront();
        Push();
    }

    async Task CloseTab(int n)
    {
        var tab = tabs[n];
        tabs.RemoveAt(n);
        host.Controls.Remove(tab);
        tab.Dispose();
        if (tabs.Count == 0)  // zamknięcie ostatniej karty chowa przeglądarkę
        {
            ShowSite(false);
            await NewTab("");
        }
        else Choose(Math.Min(active > n ? active - 1 : active, tabs.Count - 1));
    }

    static string Quote(string text)
    {
        var quoted = new System.Text.StringBuilder("\"");
        foreach (var c in text ?? "")
            if (c == '"' || c == '\\') quoted.Append('\\').Append(c);
            else if (c < ' ') quoted.Append(' ');
            else quoted.Append(c);
        return quoted.Append('"').ToString();
    }

    string Titles()
    {
        var titles = new List<string>();
        foreach (var tab in tabs)
        {
            var core = tab.CoreWebView2;
            titles.Add(Quote(core == null || core.DocumentTitle == "" || core.Source == "about:blank" ? "Nowa karta" : core.DocumentTitle));
        }
        return "[" + string.Join(",", titles.ToArray()) + "]";
    }

    void Push()
    {
        if (bar.CoreWebView2 == null || tabs.Count == 0) return;
        var core = tabs[active].CoreWebView2;
        var url = core == null || core.Source == "about:blank" ? "" : core.Source;
        bar.CoreWebView2.PostWebMessageAsString("{\"tabs\":" + Titles() + ",\"active\":" + active + ",\"url\":" + Quote(url)
            + ",\"back\":" + (core != null && core.CanGoBack ? "true" : "false")
            + ",\"forward\":" + (core != null && core.CanGoForward ? "true" : "false")
            + ",\"loading\":" + (core != null && loading.Contains(core) ? "true" : "false") + "}");
    }

    void ShowSite(bool show)
    {
        if (show == showing) return;
        showing = show;
        if (!show && !slide.Enabled) siteWidth = pane.Width;  // szerokość ustawiona przez użytkownika wraca
        if (show && !pane.Visible) { pane.Width = 1; pane.Visible = splitter.Visible = true; }
        slideFrom = pane.Width;
        slideTo = !show ? 1 : siteWidth > 1 ? siteWidth : ClientSize.Width * 45 / 100;
        slideClock.Restart();
        slide.Start();
    }

    void Slide(object sender, EventArgs e)
    {
        var t = Math.Min(1.0, slideClock.ElapsedMilliseconds / 220.0);
        pane.Width = slideFrom + (int)((slideTo - slideFrom) * (1 - Math.Pow(1 - t, 3)));
        if (t < 1) return;
        slide.Stop();
        if (!showing) pane.Visible = splitter.Visible = false;
    }

    void Open(string url)
    {
        if (tabs.Count > 0 && tabs[active].CoreWebView2 != null && (url.StartsWith("https://") || url.StartsWith("http://")))
            tabs[active].CoreWebView2.Navigate(url);
    }

    async Task Browse(string url)
    {
        ShowSite(true);
        if (siteReady == null) siteReady = PrepareSite();
        await siteReady;
        if (url.Length > 0) Open(url);
    }

    // AI steruje stroną w panelu: aplikacja przysyła {"id":1,"method":"…","params":{…}}, a tylko te polecenia wolno wykonać
    static readonly string[] Allowed = { "Runtime.evaluate", "Page.captureScreenshot", "Input.dispatchMouseEvent", "Input.dispatchKeyEvent", "Input.insertText", "Tabs.list", "Tabs.new", "Tabs.select", "Tabs.close" };

    async Task Control(string message)
    {
        var head = Regex.Match(message, "^\\{\"id\":(\\d+),\"method\":\"([A-Za-z.]+)\",\"params\":");
        if (!head.Success || Array.IndexOf(Allowed, head.Groups[2].Value) < 0) return;
        string id = head.Groups[1].Value, reply;
        try
        {
            await Browse("");
            var args = message.Substring(head.Length, message.Length - head.Length - 1);
            var method = head.Groups[2].Value;
            string result;
            if (method.StartsWith("Tabs."))
            {
                var url = Regex.Match(args, "\"url\":\"(https?://[^\"\\\\]*)\"");
                var n = Regex.Match(args, "\"n\":(\\d{1,3})");
                if (method == "Tabs.new") await NewTab(url.Success ? url.Groups[1].Value : "");
                if (method == "Tabs.close") await CloseTab(active);
                if (method == "Tabs.select" && n.Success && int.Parse(n.Groups[1].Value) < tabs.Count) Choose(int.Parse(n.Groups[1].Value));
                result = "{\"tabs\":" + Titles() + ",\"active\":" + active + "}";
            }
            else result = await tabs[active].CoreWebView2.CallDevToolsProtocolMethodAsync(method, args);
            reply = "{\"id\":" + id + ",\"result\":" + result + "}";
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
            if (restart) { saved = true; Close(); return; }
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
                if (message == "flash")  // odpowiedź gotowa, a okno w tle: mruga na pasku zadań
                {
                    var flash = new FlashInfo { window = Handle, flags = 14 };
                    flash.size = (uint)Marshal.SizeOf(flash);
                    FlashWindowEx(ref flash);
                    return;
                }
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
        if (restart) Process.Start(Application.ExecutablePath);  // dopiero po zwolnieniu blokady jednego okna
    }
}
