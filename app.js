const clickSound = document.getElementById('click-sound');

function playClick() {
    if (!clickSound) return;
    clickSound.currentTime = 0;
    clickSound.volume = 0.5;
    clickSound.playbackRate = 0.85;
    clickSound.play().catch(() => {});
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
    if (link && link.href) window.location.href = link.href;
}

document.addEventListener('click', e => {
    const zoom = e.target.closest('[data-zoom]');
    if (zoom) {
        openImgFullscreen(zoom.querySelector('img'));
        return;
    }
    if (e.target.closest('#img-fullscreen')) viewer.close();
});

document.addEventListener('keydown', e => {
    if (viewer && viewer.open) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowLeft') goTo('card-prev');
    if (e.key === 'ArrowRight') goTo('card-next');
});

// One of six surfaces per visit. ?bg=k overrides for checking a given one.
const surfaces = ['b5', 'c2', 'e3', 'j', 'k', 'l'];
const bgEl = document.getElementById('bg');
if (bgEl) {
    const asked = (new URLSearchParams(location.search).get('bg') || '').toLowerCase();
    const pick = surfaces.includes(asked) ? asked : surfaces[Math.floor(Math.random() * surfaces.length)];
    const base = document.currentScript && document.currentScript.src
        ? document.currentScript.src.replace(/app\.js(?:\?.*)?$/, '')
        : '';
    bgEl.style.backgroundImage = `url(${base}assets/bg/${pick}.webp)`;
}

const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

// Home: hash sections, small collapsible menu.
if (document.body.classList.contains('home-page')) {
    const nav = document.querySelector('#menu nav');
    const toggle = document.getElementById('toggle');
    function menu(open) {
        nav.classList.toggle('shut', !open);
        toggle.setAttribute('aria-expanded', String(open));
        document.body.dataset.open = open ? '1' : '0';
    }
    toggle.onclick = () => menu(nav.classList.contains('shut'));
    function go() {
        let id = location.hash.slice(1) || 'home';
        if (id === 'screen-list') id = 'collection';
        const s = document.getElementById(id) || document.getElementById('home');
        document.querySelectorAll('section').forEach(x => x.classList.toggle('on', x === s));
        document.body.dataset.at = s.id;
        nav.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.hash === '#' + (s.querySelector('.works') ? 'collection' : s.id)));
        menu(s.id === 'home' || innerWidth > 1000);
        scrollTo(0, 0);
    }
    addEventListener('hashchange', go);
    go();
}

// A thread follows the pointer and slowly disappears. It only draws while there is something to draw.
if (!matchMedia('(prefers-reduced-motion:reduce)').matches) {
    const c = document.body.appendChild(document.createElement('canvas'));
    const x = c.getContext('2d');
    let p = [], busy = false;
    const life = 6000;
    const size = () => {
        const r = devicePixelRatio || 1;
        c.width = innerWidth * r;
        c.height = innerHeight * r;
        x.setTransform(r, 0, 0, r, 0, 0);
    };
    addEventListener('resize', size);
    size();
    function draw() {
        const now = performance.now();
        x.clearRect(0, 0, innerWidth, innerHeight);
        p = p.filter(q => now - q.t < life);
        x.lineCap = 'round';
        for (let i = 2; i < p.length; i++) {
            const a = p[i - 2], b = p[i - 1], d = p[i];
            if (d.cut || b.cut) continue;
            x.strokeStyle = `rgba(205,200,188,${0.6 * (1 - (now - d.t) / life)})`;
            x.lineWidth = 1.3;
            x.beginPath();
            x.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
            x.quadraticCurveTo(b.x, b.y, (b.x + d.x) / 2, (b.y + d.y) / 2);
            x.stroke();
        }
        if (p.length) requestAnimationFrame(draw);
        else busy = false;
    }
    const add = (e, cut) => {
        p.push({ x: e.clientX, y: e.clientY, t: performance.now(), cut });
        if (!busy) { busy = true; requestAnimationFrame(draw); }
    };
    addEventListener('pointermove', e => add(e));
    addEventListener('pointerdown', e => add(e, e.pointerType !== 'mouse'));
}
