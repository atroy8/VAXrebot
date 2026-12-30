// Temporary probe: run inside the iPhone app in the iOS Simulator.
(function () {
    const L = (...a) => console.log('GOPROBE ' + a.join(' '));
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    if (!localStorage.getItem('vaxrebot-save-v1')) {
        const levels = {};
        for (const p of ['mizuho', 'hanabi', 'tsukimi']) for (let i = 1; i <= 10; i++) levels[`${p}-${i}`] = { stars: 3, completed: true, bestDeaths: 0, standardClear: true };
        localStorage.setItem('vaxrebot-save-v1', JSON.stringify({ version: 2, funding: 340, livesSaved: 412, levels, powerups: { eureka: 1, blitz: 1, pay: 0 }, openedChests: [] }));
        for (const k of ['galactic-outbreak.prologue-seen.v1', 'vaxrebot-onboarded', 'galactic-outbreak.orbit-hint.v1']) localStorage.setItem(k, '1');
        location.reload();
        return;
    }
    const bbox = (data, w, h) => {
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
        return x1 < 0 ? 'empty' : `${x0},${y0}-${x1},${y1}`;
    };
    const load = (url) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
    function glBox(img, w, h) {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl');
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        const px = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return bbox(px, w, h);
    }
    (async () => {
        for (let i = 0; i < 150 && !window.game; i++) await sleep(200);
        await sleep(2500);
        L('ua', navigator.userAgent);
        // Every personality and state, as the 3D view uploads them.
        const people = window.__goProbe;
        if (people) {
            for (const p of people.PERSONALITIES) {
                const row = [];
                for (const st of Object.keys(people.FRAMES)) {
                    const im = await load(people.url(p, st, 'idle'));
                    if (!im) { row.push(st + ':error'); continue; }
                    try { await im.decode(); } catch (e) {}
                    let gb = '?';
                    try { gb = glBox(im, im.width, im.height); } catch (e) { gb = 'glerr'; }
                    const c = document.createElement('canvas'); c.width = 192; c.height = 192;
                    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
                    row.push(`${st}:${im.width}x${im.height}/n${im.naturalWidth} gl[${gb}] 2d[${bbox(g.getImageData(0, 0, 192, 192).data, 192, 192)}]`);
                }
                L('face', p, row.join(' | '));
            }
        } else L('no __goProbe');
        const g = window.game;
        g.selectLevel('tsukimi-3');
        await sleep(1800);
        const begin = [...document.querySelectorAll('button')].find((b) => /^Begin Containment/.test(b.textContent.trim()) && b.offsetParent);
        L('begin', !!begin);
        begin && begin.click();
        for (let i = 0; i < 100 && !(g.view && g.gameState && !g.gameState.gameOver); i++) await sleep(200);
        await sleep(3000);
        const skip = [...document.querySelectorAll('button,a')].find((b) => /^Skip tips/.test(b.textContent.trim()) && b.offsetParent);
        skip && skip.click();
        await sleep(3000);
        const tex = () => [...(g.view.nodeObjs?.values?.() || [])].map((o) => {
            const im = o.sprite.material.map && o.sprite.material.map.image;
            let box = '';
            try { if (im && im.getContext) box = bbox(im.getContext('2d').getImageData(0, 0, im.width, im.height).data, im.width, im.height); else if (im) box = 'gl[' + glBox(im, im.width, im.height) + ']'; } catch (e) { box = 'err'; }
            return `${o.look && o.look.personality}/${o.node.state}:${im ? im.width + 'x' + im.height : 'none'}:${box}`;
        }).join(' ');
        L('tex2d', tex());
        L('shot "A');
        await sleep(20000);
        g.view.modeBtn && g.view.modeBtn.click();
        await sleep(3500);
        L('tex3d', tex());
        L('shot "B');
        await sleep(20000);
        g.view.modeBtn && g.view.modeBtn.click();
        await sleep(1500);
        for (let d = 0; d < 2; d++) {
            if (g.gameState.gameOver) break;
            // a day of play: quarantine or cut where the tools allow
            try { const sick = g.network.nodes.find((n) => !n.removed && n.state === 'infected'); const l = g.network.links.find((x) => (x.source === sick || x.target === sick)); if (l) { if (g.selectedTool !== 'severLink') g.selectTool('severLink', { hint: false }); g.handleLinkClick(null, l); } } catch (e) { L('play error', e.message); }
            const nd = document.getElementById('next-day');
            const day = g.gameState.day;
            nd && nd.click(); await sleep(400);
            const c = document.querySelector('#next-day.confirming'); c && c.click();
            for (let i = 0; i < 60 && g.gameState.day === day && !g.gameState.gameOver; i++) await sleep(200);
            await sleep(3000);
            L('day', g.gameState.day, 'over', g.gameState.gameOver);
        }
        L('tex-after', tex());
        L('shot "C');
        await sleep(20000);
        L('done');
    })();
})();
