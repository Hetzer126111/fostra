# FOSTRA — The Fourteenth Generation

Aplikasi web sosial statis untuk **FOSTRA Gen 14** yang siap diunggah dan ditayangkan melalui **GitHub Pages** (serta bisa dipasang ke layar utama HP sebagai PWA ringan).

## Fitur Utama

- Layar intro animasi logo FOSTRA (bisa dilewati / diputar ulang)
- Login akun terdaftar (dengan opsi pendaftaran mandiri yang dikendalikan admin)
- Saluran diskusi, pesan langsung (DM), balasan, reaksi emoji, sematkan pesan (pin), lampiran gambar, dan pencarian pesan
- Panel profil pengguna & kustomisasi tema warna
- Panel kontrol admin tersembunyi (akses via verifikasi PIN) untuk manajemen pengguna, saluran, moderasi, tampilan, log, dan ekspor/impor SQL/JSON
- Dukungan **Add to Home Screen** (`manifest.webmanifest` + ikon `apple-touch-icon`)

## Struktur File

```text
fostra-social/
├── index.html            # Halaman utama (meta SEO/OG, PWA, & fallback noscript)
├── 404.html              # Redirect otomatis jika URL tidak ditemukan
├── manifest.webmanifest  # Konfigurasi aplikasi web / Add to Home Screen
├── styles.css            # Styling aplikasi
├── sha256.js             # Helper hash SHA-256 (client-side)
├── db.js                 # Layer database (IndexedDB/localStorage & deteksi server lokal SQLite)
├── core.js               # State, tema, intro, & gate PIN admin
├── chat.js               # Auth, saluran, DM, & profil
├── admin.js              # Panel kontrol admin & ekspor/impor database
├── assets/               # Logo, emblem, wordmark, dan tagline PNG
├── .nojekyll             # Nonaktifkan proses Jekyll di GitHub Pages
├── .gitignore            # Cegah file database/backup lokal ikut ter-upload
├── .gitattributes        # Konsistensi line ending LF & file biner PNG
└── .editorconfig         # Standar format editor
```

## Cara Upload & Aktifkan GitHub Pages

### Opsi 1: Lewat Browser (Paling Mudah, tanpa install Git)
1. Buka [GitHub](https://github.com) dan buat repository baru (misal: `fostra-social`).
2. Di dalam repository, klik **uploading an existing file**.
3. Drag & drop seluruh isi folder `fostra-social/` (termasuk folder `assets/`, `.nojekyll`, `.gitignore`, `.gitattributes`, `.editorconfig`, `manifest.webmanifest`, `404.html`, `index.html`, file `.css`, dan `.js`).
4. Klik **Commit changes**.
5. Buka tab **Settings** → **Pages**.
6. Pada bagian **Build and deployment**:
   - **Source**: pilih **Deploy from a branch**
   - **Branch**: pilih `main` dan folder `/ (root)`
7. Klik **Save**, tunggu sekitar 1–2 menit. Website akan aktif di:
   `https://<username-kamu>.github.io/<nama-repo>/`

### Opsi 2: Menggunakan Git (jika Git sudah terpasang)
```bash
git init
git add .
git commit -m "Initial commit: FOSTRA Gen 14 web"
git branch -M main
git remote add origin https://github.com/<username-kamu>/<nama-repo>.git
git push -u origin main
```
Lalu aktifkan GitHub Pages di **Settings → Pages → Deploy from a branch (`main` / `/root`)**.

## Checklist Setelah Online

- [ ] Buka URL GitHub Pages di HP & laptop, pastikan intro, gambar logo, dan halaman login tampil tanpa error `404` di Console.
- [ ] (Opsional) Agar preview link di WhatsApp/Discord menampilkan gambar logo FOSTRA, tambahkan tag ini di `<head>` `index.html` setelah URL Pages kamu aktif:
  ```html
  <meta property="og:image" content="https://<username-kamu>.github.io/<nama-repo>/assets/fostra-logo-light.png" />
  <meta name="twitter:image" content="https://<username-kamu>.github.io/<nama-repo>/assets/fostra-logo-light.png" />
  ```
- [x] Accordion akun demo sudah dihapus dari halaman login dan data awal memakai 17 akun terdaftar.
- [ ] (Opsional) Tambahkan file `LICENSE` jika memang ingin menetapkan lisensi penggunaan kode.

## Catatan Penting

- **Hosting Statis & Penyimpanan Lokal**: GitHub Pages hanya melayani file statis (HTML/CSS/JS). Di GitHub Pages, aplikasi otomatis berjalan dalam mode browser menggunakan **IndexedDB** + **localStorage** (`db.js` tidak memanggil `/api/status` kecuali di `localhost`). Artinya, **data chat dan akun tersimpan terpisah di masing-masing browser/perangkat**, belum tersinkron online antar pengguna berbeda.
- Untuk membuat pesan & akun tersinkron real-time antar banyak orang di internet, diperlukan backend/database cloud (misalnya Supabase atau Firebase).
- **Mode SQLite Lokal**: Jika dijalankan di komputer lokal lewat `Mulai-FOSTRA-SQLite.bat` (`http://localhost:8787`), aplikasi tetap otomatis mendeteksi `/api/status` dan terhubung ke SQLite server lokal.
- **Keamanan Sebelum Publik**:
  - Jangan pernah meng-upload file `fostra.sqlite`, backup `.json`/`.sql`, atau file `.xlsx` berisi data asli ke repository publik.
  - **Peringatan Privasi Penting**: Karena data 17 akun anggota (termasuk email, nomor HP, dan alamat) tersimpan langsung di `core.js`, **jangan gunakan repository publik** jika tidak ingin data pribadi anggota dapat dibaca siapa saja di internet. Perlu diingat pula bahwa GitHub Pages pada akun gratis membutuhkan repository publik.
