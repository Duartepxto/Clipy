// "Clipy for Android": download the APK and pair it with your computer.
import '../../brand/tokens.css';
import './style.css';
import './android.css';
import '../../android/app/src/main/assets/intro.js';

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// the bronze Clipy, in particles, inside the drawn phone
(window as unknown as { ClipyIntro: { mount: (c: HTMLCanvasElement, o: object) => unknown } }).ClipyIntro.mount($<HTMLCanvasElement>('#dl-face'), { frac: 0.7, cy: 0.5, still: reduce });

// on a phone the button is enough; on a computer, show this page's QR
const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const ios = /iPhone|iPad/i.test(navigator.userAgent);
if (!mobile) $('#dl-qr').hidden = false;
if (ios) {
  $('#dl-meta').textContent = 'There’s no APK for iPhone: use the “Browser / iPhone” QR on your computer.';
  $('#dl-apk').classList.remove('btn-primary');
}

// real size and version of the published APK
fetch('../version.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((v: { version?: string; apkBytes?: number } | null) => {
  if (!v || ios) return;
  const mb = v.apkBytes ? `${(v.apkBytes / 1048576).toFixed(1)} MB` : '';
  $('#dl-meta').textContent = ['APK', v.version && `version ${v.version}`, mb, 'Android 8 or newer'].filter(Boolean).join(' · ');
}).catch(() => {});
