"""check_update.py 的離線測試：遠端用 file:// 與暫存目錄模擬，不連網路。"""
import io
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import check_update as cu  # noqa: E402


def make_archive(version: str, skill: str = "aigo-cli") -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        base = f"aigo-v2-skills-main/skills/{skill}/"
        archive.writestr(base + "SKILL.md", f"---\nname: {skill}\n---\n# new {version}\n")
        archive.writestr(base + "VERSION", version + "\n")
        archive.writestr(base + "references/new.md", "new")
        archive.writestr("aigo-v2-skills-main/skills/other/SKILL.md", "other")
    return buf.getvalue()


class Sandbox(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.remote_version = self.tmp / "REMOTE_VERSION"
        self.archive = self.tmp / "main.zip"
        patches = [
            mock.patch.object(cu, "STATE_FILE", self.tmp / "state.json"),
            mock.patch.object(cu, "REMOTE_VERSION_URL", self.remote_version.as_uri()),
            mock.patch.object(cu, "REMOTE_ARCHIVE_URL", self.archive.as_uri()),
            mock.patch.object(cu, "USE_GH", False),
            mock.patch.object(cu, "embedded_version", lambda: None),
            mock.patch.object(cu, "cli_too_old", lambda directory: None),
            mock.patch.object(cu, "cli_not_v2", lambda: False),
        ]
        for patch in patches:
            patch.start()
            self.addCleanup(patch.stop)

    def copy_install(self, version: str) -> Path:
        skill = self.tmp / "agent" / "skills" / "aigo-cli"
        (skill / "references").mkdir(parents=True)
        (skill / "SKILL.md").write_text("old", encoding="utf-8")
        (skill / "VERSION").write_text(version + "\n", encoding="utf-8")
        (skill / "references" / "stale.md").write_text("stale", encoding="utf-8")
        (skill / ".env").write_text("KEEP=1", encoding="utf-8")
        unit = cu.resolve_unit(skill)
        patch = mock.patch.object(cu, "resolve_unit", lambda start=None: unit)
        patch.start()
        self.addCleanup(patch.stop)
        return skill


class VersionTests(unittest.TestCase):
    def test_compare(self):
        self.assertTrue(cu.is_newer("0.10.0", "0.9.9"))
        self.assertFalse(cu.is_newer("0.2.0", "0.2.0"))
        self.assertFalse(cu.is_newer("garbage", "0.2.0"))

    def test_frontmatter_version(self):
        text = '---\nname: aigo\ndescription: x\nmetadata:\n  version: "0.3.1"\n---\n# T\n'
        self.assertEqual(cu.frontmatter_version(text), "0.3.1")
        self.assertIsNone(cu.frontmatter_version("---\nname: aigo\n---\n# T\n"))
        self.assertIsNone(cu.frontmatter_version("# no frontmatter\n  version: \"9.9.9\"\n"))


class UnitTests(Sandbox):
    def test_single_skill_copy(self):
        skill = self.copy_install("0.1.0")
        self.assertEqual(cu.resolve_unit(), {"path": str(skill.resolve()), "kind": "copy", "skill": "aigo-cli"})

    def test_skill_inside_repo_resolves_to_repo(self):
        repo = self.tmp / "repo"
        (repo / "skills" / "aigo").mkdir(parents=True)
        (repo / "VERSION").write_text("0.2.0\n", encoding="utf-8")
        unit = cu.resolve_unit(repo / "skills" / "aigo")
        self.assertEqual((unit["kind"], unit["path"]), ("bundle", str(repo.resolve())))
        (repo / ".git").mkdir()
        self.assertEqual(cu.resolve_unit(repo)["kind"], "git")


class SyncTests(Sandbox):
    def test_copy_install_is_mirrored(self):
        skill = self.copy_install("0.1.0")
        self.remote_version.write_text("0.2.0\n", encoding="utf-8")
        self.archive.write_bytes(make_archive("0.2.0"))
        result = cu.check()
        self.assertEqual([item["status"] for item in result["installs"]], ["synced"])
        self.assertEqual((skill / "VERSION").read_text(encoding="utf-8").strip(), "0.2.0")
        self.assertTrue((skill / "references" / "new.md").exists())
        self.assertFalse((skill / "references" / "stale.md").exists(), "遠端沒有的檔案要刪掉")
        self.assertTrue((skill / ".env").exists(), "保留清單裡的檔案不能刪")
        self.assertFalse((skill / "other").exists(), "不能把別的技能寫進來")
        self.assertIn("重新讀取", cu.render(result))

    def test_up_to_date_is_silent(self):
        self.copy_install("0.2.0")
        self.remote_version.write_text("0.2.0\n", encoding="utf-8")
        result = cu.check()
        self.assertEqual(result["installs"], [])
        self.assertEqual(cu.render(result), "")

    def test_offline_says_it_did_not_check(self):
        self.copy_install("0.1.0")
        result = cu.check()
        self.assertIsNone(result["remote"])
        text = cu.render(result)
        self.assertIn("沒有檢查到更新", text)
        self.assertIn("0.1.0", text)
        self.assertIn("可以先繼續", text)
        self.assertEqual(len(text.splitlines()), 1)

    def test_stale_cache_counts_as_checked(self):
        self.copy_install("0.2.0")
        cu.save_state({"remote_cache": {"version": "0.2.0", "fetched_at": 0}})
        result = cu.check()
        self.assertEqual(result["remote"], "0.2.0")
        self.assertEqual(cu.render(result), "")

    def test_every_non_synced_message_says_what_to_do(self):
        for status, detail in (
            cu.sync_copy(self.tmp, "aigo-cli", None),
            ("notice", cu.sync_unit({"path": str(self.tmp), "kind": "bundle", "skill": None}, [])[1]),
        ):
            with self.subTest(status=status):
                self.assertIn("可以先繼續", detail)

    def test_check_only_does_not_write(self):
        skill = self.copy_install("0.1.0")
        self.remote_version.write_text("0.2.0\n", encoding="utf-8")
        self.archive.write_bytes(make_archive("0.2.0"))
        result = cu.check(check_only=True)
        self.assertEqual(result["installs"][0]["status"], "outdated")
        self.assertEqual((skill / "VERSION").read_text(encoding="utf-8").strip(), "0.1.0")

    def test_failed_sync_is_throttled(self):
        self.copy_install("0.1.0")
        self.remote_version.write_text("0.2.0\n", encoding="utf-8")
        self.assertEqual(cu.check()["installs"][0]["status"], "failed")
        self.assertEqual(cu.check()["installs"], [], "同一個遠端版本 3 小時內不重試")
        self.assertEqual(cu.check(force=True)["installs"][0]["status"], "failed")

    def test_bundle_install_only_notifies(self):
        repo = self.tmp / "plugin"
        (repo / "skills" / "aigo").mkdir(parents=True)
        (repo / "VERSION").write_text("0.1.0\n", encoding="utf-8")
        unit = cu.resolve_unit(repo)
        with mock.patch.object(cu, "resolve_unit", lambda start=None: unit):
            self.remote_version.write_text("0.2.0\n", encoding="utf-8")
            result = cu.check()
        self.assertEqual(result["installs"][0]["status"], "notice")
        self.assertEqual((repo / "VERSION").read_text(encoding="utf-8").strip(), "0.1.0")

    def test_other_registered_installs_are_synced(self):
        first = self.copy_install("0.1.0")
        second = self.tmp / "elsewhere" / "aigo-cli"
        second.mkdir(parents=True)
        (second / "SKILL.md").write_text("old", encoding="utf-8")
        (second / "VERSION").write_text("0.1.0\n", encoding="utf-8")
        cu.save_state({"installs": {str(second): {"kind": "copy", "skill": "aigo-cli", "local": "0.1.0"}}})
        self.remote_version.write_text("0.2.0\n", encoding="utf-8")
        self.archive.write_bytes(make_archive("0.2.0"))
        result = cu.check()
        self.assertEqual(len(result["installs"]), 2)
        for path in (first, second):
            self.assertEqual((path / "VERSION").read_text(encoding="utf-8").strip(), "0.2.0")

    def test_cli_embedded_version_is_a_requirement(self):
        self.copy_install("0.1.0")
        with mock.patch.object(cu, "embedded_version", lambda: "0.3.0"):
            result = cu.check()
        self.assertEqual(result["required_by_cli"], "0.3.0")
        self.assertIn("0.3.0", cu.render(result))

    def test_same_named_legacy_cli_is_reported_and_not_version_checked(self):
        self.copy_install("0.2.0")
        self.remote_version.write_text("0.2.0\n", encoding="utf-8")
        too_old = mock.Mock(return_value=("0.0.1", "0.1.0"))
        with mock.patch.object(cu, "cli_not_v2", lambda: True), mock.patch.object(cu, "cli_too_old", too_old):
            result = cu.check()
        text = cu.render(result)
        self.assertTrue(result["cli_not_v2"])
        self.assertIn("不是 AI GO v2 的 CLI", text)
        self.assertIn("aigo-getting-started", text)
        self.assertNotIn("aigo update", text)
        too_old.assert_not_called()

    def test_state_file_is_separate_from_legacy_builder(self):
        source = (ROOT / "scripts" / "check_update.py").read_text(encoding="utf-8")
        self.assertIn('".aigo-v2-skills"', source)
        self.assertNotIn('Path.home() / ".aigo"', source)


class ArchiveTests(unittest.TestCase):
    def test_rejects_archive_without_skill(self):
        self.assertIsNone(cu.archive_entries(make_archive("0.2.0", skill="aigo"), "aigo-cli"))
        self.assertIsNone(cu.archive_entries(b"not a zip", "aigo-cli"))


if __name__ == "__main__":
    unittest.main()
