# Rancangan rekomendasi latihan skill

**Status:** Rilis 1 telah diimplementasikan pada `v8.28.6` (`commit 4452ca7`); Fase 2 Monte Carlo di worker menunggu prioritas.  
**Tujuan:** membantu memilih pemain, skill, dan slot latihan yang paling bermanfaat untuk tim, dengan mempertimbangkan formasi, XI, playstyle, aturan latihan, dan waktu penyelesaian.

## Keputusan produk

Rekomendasi membandingkan kondisi **sebelum dan sesudah latihan selesai**, termasuk efek skill lama yang diganti. Hasil ditampilkan sebagai rencana latihan, bukan perubahan otomatis pada save atau janji kemenangan.

Pengguna dapat memilih tujuan:

1. **Tim utama sepanjang musim (default):** prioritaskan starter dan pemain yang berguna di beberapa formasi layak.
2. **Strategi laga:** gunakan lawan dan taktik yang dipilih sebagai skenario evaluasi. Tampilkan apakah latihan diperkirakan selesai sebelum laga; bila tidak, jangan menyarankan bahwa hasilnya membantu laga tersebut.
3. **Investasi pemain muda:** pertimbangkan pemain cadangan dan wonderkid dengan potensi peran dalam tim. Penilaian masa depan bersifat proyeksi, bukan kepastian pemain akan menjadi starter.

Tujuan dan skenario yang dipilih terlihat di panel agar pengguna memahami dasar urutan rekomendasi.

## Konteks formasi, XI, dan playstyle

Setiap rekomendasi memakai satu konteks utama yang terdiri dari save, skuad, formasi **termasuk suffix custom role**, XI dan slot sebenarnya, playstyle, fokus serangan, aturan kompetisi, dan, jika relevan, lawan serta status kandang/tandang.

Urutan sumber yang diusulkan:

1. Hasil Universal Monte Carlo yang paling baru **dan masih berlaku untuk konteks saat ini**.
2. Rekomendasi War Room untuk laga yang dipilih, jika datanya tersedia.
3. `formCompare` untuk analisis kekuatan skuad bila tidak ada rekomendasi pertandingan. Beri label **peringkat kekuatan skuad**, bukan hasil Monte Carlo atau formasi dengan win rate tertinggi.

Pengguna dapat memilih konteks secara eksplisit. Tampilkan sumber, formasi, gaya, lawan bila ada, dan tanggal atau identitas save. Formasi alternatif yang layak digunakan untuk memperlihatkan apakah saran tetap berguna saat taktik berubah; jangan menyamakan hasil formasi yang diperoleh dari metode penilaian berbeda.

Hasil lama tidak boleh diam-diam dipakai ketika input yang memengaruhinya berubah. Kunci validitas harus mencakup setidaknya identitas/isi save yang relevan, skuad dan skill, formasi serta slot custom, playstyle dan fokus, lawan, kondisi laga, aturan kompetisi, versi aturan dan model. Bila konteks tidak lengkap atau hasil sudah usang, tampilkan status dan minta pengguna memperbaruinya; gunakan fallback yang masih valid jika tersedia.

Selesaikan XI legal untuk setiap konteks dengan solver yang ada, termasuk batas pemain asing, kiper, cedera, dan skors bila aturan/data tersedia. Jangan menganggap susunan game di save otomatis optimal. Jika XI legal tidak dapat dibentuk, jelaskan keterbatasannya dan jangan menyajikan hasil sebagai rekomendasi pertandingan lengkap.

## Legalitas dan waktu latihan

Untuk setiap pemain dan target, evaluasi kedua slot skill dan pool legal berdasarkan aturan game yang **sudah diverifikasi pada OTA acuan implementasi**. Periksa usia, skill yang sedang dilatih, perubahan skill musim berjalan, skill yang sudah dimiliki, slot skill yang dipilih, kapasitas CT, dan persyaratan lain yang terbukti berlaku. Kedua skill yang dimiliki dan skill yang akan hilang harus diperlihatkan.

`canStartSkillReason` saat ini memeriksa beberapa syarat tersebut, tetapi belum memeriksa pool target berdasarkan posisi. Tambahkan pemeriksaan pool yang tervalidasi; jangan berasumsi helper yang ada sudah melengkapinya. Posisi alami dan posisi hasil adaptasi harus mengikuti sumber dan urutan yang dibuktikan pada game, termasuk bila pemain mengubah posisi utama.

Kelompokkan hasil:

- **Bisa dimulai:** seluruh syarat dan slot CT tersedia.
- **Direncanakan:** prospektif, tetapi menunggu slot, musim berikutnya, atau syarat lain. Tampilkan alasan; jangan menyajikannya sebagai bisa dimulai sekarang.
- **Tidak tersedia:** tidak legal atau data penting kurang. Tampilkan alasannya pada detail pemain.

Latihan yang sudah berjalan memakai progres aktual. Untuk latihan baru, hitung estimasi dari progres awal dan laju mingguan aturan yang tervalidasi; `skillWeeksLeft` saat ini ditujukan untuk latihan aktif. Tampilkan jeda cedera dan ketidakpastian yang relevan. Hitung jumlah slot sesuai CT dan hindari menjadwalkan lebih banyak latihan paralel daripada kapasitas yang tersedia. Jangan mengasumsikan kapan cedera sembuh atau kapan slot terbuka jika datanya tidak cukup.

## Penilaian sebelum dan sesudah

Untuk setiap kandidat legal, buat skenario salinan data yang hanya mengganti satu skill; jangan mengubah save. Hitung selisih dengan skill lama tetap diperhitungkan:

1. **Sektor slot aktual:** gunakan mapping slot/rule dan `evalSkillStackingForSector`, termasuk custom role dan wildcard yang tervalidasi. Jangan otomatis memakai posisi alami sebagai sektor pertandingan.
2. **Efek khusus:** evaluasi jalur yang relevan, misalnya penyelamatan kiper berdasarkan slot skill, peluang penembak, crossing, set piece dan stamina, sejauh aturan serta data tersedia.
3. **Playstyle:** hitung status dan efek sesuai aturan yang terverifikasi untuk XI dan gaya tersebut, sebelum dan sesudah perubahan. Perlihatkan skill lama yang hilang, termasuk bila efek playstyle turun atau hilang.
4. **Penggunaan pemain:** bedakan starter, rotasi, dan prospek. Gunakan peran di konteks alternatif sebagai informasi ketahanan rekomendasi, bukan jaminan ia akan selalu dimainkan.
5. **Waktu dan biaya kesempatan:** sertakan ETA dan slot CT. Jangan mengasumsikan peluang menang pada laga yang terjadi sebelum latihan selesai.

Pasangan yang tidak menumpuk di satu sektor, misalnya DES+MAR pada sektor D atau PAS+ARM pada sektor M menurut helper saat ini, diberi keterangan **tidak menambah bonus sektor kedua**. Jangan otomatis menolak pasangan: sebuah skill masih dapat memengaruhi playstyle atau jalur lain. Bandingkan manfaat bersih sebelum dan sesudah.

Efek pada sektor, penyelamatan, peluang, dan playstyle mempunyai satuan serta mekanisme berbeda. Jangan menjumlahkan persentasenya menjadi satu klaim manfaat atau peluang menang. Pisahkan angka yang berasal dari aturan game dari skor prioritas optimizer dan estimasi simulasi.

## Sinkronisasi playstyle

Playstyle mengikuti konteks yang sedang dipilih, bukan nilai hard-coded atau hasil yang tertinggal dari save lain. Gunakan implementasi dan aturan game yang telah diperiksa untuk menentukan siapa yang dihitung, kombinasi skill yang relevan, ambang jika memang ada, dan bagaimana dampak dihitung. Jangan mengasumsikan denominator selalu 11 atau bahwa semua gaya memakai ambang yang sama.

Tampilan harus menjelaskan kondisi **sebelum → sesudah**: jumlah/fit yang dihitung jika memang relevan, status efek, skill yang diperoleh dan skill yang hilang. Status seperti *mengaktifkan*, *mempertahankan*, atau *menghilangkan* efek hanya digunakan jika perilaku ambang tersebut sudah terbukti pada OTA acuan. Jika aturan hanya mendukung perubahan fit bertahap, tampilkan perubahan fit, bukan klaim aktif/nonaktif.

Ketika efek sudah maksimal, jangan otomatis memberi prioritas tambahan hanya karena skill cocok dengan daftar playstyle. Jika perubahan pada XI atau formasi menyebabkan status berubah, hitung ulang dan perbarui penjelasan. Cantumkan bila efek tak dapat dihitung karena data kurang.

## Urutan rekomendasi dan simulasi

Saring kandidat secara legal, lalu nilai perubahan yang relevan untuk tujuan pengguna, peran, efek pertandingan yang tersedia, waktu, dan ketahanan terhadap formasi alternatif. Tetapkan metode pengurutan yang terdokumentasi dan dapat dijelaskan; bobot heuristik harus ditandai sebagai pilihan optimizer, bukan angka asli game. Jangan menjadikan urutan sebagai jaminan kombinasi global terbaik.

Untuk sejumlah kandidat teratas saja, jalankan perbandingan simulasi sebelum/sesudah pada konteks yang sama, termasuk jika sesuai penempatan XI dan taktik yang perlu dihitung ulang. Gunakan sampel dan metode perbandingan yang konsisten; tampilkan perkiraan perubahan win rate dalam **poin persentase** beserta ketidakpastian dan batas model. Jika selisih tidak jelas atau sampel tidak cukup, katakan demikian. Simulasi optimizer bukan replay identik game.

Batasi pekerjaan berat di HP: jalankan di worker, batasi jumlah kandidat dan iterasi sesuai perangkat, berikan progres serta pembatalan, dan cegah respons lama menimpa hasil baru. UI tetap bisa menunjukkan analisis aturan tanpa menunggu Monte Carlo.

## Tampilan yang diusulkan

### Skuad → Latihan

Panel utama menampilkan tujuan, konteks formasi/playstyle, sumber, serta peringatan bila data usang atau latihan selesai setelah laga. Bagian berurutan: latihan berlangsung, prioritas yang bisa dimulai, lalu rencana berikutnya. Setiap kartu berisi nama, peran/slot, perubahan skill 1 atau 2, ETA, dampak utama, manfaat atau kehilangan pada playstyle, serta alternatif yang relevan.

Contoh format berikut hanya ilustrasi; angka, legalitas dan efek bukan hasil perhitungan save:

> **Pemain A — prioritas 1**  
> Starter · slot sisi kanan · formasi acuan  
> Skill 2: skill lama → skill baru · estimasi 8 minggu  
> Efek: perubahan sektor dan playstyle sebelum → sesudah; efek skill lama yang hilang.  
> Status: bisa dimulai / menunggu, dengan alasan.

### Taktik dan detail pemain

Tab Taktik menampilkan indikator ringkas pada starter dan tautan ke penjelasan, tanpa menyebut skill *buruk* hanya karena tidak menumpuk di satu sektor. Detail pemain menampilkan skenario sebelum/sesudah dan alasan legalitas atau ketidaktersediaan. Gunakan sumber data rekomendasi yang sama dengan panel latihan agar hasil tidak bertentangan.

### Scout — tahap lanjutan

Jika fitur diterapkan pada target transfer, nilai skenario **setelah pemain ditambahkan** dan XI diperhitungkan ulang. Bedakan hasil aktual skuad dari simulasi pembelian; jangan menganggap pemain incaran otomatis menjadi starter. Tidak menjadi syarat rilis pertama.

## Tahapan implementasi dan pengujian

1. **Kunci aturan acuan:** periksa OTA terbaru yang tersedia saat implementasi, terutama pool skill, adaptasi posisi, playstyle, stamina, crossing, penembak, set piece dan kiper. Catat aturan terverifikasi serta bagian yang masih pendekatan. ID dan nomor fungsi dalam rencana lama bukan bukti bahwa aturan tidak berubah.
2. **Konteks dan legalitas:** buat sumber konteks tunggal, deteksi hasil usang, dukung formasi custom, XI legal, pool skill, kapasitas CT, dan ETA. Gunakan helper yang ada setelah dicek kesesuaiannya.
3. **Penilaian dan UI utama:** bandingkan skill sebelum/sesudah, efek playstyle dan sektor, lalu tampilkan prioritas dan alasan di panel latihan serta detail pemain.
4. **Simulasi terbatas dan integrasi taktik:** worker, progres dan pembatalan; perbandingan untuk kandidat teratas; indikator ringkas di Tab Taktik.
5. **Scout opsional:** evaluasi kandidat transfer dalam skenario skuad terpisah.

Tes regresi perlu mencakup legalitas pool dan slot, pemain yang sedang berlatih, batas usia/musim, kapasitas CT dan cedera; slot custom/wildcard; kehilangan skill lama dan pasangan non-stack yang masih punya efek lain; kiper s1/s2; perubahan dan ambang playstyle yang benar-benar terverifikasi; hasil MC yang usang; save dan formasi yang berbeda; XI tidak legal; serta latihan selesai setelah laga. Uji juga alur save → UI → worker → hasil di desktop dan HP, termasuk pembatalan serta respons yang datang terlambat.

Selesai untuk rilis pertama bila rekomendasi konsisten antar-panel, hanya menyebut aturan dan angka yang didukung bukti, menjelaskan alasan dan keterbatasan, serta pengujian yang relevan lulus. Paritas penuh dan kepastian menang bukan kriteria yang dapat disimpulkan dari fitur ini.

## Pertanyaan untuk reviewer

1. Apakah tiga tujuan pengguna dan default **tim utama sepanjang musim** sudah sesuai?
2. Apakah playstyle dan formasi acuan boleh dipilih manual selain mengikuti rekomendasi terbaru?
3. Untuk rilis pertama, apakah simulasi kandidat teratas wajib, atau cukup penjelasan dampak aturan lebih dulu demi kecepatan HP?
4. Apakah rekomendasi pemain cadangan dan wonderkid perlu tampil bersama starter, atau di bagian terpisah?
