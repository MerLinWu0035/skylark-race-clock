const validName = value => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_-]*$/.test(value);

function readCard(text, show, crew) {
  const rows = text.split(/\r?\n/).filter(line => line.startsWith('CUES '));
  if (rows.length !== 1) throw Error('Expected one CUES record per card');
  const data = JSON.parse(rows[0].slice(5));
  if (data?.show !== show || data.crew !== crew || !Array.isArray(data.before))
    throw Error('Wrong show, crew or constraint list');
  return data;
}

function sorted(roster) {
  if (!Array.isArray(roster) || roster.length < 1 || roster.length > 14 ||
      new Set(roster).size !== roster.length || ![...roster].every(validName))
    throw Error('Supply 1 to 14 distinct cue names');
  return [...roster].sort();
}

// Each crew has to describe the same show and set of cues. Input order carries no meaning.
export function combine(show, cards, extra = []) {
  if (!validName(show) || !Array.isArray(extra) || !cards ||
      typeof cards.lighting !== 'string' || typeof cards.sound !== 'string')
    throw Error('Expected both crew cards and a show');
  const left = readCard(cards.lighting, show, 'lighting');
  const right = readCard(cards.sound, show, 'sound');
  if (sorted(left.roster).join() !== sorted(right.roster).join()) throw Error('Roster mismatch');
  return plan(left.roster, [...left.before, ...right.before, ...extra]);
}

function findCycle(next, names) {
  const done = new Set(), path = [];
  function visit(i) {
    if (done.has(i)) return;
    const start = path.indexOf(i);
    if (start >= 0) return [...path.slice(start), i].map(j => names[j]);
    path.push(i);
    for (const j of next[i]) {
      const cycle = visit(j);
      if (cycle) return cycle;
    }
    path.pop();
    done.add(i);
  }
  for (let i = 0; i < names.length; i++) {
    const cycle = visit(i);
    if (cycle) return cycle;
  }
}

export function plan(roster, edges) {
  const names = sorted(roster);
  const n = names.length, end = (1 << n) - 1;
  const need = names.map(() => 0), next = names.map(() => new Set());
  if (!Array.isArray(edges)) throw Error('Expected an array of cue pairs');
  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length !== 2) throw Error('Expected a cue pair');
    const [a, b] = edge.map(key => names.indexOf(key));
    if (!(a >= 0 && b >= 0)) throw Error('Unknown cue');
    need[b] |= 1 << a;
    next[a].add(b);
  }
  const cycle = findCycle(next, names);
  if (cycle) return { status: 'conflict', count: 0, cycle };

  // A bit set in mask means a cue has already run. 14! fits exactly in a JS number.
  const available = (mask, i) => !(mask & (1 << i)) && !(need[i] & ~mask);
  const prefix = new Float64Array(end + 1), suffix = new Float64Array(end + 1);
  prefix[0] = suffix[end] = 1;
  for (let mask = 0; mask < end; mask++)
    for (let i = 0; i < n; i++)
      if (prefix[mask] && available(mask, i)) prefix[mask | (1 << i)] += prefix[mask];
  const count = prefix[end];
  const before = names.map(() => names.map(() => 0));
  for (let mask = end - 1; mask >= 0; mask--) {
    if (!prefix[mask]) continue;
    for (let i = 0; i < n; i++) {
      if (!available(mask, i)) continue;
      const remaining = suffix[mask | (1 << i)];
      suffix[mask] += remaining;
      // Count each order once, at the transition placing i while j is still pending.
      for (let j = i + 1; j < n; j++)
        if (!(mask & (1 << j))) before[i][j] += prefix[mask] * remaining;
    }
  }

  // Acyclic constraints always admit a greedy order. A branch witness adds one edge.
  function witness(first, second) {
    let mask = 0;
    const order = [];
    while (mask !== end) {
      const i = names.findIndex((_, k) => available(mask, k) &&
        (k !== second || (mask & (1 << first))));
      if (i < 0) throw Error('No witness for a supposedly feasible branch');
      mask |= 1 << i;
      order.push(names[i]);
    }
    return order;
  }
  if (count === 1) return { status: 'ready', count, order: witness() };
  let worst = count, split;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const yes = before[i][j], no = count - yes;
      if (Math.max(yes, no) < worst) {
        worst = Math.max(yes, no);
        split = { i, j, yes, no };
      }
    }
  }
  const { i, j, yes, no } = split;
  return { status: 'clarify', count, ask: [names[i], names[j]], worst,
    yes: { count: yes, witness: witness(i, j) },
    no: { count: no, witness: witness(j, i) } };
}
