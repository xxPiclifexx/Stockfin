// Opens Stockfin in the browser: a tiny web server for the "web" folder beside this program.
// It answers only this computer (127.0.0.1). License: GNU GPL v3
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <windows.h>
#include <shellapi.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
static wchar_t root[4096];
static const char *type(const char *p) {
    const char *e = strrchr(p, '.');
    if (!e) return "application/octet-stream";
    if (!strcmp(e, ".html")) return "text/html; charset=utf-8";
    if (!strcmp(e, ".js")) return "text/javascript; charset=utf-8";
    if (!strcmp(e, ".wasm")) return "application/wasm";
    if (!strcmp(e, ".txt") || !strcmp(e, ".md")) return "text/plain; charset=utf-8";
    return "application/octet-stream";
}
static int all(SOCKET s, const char *b, int n) {
    while (n > 0) { int k = send(s, b, n, 0); if (k <= 0) return 0; b += k; n -= k; }
    return 1;
}
static const char *common = "Cross-Origin-Opener-Policy: same-origin\r\nCross-Origin-Embedder-Policy: require-corp\r\n"
                            "Cross-Origin-Resource-Policy: same-origin\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n";
static void nope(SOCKET s, const char *what) {
    char h[700]; int n = sprintf(h, "HTTP/1.1 %s\r\nContent-Type: text/plain\r\nContent-Length: %d\r\n%s\r\n%s", what, (int) strlen(what), common, what);
    all(s, h, n);
}
static void serve(SOCKET s) {
    char req[8192]; int n = 0;
    DWORD wait = 15000; setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, (char *) &wait, sizeof wait);
    while (n < (int) sizeof req - 1) {
        int k = recv(s, req + n, sizeof req - 1 - n, 0);
        if (k <= 0) return;
        n += k; req[n] = 0;
        if (strstr(req, "\r\n\r\n")) break;
    }
    int head = !strncmp(req, "HEAD ", 5);
    if (!head && strncmp(req, "GET ", 4)) { nope(s, "405 Method Not Allowed"); return; }
    char *p = req + (head ? 5 : 4), *e = p + strcspn(p, " ?#\r\n");
    *e = 0;
    if (!strcmp(p, "/")) p = "/index.html";
    // only plain names below the folder
    if (*p != '/' || strstr(p, "..") || p[strspn(p, "/abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.")]) { nope(s, "404 Not Found"); return; }
    wchar_t f[8192]; int i = lstrlenW(root);
    if (i + strlen(p) > 8000) { nope(s, "404 Not Found"); return; }
    lstrcpyW(f, root);
    for (char *c = p; *c; c++) f[i++] = *c == '/' ? L'\\' : (wchar_t) *c;
    f[i] = 0;
    HANDLE h = CreateFileW(f, GENERIC_READ, FILE_SHARE_READ, 0, OPEN_EXISTING, FILE_FLAG_SEQUENTIAL_SCAN, 0);
    if (h == INVALID_HANDLE_VALUE) { nope(s, "404 Not Found"); return; }
    LARGE_INTEGER z; GetFileSizeEx(h, &z);
    char out[1024]; n = sprintf(out, "HTTP/1.1 200 OK\r\nContent-Type: %s\r\nContent-Length: %lld\r\nCache-Control: no-cache\r\n%s\r\n", type(p), (long long) z.QuadPart, common);
    if (all(s, out, n) && !head) {
        char *b = malloc(1 << 18); DWORD k;
        while (b && ReadFile(h, b, 1 << 18, &k, 0) && k && all(s, b, k));
        free(b);
    }
    CloseHandle(h);
}
static DWORD WINAPI one(void *v) { SOCKET s = (SOCKET) v; serve(s); shutdown(s, SD_SEND); char t[256]; while (recv(s, t, 256, 0) > 0); closesocket(s); return 0; }
static DWORD WINAPI loop(void *v) {
    for (;;) {
        SOCKET s = accept((SOCKET) v, 0, 0);
        if (s == INVALID_SOCKET) { Sleep(20); continue; }
        HANDLE t = CreateThread(0, 0, one, (void *) s, 0, 0);
        if (t) CloseHandle(t); else closesocket(s);
    }
}
int WINAPI wWinMain(HINSTANCE a, HINSTANCE b, PWSTR args, int d) {
    WSADATA w; WSAStartup(0x202, &w);
    int n = GetModuleFileNameW(0, root, 4000);
    while (n && root[n - 1] != L'\\') n--;
    root[n] = 0; lstrcatW(root, L"web");
    wchar_t t[4200]; lstrcpyW(t, root); lstrcatW(t, L"\\net\\net-7.bin");
    if (GetFileAttributesW(t) == INVALID_FILE_ATTRIBUTES) {
        MessageBoxW(0, L"The \"web\" folder isn't next to this program.\n\nRight-click the zip, choose Extract All, then start Stockfin Web from the folder that opens.", L"Stockfin Web", MB_ICONWARNING);
        return 1;
    }
    SOCKET s = socket(AF_INET, SOCK_STREAM, 0);
    struct sockaddr_in in = {0}; in.sin_family = AF_INET; in.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    int port, ok = 0; BOOL yes = 1; setsockopt(s, SOL_SOCKET, SO_EXCLUSIVEADDRUSE, (char *) &yes, sizeof yes);
    for (port = 8640; port < 8660 && !ok; port++) { in.sin_port = htons(port); ok = !bind(s, (struct sockaddr *) &in, sizeof in); }
    port--;
    if (!ok || listen(s, 64)) { MessageBoxW(0, L"Windows didn't let Stockfin Web open a local port.", L"Stockfin Web", MB_ICONERROR); return 1; }
    CreateThread(0, 0, loop, (void *) s, 0, 0);
    wchar_t url[64], msg[400]; wsprintfW(url, L"http://127.0.0.1:%d/", port);
    if (!wcsstr(args, L"--quiet")) ShellExecuteW(0, L"open", url, 0, 0, SW_SHOWNORMAL);
    wsprintfW(msg, L"Stockfin is open in your browser at %s\n\nKeep this window while you play. Press OK to close Stockfin.", url);
    MessageBoxW(0, msg, L"Stockfin Web", MB_ICONINFORMATION);
    return 0;
}
