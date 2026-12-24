"""FocusForge desktop core: data store, stats, presets. No UI, fully testable."""
import json
import os
from datetime import date, timedelta

PRESETS = {"Sprint 15": (15, 3), "Classic 25": (25, 5), "Deep 50": (50, 10), "Exam 90": (90, 15)}
DEFAULT_BLOCKED = ["instagram.com", "facebook.com", "fbcdn.net", "x.com",
                   "twitter.com", "twimg.com", "tiktok.com", "tiktokcdn.com"]
YOUTUBE_BLOCKED = ["youtube.com", "youtu.be", "googlevideo.com"]


def default_path():
    base = os.environ.get("APPDATA") or os.path.expanduser("~/.local/share")
    return os.path.join(base, "FocusForge", "data.json")


class Store:
    def __init__(self, path=None):
        self.path = path or default_path()
        self.data = {"sessions": [], "tasks": [], "goal_minutes": 120,
                     "goal_sessions": 4, "blocked": list(DEFAULT_BLOCKED),
                     "block_youtube": False, "focus_minutes": 25, "break_minutes": 5}
        if os.path.exists(self.path):
            try:
                with open(self.path, encoding="utf-8") as f:
                    self.data.update(json.load(f))
            except (OSError, ValueError):
                pass

    def save(self):
        os.makedirs(os.path.dirname(self.path) or ".", exist_ok=True)
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(self.data, f, indent=1)
        os.replace(tmp, self.path)

    def add_session(self, minutes, task="", day=None):
        self.data["sessions"].append(
            {"day": (day or date.today()).isoformat(), "minutes": int(minutes), "task": task})
        for t in self.data["tasks"]:
            if t["name"] == task and not t.get("done"):
                t["done_sessions"] = t.get("done_sessions", 0) + 1
                if t["done_sessions"] >= t.get("est_sessions", 1):
                    t["done"] = True
                break
        self.save()

    def add_task(self, name, est_sessions=1):
        name = name.strip()
        if name:
            self.data["tasks"].append({"name": name, "est_sessions": max(1, int(est_sessions)),
                                       "done_sessions": 0, "done": False})
            self.save()

    def minutes_on(self, day):
        return sum(s["minutes"] for s in self.data["sessions"] if s["day"] == day.isoformat())

    def sessions_on(self, day):
        return sum(1 for s in self.data["sessions"] if s["day"] == day.isoformat())

    def streak(self, today=None):
        today = today or date.today()
        day = today if self.minutes_on(today) else today - timedelta(days=1)
        count = 0
        while self.minutes_on(day):
            count += 1
            day -= timedelta(days=1)
        return count

    def chart(self, days=7, today=None):
        today = today or date.today()
        return [(today - timedelta(days=i), self.minutes_on(today - timedelta(days=i)))
                for i in range(days - 1, -1, -1)]

    def effective_blocked(self):
        blocked = [d.strip().lower() for d in self.data["blocked"] if d.strip()]
        if self.data.get("block_youtube"):
            blocked += YOUTUBE_BLOCKED
        return blocked
