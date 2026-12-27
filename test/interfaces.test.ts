import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXPECTED_TOOLS = [
  "batch_screen_entities",
  "get_sanction_entry",
  "list_sanctions_regimes",
  "sanctions_stats",
  "screen_entity",
];

function parse(res: any) {
  return JSON.parse(res.content[0].text);
}

async function exercise(client: Client) {
  const tools = await client.listTools();
  assert.deepEqual(tools.tools.map((t) => t.name).sort(), EXPECTED_TOOLS);

  const screened = parse(await client.callTool({ name: "screen_entity", arguments: { name: "Vladimir Putin" } }));
  assert.ok(screened.matches.length > 0);
  assert.ok(screened.matches[0].entry_id);

  const batch = parse(await client.callTool({
    name: "batch_screen_entities",
    arguments: { names: ["Wagner", "Zzqxv Nonexistent Trading Company 999"] },
  }));
  assert.equal(batch.summary.screened, 2);
  assert.equal(batch.results[1].status, "clear");

  const rec = parse(await client.callTool({ name: "get_sanction_entry", arguments: { entry_id: screened.matches[0].entry_id } }));
  assert.equal(rec.entry_id, screened.matches[0].entry_id);

  const regimes = parse(await client.callTool({ name: "list_sanctions_regimes", arguments: {} }));
  assert.ok(regimes.regimes.length > 5);

  const stats = parse(await client.callTool({ name: "sanctions_stats", arguments: {} }));
  assert.ok(stats.total_entries > 1000);

  const bad: any = await client.callTool({ name: "get_sanction_entry", arguments: { entry_id: "missing-id" } });
  assert.equal(bad.isError, true);
  assert.equal(parse(bad).code, "NOT_FOUND");
}

test("MCP server over stdio (official MCP client)", async () => {
  const transport = new StdioClientTransport({ command: process.execPath, args: [join(ROOT, "dist/src/mcp-server.js")], cwd: ROOT });
  const client = new Client({ name: "test-client", version: "1.0.0" });
  try {
    await client.connect(transport);
    await exercise(client);
  } finally {
    await client.close().catch(() => undefined);
  }
});

test("MCP server over Streamable HTTP (official MCP client) + raw JSON-RPC + health", async () => {
  const port = 39000 + Math.floor(Math.random() * 1000);
  const proc = spawn(process.execPath, [join(ROOT, "dist/src/mcp-server.js"), "--http"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: "ignore",
  });
  try {
    const base = "http://127.0.0.1:" + port;
    let up = false;
    for (let i = 0; i < 50 && !up; i++) {
      try {
        up = (await fetch(base + "/health")).ok;
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    assert.ok(up, "HTTP server started");
    const health: any = await (await fetch(base + "/health")).json();
    assert.equal(health.status, "ok");
    assert.ok(health.entries.total > 1000);
    assert.ok(health.built_at);

    const client = new Client({ name: "test-http-client", version: "1.0.0" });
    try {
      await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp")));
      await exercise(client);
    } finally {
      await client.close().catch(() => undefined);
    }

    const rpc = async (body: any) => {
      const r = await fetch(base + "/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify(body),
      });
      return { status: r.status, body: (await r.json()) as any };
    };
    const init = await rpc({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "raw", version: "1" } },
    });
    assert.equal(init.status, 200);
    assert.equal(init.body.result.serverInfo.name, "ca-sanctions-screening");
    const list = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    assert.equal(list.body.result.tools.length, 5);
    const call = await rpc({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "screen_entity", arguments: { name: "Al Qaida" } },
    });
    const data = JSON.parse(call.body.result.content[0].text);
    assert.ok(data.matches.length > 0);
    assert.ok(call.body.result.structuredContent, "structuredContent returned");
  } finally {
    proc.kill();
  }
});

test("Apify Actor local runs: all modes and error handling", () => {
  const run = (input: any) => {
    const dir = mkdtempSync(join(tmpdir(), "sanctions-actor-"));
    const kv = join(dir, "key_value_stores", "default");
    execFileSync("mkdir", ["-p", kv]);
    writeFileSync(join(kv, "INPUT.json"), JSON.stringify(input));
    let status = 0;
    try {
      execFileSync(process.execPath, [join(ROOT, "dist/src/main.js")], {
        cwd: ROOT,
        env: { ...process.env, CRAWLEE_STORAGE_DIR: dir, APIFY_LOCAL_STORAGE_DIR: dir },
        stdio: "pipe",
      });
    } catch (e: any) {
      status = e.status ?? 1;
    }
    const dsDir = join(dir, "datasets", "default");
    const items = readdirSync(dsDir)
      .filter((f) => f.endsWith(".json") && f !== "__metadata__.json")
      .sort()
      .map((f) => JSON.parse(readFileSync(join(dsDir, f), "utf8")));
    rmSync(dir, { recursive: true, force: true });
    return { status, items };
  };

  const screen = run({ mode: "screen", name: "Vladimir Putin" });
  assert.equal(screen.status, 0);
  assert.equal(screen.items[0].ok, true);
  assert.ok(screen.items[0].match_count > 0);

  const batch = run({ mode: "batch_screen_entities", names: ["Wagner", "Nobody Listed 000"] });
  assert.equal(batch.items[0].ok, true);
  assert.equal(batch.items[0].result.summary.screened, 2);

  const lookup = run({ mode: "lookup", entryId: screen.items[0].entry_id });
  assert.equal(lookup.items[0].ok, true);
  assert.equal(lookup.items[0].primary_name, screen.items[0].result.matches[0].primary_name);

  const regimes = run({ mode: "regimes" });
  assert.equal(regimes.items[0].ok, true);
  assert.ok(regimes.items[0].result.regimes.length > 5);

  const stats = run({ mode: "stats" });
  assert.equal(stats.items[0].ok, true);
  assert.ok(stats.items[0].total_entries > 1000);

  const multi = run({
    batch: [
      { mode: "screen", name: "Hamas" },
      { mode: "stats" },
    ],
  });
  assert.equal(multi.items.length, 2);
  assert.ok(multi.items.every((i: any) => i.ok));

  const bad = run({ mode: "lookup", entryId: "missing-id" });
  assert.notEqual(bad.status, 0, "all-failed run exits as failed");
  assert.equal(bad.items[0].ok, false);
  assert.equal(bad.items[0].error.code, "NOT_FOUND");
});

test("CLI screen and stats commands", () => {
  const screen = JSON.parse(execFileSync(process.execPath, [join(ROOT, "dist/src/cli.js"), "screen", "Wagner"], { cwd: ROOT, encoding: "utf8" }));
  assert.ok(screen.matches.length > 0);
  const stats = JSON.parse(execFileSync(process.execPath, [join(ROOT, "dist/src/cli.js"), "stats"], { cwd: ROOT, encoding: "utf8" }));
  assert.ok(stats.total_entries > 1000);
});
