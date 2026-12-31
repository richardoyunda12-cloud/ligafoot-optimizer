// ==================== CONTEKAN MAIN CEPAT (LIGAFOOT 4.0.0) ====================
// Seluruh angka terverifikasi langsung dari aturan terbaru LigaFoot 4.0.0.
// Ditulis dengan bahasa santai tanpa istilah teknis/kode.

const GUIDE_CATEGORIES = [
  { id: 'all', label: 'Semua' },
  { id: 'match', label: '⚽ Laga & Formasi' },
  { id: 'shout', label: '📣 Shout & Taktik' },
  { id: 'transfer', label: '🤝 Transfer & Bosman' },
  { id: 'training', label: '🏋️ Latihan & Akademi' },
  { id: 'economy', label: '💰 Keuangan & Staf' },
];

const GUIDE_SECTIONS = [
  {
    id: 'match',
    title: '⚽ Laga, Formasi & Denda',
    items: [
      {
        title: 'Hindari 2 Formasi Rugi',
        badge: 'Penting',
        tone: 'crit',
        body: 'Jangan pakai <b>3-4-3</b> (1 slot hilang tidak ikut dihitung) atau <b>4-2-4</b> (striker ke-4 tidak masuk rata-rata serangan).',
      },
      {
        title: 'Cara Hitung Kekuatan Lini',
        badge: '÷5 / ÷5 / ÷3',
        tone: 'info',
        body: 'Belakang dibagi <b>5</b>, Tengah dibagi <b>5</b>, Depan dibagi <b>3</b>. Bonus sektor mentok di <b>+8%</b> (naik jadi <b>+15%</b> saat perpanjangan waktu).',
      },
      {
        title: 'Kapten Senior',
        badge: '≥ 28 thn',
        tone: 'good',
        body: 'Pasang kapten berusia <b>28 tahun ke atas</b> untuk dapat bonus <b>+3% lini tengah</b> dan pengurangan kartu <b>-10%</b>.',
      },
      {
        title: 'Kaki Terbalik & Idola Klub',
        badge: '-5% / +3%',
        tone: 'warn',
        body: 'Pemain salah kaki kena penalti <b>-5%</b> (khusus Fullback RB/LB). Status <b>Idola Klub</b> memberi bonus <b>+3%</b>.',
      },
      {
        title: 'Bahaya Pemain Unhappy',
        badge: '≥ 4 = Krisis',
        tone: 'crit',
        body: 'Pemain tidak bahagia turun kekuatan <b>-3%</b> dan berkembang <b>50% lebih lambat</b>. Jika ada <b>4 pemain atau lebih</b> yang unhappy, seluruh tim kena penalti ruang ganti <b>-1% s/d -4%</b>.',
      },
      {
        title: 'Denda Kartu Merah',
        badge: '≤ 20% Aman',
        tone: 'good',
        body: 'Selalu pilih denda <b>20%</b> → <b>0% risiko ngambek</b> (uang gratis!). Di atas 20% berisiko bikin pemain ngambek selama 30 hari.',
      },
      {
        title: 'Kelelahan per Posisi',
        badge: 'Stamina',
        tone: 'info',
        body: 'Pemain sayap dan fullback terkuras paling cepat (<b>1,12x</b>), sedangkan bek tengah paling irit tenaga (<b>0,88x</b>).',
      },
    ],
  },
  {
    id: 'shout',
    title: '📣 Shout, Half-Time & Live Order',
    items: [
      {
        title: 'Shout & Order Saling Menggantikan',
        badge: 'Pilih 1 Saja',
        tone: 'crit',
        body: 'Hanya <b>1</b> yang aktif sekaligus. Jangan klik <i>Pass &amp; Move</i> lalu langsung timpa <i>Encourage</i>, karena <i>Pass &amp; Move</i> otomatis hilang.',
      },
      {
        title: 'Jangan Spam Shout yang Sama',
        badge: '≤ 25 menit',
        tone: 'warn',
        body: 'Mengulang Shout yang sama dalam <b>25 menit</b> bikin efeknya turun drastis: <b>100% → 50% → 0%</b> (tapi efek negatif tetap jalan).',
      },
      {
        title: 'Pola Gampang Selama Laga',
        badge: 'Rekomendasi',
        tone: 'good',
        body: 'Babak 1 pakai <b>Encourage</b> (+1%–1,2% tengah, irit energi) atau <b>Focus</b> saat bertahan. Unggul di menit akhir? Ganti ke <b>Lock the Door</b> (+1,5% belakang, hemat energi) atau <b>Calm</b> (-10% kartu).',
      },
      {
        title: 'Half-Time Team Talk',
        badge: 'Babak 2',
        tone: 'accent',
        body: '<b>Unggul:</b> Praise (+3% tengah) atau Calm (+3% belakang). <b>Seri:</b> Motivate (+2% depan). <b>Tertinggal:</b> Demand (+3% tengah) atau Motivate (+2% depan).',
      },
      {
        title: 'Shout Individu (Maks 3 Pemain)',
        badge: '+3% / +1% / -2%',
        tone: 'good',
        body: 'Efek berlaku sisa laga. Nilai <b>≥ 7.0</b> → pilih <b>Praise</b> (usia ≤ 21 thn = <b>100% berhasil +3%</b>). Nilai <b>&lt; 6.0</b> → pilih <b>Trust / Show Confidence</b> (<b>0% risiko gagal</b>).',
      },
    ],
  },
  {
    id: 'transfer',
    title: '🤝 Transfer, Bosman & Kontrak',
    items: [
      {
        title: 'Jendela Emas Perpanjang Kontrak',
        badge: '11–59 hari',
        tone: 'good',
        body: 'Perpanjang saat sisa <b>11–59 hari</b>: gaji justru turun <b>-1% s/d -5%</b> (kontrak 6 bln – 3 thn). <b>Jangan tunggu ≤ 10 hari</b> karena langsung melonjak <b>+25% s/d +48%</b>!',
      },
      {
        title: 'Peran Skuad Saat Perpanjang',
        badge: 'Starter -6%',
        tone: 'info',
        body: 'Status <b>Starter</b> bikin pemain minta gaji <b>-6% lebih murah</b>, sedangkan <b>Reserve</b> minta <b>+4% lebih mahal</b>.',
      },
      {
        title: 'Bonus Tanda Tangan (Tukar Kas)',
        badge: 'Hemat Gaji',
        tone: 'info',
        body: 'Pakai uang kas untuk memotong gaji <b>10% / 20% / 30%</b> (biaya di muka 1,2x dari total potongan).',
      },
      {
        title: 'Diskon Beli Pemain',
        badge: 'Sisa Kontrak',
        tone: 'good',
        body: 'Sisa <b>≤ 365 hari</b> diskon <b>-20%</b>, <b>≤ 180 hari</b> diskon <b>-40%</b>, <b>≤ 90 hari</b> diskon <b>-55%</b>. Pemain <b>Unhappy</b> di klub lain dapat diskon harga <b>-15%</b> &amp; premi gaji turun <b>50%</b>.',
      },
      {
        title: 'Kunci Jual/Tukar Pemain Gratis',
        badge: '180h / 365h',
        tone: 'warn',
        body: '<b>Bosman</b> dikunci jual &amp; tukar selama <b>180 hari (6 bulan)</b> tapi tetap boleh dipinjamkan. <b>Free Agent</b> dikunci <b>365 hari (1 tahun)</b>. Kuota Bosman offline maks <b>5 aktif / 6 per musim</b>.',
      },
      {
        title: 'Trik Jual Mahal & Tawaran Arab',
        badge: '1,4x / 2,5x–3x',
        tone: 'accent',
        body: 'AI mau ditekan sampai <b>1,1x–1,4x</b> tawaran (bintang Top-5 punya premi <b>1,25x</b>). Tawaran Arab (<b>2,5x–3x</b>, 0% fee) hanya muncul untuk pemain <b>Top-5 skuad usia ≥ 26 thn</b>.',
      },
    ],
  },
  {
    id: 'training',
    title: '🏋️ Latihan, Akademi & Potensi',
    items: [
      {
        title: 'Target Level Fasilitas Latihan (CT)',
        badge: 'Lv 5 / 7 / 8 / 9 / 10',
        tone: 'good',
        body: '<b>Lv 5:</b> veteran turun 20% lebih lambat + 2 slot kaki lemah · <b>Lv 7:</b> cedera -20% · <b>Lv 8:</b> lihat potensi asli · <b>Lv 9:</b> pemulihan energi +10% · <b>Lv 10:</b> plafon potensi +3.',
      },
      {
        title: 'Pelatih Akademi (Youth Coach)',
        badge: 'Wajib Lv 3',
        tone: 'good',
        body: 'Langsung naikkan ke <b>Lv 3</b>: gajinya super murah (<b>0,4%–1,5%</b> dari payroll) dan memberi <b>+15% kecepatan berkembang per level</b>.',
      },
      {
        title: 'Promosi Akademi Jangan Langsung Dijual',
        badge: 'Tunggu 300 hari',
        tone: 'warn',
        body: 'Harga pasar pemain promosi akademi naik bertahap selama <b>300 hari</b> pertama. Tahan dulu biar nilai jualnya maksimal.',
      },
      {
        title: 'PotCap Dinamis dari Performa',
        badge: '≥ 15 laga',
        tone: 'accent',
        body: 'Pemain <b>≤ 28 thn</b> yang main minimal <b>15 laga</b> semusim bisa naik plafon potensinya di akhir musim: rating <b>≥ 6.5 (+1)</b>, <b>≥ 6.7 (+2)</b>, <b>≥ 7.0 (+3)</b>. Sebaliknya, rating &lt; 5.8 atau usia ≥ 23 thn cuma main ≤ 5 laga → bisa turun.',
      },
      {
        title: 'Efek Asli Psikolog',
        badge: '+15% Growth',
        tone: 'info',
        body: 'Selain meredam unhappy selama <b>5 laga</b>, Psikolog memberi bonus <b>kecepatan berkembang +15% selama 28 hari</b> (bisa numpuk dengan morale klub +10%).',
      },
      {
        title: 'Mentor Senior ke Junior',
        badge: '+1,2% / minggu',
        tone: 'info',
        body: 'Pasangkan senior <b>≥ 30 thn</b> ke junior <b>≤ 21 thn</b> di sektor yang sama. Satu mentor bisa membimbing maksimal <b>2 junior</b>.',
      },
      {
        title: 'Latihan Kaki Lemah',
        badge: '10 / 14 / 20 mg',
        tone: 'info',
        body: 'Durasi: <b>≤ 23 thn</b> (10 minggu), <b>24–29 thn</b> (14 minggu), <b>30–34 thn</b> (20 minggu). Batas usia 34 thn, tidak berlaku untuk kiper.',
      },
      {
        title: 'Usia Mulai Turun & Plafon Elit',
        badge: '33 / 35 thn',
        tone: 'warn',
        body: 'Pada skala 100, pemain mulai menurun di usia <b>33 tahun</b> (kiper <b>35 tahun</b>). Plafon kemampuan elit mentok di <b>97</b>.',
      },
    ],
  },
  {
    id: 'economy',
    title: '💰 Keuangan, Stadion, Toko & Staf',
    items: [
      {
        title: 'Toko Jersey',
        badge: 'Optimal 1,00x',
        tone: 'good',
        body: 'Harga paling menguntungkan tepat di <b>1,00x</b>. Beli pemain bintang mahal (≥ 30% anggaran) memberi boost penjualan jersey <b>+30% selama 365 hari</b>.',
      },
      {
        title: 'Membership',
        badge: '1,03x–1,05x / 6%',
        tone: 'good',
        body: 'Puncak pendapatan ada di harga <b>1,03x–1,05x</b> dengan diskon tahunan <b>6%</b>. Jangan pasang diskon di atas 12% karena justru lebih rugi dari 0%.',
      },
      {
        title: 'Naming Rights Stadion',
        badge: 'Pilih 1 Tahun',
        tone: 'good',
        body: 'Kontrak <b>1 tahun</b> paling mahal (<b>1,15x</b>). Kontrak 3 tahun standar (1,00x), sedangkan 5 tahun paling rugi (<b>0,88x</b>).',
      },
      {
        title: 'Stadion & Biaya Upgrade',
        badge: '≤ 20.000 Gratis',
        tone: 'accent',
        body: 'Bebas biaya perawatan sampai <b>20.000 kursi</b>. <b>Upgrade saat masih di Divisi 3/4</b> karena biayanya cuma <b>30% / 25%</b> dari harga Divisi 1!',
      },
      {
        title: 'Friendly, Sponsor & SAF',
        badge: 'Pemasukan',
        tone: 'info',
        body: '<b>Friendly:</b> undang klub besar → uang masuk <b>2x</b>. <b>Sponsor:</b> perpanjang 6 bulan sebelum habis; target berani kasih hadiah <b>2x</b>. <b>SAF:</b> bagi hasil <b>50%</b> selama 3 musim (penuhi 2 dari 3 target).',
      },
      {
        title: 'Staf (Komisi Teknis)',
        badge: 'Jangan Kosong!',
        tone: 'crit',
        body: 'Bintang 3 = 0% (netral). Kursi <b>KOSONG</b> kena penalti <b>-1,25x</b> (lebih parah dari bintang 1!). Biaya pecat = <b>3 bulan gaji</b>. Prioritaskan bintang 4–5: <b>Dokter</b> (-8% cedera), <b>Fisik</b> (+5% energi), <b>Marketing</b> (+4% sponsor), <b>Scout</b> (+25% sampel); <b>Kiper</b> (+1% growth GK) terakhir.',
      },
    ],
  },
];

let guideState = { cat: 'all', q: '' };

function _foldGuideText(s) {
  const str = String(s || '').replace(/<[^>]*>/g, ' ');
  return (typeof str.normalize === 'function' ? str.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : str).toLowerCase();
}

function setGuideCat(cat) {
  guideState.cat = cat || 'all';
  renderCheatGuide();
}

function filterCheatGuide() {
  const inp = document.getElementById('guide-search');
  guideState.q = inp ? inp.value : '';
  _renderGuideBody();
}

function clearGuideSearch() {
  guideState.q = '';
  const inp = document.getElementById('guide-search');
  if (inp) { inp.value = ''; inp.focus(); }
  _renderGuideBody();
}

function _renderGuideBody() {
  const out = document.getElementById('guide-sections-out');
  if (!out) return;
  const qFold = _foldGuideText(guideState.q).trim();
  const terms = qFold ? qFold.split(/\s+/).filter(Boolean) : [];
  let shownItems = 0;

  const html = GUIDE_SECTIONS
    .filter(sec => guideState.cat === 'all' || sec.id === guideState.cat)
    .map(sec => {
      const items = sec.items.filter(it => {
        if (!terms.length) return true;
        const hay = _foldGuideText(`${sec.title} ${it.title} ${it.badge} ${it.body}`);
        return terms.every(t => hay.includes(t));
      });
      if (!items.length) return '';
      shownItems += items.length;
      return `
        <section class="guide-sec">
          <div class="guide-sec-head">
            <h3>${esc(sec.title)}</h3>
            <span class="badge b-muted">${items.length} poin</span>
          </div>
          <div class="guide-grid">
            ${items.map(it => `
              <article class="guide-item">
                <div class="guide-item-head">
                  <b>${esc(it.title)}</b>
                  <span class="badge b-${it.tone} guide-badge">${esc(it.badge)}</span>
                </div>
                <div class="guide-item-body">${it.body}</div>
              </article>
            `).join('')}
          </div>
        </section>`;
    })
    .filter(Boolean)
    .join('');

  out.innerHTML = shownItems
    ? html
    : `<div class="card c-muted" style="text-align:center;padding:22px">Tidak ada poin contekan yang cocok dengan "<b>${esc(guideState.q)}</b>".</div>`;
}

function renderCheatGuide() {
  const wrap = document.getElementById('t6-guide-wrap');
  if (!wrap) return;
  const totalPts = GUIDE_SECTIONS.reduce((sum, s) => sum + s.items.length, 0);
  const pillsHtml = GUIDE_CATEGORIES.map(c =>
    `<button type="button" class="guide-cat-pill ${guideState.cat === c.id ? 'is-active' : ''}" onclick="setGuideCat('${c.id}')">${esc(c.label)}</button>`
  ).join('');

  wrap.innerHTML = `
    <div class="card guide-hero">
      <div class="flex-between" style="gap:8px;flex-wrap:wrap">
        <div>
          <h2 style="margin:0">📖 Contekan Main Cepat <span class="badge b-good">LigaFoot 4.0.0</span></h2>
          <div class="kpi-sub" style="margin-top:3px">Semua angka sudah dicek ulang ke aturan terbaru — ${totalPts} poin praktis, bahasa santai, siap diintip sambil main.</div>
        </div>
      </div>
      <div class="guide-search-row">
        <input id="guide-search" class="input" type="search" placeholder="Cari cepat (mis. bosman, denda, 3-4-3, arab, stadion, mentor)..." value="${esc(guideState.q)}" oninput="filterCheatGuide()" />
        <button type="button" class="btn btn-sm" onclick="clearGuideSearch()" title="Hapus pencarian">✕</button>
      </div>
      <div class="guide-cats" role="tablist" aria-label="Filter kategori contekan">${pillsHtml}</div>
    </div>
    <div id="guide-sections-out"></div>`;
  _renderGuideBody();
}

// Ekspor opsional untuk verifikasi Node.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { GUIDE_CATEGORIES, GUIDE_SECTIONS };
}
