'use strict';
/** Inicialização segura e idempotente. Não apaga dados existentes. */
const { ensureBaseData } = require('./lib/bootstrap');
const { db } = require('./lib/db');

const result = ensureBaseData();
console.log(`Base pronta: ${result.genres} gêneros.`);
console.log(`Catálogo preservado: ${db.prepare('SELECT COUNT(*) AS count FROM novels').get().count} obras.`);
if (process.env.SEED_DEMO_USERS === 'true') {
  console.log('Contas demo locais: admin@evilnovel.local / admin123 e leitor@evilnovel.local / leitor123');
} else {
  console.log('Contas demo desativadas. Para um admin próprio, defina ADMIN_EMAIL e ADMIN_PASSWORD (mín. 12 caracteres).');
}
console.log('Execute npm run sync para buscar títulos reais no Gutendex/Project Gutenberg.');
