import json
import types
import aigo_host

ACTIONS = {}


class DbBridge:
    def query(self, table, filters=None, limit=100, offset=0):
        raw = aigo_host.call(
            "db.query",
            json.dumps(
                {
                    "table": table,
                    "filters": filters or {},
                    "limit": limit,
                    "offset": offset,
                }
            ),
        )
        envelope = json.loads(raw)
        if not envelope["ok"]:
            raise RuntimeError(envelope["message"])
        return envelope["result"]


class ActionContext:
    def __init__(self, job):
        self.params = job.get("params") or {}
        self.app_id = job["app_id"]
        self.user_id = job.get("user_id")
        self.user_roles = list(job.get("user_roles") or [])
        self.db = DbBridge()


def register_actions(sources_json):
    for name, source in json.loads(sources_json).items():
        module = types.ModuleType(f"action_{name}")
        exec(compile(source, f"{name}.py", "exec"), module.__dict__)
        ACTIONS[name] = module.execute


def run_action(job_json):
    job = json.loads(job_json)
    fn = ACTIONS.get(job["action"])
    if fn is None:
        return json.dumps({"ok": False, "status": 404, "error": "action_not_found"})
    result = fn(ActionContext(job))
    return json.dumps({"ok": True, "result": result})
