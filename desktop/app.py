"""FocusForge desktop: focus timer + no-admin social proxy filter (Windows).

Run:  pip install -r requirements.txt && python app.py
Focus mode starts a local proxy on 127.0.0.1:8899 and points the Windows
per-user proxy (HKCU WinINET, no admin) at it. Blocked domains get 403.
Previous proxy settings are always restored when focus ends or app closes.
Honest limit: only apps honouring the Windows per-user proxy are filtered
(Chrome, Edge, many Electron apps). VPN bypasses it. Focus guard, not a lock.
"""
import sys
import threading

from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QColor, QPainter
from PySide6.QtWidgets import (QApplication, QCheckBox, QComboBox, QHBoxLayout,
                               QLabel, QLineEdit, QListWidget, QMainWindow,
                               QPlainTextEdit, QProgressBar, QPushButton,
                               QSpinBox, QVBoxLayout, QWidget)

from core import PRESETS, Store
from proxy_filter import ProxyServer

PROXY_ADDR = "127.0.0.1:8899"


class Chart(QWidget):
    def __init__(self):
        super().__init__()
        self.values, self.goal = [], 120
        self.setMinimumHeight(110)

    def paintEvent(self, _event):
        if not self.values:
            return
        p, w, h = QPainter(self), self.width(), self.height()
        peak = max(max(v for _, v in self.values), self.goal, 1)
        bw = w / len(self.values)
        for i, (day, mins) in enumerate(self.values):
            bh = (h - 22) * mins / peak
            p.fillRect(int(i * bw + 3), int(h - 18 - bh), int(bw - 6), int(bh), QColor("#c96f4a"))
            p.drawText(int(i * bw), h - 4, day.strftime("%a")[:2])
        gy = h - 18 - (h - 22) * self.goal / peak
        p.setPen(QColor("#888888"))
        p.drawLine(0, int(gy), w, int(gy))


class Window(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("FocusForge")
        self.store = Store()
        self.mode = "focus"          # focus | break
        self.remaining = self.store.data["focus_minutes"] * 60
        self.running = False
        self.proxy = self.proxy_session = None
        self._build()
        self.timer = QTimer(self, timeout=self._tick)
        self.timer.start(1000)
        self.refresh()

    def _build(self):
        root = QWidget()
        lay = QVBoxLayout(root)
        self.clock = QLabel("25:00", alignment=Qt.AlignCenter)
        self.clock.setStyleSheet("font-size:64px;font-weight:bold")
        self.status = QLabel("Ready", alignment=Qt.AlignCenter)
        lay.addWidget(self.clock)
        lay.addWidget(self.status)

        row = QHBoxLayout()
        self.preset = QComboBox()
        self.preset.addItems(list(PRESETS) + ["Custom"])
        self.preset.setCurrentText("Classic 25")
        self.preset.currentTextChanged.connect(self._preset)
        self.focus_spin = QSpinBox(minimum=1, maximum=300, value=self.store.data["focus_minutes"], suffix=" min focus")
        self.break_spin = QSpinBox(minimum=1, maximum=120, value=self.store.data["break_minutes"], suffix=" min break")
        for w in (self.preset, self.focus_spin, self.break_spin):
            row.addWidget(w)
        lay.addLayout(row)

        self.task_input = QLineEdit(placeholderText="Task for this session")
        lay.addWidget(self.task_input)
        row = QHBoxLayout()
        self.start_btn = QPushButton("Start focus", clicked=self._toggle)
        row.addWidget(self.start_btn)
        row.addWidget(QPushButton("Reset", clicked=self._reset))
        row.addWidget(QPushButton("Skip", clicked=self._finish))
        row.addWidget(QPushButton("+1 min", clicked=lambda: self._add(60)))
        lay.addLayout(row)

        self.guard = QCheckBox("Block social media during focus (no admin needed)")
        self.guard.setChecked(True)
        self.youtube = QCheckBox("Also block YouTube")
        self.youtube.setChecked(self.store.data["block_youtube"])
        lay.addWidget(self.guard)
        lay.addWidget(self.youtube)
        lay.addWidget(QLabel("Blocked domains, one per line:"))
        self.blocklist = QPlainTextEdit("\n".join(self.store.data["blocked"]))
        self.blocklist.setMaximumHeight(80)
        lay.addWidget(self.blocklist)

        row = QHBoxLayout()
        self.new_task = QLineEdit(placeholderText="New task")
        self.est = QSpinBox(minimum=1, maximum=50, value=1, suffix=" sessions")
        row.addWidget(self.new_task)
        row.addWidget(self.est)
        row.addWidget(QPushButton("Add task", clicked=self._add_task))
        lay.addLayout(row)
        self.tasks = QListWidget()
        self.tasks.setMaximumHeight(90)
        self.tasks.itemClicked.connect(lambda i: self.task_input.setText(i.text().split("  [")[0]))
        lay.addWidget(self.tasks)

        self.stats = QLabel()
        lay.addWidget(self.stats)
        self.goal_bar = QProgressBar()
        lay.addWidget(self.goal_bar)
        self.chart = Chart()
        lay.addWidget(self.chart)
        self.history = QListWidget()
        self.history.setMaximumHeight(80)
        lay.addWidget(self.history)
        lay.addWidget(QLabel("Built by Muhammad Tayyab Imran - tayyabimran.cv"))
        self.setCentralWidget(root)
        self.resize(520, 820)

    # timer
    def _preset(self, name):
        if name in PRESETS:
            self.focus_spin.setValue(PRESETS[name][0])
            self.break_spin.setValue(PRESETS[name][1])
            self._reset()

    def _add(self, secs):
        self.remaining += secs
        self.refresh()

    def _reset(self):
        self.running = False
        self.mode = "focus"
        self.remaining = self.focus_spin.value() * 60
        self._stop_guard()
        self.refresh()

    def _toggle(self):
        self.running = not self.running
        if self.running and self.mode == "focus":
            self._save_settings()
            self._start_guard()
        if not self.running:
            self._stop_guard()
        self.refresh()

    def _tick(self):
        if self.running:
            self.remaining -= 1
            if self.remaining <= 0:
                self._finish()
            self.refresh()

    def _finish(self):
        if self.mode == "focus":
            self.store.add_session(self.focus_spin.value(), self.task_input.text().strip())
            self.mode, self.remaining = "break", self.break_spin.value() * 60
            self._stop_guard()
            self.status.setText("Focus done. Break time.")
        else:
            self.mode, self.remaining = "focus", self.focus_spin.value() * 60
            self.status.setText("Break done. Ready.")
        self.running = False
        QApplication.beep()
        self.refresh()

    # proxy guard
    def _save_settings(self):
        d = self.store.data
        d["focus_minutes"], d["break_minutes"] = self.focus_spin.value(), self.break_spin.value()
        d["blocked"] = [l.strip() for l in self.blocklist.toPlainText().splitlines() if l.strip()]
        d["block_youtube"] = self.youtube.isChecked()
        self.store.save()

    def _start_guard(self):
        if not self.guard.isChecked() or self.proxy:
            return
        try:
            self.proxy = ProxyServer(("127.0.0.1", 8899), self.store.effective_blocked())
            threading.Thread(target=self.proxy.serve_forever, daemon=True).start()
            if sys.platform == "win32":
                from windows_proxy import ProxySession
                self.proxy_session = ProxySession(PROXY_ADDR)
                self.proxy_session.__enter__()
            self.status.setText("Focus mode: social media blocked.")
        except OSError as exc:
            self.status.setText(f"Proxy could not start: {exc}")
            self.proxy = None

    def _stop_guard(self):
        if self.proxy_session:
            self.proxy_session.__exit__(None, None, None)
            self.proxy_session = None
        if self.proxy:
            self.proxy.shutdown()
            self.proxy.server_close()
            self.proxy = None

    def closeEvent(self, event):
        self._stop_guard()
        event.accept()

    # display
    def _add_task(self):
        self.store.add_task(self.new_task.text(), self.est.value())
        self.new_task.clear()
        self.refresh()

    def refresh(self):
        m, s = divmod(max(0, self.remaining), 60)
        self.clock.setText(f"{m:02d}:{s:02d}")
        self.start_btn.setText("Pause" if self.running else
                               ("Start focus" if self.mode == "focus" else "Start break"))
        from datetime import date
        today = date.today()
        mins, sess = self.store.minutes_on(today), self.store.sessions_on(today)
        self.stats.setText(f"Today: {mins} min, {sess} sessions  |  Streak: {self.store.streak()} days"
                           f"  |  Goal: {self.store.data['goal_minutes']} min")
        self.goal_bar.setValue(min(100, int(100 * mins / max(1, self.store.data["goal_minutes"]))))
        self.chart.values = self.store.chart(7)
        self.chart.goal = self.store.data["goal_minutes"]
        self.chart.update()
        self.tasks.clear()
        for t in self.store.data["tasks"]:
            mark = "done" if t.get("done") else f"{t.get('done_sessions', 0)}/{t.get('est_sessions', 1)}"
            self.tasks.addItem(f"{t['name']}  [{mark}]")
        self.history.clear()
        for s_ in reversed(self.store.data["sessions"][-10:]):
            self.history.addItem(f"{s_['day']}  {s_['minutes']} min  {s_.get('task', '')}")


if __name__ == "__main__":
    app = QApplication(sys.argv)
    win = Window()
    win.show()
    sys.exit(app.exec())
