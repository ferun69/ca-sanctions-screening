#!/usr/bin/env node
// Command-line interface:
//   node dist/src/cli.js screen "Vladimir Putin" [--threshold 0.78] [--type individual] [--country Russia] [--limit 10]
//   node dist/src/cli.js batch '["Wagner","Al Qaida","Jane Doe"]'
//   node dist/src/cli.js get psc-6
//   node dist/src/cli.js regimes
//   node dist/src/cli.js stats
import { SanctionsEngine } from "./engine.js";
import { dispatch } from "./tools.js";

const [cmd, ...rest] = process.argv.slice(2);
const positional = rest.filter((a, i) => !a.startsWith("--") && !(i > 0 && rest[i - 1].startsWith("--")));
const flag = (name: string) => {
  const i = rest.indexOf("--" + name);
  return i >= 0 ? rest[i + 1] : undefined;
};
const engine = new SanctionsEngine();
let tool = "";
let args: any = {};
if (cmd === "screen" || cmd === "screen_entity") {
  tool = "screen_entity";
  args = {
    name: positional.join(" "),
    threshold: flag("threshold") ? Number(flag("threshold")) : undefined,
    entity_type: flag("type") ?? flag("entity-type"),
    country: flag("country") ?? flag("regime"),
    limit: flag("limit") ? Number(flag("limit")) : undefined,
  };
} else if (cmd === "batch" || cmd === "batch_screen_entities") {
  tool = "batch_screen_entities";
  let names: any;
  try {
    names = JSON.parse(positional[0] ?? "[]");
  } catch {
    console.error("batch expects a JSON array of names");
    process.exit(2);
  }
  args = {
    names,
    threshold: flag("threshold") ? Number(flag("threshold")) : undefined,
    entity_type: flag("type") ?? flag("entity-type"),
    country: flag("country") ?? flag("regime"),
    limit: flag("limit") ? Number(flag("limit")) : undefined,
  };
} else if (cmd === "get" || cmd === "get_sanction_entry") {
  tool = "get_sanction_entry";
  args = { entry_id: positional[0] };
} else if (cmd === "regimes" || cmd === "list_sanctions_regimes") {
  tool = "list_sanctions_regimes";
} else if (cmd === "stats" || cmd === "sanctions_stats") {
  tool = "sanctions_stats";
} else {
  console.error("usage: cli.js screen|batch|get|regimes|stats ...");
  process.exit(2);
}
const r = dispatch(engine, tool, args);
console.log(JSON.stringify(r.ok ? r.data : r.error, null, 2));
process.exit(r.ok ? 0 : 1);
