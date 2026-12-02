// Care box (right side of the game screen): people who have left the
// network because they are in treatment, isolated, or cured. Pure, tested
// in tests/care-box.test.js. The sim is unchanged; this is how we show it.
//
//   treatment: sick and isolated (quarantined while infected)
//   isolated:  quarantined while healthy, a precaution
//   cured:     recovered, now immune

export const BINS = [
    { id: 'treatment', label: 'Treating', sprite: 'infected', face: 'infected', tip: 'Sick people in isolation. They cannot spread it while they recover.' },
    { id: 'isolated', label: 'Kept safe', sprite: 'quarantined', face: 'quarantined', tip: 'Healthy people kept apart as a precaution.' },
    { id: 'cured', label: 'Cured', sprite: 'recovered', face: 'recovered', tip: 'Recovered and immune. They cannot catch it again.' },
];

export function binFor(node) {
    if (!node || node.removed) return null;
    if (node.state === 'quarantined') return node.sickWhileQuarantined ? 'treatment' : 'isolated';
    if (node.state === 'recovered') return 'cured';
    return null;
}

export function isBoxed(node) {
    return binFor(node) !== null;
}

export function careCounts(nodes) {
    const counts = { treatment: 0, isolated: 0, cured: 0 };
    for (const n of nodes) {
        const b = binFor(n);
        if (b) counts[b]++;
    }
    return counts;
}

// Round 64: a level without Quarantine can never fill Treating or Kept safe
// with its own tools, yet the three-bin column took 70 of the web's 374 px
// on a 390 px phone. On those levels the care box folds into a small strip
// over the web's bottom-right corner, and the web gets the full width.
//   chips: toolChips(...) for the level (src/ui/game-screen-model.js)
export function careLayout(chips) {
    const quarantine = (chips || []).find((c) => c.id === 'quarantine');
    return quarantine && quarantine.state !== 'off' ? 'column' : 'strip';
}

// Which bins show. The column always shows all three, so a player learns
// where isolated and cured people go. The strip shows Cured, plus any other
// bin that has people in it (Stay Home Pay can send the sick home on a
// level without Quarantine, and they land in Treating).
export function visibleBins(layout, counts) {
    if (layout !== 'strip') return BINS.map((b) => b.id);
    return BINS.filter((b) => b.id === 'cured' || (counts?.[b.id] || 0) > 0).map((b) => b.id);
}
