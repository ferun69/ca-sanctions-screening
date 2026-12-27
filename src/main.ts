/**
 * Canadian Sanctions & Terrorist Entities Screening - Apify Actor (Pay-Per-Event ready).
 *
 * PPE events: entity-screen, sanction-lookup, regimes-list, sanctions-stats.
 * batch_screen_entities charges entity-screen once per successfully screened name.
 */
import { Actor, log } from "apify";
import { SanctionsEngine } from "./engine.js";
import { TOOL_NAMES, ToolName, dispatch, validateArgs } from "./tools.js";

const MODE_TO_TOOL: Record<string, ToolName> = {
  screen: "screen_entity",
  screen_entity: "screen_entity",
  batch: "batch_screen_entities",
  batch_screen_entities: "batch_screen_entities",
  lookup: "get_sanction_entry",
  get_sanction_entry: "get_sanction_entry",
  regimes: "list_sanctions_regimes",
  list_sanctions_regimes: "list_sanctions_regimes",
  stats: "sanctions_stats",
  sanctions_stats: "sanctions_stats",
};

const TOOL_TO_EVENT: Record<ToolName, string> = {
  screen_entity: "entity-screen",
  batch_screen_entities: "entity-screen",
  get_sanction_entry: "sanction-lookup",
  list_sanctions_regimes: "regimes-list",
  sanctions_stats: "sanctions-stats",
};

function toEngineArgs(tool: ToolName, raw: Record<string, any>): Record<string, any> {
  const pick = (...keys: string[]) => {
    for (const k of keys) if (raw[k] !== undefined && raw[k] !== null && raw[k] !== "") return raw[k];
    return undefined;
  };
  const out: Record<string, any> = {};
  const set = (k: string, v: any) => {
    if (v !== undefined) out[k] = v;
  };
  if (tool === "screen_entity") {
    set("name", pick("name", "query", "entity", "entityName"));
    set("threshold", pick("threshold"));
    set("entity_type", pick("entityType", "entity_type"));
    set("country", pick("country", "regime"));
    set("regime", pick("regime"));
    set("limit", pick("limit", "maxResults"));
  } else if (tool === "batch_screen_entities") {
    const names = pick("names", "entities", "batchNames");
    set("names", typeof names === "string" ? names.split(/\n|,/).map((s: string) => s.trim()).filter(Boolean) : names);
    set("threshold", pick("threshold"));
    set("entity_type", pick("entityType", "entity_type"));
    set("country", pick("country", "regime"));
    set("regime", pick("regime"));
    set("limit", pick("limit", "maxResults"));
  } else if (tool === "get_sanction_entry") {
    set("entry_id", pick("entryId", "entry_id", "id"));
  }
  return out;
}

function flattenForTable(tool: ToolName, data: any): Record<string, any> {
  if (tool === "screen_entity") {
    const top = data.matches?.[0];
    return {
      query: data.query,
      status: data.status,
      match_count: data.match_count,
      match_score: top?.match_score ?? null,
      matched_name: top?.matched_name ?? null,
      list_source: top?.list_source ?? null,
      entry_id: top?.entry_id ?? null,
    };
  }
  if (tool === "batch_screen_entities") {
    const s = data.summary ?? {};
    return {
      screened: s.screened,
      clear: s.clear,
      potential_match: s.potential_match,
      exact_match: s.exact_match,
    };
  }
  if (tool === "get_sanction_entry") {
    return {
      entry_id: data.entry_id,
      primary_name: data.primary_name,
      list_source: data.list_source,
      entity_type: data.entity_type,
      regime: data.regime,
    };
  }
  if (tool === "sanctions_stats") {
    return { total_entries: data.total_entries, built_at: data.built_at };
  }
  return {};
}

async function chargeSafe(eventName: string): Promise<{ charged: boolean; chargedCount: number; limitReached: boolean; note?: string }> {
  try {
    const res = await Actor.charge({ eventName });
    const chargedCount = res?.chargedCount ?? 0;
    return { charged: chargedCount > 0, chargedCount, limitReached: Boolean(res?.eventChargeLimitReached) };
  } catch (e: any) {
    log.debug("charge skipped: " + (e?.message ?? e));
    return { charged: false, chargedCount: 0, limitReached: false, note: "charging unavailable" };
  }
}

await Actor.init();
try {
  const input = ((await Actor.getInput()) ?? {}) as Record<string, any>;
  const engine = new SanctionsEngine();
  const ops: Record<string, any>[] = Array.isArray(input.batch) && input.batch.length ? input.batch : [input];
  const summary = { operations: ops.length, succeeded: 0, failed: 0, charged_events: 0, built_at: engine.meta.built_at };
  let limitReached = false;

  for (let i = 0; i < ops.length; i++) {
    const raw = { ...ops[i] };
    const mode = String(raw.mode ?? input.mode ?? "screen").trim();
    const tool = MODE_TO_TOOL[mode];
    let record: Record<string, any>;
    if (!tool) {
      record = {
        ok: false,
        mode,
        error: { code: "INVALID_MODE", message: "Unknown mode '" + mode + "'. Use screen, batch_screen_entities, lookup, regimes, or stats." },
      };
    } else {
      const args = toEngineArgs(tool, raw);
      const v = validateArgs(tool, args);
      if (!v.ok) {
        record = { ok: false, mode, tool, error: { code: "INVALID_INPUT", message: v.message } };
      } else {
        const r = dispatch(engine, tool, v.data);
        if (r.ok) {
          const chargeCount = tool === "batch_screen_entities" ? Number(r.data?.summary?.succeeded ?? 0) : 1;
          for (let k = 0; k < chargeCount; k++) {
            const c = await chargeSafe(TOOL_TO_EVENT[tool]);
            summary.charged_events += c.chargedCount;
            if (c.limitReached) {
              limitReached = true;
              break;
            }
          }
          record = { ok: true, mode, tool, ...flattenForTable(tool, r.data), result: r.data };
        } else {
          record = { ok: false, mode, tool, error: r.error };
        }
      }
    }
    record.index = i;
    if (record.ok) summary.succeeded++;
    else summary.failed++;
    await Actor.pushData(record);
    if (limitReached) {
      log.info("User's maximum charge limit reached; stopping.");
      break;
    }
  }
  await Actor.setValue("SUMMARY", summary);
  log.info("Done: " + JSON.stringify(summary));
  engine.close();
  if (summary.succeeded === 0 && summary.failed > 0) {
    await Actor.fail("All operations failed; see dataset for error details.");
  }
} catch (e) {
  await Actor.fail("Actor failed: " + String((e as any)?.message ?? e));
}
await Actor.exit();
