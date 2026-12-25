/* ═══════════════════════════════════════════════════════════
   FOSTRA CORE — State, Sync, Theme, Intro & Hidden PIN Gate
═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'fostra_social_state_v2';
  var SESSION_KEY = 'fostra_social_session_v2';
  var CHANNEL_NAME = 'fostra_social_sync_v1';

  // Seeded SHA-256 digests (salted)
  var DEFAULT_PIN_HASH = '13322bd0c876d3f7b4f4eac0ac99a620f545ca1ee536085bb24a9e3916fb3995';

  var AVATAR_COLORS = [
    '#06b6d4', '#6366f1', '#10b981', '#ec4899', '#f59e0b',
    '#8b5cf6', '#ef4444', '#14b8a6', '#3b82f6', '#f97316'
  ];

  var THEME_PRESETS = [
    { id: 'cyan', name: 'Electric Cyan', accent: '#22d3ee', accent2: '#818cf8' },
    { id: 'violet', name: 'Cyber Violet', accent: '#a78bfa', accent2: '#ec4899' },
    { id: 'emerald', name: 'Emerald Matrix', accent: '#34d399', accent2: '#22d3ee' },
    { id: 'rose', name: 'Neon Rose', accent: '#fb7185', accent2: '#c084fc' },
    { id: 'amber', name: 'Solar Amber', accent: '#fbbf24', accent2: '#f97316' },
    { id: 'arctic', name: 'Arctic Blue', accent: '#60a5fa', accent2: '#2dd4bf' }
  ];

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatMarkdown(text) {
    var safe = escapeHtml(text);
    // Code inline
    safe = safe.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    // Bold
    safe = safe.replace(/\*\*([^\*\n]+)\*\*/g, '<strong>$1</strong>');
    // Italic
    safe = safe.replace(/(^|\s)\*([^\*\n]+)\*(?=\s|$|[.,!?])/g, '$1<em>$2</em>');
    // URLs
    safe = safe.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
    return safe;
  }

  function hexToRgb(hex) {
    var clean = String(hex || '#22d3ee').replace('#', '');
    if (clean.length === 3) clean = clean.split('').map(function (c) { return c + c; }).join('');
    var num = parseInt(clean, 16);
    if (isNaN(num)) return '34, 211, 238';
    return ((num >> 16) & 255) + ', ' + ((num >> 8) & 255) + ', ' + (num & 255);
  }

  function hslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = Math.max(0, Math.min(100, s)) / 100;
    l = Math.max(0, Math.min(100, l)) / 100;
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs((h / 60) % 2 - 1));
    var m = l - c / 2;
    var r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    var toHex = function (v) { return Math.round((v + m) * 255).toString(16).padStart(2, '0'); };
    return '#' + toHex(r) + toHex(g) + toHex(b);
  }

  function hexToHue(hex) {
    var rgb = hexToRgb(hex).split(',').map(function (n) { return parseInt(n.trim(), 10) / 255; });
    var r = rgb[0], g = rgb[1], b = rgb[2];
    var max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (d === 0) return 0;
    var h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return ((h * 60) + 360) % 360;
  }

  function lightenHex(hex, amount) {
    var rgb = hexToRgb(hex).split(',').map(function (n) { return parseInt(n.trim(), 10); });
    var t = Math.max(0, Math.min(1, amount == null ? 0.32 : amount));
    var mix = function (v) { return Math.round(v + (255 - v) * t).toString(16).padStart(2, '0'); };
    return '#' + mix(rgb[0]) + mix(rgb[1]) + mix(rgb[2]);
  }

  function hueDistance(a, b) {
    var d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
  }

  function randomAccountColor(excludeColors) {
    var usedHues = (excludeColors || []).map(hexToHue);
    var bestHue = Math.floor(Math.random() * 360);
    var bestMinDist = -1;
    var minTarget = usedHues.length < 18 ? 16 : 8;
    for (var attempt = 0; attempt < 36; attempt++) {
      var h = Math.floor(Math.random() * 360);
      var minD = usedHues.length ? Math.min.apply(null, usedHues.map(function (uh) { return hueDistance(h, uh); })) : 180;
      if (minD >= minTarget) { bestHue = h; break; }
      if (minD > bestMinDist) { bestMinDist = minD; bestHue = h; }
    }
    var s = 64 + Math.floor(Math.random() * 22); // 64-85% vibrant
    var l = 42 + Math.floor(Math.random() * 11); // 42-52% crisp white-text contrast
    return hslToHex(bestHue, s, l);
  }

  function assignRandomColors(users, forceAll) {
    if (!Array.isArray(users)) return;
    var used = [];
    // Shuffle order of hue spacing so colors aren't correlated with list order
    var indices = users.map(function (_, i) { return i; });
    for (var i = indices.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = indices[i]; indices[i] = indices[j]; indices[j] = tmp;
    }
    indices.forEach(function (idx) {
      var u = users[idx];
      if (!u) return;
      if (!forceAll && u.color) { used.push(u.color); return; }
      var col = randomAccountColor(used);
      u.color = col;
      used.push(col);
    });
  }

  function renderAvatarInner(user) {
    if (user && user.avatar) {
      return '<img class="avatar-img" src="' + escapeHtml(user.avatar) + '" alt="' + escapeHtml(user.displayName || '') + '" />';
    }
    return escapeHtml(user && user.displayName ? user.displayName.charAt(0) : '?');
  }

  function applyAvatarToElement(el, user) {
    if (!el) return;
    var color = (user && user.color) || '#64748b';
    el.style.background = color;
    if (user && user.avatar) {
      el.innerHTML = '<img class="avatar-img" src="' + escapeHtml(user.avatar) + '" alt="' + escapeHtml(user.displayName || '') + '" />';
    } else {
      el.textContent = user && user.displayName ? user.displayName.charAt(0) : '?';
    }
  }

  function formatTime(ts) {
    var d = new Date(ts);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function formatDateLabel(ts) {
    var d = new Date(ts);
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var target = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    var diff = Math.round((today - target) / 86400000);
    if (diff === 0) return 'Hari Ini';
    if (diff === 1) return 'Kemarin';
    return d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function formatFullDateTime(ts) {
    return new Date(ts).toLocaleString('id-ID', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  }

  function getDefaultState() {
    var now = Date.now();
    var min = 60000;
    return {
      version: 1,
      settings: {
        appName: 'FOSTRA',
        appSubtitle: 'GEN 14 · SOCIAL',
        welcomeText: 'Masuk dengan akun terdaftar · Ruang Sosial Generasi Ke-14',
        accent: '#22d3ee',
        accent2: '#818cf8',
        themeId: 'cyan',
        introEnabled: true,
        introDuration: 'normal', // fast | normal | cinematic
        introAllowSkip: true,
        introParticles: true,
        allowRegistration: false, // Registered accounts only by default!
        maintenanceMode: false,
        maintenanceMessage: 'Sistem FOSTRA sedang dalam pemeliharaan. Silakan coba kembali beberapa saat lagi.',
        globalReadOnly: false,
        slowModeSec: 0,
        maxMessageLength: 2000,
        wordFilterList: '',
        wordFilterMode: 'censor', // censor | block
        announcementEnabled: true,
        announcementText: 'Selamat datang di FOSTRA Gen 14 Digital Hub! Jaga etika, solidaritas, dan tetap kreatif.',
        announcementType: 'info', // info | warning | danger | success
        announcementDismissible: true,
        adminPinHash: DEFAULT_PIN_HASH,
        hiddenLogoTapEnabled: true,
        hiddenShortcutEnabled: true,
        accountColorsRandomized: true
      },
      users: [
          {
              "id":  "u_my2mob8l_u0f3b",
              "username":  "azka",
              "displayName":  "Azka Aydin M. A",
              "passwordHash":  "b0de3d8bb96973d63e57d74d08c9cee1c1ae13ce4311cffdf7de54540a1eb475",
              "role":  "member",
              "badge":  "",
              "email":  "",
              "phone":  "",
              "address":  "",
              "nickname":  "",
              "bio":  "",
              "color":  "#06b6d4",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8l_xat80",
              "username":  "alfian",
              "displayName":  "Muhammad Aufaa Alfiyansyah",
              "passwordHash":  "fb09d585e77abecf6c7f0766c37b5eb4f6af6c5abaf573ce2ef607a1eb017f5e",
              "role":  "member",
              "badge":  "",
              "email":  "mohamadalfiansyah5@gmail.com",
              "phone":  "82131067245",
              "address":  "Jl pemuda no 43 Tuban, Jawa timur, indonesia",
              "nickname":  "Bajing",
              "bio":  "",
              "color":  "#ec4899",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8l_r241x",
              "username":  "rizz",
              "displayName":  "M.A.Rizqy.A.H.",
              "passwordHash":  "ab50739386e9e7d336838f3444cf5860d8f297d3a6581333489d3a3337aa3db9",
              "role":  "member",
              "badge":  "",
              "email":  "rizkialvian054@gmail.com",
              "phone":  "85608671682",
              "address":  "palang tuban",
              "nickname":  "ireng",
              "bio":  "",
              "color":  "#10b981",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8m_xtdcr",
              "username":  "hetzer",
              "displayName":  "Muhammad Azka Nurul Syahmi",
              "passwordHash":  "9a063367386d86c8f1634e1e1bcb562c2b1f3204ba78847a966b000adad0c5c5",
              "role":  "member",
              "badge":  "",
              "email":  "azkami126111coding@gmail.com",
              "phone":  "85875791117",
              "address":  "Nglajer, Kacangan, Modo, Lamongan",
              "nickname":  "Samin",
              "bio":  "",
              "color":  "#ec4899",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8m_1aatc",
              "username":  "ilyas",
              "displayName":  "Mochammad Ilyasa F.F",
              "passwordHash":  "89933ce1eac2f6fa244ed8a4288d4960557f8761499ce6b678015ab316f86a55",
              "role":  "member",
              "badge":  "",
              "email":  "",
              "phone":  "",
              "address":  "Perbon Jl Manggis no 126",
              "nickname":  "",
              "bio":  "",
              "color":  "#f59e0b",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8m_j40hf",
              "username":  "nopal",
              "displayName":  "Naufal Dzakwan Fauzi",
              "passwordHash":  "ba640fd6098b991a085f28a1d33a8d4fa0f8f98cd03552bbca2753301f36adda",
              "role":  "member",
              "badge":  "",
              "email":  "",
              "phone":  "",
              "address":  "",
              "nickname":  "LC",
              "bio":  "",
              "color":  "#8b5cf6",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8m_6klcj",
              "username":  "danish",
              "displayName":  "Muhammad Danish Asy syafiiq",
              "passwordHash":  "934c8259ca5404037938e8cb6d3b52675ebbb70edc695a8d03d4086948197c93",
              "role":  "member",
              "badge":  "",
              "email":  "muhammaddanishasysyafiiq@gmail.com",
              "phone":  "85852108313",
              "address":  "Tasikmadu panjunan",
              "nickname":  "Gading",
              "bio":  "",
              "color":  "#ef4444",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8m_mcoea",
              "username":  "fiqri",
              "displayName":  "M. Azizal Fiqri A",
              "passwordHash":  "e50cd061e78dddec2c7091e5be4185f0ac877e1ba92d657d1fc0b9322d7a495c",
              "role":  "member",
              "badge":  "",
              "email":  "",
              "phone":  "",
              "address":  "",
              "nickname":  "Samsir",
              "bio":  "",
              "color":  "#14b8a6",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8q_x0m0q",
              "username":  "radit",
              "displayName":  "Raditya Achmad Al Hafizh",
              "passwordHash":  "b0de3d8bb96973d63e57d74d08c9cee1c1ae13ce4311cffdf7de54540a1eb475",
              "role":  "member",
              "badge":  "",
              "email":  "",
              "phone":  "85608964113",
              "address":  "Lamongan",
              "nickname":  "Pelzz",
              "bio":  "",
              "color":  "#3b82f6",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8q_o6o7l",
              "username":  "ilzam",
              "displayName":  "M. Ilzam A",
              "passwordHash":  "beb10e76c6f439eb1273037d9c67250fdae2a715e7b550ef3ad0e4831d0f316d",
              "role":  "member",
              "badge":  "",
              "email":  "",
              "phone":  "",
              "address":  "",
              "nickname":  "",
              "bio":  "",
              "color":  "#f97316",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8q_c5q1q",
              "username":  "fabio",
              "displayName":  "Fabio Aqilla Zayyani",
              "passwordHash":  "960e3380fb48192d08637efcd46a4860c89ee2a90e6073ea87dc7021ece0d9bb",
              "role":  "member",
              "badge":  "",
              "email":  "rhadfr@gmail.com",
              "phone":  "81333158399",
              "address":  "Jln Walisongo",
              "nickname":  "Bio",
              "bio":  "",
              "color":  "#06b6d4",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8q_6x5qh",
              "username":  "tsaqif",
              "displayName":  "Muhammad Yosa Tsaqif",
              "passwordHash":  "06b8a526c4f22fd6314416e03291f93aeb12a0f62bbe11d5696937b359cb0ecc",
              "role":  "member",
              "badge":  "",
              "email":  "yosatsaqif@gmail.com",
              "phone":  "81214113660",
              "address":  "tuban,palang",
              "nickname":  "yosatsaqif",
              "bio":  "",
              "color":  "#6366f1",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8q_cc8mc",
              "username":  "aufa",
              "displayName":  "Fadhil Aufa Zahir",
              "passwordHash":  "5ec159d411d8ed2bf6ab5d27ae141fff60052c2b74f5efdf5c3927bc74d8236c",
              "role":  "member",
              "badge":  "",
              "email":  "aufa50602@gmail.com",
              "phone":  "85746104339",
              "address":  "Palang",
              "nickname":  "Aufa",
              "bio":  "",
              "color":  "#10b981",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8q_jyvpl",
              "username":  "hilmi",
              "displayName":  "Hilmi Maulana H",
              "passwordHash":  "cd2732ef4e408411d82935775e33f98cc139387bf548f4fe522236c3d441fa20",
              "role":  "member",
              "badge":  "",
              "email":  "maulanahilmi729@gmail.com",
              "phone":  "85189858382",
              "address":  "tuban",
              "nickname":  "suki",
              "bio":  "",
              "color":  "#ec4899",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8r_87uv2",
              "username":  "satria",
              "displayName":  "A.Satria.Al-yachfa.C",
              "passwordHash":  "f776cf4a4b5905fe3e8e99286749b4d82bb7248b13b4faeddbea07a33f5bd3f8",
              "role":  "member",
              "badge":  "",
              "email":  "satriayachfa@gmail.com",
              "phone":  "82221187422",
              "address":  "Sidang tuban",
              "nickname":  "Pace",
              "bio":  "",
              "color":  "#f59e0b",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8r_lyqb2",
              "username":  "kenn",
              "displayName":  "M.Ken Ndaru K",
              "passwordHash":  "24095e721f65d6fa0bab88b19f796d65b90ca60be80f1486d3771554fee4e5d3",
              "role":  "member",
              "badge":  "",
              "email":  "kenndaru1@gmail.com",
              "phone":  "82132968846",
              "address":  "Lamongan,brondong",
              "nickname":  "hihu",
              "bio":  "",
              "color":  "#8b5cf6",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          },
          {
              "id":  "u_my2mob8r_evtuv",
              "username":  "atharizz",
              "displayName":  "Ahmad Maula Atharizz Zaeni",
              "passwordHash":  "dd72f83f2d4e8ec2f7a6ee03794cdd4dedf2b508350ed1325fd8fba1f72eea34",
              "role":  "member",
              "badge":  "",
              "email":  "",
              "phone":  "81333664090",
              "address":  "",
              "nickname":  "Atharizz",
              "bio":  "",
              "color":  "#ef4444",
              "status":  "offline",
              "banned":  false,
              "banReason":  "",
              "createdAt":  1798181227748,
              "lastSeen":  1798181227748
          }
      ],
      channels: [
        { id: 'c_umum', name: 'umum', icon: '💬', description: 'Ruang obrolan utama keluarga besar FOSTRA Gen 14.', readOnly: false, locked: false },
        { id: 'c_pengumuman', name: 'pengumuman', icon: '📣', description: 'Informasi resmi & agenda penting angkatan.', readOnly: true, locked: false },
        { id: 'c_diskusi', name: 'diskusi-gen14', icon: '⚡', description: 'Brainstorming event, proyek, dan ide masa depan.', readOnly: false, locked: false },
        { id: 'c_karya', name: 'media-karya', icon: '🎨', description: 'Berbagi foto, poster, desain, dan dokumentasi.', readOnly: false, locked: false },
        { id: 'c_random', name: 'random', icon: '🎮', description: 'Santai, meme, musik, dan obrolan ringan.', readOnly: false, locked: false }
      ],
      messages: [
        {
          id: 'm_welcome_1',
          roomId: 'c_pengumuman',
          userId: null,
          text: '**Selamat datang di FOSTRA — The Fourteenth Generation!**\nRuang sosial digital eksklusif khusus anggota terdaftar. Gunakan saluran dengan bijak dan saling menghormati.',
          image: null,
          replyTo: null,
          reactions: {},
          pinned: true,
          edited: false,
          system: true,
          createdAt: now - min * 5
        },
        {
          id: 'm_welcome_2',
          roomId: 'c_umum',
          userId: null,
          text: 'Ruang obrolan **FOSTRA Gen 14** telah aktif. Silakan saling sapa dan jaga solidaritas!',
          image: null,
          replyTo: null,
          reactions: {},
          pinned: false,
          edited: false,
          system: true,
          createdAt: now - min * 2
        }
      ],
      logs: [
        { id: uid('log'), ts: now, type: 'SYSTEM', message: 'Inisialisasi sistem FOSTRA Gen 14 selesai.' }
      ]
    };
  }

  function createFreshDefaultState() {
    var fresh = getDefaultState();
    assignRandomColors(fresh.users, true);
    fresh.settings.accountColorsRandomized = true;
    return fresh;
  }

  function ensureRandomColorsMigration(st) {
    if (!st || !st.settings || !Array.isArray(st.users)) return false;
    if (!st.settings.accountColorsRandomized) {
      assignRandomColors(st.users, true);
      st.settings.accountColorsRandomized = true;
      return true;
    }
    return false;
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createFreshDefaultState();
      var parsed = JSON.parse(raw);
      var def = getDefaultState();
      var hadFlag = parsed.settings && typeof parsed.settings.accountColorsRandomized === 'boolean';
      parsed.settings = Object.assign({}, def.settings, parsed.settings || {});
      if (!hadFlag) parsed.settings.accountColorsRandomized = false;
      parsed.users = Array.isArray(parsed.users) ? parsed.users : def.users;
      parsed.channels = Array.isArray(parsed.channels) ? parsed.channels : def.channels;
      parsed.messages = Array.isArray(parsed.messages) ? parsed.messages : def.messages;
      parsed.logs = Array.isArray(parsed.logs) ? parsed.logs : def.logs;
      if (ensureRandomColorsMigration(parsed)) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed)); } catch (e) {}
      }
      return parsed;
    } catch (e) {
      return createFreshDefaultState();
    }
  }

  var state = loadState();
  var currentUserId = null;
  var adminUnlocked = false;
  var activeRoomId = state.channels[0] ? state.channels[0].id : null;
  var syncListeners = [];
  var bc = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(CHANNEL_NAME);
      bc.onmessage = function (ev) {
        if (!ev || !ev.data) return;
        if (ev.data.type === 'STATE_UPDATE') {
          state = loadState();
          applyTheme();
          notifySync('state', ev.data);
        } else if (ev.data.type === 'TYPING') {
          notifySync('typing', ev.data);
        } else if (ev.data.type === 'FORCE_LOGOUT' && ev.data.userId === currentUserId) {
          if (global.FostraChat && global.FostraChat.forceLogout) {
            global.FostraChat.forceLogout('Sesi kamu telah diakhiri oleh administrator.');
          }
        }
      };
    }
  } catch (e) {}

  window.addEventListener('storage', function (ev) {
    if (ev.key === STORAGE_KEY) {
      state = loadState();
      applyTheme();
      notifySync('state', {});
    }
  });

  function saveState(skipBroadcast) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (!skipBroadcast && bc) {
        bc.postMessage({ type: 'STATE_UPDATE', ts: Date.now() });
      }
    } catch (e) {
      // Even if localStorage hits 5 MB quota (e.g. many images), IndexedDB/SQLite still persists it
      if (!global.FostraDB || global.FostraDB.getMode() === 'localstorage') {
        toast('Penyimpanan lokal penuh! Pertimbangkan menghapus pesan bergambar lama.', 'error');
      }
    }
    if (global.FostraDB && global.FostraDB.persist) {
      global.FostraDB.persist(state);
    }
  }

  function addLog(type, message) {
    state.logs.unshift({ id: uid('log'), ts: Date.now(), type: type, message: message });
    if (state.logs.length > 250) state.logs.length = 250;
  }

  function broadcastTyping(roomId, isTyping) {
    if (!bc || !currentUserId) return;
    var u = getUserById(currentUserId);
    if (!u) return;
    bc.postMessage({
      type: 'TYPING',
      roomId: roomId,
      userId: currentUserId,
      displayName: u.displayName,
      isTyping: !!isTyping
    });
  }

  function broadcastForceLogout(userId) {
    if (bc) bc.postMessage({ type: 'FORCE_LOGOUT', userId: userId });
  }

  function onSync(fn) {
    syncListeners.push(fn);
  }
  function notifySync(kind, payload) {
    syncListeners.forEach(function (fn) { fn(kind, payload); });
  }

  function getUserById(id) {
    return state.users.find(function (u) { return u.id === id; }) || null;
  }
  function getUserByUsername(name) {
    var clean = String(name || '').trim().toLowerCase().replace(/^@+/, '');
    return state.users.find(function (u) { return u.username.toLowerCase() === clean; }) || null;
  }
  function getChannelById(id) {
    return state.channels.find(function (c) { return c.id === id; }) || null;
  }
  function getDmRoomId(u1, u2) {
    return 'dm_' + [u1, u2].sort().join('__');
  }

  function saveSession(userId, remember) {
    currentUserId = userId;
    try {
      sessionStorage.setItem(SESSION_KEY, userId || '');
      if (remember && userId) localStorage.setItem(SESSION_KEY, userId);
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }

  function getSavedSessionUserId() {
    try {
      var id = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
      if (id && getUserById(id) && !getUserById(id).banned) return id;
    } catch (e) {}
    return null;
  }

  /* ── Theme Engine ─────────────────────────────────────── */
  function applyTheme() {
    var s = state.settings;
    var root = document.documentElement;
    root.style.setProperty('--accent', s.accent || '#22d3ee');
    root.style.setProperty('--accent-2', s.accent2 || '#818cf8');
    root.style.setProperty('--accent-rgb', hexToRgb(s.accent || '#22d3ee'));
    document.title = s.appName + ' — The Fourteenth Generation';

    var brandTitle = document.getElementById('sidebar-app-name');
    var brandSub = document.getElementById('sidebar-app-sub');
    var welcomeEl = document.getElementById('login-welcome-text');
    if (brandTitle) brandTitle.textContent = s.appName || 'FOSTRA';
    if (brandSub) brandSub.textContent = s.appSubtitle || 'GEN 14 · SOCIAL';
    if (welcomeEl) welcomeEl.textContent = s.welcomeText || '';
  }

  /* ── Toast Notifications ──────────────────────────────── */
  function toast(message, type, ms) {
    var box = document.getElementById('toast-container');
    if (!box) return;
    var el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    var icon = type === 'success' ? '✓' : type === 'error' ? '!' : '◆';
    el.innerHTML = '<span style="font-weight:800;color:' +
      (type === 'success' ? 'var(--success)' : type === 'error' ? 'var(--danger)' : 'var(--accent)') +
      '">' + icon + '</span><span>' + escapeHtml(message) + '</span>';
    box.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transform = 'translateX(20px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(function () { el.remove(); }, 260);
    }, ms || 3000);
  }

  /* ── Lightbox ─────────────────────────────────────────── */
  function openLightbox(src) {
    var lb = document.createElement('div');
    lb.className = 'lightbox';
    lb.innerHTML = '<img src="' + src + '" alt="Preview" />';
    lb.onclick = function () { lb.remove(); };
    document.body.appendChild(lb);
  }

  /* ── Ambient Background Grid + Floating Nodes ─────────── */
  function startAmbientCanvas() {
    var canvas = document.getElementById('bg-canvas');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var nodes = [];
    var w = 0, h = 0;

    function resize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
      var count = Math.min(48, Math.floor((w * h) / 28000));
      nodes = [];
      for (var i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.35,
          vy: (Math.random() - 0.5) * 0.35,
          r: Math.random() * 1.8 + 0.7
        });
      }
    }
    resize();
    window.addEventListener('resize', resize);

    function draw() {
      ctx.clearRect(0, 0, w, h);
      var rgb = hexToRgb(state.settings.accent || '#22d3ee');

      // Subtle digital grid
      ctx.strokeStyle = 'rgba(' + rgb + ', 0.04)';
      ctx.lineWidth = 1;
      var step = 64;
      for (var gx = 0; gx < w; gx += step) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
      }
      for (var gy = 0; gy < h; gy += step) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
      }

      if (state.settings.introParticles !== false) {
        for (var i = 0; i < nodes.length; i++) {
          var n = nodes[i];
          n.x += n.vx; n.y += n.vy;
          if (n.x < 0 || n.x > w) n.vx *= -1;
          if (n.y < 0 || n.y > h) n.vy *= -1;
          ctx.fillStyle = 'rgba(' + rgb + ', 0.55)';
          ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); ctx.fill();
          for (var j = i + 1; j < nodes.length; j++) {
            var m = nodes[j];
            var dx = n.x - m.x, dy = n.y - m.y;
            var dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 130) {
              ctx.strokeStyle = 'rgba(' + rgb + ', ' + ((1 - dist / 130) * 0.16) + ')';
              ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(m.x, m.y); ctx.stroke();
            }
          }
        }
      }
      requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
  }

  /* ── Cinematic Intro Controller ───────────────────────── */
  var introTimers = [];
  var introRaf = null;
  var introCallback = null;

  function clearIntroTimers() {
    introTimers.forEach(function (t) { clearTimeout(t); });
    introTimers = [];
    if (introRaf) { cancelAnimationFrame(introRaf); introRaf = null; }
  }

  function startIntroParticles() {
    var canvas = document.getElementById('intro-canvas');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var w = canvas.width = window.innerWidth;
    var h = canvas.height = window.innerHeight;
    var particles = [];
    var total = state.settings.introParticles === false ? 0 : 72;
    for (var i = 0; i < total; i++) {
      var angle = Math.random() * Math.PI * 2;
      var speed = Math.random() * 0.7 + 0.18;
      particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: Math.random() * 2.2 + 0.7,
        alpha: Math.random() * 0.65 + 0.2
      });
    }
    function loop() {
      ctx.clearRect(0, 0, w, h);
      var rgb = hexToRgb(state.settings.accent || '#22d3ee');
      // Perspective center glow
      var grad = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.45);
      grad.addColorStop(0, 'rgba(' + rgb + ', 0.14)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
        ctx.fillStyle = 'rgba(' + rgb + ', ' + p.alpha + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
        for (var j = i + 1; j < particles.length; j++) {
          var q = particles[j];
          var d = Math.hypot(p.x - q.x, p.y - q.y);
          if (d < 110) {
            ctx.strokeStyle = 'rgba(' + rgb + ', ' + ((1 - d / 110) * 0.2) + ')';
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
          }
        }
      }
      introRaf = requestAnimationFrame(loop);
    }
    loop();
  }

  function playIntro(onDone, forcePlay) {
    clearIntroTimers();
    var screen = document.getElementById('intro-screen');
    var skipBtn = document.getElementById('btn-skip-intro');
    var fill = document.getElementById('intro-progress-fill');
    var pctEl = document.getElementById('intro-percent');
    var statusEl = document.getElementById('intro-status');
    introCallback = onDone;

    if (!forcePlay && state.settings.introEnabled === false) {
      screen.classList.add('hidden');
      if (onDone) onDone();
      return;
    }

    var scale = state.settings.introDuration === 'fast' ? 0.68
      : state.settings.introDuration === 'cinematic' ? 1.32 : 1.0;

    // Reset classes cleanly to retrigger animations on replay
    screen.className = 'screen intro-screen';
    void screen.offsetWidth;
    screen.classList.add('phase-1');
    if (skipBtn) skipBtn.classList.toggle('hidden', state.settings.introAllowSkip === false && !forcePlay);

    fill.style.width = '0%';
    pctEl.textContent = '0%';
    statusEl.textContent = 'INITIALIZING FOSTRA NODE...';
    startIntroParticles();

    var totalMs = Math.round(4200 * scale);
    var start = Date.now();
    var progressTick = setInterval(function () {
      var p = Math.min(100, Math.round(((Date.now() - start) / totalMs) * 100));
      fill.style.width = p + '%';
      pctEl.textContent = p + '%';
      if (p >= 100) clearInterval(progressTick);
    }, 55);
    introTimers.push(progressTick);

    introTimers.push(setTimeout(function () {
      screen.classList.add('phase-2');
      statusEl.textContent = 'VERIFYING GENERATION XIV...';
    }, Math.round(1050 * scale)));

    introTimers.push(setTimeout(function () {
      screen.classList.add('phase-3');
      statusEl.textContent = 'ESTABLISHING SECURE CHANNEL...';
    }, Math.round(2050 * scale)));

    introTimers.push(setTimeout(function () {
      screen.classList.add('phase-4');
      statusEl.textContent = 'SYSTEM READY · WELCOME';
    }, Math.round(3000 * scale)));

    introTimers.push(setTimeout(finishIntro, totalMs + 150));
  }

  function finishIntro() {
    clearIntroTimers();
    var screen = document.getElementById('intro-screen');
    screen.classList.add('intro-exit');
    setTimeout(function () {
      screen.classList.add('hidden');
      screen.classList.remove('intro-exit', 'phase-1', 'phase-2', 'phase-3', 'phase-4');
      if (introCallback) {
        var cb = introCallback;
        introCallback = null;
        cb();
      }
    }, 580);
  }

  /* ── Hidden Admin Trigger & Discreet PIN Gate ─────────── */
  var logoTapCount = 0;
  var logoTapTimer = null;
  var pinFailCount = 0;
  var pinLockUntil = 0;

  function registerHiddenLogoTap() {
    if (state.settings.hiddenLogoTapEnabled === false) return;
    logoTapCount++;
    clearTimeout(logoTapTimer);
    if (logoTapCount >= 5) {
      logoTapCount = 0;
      openPinModal();
      return;
    }
    logoTapTimer = setTimeout(function () { logoTapCount = 0; }, 2200);
  }

  function initHiddenTriggers() {
    var loginLogo = document.getElementById('login-logo-trigger');
    var sideLogo = document.getElementById('sidebar-logo-trigger');
    if (loginLogo) loginLogo.addEventListener('click', registerHiddenLogoTap);
    if (sideLogo) sideLogo.addEventListener('click', registerHiddenLogoTap);

    document.addEventListener('keydown', function (ev) {
      if (state.settings.hiddenShortcutEnabled === false) return;
      if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.key.toLowerCase() === 'a') {
        ev.preventDefault();
        openPinModal();
      }
    });

    // PIN Modal controls
    var modal = document.getElementById('pin-modal');
    var closeBtn = document.getElementById('btn-pin-close');
    var boxes = Array.prototype.slice.call(document.querySelectorAll('#pin-inputs .pin-box'));
    var keypad = document.querySelectorAll('.pin-keypad .key-btn');

    function clearPinInputs() {
      boxes.forEach(function (b) { b.value = ''; });
      if (boxes[0]) boxes[0].focus();
    }

    function getPinValue() {
      return boxes.map(function (b) { return b.value; }).join('');
    }

    function showPinError(msg) {
      var err = document.getElementById('pin-error');
      var dlg = modal.querySelector('.pin-dialog');
      err.textContent = msg;
      err.classList.remove('hidden');
      dlg.classList.remove('shake');
      void dlg.offsetWidth;
      dlg.classList.add('shake');
    }

    function verifyPin() {
      var now = Date.now();
      if (now < pinLockUntil) {
        var wait = Math.ceil((pinLockUntil - now) / 1000);
        showPinError('Terlalu banyak percobaan. Tunggu ' + wait + ' detik.');
        clearPinInputs();
        return;
      }
      var code = getPinValue();
      if (code.length !== 6) return;

      var enteredHash = global.FostraCrypto.hashPin(code);
      if (enteredHash === state.settings.adminPinHash) {
        pinFailCount = 0;
        adminUnlocked = true;
        addLog('ADMIN_PIN', 'Akses panel admin dibuka melalui verifikasi PIN.');
        saveState();
        closePinModal();
        if (global.FostraAdmin && global.FostraAdmin.open) {
          global.FostraAdmin.open();
        }
      } else {
        pinFailCount++;
        addLog('SECURITY', 'Percobaan kode akses admin gagal (' + pinFailCount + ').');
        saveState();
        if (pinFailCount >= 5) {
          pinLockUntil = Date.now() + 15000;
          pinFailCount = 0;
          showPinError('Akses dikunci sementara (15 detik).');
        } else {
          showPinError('Kode akses tidak valid.');
        }
        clearPinInputs();
      }
    }

    boxes.forEach(function (box, idx) {
      box.addEventListener('input', function () {
        box.value = box.value.replace(/\D/g, '').slice(0, 1);
        document.getElementById('pin-error').classList.add('hidden');
        if (box.value && idx < boxes.length - 1) boxes[idx + 1].focus();
        if (getPinValue().length === 6) setTimeout(verifyPin, 90);
      });
      box.addEventListener('keydown', function (ev) {
        if (ev.key === 'Backspace' && !box.value && idx > 0) {
          boxes[idx - 1].value = '';
          boxes[idx - 1].focus();
        } else if (ev.key === 'Escape') {
          closePinModal();
        } else if (ev.key === 'Enter') {
          verifyPin();
        }
      });
      box.addEventListener('paste', function (ev) {
        ev.preventDefault();
        var text = (ev.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').slice(0, 6);
        for (var i = 0; i < boxes.length; i++) boxes[i].value = text[i] || '';
        if (text.length === 6) setTimeout(verifyPin, 80);
      });
    });

    keypad.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-key');
        document.getElementById('pin-error').classList.add('hidden');
        if (key === 'clear') {
          clearPinInputs();
          return;
        }
        if (key === 'back') {
          for (var i = boxes.length - 1; i >= 0; i--) {
            if (boxes[i].value) { boxes[i].value = ''; boxes[i].focus(); break; }
          }
          return;
        }
        for (var j = 0; j < boxes.length; j++) {
          if (!boxes[j].value) {
            boxes[j].value = key;
            if (j < boxes.length - 1) boxes[j + 1].focus();
            if (getPinValue().length === 6) setTimeout(verifyPin, 90);
            break;
          }
        }
      });
    });

    closeBtn.addEventListener('click', closePinModal);
    modal.addEventListener('click', function (ev) {
      if (ev.target === modal) closePinModal();
    });
  }

  function openPinModal() {
    var modal = document.getElementById('pin-modal');
    if (!modal) return;
    document.getElementById('pin-error').classList.add('hidden');
    var boxes = modal.querySelectorAll('.pin-box');
    boxes.forEach(function (b) { b.value = ''; });
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(function () { if (boxes[0]) boxes[0].focus(); }, 60);
  }

  function closePinModal() {
    var modal = document.getElementById('pin-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
  }

  /* ── Init Skip Button ─────────────────────────────────── */
  document.addEventListener('DOMContentLoaded', function () {
    applyTheme();
    startAmbientCanvas();
    initHiddenTriggers();

    if (global.FostraDB && global.FostraDB.init) {
      global.FostraDB.init(state, function (loadedState) {
        var def = getDefaultState();
        if (loadedState && loadedState.users) {
          var hadFlag = loadedState.settings && typeof loadedState.settings.accountColorsRandomized === 'boolean';
          loadedState.settings = Object.assign({}, def.settings, loadedState.settings || {});
          if (!hadFlag) loadedState.settings.accountColorsRandomized = false;
          loadedState.users = Array.isArray(loadedState.users) ? loadedState.users : def.users;
          loadedState.channels = Array.isArray(loadedState.channels) ? loadedState.channels : def.channels;
          loadedState.messages = Array.isArray(loadedState.messages) ? loadedState.messages : def.messages;
          loadedState.logs = Array.isArray(loadedState.logs) ? loadedState.logs : def.logs;
          var migrated = ensureRandomColorsMigration(loadedState);
          state = loadedState;
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
          if (migrated && global.FostraDB && global.FostraDB.persist) {
            global.FostraDB.persist(state);
          }
          applyTheme();
          notifySync('state', { source: 'db' });
        }
      });
    }

    var skipBtn = document.getElementById('btn-skip-intro');
    if (skipBtn) skipBtn.addEventListener('click', finishIntro);
  });

  global.FostraCore = {
    AVATAR_COLORS: AVATAR_COLORS,
    THEME_PRESETS: THEME_PRESETS,
    uid: uid,
    escapeHtml: escapeHtml,
    formatMarkdown: formatMarkdown,
    hexToRgb: hexToRgb,
    lightenHex: lightenHex,
    randomAccountColor: randomAccountColor,
    assignRandomColors: assignRandomColors,
    renderAvatarInner: renderAvatarInner,
    applyAvatarToElement: applyAvatarToElement,
    formatTime: formatTime,
    formatDateLabel: formatDateLabel,
    formatFullDateTime: formatFullDateTime,
    getState: function () { return state; },
    setState: function (next) { state = next; saveState(); applyTheme(); notifySync('state', {}); },
    resetState: function () { state = createFreshDefaultState(); saveState(); applyTheme(); notifySync('state', {}); },
    saveState: saveState,
    addLog: addLog,
    onSync: onSync,
    broadcastTyping: broadcastTyping,
    broadcastForceLogout: broadcastForceLogout,
    getUserById: getUserById,
    getUserByUsername: getUserByUsername,
    getChannelById: getChannelById,
    getDmRoomId: getDmRoomId,
    getCurrentUserId: function () { return currentUserId; },
    getCurrentUser: function () { return currentUserId ? getUserById(currentUserId) : null; },
    saveSession: saveSession,
    getSavedSessionUserId: getSavedSessionUserId,
    getActiveRoomId: function () { return activeRoomId; },
    setActiveRoomId: function (id) { activeRoomId = id; },
    isAdminUnlocked: function () { return adminUnlocked; },
    lockAdmin: function () { adminUnlocked = false; },
    applyTheme: applyTheme,
    toast: toast,
    openLightbox: openLightbox,
    playIntro: playIntro,
    openPinModal: openPinModal
  };
})(window);
