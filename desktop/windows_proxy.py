"""Windows per-user proxy toggle for FocusForge. No admin rights needed.

Writes HKCU WinINET settings (the same ones Windows Settings, Proxy uses).
Chrome, Edge and many Electron apps honour these. Always restores the
previous values on exit, including on Ctrl+C or crash of this script.

Usage (Windows only):
    python windows_proxy_toggle.py on 127.0.0.1:8899
    python windows_proxy_toggle.py off
    python windows_proxy_toggle.py status

This file is never run on Linux; it is syntax-checked only.
"""
import sys

KEY_PATH = r"Software\Microsoft\Windows\CurrentVersion\Internet Settings"


def _open_key(write=False):
    import winreg  # Windows only, imported lazily so Linux can parse this file

    access = winreg.KEY_READ | (winreg.KEY_SET_VALUE if write else 0)
    return winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY_PATH, 0, access)


def _get(key, name, default=None):
    import winreg

    try:
        return winreg.QueryValueEx(key, name)[0]
    except FileNotFoundError:
        return default


def read_state():
    """Return current (ProxyEnable, ProxyServer, ProxyOverride)."""
    with _open_key() as key:
        return (
            _get(key, "ProxyEnable", 0),
            _get(key, "ProxyServer", ""),
            _get(key, "ProxyOverride", ""),
        )


def _write_state(enable, server, override):
    import winreg

    with _open_key(write=True) as key:
        winreg.SetValueEx(key, "ProxyEnable", 0, winreg.REG_DWORD, int(enable))
        winreg.SetValueEx(key, "ProxyServer", 0, winreg.REG_SZ, server or "")
        winreg.SetValueEx(key, "ProxyOverride", 0, winreg.REG_SZ, override or "")
    _notify_windows()


def _notify_windows():
    """Tell WinINET the settings changed so apps pick them up without restart."""
    import ctypes

    INTERNET_OPTION_SETTINGS_CHANGED = 39
    INTERNET_OPTION_REFRESH = 37
    wininet = ctypes.windll.wininet
    wininet.InternetSetOptionW(None, INTERNET_OPTION_SETTINGS_CHANGED, None, 0)
    wininet.InternetSetOptionW(None, INTERNET_OPTION_REFRESH, None, 0)


class ProxySession:
    """Context manager: point Windows at the local proxy, restore on exit.

    The previous values are saved before any change and written back in
    __exit__, so a crash, Ctrl+C or normal session end all restore them.
    """

    def __init__(self, proxy_address):
        self.proxy_address = proxy_address
        self.previous = None

    def __enter__(self):
        self.previous = read_state()
        # <local> keeps intranet/localhost traffic off the proxy.
        _write_state(1, self.proxy_address, "<local>")
        return self

    def __exit__(self, exc_type, exc, tb):
        if self.previous is not None:
            _write_state(*self.previous)
        return False


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if sys.platform != "win32":
        print("Windows only. Nothing changed.")
        return 1
    command = argv[0] if argv else "status"
    if command == "status":
        enable, server, override = read_state()
        print(f"ProxyEnable={enable} ProxyServer={server!r} ProxyOverride={override!r}")
    elif command == "on":
        address = argv[1] if len(argv) > 1 else "127.0.0.1:8899"
        print("Previous state:", read_state())
        print(f"Setting proxy to {address}. Press Enter or Ctrl+C to restore.")
        try:
            with ProxySession(address):
                input()
        except KeyboardInterrupt:
            pass
        print("Restored:", read_state())
    elif command == "off":
        _write_state(0, "", "")
        print("Proxy disabled:", read_state())
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
