// "Clipy on your phone": download the APK or set it up on an iPhone.
import '../../brand/tokens.css';
import './style.css';
import { reveal } from './shell';

reveal('.trio article, .sec-head, .ways article, .facts');
// on a phone the buttons are enough; on a computer, show this page's QR
if (!/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) document.querySelector<HTMLElement>('#dl-qr')!.hidden = false;
else if (/iPhone|iPad/i.test(navigator.userAgent)) {
  const cta = document.querySelector('.cta')!, [apk, ios] = cta.children;
  ios.classList.add('btn-primary'); apk.classList.remove('btn-primary'); cta.prepend(ios);
}
