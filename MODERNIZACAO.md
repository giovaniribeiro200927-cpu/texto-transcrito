# Modernização do Traço Studio

## Estado inicial

A revisão partiu da versão `cf2d5a602cc87dd870fc6fbf604f89843888b7f5`. O repositório distribui cinco arquivos em `dist/`. HTML e CSS estruturam a interface, JavaScript controla o fluxo, Canvas produz as páginas, e um Web Worker carrega o ONNX Runtime Web e os modelos PaddleOCR Latin sob demanda. A publicação atual serve os arquivos estáticos. O repositório não traz manifesto npm, processo de compilação ou suíte automatizada.

| Área | Diagnóstico |
| --- | --- |
| Caligrafia | A foto é processada no aparelho. Há leitura com rotações e correções de contraste, folhas de calibração alfabética e matemática, seleção de amostras e recorte manual. O reconhecimento pode errar palavras ou oferecer poucos glifos em cursiva e imagens de baixa qualidade. |
| Documento | Até 30.000 caracteres, modelos de papel, ajuste de tinta e espaçamento, fonte de apoio, prévia paginada, PNG da primeira página e PDF pela impressão do navegador. A renderização cria canvases de todas as páginas e pode aumentar consumo de memória em documentos longos. |
| Navegação | O lobby, a busca, as preferências e o histórico dividiam a entrada. Editor e prévia apareciam após ativar uma caligrafia. Em telas pequenas, cabeçalho e galeria usavam múltiplas linhas ou rolagem interna. |
| Dados | A biblioteca, os padrões e o histórico de fontes ficam no localStorage. O IndexedDB guarda até dez folhas exportadas. A versão inicial não persistia cada documento editado. Limpar os dados do site ou trocar de origem torna esses dados indisponíveis. |
| Segurança e dependências | A revisão do código-fonte não encontrou credenciais privadas. As amostras e documentos não são enviados ao serviço de OCR. Fonts, runtime e pesos dependem de origens externas. O repositório não define cabeçalhos de segurança. A política CSP e o fornecimento dos modelos exigem validação no host antes de uma publicação. |
| Manutenção | O app concentra navegação, captura, armazenamento e renderização em um arquivo e repete parte da criação de canvases e da lógica de restauração. Separar por responsabilidade reduz o risco de regressão sem trocar o formato dos dados. |

### Verificação antes da primeira alteração

- Sintaxe verificada nos três scripts existentes com `node --check`.
- Galeria, filtros, navegação móvel, preferências e reabertura do histórico verificadas pelos roteiros de navegador disponíveis no ambiente.
- O roteiro antigo de reescrita venceu o tempo de espera procurando um link chamado “Substituir texto”. Na versão de referência o link chama “Reescrever uma folha”. O servidor de teste também retornou 404 para o favicon ausente.

## Fase 1

A página pública usa hashes para suas seções e o Studio usa rotas próprias no mesmo arquivo estático. `#step1`, `#step2` e `#documento` permanecem disponíveis. `studio.css` define tokens de interface e temas. `studio.js` concentra a navegação, a demonstração e o painel de trabalho. A demonstração passa amostras tipográficas próprias ao renderizador Canvas e não altera o documento real.

O salvamento básico de projetos foi antecipado para alimentar o dashboard. O banco independente `traco-projects` v1 guarda nome, texto, parâmetros de layout e amostras. As chaves preexistentes e o banco de histórico mantêm os formatos e nomes originais. O fluxo de digitalização permite enviar e revisar uma imagem antes de ativar uma fonte. O editor manuscrito mantém a ativação da fonte como requisito.

### Desenvolvimento local

Sirva `dist/` com um servidor HTTP estático. A captura de fotos, o IndexedDB e a exportação devem ser validados no navegador. Os scripts podem ser verificados com `node --check`. Não há etapa de build entre os arquivos de distribuição e o servidor.

### Ordem das próximas entregas

1. Completar o assistente de captura e revisão, com rotação e recorte orientados, indicadores e administração de fontes. Ampliar as opções do editor e o gerenciamento de documentos.
2. Implementar cadernos com páginas persistidas, variantes de caligrafia reproduzíveis e fórmulas que usem o mesmo fluxo de prévia e exportação. A navegação atual de cadernos mostra os modelos de papel disponíveis.
3. Validar PDF e exportações vetoriais com amostras reais. Avaliar fontes instaláveis somente após validar vetorização, métricas e qualidade.
4. Acrescentar backup, recuperação, políticas de atualização, SEO e PWA. Testar cache e offline com e sem os modelos de OCR já carregados. Rever dependências, a CSP no host e navegadores fora do Chromium antes de publicar.

### Incremento da Fase 2 já disponível

A captura aceita o seletor de arquivos, o botão de câmera traseira nos navegadores que oferecem esse recurso e arrastar uma imagem. A validação mantém os limites de resolução do fluxo anterior e acrescenta avisos de baixa resolução, iluminação insuficiente e pouco contraste. Os avisos orientam o usuário e permitem continuar. O assistente completo de cinco etapas, PDF de calibração e edição avançada de glifos continuam na próxima entrega.

### Testes desta entrega

`tests/studio-smoke.cjs` usa Playwright e Chromium já instalados no ambiente de teste. Execute `node tests/studio-smoke.cjs`. Defina `TRACO_CHROMIUM` se precisar usar um executável Chromium específico. O teste cobre a página inicial, demonstração, temas, navegação, Captura, IndexedDB de projetos, fontes, histórico, PNG, geração de PDF pelo Chromium e estilos de impressão e larguras entre 320 e 2.560 pixels. A captura pela câmera física deve ser validada em um aparelho móvel.

O teste separado de reescrita processou uma imagem em inglês com o OCR carregado no navegador e verificou revisão, reaplicação e exportação em PNG. A qualidade de leitura de manuscritos pessoais em português continua dependente do modelo e da qualidade da foto.

## Fase 2 — Assistente e editor

A criação de caligrafias usa cinco etapas, com retorno às etapas anteriores enquanto a página está aberta. A preparação oferece a mesma grade em PNG e no diálogo de impressão ou PDF. A captura mantém os avisos de qualidade. O processamento oferece rotação de 90°, OCR local ou correção de perspectiva a partir de quatro pontos marcados manualmente. Ambas as formas de extração passam pela revisão antes de ativar as amostras.

A revisão permite corrigir o caractere associado, refazer recortes de manuscritos, ajustar largura e posição na linha, selecionar amostras e testar uma frase com indicação dos caracteres faltantes. A biblioteca permite carregar, renomear, duplicar, atualizar e excluir fontes salvas. A atualização e a exclusão pedem confirmação. Projetos e folhas de histórico guardam suas próprias amostras.

O editor agora conta palavras, importa TXT em UTF-8 e oferece desfazer e refazer para o conteúdo textual, inclusive após importar ou aplicar um texto reconhecido. O histórico da sessão tem até 60 estados e é reiniciado quando se troca de projeto. Em telas pequenas, Escrever, Personalizar e Visualizar têm rotas próprias. A impressão continua usando o mesmo Canvas exibido na prévia.

A detecção automática de cantos, o recorte da página inteira, a edição com imagens e elementos, o histórico persistente de versões, a biblioteca de modelos personalizados e as variantes naturais de caligrafia são etapas futuras. A câmera física e navegadores além do Chromium ainda precisam de validação.

### Detecção da grade, paginação e versões

O assistente localiza os quatro selos roxos das folhas oficiais em uma imagem reduzida. Compara os números dos selos para identificar a orientação e só sugere cantos quando a projeção também coincide com a grade. A conferência do usuário continua antes da extração. Para folhas em preto e branco ou com selos cobertos, o caminho disponível é a marcação manual.

O editor permite margens de 10, 15, 20 ou 25 mm ou as margens do modelo, orientação retrato ou paisagem e três espaçamentos entre palavras. O símbolo ↡ representa uma quebra explícita no texto. Selecione uma página para exportar seu PNG. A impressão inclui todas as páginas. O limite de prévia é de 60 páginas por projeto. Acima do limite, a exportação fica desabilitada para evitar salvar um documento incompleto. Documentos longos usam resolução reduzida para poupar memória.

Cada projeto pode guardar até dez versões locais. Guardar uma versão cria uma cópia de texto, configurações e amostras. Restaurar uma versão guarda o estado imediatamente anterior no histórico. Os dados existentes continuam legíveis e passam a ter histórico quando o usuário guarda a primeira versão.

Os testes de integração incluem uma folha de calibração gerada pelo Studio, sua rotação, uma imagem sem grade, exportação de PNG da segunda página, persistência de orientação e margem e restauração de versões. A detecção ainda precisa de mais validação com fotos reais de folhas amassadas, parcialmente cortadas ou com iluminação irregular.

### Biblioteca de papel

Os cartões da biblioteca exibem miniaturas geradas pelo mesmo Canvas do editor, além de descrição, favoritos e prévia ampliada. Há presets de relatório, grade milimetrada e planejamento em paisagem. Os modelos personalizados combinam os tamanhos disponíveis com tipo, orientação, margens, cor do papel, cor da pauta e espaçamento das linhas ou da grade. Ao aplicar um modelo, o editor copia suas configurações. Editar ou excluir o modelo depois preserva os documentos que já o usaram.

Favoritos e modelos próprios ficam em `traco.paper-library.v1`. O formato JSON v1 da biblioteca permite importar e exportar configurações de papel entre navegadores. O arquivo transporta apenas nome e ajustes de papel, sem texto, imagens ou caligrafias. A importação valida o formato, o tamanho do arquivo e os valores das configurações. Papéis baseados em imagens ou PDF seguem no plano para outra entrega.

O teste de integração cobre favoritos após recarregar, criação e edição com prévia, aplicação ao editor, exportação, reimportação, rejeição de configuração inválida e exclusão com confirmação. A biblioteca usa os formatos de página que o editor já oferece.

## Cadernos digitais

A rota `#cadernos` oferece biblioteca com título, categoria e quatro capas. Dentro de um caderno, divisórias agrupam páginas. Páginas podem ser criadas no editor, adicionadas de Meus projetos, reordenadas, movidas entre divisórias e marcadas como favoritas. A busca usa títulos, categorias, divisórias e conteúdo dos documentos no navegador.

O IndexedDB `traco-projects` passa para a versão 2 e recebe uma coleção de cadernos. Os registros anteriores de projetos continuam na coleção original. Uma página referencia um documento do editor, que mantém texto, amostras e histórico próprios. Duplicar um caderno copia seus documentos em uma transação única. Remover páginas ou excluir o caderno preserva os documentos correspondentes em Meus projetos.

A exportação completa usa o renderizador do editor para imprimir as folhas na ordem das divisórias, com o tamanho e a orientação de cada projeto. A capa organiza a biblioteca. A exportação de um caderno inclui até 60 folhas de conteúdo. Para exportar uma só página ou documento, abra-o no editor e use os controles de PNG ou PDF.

`tests/notebooks-smoke.cjs` verifica a abertura de projetos da versão 1 do armazenamento, categorias, capas, divisórias, ordem, favoritos, busca, persistência, duplicação independente, exclusão com preservação de documentos e PDF multipágina. Execute com Playwright instalado e `TRACO_CHROMIUM` apontando para Chromium, se necessário.

## Caligrafia dinâmica

A revisão aceita até quatro amostras por caractere. O OCR sugere recortes adicionais quando há ocorrências legíveis e deixa as alternativas desmarcadas para revisão. O recorte manual permite registrar ocorrências diferentes da mesma letra. Ao manter uma fonte ativa, é possível acrescentar alternativas a caracteres que já têm amostra. A prévia da fonte permite promover uma alternativa a amostra principal ou remover um recorte redundante.

O modo Uniforme usa a amostra principal. O modo Natural alterna as amostras disponíveis e varia discretamente inclinação, altura na linha, tamanho, espaçamento e intensidade. O modo Personalizado permite ajustar essas opções separadamente. Letras sem amostra continuam com a fonte de apoio. A alternância e os ajustes dependem do texto, da ordem das amostras e das configurações do documento. O mesmo estado é reproduzível ao reabrir ou exportar, sem sorteio a cada renderização.

As alternativas são um campo opcional nas amostras salvas. Fontes e projetos antigos continuam legíveis, com o modo Uniforme por padrão. Projetos, versões, histórico e cadernos preservam as amostras associadas. A caligrafia dinâmica não liga traços entre letras. O OCR pode oferecer poucas alternativas quando as letras estão unidas ou com baixa nitidez.

O teste `tests/variations-smoke.cjs` cria dois recortes para a mesma letra, verifica os modos e a promoção da amostra principal, reabre o projeto e compara o PNG com a prévia.

## Editor matemático e científico

Na aba Escrever, o painel Matemática e ciências insere blocos com frações, raízes quadradas e de índice indicado, potências, índices inferiores, equações, fórmulas químicas, símbolos gregos e tabelas ou matrizes de até 5 × 5. O painel tem campos para os termos e uma prévia da expressão. A ferramenta usa tipografia matemática no Canvas e mantém a caligrafia selecionada no restante do documento.

Um bloco ocupa uma linha própria no texto e usa delimitadores `\[...\]`. O conteúdo admite comandos como `\frac{a}{b}`, `\root{3}{x}`, `x^{2}` e `H_{2}O`. O modo matemático é persistido com o projeto e começa desativado em documentos antigos. Blocos inválidos aparecem como texto com aviso. Expressões extensas podem ser reduzidas para caber na largura do papel.

A prévia, o PNG, a impressão do PDF e a exportação de cadernos passam pelo mesmo renderizador. O parser local implementa um subconjunto de comandos matemáticos sem dependências de rede. A inserção direta de fórmulas em linha e diagramas continuam no plano. O editor compõe a notação. A resolução de equações e o balanceamento químico não fazem parte da ferramenta.

O teste `tests/math-smoke.cjs` verifica a inserção, a recuperação de blocos inválidos, o salvamento do projeto, a visualização em tela pequena e as exportações.

## Exportação de documentos

Na prévia, **Mais opções de exportação** permite escolher PNG, JPEG ou PDF, nome do arquivo, páginas, resolução de 96, 150 ou 300 dpi, tamanho do papel e orientação. Para JPEG, há três níveis de qualidade. Para PNG, o fundo pode ser transparente e a pauta é preservada. Duas ou mais imagens são reunidas em ZIP na ordem do documento. O PDF abre no diálogo de impressão do navegador e usa as dimensões físicas do papel escolhido.

A exportação repagina o texto quando o formato do papel muda e reutiliza o motor da prévia. As alterações feitas no diálogo valem apenas para o arquivo. As imagens registram a densidade escolhida no PNG e nos JPEG com cabeçalho JFIF. O processamento é local e limita a soma das páginas selecionadas a 50 milhões de pixels por exportação. Em caso de limite, o usuário pode selecionar menos páginas ou uma resolução menor. O histórico guarda a folha com os ajustes usados.

Os arquivos PNG e JPEG são rasterizados. O PDF de impressão incorpora as páginas renderizadas. SVG e fontes instaláveis continuam no plano e requerem uma etapa própria de vetorização. O teste `tests/export-smoke.cjs` cobre intervalos válidos e inválidos, PNG transparente, dimensões e densidade, JPEG, ZIP e PDF com seleção de páginas.

## Backup e recuperação

Em **Configurações → Backup e recuperação**, é possível baixar e restaurar um arquivo JSON v1 de até 32 MB. Ele inclui projetos e versões, cadernos com relações entre páginas, fontes e alternativas, modelos de papel, favoritos de papel e preferências. O catálogo de exportações recentes fica fora deste formato. A operação é local, e o arquivo contém dados pessoais em texto e imagens PNG. Guarde-o em um local privado.

A importação valida a estrutura e as referências entre registros, verifica os recortes e mostra os totais antes de gravar. Registros idênticos são reaproveitados. Um conflito de projeto ou caderno recebe um novo identificador para manter o registro local e preservar as ligações do backup. Fontes e modelos de mesmo nome recebem nomes distintos quando o conteúdo é diferente. Preferências locais têm prioridade. As gravações de cadernos e projetos usam uma transação IndexedDB, e gravações locais desta operação são revertidas se a restauração falhar.

O teste `tests/backup-smoke.cjs` cobre restauração em uma origem limpa, cancelamento, rejeição de referências quebradas, preservação de conflitos, reimportação e uma falha de cota simulada.

## Instalação e uso offline

O Traço Studio pode ser instalado como aplicativo nos navegadores compatíveis. O manifesto define a entrada no Studio, os ícones de instalação e a cor da janela. Em Configurações, o Studio informa quando a primeira visita conectada preparou os arquivos para uso offline e oferece o botão de instalação quando o navegador disponibiliza a ação.

O Service Worker guarda os arquivos estáticos do app. Projetos, fontes e cadernos continuam nos armazenamentos locais existentes. Documentos, fotos e modelos de reconhecimento ficam fora do cache do Service Worker. Sem conexão, é possível editar, usar as folhas modelo e os recortes manuais, abrir cadernos e exportar arquivos. A leitura automática de fotos depende de conexão nesta versão. Fontes externas da interface podem dar lugar à fonte do sistema.

Uma versão nova fica em espera enquanto o Studio anterior está aberto. O botão **Atualizar agora** solicita o salvamento do projeto antes de recarregar. Ao publicar uma alteração nos arquivos do app, atualize as URLs versionadas na página e na lista do Service Worker, e incremente a versão do cache. Publique todos os arquivos da mesma versão juntos. A instalação exige HTTPS ou localhost.

O teste `tests/offline-smoke.cjs` verifica manifesto, ícones, reabertura sem rede, edição, exportação, recorte manual e atualização sem perda de projeto. A adição à tela inicial em aparelhos físicos ainda precisa de validação.

## Página pública, privacidade e acessibilidade

A página inicial tem URL canônica, imagem Open Graph de 1.200 × 630, cartão de compartilhamento e dados estruturados `WebApplication`. O sitemap lista a página inicial e a política de privacidade. Os hashes do Studio continuam reservados à navegação interna. Os endereços canônicos usam o domínio público `trancrtext.healthlife.app.br`.

A política em `privacidade.html` explica o que é tratado no aparelho, o que é guardado no navegador, as solicitações para carregar fontes e o modelo de OCR e como apagar ou transportar os dados. A página está disponível offline após o cache ser preparado.

Os links de navegação por hash levam o foco ao destino, inclusive quando o menu móvel fecha. As fotos de calibração e recorte podem ser marcadas com teclado. Setas movem um cursor visível, Shift acelera o movimento e Enter ou espaço confirma o ponto. O teste `tests/public-smoke.cjs` verifica metadados, política, navegação e marcação. Isso cobre os fluxos testados no Chromium, e uma auditoria com leitores de tela ainda está pendente.

## Revisão pré-publicação

A revisão adicionou uma política de segurança de conteúdo às páginas estáticas. O documento permite scripts locais, fontes da interface nos domínios previstos e imagens locais ou geradas no navegador. O CSS inline continua permitido para dimensões e impressão geradas pelo aplicativo. O worker de OCR usa os endereços já versionados do runtime e do modelo. A política foi testada com o OCR executando no navegador. Cabeçalhos de hospedagem, incluindo `frame-ancestors`, exigem configuração no servidor e permanecem pendentes de validação no ambiente público.

A captura e a reescrita validam fotos vazias, tipos de arquivo, o limite de 25 MB antes da decodificação e o limite de 60 megapixels após a abertura. A repetição de caracteres com fonte de apoio reutiliza a medida do glifo no mesmo desenho. Em um documento de teste com 4.500 caracteres repetidos, o Canvas fez cinco medições para três páginas. O fluxo de troca de projeto, abertura de histórico e atualização tenta recuperar uma gravação que falhou antes de seguir.

A bateria do Chromium inclui o Studio, cadernos, matemática, fontes dinâmicas, backup, OCR, exportações e offline. O teste `tests/hardening-smoke.cjs` passou no Chromium e no Firefox. No Firefox, execute com `TRACO_FIREFOX=1` e o navegador do Playwright instalado. A revisão cobre a política, os limites de imagem, a renderização e a persistência após falha simulada. Safari, instalação em aparelhos físicos e leitores de tela seguem pendentes.

### Acessibilidade e compatibilidade pré-publicação

A auditoria automatizada com axe-core 4.11.1 verificou 12 telas e estados, incluindo tema escuro, largura de 320 px, edição, diálogos e política de privacidade. A revisão corrigiu os títulos principais das rotas internas e a sequência dos títulos de Configurações e Histórico. URLs internas desconhecidas voltam à página inicial.

A bateria de robustez roda no Chromium, Firefox e WebKit via Playwright. O servidor do teste simula os cabeçalhos recomendados. O WebKit do Playwright no Linux verifica o motor do navegador. A instalação, a câmera e os leitores de tela em aparelhos físicos requerem um teste separado.

As instruções para os cabeçalhos e a verificação de homologação estão em [PUBLICACAO.md](PUBLICACAO.md). Para repetir a auditoria, instale Playwright e axe-core no ambiente de teste e rode `node tests/accessibility-smoke.cjs`. Para verificar outros motores com `tests/hardening-smoke.cjs`, use `TRACO_FIREFOX=1` ou `TRACO_WEBKIT=1` com o navegador correspondente instalado.

### Visualização e expressões na linha

A prévia oferece zoom de 75% a 200% e tela cheia. Navegadores sem a API de tela cheia usam uma visualização ampliada no próprio Studio. Esses controles se aplicam à tela. As dimensões de impressão e exportação continuam definidas pelo documento ou pelo diálogo de exportação.

O painel de matemática pode inserir expressões no meio do texto com delimitadores `\(...\)`. Fórmulas maiores podem ser reduzidas para caber na linha. O diagrama simples de duas etapas usa duas caixas e uma seta, na mesma prévia e nas exportações. Tabelas e diagramas usam uma linha própria.

### Imagens no documento

Em **Escrever → Imagens do documento**, é possível inserir PNG, JPEG ou WebP, selecionar uma imagem, alterar seu nome descritivo, ajustar largura e alinhamento ou remover o elemento. A foto ocupa um bloco e pode ser movida recortando e colando sua marca em outra linha. O projeto guarda até 12 imagens. O processamento local reduz imagens para até 900 pixels no lado maior e limita a entrada a 12 MB.

Projetos, versões, backups, folhas do histórico e exportações de cadernos guardam os dados necessários para reabrir as imagens. A prévia, os PNGs e a impressão usam o mesmo desenho. Em imagens muito grandes, a cópia pode ser convertida em JPEG para reduzir o tamanho do projeto. A seleção é feita pelo painel de imagens e pela marca no texto.
