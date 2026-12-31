const cursor = document.getElementById('custom-cursor');
const clickSound = document.getElementById('click-sound');

function playClick() {
    if (!clickSound) return;
    clickSound.currentTime = 0;
    clickSound.volume = 0.5;
    clickSound.playbackRate = 0.85;
    clickSound.play().catch(() => {});
}

function unlockArchive() {
    document.body.classList.add('archive-unlocked');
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

// Runs before the browser restores scroll, so Back returns to the same place in the list.
if (window.location.hash === '#screen-list') unlockArchive();

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => document.body.classList.add('is-ready'));
} else {
    document.body.classList.add('is-ready');
}

document.addEventListener('click', e => {
    // The link itself then moves to #screen-list and records it in the browser history.
    if (e.target.closest('#brand-cue')) {
        unlockArchive();
        return;
    }

    const zoom = e.target.closest('[data-zoom]');
    if (zoom) {
        openImgFullscreen(zoom.querySelector('img'));
        return;
    }
    if (e.target.closest('#img-fullscreen')) viewer.close();
});

const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
let rafPending = false;
let mouseX = 0;
let mouseY = 0;
document.addEventListener('mousemove', e => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (!rafPending) {
        rafPending = true;
        requestAnimationFrame(() => {
            if (cursor && finePointer.matches) {
                document.body.classList.add('has-cursor');
                cursor.style.left = mouseX + 'px';
                cursor.style.top = mouseY + 'px';
            }
            rafPending = false;
        });
    }
});

const HOVER_SELECTORS = '.list-item, #card-close, #card-prev, #card-next, #contact-email, [data-zoom]';
document.addEventListener('mouseover', e => {
    if (cursor && e.target.closest(HOVER_SELECTORS)) cursor.classList.add('cursor-hover');
});
document.addEventListener('mouseout', e => {
    if (cursor && e.target.closest(HOVER_SELECTORS)) cursor.classList.remove('cursor-hover');
});

document.addEventListener('keydown', e => {
    if (viewer && viewer.open) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowLeft') goTo('card-prev');
    if (e.key === 'ArrowRight') goTo('card-next');
});
