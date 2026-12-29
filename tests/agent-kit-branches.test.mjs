import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const read = (file) => readFileSync(join(process.cwd(), file), "utf8");
const { branches } = JSON.parse(read("scripts/agents/kit.json"));
const workflow = read(".github/workflows/deploy.yml").replace(/^[ \t]*(?:#.*)?\r?\n/gm, "");

// The branch names listed under one trigger ("push" or "pull_request") of the
// deploy workflow, read from its "- <branch>" lines.
const triggerBranches = (trigger) => {
  const block = workflow.match(
    new RegExp(`^  ${trigger}:\\n    branches:\\n((?:      - .+\\n)+)`, "m"),
  );
  assert.ok(block, `deploy.yml lists branches under ${trigger}`);
  return block[1].split("\n").filter(Boolean).map((line) => line.replace(/^\s*- /, "").trim());
};

test("the kit lands on dev and releases to main", () => {
  assert.equal(branches.land, "dev");
  assert.equal(branches.release, "main");
});

for (const trigger of ["push", "pull_request"]) {
  test(`the deploy workflow runs on ${trigger} to the kit's branches`, () => {
    const listed = triggerBranches(trigger);
    assert.deepEqual(listed.sort(), [branches.land, branches.release].sort());
  });
}

test("the workflow picks production only for the release branch", () => {
  const compared = [...workflow.matchAll(/github\.(?:ref_name|base_ref) == '([^']+)'/g)].map((match) => match[1]);
  assert.ok(compared.length > 0, "deploy.yml compares the branch name");
  assert.deepEqual([...new Set(compared)], [branches.release]);
});

const workerName = (environment) => {
  const block = read("wrangler.jsonc").match(new RegExp(`"${environment}":\\s*\\{([^{}]*)`));
  const name = block?.[1].match(/"name":\s*"([^"]+)"/);
  assert.ok(name, `wrangler.jsonc gives env.${environment} a name`);
  return name[1];
};

test("the kitchen extras name the production Worker from wrangler.jsonc", () => {
  const named = [...read("docs/agents/kitchen-extras.md").matchAll(/--name ([\w-]+)/g)].map((match) => match[1]);
  assert.ok(named.length > 0, "the extras name a Worker");
  assert.deepEqual([...new Set(named)], [workerName("production")]);
});

test("the deployment doc's branch table names the Workers from wrangler.jsonc", () => {
  const doc = read("docs/operations/deployment.md");
  for (const [branch, environment] of [[branches.land, "preview"], [branches.release, "production"]]) {
    const row = doc.match(new RegExp(`^\\| \`${branch}\` \\| \`${environment}\` \\| \`([^\`]+)\``, "m"));
    assert.ok(row, `deployment.md has a ${branch} / ${environment} row`);
    assert.equal(row[1], workerName(environment));
  }
});
