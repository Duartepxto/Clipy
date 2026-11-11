// As duas definições gerais que valem a pena ter à mão, dentro do Clipy (o agente
// central): as tuas preferências e as engines/chaves. O resto (aparência, dados,
// telemóvel, ajuda) está na página da roda no canto.
import type { Agent } from '../../../shared/types.ts';
import { Panel } from '../ui/kit.tsx';
import { Chaves, Engines, Geral, Perfil } from './SettingsPage.tsx';

const inner = (c: React.ReactNode) => <Panel icon="sliders" kicker="" title=""><div className="set-content">{c}</div></Panel>;

export const MePanel = (_: { agent: Agent }) => (
  <Panel icon="sliders" kicker="Preferências" title="Sobre ti e como trabalham" tabs={[
    { id: 'me', label: 'Sobre ti', render: () => inner(<Perfil />) },
    { id: 'general', label: 'Comportamento', render: () => inner(<Geral />) },
  ]} />
);
export const KeysPanel = (_: { agent: Agent }) => (
  <Panel icon="key" kicker="Engines e chaves" title="Com que pensam os agentes" tabs={[
    { id: 'engines', label: 'Engines', render: () => inner(<Engines />) },
    { id: 'keys', label: 'Chaves', render: () => inner(<Chaves />) },
  ]} />
);
