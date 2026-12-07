'use strict';
/** Evil Novel — sincronização manual do catálogo via API (uso: npm run sync) */
const discovery = require('./lib/discovery');
const { tailDiscovery } = require('./lib/logger');

discovery.syncAll().then(result => {
  console.log('Resultado:', result.ok ? 'OK' : 'PENDENTE/FALHA', result);
  const recent = tailDiscovery(5);
  if (recent.length) {
    console.log('\nÚltimas entradas do log (data/logs/discovery.log):');
    for (const l of recent) {
      console.log(` [${l.level}] ${l.op}: ${l.message || ''}${l.hint ? ' → ' + l.hint : ''}`);
    }
  }
  process.exitCode = result.ok ? 0 : 1;
}).catch(err => {
  console.error('Erro na sincronização:', err);
  process.exitCode = 1;
});
