"""
Regnemester, Tierkabale og Isbjørnen – små regnespil til børn.

  Regnemester: plus og minus med tal fra 1 til 10   (http://127.0.0.1:8765/)
  Tierkabale:  find to kort, der giver 10 tilsammen  (http://127.0.0.1:8765/tierkabale/)
  Isbjørnen:   hop hen på isflagen med det rigtige svar (http://127.0.0.1:8765/isbjorn/)

Start:  python3 regnespil.py              (åbner Regnemester)
        python3 regnespil.py tierkabale   (åbner Tierkabale)
        python3 regnespil.py isbjorn      (åbner Isbjørnen)
        – eller tryk F5 i VS Code
Stop:   Ctrl+C i terminalen

Kun Python-standardbiblioteket bruges. Resultaterne gemmes i data/:
  resultater.csv / opgaver.csv          (Regnemester)
  tierkabale_spil.csv / tierkabale_traek.csv  (Tierkabale)
  isbjorn_resultater.csv / isbjorn_opgaver.csv  (Isbjørnen)
"""

import csv
import json
import socket
import sys
import threading
import webbrowser
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB_DIR = ROOT / "web"
DATA_DIR = ROOT / "data"
SESSIONS_CSV = DATA_DIR / "resultater.csv"
ANSWERS_CSV = DATA_DIR / "opgaver.csv"
TIER_GAMES_CSV = DATA_DIR / "tierkabale_spil.csv"
TIER_MOVES_CSV = DATA_DIR / "tierkabale_traek.csv"
ICE_SESSIONS_CSV = DATA_DIR / "isbjorn_resultater.csv"
ICE_ANSWERS_CSV = DATA_DIR / "isbjorn_opgaver.csv"
PREFERRED_PORT = 8765

SESSION_FIELDS = [
    "session_id", "dato", "klokkeslaet",
    "plus_rigtige", "plus_antal", "plus_sekunder",
    "minus_rigtige", "minus_antal", "minus_sekunder",
    "total_rigtige", "total_antal", "total_sekunder",
]
ANSWER_FIELDS = [
    "session_id", "dato", "sektion", "nr", "opgave",
    "korrekt_svar", "svar", "rigtig", "sekunder",
]
# Isbjørnen gemmer det samme som Regnemester plus plask (forkerte hop) og tips.
ICE_SESSION_FIELDS = SESSION_FIELDS + ["plask", "tips"]
ICE_ANSWER_FIELDS = ANSWER_FIELDS + ["forsoeg", "tip"]

TIER_GAME_FIELDS = [
    "session_id", "dato", "klokkeslaet",
    "fejl", "tips", "blandinger", "par", "sekunder",
]
TIER_MOVE_FIELDS = [
    "session_id", "dato", "nr", "kort1", "kort2", "sum", "rigtig", "sekunder",
]

_write_lock = threading.Lock()


def _append_rows(path, fields, rows):
    DATA_DIR.mkdir(exist_ok=True)
    is_new = not path.exists() or path.stat().st_size == 0
    with path.open("a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        if is_new:
            writer.writeheader()
        for row in rows:
            writer.writerow({k: row.get(k, "") for k in fields})


def _read_rows(path):
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _num(value, cast=float):
    try:
        return cast(value)
    except (TypeError, ValueError):
        return None


def load_sessions(path=SESSIONS_CSV, fields=SESSION_FIELDS):
    sessions = []
    for row in _read_rows(path):
        s = {"session_id": row.get("session_id"), "dato": row.get("dato"),
             "klokkeslaet": row.get("klokkeslaet")}
        for key in fields[3:]:
            s[key] = _num(row.get(key), float if key.endswith("sekunder") else int)
        sessions.append(s)
    return sessions


def load_answers(path=ANSWERS_CSV):
    answers = []
    for row in _read_rows(path):
        answers.append({
            "session_id": row.get("session_id"),
            "dato": row.get("dato"),
            "sektion": row.get("sektion"),
            "opgave": row.get("opgave"),
            "korrekt_svar": _num(row.get("korrekt_svar"), int),
            "svar": row.get("svar"),
            "rigtig": row.get("rigtig") == "1",
            "sekunder": _num(row.get("sekunder")),
            "forsoeg": _num(row.get("forsoeg"), int),
            "tip": row.get("tip") == "1",
        })
    return answers


def save_session(payload, sessions_csv=SESSIONS_CSV, answers_csv=ANSWERS_CSV,
                 session_fields=SESSION_FIELDS, answer_fields=ANSWER_FIELDS):
    """Gem en runde. Bruges af Regnemester og (med egne filer/kolonner) af Isbjørnen.
    Felter, der ikke står i kolonnelisten, bliver ikke skrevet."""
    now = datetime.now()
    session_id = now.strftime("%Y%m%d-%H%M%S")
    dato = now.strftime("%Y-%m-%d")

    sections = {s["sektion"]: s for s in payload.get("sektioner", [])}
    plus = sections.get("plus", {})
    minus = sections.get("minus", {})

    def sec(section, key, default=0):
        return section.get(key, default)

    row = {
        "session_id": session_id,
        "dato": dato,
        "klokkeslaet": now.strftime("%H:%M:%S"),
        "plus_rigtige": sec(plus, "rigtige"),
        "plus_antal": sec(plus, "antal"),
        "plus_sekunder": round(sec(plus, "sekunder", 0.0), 1),
        "minus_rigtige": sec(minus, "rigtige"),
        "minus_antal": sec(minus, "antal"),
        "minus_sekunder": round(sec(minus, "sekunder", 0.0), 1),
    }
    row["total_rigtige"] = row["plus_rigtige"] + row["minus_rigtige"]
    row["total_antal"] = row["plus_antal"] + row["minus_antal"]
    row["total_sekunder"] = round(row["plus_sekunder"] + row["minus_sekunder"], 1)
    row["plask"] = int(payload.get("plask", 0))
    row["tips"] = int(payload.get("tips", 0))

    answer_rows = []
    for a in payload.get("svar", []):
        answer_rows.append({
            "session_id": session_id,
            "dato": dato,
            "sektion": a.get("sektion"),
            "nr": a.get("nr"),
            "opgave": a.get("opgave"),
            "korrekt_svar": a.get("korrekt_svar"),
            "svar": a.get("svar"),
            "rigtig": 1 if a.get("rigtig") else 0,
            "sekunder": round(float(a.get("sekunder", 0)), 2),
            "forsoeg": int(a.get("forsoeg", 1)),
            "tip": 1 if a.get("tip") else 0,
        })

    with _write_lock:
        _append_rows(sessions_csv, session_fields, [row])
        _append_rows(answers_csv, answer_fields, answer_rows)
    return row


def save_ice_session(payload):
    return save_session(payload, ICE_SESSIONS_CSV, ICE_ANSWERS_CSV,
                        ICE_SESSION_FIELDS, ICE_ANSWER_FIELDS)


# ---------- Tierkabale ----------

def load_tier_games():
    games = []
    for row in _read_rows(TIER_GAMES_CSV):
        g = {"session_id": row.get("session_id"), "dato": row.get("dato"),
             "klokkeslaet": row.get("klokkeslaet")}
        for key in ("fejl", "tips", "blandinger", "par"):
            g[key] = _num(row.get(key), int)
        g["sekunder"] = _num(row.get("sekunder"))
        games.append(g)
    return games


def load_tier_moves():
    moves = []
    for row in _read_rows(TIER_MOVES_CSV):
        moves.append({
            "session_id": row.get("session_id"),
            "nr": _num(row.get("nr"), int),
            "kort1": _num(row.get("kort1"), int),
            "kort2": _num(row.get("kort2"), int),
            "sum": _num(row.get("sum"), int),
            "rigtig": row.get("rigtig") == "1",
            "sekunder": _num(row.get("sekunder")),
        })
    return moves


def save_tier_game(payload):
    now = datetime.now()
    session_id = now.strftime("%Y%m%d-%H%M%S")
    dato = now.strftime("%Y-%m-%d")
    row = {
        "session_id": session_id,
        "dato": dato,
        "klokkeslaet": now.strftime("%H:%M:%S"),
        "fejl": int(payload.get("fejl", 0)),
        "tips": int(payload.get("tips", 0)),
        "blandinger": int(payload.get("blandinger", 0)),
        "par": int(payload.get("par", 0)),
        "sekunder": round(float(payload.get("sekunder", 0)), 1),
    }
    move_rows = []
    for m in payload.get("traek", []):
        a, b = int(m.get("kort1", 0)), int(m.get("kort2", 0))
        move_rows.append({
            "session_id": session_id,
            "dato": dato,
            "nr": m.get("nr"),
            "kort1": a,
            "kort2": b,
            "sum": a + b,
            "rigtig": 1 if a + b == 10 else 0,
            "sekunder": round(float(m.get("sekunder", 0)), 2),
        })
    with _write_lock:
        _append_rows(TIER_GAMES_CSV, TIER_GAME_FIELDS, [row])
        _append_rows(TIER_MOVES_CSV, TIER_MOVE_FIELDS, move_rows)
    return row


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def log_message(self, fmt, *args):  # hold terminalen ren
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/api/isbjorn/stats"):
            self._send_json({
                "sessions": load_sessions(ICE_SESSIONS_CSV, ICE_SESSION_FIELDS),
                "answers": load_answers(ICE_ANSWERS_CSV),
            })
            return
        if self.path.startswith("/api/tierkabale/stats"):
            self._send_json({"games": load_tier_games(), "moves": load_tier_moves()})
            return
        if self.path.startswith("/api/stats"):
            self._send_json({"sessions": load_sessions(), "answers": load_answers()})
            return
        super().do_GET()

    def do_POST(self):
        if self.path == "/api/isbjorn/session":
            try:
                length = int(self.headers.get("Content-Length", 0))
                row = save_ice_session(json.loads(self.rfile.read(length) or b"{}"))
            except Exception as exc:
                self._send_json({"error": str(exc)}, 400)
                return
            print(f"  Gemt isbjørn-runde {row['session_id']}: "
                  f"{row['total_rigtige']}/{row['total_antal']} i første hop, {row['plask']} plask")
            self._send_json({"ok": True, "session": row})
            return
        if self.path == "/api/tierkabale/session":
            try:
                length = int(self.headers.get("Content-Length", 0))
                row = save_tier_game(json.loads(self.rfile.read(length) or b"{}"))
            except Exception as exc:
                self._send_json({"error": str(exc)}, 400)
                return
            print(f"  Gemt tierkabale {row['session_id']}: "
                  f"{row['fejl']} fejl, {row['sekunder']} sek.")
            self._send_json({"ok": True, "game": row})
            return
        if self.path != "/api/session":
            self._send_json({"error": "ukendt adresse"}, 404)
            return
        try:
            length = int(self.headers.get("Content-Length", 0))
            payload = json.loads(self.rfile.read(length) or b"{}")
            row = save_session(payload)
        except Exception as exc:  # vis fejlen i browseren i stedet for at crashe
            self._send_json({"error": str(exc)}, 400)
            return
        print(f"  Gemt runde {row['session_id']}: "
              f"{row['total_rigtige']}/{row['total_antal']} rigtige")
        self._send_json({"ok": True, "session": row})


def _pick_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind(("127.0.0.1", PREFERRED_PORT))
            return PREFERRED_PORT
        except OSError:
            s.bind(("127.0.0.1", 0))
            return s.getsockname()[1]


def main():
    DATA_DIR.mkdir(exist_ok=True)
    port = _pick_port()
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    url = f"http://127.0.0.1:{port}/"
    tier_url = url + "tierkabale/"
    ice_url = url + "isbjorn/"
    print(f"\n  🧮 Regnemester kører på {url}")
    print(f"  🃏 Tierkabale kører på {tier_url}")
    print(f"  🐻‍❄️ Isbjørnen kører på {ice_url}")
    print(f"  Data gemmes i {DATA_DIR}")
    print("  Tryk Ctrl+C for at stoppe.\n")
    if "--no-browser" not in sys.argv:
        start_url = (tier_url if "tierkabale" in sys.argv
                     else ice_url if "isbjorn" in sys.argv else url)
        threading.Timer(0.6, lambda: webbrowser.open(start_url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  Farvel! 👋")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
