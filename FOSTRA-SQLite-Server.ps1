param(
  [int]$Port = 8787,
  [switch]$InitOnly,
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$baseDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$htmlPath = Join-Path $baseDir 'FOSTRA-Social.html'
$dbPath   = Join-Path $baseDir 'fostra.sqlite'

$csCode = @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class WinSqlite : IDisposable {
    const string DLL = "winsqlite3.dll";
    const int SQLITE_OK = 0;
    const int SQLITE_ROW = 100;
    const int SQLITE_DONE = 101;
    const int SQLITE_OPEN_READWRITE = 2;
    const int SQLITE_OPEN_CREATE = 4;
    static readonly IntPtr SQLITE_TRANSIENT = new IntPtr(-1);

    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern IntPtr sqlite3_libversion();
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_open_v2(byte[] filename, out IntPtr db, int flags, IntPtr vfs);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_close(IntPtr db);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_exec(IntPtr db, byte[] sql, IntPtr cb, IntPtr arg, out IntPtr errMsg);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern void sqlite3_free(IntPtr ptr);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern IntPtr sqlite3_errmsg(IntPtr db);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_prepare_v2(IntPtr db, byte[] sql, int nByte, out IntPtr stmt, IntPtr tail);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_step(IntPtr stmt);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_finalize(IntPtr stmt);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_reset(IntPtr stmt);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_clear_bindings(IntPtr stmt);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_bind_text(IntPtr stmt, int idx, byte[] val, int nByte, IntPtr dest);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_bind_int64(IntPtr stmt, int idx, long val);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_bind_null(IntPtr stmt, int idx);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_column_count(IntPtr stmt);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern IntPtr sqlite3_column_name(IntPtr stmt, int col);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern IntPtr sqlite3_column_text(IntPtr stmt, int col);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_column_bytes(IntPtr stmt, int col);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern int sqlite3_column_type(IntPtr stmt, int col);
    [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)]
    static extern long sqlite3_column_int64(IntPtr stmt, int col);

    IntPtr _db;

    static byte[] ToUtf8(string s) {
        if (s == null) return new byte[] { 0 };
        var b = Encoding.UTF8.GetBytes(s);
        var z = new byte[b.Length + 1];
        Array.Copy(b, z, b.Length);
        return z;
    }

    static string FromUtf8Ptr(IntPtr ptr, int len) {
        if (ptr == IntPtr.Zero || len <= 0) return "";
        byte[] buf = new byte[len];
        Marshal.Copy(ptr, buf, 0, len);
        return Encoding.UTF8.GetString(buf);
    }

    static string PtrToAnsi(IntPtr p) {
        return p == IntPtr.Zero ? "" : Marshal.PtrToStringAnsi(p);
    }

    public static string LibVersion() {
        return PtrToAnsi(sqlite3_libversion());
    }

    public WinSqlite(string path) {
        int rc = sqlite3_open_v2(ToUtf8(path), out _db, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE, IntPtr.Zero);
        if (rc != SQLITE_OK) throw new Exception("sqlite3_open_v2 failed: " + rc);
    }

    public void Exec(string sql) {
        IntPtr err;
        int rc = sqlite3_exec(_db, ToUtf8(sql), IntPtr.Zero, IntPtr.Zero, out err);
        if (rc != SQLITE_OK) {
            string msg = err != IntPtr.Zero ? PtrToAnsi(err) : PtrToAnsi(sqlite3_errmsg(_db));
            if (err != IntPtr.Zero) sqlite3_free(err);
            throw new Exception("SQLite Error: " + msg);
        }
    }

    public IntPtr Prepare(string sql) {
        byte[] b = ToUtf8(sql);
        IntPtr stmt;
        int rc = sqlite3_prepare_v2(_db, b, b.Length - 1, out stmt, IntPtr.Zero);
        if (rc != SQLITE_OK) throw new Exception("Prepare Error: " + PtrToAnsi(sqlite3_errmsg(_db)));
        return stmt;
    }

    public void BindText(IntPtr stmt, int idx, string val) {
        if (val == null) { sqlite3_bind_null(stmt, idx); return; }
        byte[] b = Encoding.UTF8.GetBytes(val);
        sqlite3_bind_text(stmt, idx, b, b.Length, SQLITE_TRANSIENT);
    }
    public void BindInt64(IntPtr stmt, int idx, long val) { sqlite3_bind_int64(stmt, idx, val); }
    public void BindNull(IntPtr stmt, int idx) { sqlite3_bind_null(stmt, idx); }
    public void StepDone(IntPtr stmt) {
        int rc = sqlite3_step(stmt);
        if (rc != SQLITE_DONE && rc != SQLITE_ROW) throw new Exception("Step Error: " + PtrToAnsi(sqlite3_errmsg(_db)));
        sqlite3_reset(stmt);
        sqlite3_clear_bindings(stmt);
    }
    public void FinalizeStmt(IntPtr stmt) { if (stmt != IntPtr.Zero) sqlite3_finalize(stmt); }

    public List<Dictionary<string, object>> Query(string sql) {
        var rows = new List<Dictionary<string, object>>();
        IntPtr stmt = Prepare(sql);
        try {
            int cols = sqlite3_column_count(stmt);
            string[] names = new string[cols];
            for (int i = 0; i < cols; i++) names[i] = PtrToAnsi(sqlite3_column_name(stmt, i));
            while (sqlite3_step(stmt) == SQLITE_ROW) {
                var row = new Dictionary<string, object>();
                for (int i = 0; i < cols; i++) {
                    int t = sqlite3_column_type(stmt, i);
                    if (t == 5) row[names[i]] = null;
                    else if (t == 1) row[names[i]] = sqlite3_column_int64(stmt, i);
                    else row[names[i]] = FromUtf8Ptr(sqlite3_column_text(stmt, i), sqlite3_column_bytes(stmt, i));
                }
                rows.Add(row);
            }
        } finally {
            sqlite3_finalize(stmt);
        }
        return rows;
    }

    public void Dispose() {
        if (_db != IntPtr.Zero) { sqlite3_close(_db); _db = IntPtr.Zero; }
    }
}
"@

Add-Type -TypeDefinition $csCode

$schemaSql = @"
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS settings (
  key_name TEXT PRIMARY KEY,
  value_json TEXT
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  badge TEXT,
  email TEXT,
  phone TEXT,
  address TEXT,
  nickname TEXT,
  bio TEXT,
  color TEXT,
  status TEXT,
  banned INTEGER DEFAULT 0,
  ban_reason TEXT,
  created_at INTEGER,
  last_seen INTEGER
);
CREATE TABLE IF NOT EXISTS channels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT,
  description TEXT,
  read_only INTEGER DEFAULT 0,
  locked INTEGER DEFAULT 0,
  sort_order INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  user_id TEXT,
  text_body TEXT,
  image_data TEXT,
  reply_to TEXT,
  reactions_json TEXT,
  pinned INTEGER DEFAULT 0,
  edited INTEGER DEFAULT 0,
  is_system INTEGER DEFAULT 0,
  created_at INTEGER
);
CREATE TABLE IF NOT EXISTS logs (
  id TEXT PRIMARY KEY,
  ts INTEGER,
  type TEXT,
  message TEXT
);
"@

function Ensure-SchemaAndSeed([string]$path) {
  $db = New-Object WinSqlite($path)
  try {
    $db.Exec($schemaSql)
    # Migrate existing fostra.sqlite tables that predate email/phone/address/nickname columns
    $existingCols = @{}
    foreach ($colRow in $db.Query('PRAGMA table_info(users);')) {
      $existingCols[[string]$colRow['name']] = $true
    }
    foreach ($newCol in @('email', 'phone', 'address', 'nickname')) {
      if (-not $existingCols.ContainsKey($newCol)) {
        $db.Exec("ALTER TABLE users ADD COLUMN $newCol TEXT;")
      }
    }
    $existing = $db.Query('SELECT COUNT(*) AS cnt FROM users;')
    $cnt = [int64]$existing[0]['cnt']
    if ($cnt -eq 0) {
      $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
      $min = 60000L
      $pwHash = '757455f78d63221c296de5deaac6d0abfcac21bd1596d2cf2118a51fde31f643'
      $pinHash = '13322bd0c876d3f7b4f4eac0ac99a620f545ca1ee536085bb24a9e3916fb3995'

      $db.Exec('BEGIN TRANSACTION;')
      $ps = $db.Prepare('INSERT INTO settings (key_name, value_json) VALUES (?, ?);')
      $seedSettings = @{
        appName = '"FOSTRA"'
        appSubtitle = '"GEN 14 · SOCIAL"'
        welcomeText = '"Masuk dengan akun terdaftar · Ruang Sosial Generasi Ke-14"'
        accent = '"#22d3ee"'
        accent2 = '"#818cf8"'
        themeId = '"cyan"'
        introEnabled = 'true'
        introDuration = '"normal"'
        introAllowSkip = 'true'
        introParticles = 'true'
        allowRegistration = 'false'
        maintenanceMode = 'false'
        maintenanceMessage = '"Sistem FOSTRA sedang dalam pemeliharaan. Silakan coba kembali beberapa saat lagi."'
        globalReadOnly = 'false'
        slowModeSec = '0'
        maxMessageLength = '2000'
        wordFilterList = '""'
        wordFilterMode = '"censor"'
        announcementEnabled = 'true'
        announcementText = '"Selamat datang di FOSTRA Gen 14 Digital Hub! Jaga etika, solidaritas, dan tetap kreatif."'
        announcementType = '"info"'
        announcementDismissible = 'true'
        adminPinHash = "`"$pinHash`""
        hiddenLogoTapEnabled = 'true'
        hiddenShortcutEnabled = 'true'
      }
      foreach ($k in $seedSettings.Keys) {
        $db.BindText($ps, 1, $k)
        $db.BindText($ps, 2, $seedSettings[$k])
        $db.StepDone($ps)
      }
      $db.FinalizeStmt($ps)

      $pu = $db.Prepare('INSERT INTO users (id,username,display_name,password_hash,role,badge,email,phone,address,nickname,bio,color,status,banned,ban_reason,created_at,last_seen) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?);')
      $day = 86400000L
      $seedUsers = @(
        @('u_raka','raka','Raka Pratama',$pwHash,'member','','','','','','Solidaritas tanpa batas — Gen 14.','#06b6d4','online',0,'',($now - $day*14),($now - $min*2)),
        @('u_nina','nina','Nina Kartika',$pwHash,'member','','','','','','Desain, musik, & visual digital ✨','#ec4899','online',0,'',($now - $day*14),($now - $min*1)),
        @('u_dimas','dimas','Dimas Saputra',$pwHash,'moderator','','','','','','Penjaga ketertiban & tim teknis.','#6366f1','online',0,'',($now - $day*14),$now),
        @('u_sari','sari','Sari Wulandari',$pwHash,'member','','','','','','Fotografi & arsip angkatan 📸','#10b981','away',0,'',($now - $day*12),($now - $min*25)),
        @('u_bima','bima','Bima Mahendra',$pwHash,'member','','','','','','Selalu siap ngopi & diskusi.','#f59e0b','offline',0,'',($now - $day*10),($now - $min*180))
      )
      foreach ($u in $seedUsers) {
        for ($i = 0; $i -lt 13; $i++) { $db.BindText($pu, $i+1, [string]$u[$i]) }
        $db.BindInt64($pu, 14, [int64]$u[13])
        $db.BindText($pu, 15, [string]$u[14])
        $db.BindInt64($pu, 16, [int64]$u[15])
        $db.BindInt64($pu, 17, [int64]$u[16])
        $db.StepDone($pu)
      }
      $db.FinalizeStmt($pu)

      $pc = $db.Prepare('INSERT INTO channels (id,name,icon,description,read_only,locked,sort_order) VALUES (?,?,?,?,?,?,?);')
      $seedChannels = @(
        @('c_umum','umum','💬','Ruang obrolan utama keluarga besar FOSTRA Gen 14.',0,0,0),
        @('c_pengumuman','pengumuman','📣','Informasi resmi & agenda penting angkatan.',1,0,1),
        @('c_diskusi','diskusi-gen14','⚡','Brainstorming event, proyek, dan ide masa depan.',0,0,2),
        @('c_karya','media-karya','🎨','Berbagi foto, poster, desain, dan dokumentasi.',0,0,3),
        @('c_random','random','🎮','Santai, meme, musik, dan obrolan ringan.',0,0,4)
      )
      foreach ($c in $seedChannels) {
        $db.BindText($pc, 1, $c[0]); $db.BindText($pc, 2, $c[1]); $db.BindText($pc, 3, $c[2]); $db.BindText($pc, 4, $c[3])
        $db.BindInt64($pc, 5, $c[4]); $db.BindInt64($pc, 6, $c[5]); $db.BindInt64($pc, 7, $c[6])
        $db.StepDone($pc)
      }
      $db.FinalizeStmt($pc)

      $pm = $db.Prepare('INSERT INTO messages (id,room_id,user_id,text_body,image_data,reply_to,reactions_json,pinned,edited,is_system,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?);')
      $seedMsgs = @(
        @('m_1','c_pengumuman','u_dimas',"**Selamat datang di FOSTRA — The Fourteenth Generation!**`nRuang sosial digital eksklusif khusus anggota terdaftar. Gunakan saluran dengan bijak dan saling menghormati.",$null,$null,'{"🔥":["u_raka","u_nina","u_sari"],"❤️":["u_raka","u_bima"]}',1,0,0,($now - $min*95)),
        @('m_2','c_umum','u_raka','Halo semua! Akhirnya rumah digital **FOSTRA Gen 14** sudah aktif dengan database **SQLite** 🚀',$null,$null,'{"🔥":["u_nina","u_dimas"]}',1,0,0,($now - $min*52)),
        @('m_3','c_umum','u_nina','Keren banget tampilannya! Intro logo `FOSTRA`-nya berasa futuristik abis ✨',$null,'m_2','{"😍":["u_raka","u_sari"]}',0,0,0,($now - $min*48)),
        @('m_4','c_umum','u_dimas','Bisa kirim gambar, balas pesan, kasih reaksi emoji, dan ngobrol privat lewat **Pesan Langsung** di sidebar kiri.',$null,$null,'{"👍":["u_raka","u_nina"]}',0,0,0,($now - $min*41)),
        @('m_5','c_diskusi','u_sari','Teman-teman, untuk acara kumpul berikutnya kita mau tema **Neon Digital** atau **Minimalis Monokrom**?',$null,$null,'{"⚡":["u_dimas","u_nina"]}',0,0,0,($now - $min*30)),
        @('m_6','c_random','u_bima','Ada yang lagi online malam ini? Mabar santai yok!',$null,$null,'{"🎮":["u_dimas"]}',0,0,0,($now - $min*18))
      )
      foreach ($m in $seedMsgs) {
        $db.BindText($pm, 1, $m[0]); $db.BindText($pm, 2, $m[1]); $db.BindText($pm, 3, $m[2]); $db.BindText($pm, 4, $m[3])
        $db.BindNull($pm, 5)
        if ($null -eq $m[5]) { $db.BindNull($pm, 6) } else { $db.BindText($pm, 6, $m[5]) }
        $db.BindText($pm, 7, $m[6])
        $db.BindInt64($pm, 8, $m[7]); $db.BindInt64($pm, 9, $m[8]); $db.BindInt64($pm, 10, $m[9]); $db.BindInt64($pm, 11, $m[10])
        $db.StepDone($pm)
      }
      $db.FinalizeStmt($pm)

      $pl = $db.Prepare('INSERT INTO logs (id,ts,type,message) VALUES (?,?,?,?);')
      $db.BindText($pl, 1, 'log_init'); $db.BindInt64($pl, 2, ($now - $min*95)); $db.BindText($pl, 3, 'SQLITE'); $db.BindText($pl, 4, 'Database SQLite fostra.sqlite berhasil diinisialisasi.')
      $db.StepDone($pl)
      $db.FinalizeStmt($pl)

      $db.Exec('COMMIT;')
    }
  } finally {
    $db.Dispose()
  }
}

function Read-DbState([string]$path) {
  $db = New-Object WinSqlite($path)
  try {
    $settings = @{}
    foreach ($r in $db.Query('SELECT key_name, value_json FROM settings;')) {
      try { $settings[[string]$r['key_name']] = ($r['value_json'] | ConvertFrom-Json) }
      catch { $settings[[string]$r['key_name']] = $r['value_json'] }
    }
    $users = @()
    foreach ($r in $db.Query('SELECT * FROM users;')) {
      $users += @{
        id = $r['id']; username = $r['username']; displayName = $r['display_name']
        passwordHash = $r['password_hash']; role = $r['role']; badge = $r['badge']
        email = $r['email']; phone = $r['phone']; address = $r['address']; nickname = $r['nickname']
        bio = $r['bio']; color = $r['color']; status = $r['status']
        banned = ([int64]$r['banned'] -ne 0); banReason = $r['ban_reason']
        createdAt = [int64]$r['created_at']; lastSeen = [int64]$r['last_seen']
      }
    }
    $channels = @()
    foreach ($r in $db.Query('SELECT * FROM channels ORDER BY sort_order ASC;')) {
      $channels += @{
        id = $r['id']; name = $r['name']; icon = $r['icon']; description = $r['description']
        readOnly = ([int64]$r['read_only'] -ne 0); locked = ([int64]$r['locked'] -ne 0)
        sortOrder = [int64]$r['sort_order']
      }
    }
    $messages = @()
    foreach ($r in $db.Query('SELECT * FROM messages ORDER BY created_at ASC;')) {
      $reacts = @{}
      try { if ($r['reactions_json']) { $reacts = $r['reactions_json'] | ConvertFrom-Json } } catch {}
      $messages += @{
        id = $r['id']; roomId = $r['room_id']; userId = $r['user_id']
        text = $r['text_body']; image = $r['image_data']; replyTo = $r['reply_to']
        reactions = $reacts
        pinned = ([int64]$r['pinned'] -ne 0); edited = ([int64]$r['edited'] -ne 0)
        system = ([int64]$r['is_system'] -ne 0); createdAt = [int64]$r['created_at']
      }
    }
    $logs = @()
    foreach ($r in $db.Query('SELECT * FROM logs ORDER BY ts DESC LIMIT 250;')) {
      $logs += @{ id = $r['id']; ts = [int64]$r['ts']; type = $r['type']; message = $r['message'] }
    }
    return @{ version = 1; settings = $settings; users = $users; channels = $channels; messages = $messages; logs = $logs }
  } finally {
    $db.Dispose()
  }
}

function Save-DbState([string]$path, $obj) {
  $db = New-Object WinSqlite($path)
  try {
    $db.Exec('BEGIN TRANSACTION;')
    $db.Exec('DELETE FROM settings; DELETE FROM users; DELETE FROM channels; DELETE FROM messages; DELETE FROM logs;')

    if ($obj.settings) {
      $ps = $db.Prepare('INSERT INTO settings (key_name, value_json) VALUES (?, ?);')
      foreach ($p in $obj.settings.PSObject.Properties) {
        $db.BindText($ps, 1, $p.Name)
        $db.BindText($ps, 2, (ConvertTo-Json -InputObject $p.Value -Compress -Depth 10))
        $db.StepDone($ps)
      }
      $db.FinalizeStmt($ps)
    }

    $pu = $db.Prepare('INSERT INTO users (id,username,display_name,password_hash,role,badge,email,phone,address,nickname,bio,color,status,banned,ban_reason,created_at,last_seen) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?);')
    foreach ($u in @($obj.users)) {
      if (-not $u) { continue }
      $db.BindText($pu, 1, [string]$u.id)
      $db.BindText($pu, 2, [string]$u.username)
      $db.BindText($pu, 3, [string]$u.displayName)
      $db.BindText($pu, 4, [string]$u.passwordHash)
      $db.BindText($pu, 5, [string]($(if ($u.role) { $u.role } else { 'member' })))
      $db.BindText($pu, 6, [string]($u.badge))
      $db.BindText($pu, 7, [string]($u.email))
      $db.BindText($pu, 8, [string]($u.phone))
      $db.BindText($pu, 9, [string]($u.address))
      $db.BindText($pu, 10, [string]($u.nickname))
      $db.BindText($pu, 11, [string]($u.bio))
      $db.BindText($pu, 12, [string]($u.color))
      $db.BindText($pu, 13, [string]($u.status))
      $db.BindInt64($pu, 14, $(if ($u.banned) { 1 } else { 0 }))
      $db.BindText($pu, 15, [string]($u.banReason))
      $db.BindInt64($pu, 16, [int64]($u.createdAt))
      $db.BindInt64($pu, 17, [int64]($u.lastSeen))
      $db.StepDone($pu)
    }
    $db.FinalizeStmt($pu)

    $pc = $db.Prepare('INSERT INTO channels (id,name,icon,description,read_only,locked,sort_order) VALUES (?,?,?,?,?,?,?);')
    $idx = 0
    foreach ($c in @($obj.channels)) {
      if (-not $c) { continue }
      $db.BindText($pc, 1, [string]$c.id)
      $db.BindText($pc, 2, [string]$c.name)
      $db.BindText($pc, 3, [string]$c.icon)
      $db.BindText($pc, 4, [string]($c.description))
      $db.BindInt64($pc, 5, $(if ($c.readOnly) { 1 } else { 0 }))
      $db.BindInt64($pc, 6, $(if ($c.locked) { 1 } else { 0 }))
      $db.BindInt64($pc, 7, $idx)
      $db.StepDone($pc)
      $idx++
    }
    $db.FinalizeStmt($pc)

    $pm = $db.Prepare('INSERT INTO messages (id,room_id,user_id,text_body,image_data,reply_to,reactions_json,pinned,edited,is_system,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?);')
    foreach ($m in @($obj.messages)) {
      if (-not $m) { continue }
      $db.BindText($pm, 1, [string]$m.id)
      $db.BindText($pm, 2, [string]$m.roomId)
      if ($null -eq $m.userId) { $db.BindNull($pm, 3) } else { $db.BindText($pm, 3, [string]$m.userId) }
      $db.BindText($pm, 4, [string]($m.text))
      if ($null -eq $m.image -or $m.image -eq '') { $db.BindNull($pm, 5) } else { $db.BindText($pm, 5, [string]$m.image) }
      if ($null -eq $m.replyTo -or $m.replyTo -eq '') { $db.BindNull($pm, 6) } else { $db.BindText($pm, 6, [string]$m.replyTo) }
      $reactJson = if ($m.reactions) { ConvertTo-Json -InputObject $m.reactions -Compress -Depth 6 } else { '{}' }
      $db.BindText($pm, 7, $reactJson)
      $db.BindInt64($pm, 8, $(if ($m.pinned) { 1 } else { 0 }))
      $db.BindInt64($pm, 9, $(if ($m.edited) { 1 } else { 0 }))
      $db.BindInt64($pm, 10, $(if ($m.system) { 1 } else { 0 }))
      $db.BindInt64($pm, 11, [int64]($m.createdAt))
      $db.StepDone($pm)
    }
    $db.FinalizeStmt($pm)

    $pl = $db.Prepare('INSERT INTO logs (id,ts,type,message) VALUES (?,?,?,?);')
    foreach ($l in @($obj.logs)) {
      if (-not $l) { continue }
      $db.BindText($pl, 1, [string]$l.id)
      $db.BindInt64($pl, 2, [int64]($l.ts))
      $db.BindText($pl, 3, [string]($l.type))
      $db.BindText($pl, 4, [string]($l.message))
      $db.StepDone($pl)
    }
    $db.FinalizeStmt($pl)

    $db.Exec('COMMIT;')
  } catch {
    try { $db.Exec('ROLLBACK;') } catch {}
    throw
  } finally {
    $db.Dispose()
  }
}

Ensure-SchemaAndSeed -path $dbPath
Write-Host "SQLite Database siap: $dbPath (SQLite $([WinSqlite]::LibVersion()))"
if ($InitOnly) {
  $st = Read-DbState -path $dbPath
  Write-Host "Tables seeded -> users=$($st.users.Count), channels=$($st.channels.Count), messages=$($st.messages.Count), logs=$($st.logs.Count)"
  exit 0
}

$listener = New-Object System.Net.HttpListener
$prefix = "http://localhost:$Port/"
$listener.Prefixes.Add($prefix)
$listener.Start()
Write-Host "====================================================="
Write-Host "  FOSTRA Social Server + SQLite 3 Aktif!"
Write-Host "  URL      : $prefix"
Write-Host "  Database : $dbPath"
Write-Host "  Tutup jendela ini untuk menghentikan server."
Write-Host "====================================================="

if (-not $NoBrowser) {
  Start-Process $prefix
}

function Send-Bytes($res, [byte[]]$bytes, [string]$ctype, [int]$status = 200) {
  $res.StatusCode = $status
  $res.ContentType = $ctype
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
  $res.Close()
}

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $req = $ctx.Request
    $res = $ctx.Response
    $path = $req.Url.AbsolutePath

    try {
      if ($path -eq '/' -or $path -eq '/index.html') {
        $bytes = [System.IO.File]::ReadAllBytes($htmlPath)
        Send-Bytes $res $bytes 'text/html; charset=utf-8'
      } elseif ($path -eq '/api/status') {
        $json = (@{ engine = 'sqlite'; version = [WinSqlite]::LibVersion(); dbFile = $dbPath } | ConvertTo-Json -Compress)
        Send-Bytes $res ([System.Text.Encoding]::UTF8.GetBytes($json)) 'application/json; charset=utf-8'
      } elseif ($path -eq '/api/state' -and $req.HttpMethod -eq 'GET') {
        $state = Read-DbState -path $dbPath
        $json = ConvertTo-Json -InputObject $state -Compress -Depth 12
        Send-Bytes $res ([System.Text.Encoding]::UTF8.GetBytes($json)) 'application/json; charset=utf-8'
      } elseif ($path -eq '/api/save' -and $req.HttpMethod -eq 'POST') {
        $sr = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
        $body = $sr.ReadToEnd()
        $sr.Close()
        $obj = $body | ConvertFrom-Json
        Save-DbState -path $dbPath -obj $obj
        Send-Bytes $res ([System.Text.Encoding]::UTF8.GetBytes('{"ok":true}')) 'application/json; charset=utf-8'
      } else {
        Send-Bytes $res ([System.Text.Encoding]::UTF8.GetBytes('Not Found')) 'text/plain' 404
      }
    } catch {
      $errJson = (@{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress)
      Send-Bytes $res ([System.Text.Encoding]::UTF8.GetBytes($errJson)) 'application/json; charset=utf-8' 500
    }
  }
} finally {
  $listener.Stop()
}
