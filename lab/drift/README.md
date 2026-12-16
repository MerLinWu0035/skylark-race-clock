# When a saved query starts returning the wrong card

A print studio adds three pickup notes. The first result for `Atlas poster pickup` now sends a Tuesday job to the Friday courier. A perfectly valid receipt records that result. What is the smallest edit that recovers the original card?

| Lookup | Full hits | Original alone? |
| --- | ---: | --- |
| Old image, saved query | 1 | yes |
| Expanded image, same query | 4 | no, original ranks third |
| Add `north` | 2 | no |
| Add `tuesday` | 2 | no |
| Add `north tuesday` | 1 | yes |

## Run from the repository root with Node 24

```sh
npm ci --ignore-scripts --no-audit --no-fund
node lab/replay.mjs drift
node lab/replay.mjs drift --try north sunday
node lab/replay.mjs drift --try north tuesday blue
```

The first command after installation builds the old one-card image in a temporary home, checks the full note, remembers its object ID and mounts [the expanded pack](drift.v5). Try `north sunday` to see an abstention. Try adding `blue` to see a shorter repair. The example supplies known facts about the intended job. Never infer them from rank.

## Check your own fixture before publishing

Copy [check.json](check.json) and replace its fictional notes with your own short test data. Use one original, zero to six additions and up to eight distinct English qualifier words. Each card fits on one line of at most 300 UTF-8 bytes. Keep both the query and test data public-safe.

```sh
node lab/replay.mjs drift --check lab/drift/check.json
```

**This sample intentionally exits 2** and suggests `Orchid print returns small monday`. Update `query` to that text and set `terms` to `[]` to get exit 0. A host can consume JSON on stdout. Exit 0 means stable. Exit 2 means a regression, with all shortest repairs or an explicit abstention. A malformed input or failed lookup is an error (exit 1). Temporary packs and audit records are removed on normal exit.

[repair.mjs](repair.mjs) tries qualifier subsets in order of size and finishes the first successful layer. That costs at most 256 lookups. Minimality is within the supplied words in their supplied order. A match needs one full hit with the original ID. If you wrap a different search API, pass `{hits, complete:true}` only for a complete response on a single pinned image. A top-ranked hit alone cannot establish uniqueness. This runner sets the limit to eight for at most seven short cards and rejects a saturated response.

## Evidence

[Image pin](pins.json) · [Broad receipt](broad.receipt.json) · [Repaired receipt](fixed.receipt.json) · [All trials and verify/cite output](results.json) · [Unit tests](repair.test.mjs) · [Live CI tests](check.test.mjs)

The two published receipts cover the broad and repaired searches on the expanded image. The baseline is recreated from the amber card. Every intermediate trial is rerun. Receipts establish retrieval integrity. The live search and tests check minimality and identity.

中文速览　资料增加后，原查询的首条结果变了。工具会找出能唯一取回原资料的最少补充词。没有可靠答案时会明确停下。

[Apache-2.0](../../LICENSE) · Original synthetic cards and code produced and tested with OpenAI Codex for the entrant.
