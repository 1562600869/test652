import http.server
import json
import sqlite3
import urllib.parse
import os
from datetime import datetime, timedelta

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "feedback.db")
HTML_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "index.html")

URGENCY_ORDER = {"urgent": 0, "high": 1, "medium": 2, "low": 3}
VALID_CHANNELS = {"email", "wechat", "phone", "ticket"}
VALID_URGENCIES = {"urgent", "high", "medium", "low"}


def get_db():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def init_db():
    conn = get_db()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS feedbacks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_name TEXT NOT NULL,
            content TEXT NOT NULL,
            channel TEXT NOT NULL,
            urgency TEXT NOT NULL,
            module TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tags (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE
        );
        CREATE TABLE IF NOT EXISTS feedback_tags (
            feedback_id INTEGER NOT NULL,
            tag_id INTEGER NOT NULL,
            PRIMARY KEY (feedback_id, tag_id),
            FOREIGN KEY (feedback_id) REFERENCES feedbacks(id) ON DELETE CASCADE,
            FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
        );
    """)
    conn.commit()
    conn.close()


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_error_json(self, message, status=400):
        self.send_json({"error": message}, status)

    def read_body(self):
        length = int(self.headers.get("Content-Length", 0))
        return json.loads(self.rfile.read(length).decode("utf-8")) if length else {}

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        params = urllib.parse.parse_qs(parsed.query)

        if path == "/" or path == "/index.html":
            self.serve_html()
        elif path == "/api/feedbacks":
            self.get_feedbacks(params)
        elif path == "/api/tags":
            self.get_tags()
        elif path == "/api/stats":
            self.get_stats()
        else:
            self.send_error(404)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/feedbacks":
            self.create_feedback()
        elif path == "/api/tags":
            self.create_tag()
        elif path.startswith("/api/feedbacks/") and path.endswith("/tags"):
            parts = path.split("/")
            try:
                feedback_id = int(parts[3])
            except (ValueError, IndexError):
                self.send_error_json("Invalid feedback id", 400)
                return
            self.add_tag_to_feedback(feedback_id)
        else:
            self.send_error(404)

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        parts = path.split("/")

        if len(parts) == 6 and parts[1] == "api" and parts[2] == "feedbacks" and parts[4] == "tags":
            try:
                feedback_id = int(parts[3])
                tag_id = int(parts[5])
            except ValueError:
                self.send_error_json("Invalid id", 400)
                return
            self.remove_tag_from_feedback(feedback_id, tag_id)
        elif len(parts) == 4 and parts[1] == "api" and parts[2] == "feedbacks":
            try:
                feedback_id = int(parts[3])
            except ValueError:
                self.send_error_json("Invalid id", 400)
                return
            self.delete_feedback(feedback_id)
        else:
            self.send_error(404)

    def serve_html(self):
        try:
            with open(HTML_PATH, "rb") as f:
                body = f.read()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except FileNotFoundError:
            self.send_error(404)

    def get_feedbacks(self, params):
        conn = get_db()
        try:
            query = """
                SELECT f.id, f.customer_name, f.content, f.channel, f.urgency, f.module, f.created_at
                FROM feedbacks f
            """
            conditions = []
            sql_params = []

            tag_id_filter = params.get("tag_id", [None])[0]
            module_filter = params.get("module", [None])[0]
            urgency_filter = params.get("urgency", [None])[0]

            if tag_id_filter:
                query = query.replace("FROM feedbacks f", "FROM feedbacks f JOIN feedback_tags ft ON f.id = ft.feedback_id")
                conditions.append("ft.tag_id = ?")
                sql_params.append(tag_id_filter)

            if module_filter:
                conditions.append("f.module = ?")
                sql_params.append(module_filter)

            if urgency_filter:
                conditions.append("f.urgency = ?")
                sql_params.append(urgency_filter)

            if conditions:
                query += " WHERE " + " AND ".join(conditions)

            query += " ORDER BY f.created_at DESC"

            rows = conn.execute(query, sql_params).fetchall()
            feedbacks = [dict(r) for r in rows]

            feedbacks.sort(key=lambda x: URGENCY_ORDER.get(x["urgency"], 99))

            for fb in feedbacks:
                tag_rows = conn.execute(
                    "SELECT t.id, t.name FROM tags t JOIN feedback_tags ft ON t.id = ft.tag_id WHERE ft.feedback_id = ?",
                    (fb["id"],),
                ).fetchall()
                fb["tags"] = [dict(r) for r in tag_rows]

            self.send_json(feedbacks)
        finally:
            conn.close()

    def create_feedback(self):
        data = self.read_body()
        channel = data.get("channel", "")
        urgency = data.get("urgency", "")
        if channel not in VALID_CHANNELS:
            self.send_error_json(f"无效的反馈渠道: {channel}，可选值: {', '.join(sorted(VALID_CHANNELS))}", 400)
            return
        if urgency not in VALID_URGENCIES:
            self.send_error_json(f"无效的紧急程度: {urgency}，可选值: {', '.join(sorted(VALID_URGENCIES))}", 400)
            return
        conn = get_db()
        try:
            now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            cursor = conn.execute(
                "INSERT INTO feedbacks (customer_name, content, channel, urgency, module, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (data["customer_name"], data["content"], data["channel"], data["urgency"], data["module"], now),
            )
            feedback_id = cursor.lastrowid
            if "tag_ids" in data:
                for tag_id in data["tag_ids"]:
                    conn.execute("INSERT OR IGNORE INTO feedback_tags (feedback_id, tag_id) VALUES (?, ?)", (feedback_id, tag_id))
            conn.commit()
            row = conn.execute("SELECT * FROM feedbacks WHERE id = ?", (feedback_id,)).fetchone()
            fb = dict(row)
            tag_rows = conn.execute(
                "SELECT t.id, t.name FROM tags t JOIN feedback_tags ft ON t.id = ft.tag_id WHERE ft.feedback_id = ?",
                (feedback_id,),
            ).fetchall()
            fb["tags"] = [dict(r) for r in tag_rows]
            self.send_json(fb, 201)
        except Exception as e:
            conn.rollback()
            self.send_error_json(str(e), 500)
        finally:
            conn.close()

    def delete_feedback(self, feedback_id):
        conn = get_db()
        try:
            conn.execute("DELETE FROM feedbacks WHERE id = ?", (feedback_id,))
            conn.commit()
            self.send_json({"ok": True})
        except Exception as e:
            conn.rollback()
            self.send_error_json(str(e), 500)
        finally:
            conn.close()

    def get_tags(self):
        conn = get_db()
        try:
            rows = conn.execute("SELECT id, name FROM tags ORDER BY name").fetchall()
            tags = [dict(r) for r in rows]
            self.send_json(tags)
        finally:
            conn.close()

    def create_tag(self):
        data = self.read_body()
        conn = get_db()
        try:
            cursor = conn.execute("INSERT INTO tags (name) VALUES (?)", (data["name"],))
            conn.commit()
            tag = {"id": cursor.lastrowid, "name": data["name"]}
            self.send_json(tag, 201)
        except sqlite3.IntegrityError:
            row = conn.execute("SELECT id, name FROM tags WHERE name = ?", (data["name"],)).fetchone()
            if row:
                self.send_json(dict(row), 200)
            else:
                self.send_error_json("Tag creation failed", 500)
        except Exception as e:
            conn.rollback()
            self.send_error_json(str(e), 500)
        finally:
            conn.close()

    def add_tag_to_feedback(self, feedback_id):
        data = self.read_body()
        conn = get_db()
        try:
            conn.execute("INSERT OR IGNORE INTO feedback_tags (feedback_id, tag_id) VALUES (?, ?)", (feedback_id, data["tag_id"]))
            conn.commit()
            self.send_json({"ok": True}, 201)
        except Exception as e:
            conn.rollback()
            self.send_error_json(str(e), 500)
        finally:
            conn.close()

    def remove_tag_from_feedback(self, feedback_id, tag_id):
        conn = get_db()
        try:
            conn.execute("DELETE FROM feedback_tags WHERE feedback_id = ? AND tag_id = ?", (feedback_id, tag_id))
            conn.commit()
            self.send_json({"ok": True})
        except Exception as e:
            conn.rollback()
            self.send_error_json(str(e), 500)
        finally:
            conn.close()

    def get_stats(self):
        conn = get_db()
        try:
            now = datetime.now()
            this_week_start = (now - timedelta(days=now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
            last_week_start = this_week_start - timedelta(weeks=1)
            this_week_str = this_week_start.strftime("%Y-%m-%d %H:%M:%S")
            last_week_str = last_week_start.strftime("%Y-%m-%d %H:%M:%S")
            this_week_end_str = now.strftime("%Y-%m-%d %H:%M:%S")

            urgency_rows = conn.execute("SELECT urgency, COUNT(*) as count FROM feedbacks GROUP BY urgency").fetchall()
            urgency_stats = {r["urgency"]: r["count"] for r in urgency_rows}

            module_rows = conn.execute("SELECT module, COUNT(*) as count FROM feedbacks GROUP BY module ORDER BY count DESC").fetchall()
            module_stats = [{"module": r["module"], "count": r["count"]} for r in module_rows]

            this_week_count = conn.execute(
                "SELECT COUNT(*) as c FROM feedbacks WHERE created_at >= ? AND created_at < ?",
                (this_week_str, this_week_end_str),
            ).fetchone()["c"]
            last_week_count = conn.execute(
                "SELECT COUNT(*) as c FROM feedbacks WHERE created_at >= ? AND created_at < ?",
                (last_week_str, this_week_str),
            ).fetchone()["c"]

            self.send_json({
                "urgency": urgency_stats,
                "module": module_stats,
                "this_week": this_week_count,
                "last_week": last_week_count,
            })
        finally:
            conn.close()


if __name__ == "__main__":
    init_db()
    http.server.HTTPServer.allow_reuse_address = True
    server = http.server.HTTPServer(("0.0.0.0", 8081), Handler)
    print("Server running at http://localhost:8081")
    server.serve_forever()
