// As duas definições gerais que valem a pena ter à mão, dentro do Clipy (o agente
// central): as tuas preferências e as engines/chaves. O resto (aparência, dados,
// telemóvel, ajuda) está na página da roda no canto.
import type { Agent } from '../../../shared/types.ts';
import { TabsPanel } from '../agent/SystemPanels.tsx';
import { Chaves, Engines, Geral, Perfil } from './SettingsPage.tsx';

const body = (c: React.ReactNode) => <section className="panel"><div className="sp-body set-content">{c}</div></section>;

export const MePanel = ({ agent }: { agent: Agent }) => (
  <TabsPanel icon="sliders" title="Preferências" sub="o que os agentes sabem de ti e como trabalham" agent={agent} tabs={[
    { id: 'me', label: 'Sobre ti', icon: 'users', render: () => body(<Perfil />) },
    { id: 'general', label: 'Comportamento', icon: 'sliders', render: () => body(<Geral />) },
  ]} />
);
export const KeysPanel = ({ agent }: { agent: Agent }) => (
  <TabsPanel icon="key" title="Engines e chaves" sub="com que pensam os agentes" agent={agent} tabs={[
    { id: 'engines', label: 'Engines', icon: 'sparkle', render: () => body(<Engines />) },
    { id: 'keys', label: 'Chaves', icon: 'key', render: () => body(<Chaves />) },
  ]} />
);
