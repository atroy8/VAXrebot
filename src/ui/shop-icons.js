// Round 66: drawn icons for the shop sheet, so the last emoji panel in the
// game (power-ups and the Field kit) matches the tool tray's line icons.
// Every icon is a 24 x 24 line drawing in currentColor, shown in white on
// the card's coloured disc.

const svg = (body) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">${body}</svg>`;
const line = (d, w = 2.2) => `<path fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;

export const SHOP_ICONS = Object.freeze({
    // Power-ups
    eureka: svg(line('M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z')),
    pay: svg(line('M4 11l8-7 8 7v9H4z') + '<circle cx="12" cy="14.5" r="3" fill="none" stroke="currentColor" stroke-width="2"/>'),
    blitz: svg('<path fill="currentColor" d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
    // Field kit (permanent upgrades)
    fieldTraining: svg(
        '<circle cx="6" cy="18" r="3" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="18" cy="18" r="3" fill="none" stroke="currentColor" stroke-width="2.2"/>' +
            line('M8 16L17 4M16 16L7 4')
    ),
    mentor: svg(line('M4 5h16v10H9l-4 4v-4H4z') + '<circle cx="9" cy="10" r="1.2" fill="currentColor"/><circle cx="12" cy="10" r="1.2" fill="currentColor"/><circle cx="15" cy="10" r="1.2" fill="currentColor"/>'),
    rapidResponse: svg('<circle cx="12" cy="13" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/>' + line('M12 9v4l3 2M10 2h4')),
    coldChain: svg(line('M12 2v20M3.5 7l17 10M20.5 7l-17 10M9 3.5l3 2 3-2M9 20.5l3-2 3 2', 2)),
    extraWard: svg(line('M3 18V8M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5') + '<circle cx="7" cy="11" r="2" fill="currentColor"/>'),
});

// Fallback for an id with no drawing yet: a plain star.
export const FALLBACK_ICON = svg('<path fill="currentColor" d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z"/>');

export function shopIcon(id) {
    return SHOP_ICONS[id] || FALLBACK_ICON;
}

// The gold coin used on the results tally, as an inline token.
export const COIN = '<span class="shop-coin" aria-hidden="true"></span>';
