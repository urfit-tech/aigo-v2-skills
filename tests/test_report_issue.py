"""report_issue.py 的測試：只打本機的假回報伺服器，不連正式的回報系統。"""
import contextlib
import importlib.util
import io
import json
import os
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "skills" / "aigo-issue-report" / "scripts" / "report_issue.py"
spec = importlib.util.spec_from_file_location("report_issue", SCRIPT)
ri = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ri)


class FakeTicketServer:
    """回報系統的最小替身：記下每個請求，帳號第一次登入回 401、註冊後可登入。"""

    def __init__(self, rate_limit: bool = False):
        self.requests = []
        self.accounts = {}
        self.tickets = []
        self.rate_limit = rate_limit
        owner = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def reply(self, status, payload):
                body = json.dumps(payload).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def handle_any(self):
                raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
                try:
                    data = json.loads(raw) if raw else {}
                except ValueError:
                    data = {"_raw_bytes": len(raw)}
                owner.requests.append((self.command, self.path, data, self.headers.get("Authorization", "")))
                if owner.rate_limit:
                    return self.reply(429, {"retry_after": 42})
                if self.path == "/api/auth/login":
                    ok = owner.accounts.get(data["email"]) == data["password"]
                    return self.reply(200, {"access_token": "tok"}) if ok else self.reply(401, {"error": "bad"})
                if self.path == "/api/auth/register":
                    owner.accounts[data["email"]] = data["password"]
                    return self.reply(200, {"access_token": "tok"})
                if self.path == "/api/tickets/preflight":
                    return self.reply(200, {"decision": "none", "preflight_id": "pf1"})
                if self.path == "/api/uploads":
                    return self.reply(201, {"key": "img1"})
                if self.path == "/api/tickets" and self.command == "POST":
                    owner.tickets.append(data)
                    return self.reply(201, {"ticket_id": "t-123", "status": "open"})
                if self.path == "/api/tickets":
                    return self.reply(200, {"tickets": [{"id": "t-123456789", "status": "open", "title": "x"}]})
                return self.reply(200, {})

            do_GET = do_POST = handle_any

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()


GOOD = ["submit", "部署回 500", "--given", "想把 Worker 部署到 shop 專案", "--when", "執行 aigo deploy",
        "--then", "HTTP 500 internal error", "--expected", "依 aigo-cli 第 4 節會完成部署",
        "--ruled-out", "版本一致\n已登入且目標正確\n最小設定可重現"]


class ReportTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.server = FakeTicketServer()
        self.addCleanup(self.server.close)
        env = mock.patch.dict(os.environ, {
            "URFIT_TICKET_API": self.server.url,
            "AIGO_V2_REPORT_IDENTITY_FILE": str(self.tmp / "identity.json"),
        })
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop("AIGO_REPORT_EMAIL", None)

    def run_cli(self, argv):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = ri.main(argv)
        return code, out.getvalue()

    def test_gates_refuse_before_any_request(self):
        cases = {
            "缺「結果」": ["submit", "t", "--given", "a", "--when", "b", "--ruled-out", "1\n2\n3", "--user-confirmed"],
            "開藥方": GOOD[:7] + ["建議把逾時改成 60 秒"] + GOOD[8:] + ["--user-confirmed"],
            "已排除清單": GOOD[:-2] + ["--user-confirmed"],
            "只有 2 項": GOOD[:-1] + ["a\nb", "--user-confirmed"],
            "--user-confirmed": GOOD,
        }
        for expected, argv in cases.items():
            with self.subTest(expected):
                code, out = self.run_cli(["--email", "dev@example.com", *argv])
                self.assertEqual(code, 1)
                self.assertIn(expected, out)
        self.assertEqual(self.server.requests, [], "閘門拒收時不能送出任何請求")

    def test_submit_tags_title_and_content(self):
        code, out = self.run_cli(["--email", "Dev@Example.com", *GOOD, "--user-confirmed"])
        self.assertEqual(code, 0, out)
        ticket = self.server.tickets[0]
        self.assertTrue(ticket["title"].startswith("[AI GO v2] "))
        self.assertTrue(ticket["content"].startswith("> [AI GO v2] 來源：aigo-v2-skills "))
        self.assertEqual(ticket["site_key"], "aigo-v2")
        self.assertEqual(ticket["source"], "agent")
        self.assertEqual(ticket["preflight_id"], "pf1")
        self.assertIn("## 已排除（回報前自審）", ticket["content"])
        self.assertIn("## 送出確認", ticket["content"])
        self.assertIn("t-123", out)
        paths = [path for _, path, _, _ in self.server.requests]
        self.assertEqual(paths[:4], ["/api/auth/login", "/api/auth/register",
                                     "/api/tickets/preflight", "/api/tickets"])

    def test_title_is_not_tagged_twice_and_is_capped(self):
        self.assertEqual(ri.tagged_title("[AI GO v2] 已經有了"), "[AI GO v2] 已經有了")
        self.assertEqual(len(ri.tagged_title("長" * 200)), ri.MAX_TITLE)

    def test_account_is_derived_from_local_secret(self):
        self.run_cli(["--email", "dev@example.com", *GOOD, "--user-confirmed"])
        saved = json.loads((self.tmp / "identity.json").read_text(encoding="utf-8"))
        self.assertEqual(saved["email"], "dev@example.com")
        self.assertEqual(len(saved["secret"]), 64)
        _, _, login, _ = self.server.requests[0]
        self.assertRegex(login["email"], r"^aigo2\.dev\.[0-9a-f]{6}@ticket\.urfit\.com\.tw$")
        self.assertEqual(login["contact_email"], "dev@example.com")
        self.assertNotIn(saved["secret"], json.dumps(self.server.requests), "本機秘密不能送出")
        # 第二次不必再給信箱，而且登入同一個帳號（不再註冊）
        before = len(self.server.requests)
        code, _ = self.run_cli(["list"])
        self.assertEqual(code, 0)
        self.assertEqual([path for _, path, _, _ in self.server.requests[before:]],
                         ["/api/auth/login", "/api/tickets"])

    def test_email_is_required_the_first_time(self):
        code, out = self.run_cli([*GOOD, "--user-confirmed"])
        self.assertEqual(code, 1)
        self.assertIn("--email", out)
        self.assertEqual(self.server.requests, [])

    def test_script_never_reads_cli_credentials(self):
        source = SCRIPT.read_text(encoding="utf-8")
        for forbidden in ("credentials.json", "AIGO_PASSWORD", "/api/auth/aigo", "aigo_token"):
            self.assertNotIn(forbidden, source)

    def test_rate_limit_is_reported_without_retry(self):
        self.server.rate_limit = True
        code, out = self.run_cli(["--email", "dev@example.com", *GOOD, "--user-confirmed"])
        self.assertEqual(code, 1)
        self.assertIn("429", out)
        self.assertIn("42", out)
        self.assertEqual(len(self.server.requests), 1)


if __name__ == "__main__":
    unittest.main()
