# LigaFoot Optimizer v8.30.0 — Web App & PWA

Optimizer 360° untuk **LigaFoot Manager** (menggunakan sebagian aturan yang diperiksa terhadap bytecode OTA 4.0.0) yang berjalan **100% lokal di browser HP/PC tanpa backend server** dan mendukung mode **offline (PWA)**.

## Fitur Utama
- **Privasi & Kecepatan Penuh:** File save `.ligafoot` (~15 MB) dibaca langsung di memori browser (< 1,5 detik) tanpa pernah diunggah ke server.
- **Offline-First & Google Drive Sync:** Database statis (`static_db.min.json.gz`) diunduh 1 kali ke **IndexedDB** bersama *dashboard* terakhir & **Multi-Save Delta History**.
- **6 Ruang Kerja Fokus + Mobile Bottom Navigation:**
  1. **Beranda:** Hero laga berikutnya, kartu **"Apa yang Berubah?"** antar-save, Auto-Settings Guard, Playbook Eksekusi, Action Queue, & Mini Klasemen.
  2. **War Room:** Duel sektor H2H visual 15 formasi resmi `#3492` + formasi kustom (`~`), simulasi `autoCond` (cuaca, wasit, altitude, VAR) langsung ke `Win%` & `xG`, diff `lastLineup`, serta *live coaching*.
  3. **Skuad & Taktik:** Pitch Visual v2, Dual XI (Best vs Rotation), Audit Skuad Senior, **Pelacak Progresi Wonderkid** (laju target `#18782` vs aktual antar-save + grafik SVG), Radar Ruang Ganti, Akademi, & **Deep Audit Tim B**.
  4. **Transfer & Scout:** Rencana Belanja Pintar, Pasar Global, Shortlist persisten, & **What-If Squad Cart Simulator** (uji beli, jual, Bosman, & promosi Tim B `0€` sebelum bertindak).
  5. **Keuangan & Klub:** Kalender Cashflow **12 Bulan**, Audit **Preset Tiket** + Simulator 6 Fase Pareto, Grafik 12 Bulan Club Shop & Top 8 Jersey, serta ROI Ekspansi Stadion.
  6. **Liga & Alat:** Klasemen & Magic Number Juara, **Forensik MatchLog** (menit gol, formasi & rating), 5 Kalkulator Engine, Backup/Restore Riwayat JSON, & **Interactive Timnas War Room + Call-Up Optimizer**.

## Verifikasi Regresi Otomatis (`Tier 3`)
Setiap pembaruan engine, OTA LigaFoot, atau tampilan dapat langsung diuji dalam 1 perintah:
```bash
node scripts/verify_e2e.js path/to/ligafoot_slot1.ligafoot
```
*(Gunakan `--skip-ui` untuk menjalankan tes syntax + engine Node saja tanpa Playwright Chromium.)*

Tes menyeluruh membutuhkan Python dan `../disasm_v9.hasm`; pemeriksaan bytecode gagal jika acuan tersebut tidak ada. Pemeriksaan ini mencakup fixture tertentu dan bukan bukti bahwa seluruh aturan game sudah identik.

## Cakupan ekonomi dan proyeksi

Kontrak panjang dihitung bila data potensi pemain dan konteks klub tersedia. Target Bosman yang belum datang tidak dihitung sebagai pemain langsung; bonus dapat dihitung dari gaji tawaran yang dimasukkan, sementara tanggal kedatangan dan nilai tawaran otomatis belum lengkap. Proyeksi anggota, nilai pasar dan pertumbuhan pemain adalah perkiraan. Proyeksi wonderkid menggunakan skenario bermain mingguan dan belum menghitung menit yang berbeda untuk setiap strategi rotasi.

Klasemen membaca skor historis pada save dan memakai aturan kompetisi yang tersedia. Head-to-head dan kartu historis digunakan pada mode yang didukung; kartu laga mendatang belum diproyeksikan, dan data hasil atau kartu yang hilang ditandai di UI.

## Cakupan model pertandingan

Dokumentasi acuan OTA dipisahkan sesuai ruang lingkup yang sudah diuji:
- **Database statis & aturan utama:** OTA 4.0.0 `fac5fb1f-2928-4225-a8dc-131e8848398a` (DB `fac5fb1f-db29` dari `base.apk` `4.0.0` `ed2027 rev 18`: `4.939` klub, `142.791` pemain termasuk `PLAYER_REMOVED`; 31 formasi resmi; `387` ekspor `ECONOMY_CONSTS` termasuk `HOME_TIE`, `SCOUT_STAFF_JEWEL`, `STAFF_EX_PLAYERS`, `CONTRACT_EARLY_DAYS`).
- **Fixture tiket & kehadiran anggota (`commit 2fdf1d8`):** diambil dari OTA `01a276dd` (`scripts/fixtures/ota-01a276dd-tickets`). Pemakaian fixture tiket ini tidak otomatis berarti seluruh database dan modul engine sudah dipromosikan ke OTA tersebut.
- **Aturan yang dibandingkan antarversi:** `scripts/check_bytecode_parity.py` (konstanta parity termasuk 25 ekspor baru + 4 objek diperluas `4.0.0`), `scripts/test_ota_400.cjs` (kontrak `RENEWAL_ROLE`/`RENEWAL_TIERS`, Bosman board/sold-lock/early-fee, latihan kaki lemah, mentoring, adaptasi luar negeri, naming, tiket, scout, mando, loan buy), `scripts/test_match_alignment.cjs`, `scripts/test_economy_ota.cjs`, `scripts/test_ota_season_cap.cjs`, `scripts/test_ota_skill_adapt.cjs`, `scripts/test_ticket_members.cjs`, dan `scripts/test_force97_boundary.cjs`.
- **Alur promosi OTA baru (jika diputuskan naik):** tarik & kunci bundle staging → cocokkan hash → audit diff mekanik (bukan konstanta saja) → perbarui `static_db` & engine → naikkan identitas cache IndexedDB + Service Worker → lulus `verify_e2e.js` → baru perbarui acuan di file ini.

Game memiliki beberapa jalur: `simulateMatchLight` (#22239) memakai `simulateLances`, sedangkan `simulateAIMatchFast` (#22426) memakai model xG `matchXg` (#22423) dan generator kejadian tersendiri. Optimizer memakai model analitik dan Monte Carlo buatan sendiri untuk membandingkan kandidat pertandingan pengguna; keduanya bukan implementasi identik salah satu jalur tersebut. Pada proyeksi liga, laga AI melawan AI memakai rumus xG dan undian Poisson jalur cepat bila perkiraan XI tersedia. XI tersebut hasil pemilihan optimizer, bukan prediksi pasti XI otomatis game; cuaca dan kondisi yang tidak tersedia memakai nilai bawaan.

Penutupan tahap 5 memakai cakupan model perkiraan ini sebagai dasar tahap 6; tidak ada klaim paritas pertandingan penuh. Pengujian ulang dan implementasi mekanisme yang belum tercakup tetap diperlukan bila fitur tersebut akan dipakai untuk memprediksi kejadian individual.

Monte Carlo memperkirakan kartu merah dan perubahan kekuatan sesudahnya, menerapkan score brake berdasarkan skor dan reputasi jika diketahui, serta menghitung efek kapten saat tertinggal pada babak kedua dengan pergantian babak perkiraan. Model analitik menghitung distribusi gol masing-masing sisi secara terpisah, sehingga tidak memasukkan kondisi unggul delapan gol atau perbedaan reputasi. Kedua model memakai penyederhanaan jumlah peluang dan menit awal, serta belum meniru perubahan stamina, cedera, pergantian, kartu per pemain, penalti dan instruksi dinamis selama pertandingan secara menyeluruh. Hasil win% adalah estimasi untuk membandingkan kandidat, bukan probabilitas pasti dari game.

War Room menampilkan perkiraan stamina menit 60 berdasarkan jadwal draw energi reguler game dan jam standar. Peringkat bobot cedera bersifat relatif terhadap pemain lain jika kejadian cedera sudah terjadi; angkanya bukan persentase peluang cedera. Perkiraan ini belum dimasukkan sebagai replay kejadian pertandingan Monte Carlo.

## Cakupan pencarian rekomendasi

Optimizer menyaring semua formasi resmi dan formasi kustom aktif, beberapa kandidat XI legal, serta kombinasi gaya, marking, line, passing, fokus, dan false nine yang memenuhi syarat. Dua kombinasi per gaya dan kandidat XI yang lolos penyaringan diuji dengan Monte Carlo; tahap final menggunakan sampel acak terpisah. Pencarian dibatasi penyaringan dan tidak menjamin kombinasi terbaik dari seluruh XI atau semua formasi kustom yang mungkin.

Rentang 95% yang ditampilkan adalah pendekatan ketidakpastian sampling untuk kandidat yang dilaporkan. Rentang tersebut tidak mencakup kesalahan model game, ketidakpastian data lawan, atau bias akibat memilih kandidat terbaik; selisih dua formasi teratas memakai hasil pertandingan berpasangan dan rentang normal pendekatan hanya bila sedikitnya 30 hasil berbeda; rentang ini belum memperhitungkan bias pemilihan atau kesalahan model.
