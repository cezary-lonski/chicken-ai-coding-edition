// ChickenAI.exe - własne okno aplikacji: aktualizuje, uruchamia serwer i pokazuje go w WebView2.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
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
    bool started;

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
        info.Text = "🐔 Sprawdzam aktualizacje…";
        Controls.Add(info);
        Shown += async (s, e) => await Start();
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

    static Process Python(string args)
    {
        var exe = "pythonw.exe";
        for (int v = 313; v >= 310; v--)
        {
            var p = Path.Combine(Local, @"Programs\Python\Python" + v + @"\pythonw.exe");
            if (File.Exists(p)) { exe = p; break; }
        }
        return Process.Start(new ProcessStartInfo(exe, args) { WorkingDirectory = Dir, UseShellExecute = false, CreateNoWindow = true });
    }

    string Server()
    {
        if (Get("") != null)  // serwer został po poprzednim razie: wyłącz go, żeby aktualizacja mogła wejść
        {
            Get("api/quit", "{}");
            for (int i = 0; i < 20 && Get("") != null; i++) Thread.Sleep(500);
            if (Get("") != null) return "W tle działa jeszcze stara wersja. Uruchom komputer ponownie i włącz aplikację.";
        }
        using (var update = Python("updater.py"))
            if (!update.WaitForExit(120000)) update.Kill();
        Python("app.py --no-window");
        started = true;
        for (int i = 0; i < 60; i++)
        {
            if (Get("api/version") != null) return null;
            Thread.Sleep(500);
        }
        return "Aplikacja nie wystartowała. Uruchom instalator jeszcze raz.";
    }

    async Task Start()
    {
        try
        {
            var problem = await Task.Run(() => Server());
            if (problem != null) { info.Text = problem; return; }
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Local, @"ChickenAICoding\okno"));
            Controls.Add(view);
            await view.EnsureCoreWebView2Async(env);
            // linki na zewnątrz otwierają się w zwykłej przeglądarce
            view.CoreWebView2.NewWindowRequested += (s, e) =>
            {
                e.Handled = true;
                if (e.Uri.StartsWith("https://") || e.Uri.StartsWith("http://")) Process.Start(e.Uri);
            };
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
