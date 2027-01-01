// Round 93: one drawing for each small round mark on a person (the crown,
// the star, the mask and the rest in node-marks.js). The web turns the
// canvas into a texture; the Key turns it into a picture, so both show the
// same thing.
export function drawMarkCanvas(draw, size = 128) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    g.scale(size / 128, size / 128);
    // Round token with a white rim so it reads on any face colour.
    g.beginPath();
    g.arc(64, 64, 58, 0, Math.PI * 2);
    g.fillStyle = '#ffffff';
    g.fill();
    g.beginPath();
    g.arc(64, 64, 50, 0, Math.PI * 2);
    g.fillStyle = draw.bg;
    g.fill();
    g.fillStyle = draw.fg;
    g.beginPath();
    draw.path(g);
    g.fill();
    return c;
}

// A picture of the mark for an <img>, or '' where there is no canvas.
export function markIconUrl(draw, size = 48) {
    try {
        return drawMarkCanvas(draw, size).toDataURL('image/png');
    } catch {
        return '';
    }
}
