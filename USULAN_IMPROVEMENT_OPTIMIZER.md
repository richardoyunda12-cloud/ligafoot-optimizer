# Usulan Improvement LigaFoot Optimizer (Asisten Pelatih Planning-First)

**Status:** usulan untuk review, belum menjadi komitmen implementasi.  
**Acuan kode:** `v8.28.6` (`commit 2fdf1d8`).  
**Tujuan:** membantu manajer mengambil keputusan strategis dengan cepat dari satu HP tanpa harus meng-upload save di setiap pertandingan, dengan menempatkan **Simulasi Formasi**, **Pasar Global (Beli Pemain)**, dan **Audit Skuad** sebagai alur kerja inti.

---

## 1. Arah Produk & Status Save yang Jujur

Pengguna bermain secara global dan **tidak ingin repot menarik save setiap pertandingan**. Karena itu, fokus utama optimizer adalah menyajikan **strategi dasar dari save tanggal tertentu** beserta pemicu pembaruan yang jelas:

> **Data yang digunakan:** save tanggal [tanggal save] · sumber: [file lokal / cache]  
> **Perlu diperbarui jika:** Anda sudah melakukan transfer besar, mengalami cedera panjang, atau mengubah XI utama.

- **Bukan janji tetap relevan 10–40 laga:** perubahan skuad, cedera, kontrak, stamina, dan lawan tetap terjadi. Jika save baru belum dibaca, optimizer tidak dapat mengetahui apa yang berubah di game dan **tidak boleh** menampilkan status *"masih terbaru"* seolah memantau game secara langsung. Perubahan spesifik baru ditampilkan setelah save terbaru benar-benar dibaca dan dibandingkan.
- **Alat reaktif tetap tersedia sebagai mode sekunder *on-demand*:** simulasi lawan spesifik dan panduan *live coaching* tetap bisa dibuka saat dibutuhkan.
- **Kejujuran model & data:** pisahkan angka aturan game, estimasi model optimizer, dan data yang belum lengkap. Simulasi optimizer bukan replay identik mesin pertandingan game dan tidak menjamin kemenangan.

---

## 2. Tiga Alur Kerja Utama & Perbaikan UI Bertahap

Tiga fitur yang paling sering dipakai harus **selalu dapat dibuka dalam 1 ketuk** dari Beranda dan tidak boleh tersembunyi ketika tampilan disederhanakan:

1. **Simulasi Formasi**
2. **Pasar Global (Beli Pemain)**
3. **Audit Skuad**

### Prinsip Perbaikan UI & Visual (Bertahap, Tanpa Rombak Total Berisiko)
Tampilan `v8.28.6` saat ini (6 tab utama, 17 sub-tab, banyak kartu padat dan *badge soup*) melelahkan di layar HP. Namun merombak navigasi sekaligus menghapus banyak fitur di gelombang pertama berisiko mengacaukan alur yang sudah terbukti dipakai.

Pendekatan yang disarankan:
- **Mulai dari Beranda 1 layar (*Rencana Tim Anda*):** menampilkan strategi dasar dari metode yang **sudah tersedia**, 3 keputusan paling penting, data save + pemicu pembaruan, serta tombol pintas langsung ke **Simulasi Formasi**, **Pasar Global**, dan **Audit Skuad**.
- **Pertahankan navigasi lama sementara** selama Beranda baru diuji kenyamanan pakainya di HP.
- **Penyegaran visual & *progressive disclosure*:** gunakan arah visual **`01 • Pitch Dark`** (latar obsidian kehijauan + aksen hijau pitch + Mini Pitch SVG + daftar prioritas ringkas), beri ruang napas lebih lega, tipografi minimum terbaca (`≥ 12px`, isi `13.5–14px`), batasi badge per baris (maksimal 2 badge utama), dan **lipat data mentah atau tabel besar yang jarang dipakai** terlebih dahulu tanpa langsung menghapusnya permanen.

---

## 3. Dokumentasi Versi OTA & Status Bukti Aturan

### A. Status Sinkronisasi OTA (Dipisahkan Eksplisit)
Nomor fungsi di disassembly dapat bergeser antarversi OTA, sehingga setiap rujukan aturan harus mencantumkan versi OTA-nya:

| Komponen | Versi / Identitas Acuan | Keterangan |
|---|---|---|
| **Database & aturan utama di [README.md](README.md)** | OTA 3.1.0 `01a273a4-f129-7461-8154-e25579ccada1` | Acuan aktif yang tertulis di [README.md](README.md#L33). Fungsi `weeklyEvolve` bernomor `#22459` pada [disasm_v9.hasm](file:///D:/Liga/disasm_v9.hasm) (dilaporkan bergeser menjadi `#22475` pada bundle staging terbaru). |
| **Fixture tiket (`commit 2fdf1d8`)** | OTA `01a276dd` (`scripts/fixtures/ota-01a276dd-tickets`) | Dipakai untuk memverifikasi fungsi tiket & kehadiran anggota; tidak otomatis berarti seluruh engine & database sudah memakai OTA tersebut. |
| **Aturan yang sudah dibandingkan** | Konstanta parity di `scripts/check_bytecode_parity.py`, keselarasan pertandingan parsial (`scripts/test_match_alignment.cjs`), kontrak & musim (`test_economy_ota.cjs`, `test_ota_season_cap.cjs`), skill/adaptasi (`test_ota_skill_adapt.cjs`), serta tiket (`test_ticket_members.cjs`). | Cakupan parsial pada fixture tertentu; bukan bukti seluruh modul game identik. |
| **Langkah promosi OTA baru (jika diputuskan naik)** | Tarik & kunci bundle staging → cocokkan hash → audit diff mekanik (bukan konstanta saja) → perbarui `static_db` & engine → naikkan identitas cache IndexedDB + Service Worker → lulus `verify_e2e.js` → baru perbarui [README.md](README.md). | Memastikan database, aturan, dan cache HP naik serempak. |

### B. Skema Status Bukti untuk Setiap Angka & Aturan
Agar angka perkiraan tidak berubah menjadi “fakta game” saat implementasi, setiap aturan diberi salah satu status berikut:
- **`Terverifikasi`** — ada rujukan versi OTA yang jelas dan tes kasus batas yang lulus.
- **`Sedang diverifikasi`** — ada indikasi di bytecode, tetapi belum cukup untuk dijadikan keputusan otomatis menyeluruh.
- **`Pilihan optimizer`** — target, ambang, atau bobot buatan aplikasi, bukan aturan bawaan game.

| Aturan / Angka yang Disebut | Temuan Awal & Catatan Batas | Status Bukti Saat Ini |
|---|---|---|
| **Plafon `Force 97` (`ELITE_CAP_100 = 97`) pada `scale100`** | Di [disasm_v9.hasm](file:///D:/Liga/disasm_v9.hasm) `#22459 weeklyEvolve`, jalur pertumbuhan ke atas (`scale100`) dikunci di `72` legacy (`Force 97`) pada jalur normal, `pastDivision`, dan *over-cap*. Namun pada cabang penurunan usia tua, `trained === true` (*Special Training*) masih memakai pengali `TRAIN_VETERAN_MUL`. | **`Sedang diverifikasi`** — pengecualian otomatis *Special Training* **belum langsung diterapkan** sampai tes kasus batas (`Force 96, 97, 98, 99` × berbagai `potCap` × usia `<33`/`≥33` outfield dan `<35`/`≥35` GK) & seluruh jalur latihan selesai diuji. |
| **Usia mulai regresi `scale100` (`33` outfield / `35` GK)** | Tercatat di [config.js](file:///D:/Liga/ligafoot-web/js/engine/config.js#L437) mengacu `declineStartAge`. | **`Terverifikasi` (perlu cek ulang lintas OTA terbaru)**. |
| **Evaluasi musim `applyFormCap` (15 laga, 15 rating, ambang `6,5 / 6,7 / 7,0`, & penalti `<5` laga usia `23–28`)** | Terbaca pada `#22463 applyFormCap` dan `#22462 formCapDelta` di [disasm_v9.hasm](file:///D:/Liga/disasm_v9.hasm) + `test_ota_season_cap.cjs`. | **`Sedang diverifikasi`** untuk pemakaian proaktif di UI radar akhir musim (perlu verifikasi semua cabang & OTA terbaru sebelum dijadikan pemicu wajib). |
| **Bonus penonton / target keterisian tiket (`≥ 70%` / `70,5%`)** | Model tiket di [economy.js](file:///D:/Liga/ligafoot-web/js/engine/economy.js) memodelkan penalti bila `< 70%`, dan UI `tab6_finance.js` memakai `70,5%` sebagai margin aman pembulatan. | **`Sedang diverifikasi` / `Pilihan optimizer`** — target keterisian di UI diperlakukan sebagai **pilihan tujuan pengguna**, bukan nilai baku mutlak untuk semua manajer. |
| ***Match Orders* (`save.matchOrders`) di *Live* vs *Quick Play*** | Di [disasm_v9.hasm](file:///D:/Liga/disasm_v9.hasm), `matchOrders` dibaca di `PartidaScreenBody` (`#29076`) dan belum terlihat di `simulateMatchLight`. | **`Sedang diverifikasi`** — perilaku di *Quick Play* belum dibuktikan sama dengan *Live*. |
| **Tanggal kedatangan & tawaran otomatis Bosman** | Tercatat belum lengkap di [README.md](README.md#L27). | **`Belum lengkap`** — skenario jual setelah Bosman tetap ditandai sebagai perkiraan dengan syarat terbuka. |

---

## 4. Urutan Tahapan Improvement

| Tahap | Yang Dikerjakan | Alasan & Ketergantungan |
|---|---|---|
| **0. Akses, Stabilitas HP & Verifikasi Aturan** | Status save jelas, buka dashboard cache cepat, ukur baseline memori/kecepatan/pembatalan/gagal baca pada save nyata, pisahkan dokumentasi OTA, serta tuntaskan tes batas aturan (`Force 97` & jalur latihan, `applyFormCap`, *Match Orders* mode) | Semua rekomendasi bergantung pada kemudahan baca save, stabilitas HP, dan aturan yang teruji |
| **1. Beranda 1 Layar + Penyegaran Visual** | Kartu *Rencana Tim Anda* memakai **strategi terbaik yang sudah tersedia saat ini** (dengan sumber tertulis), 3 keputusan utama, data save & pemicu pembaruan, 3 pintas ke fitur inti, & penyegaran CSS + lipat data mentah tanpa hapus paksa | Memberi manfaat cepat dalam 1–2 menit di HP tanpa mengklaim fitur Tahap 2 sebelum selesai |
| **2. Upgrade Simulasi Formasi (Lintas Tipe Lawan)** | Uji formasi & playstyle melawan **rival terkuat, lawan setara, dan lawan lebih lemah** (+ kandang/tandang bila ada), bedakan **“belum ada perbedaan yang jelas”** vs **“perbedaannya kecil”**, tombol **“Kenapa?”** lokal, lalu tingkatkan Beranda Tahap 1 | Mematangkan fitur favorit #1 sebelum menjadi dasar keputusan lintas musim |
| **3. Upgrade Audit Skuad & Latihan** | Rapikan Audit Skuad dengan 1 label keputusan utama + rincian alasan & alternatif, hubungkan rekomendasi skill (`commit 4452ca7`) ke strategi utama, tambah Radar `applyFormCap` (bila verifikasi Tahap 0 lulus) & analisis *Jual vs Pertahankan* (tanpa memukul rata usia `30–32`) | Fitur favorit #3 lebih jernih dan tidak menyembunyikan konflik keputusan |
| **4. Upgrade Pasar Global (Beli Pemain), Anggaran & Tiket** | Tambahkan **`styleFit` playstyle**, perbandingan **Beli Sekarang vs Tim B (`0€`) vs Bosman**, **Perkiraan Anggaran Belanja** yang jujur asumsi (opsional konservatif/normal/agresif), & tujuan tiket sebagai pilihan pengguna | Fitur favorit #2 sinkron dengan strategi tim, kontrak, dan anggaran nyata |
| **5. Order, Rotasi, Evaluasi Berkala & Perapian Navigasi** | Audit `save.matchOrders` & sarankan perubahan hanya pada aturan/mode terverifikasi, rencana rotasi berbasis asumsi transparan, kalibrasi prediksi vs `matchLog`, lalu rapikan/hapus navigasi berdasar penggunaan nyata | Risiko terendah karena pemangkasan navigasi mengikuti pemakaian sesungguhnya |

---

## 5. Rincian Desain Per Tahap

### Tahap 0 — Akses Save, Stabilitas HP & Verifikasi Aturan
- **Akses save & pengukuran performa HP nyata:**
  - Tampilkan tanggal save, klub/musim, dan sumber save terakhir dengan jelas; buka dashboard tersimpan di cache secepat mungkin agar pengguna langsung bisa melihat rencana tanpa dipaksa upload ulang.
  - Web Worker membantu mencegah UI terblokir, **tetapi belum otomatis menghilangkan masalah memori atau salin data besar** di HP kelas menengah. Karena itu Tahap 0 wajib mengukur baseline nyata pada file save besar (`~15 MB+`):
    1. Waktu buka dari cache dan waktu selesai parsing save baru.
    2. Respons tombol saat dan sesudah proses berjalan.
    3. Penggunaan memori (termasuk transfer objek save antara worker dan main thread).
    4. Tombol **batal** dan pesan kesalahan yang jelas saat gagal baca / file rusak.
    - Target perbaikan ditetapkan setelah pengukuran awal diperoleh.
  - Untuk **Google Drive**: jangan menjanjikan akses otomatis di luar batas izin resmi dan perilaku browser yang teruji.
- **Verifikasi aturan sebelum dipakai di UI:**
  - Jalankan tes batas `Force 96, 97, 98, 99` × berbagai `potCap` × usia `<33`/`≥33` outfield dan `<35`/`≥35` GK (termasuk efek `TRAIN_VETERAN_MUL` di `#22459`), serta verifikasi seluruh jalur *Special Training* sebelum menentukan apakah pengecualian otomatis aman diterapkan.
  - Dokumentasikan terpisah acuan OTA di [README.md](README.md) dan status [RENCANA_REKOMENDASI_SKILL.md](RENCANA_REKOMENDASI_SKILL.md) (Rilis 1 sudah diimplementasikan pada `commit 4452ca7`).

### Tahap 1 — Beranda 1 Layar + Penyegaran Visual
- **Ketergantungan jujur:** di Tahap 1, strategi utama yang ditampilkan berasal dari **metode yang sudah tersedia saat ini** (Universal MC bila valid / rekomendasi War Room / `formCompare`), **dengan sumbernya tertulis jelas** — bukan klaim pengujian lintas tipe lawan (yang baru masuk setelah Tahap 2 selesai).
- **Contoh format Beranda (*contoh tampilan, bukan hasil perhitungan save*):**

> **Rencana tim Anda**  
> Strategi dasar: Formasi A + Playstyle B *(sumber: …)*  
> Alternatif: Formasi C *(belum ada perbedaan yang jelas / perbedaannya kecil)*  
> Data yang digunakan: save tanggal …  
> Perlu diperbarui jika: Anda sudah melakukan transfer besar, mengalami cedera panjang, atau mengubah XI utama.  
>  
> **3 keputusan utama**  
> 1. Latihan: pemain A, skill X → Y *(ETA … minggu)*.  
> 2. Skuad: pertahankan pemain B *(cek alternatif jual di rincian)*.  
> 3. Transfer: prioritaskan posisi C *(kandidat di Pasar Global)*.  
>  
> **Pintas:** **Simulasi Formasi** · **Pasar Global** · **Audit Skuad** · **Kenapa ini?** · **Perbarui Save**

- **Penyegaran visual:** perbaiki jarak kartu, ukuran teks, kurangi badge bertumpuk, dan lipat panel data mentah/debug (*Tester priceFactor*, mutasi kas panjang, tabel 28 formasi penuh) sambil tetap membiarkan navigasi lama dapat dibuka.

### Tahap 2 — Upgrade Simulasi Formasi (Lintas Tipe Lawan)
- Bandingkan kandidat formasi dan playstyle pada **beberapa tipe lawan**:
  1. Rival terkuat.
  2. Lawan yang setara.
  3. Lawan yang lebih lemah.
  4. Situasi kandang dan tandang bila data tersedia.
- **Aturan pengambilan keputusan ketika selisih tipis:**
  - Gunakan label **“belum ada perbedaan yang jelas”** bila jumlah sampel atau metode simulasi belum mampu membedakan dua kandidat.
  - Gunakan label **“perbedaannya kecil”** hanya bila batas selisih praktis dan metode pengukurannya sudah ditentukan sebelumnya — dengan tetap mencatat bahwa kesalahan model masih ada di luar variasi sampling Monte Carlo.
- Tambahkan penjelas **“Kenapa?”** deterministik lokal yang menelusuri skor sektor, instruksi, dan susunan XI langsung dari kalkulasi engine (tetap tunduk pada akurasi data & model). Setelah Tahap 2 lulus verifikasi, hasil lintas tipe lawan ini dihubungkan ke Beranda Tahap 1.

### Tahap 3 — Upgrade Audit Skuad & Latihan
- **1 label utama + alternatif & alasan di rincian:** daftar ringkas menampilkan 1 label (`Pertahankan / Perpanjang / Jual / Pantau`) agar cepat dipindai di HP, sedangkan rincian pemain menampilkan konflik/alternatifnya, misalnya:
  > **Pertahankan** — Starter penting; kontrak mendekati akhir.  
  > **Alternatif:** pertimbangkan jual jika ada pengganti dan tawaran memenuhi target.
- **Usia `30–32` tidak dipukul rata “ideal dijual”:** penilaian jual vs pertahankan harus menghitung nilai pemain bagi XI, sisa durasi kontrak, ketersediaan pengganti (Tim B / Akademi / Bosman / Scout), dan kebutuhan anggaran klub.
- **Integrasi Latihan Skill (`commit 4452ca7`):** rapikan tampilan rekomendasi skill agar terhubung langsung dengan strategi utama dari Tahap 2, tampilkan antrean slot CT dan alasan legalitas, serta label status bukti pada kasus `Force 97` (`Sedang diverifikasi` hingga Tahap 0 selesai). *(Tambahan Monte Carlo khusus skill tidak diprioritaskan sebelum selisih manfaatnya terbukti dapat dibedakan dari keterbatasan model.)*
- **Radar Akhir Musim (`applyFormCap`):** hanya diaktifkan sebagai pengingat setelah seluruh cabang ambang dan OTA-nya terverifikasi di Tahap 0.

### Tahap 4 — Upgrade Pasar Global (Beli Pemain), Anggaran & Tiket
- **Kecocokan Playstyle (`styleFit`):** hitung perubahan `styleFit` di `scout.js` & `tab7_scout.js` untuk tiap kandidat pasar global terhadap strategi utama.
- **Perbandingan 3 jalur:** sajikan sejajar **Beli Sekarang vs Promosi Tim B / Akademi (`0€`) vs Tunggu Bosman** beserta dampak XI, dengan catatan jujur keterbatasan Bosman dari [README.md](README.md#L27).
- **Perkiraan Anggaran Belanja (jujur asumsi):**
  > **Perkiraan anggaran belanja: €X**  
  > Setelah cadangan kas dan kewajiban yang diketahui (gaji berjalan, kontrak mendesak, cicilan, utang).  
  > **Belum termasuk:** biaya yang datanya belum tersedia atau keputusan yang belum dibuat.  
  *(Opsional: pilihan cadangan konservatif / normal / agresif jika modelnya sudah mendukung.)*
- **Simulator Tiket:** tampilkan tujuan tiket (**Maksimalkan Pendapatan** vs **Target Keterisian**, misalnya `≥ 70%`) sebagai **pilihan tujuan pengguna**, bukan target baku untuk semua kondisi.

### Tahap 5 — *Match Orders*, Rotasi, Evaluasi Berkala & Perapian Navigasi
- **Audit & saran *Match Orders*:** mulai dengan mengaudit `save.matchOrders` (deteksi konflik seperti ganti formasi saat kartu merah, pemain hilang/cedera, atau kondisi tidak didukung), sarankan perubahan hanya pada aturan yang terverifikasi, dan pisahkan jelas mode **Live** vs **Quick Play** selama kesamaan perilakunya belum dibuktikan.
- **Rencana rotasi & evaluasi *history*:** buat rencana rotasi berbasis data jadwal, kartu kuning, dan kuota menit (beserta asumsi keterbatasan replay stamina/cedera), serta bandingkan kalibrasi prediksi vs `matchLog` saat pengguna meng-upload save baru.
- **Perapian navigasi akhir:** rapikan, gabungkan, atau hapus tab/kartu yang terbukti jarang dipakai berdasarkan pemakaian nyata di Tahap 1–4.

---

## 6. Di Luar Ruang Lingkup Saat Ini

- **Asisten Chat AI / LLM:** berada di luar ruang lingkup saat ini karena tombol **“Kenapa?”** berbasis kalkulasi lokal lebih cepat, murah, offline, dan dapat ditelusuri. Integrasi AI opsional tetap dimungkinkan secara teknis di masa depan bila pengguna memilihnya dan memahami data yang dikirim.
- **Machine Learning untuk Prediksi:** berada di luar ruang lingkup saat ini; prioritas tetap pada verifikasi aturan dan kalibrasi sederhana, dan baru layak ditinjau jika tersedia data lintas save yang konsisten serta target pengujian yang jelas.
- **Analogi Football Manager:** LigaFoot menempatkan pemain sebagai manajer dalam tradisi Football Manager ([situs resmi LigaFoot](https://www.ligafoot.app/)). Referensi konsep seperti [pengaturan fase permainan FM26](https://www.footballmanager.com/fm26/features/possession-out-possession-fm26s-new-tactical-evolution) dan [efektivitas taktik FM27](https://www.footballmanager.com/fm27/features/fm27-training-and-tactical-effectiveness) hanya menjadi inspirasi alur asisten manajer, bukan menambah mekanik taktik yang tidak ada di game.

---

## 7. Gate Verifikasi Sebelum Setiap Tahap Selesai

- Cantumkan versi OTA acuan dan status bukti (`Terverifikasi` / `Sedang diverifikasi` / `Pilihan optimizer`) pada setiap aturan yang dipakai.
- Tetapkan kunci invalidasi cache/konteks sehingga saran lama tidak diam-diam tampil saat save atau formasi berubah.
- Lulus `node scripts/verify_e2e.js` pada save nyata + verifikasi tampilan HP (`360px`) dan desktop.
- Untuk Tahap 0, sertakan hasil pengukuran nyata waktu buka, respons tombol, memori, pembatalan, dan gagal baca pada save besar.
