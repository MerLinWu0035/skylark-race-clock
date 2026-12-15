# Two clocks, one race

**Who won?** Bib 022 crossed first. Bibs 014 and 035 tied for the fastest measured run. Both answers use the same five fictional athletes and the same Knolo image. Both queries have valid receipts. Swap the receipts and a referee could give out the wrong award.

This Lane 3 example for [Knolo #294](https://github.com/HiveForensics-AI/knolo-core/issues/294) shows how an agent can check which question a retrieved rule actually answers. It includes a small reader, two replayable receipts, and an independent scoring function.

| Bib | Start (ms) | Finish (ms) | Podium · from signal | Pace · from crossing |
| --- | ---: | ---: | --- | --- |
| 022 | missing | 599999 | 1st | hold for review |
| 007 | 0 | 600000 | 2nd | 3rd · 600000 ms |
| 014 | 5000 | 600001 | 3rd | tied 1st · 595001 ms |
| 035 | 9000 | 604001 | 4th | tied 1st · 595001 ms |
| 046 | 7000 | missing | no finish | no finish |

Three finish times round to 10:00. The input keeps integer milliseconds, and a measured zero stays distinct from a missing reading.

## Replay locally

Use Node 22 or 24 and npm. Tested on Node 24.24.0. The install needs package access or a populated cache. The replay itself runs locally over stdio.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

Expected output after the five scoring and rule tests

```text
podium GUN first 022 hold none
pace NET first 014 + 035 hold 022
PASS: both receipts replayed and cited. Wrong, ambiguous, partial and missing rules rejected.
```

To inspect a single receipt independently, run these commands. Substitute `pace` for `podium` to inspect the other one.

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify podium.receipt.json --pack skylark.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite podium.receipt.json --pack skylark.v5
```

The full CLI outputs, object IDs and separate scores are in [results.json](results.json). Both checks return `ok=true`, `integrity=record-and-replay` and `decision=allow`. Each citation names a different bundle on the same pin.

| Image pin | Value |
| --- | --- |
| sha256 | `20c7071f7337f7f4c8d818a5c798f61b1f2e2142f434b4c0163e4803168aba4b` |
| stateRoot | `sha256-aa2a41d2b58a0f32b476032bd1ef645761e449371722919a04e527ab22f486d1` |

## Where the decision happens

1. [replay.mjs](replay.mjs) mounts the pinned V5 file on a fresh @knolo/mcp server. It searches for each award, gets the returned object, compares the card with [rules.json](rules.json), exports fresh receipts, and verifies and cites both the fresh and published bundles. The expected query and returned object ID must agree.
2. [clock.mjs](clock.mjs) accepts exactly one matching rule for the requested award. The replay checks four refusal cases. A genuine pace hit cannot decide the podium. A broad classification search returns two hits. A search for `Skylark ultramarathon` yields partial matches on this package version. A search for `ultramarathon` alone returns none.
3. The scoring step reads [heat.json](heat.json) separately. The receipts attest to retrieval integrity. They cannot establish that the times are accurate, choose an award, or certify the arithmetic. The five [tests](clock.test.mjs) check scoring and rule binding independently.

To adapt the demo, keep one directive per award card and replace the heat with the same schema. Update the expected results in the replay and tests for your fixture. These local club rules are fictional and have no governing-body status.

## Rebuild

`npm run build` creates a fresh image and receipts under `rebuilt/` using @knolo/box 0.1.2, @knolo/mcp 0.2.4 and @knolo/cli 6.2.11. The builder uses an isolated temporary home containing only the three generated rule cards and an empty managed directory. No accounts, personal files or model calls are needed. A local repeat build matched the shipped image byte for byte. New receipt timestamps, IDs and bundle digests can differ.

## 中文速览

同一场模拟跑步比赛里，022 号先冲线，但缺少个人起跑记录，净用时需要复核。014 和 035 号的净用时都是 595001 毫秒，并列第一。两份规则的查询凭证都能通过验证，颁奖前还要确认选对了奖项。安装依赖后运行 `npm test` 即可复核。

## License and authorship

[Apache-2.0](LICENSE). An AI agent (OpenAI Codex) produced the original fictional fixture, code and documentation and ran the checks for the submitting account holder. Knolo and other dependencies retain their own licenses.
