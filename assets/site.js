'use strict';

const root = document.documentElement;
const header = document.querySelector('header');
const menu = document.querySelector('.menu');
const nav = document.querySelector('nav');
const links = [...nav.querySelectorAll('a')];
const sections = links.map(link => document.querySelector(link.hash));
const palette = document.querySelector('#dark-palette');
const themeButton = document.querySelector('.theme');
const motionButton = document.querySelector('.motion');
const prefersDark = matchMedia('(prefers-color-scheme: dark)');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
}

menu.hidden = false;
menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menu.focus();
  }
});
header.addEventListener('focusout', event => {
  if (!header.contains(event.relatedTarget)) setMenu(false);
});
matchMedia('(max-width: 51rem)').addEventListener('change', () => setMenu(false));

// Only override the system palette after an explicit choice.
function applyTheme(theme) {
  root.dataset.theme = theme;
  palette.media = theme === 'dark' ? 'all' : 'not all';
  themeButton.setAttribute('aria-pressed', String(theme === 'dark'));
  themeButton.title = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
}

const systemTheme = () => prefersDark.matches ? 'dark' : 'light';
applyTheme(palette.media === 'all' ? 'dark' : palette.media === 'not all' ? 'light' : systemTheme());
document.querySelector('.controls').hidden = false;
prefersDark.addEventListener('change', event => {
  try {
    if (localStorage.getItem('tsim-theme')) return;
  } catch {}
  applyTheme(event.matches ? 'dark' : 'light');
});

themeButton.addEventListener('click', () => {
  const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('tsim-theme', theme); } catch {}
  if (!document.startViewTransition || reduceMotion.matches || root.classList.contains('paused')) {
    applyTheme(theme);
    return;
  }

  const rect = themeButton.getBoundingClientRect();
  const origin = (rect.left + rect.width / 2) + 'px ' + (rect.top + rect.height / 2) + 'px';
  const transition = document.startViewTransition(() => applyTheme(theme));
  transition.ready.then(() => {
    root.animate({
      clipPath: ['circle(0px at ' + origin + ')', 'circle(150vmax at ' + origin + ')']
    }, { duration: 550, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' });
  }).catch(() => { /* A second toggle can skip an in-flight transition. */ });
});

const progress = document.querySelector('.progress');
const backToTop = document.querySelector('.to-top');
const scrollHint = document.querySelector('.scroll');
scrollHint.hidden = false;
scrollHint.addEventListener('click', () => {
  location.hash = links[0].hash;
});
backToTop.addEventListener('click', () => {
  document.querySelector('.brand').focus({ preventScroll: true });
  window.scrollTo(0, 0);
});

let previousSection;
let scrolling = false;
function updateScroll() {
  scrolling = false;
  const maxScroll = Math.max(1, root.scrollHeight - innerHeight);
  const offset = header.offsetHeight + innerHeight * .22;
  let active = -1;
  sections.forEach((section, i) => {
    if (section.getBoundingClientRect().top <= offset) active = i;
  });
  if (scrollY >= maxScroll - 2) active = sections.length - 1;
  if (active !== previousSection) {
    links.forEach((link, i) => {
      if (i === active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    previousSection = active;
  }
  progress.style.transform = 'scaleX(' + Math.min(1, scrollY / maxScroll) + ')';
  backToTop.hidden = scrollY < 550;
}

window.addEventListener('scroll', () => {
  if (!scrolling) requestAnimationFrame(updateScroll);
  scrolling = true;
}, { passive: true });
window.addEventListener('resize', updateScroll);
// Let the browser position incoming fragment links before enabling smooth scrolling.
window.addEventListener('load', () => {
  requestAnimationFrame(() => {
    root.classList.add('loaded');
    updateScroll();
  });
});
updateScroll();

for (const panel of document.querySelectorAll('.panel')) {
  panel.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || reduceMotion.matches) return;
    const bounds = panel.getBoundingClientRect();
    panel.style.setProperty('--x', (event.clientX - bounds.left) + 'px');
    panel.style.setProperty('--y', (event.clientY - bounds.top) + 'px');
  });
}

// The animated line mirrors the research list. No second list to keep in sync.
const topics = [...document.querySelectorAll('.areas li')].map(item => item.textContent.trim());
const focusLine = document.querySelector('.focus span');
let topic = 0;
let typingTimer;
function showTopic(animated) {
  clearTimeout(typingTimer);
  focusLine.textContent = topics[topic];
  if (!animated) return;
  function typeNext() {
    topic = (topic + 1) % topics.length;
    let end = 1;
    function type() {
      focusLine.textContent = topics[topic].slice(0, end++);
      typingTimer = end <= topics[topic].length ? setTimeout(type, 55) : setTimeout(typeNext, 3200);
    }
    type();
  }
  typingTimer = setTimeout(typeNext, 3200);
}

const network = createNetwork(document.querySelector('canvas'));
let heroVisible = true;
function updateMotion() {
  const active = heroVisible && !document.hidden && !reduceMotion.matches && !root.classList.contains('paused');
  showTopic(active);
  network?.(active);
}

motionButton.addEventListener('click', () => {
  const paused = root.classList.toggle('paused');
  motionButton.setAttribute('aria-pressed', String(paused));
  motionButton.title = paused ? 'Resume animations' : 'Pause animations';
  updateMotion();
});
new IntersectionObserver(([entry]) => {
  heroVisible = entry.isIntersecting;
  root.classList.toggle('offscreen', !heroVisible);
  updateMotion();
}).observe(document.querySelector('.hero'));
reduceMotion.addEventListener('change', updateMotion);
document.addEventListener('visibilitychange', updateMotion);
updateMotion();

// A small, bounded particle field. Draw a still frame when motion is disabled.
function createNetwork(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let points = [];
  let colors;
  let width, height, frame, lastTime = 0;
  let cursor = null;

  function readColors() {
    const style = getComputedStyle(root);
    colors = ['--blue', '--mauve', '--pink', '--sky'].map(key => style.getPropertyValue(key).trim());
    draw();
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio, 1.5);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.scale(ratio, ratio);
    const count = Math.min(60, Math.round(width * height / 17000));
    points = Array.from({ length: count }, () => ({
      x: Math.random() * width, y: Math.random() * height,
      vx: Math.random() * .4 - .2, vy: Math.random() * .4 - .2,
      radius: 1 + Math.random() * 1.2
    }));
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = .75;
    points.forEach((point, i) => {
      for (let j = 0; j <= i; j++) {
        const other = j === i ? cursor : points[j];
        if (!other) continue;
        const distance = (point.x - other.x) ** 2 + (point.y - other.y) ** 2;
        if (distance > 22000) continue;
        ctx.strokeStyle = other === cursor ? colors[0] : colors[1];
        ctx.globalAlpha = (1 - distance / 22000) * (other === cursor ? .68 : .34);
        ctx.beginPath();
        ctx.moveTo(point.x, point.y);
        ctx.lineTo(other.x, other.y);
        ctx.stroke();
      }
      ctx.globalAlpha = .82;
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.arc(point.x, point.y, point.radius, 0, 2 * Math.PI);
      ctx.fill();
    });
  }

  function animate(now) {
    frame = requestAnimationFrame(animate);
    if (now - lastTime < 33) return;
    lastTime = now;
    for (const point of points) {
      point.x += point.vx;
      point.y += point.vy;
      if (point.x < 0 || point.x > width) point.vx *= -1;
      if (point.y < 0 || point.y > height) point.vy *= -1;
    }
    draw();
  }

  canvas.parentElement.addEventListener('pointermove', event => {
    if (!frame || event.pointerType !== 'mouse') return;
    const rect = canvas.getBoundingClientRect();
    cursor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  });
  canvas.parentElement.addEventListener('pointerleave', () => { cursor = null; });
  new MutationObserver(readColors).observe(palette, { attributeFilter: ['media'] });
  palette.addEventListener('load', readColors);
  new ResizeObserver(resize).observe(canvas);
  readColors();
  return active => {
    cancelAnimationFrame(frame);
    cursor = null;
    frame = active ? requestAnimationFrame(animate) : null;
    if (!active) draw();
  };
}
