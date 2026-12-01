// Round 63 playtest fix: the tool tray always fits a phone.
//
// At 390x844 on a later level (Cirrus Port Moon Festival, kumoji-4) with two
// power-ups in hand, the tray held five chips: Sever Link, Mask, Eureka!,
// Vax Blitz and Shop. Five 72 px chips do not fit, so the tray scrolled and
// the pinned Shop chip sat on top of Vax Blitz: it read "Vax Bli", and a tap
// on its visible right half opened the Shop instead. With all three
// power-ups held, most levels had six or seven chips and two of them hid
// behind the scroll.
//
// Fix, in order, until the chips fit with no scroll:
//   1. normal chips (72 px, 8 px apart), as before;
//   2. compact chips (58 px, 4 px apart, smaller text);
//   3. the power-ups fold into one Power-ups chip (normal or compact) that
//      opens a small row of them above the tray.
// The tray never scrolls on a phone any more, and no chip covers another.
// Pure logic, no DOM: panels.js measures the width and draws the result.

export const TRAY_SIZES = Object.freeze({
    normal: { chip: 72, gap: 8 },
    compact: { chip: 58, gap: 4 },
});

// Width that n chips need at a given density.
export function trayWidth(n, density = 'normal') {
    const s = TRAY_SIZES[density] || TRAY_SIZES.normal;
    return n <= 0 ? 0 : n * s.chip + (n - 1) * s.gap;
}

// The folded chip that stands for the held power-ups.
export function foldChip(powerUps) {
    const ready = powerUps.filter((c) => c.state === 'ready').length;
    const locked = powerUps.find((c) => c.state === 'locked');
    return {
        id: 'powerUps',
        label: 'Power-ups',
        usage: ready > 0 ? `${ready} ready` : locked ? locked.usage : `${powerUps.length}`,
        state: ready > 0 ? 'ready' : 'locked',
        powerUp: false,
        folded: true,
        count: powerUps.length,
        color: '#d97706',
    };
}

// chips: the tray chips (tools, then held power-ups), without the Shop chip.
// width: the room for chips in px (the list's inner width); a missing or zero
// width (screen not laid out yet) keeps the normal tray.
// Returns { density, main, folded }: main are the chips drawn in the tray
// (the Shop chip goes after them), folded the power-ups behind the
// Power-ups chip (empty when nothing is folded).
export function trayLayout(chips, width) {
    const list = Array.isArray(chips) ? chips : [];
    const n = list.length + 1; // + Shop
    if (!(width > 0) || trayWidth(n, 'normal') <= width) return { density: 'normal', main: list, folded: [] };
    if (trayWidth(n, 'compact') <= width) return { density: 'compact', main: list, folded: [] };
    const powerUps = list.filter((c) => c.powerUp);
    // Folding a single power-up saves nothing.
    if (powerUps.length < 2) return { density: 'compact', main: list, folded: [] };
    const main = [...list.filter((c) => !c.powerUp), foldChip(powerUps)];
    const density = trayWidth(main.length + 1, 'normal') <= width ? 'normal' : 'compact';
    return { density, main, folded: powerUps };
}
