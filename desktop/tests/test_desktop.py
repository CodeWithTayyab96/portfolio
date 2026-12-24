import os
import socket
import sys
import tempfile
import threading
import unittest
from datetime import date, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from core import Store
from proxy_filter import ProxyServer, is_blocked


class CoreTests(unittest.TestCase):
    def setUp(self):
        self.store = Store(os.path.join(tempfile.mkdtemp(), "data.json"))

    def test_session_task_streak_chart(self):
        self.store.add_task("Maths", 2)
        self.store.add_session(25, "Maths")
        self.store.add_session(25, "Maths", day=date.today() - timedelta(days=1))
        self.assertEqual(self.store.minutes_on(date.today()), 25)
        self.assertEqual(self.store.streak(), 2)
        self.assertEqual(len(self.store.chart(7)), 7)
        self.assertTrue(self.store.data["tasks"][0]["done"])
        self.assertTrue(os.path.exists(self.store.path))

    def test_blocklist_youtube_toggle(self):
        self.assertNotIn("youtube.com", self.store.effective_blocked())
        self.store.data["block_youtube"] = True
        self.assertIn("youtube.com", self.store.effective_blocked())


class ProxyTests(unittest.TestCase):
    def test_blocked_matching(self):
        self.assertTrue(is_blocked("www.instagram.com", ["instagram.com"]))
        self.assertFalse(is_blocked("notinstagram.com", ["instagram.com"]))

    def test_connect_blocked_403(self):
        server = ProxyServer(("127.0.0.1", 0), ["instagram.com"])
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with socket.create_connection(server.server_address, timeout=5) as s:
                s.sendall(b"CONNECT www.instagram.com:443 HTTP/1.1\r\nHost: www.instagram.com\r\n\r\n")
                self.assertIn(b"403", s.recv(4096))
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
