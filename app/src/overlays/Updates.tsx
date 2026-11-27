import { useState } from 'react';
import { isNewerRelease, latestClipyRelease, type ClipyRelease } from '../../../shared/releases.ts';
import { desktop, openExternal } from '../bridge.ts';
import { Icon } from '../ui/Icon.tsx';
import { Row, Rows, Sec } from '../ui/kit.tsx';

export function Updates({ version }: { version: string }) {
  const [latest, setLatest] = useState<ClipyRelease | null>(null);
  const [ready, setReady] = useState(false);
  const [canInstall, setCanInstall] = useState(false);
  const [busy, setBusy] = useState<'check' | 'download' | 'install' | null>(null);
  const [error, setError] = useState('');
  const available = latest && isNewerRelease(latest.version, version);

  async function run(action: NonNullable<typeof busy>) {
    setBusy(action);
    setError('');
    try {
      if (action === 'check') {
        if (desktop?.checkUpdate) {
          const update = await desktop.checkUpdate();
          setLatest(update.release);
          setCanInstall(update.canInstall);
          setReady(update.ready);
        } else setLatest(await latestClipyRelease());
      } else if (action === 'download' && desktop) {
        await desktop.downloadUpdate();
        setReady(true);
      } else if (action === 'install' && desktop) {
        await desktop.installUpdate();
      }
    } catch (error) {
      if (action === 'install') setReady(false);
      setError((error as Error).message.split(': Error: ').at(-1) || 'Could not complete the update.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Sec label="Versions">
      <Rows>
        <Row label="Installed version" hint={version ? 'Clipy ' + version : 'Reading the installed version…'}>
          <button className="btn sm" disabled={!!busy || !version} onClick={() => void run('check')}>
            <Icon name="retry" size={14} />{busy === 'check' ? 'Checking…' : 'Check for updates'}
          </button>
        </Row>
        {latest && <Row
          label={available ? 'Clipy ' + latest.version + ' is available' : 'You’re up to date'}
          hint={ready && available ? 'Clipy closes when the installer opens.'
            : busy === 'download' ? 'Downloading and verifying the Windows installer…'
            : available ? 'Read what changed in the release notes.' : 'Latest published version ' + latest.version}>
          {available && canInstall && <button className="btn sm primary" disabled={!!busy} onClick={() => void run(ready ? 'install' : 'download')}>
            <Icon name="download" size={14} />{busy === 'download' ? 'Downloading…' : busy === 'install' ? 'Opening…' : ready ? 'Install ' + latest.version : 'Download update'}
          </button>}
          <button className="btn sm ghost" onClick={() => openExternal(latest.page)}>{available && !canInstall ? 'Open downloads' : 'Release notes'}</button>
        </Row>}
      </Rows>
      {error && <p className="kp-note warn" role="alert">{error}</p>}
    </Sec>
  );
}
