# Which cue comes first?

A lighting sheet and a sound sheet each cover part of a fictional performance. After merging them, an agent can still produce **six** valid run sheets. Publishing the first one would silently invent a decision.

The reader asks **“Does the bow come before the credit?”** Either answer leaves three possibilities. Asking whether the bow comes before the poem would leave five in the worst case. The output includes one feasible running order for each answer so a director can see what is at stake.

## Run from the repository root with Node 24

```sh
npm ci --ignore-scripts --no-audit --no-fund
node lab/replay.mjs cues --try
node lab/replay.mjs cues --try bow:credit
node lab/replay.mjs cues --try bow:poem
node lab/replay.mjs cues --try credit:open
```

Each extra `a:b` requires cue `a` before cue `b`. The examples above leave six, three, one and zero possibilities. With zero, the reader gives the actual conflicting loop `credit → open → poem → credit`.

## Use in a host

Read the complete cards with `knolo_get`. Each contains one line starting with `CUES ` followed by a JSON object. The [two examples](cards.json) use the same show and roster in different orders. Only explicit `before` pairs constrain the order. The example rejects missing crews, swapped cards, mismatched shows or rosters, unknown cues and multiple records.

```js
import { combine } from './lab/cues/plan.mjs';
const answer = combine('Marigold', { lighting, sound }, [['bow', 'credit']]);
```

Here `lighting` and `sound` are the full card strings. You can also call `plan(roster, edges)` directly. Accept an order only for `ready`. For `clarify`, ask whether `ask[0]` precedes `ask[1]` and append that pair or its reverse. For `conflict`, show the cycle to the crews. The witnesses illustrate possibilities and carry no authority to choose.

## How the question is picked

For each feasible set of completed cues, count the prefixes reaching it and suffixes leaving it. Placing A while B is still pending contributes the product of those counts to the number of orders with A before B. Each order contributes once per pair. Choose the pair with the smallest larger branch, breaking ties by cue name. This optimizes the next question only. Counts represent possible orders, with no probabilities assigned.

[The solver](plan.mjs) accepts 1–14 cues with ASCII identifiers. Time is O(n² 2ⁿ) and space is O(2ⁿ + n²). Even 14! fits inside the safe integer range. [The tests](plan.test.mjs) independently try all 24 permutations for each of the 4,096 loop-free directed graphs on four labeled cues, including cyclic graphs. They check counts, both witnesses, question quality, unique orders and cycle edges. Self-loops have a separate test.

[Image](cues.v5) · [Pin](pins.json) · [Lighting receipt](lighting.receipt.json) · [Sound receipt](sound.receipt.json) · [Results and verify/cite output](results.json)

The two receipts cover retrieval. Feasibility and question choice are computed separately. Timing, duration and simultaneous cues are outside this model.

中文速览　两份演出流程合起来仍有六种排法。工具会找出最能缩小范围的一个先后顺序问题。若指令矛盾，它会列出互相冲突的环节。

[Apache-2.0](../../LICENSE) · Original synthetic cards and code produced and tested with OpenAI Codex for the entrant.
