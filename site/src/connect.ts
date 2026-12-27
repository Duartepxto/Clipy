import '../../brand/tokens.css';
import './style.css';
import './connect.css';

const params = new URLSearchParams(location.hash.slice(1));
const host = params.get('host');
const access = params.get('access');
const origin = host && URL.parse(host);
const button = document.querySelector<HTMLAnchorElement>('#open-clipy');
const message = document.querySelector<HTMLParagraphElement>('#connect-message');
const note = document.querySelector<HTMLParagraphElement>('#manual-pairing');
if (button && message && note) {
  const valid = origin && !origin.username && !origin.password && origin.pathname === '/' &&
    !origin.search && !origin.hash && ['https:', 'http:'].includes(origin.protocol);
  if (valid) {
    const invite = new URLSearchParams({ host: origin.origin });
    if (access) invite.set('access', access);
    button.href = 'clipy://workspace?' + invite.toString();
    button.hidden = false;
    note.hidden = false;
  } else message.textContent = 'This invite is incomplete. Ask the computer hosting the workspace to create a new one in Linked devices.';
}
