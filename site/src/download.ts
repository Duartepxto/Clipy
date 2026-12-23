// The download page: a sheet for your system, held by the clip. It opens on the one you are using.
import '../../brand/tokens.css';
import './style.css';
import './download.css';
import { hold, reveal } from './shell';

const tabs = [...document.querySelectorAll<HTMLButtonElement>('.os button')], card = document.querySelector<HTMLElement>('#card')!;
const pick = (t: HTMLButtonElement, focus = false) => {
  for (const b of tabs) {
    const on = b === t;
    b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
    document.getElementById(b.getAttribute('aria-controls')!)!.hidden = !on;
  }
  if (focus) t.focus();
};
tabs.forEach((t, i) => {
  t.addEventListener('click', () => pick(t));
  t.addEventListener('keydown', (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); pick(tabs[(i + d + tabs.length) % tabs.length], true); } });
});
const phone = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
pick(tabs[phone ? 2 : /Mac/.test(navigator.platform) ? 1 : 0]);
hold(card);
reveal('.sec-head, .eng article');
