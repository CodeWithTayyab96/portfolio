"""FocusForge no-admin local proxy filter prototype.

Plain HTTP proxy + HTTPS CONNECT tunnel. Blocked hosts get 403 before any
upstream connection is made. Everything else is forwarded untouched, no TLS
interception, no certificate, no admin rights.

Run:  python3 proxy_filter.py [--port 8899] [--block-youtube]
"""
import argparse
import select
import socket
import socketserver
import sys
from urllib.parse import urlparse

# Social domains blocked by default. Subdomains are matched too.
DEFAULT_BLOCKED = [
    "instagram.com",
    "facebook.com",
    "fbcdn.net",
    "x.com",
    "twitter.com",
    "twimg.com",
    "tiktok.com",
    "tiktokcdn.com",
]
YOUTUBE_BLOCKED = ["youtube.com", "youtu.be", "googlevideo.com"]


def is_blocked(host, blocked):
    host = (host or "").strip().lower().rstrip(".")
    return any(host == d or host.endswith("." + d) for d in blocked)


def split_host_port(authority, default_port):
    authority = authority.strip()
    if authority.startswith("["):  # IPv6 literal
        end = authority.find("]")
        host = authority[1:end]
        rest = authority[end + 1:]
        port = int(rest[1:]) if rest.startswith(":") and rest[1:] else default_port
        return host, port
    if ":" in authority:
        host, _, port = authority.rpartition(":")
        return host, int(port) if port else default_port
    return authority, default_port


class ProxyHandler(socketserver.StreamRequestHandler):
    timeout = 30

    def handle(self):
        try:
            request_line = self.rfile.readline(65536).decode("iso-8859-1").strip()
            if not request_line:
                return
            parts = request_line.split()
            if len(parts) < 2:
                return self._reply(400, "Bad Request")
            method, target = parts[0].upper(), parts[1]
            headers = self._read_headers()
            if method == "CONNECT":
                self._handle_connect(target)
            else:
                self._handle_http(method, target, headers)
        except (ConnectionError, socket.timeout, OSError, ValueError):
            pass

    def _read_headers(self):
        headers = []
        while True:
            line = self.rfile.readline(65536).decode("iso-8859-1")
            if line in ("\r\n", "\n", ""):
                return headers
            headers.append(line.rstrip("\r\n"))

    def _reply(self, code, reason, body=b""):
        head = (
            f"HTTP/1.1 {code} {reason}\r\n"
            f"Content-Length: {len(body)}\r\n"
            "Connection: close\r\n\r\n"
        ).encode()
        self.connection.sendall(head + body)

    def _blocked(self, host):
        body = f"FocusForge: {host} is blocked during focus.\n".encode()
        self._reply(403, "Forbidden", body)
        print(f"BLOCK {host}", flush=True)

    def _handle_connect(self, authority):
        host, port = split_host_port(authority, 443)
        if is_blocked(host, self.server.blocked):
            return self._blocked(host)
        print(f"ALLOW CONNECT {host}:{port}", flush=True)
        try:
            upstream = socket.create_connection((host, port), timeout=15)
        except OSError:
            return self._reply(502, "Bad Gateway")
        self.connection.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
        self._tunnel(upstream)

    def _handle_http(self, method, target, headers):
        parsed = urlparse(target)
        if not parsed.hostname:
            return self._reply(400, "Bad Request")
        host, port = parsed.hostname, parsed.port or 80
        if is_blocked(host, self.server.blocked):
            return self._blocked(host)
        print(f"ALLOW {method} {host}:{port}", flush=True)
        path = parsed.path or "/"
        if parsed.query:
            path += "?" + parsed.query
        kept = [
            h for h in headers
            if not h.lower().startswith(("proxy-connection:", "connection:"))
        ]
        body = b""
        for h in headers:
            if h.lower().startswith("content-length:"):
                body = self.rfile.read(int(h.split(":", 1)[1]))
        request = (
            f"{method} {path} HTTP/1.1\r\n" + "\r\n".join(kept)
            + "\r\nConnection: close\r\n\r\n"
        ).encode("iso-8859-1") + body
        try:
            upstream = socket.create_connection((host, port), timeout=15)
        except OSError:
            return self._reply(502, "Bad Gateway")
        upstream.sendall(request)
        self._tunnel(upstream)

    def _tunnel(self, upstream):
        sockets = [self.connection, upstream]
        try:
            while True:
                readable, _, _ = select.select(sockets, [], [], 60)
                if not readable:
                    break
                for sock in readable:
                    data = sock.recv(65536)
                    if not data:
                        return
                    (upstream if sock is self.connection else self.connection).sendall(data)
        except (ConnectionError, OSError):
            pass
        finally:
            upstream.close()


class ProxyServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, blocked):
        self.blocked = blocked
        super().__init__(address, ProxyHandler)


def main(argv=None):
    parser = argparse.ArgumentParser(description="FocusForge local proxy filter")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8899)
    parser.add_argument("--block-youtube", action="store_true")
    args = parser.parse_args(argv)
    blocked = list(DEFAULT_BLOCKED)
    if args.block_youtube:
        blocked += YOUTUBE_BLOCKED
    server = ProxyServer((args.host, args.port), blocked)
    print(f"FocusForge proxy on {args.host}:{args.port}, blocking {len(blocked)} domains", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
