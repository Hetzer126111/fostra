/* ═══════════════════════════════════════════════════════════
   FOSTRA DATABASE LAYER
   - Mode 1: Real SQLite 3 Server (`fostra.sqlite` via /api/*)
   - Mode 2: Offline IndexedDB (`fostra_sqlite_db`, multi-table)
   - Fallback: localStorage mirror (always kept synced)
   - Export/Import: Valid SQLite / MySQL-compatible .sql dump
═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var IDB_NAME = 'fostra_sqlite_db_v2';
  var IDB_VERSION = 1;
  var STORES = ['settings', 'users', 'channels', 'messages', 'logs'];

  var mode = 'indexeddb'; // 'sqlite-server' | 'indexeddb' | 'localstorage'
  var dbInfo = { engine: 'Menghubungkan...', file: 'fostra_sqlite_db (Browser)', sqliteVersion: null };
  var idb = null;
  var serverSaveTimer = null;

  /* ── SQL Escaping & Dump Generator (SQLite + MySQL friendly) ── */
  function sqlVal(v) {
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'boolean') return v ? '1' : '0';
    if (typeof v === 'number' && isFinite(v)) return String(v);
    return "'" + String(v).replace(/'/g, "''") + "'";
  }

  function generateSqlDump(state) {
    var lines = [];
    lines.push('-- ============================================================');
    lines.push('-- FOSTRA SOCIAL DATABASE DUMP (SQLite / MySQL Compatible)');
    lines.push('-- Generated: ' + new Date().toISOString());
    lines.push('-- ============================================================');
    lines.push('');
    lines.push('CREATE TABLE IF NOT EXISTS settings (');
    lines.push('  key_name VARCHAR(120) PRIMARY KEY,');
    lines.push('  value_json TEXT');
    lines.push(');');
    lines.push('');
    lines.push('CREATE TABLE IF NOT EXISTS users (');
    lines.push('  id VARCHAR(80) PRIMARY KEY,');
    lines.push('  username VARCHAR(60) UNIQUE NOT NULL,');
    lines.push('  display_name VARCHAR(120) NOT NULL,');
    lines.push('  password_hash VARCHAR(128) NOT NULL,');
    lines.push('  role VARCHAR(32) NOT NULL,');
    lines.push('  badge VARCHAR(32),');
    lines.push('  email VARCHAR(120),');
    lines.push('  phone VARCHAR(40),');
    lines.push('  address TEXT,');
    lines.push('  nickname VARCHAR(60),');
    lines.push('  bio TEXT,');
    lines.push('  color VARCHAR(24),');
    lines.push('  avatar_data TEXT,');
    lines.push('  status VARCHAR(24),');
    lines.push('  banned INTEGER DEFAULT 0,');
    lines.push('  ban_reason TEXT,');
    lines.push('  created_at BIGINT,');
    lines.push('  last_seen BIGINT');
    lines.push(');');
    lines.push('');
    lines.push('CREATE TABLE IF NOT EXISTS channels (');
    lines.push('  id VARCHAR(80) PRIMARY KEY,');
    lines.push('  name VARCHAR(80) NOT NULL,');
    lines.push('  icon VARCHAR(16),');
    lines.push('  description TEXT,');
    lines.push('  read_only INTEGER DEFAULT 0,');
    lines.push('  locked INTEGER DEFAULT 0,');
    lines.push('  sort_order INTEGER DEFAULT 0');
    lines.push(');');
    lines.push('');
    lines.push('CREATE TABLE IF NOT EXISTS messages (');
    lines.push('  id VARCHAR(80) PRIMARY KEY,');
    lines.push('  room_id VARCHAR(120) NOT NULL,');
    lines.push('  user_id VARCHAR(80),');
    lines.push('  text_body TEXT,');
    lines.push('  image_data TEXT,');
    lines.push('  reply_to VARCHAR(80),');
    lines.push('  reactions_json TEXT,');
    lines.push('  pinned INTEGER DEFAULT 0,');
    lines.push('  edited INTEGER DEFAULT 0,');
    lines.push('  is_system INTEGER DEFAULT 0,');
    lines.push('  created_at BIGINT');
    lines.push(');');
    lines.push('');
    lines.push('CREATE TABLE IF NOT EXISTS logs (');
    lines.push('  id VARCHAR(80) PRIMARY KEY,');
    lines.push('  ts BIGINT,');
    lines.push('  type VARCHAR(40),');
    lines.push('  message TEXT');
    lines.push(');');
    lines.push('');

    lines.push('DELETE FROM settings;');
    lines.push('DELETE FROM users;');
    lines.push('DELETE FROM channels;');
    lines.push('DELETE FROM messages;');
    lines.push('DELETE FROM logs;');
    lines.push('');

    var settings = state.settings || {};
    Object.keys(settings).forEach(function (k) {
      lines.push('INSERT INTO settings (key_name, value_json) VALUES (' + sqlVal(k) + ', ' + sqlVal(JSON.stringify(settings[k])) + ');');
    });
    lines.push('');

    (state.users || []).forEach(function (u) {
      lines.push(
        'INSERT INTO users (id, username, display_name, password_hash, role, badge, email, phone, address, nickname, bio, color, avatar_data, status, banned, ban_reason, created_at, last_seen) VALUES (' +
        [u.id, u.username, u.displayName, u.passwordHash, u.role || 'member', u.badge || '', u.email || '', u.phone || '', u.address || '', u.nickname || '', u.bio || '', u.color || '#06b6d4', u.avatar || '', u.status || 'offline', !!u.banned, u.banReason || '', u.createdAt || 0, u.lastSeen || 0].map(sqlVal).join(', ') +
        ');'
      );
    });
    lines.push('');

    (state.channels || []).forEach(function (c, i) {
      lines.push(
        'INSERT INTO channels (id, name, icon, description, read_only, locked, sort_order) VALUES (' +
        [c.id, c.name, c.icon || '#', c.description || '', !!c.readOnly, !!c.locked, i].map(sqlVal).join(', ') +
        ');'
      );
    });
    lines.push('');

    (state.messages || []).forEach(function (m) {
      lines.push(
        'INSERT INTO messages (id, room_id, user_id, text_body, image_data, reply_to, reactions_json, pinned, edited, is_system, created_at) VALUES (' +
        [m.id, m.roomId, m.userId || null, m.text || '', m.image || null, m.replyTo || null, JSON.stringify(m.reactions || {}), !!m.pinned, !!m.edited, !!m.system, m.createdAt || 0].map(sqlVal).join(', ') +
        ');'
      );
    });
    lines.push('');

    (state.logs || []).forEach(function (l) {
      lines.push(
        'INSERT INTO logs (id, ts, type, message) VALUES (' +
        [l.id, l.ts || 0, l.type || 'INFO', l.message || ''].map(sqlVal).join(', ') +
        ');'
      );
    });

    return lines.join('\r\n') + '\r\n';
  }

  /* ── SQL Dump Importer (parses INSERT INTO ... VALUES (...);) ── */
  function parseSqlValues(raw) {
    var out = [];
    var i = 0, len = raw.length;
    while (i < len) {
      while (i < len && (raw[i] === ' ' || raw[i] === '\t' || raw[i] === '\r' || raw[i] === '\n')) i++;
      if (i >= len) break;
      if (raw[i] === "'") {
        i++;
        var s = '';
        while (i < len) {
          if (raw[i] === "'") {
            if (raw[i + 1] === "'") { s += "'"; i += 2; continue; }
            i++; break;
          }
          s += raw[i++];
        }
        out.push(s);
      } else {
        var tok = '';
        while (i < len && raw[i] !== ',') tok += raw[i++];
        tok = tok.trim();
        if (tok.toUpperCase() === 'NULL') out.push(null);
        else if (/^-?\d+(\.\d+)?$/.test(tok)) out.push(Number(tok));
        else out.push(tok);
      }
      while (i < len && raw[i] !== ',') i++;
      if (raw[i] === ',') i++;
    }
    return out;
  }

  function parseSqlDump(sqlText, currentSettings) {
    var parsed = {
      version: 1,
      settings: Object.assign({}, currentSettings || {}),
      users: [],
      channels: [],
      messages: [],
      logs: []
    };
    var re = /INSERT\s+INTO\s+(\w+)\s*\([^)]+\)\s*VALUES\s*\(([\s\S]*?)\)\s*;/gi;
    var match;
    var matchedCount = 0;
    while ((match = re.exec(sqlText)) !== null) {
      var tbl = match[1].toLowerCase();
      var vals = parseSqlValues(match[2]);
      matchedCount++;
      if (tbl === 'settings' && vals.length >= 2) {
        try { parsed.settings[vals[0]] = JSON.parse(vals[1]); }
        catch (e) { parsed.settings[vals[0]] = vals[1]; }
      } else if (tbl === 'users' && vals.length >= 18) {
        parsed.users.push({
          id: vals[0], username: vals[1], displayName: vals[2], passwordHash: vals[3],
          role: vals[4] || 'member', badge: vals[5] || '',
          email: vals[6] || '', phone: vals[7] || '', address: vals[8] || '', nickname: vals[9] || '',
          bio: vals[10] || '', color: vals[11] || '#06b6d4', avatar: vals[12] || '',
          status: vals[13] || 'offline', banned: !!vals[14], banReason: vals[15] || '',
          createdAt: Number(vals[16]) || 0, lastSeen: Number(vals[17]) || 0
        });
      } else if (tbl === 'users' && vals.length >= 17) {
        parsed.users.push({
          id: vals[0], username: vals[1], displayName: vals[2], passwordHash: vals[3],
          role: vals[4] || 'member', badge: vals[5] || '',
          email: vals[6] || '', phone: vals[7] || '', address: vals[8] || '', nickname: vals[9] || '',
          bio: vals[10] || '', color: vals[11] || '#06b6d4',
          status: vals[12] || 'offline', banned: !!vals[13], banReason: vals[14] || '',
          createdAt: Number(vals[15]) || 0, lastSeen: Number(vals[16]) || 0
        });
      } else if (tbl === 'users' && vals.length >= 13) {
        parsed.users.push({
          id: vals[0], username: vals[1], displayName: vals[2], passwordHash: vals[3],
          role: vals[4] || 'member', badge: vals[5] || '',
          email: '', phone: '', address: '', nickname: '',
          bio: vals[6] || '', color: vals[7] || '#06b6d4',
          status: vals[8] || 'offline', banned: !!vals[9], banReason: vals[10] || '',
          createdAt: Number(vals[11]) || 0, lastSeen: Number(vals[12]) || 0
        });
      } else if (tbl === 'channels' && vals.length >= 6) {
        parsed.channels.push({
          id: vals[0], name: vals[1], icon: vals[2] || '#', description: vals[3] || '',
          readOnly: !!vals[4], locked: !!vals[5], sortOrder: Number(vals[6]) || 0
        });
      } else if (tbl === 'messages' && vals.length >= 11) {
        var reacts = {};
        try { reacts = JSON.parse(vals[6] || '{}'); } catch (e) {}
        parsed.messages.push({
          id: vals[0], roomId: vals[1], userId: vals[2], text: vals[3] || '',
          image: vals[4] || null, replyTo: vals[5] || null, reactions: reacts,
          pinned: !!vals[7], edited: !!vals[8], system: !!vals[9], createdAt: Number(vals[10]) || 0
        });
      } else if (tbl === 'logs' && vals.length >= 4) {
        parsed.logs.push({ id: vals[0], ts: Number(vals[1]) || 0, type: vals[2] || 'INFO', message: vals[3] || '' });
      }
    }
    if (matchedCount === 0) throw new Error('Tidak ditemukan perintah INSERT INTO yang valid.');
    parsed.channels.sort(function (a, b) { return (a.sortOrder || 0) - (b.sortOrder || 0); });
    return parsed;
  }

  /* ── Built-in Read-Only SQL Inspector (runs on relational view) ── */
  function runQuery(sql, state) {
    var q = String(sql || '').trim().replace(/;+\s*$/, '');
    var low = q.toLowerCase();

    if (!q) return { columns: ['info'], rows: [['Ketik perintah SQL, mis: SELECT * FROM users']] };

    if (low === 'show tables' || low === '.tables') {
      return {
        columns: ['table_name', 'rows'],
        rows: [
          ['settings', Object.keys(state.settings || {}).length],
          ['users', (state.users || []).length],
          ['channels', (state.channels || []).length],
          ['messages', (state.messages || []).length],
          ['logs', (state.logs || []).length]
        ]
      };
    }

    var mCount = low.match(/^select\s+count\(\s*\*\s*\)\s+from\s+(\w+)$/i);
    if (mCount) {
      var tblRows = getTableRows(mCount[1], state);
      return { columns: ['count(*)'], rows: [[tblRows.length]] };
    }

    var mSel = q.match(/^SELECT\s+(.+?)\s+FROM\s+(\w+)(?:\s+WHERE\s+(.+?))?(?:\s+LIMIT\s+(\d+))?$/i);
    if (!mSel) {
      throw new Error('Gunakan sintaks: SHOW TABLES | SELECT * FROM <tabel> [WHERE kolom = \'nilai\'] [LIMIT n] | SELECT COUNT(*) FROM <tabel>');
    }

    var colsPart = mSel[1].trim();
    var tblName = mSel[2].toLowerCase();
    var wherePart = mSel[3];
    var limitNum = mSel[4] ? Math.max(1, parseInt(mSel[4], 10)) : 50;

    var records = getTableRows(tblName, state);
    if (wherePart) {
      var wm = wherePart.match(/^(\w+)\s*(=|LIKE)\s*'([^']*)'$/i) || wherePart.match(/^(\w+)\s*(=)\s*(\d+)$/i);
      if (wm) {
        var wk = wm[1].toLowerCase();
        var wop = wm[2].toUpperCase();
        var wv = wm[3].toLowerCase();
        records = records.filter(function (r) {
          var rv = String(r[wk] == null ? '' : r[wk]).toLowerCase();
          if (wop === 'LIKE') {
            var needle = wv.replace(/%/g, '');
            return rv.indexOf(needle) !== -1;
          }
          return rv === wv;
        });
      }
    }

    records = records.slice(0, limitNum);
    var allCols = records.length > 0 ? Object.keys(records[0]) : getTableCols(tblName);
    var cols = colsPart === '*' ? allCols : colsPart.split(',').map(function (c) { return c.trim(); });
    return {
      columns: cols,
      rows: records.map(function (r) {
        return cols.map(function (c) {
          var v = r[c];
          if (v === null || v === undefined) return 'NULL';
          var s = String(v);
          return s.length > 90 ? s.slice(0, 87) + '...' : s;
        });
      })
    };
  }

  function getTableCols(name) {
    if (name === 'settings') return ['key_name', 'value_json'];
    if (name === 'users') return ['id', 'username', 'display_name', 'nickname', 'email', 'phone', 'address', 'status', 'banned'];
    if (name === 'channels') return ['id', 'name', 'icon', 'read_only', 'locked'];
    if (name === 'messages') return ['id', 'room_id', 'user_id', 'text_body', 'pinned', 'created_at'];
    if (name === 'logs') return ['id', 'ts', 'type', 'message'];
    throw new Error('Tabel tidak ditemukan: ' + name + ' (tersedia: settings, users, channels, messages, logs)');
  }

  function getTableRows(name, state) {
    if (name === 'settings') {
      return Object.keys(state.settings || {}).map(function (k) {
        return { key_name: k, value_json: k === 'adminPinHash' ? '[PROTECTED_SHA256]' : JSON.stringify(state.settings[k]) };
      });
    }
    if (name === 'users') {
      return (state.users || []).map(function (u) {
        return { id: u.id, username: u.username, display_name: u.displayName, nickname: u.nickname || '', email: u.email || '', phone: u.phone || '', address: u.address || '', status: u.status, banned: u.banned ? 1 : 0 };
      });
    }
    if (name === 'channels') {
      return (state.channels || []).map(function (c, i) {
        return { id: c.id, name: c.name, icon: c.icon, read_only: c.readOnly ? 1 : 0, locked: c.locked ? 1 : 0, sort_order: i };
      });
    }
    if (name === 'messages') {
      return (state.messages || []).map(function (m) {
        return { id: m.id, room_id: m.roomId, user_id: m.userId || 'SYSTEM', text_body: m.text || (m.image ? '[IMAGE]' : ''), pinned: m.pinned ? 1 : 0, created_at: m.createdAt };
      });
    }
    if (name === 'logs') {
      return (state.logs || []).map(function (l) {
        return { id: l.id, ts: l.ts, type: l.type, message: l.message };
      });
    }
    throw new Error('Tabel tidak ditemukan: ' + name);
  }

  /* ── IndexedDB Adapter ────────────────────────────────── */
  function openIdb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      var req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        STORES.forEach(function (st) {
          if (!db.objectStoreNames.contains(st)) {
            db.createObjectStore(st, { keyPath: st === 'settings' ? 'key' : 'id' });
          }
        });
      };
      req.onsuccess = function (ev) { resolve(ev.target.result); };
      req.onerror = function (ev) { reject(ev.target.error || new Error('IDB error')); };
    });
  }

  function writeIdb(state) {
    if (!idb) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      try {
        var tx = idb.transaction(STORES, 'readwrite');
        // Clear & rewrite normalized tables
        STORES.forEach(function (s) { tx.objectStore(s).clear(); });

        var sStore = tx.objectStore('settings');
        Object.keys(state.settings || {}).forEach(function (k) {
          sStore.put({ key: k, value: state.settings[k] });
        });
        var uStore = tx.objectStore('users');
        (state.users || []).forEach(function (u) { uStore.put(u); });
        var cStore = tx.objectStore('channels');
        (state.channels || []).forEach(function (c, i) {
          cStore.put(Object.assign({}, c, { sortOrder: i }));
        });
        var mStore = tx.objectStore('messages');
        (state.messages || []).forEach(function (m) { mStore.put(m); });
        var lStore = tx.objectStore('logs');
        (state.logs || []).forEach(function (l) { lStore.put(l); });

        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (e) { reject(e.target.error); };
      } catch (err) {
        reject(err);
      }
    });
  }

  function readAllFromStore(db, name) {
    return new Promise(function (resolve) {
      try {
        var tx = db.transaction(name, 'readonly');
        var req = tx.objectStore(name).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { resolve([]); };
      } catch (e) { resolve([]); }
    });
  }

  function readIdb() {
    if (!idb) return Promise.resolve(null);
    return Promise.all(STORES.map(function (n) { return readAllFromStore(idb, n); })).then(function (res) {
      var sArr = res[0], users = res[1], channels = res[2], messages = res[3], logs = res[4];
      if ((!users || users.length === 0) && (!channels || channels.length === 0)) return null;
      var settings = {};
      sArr.forEach(function (item) { settings[item.key] = item.value; });
      channels.sort(function (a, b) { return (a.sortOrder || 0) - (b.sortOrder || 0); });
      messages.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
      logs.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
      return { version: 1, settings: settings, users: users, channels: channels, messages: messages, logs: logs };
    });
  }

  /* ── SQLite Server Sync (auto-detected on local server only) ── */
  function probeSqliteServer() {
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
      return Promise.resolve(null);
    }
    var host = window.location.hostname;
    var isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    if (!isLocal) {
      return Promise.resolve(null);
    }
    return fetch('/api/status', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) return null;
        var ct = r.headers.get('content-type') || '';
        return ct.indexOf('application/json') !== -1 ? r.json() : null;
      })
      .catch(function () { return null; });
  }

  function loadFromServer() {
    return fetch('/api/state', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function saveToServer(state) {
    if (mode !== 'sqlite-server') return;
    clearTimeout(serverSaveTimer);
    serverSaveTimer = setTimeout(function () {
      fetch('/api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state)
      }).catch(function () {});
    }, 120);
  }

  /* ── Bootstrap ────────────────────────────────────────── */
  function init(fallbackState, onLoaded) {
    probeSqliteServer().then(function (info) {
      if (info && info.engine === 'sqlite') {
        mode = 'sqlite-server';
        dbInfo = {
          engine: 'SQLite 3 Server (Aktif)',
          file: info.dbFile || 'fostra.sqlite',
          sqliteVersion: info.version || '3.x'
        };
        return loadFromServer().then(function (srvState) {
          if (srvState && Array.isArray(srvState.users) && srvState.users.length > 0) {
            if (onLoaded) onLoaded(srvState, dbInfo);
          } else {
            saveToServer(fallbackState);
            if (onLoaded) onLoaded(fallbackState, dbInfo);
          }
        });
      }
      // Browser-local mode: IndexedDB (SQLite-compatible local DB)
      var isRemoteHost = (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
        ['localhost', '127.0.0.1', '[::1]'].indexOf(window.location.hostname) === -1;
      return openIdb().then(function (db) {
        idb = db;
        mode = 'indexeddb';
        dbInfo = {
          engine: isRemoteHost ? 'IndexedDB (Lokal Browser)' : 'IndexedDB (SQLite-Compatible · Offline)',
          file: IDB_NAME + ' (5 Tabel Relasional)',
          sqliteVersion: null
        };
        return readIdb().then(function (stored) {
          if (stored) {
            if (onLoaded) onLoaded(stored, dbInfo);
          } else {
            writeIdb(fallbackState).catch(function () {});
            if (onLoaded) onLoaded(fallbackState, dbInfo);
          }
        });
      }).catch(function () {
        mode = 'localstorage';
        dbInfo = { engine: 'localStorage Fallback', file: 'Browser Storage', sqliteVersion: null };
        if (onLoaded) onLoaded(fallbackState, dbInfo);
      });
    });
  }

  function persist(state) {
    if (mode === 'sqlite-server') saveToServer(state);
    if (idb) writeIdb(state).catch(function () {});
  }

  function getStats(state) {
    var jsonBytes = 0;
    try { jsonBytes = new Blob([JSON.stringify(state)]).size; } catch (e) {}
    return {
      mode: mode,
      info: dbInfo,
      bytes: jsonBytes,
      tables: [
        { name: 'settings', rows: Object.keys(state.settings || {}).length },
        { name: 'users', rows: (state.users || []).length },
        { name: 'channels', rows: (state.channels || []).length },
        { name: 'messages', rows: (state.messages || []).length },
        { name: 'logs', rows: (state.logs || []).length }
      ]
    };
  }

  global.FostraDB = {
    init: init,
    persist: persist,
    getStats: getStats,
    getInfo: function () { return dbInfo; },
    getMode: function () { return mode; },
    generateSqlDump: generateSqlDump,
    parseSqlDump: parseSqlDump,
    runQuery: runQuery
  };
})(window);
