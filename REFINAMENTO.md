# Refinamento profissional do Traço Studio

## Auditoria inicial

A referência é o commit `10f1f91`. O site é distribuído diretamente de `dist/`. Não há dependências npm de produção, transpilação ou comando de build. HTML estático e rotas por hash compartilham a interface. O Canvas gera a demonstração, os documentos, as miniaturas de papel e as páginas exportadas. O Web Worker de OCR carrega o runtime ONNX e os modelos de reconhecimento sob demanda e processa a foto no navegador.

| Área | Estado auditado e risco principal |
| --- | --- |
| Landing e navegação | Demonstração editável, temas, menu móvel e atalhos de teclado. O fluxo Novo projeto desviava para a captura no primeiro acesso. Modelos e digitalização repetiam o mesmo desvio. |
| Editor | Autosave, versões, ajustes de papel e escrita, imagens, fórmulas e exportação. O renderer e a interface repetiam o bloqueio por quantidade de glifos. A demonstração ainda rasterizava cada letra por um caminho paralelo. |
| Caligrafia | Assistente de cinco etapas, correção de perspectiva, reconhecimento, revisão manual, variantes e biblioteca local. A qualidade de leitura varia conforme iluminação, foco e estilo. |
| Projetos e cadernos | Projetos, figuras, histórico de versões e cadernos persistem no IndexedDB. Os cadernos já têm capas, divisórias, reordenação e exportação. A lista de projetos precisa de organização e miniaturas. |
| Preferências e backup | Fontes, modelos e preferências no localStorage. Há exportação e restauração JSON e estimativa de armazenamento no navegador. A exclusão dos dados do site remove as cópias locais. |
| PWA e entrega | Manifesto, service worker com cache do aplicativo, metadados e página de privacidade. O OCR exige conexão para o carregamento do modelo. |
| Manutenção | Os módulos de exportação, cadernos, matemática e backup já são separados. O arquivo principal ainda combina captura, composição, armazenamento de fontes e eventos da interface. |

Os 11 roteiros existentes passaram no Chromium antes das alterações, incluindo as 12 verificações Axe. A dependência de teste Axe foi instalada em diretório temporário para executar sua suíte. Os scripts de produção passaram na verificação de sintaxe. Essa base cobre fluxos operacionais, mas não verificava a entrada no editor com uma sessão sem glifos.

## Fase 1

- O editor usa Caveat quando o projeto não tem amostras. Documentos com caligrafia própria continuam usando os glifos existentes e a mesma fonte de apoio para lacunas.
- Caveat acompanha a aplicação em WOFF2, incluindo o subconjunto latino usado para português e o [texto da licença SIL OFL 1.1](dist/caveat-OFL.txt). A fonte é armazenada no cache da PWA.
- Documentos de exemplo persistem com uma lista vazia de amostras, já aceita pelo armazenamento. A renderização reconhece o mesmo estado ao abrir projetos, folhas do histórico e páginas de caderno. Nenhuma migração de dados é necessária.
- O Canvas da demonstração usa a mesma fonte e o mesmo renderizador do editor. Papel, tinta e texto são transferidos ao abrir o editor. A visualização compacta usa a própria dimensão de papel para ampliar a escrita na landing.
- Digitalizar mantém seu painel próprio e envia a revisão ao editor. Aplicar papel e abrir comandos de edição também funciona sem foto.

## Próximos incrementos

1. Fase 2. Padronizar componentes e estados vazios, melhorar a gestão de projetos, revisar a organização do editor e produzir exemplos documentais para a biblioteca.
2. Fase 3. Medir Lighthouse e Web Vitals em condições reproduzíveis, ampliar a validação de acessibilidade com tecnologia assistiva e cobrir navegadores e aparelhos físicos.
3. Fase 4. Construir o Traço Lab sobre a biblioteca atual. Avaliar fontes instaláveis com validação de contornos, métricas e qualidade antes de oferecer exportações.

Esta fase disponibiliza uma caligrafia de exemplo. Uma seleção de estilos adicionais e a medição formal de Web Vitals permanecem pendentes.

## Fase 2 — Dashboard e Meus projetos

O dashboard mantém até três projetos recentes e oferece acesso direto à biblioteca completa. Meus projetos tem busca por título ou conteúdo, com comparação independente de acentos e maiúsculas. É possível ordenar por nome ou última edição e alternar entre grade e lista.

A grade mostra um recorte do manuscrito produzido pelo Canvas, com os ajustes de papel e as amostras disponíveis. As miniaturas são calculadas quando ficam próximas da área visível. Elas usam até 280 caracteres da primeira parte do texto. Imagens anexadas e páginas posteriores não aparecem na miniatura. A lista carrega apenas os metadados visuais. O formato dos projetos armazenados permanece o mesmo.

Projetos podem ser renomeados ou duplicados na biblioteca. As alterações leem e gravam o registro na mesma transação do IndexedDB. A duplicação preserva texto, configurações, amostras e imagens, com um identificador novo e seu próprio histórico a partir da cópia. Renomear preserva os vínculos com cadernos.

Em Gerenciar, cada projeto pode receber uma pasta, etiquetas e uma marca de favorito. A biblioteca filtra por pasta e favorito e inclui as etiquetas nos resultados de busca. As pastas são nomes atribuídos aos projetos, sem hierarquia. Esses metadados são opcionais nos registros antigos, persistem durante o salvamento automático e acompanham o backup.

A lixeira oculta projetos da biblioteca e dos recentes por meio de uma data gravada no registro. Restaurar usa o mesmo identificador e recupera os vínculos com cadernos. Páginas vinculadas continuam no caderno e nas exportações, mas ficam sinalizadas e indisponíveis para edição enquanto estiverem na lixeira. O backup guarda esse estado. A lixeira não expira automaticamente.

A biblioteca agora oferece categorias por finalidade, incluindo anotações, planejamento, matemática e cartas e relatórios. O Canvas produz os exemplos dos cartões e da prévia ampliada. Usar modelo preserva o conteúdo atual. Novo documento de exemplo abre um projeto independente com o texto demonstrado e os ajustes do papel, após guardar o projeto anterior.

O editor finaliza o acabamento desta fase. Em telas a partir de 1.280 px, a barra superior reúne nome, salvamento, edição, importação, imagem e exportação. Texto, prévia e propriedades ficam lado a lado, com a maior coluna reservada à prévia. As telas menores continuam com os modos Escrever, Personalizar e Visualizar, usando os mesmos controles. A impressão exibe o documento, e o salvamento trata falhas de escrita do IndexedDB sem substituir o conteúdo em edição.

O alinhamento de parágrafos permanece pendente. O menu de propriedades reaproveita os controles existentes de escrita, tinta, papel, orientação e margens. A aplicação continua distribuída diretamente de dist/.

## Fase 3 — Qualidade e confiabilidade

A página inicial usa o Inter em WOFF2 local, com licença SIL OFL 1.1. O cache da PWA inclui a fonte. As miniaturas da biblioteca são desenhadas quando se aproximam da área visível, e a demonstração reserva seu espaço antes de desenhar. A abertura inicial da landing não desenha os cartões de modelos do Studio.

O atalho da central de comandos é informado ao leitor de tela por `aria-keyshortcuts`. O indicador visual do atalho fica ao lado do botão, de modo que o rótulo falado corresponda ao texto do controle.

### Medição de laboratório

O Lighthouse 13.9.1 executou medições em Chromium headless, com perfil móvel e limitação simulada padrão. Servidores HTTP locais entregaram os builds estáticos. A referência foi o commit `d51a58c`. Os números representam a navegação para a landing em laboratório.

| Métrica | Referência | Fase 3 |
| --- | ---: | ---: |
| Desempenho Lighthouse | 93/100 | 97–100/100 |
| Largest Contentful Paint | 2,62 s | 1,51–1,52 s |
| Cumulative Layout Shift | 0,00013 | 0–0,00013 |
| Total Blocking Time | 0 ms | 0–180 ms |

O INP de campo requer uso real e permanece sem medição. Os resultados sobre o domínio de produção dependem da hospedagem e das condições de acesso.

### Validação

Os testes Axe incluem a central de comandos, a lixeira e o editor em três colunas, com as regras WCAG 2.2 AA disponíveis na ferramenta. A suíte de Studio verifica que abrir a landing não desenha as miniaturas da biblioteca. As verificações automatizadas não substituem leitores de tela em aparelhos físicos.

Os 11 roteiros passaram em Chromium, incluindo 15 auditorias Axe. O roteiro de falhas de armazenamento, recuperação, exportação e CSP passou em WebKit. O Firefox headless falhou ao iniciar no ambiente Cloud, com erro de compositor. A execução em Firefox e leitores de tela e câmeras em aparelhos físicos permanecem pendentes.

## Acabamento da página inicial e do editor

A demonstração ganhou uma composição mais baixa e a ação Experimentar agora recebeu destaque. As amostras de papel na página inicial são geradas pelo Canvas e levam ao editor com o formato escolhido.

A partir de 1.280 px, a navegação começa como uma faixa de ícones e pode ser expandida pelo botão de menu. A barra de edição fica fixa no topo enquanto se trabalha. Escrita, prévia e propriedades têm rolagem própria. A largura de escrita e propriedades pode ser ajustada no painel. O seletor de caligrafia usa a biblioteca local e a mesma lógica de carregamento do assistente. As opções avançadas de exportação usam um único controle, reposicionado de acordo com a largura da tela.

Em Meus projetos, as miniaturas usam proporção 16:9 e as ações ficam no botão de três pontos. Ícones com nomes acessíveis alternam a grade e a lista. Nova pasta cria um agrupamento mesmo quando ele ainda não tem documentos. O catálogo de pastas vazias fica no navegador e acompanha o backup, enquanto o vínculo de cada documento continua associado ao registro do projeto.
