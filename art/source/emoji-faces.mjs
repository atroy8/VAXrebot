// Round 91: the people of every web are cartoon emoji faces (Adam's notes,
// December 30, 2026): round, toony faces that emote, each with its own
// personality. Original drawings, made here from simple shapes. They replace
// the citizen portraits (art/source/citizens.mjs) wherever a person shows:
// the web, the care box, the results and the story.
//
// What stays fixed so states read at a glance, even small and without colour:
//   the ring colour around the face (the state's colour from STATES),
//   a mark that only that state has (sweat drop, thermometer, mask, shield,
//   bandage and sparkles, X eyes and halo), and the face colour for the sick
//   (green when infected, grey when lost).
// What changes per person: the personality, which sets the eyes, brows,
// mouth and one feature (glasses, ears, a sprout, a headband and so on).

export const STATES = {
    healthy: { ring: '#5cc98a', face: '#ffd84d' },
    exposed: { ring: '#f6a623', face: '#f4e27a' },
    infected: { ring: '#e5484d', face: '#b7dc6e' },
    quarantined: { ring: '#f97316', face: '#ffd84d' },
    vaccinated: { ring: '#8b5cf6', face: '#ffd84d' },
    recovered: { ring: '#16a3c2', face: '#ffd84d' },
    dead: { ring: '#9aa3ad', face: '#cfd5db' },
};

export const FRAMES = {
    healthy: ['idle', 'blink', 'reaction'],
    exposed: ['idle', 'blink', 'cough'],
    infected: ['idle', 'blink', 'cough'],
    quarantined: ['idle', 'blink', 'sleepy'],
    vaccinated: ['idle', 'blink', 'happy'],
    recovered: ['idle', 'blink', 'happy'],
    dead: ['idle', 'blink', 'reaction'],
};

// Ten personalities, one per member of a level's cast.
export const PERSONALITIES = ['sunny', 'shy', 'grumpy', 'brainy', 'goofy', 'dreamy', 'sporty', 'sprout', 'kitty', 'bubbly'];

const INK = '#3b2416';
const CX = 512;
const CY = 540;
const R = 330;

const a = (o) => Object.entries(o).map(([k, v]) => `${k}="${v}"`).join(' ');
const ink = (d, w = 26, extra = '') => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const dot = (x, y, r, fill = INK) => `<circle ${a({ cx: x, cy: y, r, fill })}/>`;
const shine = (x, y, r) => `<circle ${a({ cx: x, cy: y, r, fill: '#ffffff' })}/>`;

// A darker or lighter shade of a #rrggbb colour.
function shade(hex, t) {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(t < 0 ? c * (1 + t) : c + (255 - c) * t));
    return '#' + ch.map((c) => c.toString(16).padStart(2, '0')).join('');
}

function hashOf(text) {
    let h = 2166136261;
    for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return h >>> 0;
}

// The personality of any look: emoji casts carry it, and older looks (the
// story's mentor, saved games) get one from their key, so it never changes.
export function personalityOf(look) {
    if (look && PERSONALITIES.includes(look.personality)) return look.personality;
    const key = look && (look.key || JSON.stringify(look));
    return PERSONALITIES[key ? hashOf(key) % PERSONALITIES.length : 0];
}

// ---- eyes --------------------------------------------------------------------
const EYE_Y = CY - 40;
const EYE_DX = 118;
function eyes(kind, p) {
    const L = CX - EYE_DX;
    const Rx = CX + EYE_DX;
    if (kind === 'closed') return ink(`M${L - 48} ${EYE_Y + 6} Q${L} ${EYE_Y + 40} ${L + 48} ${EYE_Y + 6}`) + ink(`M${Rx - 48} ${EYE_Y + 6} Q${Rx} ${EYE_Y + 40} ${Rx + 48} ${EYE_Y + 6}`);
    if (kind === 'happy') return ink(`M${L - 50} ${EYE_Y + 20} Q${L} ${EYE_Y - 40} ${L + 50} ${EYE_Y + 20}`, 30) + ink(`M${Rx - 50} ${EYE_Y + 20} Q${Rx} ${EYE_Y - 40} ${Rx + 50} ${EYE_Y + 20}`, 30);
    if (kind === 'squeeze') return ink(`M${L - 46} ${EYE_Y - 30} L${L + 34} ${EYE_Y + 4} L${L - 46} ${EYE_Y + 36}`, 28) + ink(`M${Rx + 46} ${EYE_Y - 30} L${Rx - 34} ${EYE_Y + 4} L${Rx + 46} ${EYE_Y + 36}`, 28);
    if (kind === 'x') {
        const x = (cx) => ink(`M${cx - 40} ${EYE_Y - 40} L${cx + 40} ${EYE_Y + 40} M${cx + 40} ${EYE_Y - 40} L${cx - 40} ${EYE_Y + 40}`, 28);
        return x(L) + x(Rx);
    }
    if (kind === 'droopy') {
        // Half-closed lids for the sick and the dozing.
        const e = (cx) => `<ellipse ${a({ cx, cy: EYE_Y + 6, rx: 40, ry: 48, fill: INK })}/>` + `<path d="M${cx - 58} ${EYE_Y - 52} L${cx + 58} ${EYE_Y - 52} L${cx + 58} ${EYE_Y + 4} Q${cx} ${EYE_Y + 22} ${cx - 58} ${EYE_Y + 4} Z" fill="var(--face)"/>` + ink(`M${cx - 50} ${EYE_Y + 4} Q${cx} ${EYE_Y + 22} ${cx + 50} ${EYE_Y + 4}`, 20);
        return e(L) + e(Rx);
    }
    // Open eyes, shaped by personality.
    const look = p === 'shy' ? 22 : 0;
    const big = (cx, rx, ry) => `<ellipse ${a({ cx, cy: EYE_Y, rx, ry, fill: INK })}/>` + shine(cx - rx * 0.3 + look * 0.3, EYE_Y - ry * 0.42, rx * 0.38);
    if (p === 'shy') return big(L + look, 30, 36) + big(Rx + look, 30, 36);
    if (p === 'goofy') return big(L, 46, 56) + big(Rx, 30, 36);
    if (p === 'grumpy') return big(L, 36, 32) + big(Rx, 36, 32);
    if (p === 'dreamy') return ink(`M${L - 48} ${EYE_Y + 14} Q${L} ${EYE_Y - 34} ${L + 48} ${EYE_Y + 14}`, 28) + ink(`M${Rx - 48} ${EYE_Y + 14} Q${Rx} ${EYE_Y - 34} ${Rx + 48} ${EYE_Y + 14}`, 28);
    if (p === 'bubbly') return big(L, 44, 52) + big(Rx, 44, 52) + shine(L + 16, EYE_Y + 18, 9) + shine(Rx + 16, EYE_Y + 18, 9);
    return big(L, 38, 48) + big(Rx, 38, 48);
}

function brows(p, mood) {
    const L = CX - EYE_DX;
    const Rx = CX + EYE_DX;
    const y = EYE_Y - 96;
    if (mood === 'worried') return ink(`M${L - 48} ${y + 4} L${L + 40} ${y - 22}`, 22) + ink(`M${Rx + 48} ${y + 4} L${Rx - 40} ${y - 22}`, 22);
    if (p === 'grumpy') return ink(`M${L - 52} ${y + 2} L${L + 46} ${y + 26}`, 26) + ink(`M${Rx + 52} ${y + 2} L${Rx - 46} ${y + 26}`, 26);
    if (p === 'brainy' || p === 'goofy') return ink(`M${L - 40} ${y - 10} Q${L} ${y - 34} ${L + 40} ${y - 10}`, 20) + (p === 'goofy' ? ink(`M${Rx - 36} ${y + 8} L${Rx + 36} ${y + 2}`, 20) : ink(`M${Rx - 40} ${y - 10} Q${Rx} ${y - 34} ${Rx + 40} ${y - 10}`, 20));
    return '';
}

// ---- mouths ------------------------------------------------------------------
const MY = CY + 120;
function mouth(kind, p) {
    if (kind === 'grin') return `<path d="M${CX - 120} ${MY - 20} Q${CX} ${MY + 130} ${CX + 120} ${MY - 20} Z" fill="#7a2a1c" stroke="${INK}" stroke-width="24" stroke-linejoin="round"/>` + `<path d="M${CX - 60} ${MY + 40} Q${CX} ${MY + 20} ${CX + 60} ${MY + 40} Q${CX} ${MY + 74} ${CX - 60} ${MY + 40} Z" fill="#ff7a8a"/>`;
    if (kind === 'smile') return ink(`M${CX - 96} ${MY - 10} Q${CX} ${MY + 80} ${CX + 96} ${MY - 10}`, 28);
    if (kind === 'small') return ink(`M${CX - 46} ${MY + 6} Q${CX} ${MY + 40} ${CX + 46} ${MY + 6}`, 24);
    if (kind === 'pout') return ink(`M${CX - 56} ${MY + 30} Q${CX} ${MY + 4} ${CX + 56} ${MY + 30}`, 24);
    if (kind === 'tongue') return ink(`M${CX - 100} ${MY - 6} Q${CX} ${MY + 74} ${CX + 100} ${MY - 6}`, 28) + `<path d="M${CX + 6} ${MY + 30} q46 4 50 50 q-6 46 -50 30 q-30 -20 0 -80 Z" fill="#ff7a8a" stroke="${INK}" stroke-width="20" stroke-linejoin="round"/>`;
    if (kind === 'wavy') return ink(`M${CX - 90} ${MY + 24} q22 -26 45 0 t45 0 t45 0 t45 0`, 24);
    if (kind === 'frown') return ink(`M${CX - 80} ${MY + 44} Q${CX} ${MY - 20} ${CX + 80} ${MY + 44}`, 26);
    if (kind === 'flat') return ink(`M${CX - 60} ${MY + 24} L${CX + 60} ${MY + 24}`, 24);
    if (kind === 'cough') return `<ellipse ${a({ cx: CX, cy: MY + 30, rx: 50, ry: 44, fill: '#7a2a1c', stroke: INK, 'stroke-width': 24 })}/>`;
    if (kind === 'o') return `<ellipse ${a({ cx: CX, cy: MY + 24, rx: 34, ry: 40, fill: '#7a2a1c', stroke: INK, 'stroke-width': 22 })}/>`;
    return ink(`M${CX - 80} ${MY} Q${CX} ${MY + 60} ${CX + 80} ${MY}`, 26);
}

function idleMouth(p) {
    return { sunny: 'grin', shy: 'small', grumpy: 'pout', brainy: 'smile', goofy: 'tongue', dreamy: 'smile', sporty: 'grin', sprout: 'smile', kitty: 'small', bubbly: 'grin' }[p] || 'smile';
}

// ---- personality features ---------------------------------------------------
function cheeks(p, state) {
    const blush = state === 'infected' ? '#e2554a' : '#ff8fa3';
    const op = p === 'shy' || state === 'infected' ? 0.75 : p === 'bubbly' || p === 'sunny' || p === 'kitty' ? 0.5 : 0;
    if (!op) return '';
    return `<g opacity="${op}"><ellipse ${a({ cx: CX - 200, cy: CY + 60, rx: 54, ry: 34, fill: blush })}/><ellipse ${a({ cx: CX + 200, cy: CY + 60, rx: 54, ry: 34, fill: blush })}/></g>`;
}
function freckles(p) {
    if (p !== 'bubbly') return '';
    return [[-210, 34], [-180, 70], [-230, 78], [210, 34], [180, 70], [230, 78]].map(([dx, dy]) => dot(CX + dx, CY + dy, 9, '#c9803a')).join('');
}
function glasses(p) {
    if (p !== 'brainy') return '';
    const L = CX - EYE_DX;
    const Rx = CX + EYE_DX;
    const ring = (cx) => `<circle ${a({ cx, cy: EYE_Y, r: 78, fill: 'rgba(255,255,255,0.22)', stroke: INK, 'stroke-width': 22 })}/>`;
    return ring(L) + ring(Rx) + ink(`M${L + 78} ${EYE_Y - 6} Q${CX} ${EYE_Y - 34} ${Rx - 78} ${EYE_Y - 6}`, 18);
}
function whiskers(p) {
    if (p !== 'kitty') return '';
    return ink(`M${CX - 300} ${CY + 70} L${CX - 200} ${CY + 84} M${CX - 296} ${CY + 120} L${CX - 200} ${CY + 108}`, 14) + ink(`M${CX + 300} ${CY + 70} L${CX + 200} ${CY + 84} M${CX + 296} ${CY + 120} L${CX + 200} ${CY + 108}`, 14);
}
// Things on top of the head, drawn before the face so the face overlaps them.
function behindHead(p, faceFill) {
    if (p === 'kitty') {
        const ear = (s) => `<path d="M${CX + s * 150} ${CY - 250} L${CX + s * 250} ${CY - 420} L${CX + s * 300} ${CY - 170} Z" fill="${faceFill}" stroke="${INK}" stroke-width="24" stroke-linejoin="round"/><path d="M${CX + s * 192} ${CY - 250} L${CX + s * 246} ${CY - 350} L${CX + s * 270} ${CY - 226} Z" fill="#ff9fb2"/>`;
        return ear(-1) + ear(1);
    }
    if (p === 'sprout') return ink(`M${CX} ${CY - R + 10} Q${CX - 10} ${CY - R - 70} ${CX + 10} ${CY - R - 110}`, 22) + `<path d="M${CX + 10} ${CY - R - 100} q90 -80 170 -30 q-70 80 -170 30 Z" fill="#5cc98a" stroke="${INK}" stroke-width="20" stroke-linejoin="round"/><path d="M${CX} ${CY - R - 70} q-80 -60 -150 -14 q60 64 150 14 Z" fill="#7ee0a2" stroke="${INK}" stroke-width="20" stroke-linejoin="round"/>`;
    if (p === 'bubbly') return ink(`M${CX - 20} ${CY - R + 10} Q${CX - 70} ${CY - R - 80} ${CX + 10} ${CY - R - 90} Q${CX + 70} ${CY - R - 60} ${CX + 20} ${CY - R - 20}`, 22);
    return '';
}
function headband(p) {
    if (p !== 'sporty') return '';
    return `<g clip-path="url(#face)"><rect ${a({ x: CX - R, y: CY - 250, width: R * 2, height: 66, fill: '#ef4444' })}/><rect ${a({ x: CX - R, y: CY - 232, width: R * 2, height: 14, fill: '#ffffff', opacity: 0.85 })}/></g>`;
}

// ---- state marks ---------------------------------------------------------------
function sweat() {
    return `<path d="M${CX + 250} ${CY - 210} q46 70 0 104 q-46 -34 0 -104 Z" fill="#7cc8ff" stroke="${INK}" stroke-width="16" stroke-linejoin="round"/>`;
}
function thermometer() {
    return `<g transform="rotate(-28 ${CX + 150} ${MY + 40})"><rect ${a({ x: CX + 110, y: MY + 20, width: 230, height: 46, rx: 23, fill: '#ffffff', stroke: INK, 'stroke-width': 18 })}/><rect ${a({ x: CX + 230, y: MY + 34, width: 90, height: 18, rx: 9, fill: '#e5484d' })}/><circle ${a({ cx: CX + 332, cy: MY + 43, r: 32, fill: '#e5484d', stroke: INK, 'stroke-width': 18 })}/></g>`;
}
function mask() {
    return `<g><path d="M${CX - 270} ${CY + 20} L${CX - 330} ${CY - 20} M${CX + 270} ${CY + 20} L${CX + 330} ${CY - 20}" stroke="${INK}" stroke-width="16" stroke-linecap="round"/><path d="M${CX - 210} ${CY + 30} Q${CX} ${CY - 10} ${CX + 210} ${CY + 30} L${CX + 190} ${CY + 190} Q${CX} ${CY + 260} ${CX - 190} ${CY + 190} Z" fill="#ffffff" stroke="${INK}" stroke-width="22" stroke-linejoin="round"/>${ink(`M${CX - 150} ${CY + 90} Q${CX} ${CY + 70} ${CX + 150} ${CY + 90} M${CX - 140} ${CY + 145} Q${CX} ${CY + 130} ${CX + 140} ${CY + 145}`, 12, 'opacity="0.35"')}</g>`;
}
function shield() {
    return `<g transform="translate(${CX + 230} ${CY + 170})"><path d="M0 -96 L82 -66 Q86 40 0 100 Q-86 40 -82 -66 Z" fill="#8b5cf6" stroke="${INK}" stroke-width="20" stroke-linejoin="round"/>${ink('M-34 2 L-6 30 L40 -30', 20, 'stroke="#ffffff"').replace(`stroke="${INK}" `, '')}</g>`;
}
function bandage() {
    return `<g transform="rotate(-20 ${CX + 150} ${CY - 220})"><rect ${a({ x: CX + 60, y: CY - 250, width: 190, height: 66, rx: 30, fill: '#ffd3a8', stroke: INK, 'stroke-width': 18 })}/><rect ${a({ x: CX + 125, y: CY - 250, width: 60, height: 66, fill: '#f2b583' })}/></g>`;
}
function sparkle(x, y, s, fill = '#ffffff') {
    return `<path d="M${x} ${y - s} Q${x + s * 0.18} ${y - s * 0.18} ${x + s} ${y} Q${x + s * 0.18} ${y + s * 0.18} ${x} ${y + s} Q${x - s * 0.18} ${y + s * 0.18} ${x - s} ${y} Q${x - s * 0.18} ${y - s * 0.18} ${x} ${y - s} Z" fill="${fill}" stroke="${INK}" stroke-width="12" stroke-linejoin="round"/>`;
}
function halo() {
    return `<ellipse ${a({ cx: CX, cy: CY - R - 40, rx: 170, ry: 44, fill: 'none', stroke: '#ffe58a', 'stroke-width': 30 })}/><ellipse ${a({ cx: CX, cy: CY - R - 40, rx: 170, ry: 44, fill: 'none', stroke: INK, 'stroke-width': 8, opacity: 0.5 })}/>`;
}
function puff() {
    return [[CX - 300, MY + 60, 38], [CX - 360, MY + 10, 28], [CX - 400, MY - 40, 20]].map(([x, y, r]) => `<circle ${a({ cx: x, cy: y, r, fill: '#e6f3dd', stroke: INK, 'stroke-width': 12 })}/>`).join('');
}
function dozeBubbles() {
    return [[CX + 270, CY - 280, 30], [CX + 330, CY - 350, 22], [CX + 372, CY - 410, 15]].map(([x, y, r]) => `<circle ${a({ cx: x, cy: y, r, fill: '#ffffff', stroke: INK, 'stroke-width': 12 })}/>`).join('');
}

// ---- one frame ----------------------------------------------------------------
export function emojiSvg(state, frame = 'idle', { size = 192, background = null, look = null, personality = null, ring = true } = {}) {
    const st = STATES[state] ? state : 'healthy';
    const p = personality || personalityOf(look);
    const ringFill = STATES[st].ring;
    const faceFill = STATES[st].face;
    const happy = frame === 'happy' || (frame === 'reaction' && st === 'healthy');

    let eyeKind = 'open';
    let mouthKind = idleMouth(p);
    let browMood = '';
    if (frame === 'blink') eyeKind = st === 'dead' ? 'x' : 'closed';
    if (happy) { eyeKind = 'happy'; mouthKind = 'grin'; }
    if (st === 'exposed') { browMood = 'worried'; mouthKind = frame === 'cough' ? 'o' : 'wavy'; if (frame === 'cough') eyeKind = 'squeeze'; }
    if (st === 'infected') { browMood = 'worried'; eyeKind = frame === 'blink' ? 'closed' : frame === 'cough' ? 'squeeze' : 'droopy'; mouthKind = frame === 'cough' ? 'cough' : 'frown'; }
    if (st === 'quarantined' && frame === 'sleepy') eyeKind = 'closed';
    if (st === 'vaccinated' && frame === 'idle') mouthKind = p === 'grumpy' ? 'smile' : mouthKind;
    if (st === 'dead') { eyeKind = 'x'; mouthKind = frame === 'reaction' ? 'tongue' : 'flat'; }

    const bounce = happy ? -18 : 0;
    const tilt = frame === 'sleepy' ? `rotate(-10 ${CX} ${CY + 200})` : frame === 'cough' ? `rotate(6 ${CX} ${CY + 200})` : '';
    const bg = background ? `<rect width="1024" height="1024" fill="${background}"/>` : '';
    const marks = [];
    if (st === 'exposed') marks.push(sweat());
    if (st === 'infected' && frame !== 'cough') marks.push(thermometer());
    if (st === 'infected' && frame === 'cough') marks.push(puff(), sweat());
    if (st === 'exposed' && frame === 'cough') marks.push(puff());
    if (st === 'quarantined') marks.push(mask());
    if (st === 'quarantined' && frame === 'sleepy') marks.push(dozeBubbles());
    if (st === 'vaccinated') marks.push(shield());
    if (st === 'vaccinated' && frame === 'happy') marks.push(sparkle(CX - 300, CY - 230, 46, '#fff4b0'), sparkle(CX - 360, CY - 110, 28, '#fff4b0'));
    if (st === 'recovered') marks.push(bandage());
    if (st === 'recovered' && frame === 'happy') marks.push(sparkle(CX - 300, CY - 230, 46), sparkle(CX + 330, CY + 40, 32));
    if (st === 'dead') marks.push(halo());

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024" data-personality="${p}" data-state="${st}">
  <defs><clipPath id="face"><circle cx="${CX}" cy="${CY}" r="${R}"/></clipPath></defs>
  ${bg}
  ${ring ? `<circle cx="512" cy="512" r="500" fill="${ringFill}"/>
  <circle cx="512" cy="512" r="468" fill="${shade(ringFill, 0.28)}"/>` : ''}
  <g transform="translate(0 ${bounce}) ${tilt}" style="--face:${faceFill}">
    ${behindHead(p, faceFill)}
    <circle cx="${CX}" cy="${CY}" r="${R}" fill="${faceFill}" stroke="${INK}" stroke-width="26"/>
    <ellipse cx="${CX - 120}" cy="${CY - 190}" rx="110" ry="54" fill="#ffffff" opacity="0.35" transform="rotate(-24 ${CX - 120} ${CY - 190})"/>
    ${headband(p)}
    ${cheeks(p, st)}${freckles(p)}${whiskers(p)}
    ${brows(p, browMood)}
    ${eyes(eyeKind, p).replace(/var\(--face\)/g, faceFill)}
    ${glasses(p)}
    ${st === 'quarantined' ? '' : mouth(mouthKind, p)}
    ${marks.join('\n    ')}
  </g>
</svg>`;
}

// A level's cast: `count` different personalities, shuffled by rng, so
// neighbours in the web look different. Same shape as citizens' castForLand:
// each look has a stable key.
export function emojiCast(count = 10, rng = Math.random) {
    const order = PERSONALITIES.slice();
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    return Array.from({ length: count }, (_, i) => {
        const personality = order[i % order.length];
        return { personality, key: `emoji.${personality}.${Math.floor(i / order.length)}` };
    });
}
