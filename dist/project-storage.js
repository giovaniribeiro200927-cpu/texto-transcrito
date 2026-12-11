async function studioTransaction(storeNames, mode, action) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open('traco-projects', 2);
    let blocked = false;
    open.onupgradeneeded = () => {
      const database = open.result;
      for (const name of ['projects', 'notebooks']) {
        if (!database.objectStoreNames.contains(name)) database.createObjectStore(name, {keyPath: 'id'});
      }
    };
    open.onsuccess = () => {
      if (blocked) open.result.close();
      else resolve(open.result);
    };
    open.onerror = () => reject(open.error);
    open.onblocked = () => {
      blocked = true;
      reject(new Error('O armazenamento está aberto em outra aba.'));
    };
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(storeNames, mode);
      transaction.onabort = transaction.onerror = () => reject(transaction.error);
      try {
        const stores = Object.fromEntries(storeNames.map(name => [name, transaction.objectStore(name)]));
        const requests = action(stores);
        transaction.oncomplete = () => resolve(Array.isArray(requests)
          ? requests.map(request => request.result) : requests?.result);
      } catch (error) {
        transaction.abort();
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}
