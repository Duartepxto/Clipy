// Definições gerais da app: vivem no Clipy, o agente central, como os sistemas
// de qualquer agente (no revólver). A aparência tem a sua própria página.
import { PanelHead } from '../agent/SystemPanels.tsx';
import { Atividade, Chaves, Copias, Engines, Geral, Perfil, Sobre, Telemovel, Uso } from './SettingsPage.tsx';

function Wrap({ icon, title, sub, children }: { icon: Parameters<typeof PanelHead>[0]['icon']; title: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="panel">
      <PanelHead icon={icon} title={title} sub={sub} />
      <div className="sp-body set-content">{children}</div>
    </section>
  );
}

export const MePanel = () => <Wrap icon="users" title="Tu e preferências" sub="o que os agentes sabem de ti e como a app se comporta"><Perfil /><Geral /></Wrap>;
export const KeysPanel = () => <Wrap icon="terminal" title="Engines e chaves" sub="com que pensam os agentes"><Engines /><Chaves /></Wrap>;
export const PhonePanel = () => <Wrap icon="phone" title="Telemóvel" sub="em breve"><Telemovel /></Wrap>;
export const DataPanel = () => <Wrap icon="gauge" title="Dados e registo" sub="uso, atividade e cópias de segurança"><Uso /><Atividade /><Copias /></Wrap>;
export const AboutPanel = () => <Wrap icon="info" title="Ajuda e sobre" sub="tour, atalhos e versão"><Sobre /></Wrap>;
