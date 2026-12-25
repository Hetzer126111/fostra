/* ═══════════════════════════════════════════════════════════
   FOSTRA ADMIN COMMAND CENTER — Full System Control
═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var C = global.FostraCore;
  var currentTab = 'dashboard';
  var userSearch = '';
  var msgSearch = '';
  var msgRoomFilter = 'all';

  var TAB_META = {
    dashboard: { title: 'Ringkasan Sistem', sub: 'Statistik real-time & status ekosistem FOSTRA' },
    users: { title: 'Kelola Pengguna', sub: 'Tambah akun terdaftar, impor Excel/CSV, edit profil, blokir, reset kata sandi, atau hapus' },
    channels: { title: 'Kelola Saluran', sub: 'Buat, ubah, kunci, urutkan, atau bersihkan ruang obrolan' },
    messages: { title: 'Moderasi Pesan', sub: 'Pantau, sematkan, edit, hapus pesan & kirim siaran sistem' },
    appearance: { title: 'Tampilan & Intro', sub: 'Tema digital, pengumuman global, teks aplikasi & animasi intro' },
    security: { title: 'Keamanan & Sistem', sub: 'Mode pemeliharaan, pendaftaran, filter kata, slow mode & kode akses' },
    logs: { title: 'Log Aktivitas', sub: 'Catatan audit login, keamanan, dan tindakan administrator' },
    backup: { title: 'Database SQLite & Backup', sub: 'Penyimpanan SQLite 3 / IndexedDB, ekspor/impor .sql dump & konsol query' }
  };

  function open() {
    var modal = document.getElementById('admin-modal');
    modal.classList.remove('hidden');
    switchTab(currentTab);
  }

  function close() {
    document.getElementById('admin-modal').classList.add('hidden');
    C.lockAdmin();
    C.applyTheme();
    if (global.FostraChat) {
      if (C.getCurrentUser()) global.FostraChat.renderAll();
      else global.FostraChat.refreshLoginScreen();
    }
  }

  function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll('#admin-tabs .admin-tab').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
    });
    var meta = TAB_META[tab] || TAB_META.dashboard;
    document.getElementById('admin-page-title').textContent = meta.title;
    document.getElementById('admin-page-sub').textContent = meta.sub;
    renderTab();
  }

  function openSubModal(title, html, onReady, opts) {
    document.getElementById('submodal-title').textContent = title;
    var modal = document.getElementById('admin-submodal');
    var card = modal.querySelector('.modal-card');
    if (card) card.classList.toggle('wide', !!(opts && opts.wide));
    var body = document.getElementById('submodal-body');
    body.innerHTML = html;
    modal.classList.remove('hidden');
    if (onReady) onReady(body);
  }

  function closeSubModal() {
    var modal = document.getElementById('admin-submodal');
    var card = modal.querySelector('.modal-card');
    if (card) card.classList.remove('wide');
    modal.classList.add('hidden');
  }

  function persist(logType, logMsg, rerender) {
    if (logType && logMsg) C.addLog(logType, logMsg);
    C.saveState();
    C.applyTheme();
    if (global.FostraChat) {
      if (C.getCurrentUser()) global.FostraChat.renderAll();
      else global.FostraChat.refreshLoginScreen();
    }
    if (rerender !== false) renderTab();
  }

  function renderTab() {
    var box = document.getElementById('admin-content');
    if (currentTab === 'dashboard') renderDashboard(box);
    else if (currentTab === 'users') renderUsers(box);
    else if (currentTab === 'channels') renderChannels(box);
    else if (currentTab === 'messages') renderMessagesTab(box);
    else if (currentTab === 'appearance') renderAppearance(box);
    else if (currentTab === 'security') renderSecurity(box);
    else if (currentTab === 'logs') renderLogs(box);
    else if (currentTab === 'backup') renderBackup(box);
  }

  /* ── 1. Dashboard ─────────────────────────────────────── */
  function renderDashboard(box) {
    var s = C.getState();
    var totalUsers = s.users.length;
    var onlineUsers = s.users.filter(function (u) { return !u.banned && u.status !== 'offline'; }).length;
    var bannedUsers = s.users.filter(function (u) { return u.banned; }).length;
    var totalMsgs = s.messages.length;
    var pinnedMsgs = s.messages.filter(function (m) { return m.pinned; }).length;

    var maxCount = 1;
    var chStats = s.channels.map(function (c) {
      var cnt = s.messages.filter(function (m) { return m.roomId === c.id; }).length;
      if (cnt > maxCount) maxCount = cnt;
      return { name: (c.icon || '#') + ' ' + c.name, count: cnt };
    });

    box.innerHTML =
      '<div class="kpi-grid">' +
        '<div class="kpi-card"><div class="kpi-label">Total Akun</div><div class="kpi-value accent">' + totalUsers + '</div><div class="kpi-sub">' + onlineUsers + ' aktif/online</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">Total Pesan</div><div class="kpi-value">' + totalMsgs + '</div><div class="kpi-sub">' + pinnedMsgs + ' disematkan</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">Saluran</div><div class="kpi-value">' + s.channels.length + '</div><div class="kpi-sub">' + s.channels.filter(function (c) { return c.locked || c.readOnly; }).length + ' terbatas</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">Akun Diblokir</div><div class="kpi-value" style="color:' + (bannedUsers ? 'var(--danger)' : 'var(--success)') + '">' + bannedUsers + '</div><div class="kpi-sub">' + (bannedUsers ? 'Perlu perhatian' : 'Semua aman') + '</div></div>' +
      '</div>' +
      '<div class="admin-grid-2">' +
        '<div class="panel-card"><h3>Aktivitas Pesan per Saluran</h3>' +
          chStats.map(function (cs) {
            var pct = Math.round((cs.count / maxCount) * 100);
            return '<div class="bar-row"><span class="bar-label">' + C.escapeHtml(cs.name) + '</span>' +
              '<div class="bar-track"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
              '<span class="bar-val">' + cs.count + '</span></div>';
          }).join('') +
        '</div>' +
        '<div class="panel-card"><h3>Status Sistem</h3>' +
          '<div class="toggle-row"><div class="toggle-info"><strong>Mode Pemeliharaan</strong><span>' + (s.settings.maintenanceMode ? 'Aktif — login non-admin ditutup' : 'Normal') + '</span></div><span class="mini-badge ' + (s.settings.maintenanceMode ? 'warn' : 'ok') + '">' + (s.settings.maintenanceMode ? 'AKTIF' : 'OFF') + '</span></div>' +
          '<div class="toggle-row"><div class="toggle-info"><strong>Pendaftaran Mandiri</strong><span>' + (s.settings.allowRegistration ? 'Terbuka untuk umum' : 'Hanya akun terdaftar') + '</span></div><span class="mini-badge ' + (s.settings.allowRegistration ? 'warn' : 'ok') + '">' + (s.settings.allowRegistration ? 'BUKA' : 'TUTUP') + '</span></div>' +
          '<div class="toggle-row"><div class="toggle-info"><strong>Chat Global Read-Only</strong><span>' + (s.settings.globalReadOnly ? 'Semua chat dibekukan' : 'Anggota bebas berdiskusi') + '</span></div><span class="mini-badge ' + (s.settings.globalReadOnly ? 'banned' : 'ok') + '">' + (s.settings.globalReadOnly ? 'BEKU' : 'NORMAL') + '</span></div>' +
          '<div class="toggle-row"><div class="toggle-info"><strong>Animasi Intro</strong><span>' + (s.settings.introEnabled ? 'Aktif (' + s.settings.introDuration + ')' : 'Nonaktif') + '</span></div><span class="mini-badge member">' + (s.settings.introEnabled ? 'ON' : 'OFF') + '</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="panel-card"><h3>Log Aktivitas Terbaru</h3>' +
        '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Waktu</th><th>Tipe</th><th>Keterangan</th></tr></thead><tbody>' +
        s.logs.slice(0, 6).map(function (l) {
          return '<tr><td class="mono-dim">' + C.formatFullDateTime(l.ts) + '</td><td><span class="mini-badge">' + C.escapeHtml(l.type) + '</span></td><td>' + C.escapeHtml(l.message) + '</td></tr>';
        }).join('') +
        '</tbody></table></div></div>';
  }

  /* ── 2. Users Management ──────────────────────────────── */
  function renderUsers(box) {
    var s = C.getState();
    var q = userSearch.trim().toLowerCase();
    var list = s.users.filter(function (u) {
      return !q ||
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.nickname || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        (u.address || '').toLowerCase().includes(q);
    });

    box.innerHTML =
      '<div class="panel-card">' +
        '<div class="panel-toolbar">' +
          '<input id="adm-user-search" class="search-inline" type="text" placeholder="Cari nama, julukan, username, email, no. HP..." value="' + C.escapeHtml(userSearch) + '" />' +
          '<div style="display:flex;flex-wrap:wrap;gap:8px;">' +
            '<button id="adm-btn-randomize-colors" class="btn btn-ghost btn-sm" type="button">🎲 Acak Warna Semua</button>' +
            '<button id="adm-btn-import-users" class="btn btn-ghost btn-sm" type="button">↑ Impor Excel / CSV</button>' +
            '<button id="adm-btn-add-user" class="btn btn-primary btn-sm" type="button">+ Tambah Akun Baru</button>' +
          '</div>' +
        '</div>' +
        '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Pengguna</th><th>Julukan & Kontak</th><th>Alamat</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
        list.map(function (u) {
          var contactParts = [];
          if (u.email) contactParts.push('<div class="mono-dim" style="color:var(--text-secondary);">✉ ' + C.escapeHtml(u.email) + '</div>');
          if (u.phone) contactParts.push('<div class="mono-dim">☎ ' + C.escapeHtml(u.phone) + '</div>');
          return '<tr>' +
            '<td><div class="cell-user"><div class="avatar avatar-sm" style="background:' + C.escapeHtml(u.color) + '">' + C.renderAvatarInner(u) + '</div>' +
              '<div><div class="font-semibold">' + C.escapeHtml(u.displayName) + (u.nickname ? ' <span class="mono-dim">(' + C.escapeHtml(u.nickname) + ')</span>' : '') + '</div><div class="mono-dim">@' + C.escapeHtml(u.username) + '</div></div></div></td>' +
            '<td>' + (contactParts.length ? contactParts.join('') : '<span class="mono-dim">-</span>') + '</td>' +
            '<td style="max-width:190px;font-size:12px;color:var(--text-secondary);">' + C.escapeHtml(u.address || '-') + '</td>' +
            '<td>' + (u.banned ? '<span class="mini-badge banned">DIBLOKIR</span>' : '<span class="mini-badge ok">' + C.escapeHtml(u.status || 'offline') + '</span>') + '</td>' +
            '<td><div class="row-actions">' +
              '<button class="btn btn-ghost btn-sm" data-edit-u="' + u.id + '">Edit</button>' +
              '<button class="btn btn-ghost btn-sm" data-ban-u="' + u.id + '">' + (u.banned ? 'Buka Blokir' : 'Blokir') + '</button>' +
              '<button class="btn btn-ghost btn-sm" data-kick-u="' + u.id + '">Kick</button>' +
              '<button class="btn btn-danger btn-sm" data-del-u="' + u.id + '">Hapus</button>' +
            '</div></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>' +
      '</div>';

    document.getElementById('adm-user-search').addEventListener('input', function (ev) {
      userSearch = ev.target.value;
      renderUsers(box);
      var el = document.getElementById('adm-user-search');
      el.focus(); el.setSelectionRange(el.value.length, el.value.length);
    });
    document.getElementById('adm-btn-randomize-colors').addEventListener('click', function () {
      if (!confirm('Acak ulang warna untuk semua akun?')) return;
      C.assignRandomColors(C.getState().users, true);
      C.getState().settings.accountColorsRandomized = true;
      persist('ADMIN', 'Mengacak ulang warna semua akun.');
      C.toast('Semua warna akun berhasil diacak!', 'success');
    });
    document.getElementById('adm-btn-import-users').addEventListener('click', openImportUsersModal);
    document.getElementById('adm-btn-add-user').addEventListener('click', function () { openUserForm(null); });
    box.querySelectorAll('[data-edit-u]').forEach(function (b) {
      b.addEventListener('click', function () { openUserForm(C.getUserById(b.getAttribute('data-edit-u'))); });
    });
    box.querySelectorAll('[data-ban-u]').forEach(function (b) {
      b.addEventListener('click', function () {
        var u = C.getUserById(b.getAttribute('data-ban-u'));
        if (!u) return;
        if (u.banned) {
          u.banned = false; u.banReason = '';
          persist('ADMIN', 'Membuka blokir akun @' + u.username);
          C.toast('Blokir @' + u.username + ' dibuka', 'success');
        } else {
          var reason = prompt('Alasan blokir @' + u.username + ' (opsional):', 'Melanggar aturan komunitas.');
          if (reason === null) return;
          u.banned = true; u.banReason = reason; u.status = 'offline';
          C.broadcastForceLogout(u.id);
          persist('ADMIN', 'Memblokir akun @' + u.username + (reason ? ' — ' + reason : ''));
          C.toast('Akun @' + u.username + ' diblokir', 'info');
        }
      });
    });
    box.querySelectorAll('[data-kick-u]').forEach(function (b) {
      b.addEventListener('click', function () {
        var u = C.getUserById(b.getAttribute('data-kick-u'));
        if (!u) return;
        u.status = 'offline';
        C.broadcastForceLogout(u.id);
        persist('ADMIN', 'Mengeluarkan paksa sesi @' + u.username);
        C.toast('Sesi @' + u.username + ' diakhiri', 'info');
      });
    });
    box.querySelectorAll('[data-del-u]').forEach(function (b) {
      b.addEventListener('click', function () {
        var u = C.getUserById(b.getAttribute('data-del-u'));
        if (!u) return;
        if (!confirm('Hapus permanen akun @' + u.username + '?')) return;
        var st = C.getState();
        st.users = st.users.filter(function (x) { return x.id !== u.id; });
        C.broadcastForceLogout(u.id);
        persist('ADMIN', 'Menghapus akun @' + u.username);
        C.toast('Akun dihapus', 'success');
      });
    });
  }

  function openUserForm(user) {
    var isEdit = !!user;
    var usedColors = C.getState().users.filter(function (x) { return !isEdit || x.id !== user.id; }).map(function (x) { return x.color; });
    var color = isEdit ? user.color : C.randomAccountColor(usedColors);
    openSubModal(isEdit ? 'Edit Akun @' + user.username : 'Tambah Akun Terdaftar',
      '<form id="sub-user-form" style="display:flex;flex-direction:column;gap:12px;">' +
        '<div class="admin-grid-2" style="gap:10px;">' +
          '<div class="field"><label>Nama Lengkap</label><input id="su-name" required maxlength="36" value="' + C.escapeHtml(isEdit ? user.displayName : '') + '" /></div>' +
          '<div class="field"><label>Julukan</label><input id="su-nick" maxlength="28" placeholder="mis. Aji / Kaka" value="' + C.escapeHtml(isEdit ? (user.nickname || '') : '') + '" /></div>' +
        '</div>' +
        '<div class="admin-grid-2" style="gap:10px;">' +
          '<div class="field"><label>Username</label><input id="su-user" required maxlength="24" value="' + C.escapeHtml(isEdit ? user.username : '') + '" ' + (isEdit ? 'readonly style="opacity:.6"' : '') + ' /></div>' +
          '<div class="field"><label>' + (isEdit ? 'Reset Kata Sandi (opsional)' : 'Kata Sandi') + '</label><input id="su-pw" type="password" ' + (isEdit ? '' : 'required minlength="4"') + ' placeholder="Minimal 4 karakter" /></div>' +
        '</div>' +
        '<div class="admin-grid-2" style="gap:10px;">' +
          '<div class="field"><label>Email</label><input id="su-email" type="email" maxlength="100" placeholder="nama@email.com" value="' + C.escapeHtml(isEdit ? (user.email || '') : '') + '" /></div>' +
          '<div class="field"><label>Nomor HP</label><input id="su-phone" type="tel" maxlength="24" placeholder="0812xxxxxxxx" value="' + C.escapeHtml(isEdit ? (user.phone || '') : '') + '" /></div>' +
        '</div>' +
        '<div class="field"><label>Alamat</label><input id="su-address" maxlength="200" placeholder="Alamat domisili lengkap" value="' + C.escapeHtml(isEdit ? (user.address || '') : '') + '" /></div>' +
        '<div class="field"><label>Bio</label><input id="su-bio" maxlength="100" value="' + C.escapeHtml(isEdit ? (user.bio || '') : '') + '" /></div>' +
        '<div class="field"><label>Warna Akun</label>' +
          '<div class="profile-color-controls" style="margin-bottom:8px;">' +
            '<button type="button" class="btn btn-ghost btn-sm" id="su-rand-color">🎲 Acak Warna</button>' +
            '<label class="color-picker-chip"><input id="su-color-picker" type="color" value="' + C.escapeHtml(color) + '" /><span id="su-color-hex">' + C.escapeHtml(color.toUpperCase()) + '</span></label>' +
          '</div>' +
          '<div class="swatch-row" id="su-swatches">' +
          C.AVATAR_COLORS.map(function (c) {
            return '<button type="button" class="swatch' + (c.toLowerCase() === color.toLowerCase() ? ' active' : '') + '" data-col="' + c + '" style="background:' + c + '"></button>';
          }).join('') +
        '</div></div>' +
        '<div class="modal-foot"><button type="button" class="btn btn-ghost" id="su-cancel">Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div>' +
      '</form>',
      function (body) {
        var sw = body.querySelector('#su-swatches');
        var picker = body.querySelector('#su-color-picker');
        var hexLbl = body.querySelector('#su-color-hex');
        function setSuColor(col) {
          sw.dataset.selected = col;
          picker.value = col;
          hexLbl.textContent = String(col).toUpperCase();
          sw.querySelectorAll('.swatch').forEach(function (x) {
            x.classList.toggle('active', x.getAttribute('data-col').toLowerCase() === col.toLowerCase());
          });
        }
        sw.dataset.selected = color;
        sw.querySelectorAll('.swatch').forEach(function (b) {
          b.addEventListener('click', function () { setSuColor(b.getAttribute('data-col')); });
        });
        picker.addEventListener('input', function () { setSuColor(picker.value); });
        body.querySelector('#su-rand-color').addEventListener('click', function () {
          setSuColor(C.randomAccountColor(usedColors.concat([sw.dataset.selected])));
        });
        body.querySelector('#su-cancel').onclick = closeSubModal;
        body.querySelector('#sub-user-form').addEventListener('submit', function (ev) {
          ev.preventDefault();
          var st = C.getState();
          var name = body.querySelector('#su-name').value.trim();
          var nick = body.querySelector('#su-nick').value.trim();
          var uname = body.querySelector('#su-user').value.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
          var pw = body.querySelector('#su-pw').value;
          var email = body.querySelector('#su-email').value.trim();
          var phone = body.querySelector('#su-phone').value.trim();
          var address = body.querySelector('#su-address').value.trim();
          var bio = body.querySelector('#su-bio').value.trim();
          var col = sw.dataset.selected;

          if (isEdit) {
            user.displayName = name; user.nickname = nick; user.email = email; user.phone = phone; user.address = address; user.bio = bio; user.color = col;
            if (pw && pw.length >= 4) user.passwordHash = global.FostraCrypto.hashPassword(pw);
            persist('ADMIN', 'Memperbarui akun @' + user.username);
            C.toast('Akun diperbarui', 'success');
          } else {
            if (uname.length < 3) { C.toast('Username minimal 3 karakter', 'error'); return; }
            if (C.getUserByUsername(uname)) { C.toast('Username sudah dipakai', 'error'); return; }
            st.users.push({
              id: C.uid('u'), username: uname, displayName: name,
              passwordHash: global.FostraCrypto.hashPassword(pw),
              role: 'member', badge: '',
              email: email, phone: phone, address: address, nickname: nick,
              bio: bio, color: col, avatar: '',
              status: 'offline', banned: false, banReason: '',
              createdAt: Date.now(), lastSeen: Date.now()
            });
            persist('ADMIN', 'Menambahkan akun terdaftar baru: @' + uname);
            C.toast('Akun @' + uname + ' ditambahkan!', 'success');
          }
          closeSubModal();
        });
      });
  }

  /* ── 2b. Bulk Import Users from Excel (.xlsx) / CSV / Paste ── */
  function crc32(bytes) {
    var table = crc32._t;
    if (!table) {
      table = crc32._t = new Uint32Array(256);
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        table[n] = c >>> 0;
      }
    }
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildZipStore(files) {
    var enc = new TextEncoder();
    var localParts = [];
    var centralParts = [];
    var offset = 0;

    files.forEach(function (f) {
      var nameBytes = enc.encode(f.name);
      var dataBytes = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      var crc = crc32(dataBytes);
      var len = dataBytes.length;

      var lh = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true); // STORE
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5421, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, len, true);
      lv.setUint32(22, len, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      var ch = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, len, true);
      cv.setUint32(24, len, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      localParts.push(lh, dataBytes);
      centralParts.push(ch);
      offset += lh.length + len;
    });

    var cdSize = centralParts.reduce(function (s, p) { return s + p.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    var out = new Uint8Array(offset + cdSize + 22);
    var pos = 0;
    localParts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    centralParts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    out.set(eocd, pos);
    return out;
  }

  function xmlEscape(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function colIndexToRef(i) {
    var s = '', n = i + 1;
    while (n > 0) {
      var r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function colRefToIndex(ref) {
    var m = String(ref || '').match(/^([A-Z]+)/i);
    if (!m) return -1;
    var s = m[1].toUpperCase(), idx = 0;
    for (var i = 0; i < s.length; i++) idx = idx * 26 + (s.charCodeAt(i) - 64);
    return idx - 1;
  }

  function buildTemplateXlsxBlob() {
    var headers = ['nama_lengkap', 'username', 'password', 'email', 'nomor_hp', 'alamat', 'julukan', 'bio', 'warna'];
    var samples = [
      ['Andi Wijaya', 'andi', 'fostra123', 'andi@example.com', '081234567890', 'Jl. Merdeka No. 10, Jakarta', 'Andoy', 'Anggota FOSTRA Gen 14', '#06b6d4'],
      ['Dewi Lestari', 'dewi', 'fostra123', 'dewi@example.com', '081298765432', 'Jl. Sudirman No. 25, Bandung', 'Wiwik', 'Tim kreatif & dokumentasi', '#ec4899'],
      ['Fajar Nugroho', 'fajar', 'fostra123', 'fajar@example.com', '085611223344', 'Jl. Malioboro No. 5, Yogyakarta', 'Faj', 'Siap kolaborasi!', '#10b981']
    ];
    var allRows = [headers].concat(samples);
    var sheetRowsXml = allRows.map(function (row, rIdx) {
      var rNum = rIdx + 1;
      var styleAttr = rIdx === 0 ? ' s="1"' : '';
      var cells = row.map(function (val, cIdx) {
        return '<c r="' + colIndexToRef(cIdx) + rNum + '" t="inlineStr"' + styleAttr + '><is><t>' + xmlEscape(val) + '</t></is></c>';
      }).join('');
      return '<row r="' + rNum + '">' + cells + '</row>';
    }).join('');

    var files = [
      {
        name: '[Content_Types].xml',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          '</Types>'
      },
      {
        name: '_rels/.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>'
      },
      {
        name: 'xl/workbook.xml',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<sheets><sheet name="Akun FOSTRA" sheetId="1" r:id="rId1"/></sheets>' +
          '</workbook>'
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
          '</Relationships>'
      },
      {
        name: 'xl/styles.xml',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
          '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/></patternFill></fill></fills>' +
          '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
          '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>' +
          '</styleSheet>'
      },
      {
        name: 'xl/worksheets/sheet1.xml',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          '<cols>' +
            '<col min="1" max="1" width="22" customWidth="1"/>' +
            '<col min="2" max="2" width="16" customWidth="1"/>' +
            '<col min="3" max="3" width="15" customWidth="1"/>' +
            '<col min="4" max="4" width="24" customWidth="1"/>' +
            '<col min="5" max="5" width="17" customWidth="1"/>' +
            '<col min="6" max="6" width="32" customWidth="1"/>' +
            '<col min="7" max="7" width="15" customWidth="1"/>' +
            '<col min="8" max="8" width="28" customWidth="1"/>' +
            '<col min="9" max="9" width="12" customWidth="1"/>' +
          '</cols>' +
          '<sheetData>' + sheetRowsXml + '</sheetData>' +
          '</worksheet>'
      }
    ];
    return new Blob([buildZipStore(files)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  function buildTemplateCsvBlob() {
    var rows = [
      ['nama_lengkap', 'username', 'password', 'email', 'nomor_hp', 'alamat', 'julukan', 'bio', 'warna'],
      ['Andi Wijaya', 'andi', 'fostra123', 'andi@example.com', '081234567890', 'Jl. Merdeka No. 10, Jakarta', 'Andoy', 'Anggota FOSTRA Gen 14', '#06b6d4'],
      ['Dewi Lestari', 'dewi', 'fostra123', 'dewi@example.com', '081298765432', 'Jl. Sudirman No. 25, Bandung', 'Wiwik', 'Tim kreatif & dokumentasi', '#ec4899'],
      ['Fajar Nugroho', 'fajar', 'fostra123', 'fajar@example.com', '085611223344', 'Jl. Malioboro No. 5, Yogyakarta', 'Faj', 'Siap kolaborasi!', '#10b981']
    ];
    // BOM + semicolon makes Indonesian Excel open columns automatically
    var csv = '\uFEFF' + rows.map(function (r) {
      return r.map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(';');
    }).join('\r\n');
    return new Blob([csv], { type: 'text/csv;charset=utf-8' });
  }

  function unzipReadEntries(arrayBuffer) {
    var bytes = new Uint8Array(arrayBuffer);
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var eocd = -1;
    var minOff = Math.max(0, bytes.length - 65557);
    for (var i = bytes.length - 22; i >= minOff; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd === -1) throw new Error('File bukan arsip Excel (.xlsx) yang valid.');
    var cdOffset = dv.getUint32(eocd + 16, true);
    var total = dv.getUint16(eocd + 10, true);
    var dec = new TextDecoder('utf-8');
    var entries = {};
    var pos = cdOffset;
    for (var e = 0; e < total; e++) {
      if (pos + 46 > bytes.length || dv.getUint32(pos, true) !== 0x02014b50) break;
      var method = dv.getUint16(pos + 10, true);
      var compSize = dv.getUint32(pos + 20, true);
      var nameLen = dv.getUint16(pos + 28, true);
      var extraLen = dv.getUint16(pos + 30, true);
      var commentLen = dv.getUint16(pos + 32, true);
      var localOff = dv.getUint32(pos + 42, true);
      var name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      pos += 46 + nameLen + extraLen + commentLen;
      if (name.endsWith('/')) continue;
      if (localOff + 30 > bytes.length || dv.getUint32(localOff, true) !== 0x04034b50) continue;
      var lfNameLen = dv.getUint16(localOff + 26, true);
      var lfExtraLen = dv.getUint16(localOff + 28, true);
      var dataStart = localOff + 30 + lfNameLen + lfExtraLen;
      entries[name.replace(/\\/g, '/')] = {
        method: method,
        data: bytes.subarray(dataStart, dataStart + compSize)
      };
    }
    return entries;
  }

  function readZipEntryText(entries, key) {
    var entry = entries[key];
    if (!entry) return Promise.resolve(null);
    if (entry.method === 0) {
      return Promise.resolve(new TextDecoder('utf-8').decode(entry.data));
    }
    if (entry.method === 8) {
      if (typeof DecompressionStream === 'undefined') {
        return Promise.reject(new Error('Browser ini belum mendukung dekompresi .xlsx offline. Simpan file sebagai .csv atau salin-tempel langsung dari Excel.'));
      }
      var copy = new Uint8Array(entry.data);
      var ds = new DecompressionStream('deflate-raw');
      var writer = ds.writable.getWriter();
      writer.write(copy);
      writer.close();
      return new Response(ds.readable).text();
    }
    return Promise.reject(new Error('Metode kompresi ZIP tidak didukung (' + entry.method + '). Simpan sebagai .csv.'));
  }

  function xmlChildNodes(parent, localName) {
    var out = [];
    for (var i = 0; i < parent.childNodes.length; i++) {
      var n = parent.childNodes[i];
      if (n.nodeType === 1 && n.localName === localName) out.push(n);
    }
    return out;
  }

  function xmlFirstChild(parent, localName) {
    for (var i = 0; i < parent.childNodes.length; i++) {
      var n = parent.childNodes[i];
      if (n.nodeType === 1 && n.localName === localName) return n;
    }
    return null;
  }

  function parseXlsxWorkbook(arrayBuffer) {
    var entries = unzipReadEntries(arrayBuffer);
    var lowerMap = {};
    Object.keys(entries).forEach(function (k) { lowerMap[k.toLowerCase()] = k; });
    function findKey(path) { return entries[path] ? path : lowerMap[path.toLowerCase()] || null; }

    var sharedKey = findKey('xl/sharedStrings.xml');
    var wbKey = findKey('xl/workbook.xml');
    var relsKey = findKey('xl/_rels/workbook.xml.rels');

    return Promise.all([
      sharedKey ? readZipEntryText(entries, sharedKey) : Promise.resolve(null),
      wbKey ? readZipEntryText(entries, wbKey) : Promise.resolve(null),
      relsKey ? readZipEntryText(entries, relsKey) : Promise.resolve(null)
    ]).then(function (res) {
      var sharedXml = res[0], wbXml = res[1], relsXml = res[2];
      var parser = new DOMParser();

      var sharedStrings = [];
      if (sharedXml) {
        var sDoc = parser.parseFromString(sharedXml, 'application/xml');
        var sis = sDoc.getElementsByTagName('*');
        for (var i = 0; i < sis.length; i++) {
          if (sis[i].localName !== 'si') continue;
          var txt = '';
          var children = sis[i].childNodes;
          for (var j = 0; j < children.length; j++) {
            var ch = children[j];
            if (ch.nodeType !== 1) continue;
            if (ch.localName === 't') txt += ch.textContent || '';
            else if (ch.localName === 'r') {
              var rt = xmlFirstChild(ch, 't');
              if (rt) txt += rt.textContent || '';
            }
          }
          sharedStrings.push(txt);
        }
      }

      var relMap = {};
      if (relsXml) {
        var rDoc = parser.parseFromString(relsXml, 'application/xml');
        var rels = rDoc.getElementsByTagName('*');
        for (var r = 0; r < rels.length; r++) {
          if (rels[r].localName !== 'Relationship') continue;
          var id = rels[r].getAttribute('Id');
          var target = rels[r].getAttribute('Target') || '';
          if (id && target) {
            target = target.replace(/^\/+/, '');
            if (!/^xl\//i.test(target)) target = 'xl/' + target;
            relMap[id] = target;
          }
        }
      }

      var sheets = [];
      if (wbXml) {
        var wDoc = parser.parseFromString(wbXml, 'application/xml');
        var nodes = wDoc.getElementsByTagName('*');
        for (var s = 0; s < nodes.length; s++) {
          if (nodes[s].localName !== 'sheet') continue;
          var sName = nodes[s].getAttribute('name') || ('Sheet ' + (sheets.length + 1));
          var rId = nodes[s].getAttribute('r:id') ||
            nodes[s].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
          var targetPath = relMap[rId] || ('xl/worksheets/sheet' + (sheets.length + 1) + '.xml');
          var actualKey = findKey(targetPath);
          if (actualKey) sheets.push({ name: sName, key: actualKey });
        }
      }
      if (sheets.length === 0) {
        var fallbackKeys = Object.keys(entries).filter(function (k) {
          return /^xl\/worksheets\/sheet\d+\.xml$/i.test(k);
        }).sort();
        fallbackKeys.forEach(function (k, idx) { sheets.push({ name: 'Sheet ' + (idx + 1), key: k }); });
      }
      if (sheets.length === 0) throw new Error('Tidak ditemukan worksheet di dalam file .xlsx.');

      return Promise.all(sheets.map(function (sh) {
        return readZipEntryText(entries, sh.key).then(function (sheetXml) {
          var doc = parser.parseFromString(sheetXml, 'application/xml');
          var allEls = doc.getElementsByTagName('*');
          var sheetData = null;
          for (var a = 0; a < allEls.length; a++) {
            if (allEls[a].localName === 'sheetData') { sheetData = allEls[a]; break; }
          }
          var matrix = [];
          if (sheetData) {
            xmlChildNodes(sheetData, 'row').forEach(function (rowEl) {
              var rowArr = [];
              var nextCol = 0;
              xmlChildNodes(rowEl, 'c').forEach(function (cellEl) {
                var cRef = cellEl.getAttribute('r');
                var colIdx = cRef ? colRefToIndex(cRef) : nextCol;
                if (colIdx < 0) colIdx = nextCol;
                nextCol = colIdx + 1;

                var cType = cellEl.getAttribute('t') || '';
                var val = '';
                if (cType === 'inlineStr') {
                  var isEl = xmlFirstChild(cellEl, 'is');
                  if (isEl) {
                    var tNodes = isEl.getElementsByTagName('*');
                    for (var ti = 0; ti < tNodes.length; ti++) {
                      if (tNodes[ti].localName === 't') val += tNodes[ti].textContent || '';
                    }
                  }
                } else {
                  var vEl = xmlFirstChild(cellEl, 'v');
                  var raw = vEl ? (vEl.textContent || '') : '';
                  if (cType === 's') {
                    var idx = parseInt(raw, 10);
                    val = (!isNaN(idx) && sharedStrings[idx] !== undefined) ? sharedStrings[idx] : '';
                  } else if (cType === 'b') {
                    val = raw === '1' ? 'true' : 'false';
                  } else {
                    val = raw;
                  }
                }
                rowArr[colIdx] = String(val).trim();
              });
              for (var k = 0; k < rowArr.length; k++) if (rowArr[k] === undefined) rowArr[k] = '';
              if (rowArr.some(function (x) { return x !== ''; })) matrix.push(rowArr);
            });
          }
          return { name: sh.name, rows: matrix };
        });
      }));
    });
  }

  function detectDelimiter(text) {
    var firstLine = (String(text || '').split(/\r?\n/).find(function (l) { return l.trim().length > 0; }) || '');
    var counts = { '\t': 0, ';': 0, ',': 0 };
    var inQ = false;
    for (var i = 0; i < firstLine.length; i++) {
      var ch = firstLine[i];
      if (ch === '"') inQ = !inQ;
      else if (!inQ && counts[ch] !== undefined) counts[ch]++;
    }
    if (counts['\t'] > 0 && counts['\t'] >= counts[';'] && counts['\t'] >= counts[',']) return '\t';
    if (counts[';'] > counts[',']) return ';';
    return ',';
  }

  function parseDelimitedText(rawText) {
    var text = String(rawText || '').replace(/^\uFEFF/, '');
    if (!text.trim()) return [];
    var delim = detectDelimiter(text);
    var rows = [];
    var row = [];
    var field = '';
    var inQ = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inQ) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQ = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQ = true;
        } else if (ch === delim) {
          row.push(field.trim()); field = '';
        } else if (ch === '\r') {
          if (text[i + 1] === '\n') i++;
          row.push(field.trim()); field = '';
          if (row.some(function (x) { return x !== ''; })) rows.push(row);
          row = [];
        } else if (ch === '\n') {
          row.push(field.trim()); field = '';
          if (row.some(function (x) { return x !== ''; })) rows.push(row);
          row = [];
        } else {
          field += ch;
        }
      }
    }
    row.push(field.trim());
    if (row.some(function (x) { return x !== ''; })) rows.push(row);
    return rows;
  }

  var HEADER_ALIASES = {
    displayName: ['namalengkap', 'nama', 'displayname', 'fullname', 'name', 'namatampilan', 'namasiswa', 'namamember'],
    username: ['username', 'user', 'akun', 'iduser', 'login', 'userid', 'uname', 'handle', 'id'],
    password: ['password', 'katasandi', 'sandi', 'pass', 'pwd', 'pw', 'pin'],
    email: ['email', 'surel', 'mail', 'alamatemail', 'emailaddress'],
    phone: ['nomorhp', 'nohp', 'hp', 'notelepon', 'telepon', 'telp', 'notelp', 'wa', 'whatsapp', 'nowa', 'phone', 'phonenumber', 'mobile'],
    address: ['alamat', 'alamatlengkap', 'address', 'domisili', 'lokasi'],
    nickname: ['julukan', 'panggilan', 'namapanggilan', 'nickname', 'nick', 'alias', 'sapaan'],
    bio: ['bio', 'deskripsi', 'catatan', 'keterangan', 'profil', 'about'],
    color: ['warna', 'color', 'warnaavatar', 'avatarcolor', 'hex']
  };

  function normHeader(h) {
    return String(h || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
  }

  function detectHeaderMapping(row) {
    var map = {};
    var hits = 0;
    (row || []).forEach(function (cell, idx) {
      var n = normHeader(cell);
      if (!n) return;
      Object.keys(HEADER_ALIASES).forEach(function (field) {
        if (map[field] === undefined && HEADER_ALIASES[field].indexOf(n) !== -1) {
          map[field] = idx;
          hits++;
        }
      });
    });
    return { map: map, hits: hits };
  }

  function slugUsername(name) {
    return String(name || '')
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9._-\s]/g, '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .join('.')
      .slice(0, 24);
  }

  function analyzeImportRows(matrix, opts) {
    if (!matrix || matrix.length === 0) return { items: [], headerDetected: false, colMap: {} };
    var detected = detectHeaderMapping(matrix[0]);
    var useHeader = opts.hasHeader === 'auto' ? (detected.hits >= 1) : !!opts.hasHeader;
    var colMap = useHeader && detected.hits > 0
      ? detected.map
      : { displayName: 0, username: 1, password: 2, email: 3, phone: 4, address: 5, nickname: 6, bio: 7, color: 8 };
    var dataRows = useHeader ? matrix.slice(1) : matrix;

    var defaultPw = String(opts.defaultPw || '');
    var dupMode = opts.dupMode || 'skip';
    var seen = {};
    var usedColors = C.getState().users.map(function (u) { return u.color; });
    var items = [];

    dataRows.forEach(function (row, idx) {
      function get(field) {
        var ci = colMap[field];
        return (ci !== undefined && row[ci] !== undefined) ? String(row[ci]).trim() : '';
      }
      var rawName = get('displayName');
      var rawUser = get('username');
      var rawPw = get('password');
      var rawEmail = get('email').slice(0, 100);
      var rawPhone = get('phone').slice(0, 24);
      var rawAddress = get('address').slice(0, 200);
      var rawNick = get('nickname').slice(0, 28);
      var rawBio = get('bio').slice(0, 100);
      var rawColor = get('color');

      var uname = rawUser.toLowerCase().replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '').slice(0, 24);
      var autoUser = false;
      if (!uname && rawName) {
        uname = slugUsername(rawName);
        autoUser = !!uname;
      }
      var displayName = rawName.slice(0, 36) || (uname ? uname.charAt(0).toUpperCase() + uname.slice(1) : '');
      var color = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(rawColor)
        ? rawColor
        : C.randomAccountColor(usedColors);
      usedColors.push(color);

      var existing = uname ? C.getUserByUsername(uname) : null;
      var pw = rawPw || defaultPw;
      var status = 'new';
      var note = autoUser ? 'Username dibuat otomatis' : '';

      if (!displayName && !uname) {
        status = 'error';
        note = 'Nama & username kosong';
      } else if (uname.length < 3) {
        status = 'error';
        note = 'Username minimal 3 karakter';
      } else if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        status = 'error';
        note = 'Format email tidak valid';
      } else if (seen[uname]) {
        status = 'error';
        note = 'Duplikat dengan baris di atas';
      } else if (existing) {
        if (dupMode === 'update') {
          status = 'update';
          if (rawPw && rawPw.length < 4) {
            status = 'error';
            note = 'Kata sandi baru minimal 4 karakter';
          } else {
            note = rawPw ? 'Perbarui data & sandi' : 'Perbarui data (sandi tetap)';
          }
        } else {
          status = 'skip';
          note = 'Username sudah terdaftar';
        }
      } else if (pw.length < 4) {
        status = 'error';
        note = 'Kata sandi wajib ≥ 4 karakter (isi kolom atau Sandi Default)';
      }

      if (uname && !seen[uname]) seen[uname] = true;

      items.push({
        lineNo: (useHeader ? idx + 2 : idx + 1),
        displayName: displayName,
        username: uname,
        password: pw,
        rawPasswordProvided: !!rawPw,
        email: rawEmail,
        phone: rawPhone,
        address: rawAddress,
        nickname: rawNick,
        bio: rawBio,
        color: color,
        hasExplicitColor: /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(rawColor),
        existingId: existing ? existing.id : null,
        status: status,
        note: note
      });
    });

    return { items: items, headerDetected: useHeader, colMap: colMap };
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function openImportUsersModal() {
    var sheets = [];
    var currentMatrix = [];
    var currentItems = [];
    var sourceLabel = '';

    var html =
      '<div style="display:flex;flex-direction:column;gap:14px;">' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid var(--border-subtle);">' +
          '<div style="font-size:12.5px;color:var(--text-secondary);">Unduh template terlebih dahulu agar kolom otomatis cocok:</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
            '<button type="button" class="btn btn-ghost btn-sm" id="imp-dl-xlsx">↓ Template Excel (.xlsx)</button>' +
            '<button type="button" class="btn btn-ghost btn-sm" id="imp-dl-csv">↓ Template CSV (.csv)</button>' +
          '</div>' +
        '</div>' +

        '<div id="imp-dropzone" class="import-dropzone">' +
          '<strong id="imp-drop-title">Pilih atau seret file Excel (.xlsx) / CSV (.csv, .tsv) ke sini</strong>' +
          '<span id="imp-drop-sub">Kolom: nama_lengkap, username, password, email, nomor_hp, alamat, julukan, bio, warna · 100% offline</span>' +
          '<input id="imp-file" type="file" accept=".xlsx,.csv,.tsv,.txt" hidden />' +
        '</div>' +

        '<div id="imp-sheet-row" class="field hidden">' +
          '<label>Pilih Sheet Excel</label>' +
          '<select id="imp-sheet-select"></select>' +
        '</div>' +

        '<div class="field">' +
          '<label for="imp-paste">Atau tempel (copy-paste) langsung dari Excel / Google Sheets</label>' +
          '<textarea id="imp-paste" class="import-paste" placeholder="Contoh (Ctrl+C dari sel Excel lalu Ctrl+V di sini):&#10;nama_lengkap\tusername\tpassword\temail\tnomor_hp\talamat\tjulukan&#10;Budi Santoso\tbudi\tfostra123\tbudi@email.com\t081234567890\tJl. Mawar No. 3\tBudz"></textarea>' +
        '</div>' +

        '<div class="import-options">' +
          '<div class="field"><label for="imp-default-pw">Kata Sandi Default (jika kolom kosong)</label><input id="imp-default-pw" type="text" placeholder="mis. fostra123 (min 4 karakter)" /></div>' +
          '<div class="field"><label for="imp-dup-mode">Jika Username Sudah Ada</label><select id="imp-dup-mode"><option value="skip">Lewati akun yang sudah ada</option><option value="update">Perbarui data akun yang sudah ada</option></select></div>' +
          '<div class="field"><label for="imp-has-header">Baris Pertama</label><select id="imp-has-header"><option value="auto">Deteksi otomatis judul kolom</option><option value="yes">Judul kolom (header)</option><option value="no">Langsung data akun</option></select></div>' +
        '</div>' +

        '<div id="imp-preview-wrap" class="hidden" style="display:flex;flex-direction:column;gap:10px;">' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">' +
            '<div id="imp-summary" class="import-summary"></div>' +
            '<span id="imp-source" class="mono-dim"></span>' +
          '</div>' +
          '<div class="table-wrap" style="max-height:240px;overflow:auto;">' +
            '<table class="admin-table"><thead><tr><th>Baris</th><th>Nama / Julukan</th><th>Username</th><th>Email / No. HP / Alamat</th><th>Status</th><th>Catatan</th></tr></thead>' +
            '<tbody id="imp-preview-body"></tbody></table>' +
          '</div>' +
        '</div>' +

        '<div class="modal-foot">' +
          '<button type="button" class="btn btn-ghost" id="imp-cancel">Batal</button>' +
          '<button type="button" class="btn btn-primary" id="imp-submit" disabled>Impor 0 Akun</button>' +
        '</div>' +
      '</div>';

    openSubModal('Impor Akun Massal dari Excel / CSV', html, function (body) {
      var dropzone = body.querySelector('#imp-dropzone');
      var fileInput = body.querySelector('#imp-file');
      var sheetRow = body.querySelector('#imp-sheet-row');
      var sheetSelect = body.querySelector('#imp-sheet-select');
      var pasteEl = body.querySelector('#imp-paste');
      var defPwEl = body.querySelector('#imp-default-pw');
      var dupModeEl = body.querySelector('#imp-dup-mode');
      var headerEl = body.querySelector('#imp-has-header');
      var prevWrap = body.querySelector('#imp-preview-wrap');
      var prevBody = body.querySelector('#imp-preview-body');
      var sumEl = body.querySelector('#imp-summary');
      var srcEl = body.querySelector('#imp-source');
      var submitBtn = body.querySelector('#imp-submit');

      function refreshPreview() {
        var headerOpt = headerEl.value === 'auto' ? 'auto' : (headerEl.value === 'yes');
        var result = analyzeImportRows(currentMatrix, {
          defaultPw: defPwEl.value,
          dupMode: dupModeEl.value,
          hasHeader: headerOpt
        });
        currentItems = result.items;

        if (currentItems.length === 0) {
          prevWrap.classList.add('hidden');
          submitBtn.disabled = true;
          submitBtn.textContent = 'Impor 0 Akun';
          return;
        }
        prevWrap.classList.remove('hidden');
        var cNew = 0, cUpd = 0, cSkip = 0, cErr = 0;
        currentItems.forEach(function (it) {
          if (it.status === 'new') cNew++;
          else if (it.status === 'update') cUpd++;
          else if (it.status === 'skip') cSkip++;
          else cErr++;
        });
        sumEl.innerHTML =
          '<span class="mini-badge ok">' + cNew + ' Baru</span>' +
          (cUpd ? '<span class="mini-badge member">' + cUpd + ' Update</span>' : '') +
          (cSkip ? '<span class="mini-badge warn">' + cSkip + ' Lewati</span>' : '') +
          (cErr ? '<span class="mini-badge banned">' + cErr + ' Error</span>' : '');
        srcEl.textContent = sourceLabel + (result.headerDetected ? ' · Header terdeteksi' : ' · Tanpa header (urutan default)');

        prevBody.innerHTML = currentItems.slice(0, 200).map(function (it) {
          var badgeCls = it.status === 'new' ? 'ok' : it.status === 'update' ? 'member' : it.status === 'skip' ? 'warn' : 'banned';
          var label = it.status === 'new' ? 'BARU' : it.status === 'update' ? 'UPDATE' : it.status === 'skip' ? 'LEWATI' : 'ERROR';
          var infoLines = [];
          if (it.email) infoLines.push('<div class="mono-dim" style="color:var(--text-secondary);">' + C.escapeHtml(it.email) + '</div>');
          if (it.phone) infoLines.push('<div class="mono-dim">' + C.escapeHtml(it.phone) + '</div>');
          if (it.address) infoLines.push('<div style="font-size:11px;color:var(--text-muted);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + C.escapeHtml(it.address) + '</div>');
          return '<tr>' +
            '<td class="mono-dim">' + it.lineNo + '</td>' +
            '<td><div class="cell-user"><div class="avatar avatar-sm" style="background:' + it.color + ';width:24px;height:24px;font-size:11px;">' + C.escapeHtml((it.displayName || '?').charAt(0)) + '</div><div><div>' + C.escapeHtml(it.displayName || '-') + '</div>' + (it.nickname ? '<div class="mono-dim">' + C.escapeHtml(it.nickname) + '</div>' : '') + '</div></div></td>' +
            '<td class="mono-dim">@' + C.escapeHtml(it.username || '-') + '</td>' +
            '<td>' + (infoLines.length ? infoLines.join('') : '<span class="mono-dim">-</span>') + '</td>' +
            '<td><span class="mini-badge ' + badgeCls + '">' + label + '</span></td>' +
            '<td style="font-size:11.5px;color:' + (it.status === 'error' ? '#fda4af' : 'var(--text-muted)') + ';">' + C.escapeHtml(it.note || '-') + '</td>' +
          '</tr>';
        }).join('') + (currentItems.length > 200 ? '<tr><td colspan="6" class="mono-dim" style="text-align:center;">Menampilkan 200 dari ' + currentItems.length + ' baris (semua baris tetap diproses).</td></tr>' : '');

        var actionable = cNew + cUpd;
        submitBtn.disabled = actionable === 0;
        submitBtn.textContent = actionable > 0
          ? 'Impor ' + actionable + ' Akun' + (cUpd && cNew ? ' (' + cNew + ' baru, ' + cUpd + ' update)' : '')
          : 'Impor 0 Akun';
      }

      function handleFile(file) {
        if (!file) return;
        var ext = (file.name.split('.').pop() || '').toLowerCase();
        body.querySelector('#imp-drop-title').textContent = 'Membaca: ' + file.name + '...';
        if (ext === 'xlsx') {
          var reader = new FileReader();
          reader.onload = function (e) {
            try {
              parseXlsxWorkbook(e.target.result).then(function (parsedSheets) {
                sheets = parsedSheets;
                if (sheets.length > 1) {
                  sheetRow.classList.remove('hidden');
                  sheetSelect.innerHTML = sheets.map(function (sh, i) {
                    return '<option value="' + i + '">' + C.escapeHtml(sh.name) + ' (' + sh.rows.length + ' baris)</option>';
                  }).join('');
                } else {
                  sheetRow.classList.add('hidden');
                }
                currentMatrix = sheets[0] ? sheets[0].rows : [];
                sourceLabel = file.name + ' · ' + (sheets[0] ? sheets[0].name : '');
                body.querySelector('#imp-drop-title').textContent = '✓ ' + file.name + ' (' + currentMatrix.length + ' baris)';
                pasteEl.value = '';
                refreshPreview();
              }).catch(function (err) {
                body.querySelector('#imp-drop-title').textContent = 'Pilih atau seret file Excel (.xlsx) / CSV (.csv, .tsv) ke sini';
                C.toast('Gagal membaca .xlsx: ' + err.message, 'error');
              });
            } catch (err) {
              body.querySelector('#imp-drop-title').textContent = 'Pilih atau seret file Excel (.xlsx) / CSV (.csv, .tsv) ke sini';
              C.toast('File .xlsx tidak valid: ' + err.message, 'error');
            }
          };
          reader.readAsArrayBuffer(file);
        } else if (ext === 'xls') {
          body.querySelector('#imp-drop-title').textContent = 'Pilih atau seret file Excel (.xlsx) / CSV (.csv, .tsv) ke sini';
          C.toast('Format .xls lama tidak didukung langsung. Simpan ulang sebagai .xlsx / .csv di Excel, atau copy-paste selnya.', 'error');
        } else {
          var rText = new FileReader();
          rText.onload = function (e) {
            sheets = [];
            sheetRow.classList.add('hidden');
            currentMatrix = parseDelimitedText(e.target.result);
            sourceLabel = file.name;
            body.querySelector('#imp-drop-title').textContent = '✓ ' + file.name + ' (' + currentMatrix.length + ' baris)';
            pasteEl.value = '';
            refreshPreview();
          };
          rText.readAsText(file, 'utf-8');
        }
      }

      body.querySelector('#imp-dl-xlsx').addEventListener('click', function () {
        downloadBlob(buildTemplateXlsxBlob(), 'template-akun-fostra.xlsx');
        C.toast('Template Excel (.xlsx) berhasil diunduh!', 'success');
      });
      body.querySelector('#imp-dl-csv').addEventListener('click', function () {
        downloadBlob(buildTemplateCsvBlob(), 'template-akun-fostra.csv');
        C.toast('Template CSV (.csv) berhasil diunduh!', 'success');
      });

      dropzone.addEventListener('click', function () { fileInput.click(); });
      dropzone.addEventListener('dragover', function (ev) { ev.preventDefault(); dropzone.classList.add('dragover'); });
      dropzone.addEventListener('dragleave', function () { dropzone.classList.remove('dragover'); });
      dropzone.addEventListener('drop', function (ev) {
        ev.preventDefault();
        dropzone.classList.remove('dragover');
        if (ev.dataTransfer && ev.dataTransfer.files[0]) handleFile(ev.dataTransfer.files[0]);
      });
      fileInput.addEventListener('change', function (ev) {
        if (ev.target.files[0]) handleFile(ev.target.files[0]);
      });
      sheetSelect.addEventListener('change', function () {
        var idx = parseInt(sheetSelect.value, 10) || 0;
        var sh = sheets[idx];
        if (!sh) return;
        currentMatrix = sh.rows;
        sourceLabel = sourceLabel.split(' · ')[0] + ' · ' + sh.name;
        refreshPreview();
      });
      pasteEl.addEventListener('input', function () {
        if (pasteEl.value.trim()) {
          sheets = [];
          sheetRow.classList.add('hidden');
          currentMatrix = parseDelimitedText(pasteEl.value);
          sourceLabel = 'Tempel manual';
          body.querySelector('#imp-drop-title').textContent = 'Pilih atau seret file Excel (.xlsx) / CSV (.csv, .tsv) ke sini';
          refreshPreview();
        } else if (sourceLabel === 'Tempel manual') {
          currentMatrix = [];
          refreshPreview();
        }
      });
      defPwEl.addEventListener('input', refreshPreview);
      dupModeEl.addEventListener('change', refreshPreview);
      headerEl.addEventListener('change', refreshPreview);

      body.querySelector('#imp-cancel').addEventListener('click', closeSubModal);
      submitBtn.addEventListener('click', function () {
        var st = C.getState();
        var added = 0, updated = 0, skipped = 0, errors = 0;
        var now = Date.now();
        currentItems.forEach(function (it) {
          if (it.status === 'new') {
            st.users.push({
              id: C.uid('u'),
              username: it.username,
              displayName: it.displayName,
              passwordHash: global.FostraCrypto.hashPassword(it.password),
              role: 'member',
              badge: '',
              email: it.email,
              phone: it.phone,
              address: it.address,
              nickname: it.nickname,
              bio: it.bio,
              color: it.color,
              avatar: '',
              status: 'offline',
              banned: false,
              banReason: '',
              createdAt: now,
              lastSeen: now
            });
            added++;
          } else if (it.status === 'update' && it.existingId) {
            var u = C.getUserById(it.existingId);
            if (u) {
              u.displayName = it.displayName;
              if (it.email) u.email = it.email;
              if (it.phone) u.phone = it.phone;
              if (it.address) u.address = it.address;
              if (it.nickname) u.nickname = it.nickname;
              if (it.bio) u.bio = it.bio;
              if (it.hasExplicitColor) u.color = it.color;
              if (it.rawPasswordProvided && it.password.length >= 4) {
                u.passwordHash = global.FostraCrypto.hashPassword(it.password);
              }
              updated++;
            }
          } else if (it.status === 'skip') skipped++;
          else errors++;
        });

        if (added === 0 && updated === 0) {
          C.toast('Tidak ada akun yang bisa diimpor.', 'error');
          return;
        }
        persist('ADMIN', 'Impor akun Excel/CSV: ' + added + ' baru, ' + updated + ' diperbarui, ' + skipped + ' dilewati, ' + errors + ' error.');
        closeSubModal();
        C.toast('Impor selesai: ' + added + ' akun baru' + (updated ? ', ' + updated + ' diperbarui' : '') + '!', 'success');
      });
    }, { wide: true });
  }

  /* ── 3. Channels Management ───────────────────────────── */
  function renderChannels(box) {
    var s = C.getState();
    box.innerHTML =
      '<div class="panel-card">' +
        '<div class="panel-toolbar"><span class="mono-dim">Total ' + s.channels.length + ' saluran aktif</span>' +
          '<button id="adm-btn-add-ch" class="btn btn-primary btn-sm" type="button">+ Buat Saluran Baru</button></div>' +
        '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Saluran</th><th>Deskripsi</th><th>Pesan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
        s.channels.map(function (c, i) {
          var cnt = s.messages.filter(function (m) { return m.roomId === c.id; }).length;
          return '<tr>' +
            '<td><strong>' + C.escapeHtml(c.icon || '#') + ' ' + C.escapeHtml(c.name) + '</strong></td>' +
            '<td style="color:var(--text-secondary);max-width:240px;">' + C.escapeHtml(c.description || '-') + '</td>' +
            '<td class="mono-dim">' + cnt + '</td>' +
            '<td>' + (c.locked ? '<span class="mini-badge banned">TERKUNCI</span>' : c.readOnly ? '<span class="mini-badge warn">READ-ONLY</span>' : '<span class="mini-badge ok">TERBUKA</span>') + '</td>' +
            '<td><div class="row-actions">' +
              '<button class="btn btn-ghost btn-sm" data-move-up="' + i + '" ' + (i === 0 ? 'disabled' : '') + '>↑</button>' +
              '<button class="btn btn-ghost btn-sm" data-move-dn="' + i + '" ' + (i === s.channels.length - 1 ? 'disabled' : '') + '>↓</button>' +
              '<button class="btn btn-ghost btn-sm" data-edit-ch="' + c.id + '">Edit</button>' +
              '<button class="btn btn-ghost btn-sm" data-clear-ch="' + c.id + '">Bersihkan</button>' +
              '<button class="btn btn-danger btn-sm" data-del-ch="' + c.id + '">Hapus</button>' +
            '</div></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>' +
      '</div>';

    document.getElementById('adm-btn-add-ch').addEventListener('click', function () { openChannelForm(null); });
    box.querySelectorAll('[data-edit-ch]').forEach(function (b) {
      b.addEventListener('click', function () { openChannelForm(C.getChannelById(b.getAttribute('data-edit-ch'))); });
    });
    box.querySelectorAll('[data-move-up]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = parseInt(b.getAttribute('data-move-up'), 10);
        if (i <= 0) return;
        var arr = C.getState().channels;
        var tmp = arr[i - 1]; arr[i - 1] = arr[i]; arr[i] = tmp;
        persist('ADMIN', 'Mengubah urutan saluran');
      });
    });
    box.querySelectorAll('[data-move-dn]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = parseInt(b.getAttribute('data-move-dn'), 10);
        var arr = C.getState().channels;
        if (i >= arr.length - 1) return;
        var tmp = arr[i + 1]; arr[i + 1] = arr[i]; arr[i] = tmp;
        persist('ADMIN', 'Mengubah urutan saluran');
      });
    });
    box.querySelectorAll('[data-clear-ch]').forEach(function (b) {
      b.addEventListener('click', function () {
        var ch = C.getChannelById(b.getAttribute('data-clear-ch'));
        if (!ch || !confirm('Kosongkan semua pesan di #' + ch.name + '?')) return;
        var st = C.getState();
        st.messages = st.messages.filter(function (m) { return m.roomId !== ch.id; });
        persist('ADMIN', 'Mengosongkan semua pesan di saluran #' + ch.name);
        C.toast('Semua pesan #' + ch.name + ' dihapus', 'info');
      });
    });
    box.querySelectorAll('[data-del-ch]').forEach(function (b) {
      b.addEventListener('click', function () {
        var st = C.getState();
        var ch = C.getChannelById(b.getAttribute('data-del-ch'));
        if (!ch) return;
        if (st.channels.length <= 1) { C.toast('Minimal harus ada 1 saluran.', 'error'); return; }
        if (!confirm('Hapus saluran #' + ch.name + ' beserta semua pesannya?')) return;
        st.channels = st.channels.filter(function (x) { return x.id !== ch.id; });
        st.messages = st.messages.filter(function (m) { return m.roomId !== ch.id; });
        if (C.getActiveRoomId() === ch.id) C.setActiveRoomId(st.channels[0].id);
        persist('ADMIN', 'Menghapus saluran #' + ch.name);
        C.toast('Saluran dihapus', 'success');
      });
    });
  }

  function openChannelForm(ch) {
    var isEdit = !!ch;
    openSubModal(isEdit ? 'Edit Saluran #' + ch.name : 'Buat Saluran Baru',
      '<form id="sub-ch-form" style="display:flex;flex-direction:column;gap:12px;">' +
        '<div class="admin-grid-2" style="gap:10px;">' +
          '<div class="field"><label>Ikon (Emoji)</label><input id="sc-icon" maxlength="4" value="' + C.escapeHtml(isEdit ? ch.icon : '💬') + '" /></div>' +
          '<div class="field"><label>Nama Saluran</label><input id="sc-name" required maxlength="28" value="' + C.escapeHtml(isEdit ? ch.name : '') + '" placeholder="mis. event-gen14" /></div>' +
        '</div>' +
        '<div class="field"><label>Deskripsi</label><input id="sc-desc" maxlength="140" value="' + C.escapeHtml(isEdit ? (ch.description || '') : '') + '" /></div>' +
        '<div class="toggle-row"><div class="toggle-info"><strong>Mode Read-Only</strong><span>Hanya admin & moderator yang bisa kirim pesan</span></div><label class="switch"><input id="sc-ro" type="checkbox"' + (isEdit && ch.readOnly ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="toggle-row"><div class="toggle-info"><strong>Kunci Saluran</strong><span>Hentikan seluruh aktivitas pengiriman pesan</span></div><label class="switch"><input id="sc-lock" type="checkbox"' + (isEdit && ch.locked ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="modal-foot"><button type="button" class="btn btn-ghost" id="sc-cancel">Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div>' +
      '</form>',
      function (body) {
        body.querySelector('#sc-cancel').onclick = closeSubModal;
        body.querySelector('#sub-ch-form').addEventListener('submit', function (ev) {
          ev.preventDefault();
          var st = C.getState();
          var icon = body.querySelector('#sc-icon').value.trim() || '#';
          var name = body.querySelector('#sc-name').value.trim().toLowerCase().replace(/\s+/g, '-');
          var desc = body.querySelector('#sc-desc').value.trim();
          var ro = body.querySelector('#sc-ro').checked;
          var locked = body.querySelector('#sc-lock').checked;

          if (isEdit) {
            ch.icon = icon; ch.name = name; ch.description = desc; ch.readOnly = ro; ch.locked = locked;
            persist('ADMIN', 'Mengedit saluran #' + name);
            C.toast('Saluran diperbarui', 'success');
          } else {
            st.channels.push({ id: C.uid('c'), name: name, icon: icon, description: desc, readOnly: ro, locked: locked });
            persist('ADMIN', 'Membuat saluran baru #' + name);
            C.toast('Saluran #' + name + ' dibuat!', 'success');
          }
          closeSubModal();
        });
      });
  }

  /* ── 4. Message Moderation & System Broadcast ─────────── */
  function renderMessagesTab(box) {
    var s = C.getState();
    var q = msgSearch.trim().toLowerCase();
    var filtered = s.messages.slice().sort(function (a, b) { return b.createdAt - a.createdAt; }).filter(function (m) {
      if (msgRoomFilter !== 'all' && m.roomId !== msgRoomFilter) return false;
      if (!q) return true;
      return (m.text || '').toLowerCase().includes(q);
    }).slice(0, 80);

    box.innerHTML =
      '<div class="panel-card"><h3>Siarkan Pesan Sistem Resmi</h3>' +
        '<div style="display:flex;flex-wrap:wrap;gap:10px;">' +
          '<select id="adm-bc-room" class="search-inline" style="min-width:170px;">' +
            s.channels.map(function (c) { return '<option value="' + c.id + '">' + C.escapeHtml(c.icon + ' ' + c.name) + '</option>'; }).join('') +
            '<option value="__ALL__">📢 Semua Saluran</option>' +
          '</select>' +
          '<input id="adm-bc-text" class="search-inline" style="flex:1;min-width:220px;" placeholder="Tulis pesan siaran sistem resmi..." />' +
          '<button id="adm-bc-send" class="btn btn-primary btn-sm" type="button">Kirim Siaran</button>' +
        '</div>' +
      '</div>' +
      '<div class="panel-card">' +
        '<div class="panel-toolbar">' +
          '<input id="adm-msg-search" class="search-inline" placeholder="Cari isi pesan..." value="' + C.escapeHtml(msgSearch) + '" />' +
          '<select id="adm-msg-room" class="search-inline" style="min-width:170px;">' +
            '<option value="all">Semua Ruang</option>' +
            s.channels.map(function (c) { return '<option value="' + c.id + '"' + (msgRoomFilter === c.id ? ' selected' : '') + '>' + C.escapeHtml(c.icon + ' ' + c.name) + '</option>'; }).join('') +
          '</select>' +
        '</div>' +
        '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Ruang</th><th>Pengirim</th><th>Pesan</th><th>Waktu</th><th>Aksi</th></tr></thead><tbody>' +
        filtered.map(function (m) {
          var ch = C.getChannelById(m.roomId);
          var u = C.getUserById(m.userId);
          return '<tr>' +
            '<td><span class="mini-badge">' + C.escapeHtml(ch ? ch.name : 'DM') + '</span></td>' +
            '<td>' + (m.system ? '<strong>SISTEM</strong>' : C.escapeHtml(u ? u.displayName : 'Pengguna')) + '</td>' +
            '<td style="max-width:300px;word-break:break-word;">' + C.escapeHtml((m.text || '[gambar]').slice(0, 120)) + (m.pinned ? ' <span class="mini-badge member">PIN</span>' : '') + '</td>' +
            '<td class="mono-dim">' + C.formatFullDateTime(m.createdAt) + '</td>' +
            '<td><div class="row-actions">' +
              '<button class="btn btn-ghost btn-sm" data-pin-m="' + m.id + '">' + (m.pinned ? 'Unpin' : 'Pin') + '</button>' +
              '<button class="btn btn-danger btn-sm" data-del-m="' + m.id + '">Hapus</button>' +
            '</div></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>' +
      '</div>';

    document.getElementById('adm-bc-send').addEventListener('click', function () {
      var text = document.getElementById('adm-bc-text').value.trim();
      var target = document.getElementById('adm-bc-room').value;
      if (!text) return;
      var st = C.getState();
      var rooms = target === '__ALL__' ? st.channels.map(function (c) { return c.id; }) : [target];
      rooms.forEach(function (rid) {
        st.messages.push({
          id: C.uid('m'), roomId: rid, userId: null, text: text,
          image: null, replyTo: null, reactions: {}, pinned: false,
          edited: false, system: true, createdAt: Date.now()
        });
      });
      persist('BROADCAST', 'Siaran sistem dikirim ke ' + (target === '__ALL__' ? 'semua saluran' : target));
      C.toast('Siaran berhasil dikirim!', 'success');
    });

    document.getElementById('adm-msg-search').addEventListener('input', function (ev) {
      msgSearch = ev.target.value;
      renderMessagesTab(box);
      var el = document.getElementById('adm-msg-search'); el.focus(); el.setSelectionRange(el.value.length, el.value.length);
    });
    document.getElementById('adm-msg-room').addEventListener('change', function (ev) {
      msgRoomFilter = ev.target.value;
      renderMessagesTab(box);
    });
    box.querySelectorAll('[data-pin-m]').forEach(function (b) {
      b.addEventListener('click', function () {
        var m = C.getState().messages.find(function (x) { return x.id === b.getAttribute('data-pin-m'); });
        if (!m) return;
        m.pinned = !m.pinned;
        persist('MOD', (m.pinned ? 'Menyematkan' : 'Melepas sematan') + ' pesan ' + m.id);
      });
    });
    box.querySelectorAll('[data-del-m]').forEach(function (b) {
      b.addEventListener('click', function () {
        var st = C.getState();
        st.messages = st.messages.filter(function (x) { return x.id !== b.getAttribute('data-del-m'); });
        persist('MOD', 'Admin menghapus pesan.');
        C.toast('Pesan dihapus', 'info');
      });
    });
  }

  /* ── 5. Appearance, Announcement & Intro Controls ─────── */
  function renderAppearance(box) {
    var st = C.getState().settings;
    box.innerHTML =
      '<div class="panel-card"><h3>Identitas Aplikasi & Pengumuman Global</h3>' +
        '<div class="admin-grid-2" style="gap:12px;">' +
          '<div class="field"><label>Nama Aplikasi</label><input id="ap-name" value="' + C.escapeHtml(st.appName) + '" /></div>' +
          '<div class="field"><label>Subjudul Sidebar</label><input id="ap-sub" value="' + C.escapeHtml(st.appSubtitle) + '" /></div>' +
        '</div>' +
        '<div class="field"><label>Teks Sambutan Halaman Login</label><input id="ap-welcome" value="' + C.escapeHtml(st.welcomeText) + '" /></div>' +
        '<div class="toggle-row"><div class="toggle-info"><strong>Tampilkan Banner Pengumuman Global</strong><span>Muncul di atas ruang chat semua anggota</span></div><label class="switch"><input id="ap-ann-on" type="checkbox"' + (st.announcementEnabled ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="admin-grid-2" style="gap:12px;">' +
          '<div class="field"><label>Isi Pengumuman</label><input id="ap-ann-text" value="' + C.escapeHtml(st.announcementText) + '" /></div>' +
          '<div class="field"><label>Gaya Warna Banner</label><select id="ap-ann-type">' +
            '<option value="info"' + (st.announcementType === 'info' ? ' selected' : '') + '>Info (Aksen)</option>' +
            '<option value="success"' + (st.announcementType === 'success' ? ' selected' : '') + '>Sukses (Hijau)</option>' +
            '<option value="warning"' + (st.announcementType === 'warning' ? ' selected' : '') + '>Peringatan (Kuning)</option>' +
            '<option value="danger"' + (st.announcementType === 'danger' ? ' selected' : '') + '>Penting (Merah)</option>' +
          '</select></div>' +
        '</div>' +
        '<div class="toggle-row"><div class="toggle-info"><strong>Pengumuman Dapat Ditutup Anggota</strong><span>Jika mati, banner akan selalu tampil</span></div><label class="switch"><input id="ap-ann-dis" type="checkbox"' + (st.announcementDismissible ? ' checked' : '') + '><span class="slider"></span></label></div>' +
      '</div>' +

      '<div class="panel-card"><h3>Tema Warna Digital</h3>' +
        '<div class="preset-grid">' +
          C.THEME_PRESETS.map(function (p) {
            return '<button type="button" class="preset-card' + (st.themeId === p.id ? ' active' : '') + '" data-preset="' + p.id + '">' +
              '<span class="preset-dot" style="background:linear-gradient(135deg,' + p.accent + ',' + p.accent2 + ')"></span>' +
              '<span>' + p.name + '</span></button>';
          }).join('') +
        '</div>' +
        '<div class="admin-grid-2" style="gap:12px;">' +
          '<div class="field"><label>Warna Aksen Utama (Custom)</label><input id="ap-accent" type="color" value="' + C.escapeHtml(st.accent) + '" style="height:42px;padding:4px;" /></div>' +
          '<div class="field"><label>Warna Gradien Sekunder (Custom)</label><input id="ap-accent2" type="color" value="' + C.escapeHtml(st.accent2) + '" style="height:42px;padding:4px;" /></div>' +
        '</div>' +
      '</div>' +

      '<div class="panel-card"><h3>Kontrol Animasi Intro Logo</h3>' +
        '<div class="toggle-row"><div class="toggle-info"><strong>Aktifkan Intro Animasi</strong><span>Putar animasi logo FOSTRA saat aplikasi dibuka</span></div><label class="switch"><input id="ap-in-on" type="checkbox"' + (st.introEnabled ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="toggle-row"><div class="toggle-info"><strong>Izinkan Tombol Lewati Intro</strong><span>Pengguna bisa melompati animasi</span></div><label class="switch"><input id="ap-in-skip" type="checkbox"' + (st.introAllowSkip ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="toggle-row"><div class="toggle-info"><strong>Efek Partikel & Grid Digital</strong><span>Aktifkan jaringan node bercahaya di background</span></div><label class="switch"><input id="ap-in-part" type="checkbox"' + (st.introParticles !== false ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="field"><label>Durasi Animasi Intro</label><select id="ap-in-dur">' +
          '<option value="fast"' + (st.introDuration === 'fast' ? ' selected' : '') + '>Cepat (~2.8 detik)</option>' +
          '<option value="normal"' + (st.introDuration === 'normal' ? ' selected' : '') + '>Normal (~4.2 detik)</option>' +
          '<option value="cinematic"' + (st.introDuration === 'cinematic' ? ' selected' : '') + '>Sinematik (~5.5 detik)</option>' +
        '</select></div>' +
        '<div style="display:flex;gap:10px;justify-content:flex-end;">' +
          '<button id="ap-test-intro" class="btn btn-ghost" type="button">▶ Uji Animasi Intro</button>' +
          '<button id="ap-save" class="btn btn-primary" type="button">Simpan Tampilan</button>' +
        '</div>' +
      '</div>';

    box.querySelectorAll('[data-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pid = btn.getAttribute('data-preset');
        var p = C.THEME_PRESETS.find(function (x) { return x.id === pid; });
        if (!p) return;
        st.themeId = p.id; st.accent = p.accent; st.accent2 = p.accent2;
        persist('SETTINGS', 'Mengganti tema warna ke ' + p.name);
        C.toast('Tema ' + p.name + ' diterapkan!', 'success');
      });
    });

    document.getElementById('ap-save').addEventListener('click', function () {
      st.appName = document.getElementById('ap-name').value.trim() || 'FOSTRA';
      st.appSubtitle = document.getElementById('ap-sub').value.trim() || 'GEN 14 · SOCIAL';
      st.welcomeText = document.getElementById('ap-welcome').value.trim();
      st.announcementEnabled = document.getElementById('ap-ann-on').checked;
      st.announcementText = document.getElementById('ap-ann-text').value.trim();
      st.announcementType = document.getElementById('ap-ann-type').value;
      st.announcementDismissible = document.getElementById('ap-ann-dis').checked;
      st.accent = document.getElementById('ap-accent').value;
      st.accent2 = document.getElementById('ap-accent2').value;
      st.introEnabled = document.getElementById('ap-in-on').checked;
      st.introAllowSkip = document.getElementById('ap-in-skip').checked;
      st.introParticles = document.getElementById('ap-in-part').checked;
      st.introDuration = document.getElementById('ap-in-dur').value;
      if (global.FostraChat) global.FostraChat.resetAnnouncementDismiss();
      persist('SETTINGS', 'Menyimpan pengaturan tampilan & intro.');
      C.toast('Pengaturan tampilan disimpan!', 'success');
    });

    document.getElementById('ap-test-intro').addEventListener('click', function () {
      C.playIntro(function () {}, true);
    });
  }

  /* ── 6. Security, System Rules & Hidden Access PIN ────── */
  function renderSecurity(box) {
    var st = C.getState().settings;
    box.innerHTML =
      '<div class="panel-card"><h3>Aturan Akses & Moderasi Global</h3>' +
        '<div class="toggle-row"><div class="toggle-info"><strong>Mode Pemeliharaan (Maintenance)</strong><span>Blokir login sementara bagi pengguna non-admin</span></div><label class="switch"><input id="sec-maint" type="checkbox"' + (st.maintenanceMode ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="field"><label>Pesan Pemeliharaan</label><input id="sec-maint-msg" value="' + C.escapeHtml(st.maintenanceMessage) + '" /></div>' +
        '<div class="toggle-row"><div class="toggle-info"><strong>Izinkan Pendaftaran Mandiri</strong><span>Bila mati, hanya akun terdaftar dari admin yang dapat masuk</span></div><label class="switch"><input id="sec-reg" type="checkbox"' + (st.allowRegistration ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="toggle-row"><div class="toggle-info"><strong>Kunci Chat Global (Read-Only)</strong><span>Membekukan pengiriman pesan di seluruh ruang chat</span></div><label class="switch"><input id="sec-ro" type="checkbox"' + (st.globalReadOnly ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="admin-grid-2" style="gap:12px;">' +
          '<div class="field"><label>Slow Mode (detik jeda antar pesan)</label><select id="sec-slow">' +
            [0, 3, 5, 10, 30, 60].map(function (v) {
              return '<option value="' + v + '"' + (Number(st.slowModeSec) === v ? ' selected' : '') + '>' + (v === 0 ? 'Nonaktif' : v + ' detik') + '</option>';
            }).join('') +
          '</select></div>' +
          '<div class="field"><label>Maksimal Panjang Karakter Pesan</label><input id="sec-maxlen" type="number" min="50" max="5000" value="' + (st.maxMessageLength || 2000) + '" /></div>' +
        '</div>' +
        '<div class="admin-grid-2" style="gap:12px;">' +
          '<div class="field"><label>Filter Kata Terlarang (pisahkan koma)</label><input id="sec-filter" placeholder="mis. kasar1, spam2" value="' + C.escapeHtml(st.wordFilterList || '') + '" /></div>' +
          '<div class="field"><label>Tindakan Filter</label><select id="sec-fmode">' +
            '<option value="censor"' + (st.wordFilterMode === 'censor' ? ' selected' : '') + '>Sensor otomatis (***)</option>' +
            '<option value="block"' + (st.wordFilterMode === 'block' ? ' selected' : '') + '>Blokir pesan</option>' +
          '</select></div>' +
        '</div>' +
        '<div class="toggle-row"><div class="toggle-info"><strong>Trigger Rahasia: Ketuk Logo 5×</strong><span>Membuka gerbang kode akses saat logo diketuk cepat 5 kali</span></div><label class="switch"><input id="sec-tap" type="checkbox"' + (st.hiddenLogoTapEnabled !== false ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="toggle-row"><div class="toggle-info"><strong>Trigger Rahasia: Shortcut Ctrl + Shift + A</strong><span>Pintasan keyboard tersembunyi untuk membuka panel</span></div><label class="switch"><input id="sec-key" type="checkbox"' + (st.hiddenShortcutEnabled !== false ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div style="display:flex;justify-content:flex-end;"><button id="sec-save" class="btn btn-primary" type="button">Simpan Kebijakan Sistem</button></div>' +
      '</div>' +

      '<div class="panel-card"><h3>Ubah Kode Akses (PIN) Admin</h3>' +
        '<div class="admin-grid-2" style="gap:12px;">' +
          '<div class="field"><label>PIN Lama (6 digit)</label><input id="pin-old" type="password" inputmode="numeric" maxlength="6" placeholder="••••••" /></div>' +
          '<div class="field"><label>PIN Baru (6 digit angka)</label><input id="pin-new" type="password" inputmode="numeric" maxlength="6" placeholder="••••••" /></div>' +
        '</div>' +
        '<div class="field"><label>Konfirmasi PIN Baru</label><input id="pin-conf" type="password" inputmode="numeric" maxlength="6" placeholder="••••••" /></div>' +
        '<div style="display:flex;justify-content:flex-end;"><button id="pin-save" class="btn btn-ghost" type="button">Perbarui PIN</button></div>' +
      '</div>';

    document.getElementById('sec-save').addEventListener('click', function () {
      st.maintenanceMode = document.getElementById('sec-maint').checked;
      st.maintenanceMessage = document.getElementById('sec-maint-msg').value.trim();
      st.allowRegistration = document.getElementById('sec-reg').checked;
      st.globalReadOnly = document.getElementById('sec-ro').checked;
      st.slowModeSec = parseInt(document.getElementById('sec-slow').value, 10) || 0;
      st.maxMessageLength = Math.max(50, Math.min(5000, parseInt(document.getElementById('sec-maxlen').value, 10) || 2000));
      st.wordFilterList = document.getElementById('sec-filter').value;
      st.wordFilterMode = document.getElementById('sec-fmode').value;
      st.hiddenLogoTapEnabled = document.getElementById('sec-tap').checked;
      st.hiddenShortcutEnabled = document.getElementById('sec-key').checked;
      persist('SECURITY', 'Memperbarui kebijakan keamanan & sistem.');
      C.toast('Kebijakan sistem diperbarui!', 'success');
    });

    document.getElementById('pin-save').addEventListener('click', function () {
      var oldPin = document.getElementById('pin-old').value.trim();
      var newPin = document.getElementById('pin-new').value.trim();
      var conf = document.getElementById('pin-conf').value.trim();
      if (global.FostraCrypto.hashPin(oldPin) !== st.adminPinHash) {
        C.toast('PIN lama tidak sesuai.', 'error'); return;
      }
      if (!/^\d{6}$/.test(newPin)) {
        C.toast('PIN baru harus tepat 6 digit angka.', 'error'); return;
      }
      if (newPin !== conf) {
        C.toast('Konfirmasi PIN baru tidak cocok.', 'error'); return;
      }
      st.adminPinHash = global.FostraCrypto.hashPin(newPin);
      document.getElementById('pin-old').value = '';
      document.getElementById('pin-new').value = '';
      document.getElementById('pin-conf').value = '';
      persist('SECURITY', 'Kode akses admin (PIN) berhasil diubah.');
      C.toast('PIN admin berhasil diperbarui!', 'success');
    });
  }

  /* ── 7. Audit Logs ────────────────────────────────────── */
  function renderLogs(box) {
    var logs = C.getState().logs;
    box.innerHTML =
      '<div class="panel-card">' +
        '<div class="panel-toolbar"><span class="mono-dim">' + logs.length + ' catatan aktivitas tersimpan</span>' +
          '<button id="adm-clear-logs" class="btn btn-danger btn-sm" type="button">Bersihkan Log</button></div>' +
        '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Waktu</th><th>Kategori</th><th>Detail</th></tr></thead><tbody>' +
        logs.map(function (l) {
          return '<tr><td class="mono-dim">' + C.formatFullDateTime(l.ts) + '</td><td><span class="mini-badge">' + C.escapeHtml(l.type) + '</span></td><td>' + C.escapeHtml(l.message) + '</td></tr>';
        }).join('') +
        '</tbody></table></div>' +
      '</div>';

    document.getElementById('adm-clear-logs').addEventListener('click', function () {
      if (!confirm('Hapus semua log aktivitas?')) return;
      C.getState().logs = [];
      persist('ADMIN', 'Log aktivitas dibersihkan.');
      C.toast('Log dibersihkan', 'info');
    });
  }

  /* ── 8. Database SQLite, SQL Dump & Console ────────────── */
  function renderBackup(box) {
    var st = C.getState();
    var dbStats = global.FostraDB ? global.FostraDB.getStats(st) : {
      mode: 'localstorage',
      info: { engine: 'localStorage', file: 'Browser Storage' },
      bytes: 0,
      tables: []
    };
    var sizeKb = (dbStats.bytes / 1024).toFixed(1);
    var isSrv = dbStats.mode === 'sqlite-server';
    var isRemoteHost = !isSrv && (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      ['localhost', '127.0.0.1', '[::1]'].indexOf(window.location.hostname) === -1;

    box.innerHTML =
      '<div class="panel-card">' +
        '<div class="panel-toolbar">' +
          '<div><h3 style="margin:0;">Status Mesin Database</h3>' +
            '<span class="mono-dim">' + C.escapeHtml(dbStats.info.file) + ' · ~' + sizeKb + ' KB</span></div>' +
          '<span class="mini-badge ' + (isSrv ? 'ok' : 'member') + '">' + C.escapeHtml(dbStats.info.engine) + '</span>' +
        '</div>' +
        '<div class="kpi-grid">' +
          dbStats.tables.map(function (t) {
            return '<div class="kpi-card" style="padding:12px 14px;">' +
              '<div class="kpi-label">TABEL ' + C.escapeHtml(t.name.toUpperCase()) + '</div>' +
              '<div class="kpi-value" style="font-size:22px;">' + t.rows + '</div>' +
              '<div class="kpi-sub">baris data</div></div>';
          }).join('') +
        '</div>' +
        (isSrv
          ? '<p style="margin:0;color:#a7f3d0;font-size:12.5px;">✓ Terhubung langsung ke file <strong>fostra.sqlite</strong> di disk melalui Windows SQLite3 (' + C.escapeHtml(dbStats.info.sqliteVersion || '') + '). Setiap pesan dan perubahan otomatis tersimpan ke database SQLite asli!</p>'
          : isRemoteHost
            ? '<p style="margin:0;color:var(--text-secondary);font-size:12.5px;">Berjalan di hosting statis dengan <strong>IndexedDB</strong> (5 tabel relasional di browser ini). Data tersimpan terpisah per perangkat/browser — gunakan fitur ekspor <strong>.sql</strong> atau <strong>.json</strong> di bawah untuk backup.</p>'
            : '<p style="margin:0;color:var(--text-secondary);font-size:12.5px;">Berjalan offline dengan <strong>IndexedDB</strong> (5 tabel relasional, kapasitas jauh lebih besar dari localStorage). Untuk terhubung langsung ke file <strong>fostra.sqlite</strong>, jalankan <code>Mulai-FOSTRA-SQLite.bat</code> di folder Downloads.</p>') +
      '</div>' +

      '<div class="panel-card"><h3>Konsol Query SQL (Read-Only Inspector)</h3>' +
        '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-q="SHOW TABLES">SHOW TABLES</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-q="SELECT * FROM users">users</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-q="SELECT * FROM channels">channels</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-q="SELECT * FROM messages LIMIT 20">messages</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-q="SELECT * FROM logs LIMIT 20">logs</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-q="SELECT * FROM settings">settings</button>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<input id="sql-query-input" class="search-inline" style="flex:1;font-family:var(--font-mono);" value="SHOW TABLES" placeholder="SELECT * FROM users WHERE role = \'member\'" />' +
          '<button id="sql-query-run" class="btn btn-primary btn-sm" type="button">▶ Jalankan SQL</button>' +
        '</div>' +
        '<div id="sql-query-result" class="table-wrap" style="max-height:260px;overflow:auto;"></div>' +
      '</div>' +

      '<div class="admin-grid-2">' +
        '<div class="panel-card"><h3>Ekspor Database (.sql / .json)</h3>' +
          '<p style="margin:0;color:var(--text-secondary);font-size:12.5px;">Unduh file <strong>.sql</strong> kompatibel SQLite & MySQL (bisa dibuka di DB Browser for SQLite, DBeaver, phpMyAdmin) atau backup JSON.</p>' +
          '<div style="display:flex;flex-wrap:wrap;gap:8px;">' +
            '<button id="bk-export-sql" class="btn btn-primary btn-sm" type="button">↓ Ekspor SQL (.sql)</button>' +
            '<button id="bk-export" class="btn btn-ghost btn-sm" type="button">↓ Ekspor JSON (.json)</button>' +
          '</div>' +
        '</div>' +
        '<div class="panel-card"><h3>Impor / Pulihkan (.sql / .json)</h3>' +
          '<p style="margin:0;color:var(--text-secondary);font-size:12.5px;">Pulihkan seluruh tabel database dari file <strong>.sql</strong> dump atau <strong>.json</strong> backup sebelumnya.</p>' +
          '<div style="display:flex;flex-wrap:wrap;gap:8px;">' +
            '<input id="bk-sql-file" type="file" accept=".sql,text/sql,text/plain" hidden />' +
            '<button id="bk-import-sql" class="btn btn-ghost btn-sm" type="button">↑ Impor .sql</button>' +
            '<input id="bk-file" type="file" accept="application/json,.json" hidden />' +
            '<button id="bk-import" class="btn btn-ghost btn-sm" type="button">↑ Impor .json</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="panel-card" style="border-color:rgba(244,63,94,0.35);"><h3 style="color:#fda4af;">Zona Bahaya — Reset Database</h3>' +
        '<p style="margin:0;color:var(--text-secondary);font-size:12.5px;">Mengembalikan seluruh tabel akun, saluran, pesan, dan pengaturan ke kondisi awal.</p>' +
        '<div><button id="bk-reset" class="btn btn-danger btn-sm" type="button">Reset ke Data Awal</button></div>' +
      '</div>';

    // SQL Console Execution
    function executeSql() {
      var resBox = document.getElementById('sql-query-result');
      var q = document.getElementById('sql-query-input').value;
      try {
        var result = global.FostraDB.runQuery(q, C.getState());
        resBox.innerHTML = '<table class="admin-table"><thead><tr>' +
          result.columns.map(function (c) { return '<th>' + C.escapeHtml(c) + '</th>'; }).join('') +
          '</tr></thead><tbody>' +
          (result.rows.length
            ? result.rows.map(function (row) {
                return '<tr>' + row.map(function (cell) {
                  return '<td class="mono-dim" style="color:var(--text-secondary);max-width:260px;overflow:hidden;text-overflow:ellipsis;">' + C.escapeHtml(cell) + '</td>';
                }).join('') + '</tr>';
              }).join('')
            : '<tr><td colspan="' + result.columns.length + '" class="mono-dim">(0 baris)</td></tr>') +
          '</tbody></table>';
      } catch (err) {
        resBox.innerHTML = '<div style="padding:12px;color:#fda4af;font-family:var(--font-mono);font-size:12px;">SQL Error: ' + C.escapeHtml(err.message) + '</div>';
      }
    }
    document.getElementById('sql-query-run').addEventListener('click', executeSql);
    document.getElementById('sql-query-input').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') executeSql();
    });
    box.querySelectorAll('[data-q]').forEach(function (b) {
      b.addEventListener('click', function () {
        document.getElementById('sql-query-input').value = b.getAttribute('data-q');
        executeSql();
      });
    });
    executeSql();

    // Export SQL
    document.getElementById('bk-export-sql').addEventListener('click', function () {
      var sql = global.FostraDB.generateSqlDump(C.getState());
      var blob = new Blob([sql], { type: 'application/sql;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'fostra-sqlite-' + new Date().toISOString().slice(0, 10) + '.sql';
      a.click();
      URL.revokeObjectURL(url);
      C.toast('File dump SQL (.sql) berhasil diunduh!', 'success');
    });

    // Import SQL
    document.getElementById('bk-import-sql').addEventListener('click', function () {
      document.getElementById('bk-sql-file').click();
    });
    document.getElementById('bk-sql-file').addEventListener('change', function (ev) {
      var file = ev.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (e) {
        try {
          var parsed = global.FostraDB.parseSqlDump(e.target.result, C.getState().settings);
          C.setState(parsed);
          renderTab();
          C.toast('Database SQL berhasil diimpor!', 'success');
        } catch (err) {
          C.toast('Gagal impor SQL: ' + err.message, 'error');
        }
      };
      reader.readAsText(file);
    });

    // Export JSON
    document.getElementById('bk-export').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(C.getState(), null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'fostra-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      URL.revokeObjectURL(url);
      C.toast('Backup JSON berhasil diunduh!', 'success');
    });

    // Import JSON
    document.getElementById('bk-import').addEventListener('click', function () {
      document.getElementById('bk-file').click();
    });
    document.getElementById('bk-file').addEventListener('change', function (ev) {
      var file = ev.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (e) {
        try {
          var parsed = JSON.parse(e.target.result);
          if (!parsed.users || !parsed.channels || !parsed.settings) throw new Error('Format tidak valid');
          C.setState(parsed);
          renderTab();
          C.toast('Data berhasil dipulihkan!', 'success');
        } catch (err) {
          C.toast('File backup tidak valid: ' + err.message, 'error');
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('bk-reset').addEventListener('click', function () {
      if (!confirm('Yakin ingin mereset SELURUH database FOSTRA ke pengaturan awal?')) return;
      C.resetState();
      renderTab();
      C.toast('Database berhasil direset ke kondisi awal.', 'info');
    });
  }

  /* ── Init Admin Listeners ─────────────────────────────── */
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('#admin-tabs .admin-tab').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
    });
    document.getElementById('btn-admin-close').addEventListener('click', close);
    document.getElementById('btn-admin-close-top').addEventListener('click', close);
    document.getElementById('btn-submodal-close').addEventListener('click', closeSubModal);
    document.getElementById('admin-submodal').addEventListener('click', function (ev) {
      if (ev.target === ev.currentTarget) closeSubModal();
    });
  });

  global.FostraAdmin = { open: open, close: close };
})(window);
