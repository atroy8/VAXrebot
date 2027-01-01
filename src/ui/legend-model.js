// Round 93 (Adam, January 1, 2027: "The key/legend should explain the
// indicators on the people"). What the Key lists for this level, as pure
// data so it is tested without a browser.
//
// Everything the web draws on a person, and where it comes from:
//   the face's ring colour  node.state (healthy, tested positive, sick,
//                           vaccinated, lost). Isolated and cured people
//                           leave the web for the care box, which has its
//                           own labels, so the Key leaves them out.
//   a pulsing red ring      a sick person who can spread it tonight
//   a crown, a star         the super-spreader and the Envoy (badges)
//   small round marks       mask, tested clear, hub, traveller, frail
//                           (node-marks.js)
// The Key shows only what this level can show, so a first planet's Key
// stays short.

export const LEGEND_FACES = Object.freeze([
    { id: 'healthy', label: 'Healthy' },
    { id: 'infected', label: 'Sick, red ring pulses' },
    { id: 'exposed', label: 'Tested positive' },
    { id: 'vaccinated', label: 'Vaccinated' },
    { id: 'dead', label: 'Lost' },
]);

export const LEGEND_MARKS = Object.freeze([
    { id: 'superSpreader', badge: true, label: 'Super-spreader' },
    { id: 'envoy', badge: true, label: 'Envoy, keep safe' },
    { id: 'hub', label: "Hub, lines can't be cut" },
    { id: 'frail', label: 'Frail, can be lost' },
    { id: 'travel', label: 'Traveller, moves at night' },
    { id: 'mask', label: 'Masked, 2 nights to cross' },
    { id: 'clear', label: 'Tested clear today' },
]);

// nodes: the level's people. toolIds: the tools this level has, on or
// coming later today or this week (not the ones it lacks).
export function legendEntries({ nodes = [], toolIds = [] } = {}) {
    const people = (nodes || []).filter((n) => n && !n.removed);
    const any = (key) => people.some((n) => !!n[key]);
    const has = (id) => (toolIds || []).includes(id);
    const faces = LEGEND_FACES.filter((f) => {
        if (f.id === 'exposed') return has('test') || people.some((n) => n.state === 'exposed');
        // Only frail people can be lost (round 57).
        if (f.id === 'dead') return any('frail') || people.some((n) => n.state === 'dead');
        return true;
    });
    const marks = LEGEND_MARKS.filter((m) => {
        switch (m.id) {
            case 'superSpreader': return any('superSpreader');
            case 'envoy': return any('envoy');
            case 'hub': return any('hub');
            case 'frail': return any('frail');
            case 'travel': return any('traveller');
            case 'mask': return has('mask') || any('masked');
            case 'clear': return has('test');
            default: return false;
        }
    });
    return { faces, marks };
}
