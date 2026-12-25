/* ═══════════════════════════════════════════════════════════
   FOSTRA CHAT — Auth, Channels, DMs, Messaging & Profile
═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var C = global.FostraCore;
  var replyToId = null;
  var editingMsgId = null;
  var pendingImage = null;
  var searchQuery = '';
  var rightDrawerMode = 'members'; // 'members' | 'pins'
  var announcementDismissed = false;
  var lastSentAt = 0;
  var typingTimeout = null;
  var activeTypers = {}; // userId -> { name, roomId, expireAt }
  var unreadCounts = {}; // roomId -> count
  var isRegisterMode = false;
  var activeProfileUserId = null;
  var profileEditMode = false;
  var profileDraftColor = null;
  var profileDraftAvatar = undefined; // undefined = keep current, '' = remove, dataUrl = new photo

  var EMOJIS = [
    '😀','😄','😂','🤣','😊','😍','🥰','😎','🤩','🤔',
    '😅','😢','😭','😡','🤯','🙏','👏','👍','👎','🔥',
    '❤️','💙','💜','✨','⚡','🎉','🚀','💯','🎯','🎮',
    '📸','🎵','☕','🌟','☮️'
  ];
  var QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '✨'];

  function showScreen(id) {
    ['login-screen', 'chat-app'].forEach(function (sid) {
      var el = document.getElementById(sid);
      if (el) el.classList.toggle('hidden', sid !== id);
    });
  }

  /* ── Login & Optional Self-Registration ───────────────── */
  function refreshLoginScreen() {
    var s = C.getState();
    var maintBanner = document.getElementById('login-maintenance-banner');
    var maintText = document.getElementById('login-maintenance-text');
    var switchWrap = document.getElementById('auth-switch-wrap');
    var countEl = document.getElementById('login-member-count');

    if (maintBanner) {
      maintBanner.classList.toggle('hidden', !s.settings.maintenanceMode);
      if (maintText) maintText.textContent = s.settings.maintenanceMessage || 'Sistem sedang dalam pemeliharaan.';
    }
    if (countEl) {
      var activeUsers = s.users.filter(function (u) { return !u.banned; }).length;
      countEl.textContent = activeUsers + ' akun terdaftar';
    }
    if (switchWrap) {
      switchWrap.classList.toggle('hidden', !s.settings.allowRegistration);
      if (!s.settings.allowRegistration && isRegisterMode) {
        isRegisterMode = false;
        updateAuthModeUI();
      }
    }
  }

  function updateAuthModeUI() {
    document.getElementById('login-form').classList.toggle('hidden', isRegisterMode);
    document.getElementById('register-form').classList.toggle('hidden', !isRegisterMode);
    document.getElementById('auth-switch-text').textContent = isRegisterMode ? 'Sudah punya akun?' : 'Belum punya akun?';
    document.getElementById('btn-auth-switch').textContent = isRegisterMode ? 'Masuk' : 'Daftar';
    document.getElementById('login-alert').classList.add('hidden');
  }

  function showLoginAlert(msg, kind) {
    var el = document.getElementById('login-alert');
    el.className = 'alert-banner alert-' + (kind || 'danger');
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function enterChat(user) {
    C.applyTheme();
    showScreen('chat-app');
    var s = C.getState();
    user.lastSeen = Date.now();
    if (user.status === 'offline') user.status = 'online';
    C.saveState();

    // Ensure valid active room
    var active = C.getActiveRoomId();
    if (!active || (!active.startsWith('dm_') && !C.getChannelById(active))) {
      active = s.channels[0] ? s.channels[0].id : null;
      C.setActiveRoomId(active);
    }

    var hashMatch = decodeProfileFromHash();
    if (hashMatch) {
      openProfilePage(hashMatch.id, false, true);
    } else {
      activeProfileUserId = null;
      profileEditMode = false;
      syncViewMode();
    }

    renderAll();
    scrollToBottom(true);
  }

  function forceLogout(reason) {
    var u = C.getCurrentUser();
    if (u) {
      u.status = 'offline';
      u.lastSeen = Date.now();
      C.addLog('LOGOUT', '@' + u.username + ' keluar dari aplikasi.');
      C.saveState();
    }
    C.saveSession(null, false);
    activeProfileUserId = null;
    profileEditMode = false;
    clearProfileHash();
    showScreen('login-screen');
    refreshLoginScreen();
    if (reason) showLoginAlert(reason, 'warning');
  }

  function bindAuthEvents() {
    var loginForm = document.getElementById('login-form');
    var regForm = document.getElementById('register-form');
    var eyeBtn = document.getElementById('toggle-login-pw');
    var switchBtn = document.getElementById('btn-auth-switch');
    var replayBtn = document.getElementById('btn-replay-intro');

    eyeBtn.addEventListener('click', function () {
      var pw = document.getElementById('login-password');
      pw.type = pw.type === 'password' ? 'text' : 'password';
    });

    switchBtn.addEventListener('click', function () {
      isRegisterMode = !isRegisterMode;
      updateAuthModeUI();
    });

    replayBtn.addEventListener('click', function () {
      C.playIntro(function () { refreshLoginScreen(); }, true);
    });

    loginForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var s = C.getState();
      var rawIdent = document.getElementById('login-username').value.trim().toLowerCase();
      var uname = rawIdent.replace(/^@+/, '');
      var pw = document.getElementById('login-password').value;
      var remember = document.getElementById('login-remember').checked;

      var user = C.getUserByUsername(uname);
      if (!user && rawIdent.indexOf('@') !== -1) {
        user = s.users.find(function (u) {
          return u.email && u.email.trim().toLowerCase() === rawIdent;
        }) || null;
      }
      if (!user) {
        C.addLog('LOGIN_FAIL', 'Percobaan masuk akun tidak terdaftar: ' + rawIdent);
        C.saveState();
        showLoginAlert('Akun tidak terdaftar. Gunakan username atau email yang terdaftar.');
        return;
      }
      var pwOk = global.FostraCrypto.hashPassword(pw) === user.passwordHash ||
        (pw.trim() !== pw && global.FostraCrypto.hashPassword(pw.trim()) === user.passwordHash);
      if (!pwOk) {
        C.addLog('LOGIN_FAIL', 'Kata sandi salah untuk @' + user.username);
        C.saveState();
        showLoginAlert('Username atau kata sandi salah.');
        return;
      }
      if (user.banned) {
        showLoginAlert('Akun kamu sedang diblokir.' + (user.banReason ? ' Alasan: ' + user.banReason : ''));
        return;
      }
      if (s.settings.maintenanceMode && user.role !== 'admin') {
        showLoginAlert(s.settings.maintenanceMessage || 'Sistem sedang dalam pemeliharaan.', 'warning');
        return;
      }

      document.getElementById('login-alert').classList.add('hidden');
      document.getElementById('login-password').value = '';
      C.saveSession(user.id, remember);
      C.addLog('LOGIN', '@' + user.username + ' berhasil masuk.');
      C.saveState();
      enterChat(user);
      C.toast('Selamat datang kembali, ' + user.displayName + '!', 'success');
    });

    regForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var s = C.getState();
      if (!s.settings.allowRegistration) {
        showLoginAlert('Pendaftaran mandiri sedang ditutup.');
        return;
      }
      var name = document.getElementById('reg-name').value.trim();
      var uname = document.getElementById('reg-username').value.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
      var pw = document.getElementById('reg-password').value;

      if (!name || uname.length < 3) {
        showLoginAlert('Nama wajib diisi dan username minimal 3 karakter (huruf/angka).');
        return;
      }
      if (C.getUserByUsername(uname)) {
        showLoginAlert('Username @' + uname + ' sudah digunakan.');
        return;
      }
      var color = C.randomAccountColor(s.users.map(function (u) { return u.color; }));
      var newUser = {
        id: C.uid('u'),
        username: uname,
        displayName: name,
        passwordHash: global.FostraCrypto.hashPassword(pw),
        role: 'member',
        badge: '',
        email: '',
        phone: '',
        address: '',
        nickname: '',
        bio: 'Anggota baru FOSTRA.',
        color: color,
        avatar: '',
        status: 'online',
        banned: false,
        banReason: '',
        createdAt: Date.now(),
        lastSeen: Date.now()
      };
      s.users.push(newUser);
      C.addLog('REGISTER', 'Akun baru terdaftar mandiri: @' + uname);
      C.saveState();
      C.saveSession(newUser.id, true);
      isRegisterMode = false;
      updateAuthModeUI();
      enterChat(newUser);
      C.toast('Akun berhasil dibuat! Selamat datang di ' + s.settings.appName, 'success');
    });
  }

  /* ── Sidebar Rendering ────────────────────────────────── */
  function renderSidebar() {
    var s = C.getState();
    var me = C.getCurrentUser();
    if (!me) return;
    var filter = (document.getElementById('sidebar-filter').value || '').trim().toLowerCase();
    var active = C.getActiveRoomId();

    // Channels
    var chList = document.getElementById('channel-list');
    var channels = s.channels.filter(function (c) {
      return !filter || c.name.toLowerCase().includes(filter) || (c.description || '').toLowerCase().includes(filter);
    });
    document.getElementById('channel-count-badge').textContent = s.channels.length;
    chList.innerHTML = channels.map(function (c) {
      var isAct = !activeProfileUserId && active === c.id;
      var unread = unreadCounts[c.id] || 0;
      return '<button type="button" class="nav-item' + (isAct ? ' active' : '') + '" data-room="' + c.id + '">' +
        '<span class="nav-item-icon">' + C.escapeHtml(c.icon || '#') + '</span>' +
        '<span class="nav-item-label">' + C.escapeHtml(c.name) + '</span>' +
        (c.locked ? '<span title="Terkunci" style="font-size:11px;opacity:.6">🔒</span>' : c.readOnly ? '<span title="Read-Only" style="font-size:11px;opacity:.6">📢</span>' : '') +
        (unread > 0 && !isAct ? '<span class="unread-badge">' + unread + '</span>' : '') +
        '</button>';
    }).join('');

    chList.querySelectorAll('.nav-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectRoom(btn.getAttribute('data-room'));
        closeMobileSidebar();
      });
    });

    // DMs
    var dmList = document.getElementById('dm-list');
    var others = s.users.filter(function (u) {
      return u.id !== me.id && !u.banned && (!filter || u.displayName.toLowerCase().includes(filter) || u.username.toLowerCase().includes(filter));
    });
    var onlineCount = s.users.filter(function (u) { return !u.banned && u.status !== 'offline'; }).length;
    document.getElementById('dm-online-badge').textContent = onlineCount;

    dmList.innerHTML = others.map(function (u) {
      var dmId = C.getDmRoomId(me.id, u.id);
      var isAct = !activeProfileUserId && active === dmId;
      var unread = unreadCounts[dmId] || 0;
      return '<button type="button" class="nav-item' + (isAct ? ' active' : '') + '" data-dm="' + dmId + '">' +
        '<div class="avatar-wrap">' +
          '<div class="avatar avatar-sm" style="background:' + C.escapeHtml(u.color) + '">' + C.renderAvatarInner(u) + '</div>' +
          '<span class="presence-dot ' + (u.status || 'offline') + '"></span>' +
        '</div>' +
        '<div style="min-width:0;flex:1;">' +
          '<span class="nav-item-label">' + C.escapeHtml(u.displayName) + '</span>' +
          '<span class="nav-item-sub">@' + C.escapeHtml(u.username) + '</span>' +
        '</div>' +
        (unread > 0 && !isAct ? '<span class="unread-badge">' + unread + '</span>' : '') +
        '</button>';
    }).join('') || '<div class="mono-dim" style="padding:8px;">Tidak ada anggota cocok</div>';

    dmList.querySelectorAll('.nav-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectRoom(btn.getAttribute('data-dm'));
        closeMobileSidebar();
      });
    });

    // Current User Dock
    var meAv = document.getElementById('me-avatar');
    C.applyAvatarToElement(meAv, me);
    document.getElementById('me-status-dot').className = 'presence-dot ' + (me.status || 'online');
    document.getElementById('me-display-name').textContent = me.displayName;
    var statusLabel = me.status === 'away' ? 'Sibuk' : me.status === 'offline' ? 'Offline' : 'Online';
    document.getElementById('me-handle').textContent = '@' + me.username + ' · ' + statusLabel;
  }

  function selectRoom(roomId) {
    activeProfileUserId = null;
    profileEditMode = false;
    clearProfileHash();
    syncViewMode();
    C.setActiveRoomId(roomId);
    unreadCounts[roomId] = 0;
    replyToId = null;
    editingMsgId = null;
    updateContextStrip();
    renderAll();
    scrollToBottom(true);
  }

  function getActiveRoomMeta() {
    var me = C.getCurrentUser();
    var id = C.getActiveRoomId();
    if (!id) return { type: 'none', name: 'Pilih Saluran', desc: '', icon: '#', canWrite: false, pinned: [] };
    var s = C.getState();

    if (id.startsWith('dm_')) {
      var parts = id.replace('dm_', '').split('__');
      var peerId = parts[0] === me.id ? parts[1] : parts[0];
      var peer = C.getUserById(peerId);
      return {
        type: 'dm',
        id: id,
        peer: peer,
        name: peer ? peer.displayName : 'Pengguna Dihapus',
        desc: peer ? ('@' + peer.username + ' · ' + (peer.bio || 'Pesan Langsung Privat')) : '',
        icon: peer ? peer.displayName.charAt(0) : '?',
        color: peer ? peer.color : '#64748b',
        readOnly: false,
        locked: false,
        canWrite: !!peer && !s.settings.globalReadOnly && !peer.banned
      };
    }

    var ch = C.getChannelById(id);
    if (!ch) return { type: 'none', name: 'Saluran', desc: '', icon: '#', canWrite: false };
    var isPrivileged = me.role === 'admin' || me.role === 'moderator' || C.isAdminUnlocked();
    var blocked = s.settings.globalReadOnly || ch.locked || (ch.readOnly && !isPrivileged);
    return {
      type: 'channel',
      id: ch.id,
      channel: ch,
      name: ch.name,
      desc: ch.description || '',
      icon: ch.icon || '#',
      readOnly: ch.readOnly || s.settings.globalReadOnly,
      locked: ch.locked,
      canWrite: !blocked
    };
  }

  /* ── Chat Header & Announcement ───────────────────────── */
  function renderHeader() {
    var s = C.getState();
    var meta = getActiveRoomMeta();
    var iconEl = document.getElementById('active-room-icon');
    if (meta.type === 'dm' && meta.peer) {
      C.applyAvatarToElement(iconEl, meta.peer);
      iconEl.style.color = '#fff';
      iconEl.style.cursor = 'pointer';
      iconEl.title = 'Lihat profil ' + meta.peer.displayName;
      iconEl.onclick = function () { openProfilePage(meta.peer.id, false); };
    } else {
      iconEl.textContent = meta.icon;
      iconEl.style.background = meta.type === 'dm' ? meta.color : '';
      iconEl.style.color = meta.type === 'dm' ? '#fff' : '';
      iconEl.style.cursor = 'default';
      iconEl.title = '';
      iconEl.onclick = null;
    }

    var roomNameEl = document.getElementById('active-room-name');
    roomNameEl.textContent = meta.name;
    if (meta.type === 'dm' && meta.peer) {
      roomNameEl.classList.add('clickable-profile');
      roomNameEl.title = 'Lihat profil ' + meta.peer.displayName;
      roomNameEl.onclick = function () { openProfilePage(meta.peer.id, false); };
    } else {
      roomNameEl.classList.remove('clickable-profile');
      roomNameEl.title = '';
      roomNameEl.onclick = null;
    }
    document.getElementById('active-room-desc').textContent = meta.desc;

    var lockBadge = document.getElementById('active-room-lock-badge');
    if (meta.locked) {
      lockBadge.textContent = 'Terkunci';
      lockBadge.classList.remove('hidden');
    } else if (meta.readOnly) {
      lockBadge.textContent = 'Read-Only';
      lockBadge.classList.remove('hidden');
    } else {
      lockBadge.classList.add('hidden');
    }

    // Global announcement
    var annBar = document.getElementById('global-announcement');
    var annDismiss = document.getElementById('btn-dismiss-announcement');
    if (s.settings.announcementEnabled && s.settings.announcementText && !announcementDismissed) {
      annBar.className = 'announcement-bar ' + (s.settings.announcementType || 'info');
      document.getElementById('global-announcement-text').textContent = s.settings.announcementText;
      annDismiss.classList.toggle('hidden', s.settings.announcementDismissible === false);
    } else {
      annBar.classList.add('hidden');
    }

    // Pinned indicator
    var roomId = C.getActiveRoomId();
    var pinned = s.messages.filter(function (m) { return m.roomId === roomId && m.pinned; });
    var pinDot = document.getElementById('pin-count-dot');
    pinDot.textContent = pinned.length;
    pinDot.classList.toggle('hidden', pinned.length === 0);

    var pinStrip = document.getElementById('pinned-strip');
    if (pinned.length > 0) {
      var latest = pinned[pinned.length - 1];
      pinStrip.classList.remove('hidden');
      var jumpBtn = document.getElementById('pinned-strip-jump');
      jumpBtn.textContent = latest.text.replace(/\*\*|`/g, '').replace(/\*([^\*]+)\*/g, '$1').replace(/\n/g, ' ');
      jumpBtn.onclick = function () { jumpToMessage(latest.id); };
    } else {
      pinStrip.classList.add('hidden');
    }

    // Composer lock state
    var box = document.getElementById('composer-box');
    var inp = document.getElementById('composer-input');
    inp.maxLength = s.settings.maxMessageLength || 2000;
    if (!meta.canWrite) {
      box.classList.add('disabled');
      inp.placeholder = meta.locked ? 'Saluran ini sedang dikunci oleh admin.'
        : s.settings.globalReadOnly ? 'Mode read-only global sedang aktif.'
        : 'Hanya admin & moderator yang dapat mengirim pesan di saluran ini.';
    } else {
      box.classList.remove('disabled');
      inp.placeholder = meta.type === 'dm' ? 'Kirim pesan pribadi ke ' + meta.name + '...' : 'Tulis pesan di #' + meta.name + '...';
    }
    updateCounter();
  }

  /* ── Messages Stream ──────────────────────────────────── */
  function renderMessages() {
    var s = C.getState();
    var me = C.getCurrentUser();
    var roomId = C.getActiveRoomId();
    var container = document.getElementById('messages-container');
    if (!me || !roomId) return;

    var q = searchQuery.trim().toLowerCase();
    var list = s.messages
      .filter(function (m) { return m.roomId === roomId; })
      .filter(function (m) { return !q || (m.text || '').toLowerCase().includes(q); })
      .sort(function (a, b) { return a.createdAt - b.createdAt; });

    var countEl = document.getElementById('msg-search-count');
    if (countEl) countEl.textContent = q ? (list.length + ' hasil') : '';

    if (list.length === 0) {
      var meta = getActiveRoomMeta();
      container.innerHTML = '<div class="empty-state">' +
        '<div class="empty-state-icon">' + C.escapeHtml(meta.icon) + '</div>' +
        '<h3>' + (q ? 'Tidak ada pesan cocok' : 'Belum ada percakapan') + '</h3>' +
        '<p>' + (q ? 'Coba kata kunci lain.' : 'Mulai obrolan pertama di ruang ' + C.escapeHtml(meta.name) + '!') + '</p>' +
        '</div>';
      return;
    }

    var isMod = me.role === 'admin' || me.role === 'moderator' || C.isAdminUnlocked();
    var lastDate = '';
    var lastUser = null;
    var lastTime = 0;

    var html = list.map(function (m) {
      var dateLbl = C.formatDateLabel(m.createdAt);
      var divider = '';
      if (dateLbl !== lastDate) {
        divider = '<div class="date-divider"><span>' + C.escapeHtml(dateLbl) + '</span></div>';
        lastDate = dateLbl;
        lastUser = null;
      }

      if (m.system) {
        lastUser = null;
        return divider + '<div class="system-msg" id="msg-' + m.id + '">📡 ' + C.formatMarkdown(m.text) + '</div>';
      }

      var author = C.getUserById(m.userId);
      var authorName = author ? author.displayName : 'Pengguna';
      var authorColor = author ? author.color : '#64748b';
      var authorNick = author && author.nickname ? author.nickname : '';

      var grouped = !m.replyTo && !m.pinned && lastUser === m.userId && (m.createdAt - lastTime) < 5 * 60000;
      lastUser = m.userId;
      lastTime = m.createdAt;

      var replyHtml = '';
      if (m.replyTo) {
        var target = s.messages.find(function (x) { return x.id === m.replyTo; });
        if (target) {
          var tUser = C.getUserById(target.userId);
          replyHtml = '<div class="msg-reply-preview" data-jump="' + target.id + '">' +
            '↩ <strong>' + C.escapeHtml(tUser ? tUser.displayName : 'Pengguna') + '</strong> ' +
            '<span>' + C.escapeHtml((target.text || '[gambar]').replace(/\*\*|`/g, '').slice(0, 75)) + '</span></div>';
        }
      }

      var imgHtml = m.image ? '<img class="msg-image" src="' + m.image + '" alt="Lampiran" data-lightbox="' + m.id + '" />' : '';

      // Reactions
      var reactKeys = Object.keys(m.reactions || {});
      var reactHtml = '';
      if (reactKeys.length > 0) {
        reactHtml = '<div class="msg-reactions">' + reactKeys.map(function (em) {
          var arr = m.reactions[em] || [];
          if (arr.length === 0) return '';
          var mine = arr.indexOf(me.id) !== -1;
          return '<button type="button" class="reaction-chip' + (mine ? ' reacted' : '') + '" data-react="' + m.id + '" data-em="' + em + '">' +
            '<span>' + em + '</span><span>' + arr.length + '</span></button>';
        }).join('') + '</div>';
      }

      // Hover actions
      var canEdit = m.userId === me.id;
      var canDel = m.userId === me.id || isMod;
      var acts = QUICK_REACTIONS.slice(0, 3).map(function (em) {
        return '<button type="button" class="msg-act-btn" data-react="' + m.id + '" data-em="' + em + '" title="Reaksi ' + em + '">' + em + '</button>';
      }).join('') +
        '<button type="button" class="msg-act-btn" data-reply="' + m.id + '" title="Balas">↩</button>' +
        (isMod ? '<button type="button" class="msg-act-btn" data-pin="' + m.id + '" title="' + (m.pinned ? 'Lepas sematan' : 'Sematkan') + '">📌</button>' : '') +
        (canEdit ? '<button type="button" class="msg-act-btn" data-edit="' + m.id + '" title="Edit">✏️</button>' : '') +
        (canDel ? '<button type="button" class="msg-act-btn del" data-del="' + m.id + '" title="Hapus">🗑</button>' : '');

      var authorNameStyle = author ? ' style="color:' + C.escapeHtml(C.lightenHex(authorColor, 0.34)) + '"' : '';
      var authorAttr = author ? ' data-open-profile="' + author.id + '"' : '';
      var clickableCls = author ? ' clickable-profile' : '';

      return divider +
        '<div class="msg-row' + (grouped ? ' grouped' : '') + (m.pinned ? ' pinned' : '') + '" id="msg-' + m.id + '">' +
          '<div class="msg-avatar-col">' +
            (grouped
              ? '<span class="msg-hover-time">' + C.formatTime(m.createdAt) + '</span>'
              : '<div class="avatar avatar-md' + clickableCls + '"' + authorAttr + ' style="background:' + C.escapeHtml(authorColor) + '" title="' + (author ? 'Lihat profil ' + C.escapeHtml(authorName) : '') + '">' + C.renderAvatarInner(author) + '</div>') +
          '</div>' +
          '<div class="msg-body-col">' +
            (grouped ? '' :
              '<div class="msg-header">' +
                '<span class="msg-author' + clickableCls + '"' + authorAttr + authorNameStyle + '>' + C.escapeHtml(authorName) + '</span>' +
                (authorNick ? '<span class="mono-dim">(' + C.escapeHtml(authorNick) + ')</span>' : '') +
                '<span class="msg-time">' + C.formatTime(m.createdAt) + '</span>' +
                (m.pinned ? '<span class="mini-badge member">📌 Disematkan</span>' : '') +
              '</div>') +
            replyHtml +
            (m.text ? '<div class="msg-text">' + C.formatMarkdown(m.text) + (m.edited ? ' <span class="msg-edited">(diedit)</span>' : '') + '</div>' : '') +
            imgHtml +
            reactHtml +
          '</div>' +
          '<div class="msg-actions">' + acts + '</div>' +
        '</div>';
    }).join('');

    container.innerHTML = html;

    // Bind events inside messages
    container.querySelectorAll('[data-react]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        toggleReaction(btn.getAttribute('data-react'), btn.getAttribute('data-em'));
      });
    });
    container.querySelectorAll('[data-reply]').forEach(function (btn) {
      btn.addEventListener('click', function () { startReply(btn.getAttribute('data-reply')); });
    });
    container.querySelectorAll('[data-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () { startEdit(btn.getAttribute('data-edit')); });
    });
    container.querySelectorAll('[data-pin]').forEach(function (btn) {
      btn.addEventListener('click', function () { togglePin(btn.getAttribute('data-pin')); });
    });
    container.querySelectorAll('[data-del]').forEach(function (btn) {
      btn.addEventListener('click', function () { deleteMessage(btn.getAttribute('data-del')); });
    });
    container.querySelectorAll('[data-jump]').forEach(function (el) {
      el.addEventListener('click', function () { jumpToMessage(el.getAttribute('data-jump')); });
    });
    container.querySelectorAll('[data-lightbox]').forEach(function (img) {
      img.addEventListener('click', function () { C.openLightbox(img.src); });
    });
    container.querySelectorAll('[data-open-profile]').forEach(function (el) {
      el.addEventListener('click', function () { openProfilePage(el.getAttribute('data-open-profile'), false); });
    });
  }

  function jumpToMessage(msgId) {
    var el = document.getElementById('msg-' + msgId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('highlight');
    void el.offsetWidth;
    el.classList.add('highlight');
  }

  function scrollToBottom(instant) {
    var container = document.getElementById('messages-container');
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: instant ? 'auto' : 'smooth' });
  }

  /* ── Right Drawer: Members or Pinned ──────────────────── */
  function renderRightDrawer() {
    var s = C.getState();
    var me = C.getCurrentUser();
    var meta = getActiveRoomMeta();
    var body = document.getElementById('right-drawer-body');
    var title = document.getElementById('right-drawer-title');
    if (!body || !me) return;

    if (rightDrawerMode === 'pins') {
      title.textContent = 'Pesan Disematkan';
      var pins = s.messages.filter(function (m) { return m.roomId === C.getActiveRoomId() && m.pinned; });
      if (pins.length === 0) {
        body.innerHTML = '<div class="drawer-card"><p>Belum ada pesan yang disematkan di ruang ini.</p></div>';
        return;
      }
      body.innerHTML = pins.map(function (m) {
        var u = C.getUserById(m.userId);
        return '<div class="pin-card" data-jump="' + m.id + '">' +
          '<div class="pin-card-head"><strong>' + C.escapeHtml(u ? u.displayName : 'Pengguna') + '</strong>' +
          '<span class="mono-dim">' + C.formatTime(m.createdAt) + '</span></div>' +
          '<div class="pin-card-body">' + C.escapeHtml(m.text || '[gambar]') + '</div></div>';
      }).join('');
      body.querySelectorAll('[data-jump]').forEach(function (el) {
        el.addEventListener('click', function () { jumpToMessage(el.getAttribute('data-jump')); });
      });
      return;
    }

    title.textContent = 'Anggota & Info';
    var online = s.users.filter(function (u) { return !u.banned && u.status !== 'offline'; });
    var offline = s.users.filter(function (u) { return !u.banned && u.status === 'offline'; });

    function renderGroup(users, label) {
      if (users.length === 0) return '';
      return '<div><div class="member-group-title">' + label + ' — ' + users.length + '</div>' +
        users.map(function (u) {
          var isMe = u.id === me.id;
          return '<div class="member-item-row">' +
            '<button type="button" class="member-item" data-profile-user="' + u.id + '" title="Lihat profil ' + C.escapeHtml(u.displayName) + '">' +
              '<div class="avatar-wrap">' +
                '<div class="avatar avatar-sm" style="background:' + C.escapeHtml(u.color) + '">' + C.renderAvatarInner(u) + '</div>' +
                '<span class="presence-dot ' + (u.status || 'offline') + '"></span>' +
              '</div>' +
              '<div class="member-item-meta">' +
                '<div class="member-item-name"><span style="color:' + C.escapeHtml(C.lightenHex(u.color, 0.36)) + '">' + C.escapeHtml(u.displayName) + '</span>' +
                (u.nickname ? '<span class="mono-dim">(' + C.escapeHtml(u.nickname) + ')</span>' : '') + '</div>' +
                '<div class="member-item-bio">' + C.escapeHtml(u.bio || '@' + u.username) + '</div>' +
              '</div>' +
            '</button>' +
            (isMe ? '' : '<button type="button" class="icon-btn sm member-dm-btn" data-dm-user="' + u.id + '" title="Kirim DM">💬</button>') +
          '</div>';
        }).join('') + '</div>';
    }

    body.innerHTML =
      '<div class="drawer-card">' +
        '<h4>' + C.escapeHtml(meta.type === 'dm' ? 'PESAN PRIBADI' : 'TENTANG SALURAN') + '</h4>' +
        '<p>' + C.escapeHtml(meta.desc || 'Ruang komunikasi komunitas.') + '</p>' +
      '</div>' +
      renderGroup(online, 'ONLINE') +
      renderGroup(offline, 'OFFLINE');

    body.querySelectorAll('[data-profile-user]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openProfilePage(btn.getAttribute('data-profile-user'), false);
        if (window.innerWidth <= 1024) document.getElementById('right-drawer').classList.add('closed');
      });
    });
    body.querySelectorAll('[data-dm-user]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var targetId = btn.getAttribute('data-dm-user');
        if (targetId === me.id) return;
        selectRoom(C.getDmRoomId(me.id, targetId));
      });
    });
  }

  /* ── Message Actions ──────────────────────────────────── */
  function applyWordFilter(text) {
    var s = C.getState();
    var rawList = (s.settings.wordFilterList || '').split(',').map(function (w) { return w.trim(); }).filter(Boolean);
    if (rawList.length === 0) return { blocked: false, text: text };
    var out = text;
    for (var i = 0; i < rawList.length; i++) {
      var word = rawList[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var re = new RegExp('\\b' + word + '\\b', 'gi');
      if (re.test(out)) {
        if (s.settings.wordFilterMode === 'block') {
          return { blocked: true, word: rawList[i] };
        }
        out = out.replace(re, function (m) { return '*'.repeat(m.length); });
      }
    }
    return { blocked: false, text: out };
  }

  function sendMessage() {
    var s = C.getState();
    var me = C.getCurrentUser();
    var meta = getActiveRoomMeta();
    var inp = document.getElementById('composer-input');
    var rawText = inp.value.trim();

    if (!me || !meta.canWrite) return;
    if (!rawText && !pendingImage) return;

    // Slow mode check
    var isPriv = me.role === 'admin' || me.role === 'moderator' || C.isAdminUnlocked();
    if (!editingMsgId && s.settings.slowModeSec > 0 && !isPriv) {
      var elapsed = (Date.now() - lastSentAt) / 1000;
      if (elapsed < s.settings.slowModeSec) {
        C.toast('Slow mode aktif. Tunggu ' + Math.ceil(s.settings.slowModeSec - elapsed) + ' detik.', 'error');
        return;
      }
    }

    var filtered = applyWordFilter(rawText);
    if (filtered.blocked) {
      C.toast('Pesan mengandung kata terlarang dan diblokir.', 'error');
      return;
    }

    if (editingMsgId) {
      var existing = s.messages.find(function (m) { return m.id === editingMsgId; });
      if (existing) {
        existing.text = filtered.text;
        existing.edited = true;
        C.saveState();
      }
      editingMsgId = null;
      inp.value = '';
      updateContextStrip();
      renderMessages();
      return;
    }

    var msg = {
      id: C.uid('m'),
      roomId: C.getActiveRoomId(),
      userId: me.id,
      text: filtered.text,
      image: pendingImage ? pendingImage.dataUrl : null,
      replyTo: replyToId,
      reactions: {},
      pinned: false,
      edited: false,
      system: false,
      createdAt: Date.now()
    };

    s.messages.push(msg);
    lastSentAt = Date.now();
    C.saveState();
    C.broadcastTyping(msg.roomId, false);

    inp.value = '';
    inp.style.height = 'auto';
    replyToId = null;
    clearAttachment();
    updateContextStrip();
    updateCounter();
    renderMessages();
    renderHeader();
    scrollToBottom(false);
  }

  function toggleReaction(msgId, emoji) {
    var s = C.getState();
    var me = C.getCurrentUser();
    var m = s.messages.find(function (x) { return x.id === msgId; });
    if (!m || !me) return;
    if (!m.reactions) m.reactions = {};
    if (!m.reactions[emoji]) m.reactions[emoji] = [];
    var idx = m.reactions[emoji].indexOf(me.id);
    if (idx === -1) m.reactions[emoji].push(me.id);
    else {
      m.reactions[emoji].splice(idx, 1);
      if (m.reactions[emoji].length === 0) delete m.reactions[emoji];
    }
    C.saveState();
    renderMessages();
  }

  function startReply(msgId) {
    var s = C.getState();
    var m = s.messages.find(function (x) { return x.id === msgId; });
    if (!m) return;
    editingMsgId = null;
    replyToId = msgId;
    updateContextStrip();
    document.getElementById('composer-input').focus();
  }

  function startEdit(msgId) {
    var s = C.getState();
    var m = s.messages.find(function (x) { return x.id === msgId; });
    if (!m) return;
    replyToId = null;
    editingMsgId = msgId;
    var inp = document.getElementById('composer-input');
    inp.value = m.text;
    inp.focus();
    updateContextStrip();
    updateCounter();
  }

  function togglePin(msgId) {
    var s = C.getState();
    var m = s.messages.find(function (x) { return x.id === msgId; });
    if (!m) return;
    m.pinned = !m.pinned;
    C.addLog('MOD', (m.pinned ? 'Menyematkan' : 'Melepas sematan') + ' pesan di ' + m.roomId);
    C.saveState();
    renderHeader();
    renderMessages();
    if (rightDrawerMode === 'pins') renderRightDrawer();
    C.toast(m.pinned ? 'Pesan disematkan' : 'Sematan dilepas', 'info');
  }

  function deleteMessage(msgId) {
    var s = C.getState();
    var idx = s.messages.findIndex(function (x) { return x.id === msgId; });
    if (idx === -1) return;
    if (!confirm('Hapus pesan ini?')) return;
    var m = s.messages[idx];
    s.messages.splice(idx, 1);
    C.addLog('MSG_DEL', 'Pesan dihapus dari ' + m.roomId);
    C.saveState();
    renderHeader();
    renderMessages();
    if (rightDrawerMode === 'pins') renderRightDrawer();
  }

  function updateContextStrip() {
    var strip = document.getElementById('composer-context');
    var lbl = document.getElementById('composer-context-label');
    var txt = document.getElementById('composer-context-text');
    var s = C.getState();

    if (editingMsgId) {
      var em = s.messages.find(function (x) { return x.id === editingMsgId; });
      lbl.textContent = '✏️ Mengedit pesan';
      txt.textContent = em ? em.text : '';
      strip.classList.remove('hidden');
    } else if (replyToId) {
      var rm = s.messages.find(function (x) { return x.id === replyToId; });
      var ru = rm ? C.getUserById(rm.userId) : null;
      lbl.textContent = '↩ Membalas ' + (ru ? ru.displayName : '');
      txt.textContent = rm ? (rm.text || '[gambar]') : '';
      strip.classList.remove('hidden');
    } else {
      strip.classList.add('hidden');
    }
  }

  function clearAttachment() {
    pendingImage = null;
    document.getElementById('composer-attachment').classList.add('hidden');
    document.getElementById('image-file-input').value = '';
  }

  function updateCounter() {
    var inp = document.getElementById('composer-input');
    var s = C.getState();
    document.getElementById('composer-counter').textContent = inp.value.length + ' / ' + (s.settings.maxMessageLength || 2000);
  }

  /* ── Dedicated Account Profile Page ───────────────────── */
  function decodeProfileFromHash() {
    var h = String(window.location.hash || '');
    var m = h.match(/^#profile\/([^/?#]+)$/i);
    if (!m) return null;
    try {
      var uname = decodeURIComponent(m[1]);
      return C.getUserByUsername(uname);
    } catch (e) {
      return null;
    }
  }

  function setProfileHash(username) {
    var target = '#profile/' + encodeURIComponent(username);
    if (window.location.hash !== target) {
      try { history.pushState(null, '', target); } catch (e) { window.location.hash = target; }
    }
  }

  function clearProfileHash() {
    if (/^#profile\//i.test(window.location.hash || '')) {
      try { history.replaceState(null, '', window.location.pathname + window.location.search); }
      catch (e) { window.location.hash = ''; }
    }
  }

  function syncViewMode() {
    var chatView = document.getElementById('chat-view');
    var profilePage = document.getElementById('profile-page');
    var showingProfile = !!activeProfileUserId;
    if (chatView) chatView.classList.toggle('hidden', showingProfile);
    if (profilePage) profilePage.classList.toggle('hidden', !showingProfile);
  }

  function openProfilePage(userId, editMode, skipHash) {
    var user = C.getUserById(userId);
    var me = C.getCurrentUser();
    if (!user || !me) return;
    var canEdit = user.id === me.id || C.isAdminUnlocked();
    activeProfileUserId = user.id;
    profileEditMode = !!(editMode && canEdit);
    profileDraftColor = user.color;
    profileDraftAvatar = undefined;
    if (!skipHash) setProfileHash(user.username);
    syncViewMode();
    renderSidebar();
    renderProfilePage();
  }

  function closeProfilePage() {
    activeProfileUserId = null;
    profileEditMode = false;
    profileDraftColor = null;
    profileDraftAvatar = undefined;
    clearProfileHash();
    syncViewMode();
    renderAll();
  }

  function formatStatusBadge(status) {
    if (status === 'away') return { dot: 'away', label: 'Sibuk / AFK' };
    if (status === 'offline') return { dot: 'offline', label: 'Offline' };
    return { dot: 'online', label: 'Online' };
  }

  function renderProfilePage() {
    var page = document.getElementById('profile-page');
    var me = C.getCurrentUser();
    var user = activeProfileUserId ? C.getUserById(activeProfileUserId) : null;
    if (!page || !me) return;
    if (!user) {
      closeProfilePage();
      return;
    }

    var s = C.getState();
    var isSelf = user.id === me.id;
    var canEdit = isSelf || C.isAdminUnlocked();
    if (profileEditMode && !canEdit) profileEditMode = false;

    var displayColor = (profileEditMode && profileDraftColor) ? profileDraftColor : (user.color || '#06b6d4');
    var displayAvatar = (profileEditMode && profileDraftAvatar !== undefined) ? profileDraftAvatar : (user.avatar || '');
    var previewUser = { displayName: user.displayName, color: displayColor, avatar: displayAvatar };
    var stBadge = formatStatusBadge(user.status);
    var msgCount = s.messages.filter(function (m) { return m.userId === user.id; }).length;
    var joinedDate = user.createdAt ? new Date(user.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';
    var lastActive = user.lastSeen ? C.formatFullDateTime(user.lastSeen) : '-';

    var headerHtml =
      '<div class="profile-topbar">' +
        '<div class="profile-topbar-left">' +
          '<button id="btn-prof-mobile-menu" class="icon-btn mobile-only" type="button" aria-label="Buka menu">' +
            '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>' +
          '</button>' +
          '<button id="btn-prof-back" class="btn btn-ghost btn-sm" type="button">← Kembali</button>' +
          '<div class="profile-topbar-title">' +
            '<h2>' + (profileEditMode ? 'Edit Profil' : 'Halaman Profil') + '</h2>' +
            '<p>#profile/' + C.escapeHtml(user.username) + '</p>' +
          '</div>' +
        '</div>' +
        '<div class="profile-topbar-actions">' +
          '<button id="btn-prof-copy-link" class="btn btn-ghost btn-sm" type="button" title="Salin tautan profil">🔗 Salin Link</button>' +
          (canEdit && !profileEditMode ? '<button id="btn-prof-start-edit-top" class="btn btn-primary btn-sm" type="button">✏️ Edit Profil</button>' : '') +
        '</div>' +
      '</div>';

    var heroActions = '';
    if (profileEditMode) {
      heroActions = '<button id="btn-prof-cancel-top" class="btn btn-ghost btn-sm" type="button">Batal Edit</button>';
    } else {
      if (!isSelf) {
        heroActions += '<button id="btn-prof-send-dm" class="btn btn-primary btn-sm" type="button">💬 Kirim Pesan</button>';
      }
      if (canEdit) {
        heroActions += '<button id="btn-prof-start-edit" class="btn ' + (isSelf ? 'btn-primary' : 'btn-ghost') + ' btn-sm" type="button">✏️ Edit Profil</button>';
      }
    }

    var heroHtml =
      '<div class="profile-hero-card" style="--profile-color:' + C.escapeHtml(displayColor) + ';">' +
        '<div id="pp-banner" class="profile-banner" style="background:linear-gradient(135deg,' + C.escapeHtml(displayColor) + ' 0%,#0f172a 100%);">' +
          '<div class="profile-banner-pill">' +
            '<span id="pp-banner-dot" class="profile-color-dot" style="background:' + C.escapeHtml(displayColor) + ';"></span>' +
            '<span id="pp-banner-hex">' + C.escapeHtml(displayColor.toUpperCase()) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="profile-hero-body">' +
          '<div class="profile-hero-top">' +
            '<div class="profile-avatar-frame">' +
              '<div id="pp-avatar-preview" class="avatar avatar-2xl" style="background:' + C.escapeHtml(displayColor) + ';">' + C.renderAvatarInner(previewUser) + '</div>' +
              '<span class="presence-dot ' + stBadge.dot + '"></span>' +
            '</div>' +
            '<div class="profile-hero-actions">' + heroActions + '</div>' +
          '</div>' +
          '<div class="profile-identity">' +
            '<h1>' +
              '<span id="pp-name-preview" style="color:' + C.escapeHtml(C.lightenHex(displayColor, 0.36)) + ';">' + C.escapeHtml(user.displayName) + '</span>' +
              (user.banned ? '<span class="mini-badge banned">DIBLOKIR</span>' : '') +
              (isSelf ? '<span class="mini-badge member">Akun Saya</span>' : '') +
            '</h1>' +
            '<div class="profile-handle-row">' +
              '<span class="mono-dim" style="font-size:12.5px;">@' + C.escapeHtml(user.username) + '</span>' +
              (user.nickname ? '<span>·</span><span>Julukan: <strong>' + C.escapeHtml(user.nickname) + '</strong></span>' : '') +
              '<span>·</span><span>' + C.escapeHtml(stBadge.label) + '</span>' +
            '</div>' +
            (profileEditMode ? '' :
              (user.bio
                ? '<p class="profile-bio-text">' + C.formatMarkdown(user.bio) + '</p>'
                : '<p class="profile-bio-text profile-bio-empty">Belum ada bio yang ditulis.</p>')) +
          '</div>' +
        '</div>' +
      '</div>';

    var bodyHtml = '';
    if (profileEditMode) {
      bodyHtml =
        '<form id="profile-page-form" class="profile-card">' +
          '<h3>Ubah Informasi & Tampilan Profil</h3>' +
          '<div class="field">' +
            '<label>Foto Profil (opsional)</label>' +
            '<div class="profile-avatar-actions">' +
              '<input id="pp-avatar-file" type="file" accept="image/*" hidden />' +
              '<button id="btn-pp-upload-avatar" class="btn btn-ghost btn-sm" type="button">📷 Unggah Foto</button>' +
              '<button id="btn-pp-remove-avatar" class="btn btn-ghost btn-sm' + (displayAvatar ? '' : ' hidden') + '" type="button">Hapus Foto</button>' +
              '<span class="mono-dim">Kosongkan untuk memakai inisial berwarna</span>' +
            '</div>' +
          '</div>' +

          '<div class="field">' +
            '<label>Warna Akun</label>' +
            '<div class="profile-color-controls">' +
              '<button id="btn-pp-random-color" class="btn btn-ghost btn-sm" type="button">🎲 Acak Warna</button>' +
              '<label class="color-picker-chip" title="Pilih warna bebas">' +
                '<input id="pp-color-picker" type="color" value="' + C.escapeHtml(displayColor) + '" />' +
                '<span id="pp-color-hex">' + C.escapeHtml(displayColor.toUpperCase()) + '</span>' +
              '</label>' +
            '</div>' +
            '<div id="pp-color-swatches" class="swatch-row" style="margin-top:6px;">' +
              C.AVATAR_COLORS.map(function (col) {
                return '<button type="button" class="swatch' + (col.toLowerCase() === displayColor.toLowerCase() ? ' active' : '') + '" data-col="' + col + '" style="background:' + col + '" title="' + col + '"></button>';
              }).join('') +
            '</div>' +
          '</div>' +

          '<div class="profile-form-grid">' +
            '<div class="field"><label for="pp-name">Nama Tampilan</label><input id="pp-name" type="text" required maxlength="36" value="' + C.escapeHtml(user.displayName) + '" /></div>' +
            '<div class="field"><label for="pp-nickname">Julukan</label><input id="pp-nickname" type="text" maxlength="28" placeholder="Nama panggilan / julukan" value="' + C.escapeHtml(user.nickname || '') + '" /></div>' +
          '</div>' +

          '<div class="field"><label for="pp-bio">Bio Singkat</label><textarea id="pp-bio" rows="2" maxlength="160" placeholder="Ceritakan sedikit tentang kamu...">' + C.escapeHtml(user.bio || '') + '</textarea></div>' +

          '<div class="profile-form-grid">' +
            '<div class="field"><label for="pp-status">Status Kehadiran</label><select id="pp-status">' +
              '<option value="online"' + (user.status === 'online' || !user.status ? ' selected' : '') + '>🟢 Online</option>' +
              '<option value="away"' + (user.status === 'away' ? ' selected' : '') + '>🟡 Sibuk / AFK</option>' +
              '<option value="offline"' + (user.status === 'offline' ? ' selected' : '') + '>⚪ Tampil Offline</option>' +
            '</select></div>' +
            '<div class="field"><label for="pp-email">Email</label><input id="pp-email" type="email" maxlength="100" placeholder="nama@email.com" value="' + C.escapeHtml(user.email || '') + '" /></div>' +
          '</div>' +

          '<div class="profile-form-grid">' +
            '<div class="field"><label for="pp-phone">Nomor HP</label><input id="pp-phone" type="tel" maxlength="24" placeholder="0812xxxxxxxx" value="' + C.escapeHtml(user.phone || '') + '" /></div>' +
            '<div class="field"><label for="pp-address">Alamat</label><input id="pp-address" type="text" maxlength="200" placeholder="Alamat domisili" value="' + C.escapeHtml(user.address || '') + '" /></div>' +
          '</div>' +

          '<div class="field"><label for="pp-new-pw">Ganti Kata Sandi (opsional)</label><input id="pp-new-pw" type="password" placeholder="Kosongkan jika tidak diubah" minlength="4" /></div>' +

          '<div class="modal-foot">' +
            '<button type="button" id="btn-pp-cancel" class="btn btn-ghost">Batal</button>' +
            '<button type="submit" class="btn btn-primary">Simpan Perubahan</button>' +
          '</div>' +
        '</form>';
    } else {
      bodyHtml =
        '<div class="profile-stats-grid">' +
          '<div class="profile-stat-card"><span class="profile-stat-label">Total Pesan</span><span class="profile-stat-value">' + msgCount + '</span></div>' +
          '<div class="profile-stat-card"><span class="profile-stat-label">Bergabung</span><span class="profile-stat-value" style="font-size:15px;">' + C.escapeHtml(joinedDate) + '</span></div>' +
          '<div class="profile-stat-card"><span class="profile-stat-label">Terakhir Aktif</span><span class="profile-stat-value" style="font-size:13.5px;">' + C.escapeHtml(lastActive) + '</span></div>' +
        '</div>' +
        '<div class="profile-info-grid">' +
          '<div class="profile-card">' +
            '<h3>Informasi Kontak</h3>' +
            '<div class="profile-detail-list">' +
              '<div class="profile-detail-item"><span class="profile-detail-key">Email</span><span class="profile-detail-val">' + (user.email ? C.escapeHtml(user.email) : '<span class="mono-dim">Belum diisi</span>') + '</span></div>' +
              '<div class="profile-detail-item"><span class="profile-detail-key">Nomor HP</span><span class="profile-detail-val">' + (user.phone ? C.escapeHtml(user.phone) : '<span class="mono-dim">Belum diisi</span>') + '</span></div>' +
              '<div class="profile-detail-item"><span class="profile-detail-key">Alamat</span><span class="profile-detail-val">' + (user.address ? C.escapeHtml(user.address) : '<span class="mono-dim">Belum diisi</span>') + '</span></div>' +
            '</div>' +
          '</div>' +
          '<div class="profile-card">' +
            '<h3>Identitas Akun</h3>' +
            '<div class="profile-detail-list">' +
              '<div class="profile-detail-item"><span class="profile-detail-key">Username</span><span class="profile-detail-val mono-dim" style="font-size:13px;color:var(--text-primary);">@' + C.escapeHtml(user.username) + '</span></div>' +
              '<div class="profile-detail-item"><span class="profile-detail-key">Julukan</span><span class="profile-detail-val">' + (user.nickname ? C.escapeHtml(user.nickname) : '<span class="mono-dim">Belum diisi</span>') + '</span></div>' +
              '<div class="profile-detail-item"><span class="profile-detail-key">Warna Akun</span><span class="profile-detail-val" style="display:inline-flex;align-items:center;gap:8px;"><span class="profile-color-dot" style="width:14px;height:14px;background:' + C.escapeHtml(displayColor) + ';"></span><code style="font-family:var(--font-mono);font-size:12.5px;">' + C.escapeHtml(displayColor.toUpperCase()) + '</code></span></div>' +
            '</div>' +
            (canEdit ? '' : '<div class="profile-readonly-note">🔒 Hanya pemilik akun yang dapat mengubah profil ini.</div>') +
          '</div>' +
        '</div>';
    }

    page.innerHTML = headerHtml + '<div class="profile-scroll"><div class="profile-container">' + heroHtml + bodyHtml + '</div></div>';

    // Bind navigation buttons
    var mobileBtn = document.getElementById('btn-prof-mobile-menu');
    if (mobileBtn) mobileBtn.addEventListener('click', openMobileSidebar);
    document.getElementById('btn-prof-back').addEventListener('click', closeProfilePage);
    document.getElementById('btn-prof-copy-link').addEventListener('click', function () {
      var url = window.location.origin + window.location.pathname + window.location.search + '#profile/' + encodeURIComponent(user.username);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () {
          C.toast('Tautan profil disalin!', 'success');
        }).catch(function () {
          C.toast('Link: #profile/' + user.username, 'info');
        });
      } else {
        C.toast('Link: #profile/' + user.username, 'info');
      }
    });

    var dmBtn = document.getElementById('btn-prof-send-dm');
    if (dmBtn) dmBtn.addEventListener('click', function () {
      selectRoom(C.getDmRoomId(me.id, user.id));
    });

    ['btn-prof-start-edit', 'btn-prof-start-edit-top'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', function () {
        profileEditMode = true;
        profileDraftColor = user.color;
        profileDraftAvatar = undefined;
        renderProfilePage();
      });
    });
    ['btn-prof-cancel-top', 'btn-pp-cancel'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', function () {
        profileEditMode = false;
        profileDraftColor = null;
        profileDraftAvatar = undefined;
        renderProfilePage();
      });
    });

    if (profileEditMode) {
      var banner = document.getElementById('pp-banner');
      var bannerDot = document.getElementById('pp-banner-dot');
      var bannerHex = document.getElementById('pp-banner-hex');
      var avPrev = document.getElementById('pp-avatar-preview');
      var namePrev = document.getElementById('pp-name-preview');
      var picker = document.getElementById('pp-color-picker');
      var hexLbl = document.getElementById('pp-color-hex');
      var sw = document.getElementById('pp-color-swatches');
      var nameInput = document.getElementById('pp-name');
      var avFile = document.getElementById('pp-avatar-file');
      var rmAvBtn = document.getElementById('btn-pp-remove-avatar');

      function applyDraftColor(col) {
        profileDraftColor = col;
        var up = String(col).toUpperCase();
        banner.style.background = 'linear-gradient(135deg,' + col + ' 0%,#0f172a 100%)';
        bannerDot.style.background = col;
        bannerHex.textContent = up;
        avPrev.style.background = col;
        namePrev.style.color = C.lightenHex(col, 0.36);
        picker.value = col;
        hexLbl.textContent = up;
        sw.querySelectorAll('.swatch').forEach(function (x) {
          x.classList.toggle('active', x.getAttribute('data-col').toLowerCase() === col.toLowerCase());
        });
      }

      sw.querySelectorAll('.swatch').forEach(function (b) {
        b.addEventListener('click', function () { applyDraftColor(b.getAttribute('data-col')); });
      });
      picker.addEventListener('input', function () { applyDraftColor(picker.value); });
      document.getElementById('btn-pp-random-color').addEventListener('click', function () {
        var others = C.getState().users.filter(function (x) { return x.id !== user.id; }).map(function (x) { return x.color; });
        others.push(profileDraftColor || user.color);
        applyDraftColor(C.randomAccountColor(others));
      });
      nameInput.addEventListener('input', function () {
        var nm = nameInput.value.trim() || user.displayName;
        namePrev.textContent = nm;
        if (!(profileDraftAvatar !== undefined ? profileDraftAvatar : user.avatar)) {
          avPrev.textContent = nm.charAt(0);
        }
      });

      document.getElementById('btn-pp-upload-avatar').addEventListener('click', function () { avFile.click(); });
      avFile.addEventListener('change', function (ev) {
        var file = ev.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function (e) {
          var img = new Image();
          img.onload = function () {
            var size = 256;
            var canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            var ctx = canvas.getContext('2d');
            var minSide = Math.min(img.width, img.height);
            var sx = (img.width - minSide) / 2;
            var sy = (img.height - minSide) / 2;
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
            var dataUrl = canvas.toDataURL('image/jpeg', 0.82);
            profileDraftAvatar = dataUrl;
            avPrev.innerHTML = '<img class="avatar-img" src="' + C.escapeHtml(dataUrl) + '" alt="Preview" />';
            rmAvBtn.classList.remove('hidden');
          };
          img.src = e.target.result;
        };
        reader.readAsDataURL(file);
      });
      rmAvBtn.addEventListener('click', function () {
        profileDraftAvatar = '';
        avFile.value = '';
        avPrev.textContent = (nameInput.value.trim() || user.displayName).charAt(0);
        rmAvBtn.classList.add('hidden');
      });

      document.getElementById('profile-page-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        user.displayName = nameInput.value.trim() || user.displayName;
        user.nickname = document.getElementById('pp-nickname').value.trim();
        user.bio = document.getElementById('pp-bio').value.trim();
        user.status = document.getElementById('pp-status').value;
        user.email = document.getElementById('pp-email').value.trim();
        user.phone = document.getElementById('pp-phone').value.trim();
        user.address = document.getElementById('pp-address').value.trim();
        user.color = profileDraftColor || user.color;
        if (profileDraftAvatar !== undefined) user.avatar = profileDraftAvatar;
        var newPw = document.getElementById('pp-new-pw').value;
        if (newPw && newPw.length >= 4) user.passwordHash = global.FostraCrypto.hashPassword(newPw);
        C.addLog('PROFILE', 'Profil @' + user.username + ' diperbarui.');
        C.saveState();
        profileEditMode = false;
        profileDraftColor = null;
        profileDraftAvatar = undefined;
        renderAll();
        C.toast('Profil @' + user.username + ' berhasil disimpan!', 'success');
      });
    }
  }

  /* ── Typing Indicator Sync ────────────────────────────── */
  function renderTypingIndicator() {
    var el = document.getElementById('typing-indicator');
    var txt = document.getElementById('typing-text');
    var now = Date.now();
    var roomId = C.getActiveRoomId();
    var names = [];
    Object.keys(activeTypers).forEach(function (uid) {
      var t = activeTypers[uid];
      if (t.expireAt < now) delete activeTypers[uid];
      else if (t.roomId === roomId) names.push(t.name);
    });
    if (names.length === 0) el.classList.add('hidden');
    else {
      txt.textContent = names.join(', ') + ' sedang mengetik...';
      el.classList.remove('hidden');
    }
  }

  /* ── Mobile Sidebar ───────────────────────────────────── */
  function openMobileSidebar() {
    document.getElementById('left-sidebar').classList.add('open');
    document.getElementById('sidebar-backdrop').classList.remove('hidden');
  }
  function closeMobileSidebar() {
    document.getElementById('left-sidebar').classList.remove('open');
    document.getElementById('sidebar-backdrop').classList.add('hidden');
  }

  function renderAll() {
    renderSidebar();
    renderHeader();
    renderMessages();
    renderRightDrawer();
    if (activeProfileUserId && !profileEditMode) {
      renderProfilePage();
    }
  }

  /* ── Bind Chat Events ─────────────────────────────────── */
  function bindChatEvents() {
    var inp = document.getElementById('composer-input');
    inp.addEventListener('input', function () {
      inp.style.height = 'auto';
      inp.style.height = Math.min(inp.scrollHeight, 140) + 'px';
      updateCounter();
      C.broadcastTyping(C.getActiveRoomId(), inp.value.length > 0);
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(function () { C.broadcastTyping(C.getActiveRoomId(), false); }, 2500);
    });
    inp.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        sendMessage();
      }
    });
    document.getElementById('btn-send').addEventListener('click', sendMessage);
    document.getElementById('btn-cancel-context').addEventListener('click', function () {
      replyToId = null; editingMsgId = null; inp.value = ''; updateContextStrip(); updateCounter();
    });

    // Image attachment (compressed data URL)
    document.getElementById('btn-attach-image').addEventListener('click', function () {
      document.getElementById('image-file-input').click();
    });
    document.getElementById('image-file-input').addEventListener('change', function (ev) {
      var file = ev.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (e) {
        var img = new Image();
        img.onload = function () {
          var maxW = 900;
          var scale = Math.min(1, maxW / img.width);
          var c = document.createElement('canvas');
          c.width = img.width * scale;
          c.height = img.height * scale;
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          var dataUrl = c.toDataURL('image/jpeg', 0.78);
          pendingImage = { name: file.name, dataUrl: dataUrl };
          document.getElementById('composer-attachment-img').src = dataUrl;
          document.getElementById('composer-attachment-name').textContent = file.name;
          document.getElementById('composer-attachment').classList.remove('hidden');
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
    document.getElementById('btn-remove-attachment').addEventListener('click', clearAttachment);

    // Emoji picker
    var ep = document.getElementById('emoji-picker');
    ep.innerHTML = EMOJIS.map(function (em) {
      return '<button type="button" class="emoji-btn">' + em + '</button>';
    }).join('');
    ep.querySelectorAll('.emoji-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        inp.value += b.textContent;
        inp.focus();
        updateCounter();
        ep.classList.add('hidden');
      });
    });
    document.getElementById('btn-emoji-toggle').addEventListener('click', function (ev) {
      ev.stopPropagation();
      ep.classList.toggle('hidden');
    });
    document.addEventListener('click', function () { ep.classList.add('hidden'); });
    ep.addEventListener('click', function (ev) { ev.stopPropagation(); });

    // Search
    document.getElementById('sidebar-filter').addEventListener('input', renderSidebar);
    document.getElementById('btn-toggle-search').addEventListener('click', function () {
      var bar = document.getElementById('msg-search-bar');
      bar.classList.toggle('hidden');
      if (!bar.classList.contains('hidden')) document.getElementById('msg-search-input').focus();
      else { searchQuery = ''; document.getElementById('msg-search-input').value = ''; renderMessages(); }
    });
    document.getElementById('btn-close-search').addEventListener('click', function () {
      searchQuery = '';
      document.getElementById('msg-search-input').value = '';
      document.getElementById('msg-search-bar').classList.add('hidden');
      renderMessages();
    });
    document.getElementById('msg-search-input').addEventListener('input', function (ev) {
      searchQuery = ev.target.value;
      renderMessages();
    });

    // Right drawer controls
    var drawer = document.getElementById('right-drawer');
    document.getElementById('btn-toggle-members').addEventListener('click', function () {
      if (!drawer.classList.contains('closed') && rightDrawerMode === 'members') {
        drawer.classList.add('closed');
      } else {
        rightDrawerMode = 'members';
        drawer.classList.remove('closed');
        renderRightDrawer();
      }
    });
    document.getElementById('btn-toggle-pins').addEventListener('click', function () {
      if (!drawer.classList.contains('closed') && rightDrawerMode === 'pins') {
        drawer.classList.add('closed');
      } else {
        rightDrawerMode = 'pins';
        drawer.classList.remove('closed');
        renderRightDrawer();
      }
    });
    document.getElementById('btn-show-all-pins').addEventListener('click', function () {
      rightDrawerMode = 'pins';
      drawer.classList.remove('closed');
      renderRightDrawer();
    });
    document.getElementById('btn-close-right').addEventListener('click', function () {
      drawer.classList.add('closed');
    });

    // Announcement dismiss
    document.getElementById('btn-dismiss-announcement').addEventListener('click', function () {
      announcementDismissed = true;
      document.getElementById('global-announcement').classList.add('hidden');
    });

    // Mobile sidebar
    document.getElementById('btn-sidebar-open').addEventListener('click', openMobileSidebar);
    document.getElementById('btn-sidebar-close').addEventListener('click', closeMobileSidebar);
    document.getElementById('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

    // Open own profile page
    document.getElementById('btn-open-profile').addEventListener('click', function () {
      var me = C.getCurrentUser();
      if (me) {
        openProfilePage(me.id, false);
        closeMobileSidebar();
      }
    });

    // Hash routing for #profile/<username>
    window.addEventListener('hashchange', function () {
      if (!C.getCurrentUser()) return;
      var targetUser = decodeProfileFromHash();
      if (targetUser) openProfilePage(targetUser.id, false, true);
      else if (activeProfileUserId) {
        activeProfileUserId = null;
        profileEditMode = false;
        syncViewMode();
        renderAll();
      }
    });

    // Logout & replay intro
    document.getElementById('btn-logout').addEventListener('click', function () {
      if (confirm('Keluar dari akun sekarang?')) forceLogout();
    });
    document.getElementById('btn-chat-replay-intro').addEventListener('click', function () {
      C.playIntro(function () {}, true);
    });

    // Sync listener
    C.onSync(function (kind, payload) {
      if (kind === 'typing' && payload.userId !== C.getCurrentUserId()) {
        if (payload.isTyping) {
          activeTypers[payload.userId] = {
            name: payload.displayName,
            roomId: payload.roomId,
            expireAt: Date.now() + 3500
          };
        } else {
          delete activeTypers[payload.userId];
        }
        renderTypingIndicator();
      } else if (kind === 'state') {
        var me = C.getCurrentUser();
        if (me) {
          if (me.banned) { forceLogout('Akun kamu telah diblokir oleh administrator.'); return; }
          renderAll();
        } else {
          refreshLoginScreen();
        }
      }
    });

    setInterval(renderTypingIndicator, 1500);
  }

  /* ── Boot Sequence: Intro → Login → Chat ─────────────── */
  document.addEventListener('DOMContentLoaded', function () {
    bindAuthEvents();
    bindChatEvents();
    refreshLoginScreen();

    C.playIntro(function () {
      var savedId = C.getSavedSessionUserId();
      if (savedId) {
        var u = C.getUserById(savedId);
        if (u && !u.banned && (!C.getState().settings.maintenanceMode || u.role === 'admin')) {
          C.saveSession(u.id, true);
          enterChat(u);
          return;
        }
      }
      showScreen('login-screen');
      refreshLoginScreen();
    }, false);
  });

  global.FostraChat = {
    renderAll: renderAll,
    refreshLoginScreen: refreshLoginScreen,
    forceLogout: forceLogout,
    openProfilePage: openProfilePage,
    closeProfilePage: closeProfilePage,
    resetAnnouncementDismiss: function () { announcementDismissed = false; }
  };
})(window);
