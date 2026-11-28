# Sincronizar um workspace da Clipy entre dois PCs

1. No portátil, abra **Settings → Linked devices → Synced workspace → Create synced workspace**. Use o OneDrive sugerido ou escolha uma pasta sincronizada nos dois PCs. A Clipy inclui automaticamente as pastas dos agentes e da equipa. Se houver turnos em curso, a criação fica em espera e arranca quando terminarem. **Show active work** abre a lista de turnos.
2. Clique em **Copy workspace key** e guarde a chave num sítio privado. Abra o workspace sincronizado no portátil para continuar a trabalhar na cópia preparada pela Clipy. A pasta de origem pode continuar a ser usada no workspace local.
3. No PC fixo, aguarde até a nova pasta .clipy aparecer no Explorador. Na Clipy, escolha **Join synced workspace** e cole a chave. A Clipy procura a pasta no OneDrive. Se estiver noutro local, use **Choose folder**. Abra o workspace sincronizado.
4. Ao mudar de computador, termine os turnos e clique em **Sync now**. Aguarde que o serviço de ficheiros termine o envio antes de desligar esse PC. A Clipy também guarda versões quando os agentes terminam, a intervalos regulares e ao sair. No outro PC, a app procura a versão mais recente ao abrir.

A Clipy guarda os agentes, o mapa, as conversas, as definições do workspace e as pastas de trabalho em versões encriptadas. Cada PC materializa os ficheiros numa pasta própria. Ao retomar uma conversa noutro PC, o agente recebe o histórico recente numa sessão nova da sua ferramenta. O histórico completo continua visível na Clipy. Os agentes usam as instalações e sessões iniciadas nesse PC e a ligação à Internet que a ferramenta requer.

As chaves de API da Clipy, ligações a dispositivos, conectores locais, perfis do Browser e ficheiros de credenciais reconhecidos ficam em cada dispositivo. Pastas de dependências e caches, como node_modules, são instaladas localmente. A Clipy guarda o conteúdo do projeto e os dados Git portáveis. Configure remotos e credenciais Git em cada máquina, se necessário. Para guardar novos projetos no mesmo workspace, use pastas dentro do workspace sincronizado. A Clipy assinala pastas indisponíveis e pastas do sistema durante a criação.

Se os dois PCs trabalharem antes de receber a mesma versão, a Clipy bloqueia a atualização automática e conserva as cópias. **Resolve sync conflict** permite continuar a partir da cópia do PC atual. As versões encriptadas anteriores e as cópias locais de recuperação permanecem disponíveis.

[Como sincronizar pastas no OneDrive](https://support.microsoft.com/en-us/onedrive/sync-your-computer-s-files-and-folders-with-onedrive)
