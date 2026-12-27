# Canadian Sanctions & Terrorist Entities Screening

Screen a person, company, organization, or vessel against **Canada’s official sanctions and terrorist-entity lists**:

- [Global Affairs Canada — Consolidated Canadian Autonomous Sanctions List](https://www.international.gc.ca/world-monde/international_relations-relations_internationales/sanctions/consolidated-consolide.aspx?lang=eng) (SEMA / JVCFOA XML)
- [Public Safety Canada — Currently Listed Terrorist Entities](https://www.publicsafety.gc.ca/cnt/ntnl-scrt/cntr-trrrsm/lstd-ntts/crrnt-lstd-ntts-en.aspx)

One core engine, three packages:

- **Apify Actor** (Pay-Per-Event ready): modes `screen`, `batch_screen_entities`, `lookup`, `regimes`, `stats`
- **MCP server** for AI agents, deployable on MCPize: tools `screen_entity`, `batch_screen_entities`, `get_sanction_entry`, `list_sanctions_regimes`, `sanctions_stats`
- **CLI** for local checks

Matching uses exact, normalized, token-overlap, and fuzzy (Jaro-Winkler / Levenshtein) comparison against **primary names and aliases**.

## What this Actor / MCP server does

Use it for KYC, vendor, and counterparty screening against the current Canadian lists. It returns ranked hits with match scores, the matched name, whether the hit was on a primary name or alias, the source list, regime/country, item number, listing date, and a stable `entry_id` for the full official record.

It does **not** replace a regulated sanctions-compliance program, legal review, or a determination that dealings are prohibited.

## Why use it

- Both official Canadian lists in one screen
- Alias and spelling-variant matching, not just exact strings
- Batch screening of 1–100 names
- Full official record lookup, including DOB / IMO / remarks
- Same behaviour on Apify, MCP (stdio or Streamable HTTP), and the CLI
- Data is rebuilt from the free Government of Canada XML files; no API key

## Output fields

| Field | Meaning |
|---|---|
| `match_score` | 0–1 similarity after normalization |
| `matched_name` | Primary name or alias that produced the hit |
| `matched_on` | `primary` or `alias` |
| `list_source` | `sema` or `psc` |
| `regime` / `country` | Sanctions regime or listed-entity grouping |
| `item_number` | Official item / list identifier |
| `date_listed` | Date listed |
| `entry_id` | Stable id for `get_sanction_entry` |
| `status` | Batch/screen status: `clear`, `potential_match`, or `exact_match` |

## How to screen a name

1. Run the Actor or call `screen_entity` with a name.
2. Review ranked matches above your threshold (default `0.78`).
3. Open the full record with `get_sanction_entry`.
4. Confirm against the official Government of Canada pages before taking any action.

## Cost

On Apify, suggested Pay-Per-Event charges (configured in Console):

| Event | When it is charged | Suggested price |
|---|---|---|
| `entity-screen` | Each successful `screen_entity`, and once per successfully screened name in `batch_screen_entities` | $0.005 |
| `sanction-lookup` | Successful `get_sanction_entry` | $0.003 |
| `regimes-list` | Successful `list_sanctions_regimes` | $0.002 |
| `sanctions-stats` | Successful `sanctions_stats` | $0.002 |

Charging uses `Actor.charge()`. Local runs skip charging safely.

## Input examples (Apify)

| Mode | Input |
|---|---|
| screen | `{"mode": "screen", "name": "Vladimir Putin"}` |
| screen with filters | `{"mode": "screen", "name": "Lukashenko", "entityType": "individual", "country": "Belarus", "threshold": 0.8}` |
| batch | `{"mode": "batch_screen_entities", "names": ["Wagner", "Al Qaida", "Example Trading Ltd"]}` |
| lookup | `{"mode": "lookup", "entryId": "psc-6"}` |
| regimes | `{"mode": "regimes"}` |
| stats | `{"mode": "stats"}` |

## MCP tools

| Tool | Key inputs | Returns |
|---|---|---|
| `screen_entity` | `name`, `threshold`, `entity_type`, `country`/`regime`, `limit` | ranked matches and screen status |
| `batch_screen_entities` | `names` (1–100), same filters | per-name status, top hits, summary counts |
| `get_sanction_entry` | `entry_id` | full official record |
| `list_sanctions_regimes` | none | regimes and source lists with counts |
| `sanctions_stats` | none | totals, type breakdown, top regimes, build timestamps |

## Run locally

```bash
npm ci
npm run build:data        # download official XML if needed, build data/sanctions.sqlite
npm run build
npm test

node dist/src/cli.js screen "Vladimir Putin"
node dist/src/cli.js batch '["Wagner","Al Qaida","Example Trading Ltd"]'
node dist/src/cli.js get psc-6
node dist/src/cli.js regimes
node dist/src/cli.js stats

# MCP server
node dist/src/mcp-server.js                   # stdio
PORT=8080 node dist/src/mcp-server.js --http  # Streamable HTTP at /mcp, health at /health
```

`GET /health` returns entry counts and dataset build / source timestamps.

## Updating the data

```bash
scripts/refresh-data.sh --download
```

Raw XML and `data/sanctions.sqlite` are gitignored and rebuilt at Docker image build time.

## Data, attribution, and disclaimer

Sources: Global Affairs Canada consolidated Canadian autonomous sanctions list (`sema-lmes.xml`) and Public Safety Canada currently listed terrorist entities (`lstd-ntts-eng.xml`). Contains information licensed under the Open Government Licence – Canada, where applicable. Official pages remain the authoritative source.

**Compliance disclaimer:** This tool provides informational screening against official Canadian lists. It is not legal advice, not a government determination, and not a substitute for a regulated sanctions-compliance program. A `clear` result does not mean a party is unrestricted; a match is a signal for human review against the official record. Names can be incomplete, transliterated, or shared by unrelated parties.
