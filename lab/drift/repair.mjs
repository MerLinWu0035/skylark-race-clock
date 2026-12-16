// The caller supplies a complete, single-image lookup for each candidate.
// A truncated top-1 ranking is never a uniqueness test.
function* subsets(words, size, start = 0) {
  if (size === 0) { yield []; return; }
  for (let i = start; i <= words.length - size; i++) {
    for (const tail of subsets(words, size - 1, i + 1)) yield [words[i], ...tail];
  }
}

export async function repair({ query, terms, target }, lookup) {
  if (typeof query !== 'string' || !query.trim() || typeof target !== 'string' || !target.trim())
    throw Error('A query and a known object ID are required');
  if (!Array.isArray(terms) || terms.length > 8) throw Error('Supply zero to eight qualifiers');
  const used = new Set(query.toLowerCase().split(/\s+/));
  for (const word of terms) {
    if (typeof word !== 'string' || !/^[a-z]+$/i.test(word) || used.has(word.toLowerCase()))
      throw Error('Use distinct single English words outside the query');
    used.add(word.toLowerCase());
  }
  const trials = [];
  for (let size = 0; size <= terms.length; size++) {
    const fixes = [];
    for (const extra of subsets(terms, size)) {
      const candidate = [query.trim(), ...extra].join(' ');
      const { hits, complete } = await lookup(candidate);
      if (complete !== true || !Array.isArray(hits)) throw Error('Incomplete lookup');
      for (const hit of hits) {
        if (!hit || !['all', 'partial'].includes(hit.match) ||
            typeof hit.objectId !== 'string' || !hit.objectId.trim()) throw Error('Malformed hit');
      }
      const exact = hits.filter(hit => hit.match === 'all').map(hit => hit.objectId);
      const accepted = hits.length === 1 && exact[0] === target;
      trials.push({ query: candidate, exact, partial: hits.length - exact.length, accepted });
      if (accepted) fixes.push(candidate);
    }
    // Complete the entire first successful layer to preserve ties.
    if (fixes.length) return { status: size ? 'repair' : 'stable', size, fixes, trials };
  }
  return { status: 'abstain', size: null, fixes: [], trials };
}
