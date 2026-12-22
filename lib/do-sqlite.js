'use strict';
/**
 * Camada de compatibilidade síncrona sobre a SQL API do Durable Object.
 * Expõe a mesma interface usada pelo app (DatabaseSync do node:sqlite):
 *   db.prepare(sql).get/all/run(...params)
 *   db.exec(sql)
 *   db.transaction(fn)
 *   db.close()
 */

function normalizeParam(value) {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return value;
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return false;
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return false;
  return true;
}

/** Traduz parâmetros nomeados (`:uid`, `$x`, `@x`) para posicionais `?`. */
function bindArgs(sql, params) {
  if (params.length === 1 && isPlainObject(params[0]) && /[:@$][A-Za-z_]/.test(sql)) {
    const obj = params[0];
    const values = [];
    const translated = sql.replace(/([:@$])([A-Za-z_][A-Za-z0-9_]*)/g, (_match, _prefix, name) => {
      values.push(normalizeParam(obj[name]));
      return '?';
    });
    return { sql: translated, params: values };
  }
  return { sql, params: params.map(normalizeParam) };
}

function createDoSqlite(sql, storage) {
  if (!sql || typeof sql.exec !== 'function') throw new Error('SQL storage indisponível no Durable Object.');

  let txDepth = 0;

  function execWithBindings(query, args) {
    return args.length ? sql.exec(query, ...args) : sql.exec(query);
  }

  function prepare(query) {
    const text = String(query);
    return {
      get(...params) {
        const bound = bindArgs(text, params);
        const rows = execWithBindings(bound.sql, bound.params).toArray();
        return rows.length ? rows[0] : undefined;
      },
      all(...params) {
        const bound = bindArgs(text, params);
        return execWithBindings(bound.sql, bound.params).toArray();
      },
      run(...params) {
        const bound = bindArgs(text, params);
        const cursor = execWithBindings(bound.sql, bound.params);
        const changes = Number(cursor && cursor.rowsWritten != null ? cursor.rowsWritten : 0);
        let lastInsertRowid = 0;
        try {
          const row = sql.exec('SELECT last_insert_rowid() AS id').toArray()[0];
          lastInsertRowid = row ? Number(row.id) : 0;
        } catch { /* ignore */ }
        return { changes, lastInsertRowid };
      },
    };
  }

  function exec(query) {
    sql.exec(String(query));
  }

  function transaction(fn) {
    if (txDepth > 0) return fn();
    if (!storage || typeof storage.transactionSync !== 'function') {
      throw new Error('storage.transactionSync indisponível no Durable Object.');
    }
    txDepth += 1;
    let result;
    let failure = null;
    try {
      storage.transactionSync(() => {
        result = fn();
      });
    } catch (error) {
      failure = error;
    } finally {
      txDepth -= 1;
    }
    if (failure) throw failure;
    return result;
  }

  function close() { /* conexão gerenciada pelo Durable Object */ }

  return { prepare, exec, transaction, close };
}

module.exports = { createDoSqlite };
