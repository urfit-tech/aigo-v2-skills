import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function read(skill: string, guide?: string) {
  const file = guide ? "references/" + guide + ".md" : "SKILL.md";
  return readFileSync(join(import.meta.dir, "../skills/aigo-" + skill, file), "utf8");
}

function decision(text: string, subject: string) {
  const rows = text
    .split("\n")
    .filter((line) => line.startsWith("|") && line.split("|")[1].includes(subject));
  expect(rows, subject).toHaveLength(1);
  return rows[0]
    .split("|")
    .slice(2, -1)
    .map((cell) => cell.trim());
}

test("Blueprint planned IDs do not imply queued or deployed builds", () => {
  const guide = read("console", "diagnostics");
  const [plan, stop] = decision(guide, "PlanResponse.build_runs");
  expect(plan).toContain("尚未排隊");
  expect(stop).toContain("不輪詢");
  const [applied, track] = decision(guide, "ApplyResponse.build_runs");
  expect(applied).toContain("已排隊");
  expect(track).toContain("build_id");
  const [partial, inspect] = decision(guide, "partial_apply.build_runs");
  expect(partial).toMatch(/只確認.*列出.*已排隊/);
  expect(inspect).toContain("completed_sources");
  expect(decision(guide, "結果不明")[1]).toContain("不重送");
  expect(guide).toMatch(/succeeded.*auto_deployed.*true.*寫入部署/);
});

test("partial backup writes survive and unknown steps must be reconciled", () => {
  const recovery = read("console", "data-services").split("## 失敗處理")[1];
  expect(recovery).toMatch(/partial_apply.*已確認的寫入.*版本/);
  expect(recovery).toMatch(/unknown.*尚未確認.*核對叢集現況/);
  expect(recovery).toContain("不會回滾已完成的寫入");
  expect(recovery).not.toContain("系統會回滾");
  expect(recovery).toMatch(/不要直接重送/);
});

test("console outbound limits distinguish an empty allowlist from removing the policy", () => {
  const guide = read("console", "workloads");
  const section = guide.split("### 設定對外連線限制")[1].split("\n### ")[0];
  expect(section).toMatch(/GitOps.*唯讀/);
  expect(section).toMatch(/清單留空會封鎖所有外部連線/);
  expect(section).toMatch(/關閉開關.*移除.*限制/);
  expect(section).toContain("不支援網域名稱");
  expect(section).toMatch(/預覽變更.*只要求預覽時停在這裡/);
  expect(guide).toMatch(/綁定.*不要自動移除綁定或放寬限制/);
});

test("console Worker Secret edits preserve old keys and distinguish draft from save", () => {
  const guide = read("console", "workers");
  const steps = guide.split("### 在主控台新增一個鍵")[1].split("### ")[0];
  expect(steps).toContain("更新工作負載規格與 Secret 參照");
  expect(steps).toContain("API_KEY, MAIL_KEY, SIGNING_KEY");
  expect(steps).toMatch(/只預覽.*加入草稿.*停在套用前/);
  expect(steps).toContain("「儲存設定」會直接送出變更");
  expect(steps).not.toContain("aigo deploy");
  expect(decision(guide, "保留現況")[1]).toContain("省略");
  expect(decision(guide, "解除所有參照")[1]).toContain("[]");
});

test("console source builds check mode and storage before uploading", () => {
  const guide = read("console", "workloads");
  expect(decision(guide, "cloud_saas")[0]).toMatch(/不支援.*資料夾.*ZIP.*Git/);
  expect(decision(guide, "self_hosted")[1]).toMatch(/需要持久化物件儲存.*暫存.*停下/);
  expect(guide).toMatch(/規劃.*就會上傳/);
});

test("Gateway policy changes check eligibility, privileges and redeploy effects", () => {
  const guide = read("console", "ai-gateway");
  expect(decision(guide, "cloud_saas")[0]).toBe("僅 Worker");
  expect(decision(guide, "managed_dedicated")[0]).toContain("Service、CronJob");
  expect(guide).toMatch(/預覽與套用.*Deploy.*ReadSecret.*AAL3/);
  expect(decision(guide, "輪替工作負載憑證")[0]).toContain("redeploy");
  expect(decision(guide, "移除 Service")[0]).toMatch(/revoked.*redeploy/);
});

test("the architecture decision covers each component and plan constraints", () => {
  const skill = "worker-vs-service";
  const entry = read(skill);
  expect(entry).toContain("每個元件分別判斷");
  expect(entry).not.toContain("命中即定案");
  const hybrid = read(skill, "hybrid-blueprint");
  expect(decision(hybrid, "React SPA")[0]).toBe("Worker");
  expect(decision(hybrid, "pandas 運算")[0]).toContain("Container Service");
  expect(decision(hybrid, "共用交易資料")[0]).toContain("PostgreSQL");
  expect(hybrid).toMatch(/新建受管 PostgreSQL.*自架或 Dedicated.*Free 不支援/);
  const selection = read(skill, "workload-selection");
  expect(decision(selection, "執行設定")[0]).toMatch(/CPU.*記憶體.*探針/);
  expect(decision(selection, "cloud_saas")[2]).toMatch(/等於上限.*無節點偏好/);
  expect(selection).toMatch(/滾動部署.*不保證固定/);
  for (const guide of [read(skill, "automation"), read("console", "computers")]) {
    expect(guide).toMatch(/Free[^。]*不提供 Box/);
  }
});

test("the Worker example requires a model alias and a post-deployment grant", () => {
  const api = read("worker-guide", "bindings-reference").split("### 使用 Workers AI")[1];
  expect(api).toMatch(/default.*先部署.*AI Gateway.*別名.*授權該 Worker/);
  expect(api).toContain("./workers-ai.md");
  const guide = read("worker-guide", "workers-ai");
  expect(guide).toMatch(/本機對應不會授予線上權限/);
  expect(guide).toMatch(/201.*僅確認.*D1.*summary.*Gateway 用量/);
  expect(guide).toContain("task-summaries-dlq");
});

test("migration flags legacy business operations before implementation", () => {
  const skill = "custom-app-migration";
  expect(read(skill)).toMatch(/ctx\.erp.*確認替代方案.*再改寫/);
  expect(read(skill, "assessment")).toMatch(/停下確認替代方案[^#]*ctx\.erp/);
  const steps = read(skill, "verification");
  expect(steps).toContain("--access-gated --secret STORAGE_SIGNING_KEY");
});
