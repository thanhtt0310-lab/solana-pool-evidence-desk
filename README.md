# Pool Evidence Desk

A reusable Solana research tool that resolves an exact token mint across pools before displaying a price. It catches quote-side mistakes, same-symbol/different-mint collisions, missing evidence and false freshness assumptions.

Built from scratch on 2 December 2026 as an AI-assisted candidate for Long Tail's **Analytics, Data & Media** track. No submission or prize is claimed. The human entry profile, required public video, and verified CoinGecko-key integration are still prerequisites to a complete application.

## Run

Node.js 24 or later; no packages, account, wallet, payment or model API are needed for the GeckoTerminal preview.

```sh
node serve.mjs
```

Open http://127.0.0.1:11763. Select **Inspect live pools** for one actual provider request, or **Try authored example** for clearly labeled synthetic cases. The prefixed example mint was selected from a public trending response, not as an endorsement. Live requests have a manual 60-second cooldown and no automatic retries.

```sh
node --test
```

The tests use authored synthetic data and loopback-only server checks. No key, paid request or raw market snapshot is needed.

The current suite passes **14 checks**, including quote-side selection, exact decimal preservation, same-symbol collisions, invalid prices, untrusted text, freshness boundaries, local-server access restrictions and malformed request handling.

## The problem this solves

A token is not always the base asset. Taking `base_token_price_usd` from every pool can silently plot another token's price. Matching by symbol also fails when different mints share the same ticker. The tool instead matches the exact `solana_<mint>` relationship, then selects the base or quote USD field. Both-match, neither-match and missing-price cases stay explicit rather than using an opposite-side fallback.

The source decimal string is preserved without rounding. A pool's creation time is never repurposed as its price-update time. The result explains the actual field, chain, mint, DEX and source URL used. Copied diagnostic notes contain counts and provenance, not a reusable raw feed.

## How CoinGecko API is used

The **live-tested default** is the anonymous GeckoTerminal onchain API, operated by Gecko Labs. It retrieves one Solana token-pools page with base-token, quote-token and DEX relationships. The source response drives the complete report; it is not decorative sample data.

An optional **CoinGecko Demo/Pro adapter** uses the same onchain response schema through the official CoinGecko API. It keeps your key in a loopback-only server process, away from the browser. To run it, set `COINGECKO_API_KEY` privately and `COINGECKO_PLAN` to `demo` or `pro`, then restart `node serve.mjs`. These settings are documented in `.env.example`; the server does not automatically read or publish `.env` files.

**Verification boundary:** no actual CoinGecko key has been supplied for this candidate, so keyed live operation has not yet been demonstrated. Provider ownership and shared terms alone do not prove that a GeckoTerminal-only entry satisfies the contest's CoinGecko API criterion. A successful authorized keyed run or explicit organizer confirmation is needed before claiming that qualification.

## How Solana is used

Every live request targets `networks/solana/tokens/<mint>/pools`. Exact Solana mint relationships select the reported asset, and linked pool pages provide the onchain market context. The app reads public onchain market data. It never connects a wallet, signs a transaction, routes an order or moves funds.

## Safety and limitations

- One returned API page is not complete market coverage. No arbitrage, fair-value, token-safety or execution claim is made.
- Request time is visible; per-pool observation time is unavailable in this endpoint.
- API values are rendered with `textContent`, never interpreted as HTML. Pool links use a fixed origin and a validated, encoded address.
- No persistent browser storage, tracking, API-key export or automatic retries. Optional keys are sent only to fixed official CoinGecko origins.
- The server binds to loopback, serves only an explicit file list, checks Host/Origin, bounds the response collection, and rate-limits upstream requests.
- Numeric provider quotas are not assumed. Respect your provider plan and any HTTP 429 response.

## Attribution and rights

**Powered by CoinGecko.** On-chain data provided by [GeckoTerminal](https://www.geckoterminal.com/). See the [attribution guide](https://brand.coingecko.com/resources/attribution-guide), [CoinGecko API terms](https://www.coingecko.com/en/api_terms), [GeckoTerminal terms](https://www.geckoterminal.com/terms-conditions), and the app's [usage/privacy notice](notices.html).

MIT covers original software and authored examples. Provider data and branding are not relicensed. Raw research responses under `data-scout/` are local-only, excluded from publication and unavailable through the local static server. Screenshots, when added, are attributed evidence of the working app, not a redistributed dataset.

## Screenshots

These captures show the actual app. The examples are explicitly synthetic and do not claim market observations. Expand a capture to inspect it.

<details><summary>1. Start screen</summary><img src="docs/01-start.jpg" width="360" alt="Pool Evidence Desk start screen"></details>
<details><summary>2. Authored quote-side, ambiguous and missing-price cases</summary><img src="docs/02-authored-cases.jpg" width="360" alt="Five clearly labeled authored cases"></details>
<details><summary>3. Exact mints behind a same-symbol collision</summary><img src="docs/03-exact-mints.jpg" width="360" alt="Expanded distinct mints sharing the ALPHA symbol"></details>

## Entry status

This is a working candidate, **not a submitted or fully qualified contest entry**. A public demo video under three minutes, verified CoinGecko-key operation or organizer confirmation, and the genuine human entry profile remain to be completed. Team X handle: **[@0310t3](https://x.com/0310t3)**. Human entry and any award-verification requirements must be completed truthfully by the operator.
