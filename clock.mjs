// Small, independent decision step. Inputs are fictional, in integer milliseconds.
export function bindRule(target, hits) {
  if (hits.length !== 1) throw Error('Need exactly one classification');
  const rules = [...hits[0].matchAll(/\bRULE (\w+) (GUN|NET)\./g)];
  if (rules.length !== 1 || rules[0][1] !== target) throw Error('Wrong classification');
  return rules[0][2];
}

export function rank(mode, rows) {
  if (!['GUN', 'NET'].includes(mode)) throw Error('Unknown clock');
  const seen = new Set(), places = [], hold = [], dnf = [];
  const time = x => x === null || (Number.isSafeInteger(x) && x >= 0);
  for (const { bib, start, finish } of rows) {
    if (typeof bib !== 'string' || !/^[0-9]+$/.test(bib) || seen.has(bib)) {
      throw Error('Invalid or duplicate bib');
    }
    seen.add(bib);
    if (!time(start) || !time(finish) || (finish !== null && start !== null && finish < start)) {
      throw Error('Invalid timing row');
    }
    if (finish === null) dnf.push(bib);
    else if (mode === 'NET' && start === null) hold.push(bib);
    else places.push({ bib, ms: mode === 'NET' ? finish - start : finish });
  }
  // Bib order only makes tied display rows stable. It does not decide a place.
  places.sort((a,b) => a.ms - b.ms || (a.bib < b.bib ? -1 : 1));
  for (const [i, row] of places.entries()) {
    row.place = i && row.ms === places[i-1].ms ? places[i-1].place : i + 1;
  }
  return { places, hold: hold.sort(), dnf: dnf.sort() };
}
