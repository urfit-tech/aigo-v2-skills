"""
report_issue.py — AI GO v2 平台問題回報（直達 AI GO 開發團隊的 Scrum Board）

機制與端點沿用舊版 AI GO builder skill 的回報系統（獨立部署，平台掛掉時仍可回報），
差別只有三點：
  1. 每張卡都標 [AI GO v2]：標題加前綴，內文第一行寫來源與版本。
     site_key 照舊是租戶代稱（mogroup、urfit…），從 `aigo auth whoami` 的 `tenant_id` 取得；
     AI GO v2 的租戶 ID 就是租戶子網域的第一段，與舊版看板上的 site_key 同一種值。
  2. 回報帳號不從平台密碼衍生。AI GO v2 的 CLI 只存 token，所以改用本機隨機產生的
     秘密（`~/.aigo-v2-skills/report_identity.json`，權限 600）＋回報者信箱衍生。
     回報系統的「AI GO 驗證登入」只認舊版平台的 token，本腳本不使用。
  3. 零相依：只用標準函式庫，不需要 uv。Python 的憑證庫驗不過時改用系統的 curl 重送。

用法：
    python scripts/report_issue.py submit "一句話標題" \
        --given "情境：想完成什麼、當時在什麼狀態" --when "操作：做了什麼" \
        --then "結果：實際發生什麼（錯誤原文關鍵段落）" --expected "預期：依文件應該怎樣" \
        --ruled-out "已排除清單（每行一項，至少三項）" \
        --user-confirmed --email you@example.com \
        --image 截圖.png
    python scripts/report_issue.py submit "標題" --body-file report.md --user-confirmed
    python scripts/report_issue.py list
    python scripts/report_issue.py show <ticket_id>

閘門（缺一不建卡）：
  - BDD 骨架：情境、操作、結果三段都要有。
  - 不開藥方：內文出現技術建議、修法、根因猜測就拒收。
  - 回報前自審：`--ruled-out` 至少三項（references/pre-report-self-grill.md）。
  - 送出確認：使用者看過摘要並同意，才帶 `--user-confirmed`。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
import uuid
from pathlib import Path

DEFAULT_API = "https://urfit-ticket-widget.agent99apps.workers.dev"
ACCOUNT_DOMAIN = "ticket.urfit.com.tw"  # 不收信網域，僅作帳號識別
PRODUCT_TAG = "[AI GO v2]"
SITE_KEY_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
SKILL_DIR = Path(__file__).resolve().parent.parent

MAX_TITLE = 80
MAX_CONTENT = 4000
MAX_IMAGES = 10
MAX_IMAGE_BYTES = 8 * 1024 * 1024
IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
               ".webp": "image/webp", ".gif": "image/gif"}

BDD_SECTIONS = [
    ("given", "情境（想完成什麼、當時在什麼狀態）"),
    ("when", "操作（做了什麼）"),
    ("then", "結果（實際發生什麼）"),
    ("expected", "預期（依文件應該怎樣）"),
    ("context", "環境／補充"),
]
REQUIRED_BDD = ("given", "when", "then")
BDD_BODY_MARKERS = ("情境", "操作", "結果")
PRESCRIPTIVE_PATTERNS = (
    r"建議(把|將|改|用|加|移除|採用|在)", r"應該(改|把|將|用|加|移除)", r"應改為", r"修法",
    r"實作方式", r"實作建議", r"怎麼修", r"如何修", r"root cause", r"根因(是|在|為)", r"請修改",
)
RULED_OUT_HEADING = "已排除（回報前自審）"
RULED_OUT_MARKER = "已排除"
RULED_OUT_MIN_ITEMS = 3
USER_CONFIRM_HEADING = "送出確認"
USER_CONFIRM_LINE = "使用者已看過摘要（情境／操作／結果／預期／已排除清單）並同意送出。"


class Refused(RuntimeError):
    """閘門拒收或回報系統拒絕；訊息直接印給 agent。"""


class Unconfirmed(Refused):
    """請求已送出但沒有收到回應：回報可能已經建立。"""


def api_base() -> str:
    return os.environ.get("URFIT_TICKET_API", DEFAULT_API).rstrip("/")


def identity_file() -> Path:
    return Path(os.environ.get(
        "AIGO_V2_REPORT_IDENTITY_FILE", str(Path.home() / ".aigo-v2-skills" / "report_identity.json")))


# === HTTP ===

def curl_request(method: str, url: str, data: bytes | None, content_type: str, token: str) -> tuple[int, bytes]:
    """
    Python 的憑證庫驗不過時改用系統的 curl 重送（仍然驗證憑證，只是換成系統的信任庫）。
    Windows 上的 Python 只認得已經快取在系統裡的根憑證，遇到較新的憑證鏈會誤報過期。
    標頭經 stdin 傳入、內文放暫存檔，token 不會出現在行程列表。
    """
    config = [f'url = "{url}"', f'request = "{method}"', "silent", "show-error", 'max-time = 60',
              'write-out = "\\n%{http_code}"']
    if token:
        config.append(f'header = "Authorization: Bearer {token}"')
    tmp = None
    try:
        if data is not None:
            with tempfile.NamedTemporaryFile(delete=False) as handle:
                handle.write(data)
                tmp = handle.name
            config += [f'header = "Content-Type: {content_type}"', f'data-binary = "@{Path(tmp).as_posix()}"']
        proc = subprocess.run(["curl", "--config", "-"], input="\n".join(config).encode("utf-8"),
                              capture_output=True, timeout=90)
    except (OSError, subprocess.SubprocessError) as err:
        raise Refused(f"連不到回報系統：{err}。確認網路後重試。") from err
    finally:
        if tmp:
            os.unlink(tmp)
    body, _, code = proc.stdout.rpartition(b"\n")
    if proc.returncode != 0 or not code.strip().isdigit():
        raise Refused(f"連不到回報系統：{proc.stderr.decode('utf-8', 'replace').strip()[:200]}。確認網路後重試。")
    return int(code), body


def request(method: str, path: str, payload: dict | None = None, token: str = "",
            raw: bytes | None = None, content_type: str = "application/json") -> tuple[int, dict, str]:
    """回傳 (狀態碼, JSON 物件或空 dict, 原文前 300 字)。連線失敗拋 Refused。"""
    data = raw if raw is not None else (json.dumps(payload).encode("utf-8") if payload is not None else None)
    req = urllib.request.Request(api_base() + path, data=data, method=method)
    if data is not None:
        req.add_header("Content-Type", content_type)
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            status, body, retry_header = resp.status, resp.read(), resp.headers.get("Retry-After")
    except urllib.error.HTTPError as err:
        status, body, retry_header = err.code, err.read(), err.headers.get("Retry-After")
    except (urllib.error.URLError, OSError) as err:
        if "CERTIFICATE_VERIFY_FAILED" in str(err) and not shutil.which("curl"):
            raise Refused(
                "連不到回報系統：這台電腦的 Python 驗不過回報系統的憑證，而且沒有 curl 可以改用。"
                "安裝 curl 之後重試，或換一台電腦送出。"
            ) from err
        if "CERTIFICATE_VERIFY_FAILED" not in str(err):
            raise Refused(f"連不到回報系統：{err}。確認網路後重試。") from err
        status, body = curl_request(method, api_base() + path, data, content_type, token)
        retry_header = None
    text = body.decode("utf-8", "replace")
    try:
        parsed = json.loads(text)
    except ValueError:
        parsed = {}
    if not isinstance(parsed, dict):
        parsed = {}
    if status == 429:
        wait = parsed.get("retry_after") or retry_header or 60
        raise Refused(f"被回報系統限流（HTTP 429）：約 {wait} 秒後再試。腳本不自動重試，不要連續重送。")
    return status, parsed, text[:300]


# === 身分 ===

def read_identity() -> dict:
    try:
        saved = json.loads(identity_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return saved if isinstance(saved, dict) else {}


def write_identity(saved: dict) -> None:
    path = identity_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(saved, ensure_ascii=False, indent=2), encoding="utf-8")
    try:
        path.chmod(0o600)
    except OSError:
        pass


def whoami_tenant() -> str:
    """`aigo auth whoami` 的 tenant_id；沒裝 CLI、沒登入、輸出不是 JSON 都回空字串。"""
    if os.environ.get("AIGO_V2_REPORT_NO_CLI", "") == "1" or not shutil.which("aigo"):
        return ""
    try:
        proc = subprocess.run(["aigo", "auth", "whoami"], capture_output=True, timeout=15)
        tenant = json.loads(proc.stdout.decode("utf-8", "replace")).get("tenant_id", "")
    except (OSError, subprocess.SubprocessError, ValueError, AttributeError):
        return ""
    return str(tenant).strip().lower() if proc.returncode == 0 else ""


def resolve_site_key(site_arg: str | None) -> tuple[str, str]:
    """
    回傳 (site_key, 來源)。順序：--site、AIGO_REPORT_SITE_KEY、aigo auth whoami、上次用過的值。
    都沒有就拒收，請 agent 向使用者問租戶代稱，不猜。
    """
    candidates = [
        (site_arg, "--site"),
        (os.environ.get("AIGO_REPORT_SITE_KEY"), "AIGO_REPORT_SITE_KEY"),
        (whoami_tenant(), "aigo auth whoami"),
        (read_identity().get("site_key"), "上次使用的值"),
    ]
    for value, source in candidates:
        value = (value or "").strip().lower()
        if not value:
            continue
        if not SITE_KEY_RE.match(value):
            raise Refused(f"site_key「{value}」（來自 {source}）不是租戶代稱的格式（小寫英數與連字號，例：urfit）。")
        return value, source
    raise Refused(
        "需要租戶代稱（site_key，例：urfit、mogroup）：開發團隊靠它分辨是哪個租戶的問題。\n"
        "  登入 aigo CLI 後會自動從 aigo auth whoami 取得；沒有 CLI 時加 --site <租戶代稱>，"
        "或設定環境變數 AIGO_REPORT_SITE_KEY。只需要給一次，之後存在本機。"
    )


def load_identity(email_arg: str | None) -> dict:
    """讀或建立本機回報身分。信箱來源：--email、AIGO_REPORT_EMAIL、已存的身分檔。"""
    saved = read_identity()
    email = (email_arg or os.environ.get("AIGO_REPORT_EMAIL") or saved.get("email") or "").strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise Refused(
            "需要回報者信箱（開發團隊回覆時用來認人）：加 --email you@example.com，"
            "或設定環境變數 AIGO_REPORT_EMAIL。只需要給一次，之後存在本機。"
        )
    secret = saved.get("secret") if saved.get("email") == email else None
    if not secret:
        secret = secrets.token_hex(32)
        write_identity({**saved, "email": email, "secret": secret})
    digest = hashlib.sha256(f"urfit-ticket:aigo-v2:{email}:{secret}".encode()).hexdigest()
    local = re.sub(r"[^a-z0-9._-]", "-", email.split("@")[0])
    return {
        "email": f"aigo2.{local}.{digest[:6]}@{ACCOUNT_DOMAIN}",
        "password": digest,
        "contact_email": email,
        "display_name": email.split("@")[0],
    }


def authenticate(email_arg: str | None) -> str:
    """以本機衍生帳號登入；帳號不存在就註冊。回傳回報系統的 access token。"""
    creds = load_identity(email_arg)
    status, data, text = request("POST", "/api/auth/login", {
        "email": creds["email"], "password": creds["password"], "contact_email": creds["contact_email"]})
    if status == 200:
        return data["access_token"]
    if status != 401:
        raise Refused(f"回報系統登入失敗（HTTP {status}）：{text}。稍後重試；連續失敗就不是這台電腦的問題。")
    status, data, text = request("POST", "/api/auth/register", {
        "email": creds["email"], "password": creds["password"],
        "display_name": creds["display_name"], "contact_email": creds["contact_email"]})
    if status == 200:
        return data["access_token"]
    raise Refused(f"回報帳號建立失敗（HTTP {status}）：{text}。稍後重試；連續失敗就不是這台電腦的問題。")


# === 閘門 ===

def compose_body(args: argparse.Namespace) -> str:
    if args.body_file:
        return Path(args.body_file).read_text(encoding="utf-8").strip()
    if any(getattr(args, key) for key, _ in BDD_SECTIONS):
        return "\n\n".join(
            f"## {heading}\n{getattr(args, key)}" for key, heading in BDD_SECTIONS if getattr(args, key))
    return (args.body or "").strip()


def check_bdd(args: argparse.Namespace, body: str) -> None:
    structured = any(getattr(args, key) for key, _ in BDD_SECTIONS) and not args.body_file
    if structured:
        missing = [heading.split("（")[0] for key, heading in BDD_SECTIONS
                   if key in REQUIRED_BDD and not getattr(args, key)]
    else:
        missing = [marker for marker in BDD_BODY_MARKERS if marker not in body]
    if missing:
        raise Refused(
            f"拒收：缺「{'、'.join(missing)}」。回報要分段寫「在什麼情境、做了什麼、結果是什麼」，不寫解法：\n"
            "  --given 情境　--when 操作　--then 結果　--expected 預期\n"
            "  用 --body 或 --body-file 時，內文須含「情境」「操作」「結果」三個段落。"
        )


def check_no_prescription(body: str) -> None:
    hits = []
    for line in body.splitlines():
        for pattern in PRESCRIPTIVE_PATTERNS:
            match = re.search(pattern, line, re.IGNORECASE)
            if match:
                hits.append(f"  「{match.group(0)}」← {line.strip()[:80]}")
                break
    if hits:
        raise Refused(
            "拒收：內文在開藥方（技術建議、修法、根因猜測）。回報寫行為，不寫解法：\n"
            + "\n".join(hits[:5]) + "\n  改寫成「做了什麼 → 發生了什麼 → 依文件應該怎樣」再送。"
        )


def check_self_grill(args: argparse.Namespace, body: str) -> str:
    if args.ruled_out_file:
        ruled = Path(args.ruled_out_file).read_text(encoding="utf-8").strip()
    else:
        ruled = (args.ruled_out or "").strip()
    if ruled:
        items = [line for line in ruled.splitlines() if line.strip()]
        if len(items) < RULED_OUT_MIN_ITEMS:
            raise Refused(
                f"拒收：--ruled-out 只有 {len(items)} 項（至少 {RULED_OUT_MIN_ITEMS} 項，每行一項）。")
        return ruled
    if RULED_OUT_MARKER in body:
        return ""
    raise Refused(
        "拒收：缺「已排除清單」。預設平台正確、失敗是自己操作有誤；先走完 "
        "references/pre-report-self-grill.md 的六輪自審，再用 --ruled-out 或 --ruled-out-file "
        f"送出至少 {RULED_OUT_MIN_ITEMS} 項（每項附指令與輸出節錄）。"
    )


def check_user_confirmed(args: argparse.Namespace) -> None:
    if not args.user_confirmed:
        raise Refused(
            "拒收：缺 --user-confirmed。先把摘要（情境／操作／結果／預期／已排除）拿給使用者，"
            "問要不要提交給開發團隊；使用者同意才加上這個旗標重送。沒問過就帶旗標是替使用者決定。"
        )


# === 標記 ===

def local_versions() -> str:
    """內文第一行的來源說明：技能版本與 aigo CLI 版本。"""
    try:
        skills = (SKILL_DIR / "VERSION").read_text(encoding="utf-8").strip()
    except OSError:
        skills = "未知"
    cli = "未安裝"
    if shutil.which("aigo"):
        try:
            out = subprocess.run(["aigo", "--version"], capture_output=True, timeout=10).stdout
            cli = out.decode("utf-8", "replace").strip() or "未知"
        except (OSError, subprocess.SubprocessError):
            cli = "未知"
    return f"> {PRODUCT_TAG} 來源：aigo-v2-skills {skills}｜CLI：{cli}"


def tagged_title(title: str) -> str:
    title = title.strip()
    if not title.startswith(PRODUCT_TAG):
        title = f"{PRODUCT_TAG} {title}"
    return title[:MAX_TITLE]


def tagged_content(body: str) -> str:
    return f"{local_versions()}\n\n{body}"[:MAX_CONTENT]


# === 指令 ===

def upload_images(token: str, paths: list) -> list:
    if len(paths) > MAX_IMAGES:
        raise Refused(f"截圖最多 {MAX_IMAGES} 張（收到 {len(paths)} 張）")
    keys = []
    for raw in paths:
        path = Path(raw)
        ctype = IMAGE_TYPES.get(path.suffix.lower())
        if not path.is_file():
            raise Refused(f"找不到截圖：{path}")
        if not ctype:
            raise Refused(f"不支援的圖片格式：{path.name}（僅收 png/jpg/webp/gif）")
        data = path.read_bytes()
        if len(data) > MAX_IMAGE_BYTES:
            raise Refused(f"{path.name} 超過單張 8MB 上限")
        status, parsed, text = request("POST", "/api/uploads", token=token, raw=data, content_type=ctype)
        if status != 201:
            raise Refused(f"截圖上傳失敗（HTTP {status}）：{text}。可以重試，或拿掉 --image 先送出文字。")
        keys.append(parsed["key"])
    return keys


def preflight(token: str, title: str, content: str, site_key: str) -> str:
    """開單前查既有卡。只查、只記，不改流程；任何失敗都回空字串照常送出。"""
    if os.environ.get("URFIT_TICKET_PREFLIGHT", "1") == "0":
        return ""
    try:
        status, data, _ = request("POST", "/api/tickets/preflight",
                                  {"title": title, "content": content, "site_key": site_key}, token)
    except Refused as err:
        print(f"沒有查到是否已有相同的回報（{err}），照常送出")
        return ""
    if status != 200:
        print(f"沒有查到是否已有相同的回報（HTTP {status}），照常送出")
        return ""
    match = data.get("match") or {}
    print(f"查既有的回報：{data.get('decision', 'none')} {match.get('title', '')}（只是記錄，照常送出）")
    return data.get("preflight_id") or ""


def cmd_submit(args: argparse.Namespace) -> int:
    body = compose_body(args)
    if not body:
        raise Refused("需要內文：用 --given/--when/--then/--expected、--body 或 --body-file")
    check_bdd(args, body)
    check_no_prescription(body)
    ruled = check_self_grill(args, body)
    if ruled:
        body = f"{body}\n\n## {RULED_OUT_HEADING}\n{ruled}"
    check_user_confirmed(args)
    body = f"{body}\n\n## {USER_CONFIRM_HEADING}\n{USER_CONFIRM_LINE}"
    title, content = tagged_title(args.title), tagged_content(body)
    site_key, site_source = resolve_site_key(args.site)
    print(f"site_key：{site_key}（來源：{site_source}）")

    try:
        return _send(args, title, content, site_key)
    except Unconfirmed:
        raise
    except Refused as err:
        # 走到這裡的失敗都發生在卡片建立之前，或是回報系統明確拒絕：明講沒有送出，使用者才知道要不要重來
        raise Refused(
            f"{err}\n回報沒有送出。內容沒有遺失：用同一個指令重試即可；"
            "一直送不出去時，請使用者先用其他方式通知 AI GO 團隊。"
        ) from err


def _send(args: argparse.Namespace, title: str, content: str, site_key: str) -> int:
    token = authenticate(args.email)
    preflight_id = preflight(token, title, content, site_key)
    payload = {
        "title": title, "content": content, "source": "agent", "site_key": site_key,
        "client_msg_id": str(uuid.uuid4()), "attachments": upload_images(token, args.image or []),
    }
    try:
        status, data, text = request(
            "POST", "/api/tickets", {**payload, "preflight_id": preflight_id} if preflight_id else payload, token)
        if preflight_id and status in (400, 409) and "preflight" in text:
            payload["client_msg_id"] = str(uuid.uuid4())
            status, data, text = request("POST", "/api/tickets", payload, token)
    except Refused as err:
        # 請求已經送出、回應沒有回來：回報可能已經建立，不能說「沒有送出」
        raise Unconfirmed(
            f"{err}\n送出時連線中斷，不確定回報有沒有建立。"
            "先執行 report_issue.py list 看有沒有這一筆；沒有再用同一個指令重送。"
        ) from err
    if status != 201:
        raise Refused(f"回報失敗（HTTP {status}）：{text}")
    if preflight_id:
        try:
            request("POST", f"/api/tickets/preflight/{preflight_id}/outcome", {"outcome": "submitted"}, token)
        except Refused:
            pass
    write_identity({**read_identity(), "site_key": site_key})
    print(f"已回報（{site_key}）：{title}")
    print(f"ticket_id: {data['ticket_id']}")
    print(f"目前狀態: {data.get('status')}（追蹤：report_issue.py show {data['ticket_id']}）")
    return 0


def cmd_list(args: argparse.Namespace) -> int:
    status, data, text = request("GET", "/api/tickets", token=authenticate(args.email))
    if status != 200:
        raise Refused(f"讀取失敗（HTTP {status}）：{text}")
    tickets = data.get("tickets", [])
    if not tickets:
        print("（尚無回報紀錄；換過信箱或身分檔會變成另一個回報帳號）")
    for ticket in tickets:
        print(f"[{ticket['status']:>13}] {ticket['id'][:8]}…  {ticket['title']}")
    return 0


def cmd_show(args: argparse.Namespace) -> int:
    status, data, text = request("GET", f"/api/tickets/{args.ticket_id}", token=authenticate(args.email))
    if status == 404:
        raise Refused("找不到這筆回報（id 錯誤，或不屬於目前的回報帳號）")
    if status != 200:
        raise Refused(f"讀取失敗（HTTP {status}）：{text}")
    ticket = data["ticket"]
    print(f"{ticket['title']}\n狀態：{ticket['status']}｜建立：{ticket['created_at'][:16]}\n" + "-" * 40)
    labels = {"user": "回報者", "agent": "AI Agent", "staff": "官方回覆"}
    for message in data.get("messages", []):
        print(f"\n[{labels.get(message['role'], message['role'])}] {message['sent_at'][:16]}")
        print(message["content"])
        for url in message.get("attachments") or []:
            print(f"附件：{url}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="AI GO v2 平台問題回報（BDD：寫行為，不寫解法）")
    parser.add_argument("--email", help="回報者信箱（只需給一次，之後存在本機）")
    sub = parser.add_subparsers(dest="command", required=True)
    submit = sub.add_parser("submit", help="提交回報")
    submit.add_argument("title", help="一句話標題（會自動加上 [AI GO v2] 前綴）")
    submit.add_argument("--given", help="情境：想完成什麼、當時在什麼狀態")
    submit.add_argument("--when", "--steps", dest="when", help="操作：做了什麼")
    submit.add_argument("--then", "--actual", dest="then", help="結果：實際發生什麼")
    submit.add_argument("--expected", help="預期：依文件應該怎樣")
    submit.add_argument("--context", help="環境／補充（專案、時間、request id）")
    submit.add_argument("--body", help="自由格式內文（須含情境、操作、結果三段）")
    submit.add_argument("--body-file", help="從檔案讀內文")
    submit.add_argument("--image", action="append", help="截圖路徑，可重複")
    submit.add_argument("--ruled-out", help="已排除清單，每行一項，至少三項")
    submit.add_argument("--ruled-out-file", help="從檔案讀已排除清單")
    submit.add_argument("--user-confirmed", action="store_true", help="使用者已看過摘要並同意送出")
    submit.add_argument("--site", help="租戶代稱（例：urfit）；不給時從 aigo auth whoami 取得")
    submit.set_defaults(func=cmd_submit)
    listing = sub.add_parser("list", help="列出自己回報過的問題與狀態")
    listing.set_defaults(func=cmd_list)
    show = sub.add_parser("show", help="單筆詳情（含官方回覆）")
    show.add_argument("ticket_id")
    show.set_defaults(func=cmd_show)
    return parser


def main(argv: list | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    args = build_parser().parse_args(argv)
    try:
        return args.func(args)
    except Refused as err:
        print(err)
        return 1


if __name__ == "__main__":
    sys.exit(main())
