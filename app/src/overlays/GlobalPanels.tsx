// As duas definições gerais que valem a pena ter à mão, dentro do Clipy (o agente
// central): as tuas preferências e as engines/chaves. O resto (aparência, dados,
// telemóvel, ajuda) está na página da roda no canto.
import { PanelHead } from '../agent/SystemPanels.tsx';
import { Chaves, Engines, Geral, Perfil } from './SettingsPage.tsx';

export const MePanel = () => (
  <section className="panel">
    <PanelHead icon="sliders" title="Preferências" sub="o que os agentes sabem de ti e como trabalham" />
    <div className="sp-body set-content"><Perfil /><Geral /></div>
  </section>
);
export const KeysPanel = () => (
  <section className="panel">
    <PanelHead icon="key" title="Engines e chaves" sub="com que pensam os agentes" />
    <div className="sp-body set-content"><Engines /><Chaves /></div>
  </section>
);
