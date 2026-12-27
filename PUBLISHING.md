# Publishing checklist

Nothing has been published and no accounts have been created.

## Apify Store
1. Create an Apify account. Upload this folder or run `apify login` + `apify push`.
2. The Dockerfile builds the SQLite index from the official XML lists and compiles the code.
3. In monetization settings choose **Pay per event** and add `entity-screen`, `sanction-lookup`, `regimes-list`, and `sanctions-stats`. `batch_screen_entities` charges `entity-screen` once per successfully screened name.
4. Publish to Apify Store.

## MCPize
1. Create an MCPize developer account and connect Stripe Connect for payouts.
2. Deploy with `npx mcpize deploy` (uses `mcpize.yaml`) or connect the GitHub repo.
3. Set pricing and publish to the marketplace.
