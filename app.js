const clickSound = document.getElementById('click-sound');

function playClick() {
    if (!clickSound) return;
    try { clickSound.pause(); } catch {}
    clickSound.currentTime = 0;
    clickSound.volume = 0.45;
    clickSound.playbackRate = 0.85;
    clickSound.play().catch(() => {});
}

let navTimer = 0;
function navigate(href) {
    playClick();
    // Full page loads cut audio mid-play; wait a beat so the click is heard.
    clearTimeout(navTimer);
    navTimer = setTimeout(() => { location.href = href; }, 70);
}

const viewer = document.getElementById('img-fullscreen');
const viewerPhoto = document.getElementById('img-fs-photo');

function openImgFullscreen(source) {
    if (!source || !viewer || !viewerPhoto) return;
    viewerPhoto.src = source.currentSrc || source.src;
    viewerPhoto.alt = source.alt;
    viewer.showModal();
    playClick();
}

if (viewer) viewer.addEventListener('close', playClick);

function goTo(id) {
    const link = document.getElementById(id);
    if (link && link.href) navigate(link.href);
}

document.addEventListener('click', e => {
    const zoom = e.target.closest('[data-zoom]');
    if (zoom) {
        openImgFullscreen(zoom.querySelector('img'));
        return;
    }
    if (e.target.closest('#img-fullscreen')) {
        viewer.close();
        return;
    }

    const a = e.target.closest('a[href]');
    if (a) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank') {
            playClick();
            return;
        }
        const href = a.getAttribute('href') || '';
        if (href.startsWith('#') || /^(mailto:|tel:)/i.test(href)) {
            playClick();
            return;
        }
        e.preventDefault();
        navigate(a.href);
        return;
    }

    if (e.target.closest('button, summary, [role="button"]')) playClick();
});

document.addEventListener('keydown', e => {
    if (viewer && viewer.open) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowLeft') goTo('card-prev');
    if (e.key === 'ArrowRight') goTo('card-next');
});

// Keep one surface while browsing works; re-roll only when returning to #home.
const surfaces = ['b5', 'c2', 'e3', 'j', 'k', 'l'];
const bgKey = 'natphx-bg';
const bgEl = document.getElementById('bg');
const bgBase = document.currentScript && document.currentScript.src
    ? document.currentScript.src.replace(/app\.js(?:\?.*)?$/, '')
    : '';

function paintBg(fresh) {
    if (!bgEl) return;
    const asked = (new URLSearchParams(location.search).get('bg') || '').toLowerCase();
    let pick = surfaces.includes(asked) ? asked : '';
    if (!pick && !fresh) {
        try { pick = sessionStorage.getItem(bgKey) || ''; } catch {}
    }
    if (!surfaces.includes(pick)) pick = surfaces[Math.floor(Math.random() * surfaces.length)];
    try { sessionStorage.setItem(bgKey, pick); } catch {}
    bgEl.style.backgroundImage = `url(${bgBase}assets/bg/${pick}.webp)`;
    document.body.dataset.bg = pick;
}

const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

let clearTrail = () => {};

// Home: hash sections, small collapsible menu.
if (document.body.classList.contains('home-page')) {
    const nav = document.querySelector('#menu nav');
    const toggle = document.getElementById('toggle');
    const landHome = !location.hash || location.hash === '#home';
    paintBg(landHome);
    function menu(open) {
        nav.classList.toggle('shut', !open);
        toggle.setAttribute('aria-expanded', String(open));
        document.body.dataset.open = open ? '1' : '0';
    }
    toggle.onclick = () => menu(nav.classList.contains('shut'));
    let routed = false;
    function go() {
        let id = location.hash.slice(1) || 'home';
        if (id === 'screen-list') id = 'collection';
        const s = document.getElementById(id) || document.getElementById('home');
        document.querySelectorAll('section').forEach(x => x.classList.toggle('on', x === s));
        document.body.dataset.at = s.id;
        nav.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.hash === '#' + (s.querySelector('.works') ? 'collection' : s.id)));
        menu(s.id === 'home' || innerWidth > 1000);
        if (routed && s.id === 'home') paintBg(true);
        clearTrail();
        scrollTo(0, 0);
    }
    addEventListener('hashchange', go);
    go();
    routed = true;
} else {
    paintBg(false);
}

// A light thread follows the pointer. Sample sparsely so returning home stays snappy.
if (!matchMedia('(prefers-reduced-motion:reduce)').matches) {
    const c = document.body.appendChild(document.createElement('canvas'));
    const x = c.getContext('2d');
    let p = [];
    let gen = 0;
    let last = null;
    const life = 6000;
    const gap = 5;
    const cap = 160;
    const size = () => {
        const r = Math.min(devicePixelRatio || 1, 2);
        c.width = innerWidth * r;
        c.height = innerHeight * r;
        x.setTransform(r, 0, 0, r, 0, 0);
    };
    addEventListener('resize', size);
    size();
    clearTrail = () => {
        gen += 1;
        p = [];
        last = null;
        x.clearRect(0, 0, innerWidth, innerHeight);
    };
    function draw(now, stamp) {
        if (stamp !== gen) return;
        x.clearRect(0, 0, innerWidth, innerHeight);
        while (p.length && now - p[0].t >= life) p.shift();
        x.lineCap = 'round';
        x.lineWidth = 1.2;
        for (let i = 2; i < p.length; i++) {
            const a = p[i - 2], b = p[i - 1], d = p[i];
            if (d.cut || b.cut) continue;
            x.strokeStyle = `rgba(205,200,188,${0.55 * (1 - (now - d.t) / life)})`;
            x.beginPath();
            x.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
            x.quadraticCurveTo(b.x, b.y, (b.x + d.x) / 2, (b.y + d.y) / 2);
            x.stroke();
        }
        if (p.length) requestAnimationFrame((t) => draw(t, stamp));
    }
    const add = (e, cut) => {
        const pt = { x: e.clientX, y: e.clientY, t: performance.now(), cut: Boolean(cut) };
        if (!cut && last) {
            const dx = pt.x - last.x, dy = pt.y - last.y;
            if (dx * dx + dy * dy < gap * gap) return;
        }
        last = pt;
        const wasEmpty = !p.length;
        p.push(pt);
        if (p.length > cap) p.splice(0, p.length - cap);
        if (wasEmpty) {
            const stamp = gen;
            requestAnimationFrame((t) => draw(t, stamp));
        }
    };
    addEventListener('pointermove', e => add(e), { passive: true });
    addEventListener('pointerdown', e => add(e, e.pointerType !== 'mouse'), { passive: true });
    addEventListener('pagehide', clearTrail);
}
