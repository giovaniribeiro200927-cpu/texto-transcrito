(() => {
  const status = byId('offlineStatus');
  const install = byId('installStudio');
  const hint = byId('installHint');
  const update = byId('studioUpdate');
  const updateStatus = byId('studioUpdateStatus');
  const apply = byId('applyStudioUpdate');
  const standalone = matchMedia('(display-mode: standalone)');
  let installation;
  let waiting;
  let dismissed;
  let reloading = false;
  let prepared = false;

  function updateInstallation() {
    const installed = standalone.matches || navigator.standalone === true;
    install.hidden = installed || !installation;
    hint.textContent = installed ? 'Traço Studio aberto como aplicativo.'
      : installation ? 'Instale para abrir o Studio em uma janela própria.'
      : 'Quando disponível, use Instalar aplicativo ou Adicionar à Tela de Início no menu do navegador.';
  }

  function updateConnection() {
    if (!navigator.onLine) {
      status.textContent = prepared ? 'Você está offline. As ferramentas locais estão disponíveis.'
        : 'Você está offline. Conecte-se uma vez para preparar o Studio.';
    } else {
      status.textContent = prepared ? 'Studio pronto para uso offline neste navegador.'
        : 'Preparando o Studio para uso offline…';
    }
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installation = event;
    updateInstallation();
  });
  window.addEventListener('appinstalled', () => {
    installation = undefined;
    install.hidden = true;
    hint.textContent = 'Traço Studio instalado.';
  });
  standalone.addEventListener('change', updateInstallation);
  install.onclick = async () => {
    if (!installation) return;
    const prompt = installation;
    installation = undefined;
    install.hidden = true;
    try {
      await prompt.prompt();
      const result = await prompt.userChoice;
      if (result.outcome !== 'accepted') updateInstallation();
    } catch {
      updateInstallation();
    }
  };

  if (!('serviceWorker' in navigator)) {
    status.textContent = 'O modo offline precisa de HTTPS e de um navegador com suporte a Service Worker.';
    return;
  }

  function showUpdate(worker) {
    if (!worker || !navigator.serviceWorker.controller || worker === dismissed) return;
    waiting = worker;
    apply.disabled = false;
    updateStatus.textContent = 'Uma atualização do Traço Studio está disponível.';
    update.hidden = false;
  }

  byId('dismissStudioUpdate').onclick = () => {
    dismissed = waiting;
    update.hidden = true;
  };

  apply.onclick = async () => {
    if (!waiting || apply.disabled) return;
    apply.disabled = true;
    updateStatus.textContent = 'Salvando o projeto antes de atualizar…';
    try {
      if (!await studioProjects.flushProject()) throw new Error('save');
      reloading = true;
      waiting.postMessage('activate-studio-update');
      updateStatus.textContent = 'Aplicando a atualização…';
    } catch {
      apply.disabled = false;
      updateStatus.textContent = 'Salve seu projeto e tente atualizar novamente.';
    }
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    prepared = Boolean(navigator.serviceWorker.controller);
    if (reloading) location.reload();
    else {
      update.hidden = true;
      waiting = undefined;
      updateConnection();
    }
  });
  window.addEventListener('online', updateConnection);
  window.addEventListener('offline', updateConnection);
  updateInstallation();
  updateConnection();

  navigator.serviceWorker.register('service-worker.js', {updateViaCache: 'none'}).then(registration => {
    showUpdate(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') showUpdate(registration.waiting ?? worker);
        if (worker.state === 'redundant' && !navigator.serviceWorker.controller) {
          status.textContent = 'O Studio não pôde preparar o modo offline. Tente recarregar com conexão.';
        }
      });
    });
    return navigator.serviceWorker.ready;
  }).then(() => {
    prepared = true;
    updateConnection();
  }).catch(() => {
    status.textContent = 'O Studio não pôde preparar o modo offline neste navegador.';
  });
})();
