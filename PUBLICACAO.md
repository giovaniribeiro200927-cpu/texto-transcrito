# Validação antes de publicar

Sirva `dist/` por HTTPS como arquivos estáticos. Valide os itens abaixo em um ambiente de homologação com as mesmas regras de cache e os mesmos cabeçalhos da produção.

## Cabeçalhos HTTP

| Resposta | Cabeçalho | Valor |
| --- | --- | --- |
| Documentos HTML | `Content-Security-Policy` adicional | `frame-ancestors 'self'` |
| Todos os arquivos | `X-Content-Type-Options` | `nosniff` |
| Documentos HTML | `Referrer-Policy` | `strict-origin-when-cross-origin` |
| Documentos HTML | `Permissions-Policy` | `camera=(self), microphone=(), geolocation=()` |
| `service-worker.js` | `Cache-Control` | `no-cache` |
| HTML e manifesto | `Cache-Control` | `no-cache` |

As páginas incluem a política de recursos em uma tag meta. O cabeçalho adicional controla onde os documentos podem ser incorporados. Aplique-o às páginas do domínio público. Se o ambiente de homologação usa um iframe em outro domínio, permita apenas a origem específica desse ambiente enquanto fizer a validação.

Sirva JavaScript como `text/javascript` ou `application/javascript`, CSS como `text/css` e manifesto como `application/manifest+json`. Use o tipo correto também nas respostas paginadas pelo CDN. Os endereços do runtime e do modelo de reconhecimento são definidos em `handwriting-worker.js`. Uma política aplicada à resposta do worker precisa preservar esses downloads, inclusive os redirecionamentos do serviço de modelos. Valide OCR com a configuração real antes de aplicar políticas mais restritivas ao worker.

## Verificação em homologação

1. Confira os cabeçalhos com `curl -I https://SEU-HOST/service-worker.js` e repita para `/`, `/privacidade.html` e `/manifest.webmanifest`.
2. Abra a página em HTTPS, verifique publicação de todos os arquivos, versão do cache e carregamento inicial sem erros. Mantenha uma aba aberta, publique uma segunda versão de teste e confira o aviso de atualização.
3. Crie um projeto, desligue a conexão e reabra o Studio. Edite uma linha e exporte um PNG. Volte à rede e teste o OCR com sua própria amostra.
4. Em um iPhone com Safari, teste Adicionar à Tela de Início, fluxo de câmera e exportação. No Android, repita com Chrome. Valide os fluxos de navegação e calibração com VoiceOver ou TalkBack.
5. Teste backup e recuperação em perfis separados. Guarde uma cópia dos dados de teste antes de limpar o armazenamento do navegador.

A prévia do Cloud é temporária. Os parâmetros do servidor público devem ser confirmados no ambiente de hospedagem.

## Observação do domínio público em 12/12/2026

| Verificação | Resultado |
| --- | --- |
| `https://trancrtext.healthlife.app.br/` | HTTP 200, `text/html`, versão anterior com `app.js?v=17` |
| `http://trancrtext.healthlife.app.br/` | HTTP 200 no ambiente de teste, sem redirecionamento observado para HTTPS |
| Cache da página inicial | `public, max-age=0, must-revalidate` |
| Cabeçalhos da página inicial | CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy` e `Permissions-Policy` ausentes na resposta observada |
| `/privacidade.html`, `/service-worker.js`, `/manifest.webmanifest` e `/sitemap.xml` | HTTP 404 |
| `/robots.txt` | HTTP 200 |

A verificação foi somente leitura. Os caminhos novos e a política de cabeçalhos devem ser conferidos no servidor que receber a versão reformulada. Instalação pela tela inicial, câmera física, VoiceOver e TalkBack precisam de aparelhos reais.

A prévia passou nos perfis emulados de iPhone 13 (WebKit) e Pixel 7 (Chromium). Os testes verificaram o layout, o controle de câmera e a entrada de uma foto simulada.
