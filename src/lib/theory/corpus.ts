import type { TheoryDocument } from "./types";

export const THEORY_VERSION = "theory-v1";
const IDX_URL = "https://www.idx.co.id/";
const OJK_URL = "https://www.ojk.go.id/";
const CFA_URL = "https://www.cfainstitute.org/";
const DAMODARAN_URL = "https://pages.stern.nyu.edu/~adamodar/";
const CMT_URL = "https://cmtassociation.org/";

/**
 * Curated, original summaries of stable theory. These documents deliberately
 * contain no current prices, issuer tickers, flow, or news.
 */
export const THEORY_DOCUMENTS: TheoryDocument[] = [
  {
    id: "fundamental-financial-statements",
    domain: "fundamental",
    topic: "financial-statements",
    title: "Membaca tiga laporan keuangan utama",
    source: "Telaah research note; OJK; IDX",
    sourceUrl: IDX_URL,
    version: THEORY_VERSION,
    language: "id",
    text: `## Laporan laba rugi
Laporan laba rugi menunjukkan pendapatan, beban pokok, laba kotor, biaya operasional, dan laba bersih pada suatu periode. Yang penting bukan hanya besar laba, tetapi sumber pertumbuhannya: volume, harga jual, bauran produk, atau laba sekali jalan. Bandingkan pertumbuhan pendapatan dengan pertumbuhan piutang dan persediaan; pendapatan yang tumbuh jauh lebih cepat dari arus kas operasi perlu penjelasan.

## Neraca
Neraca menunjukkan aset, liabilitas, dan ekuitas pada satu titik waktu. Perhatikan kualitas aset: kas, piutang, persediaan, aset tetap, dan goodwill tidak memiliki risiko yang sama. Liabilitas berbunga dan jatuh temponya penting untuk menilai refinancing risk. Ekuitas yang kecil dibanding aset berarti leverage tinggi dan ruang kesalahan yang sempit.

## Arus kas
Arus kas operasi menjembatani laba akuntansi dengan kas yang benar-benar dihasilkan. Arus kas investasi menunjukkan belanja modal dan akuisisi; arus kas pendanaan menunjukkan utang, ekuitas, dan dividen. Free cash flow adalah arus kas operasi setelah belanja modal. Laba positif dengan arus kas operasi negatif berulang adalah sinyal yang perlu diselidiki, bukan otomatis penipuan.

## Kualitas laba dan akrual
Laba berkualitas tinggi didukung kas, berulang, dan tidak bergantung pada penyesuaian agresif. Akrual adalah selisih laba akuntansi dan arus kas; akrual ekstrem yang berulang dapat menandakan agresivitas akuntansi. Periksa kebijakan pengakuan pendapatan, kapitalisasi biaya, umur aset, dan provisi. Baca catatan atas laporan keuangan untuk memahami perubahan kebijakan dan pihak berelasi.`,
  },
  {
    id: "fundamental-ratios",
    domain: "fundamental",
    topic: "ratio-analysis",
    title: "Rasio keuangan dan batas interpretasinya",
    source: "Telaah research note; CFA Institute",
    sourceUrl: CFA_URL,
    version: THEORY_VERSION,
    language: "id",
    text: `## Margin
Margin kotor mengukur laba setelah beban pokok terhadap pendapatan. Margin operasional menunjukkan efisiensi biaya usaha sebelum bunga dan pajak. Margin bersih dipengaruhi struktur modal dan item non-operasional. Margin harus dibandingkan antar-periode dan dengan model bisnis yang sebanding; margin bank tidak dapat disamakan dengan margin manufaktur.

## Return dan efisiensi
Return on equity mengukur laba relatif terhadap ekuitas, sedangkan return on assets mengukur laba relatif terhadap aset. ROE tinggi bisa berasal dari margin tinggi, perputaran aset, atau leverage tinggi. Pecah ROE menjadi komponennya sebelum menyimpulkan kualitas. ROA lebih netral terhadap struktur modal, tetapi tetap dipengaruhi industri dan siklus.

## Leverage dan likuiditas
Debt-to-equity membandingkan utang berbunga dengan ekuitas. Rasio ini tidak bermakna tanpa melihat jatuh tempo, mata uang utang, dan arus kas. Current ratio dan quick ratio mengukur likuiditas neraca, tetapi piutang yang sulit ditagih atau persediaan yang lambat berputar dapat membuat rasio terlihat lebih baik dari kenyataan. Perhatikan juga rasio kas terhadap utang jangka pendek.

## Jebakan interpretasi
Rasio adalah alat pembanding, bukan vonis. Perbedaan kebijakan akuntansi, musiman, akuisisi, dan denominasi mata uang dapat mendistorsi perbandingan. Gunakan beberapa rasio sekaligus, lihat tren, dan cocokkan dengan arus kas serta catatan laporan. Jangan memakai satu rasio untuk menyimpulkan investasi.`,
  },
  {
    id: "fundamental-valuation",
    domain: "fundamental",
    topic: "valuation",
    title: "Kerangka valuasi: PER, PBV, EV/EBITDA, dan DCF",
    source: "Telaah research note; Aswath Damodaran",
    sourceUrl: DAMODARAN_URL,
    version: THEORY_VERSION,
    language: "id",
    text: `## PER
Price-to-earnings membandingkan harga dengan laba per saham. PER rendah dapat berarti murah, tetapi juga dapat mencerminkan laba yang tidak berkelanjutan, risiko tinggi, atau ekspektasi pertumbuhan rendah. PER tidak cocok untuk perusahaan yang merugi atau labanya sangat musiman. Bandingkan PER dengan pertumbuhan laba dan peer yang benar-benar sebanding.

## PBV
Price-to-book membandingkan harga dengan nilai buku ekuitas. PBV lebih relevan untuk bank dan perusahaan padat aset, tetapi bisa menyesatkan untuk perusahaan yang nilai utamanya adalah aset tidak berwujud, merek, atau arus kas masa depan. ROE yang tinggi dapat membenarkan PBV lebih tinggi, tetapi hubungan itu bukan rumus pasti.

## EV/EBITDA
Enterprise value dibagi EBITDA mencoba menetralkan perbedaan struktur modal. EBITDA bukan arus kas dan mengabaikan belanja modal, perubahan modal kerja, serta pajak. EV/EBITDA berguna untuk membandingkan perusahaan dengan leverage berbeda, tetapi harus disertai analisis kualitas laba dan intensitas modal.

## DCF
Discounted cash flow mendiskontokan arus kas masa depan dengan tingkat diskonto yang mencerminkan risiko. Nilai DCF sangat sensitif terhadap asumsi pertumbuhan, margin, belanja modal, dan discount rate. Skenario bear/base/bull lebih informatif daripada satu angka tunggal. DCF adalah alat berpikir, bukan target harga yang pasti.

## Kapan tidak dipakai
Jangan memakai multiple tanpa konteks: perusahaan siklikal, perusahaan tahap awal, perusahaan dengan laba sekali jalan, dan emiten dengan perbedaan mata uang laporan. Selalu periksa kualitas laba, utang, tata kelola, dan asumsi.`,
  },
  {
    id: "fundamental-banks",
    domain: "fundamental",
    topic: "bank-analysis",
    title: "Kerangka analisis bank",
    source: "Telaah research note; OJK",
    sourceUrl: OJK_URL,
    version: THEORY_VERSION,
    language: "id",
    text: `## Pendapatan bunga dan NIM
Bank menghasilkan pendapatan dari selisih bunga kredit dan biaya dana. Net interest margin mengukur selisih itu relatif terhadap aset produktif. NIM tinggi bisa berasal dari kredit konsumsi yang lebih mahal, tetapi juga bisa menandakan risiko kredit yang lebih tinggi. Perhatikan bauran kredit dan biaya dana, bukan hanya NIM.

## Kualitas kredit
Non-performing loan mengukur kredit bermasalah terhadap total kredit. Rasio NPL yang rendah perlu dilihat bersama restrukturisasi, loan at risk, dan pencadangan. Coverage ratio menunjukkan seberapa besar cadangan menutup kredit bermasalah. Pertumbuhan kredit yang agresif tanpa kenaikan cadangan dan pengawasan risiko perlu dipertanyakan.

## Permodalan dan likuiditas
Capital adequacy ratio mengukur kecukupan modal terhadap aset tertimbang menurut risiko. CASA menunjukkan porsi dana murah dari giro dan tabungan; CASA tinggi biasanya menurunkan biaya dana, tetapi bisa berubah cepat jika nasabah berpindah. Loan-to-deposit ratio yang terlalu tinggi dapat menekan likuiditas.

## Perbedaan valuasi
PBV lebih relevan untuk bank karena aset dan ekuitasnya relatif terukur, tetapi tetap harus dibandingkan dengan ROE, kualitas kredit, dan pertumbuhan. PER bank dipengaruhi siklus suku bunga dan provisi. Jangan membandingkan bank dengan perusahaan non-keuangan hanya karena angka PER terlihat sama.`,
  },
  {
    id: "technical-trend-structure",
    domain: "technical",
    topic: "trend-and-structure",
    title: "Tren, struktur harga, support, dan resistance",
    source: "Telaah research note; CMT Association; John J. Murphy",
    sourceUrl: CMT_URL,
    version: THEORY_VERSION,
    language: "id",
    text: `## Definisi tren
Tren naik ditandai oleh rangkaian higher high dan higher low; tren turun oleh lower high dan lower low. Tren datar membentuk rentang. Definisi ini lebih berguna daripada garis tren yang dipaksakan. Struktur harga harus dibaca pada timeframe yang konsisten; tren pada timeframe harian dapat berbeda dari tren mingguan.

## Support dan resistance
Support adalah area di mana permintaan pernah cukup kuat untuk menghentikan penurunan; resistance adalah area di mana penawaran pernah menahan kenaikan. Area ini bukan garis pasti. Semakin sering diuji dan dihormati, semakin relevan, tetapi setiap area bisa tembus. Gunakan zona, bukan satu harga tunggal.

## Timeframe dan konfirmasi
Trader jangka pendek memakai timeframe lebih kecil, tetapi keputusan sebaiknya selaras dengan tren timeframe yang lebih besar. Breakout lebih kuat jika disertai volume, close di luar area, dan retest yang tertahan. Tanpa konfirmasi, breakout bisa menjadi false breakout. Setiap skenario membutuhkan level invalidasi.

## Batas analisis teknikal
Analisis teknikal menggambarkan perilaku harga dan probabilitas, bukan kepastian. Sinyal dapat gagal karena likuiditas, berita, atau perubahan rezim pasar. Gunakan bersama manajemen risiko dan konteks fundamental; jangan menganggap pola sebagai jaminan.`,
  },
  {
    id: "technical-indicators",
    domain: "technical",
    topic: "indicators",
    title: "Indikator teknikal dan sifat lagging",
    source: "Telaah research note; CMT Association; John J. Murphy",
    sourceUrl: CMT_URL,
    version: THEORY_VERSION,
    language: "id",
    text: `## Moving average
Simple moving average merata-ratakan harga penutupan selama periode tertentu; exponential moving average memberi bobot lebih besar pada data terbaru. MA digunakan untuk mengukur arah dan dinamika tren, bukan untuk memprediksi harga secara pasti. Persilangan MA adalah sinyal lagging dan dapat menghasilkan whipsaw di pasar sideways.

## RSI
Relative Strength Index membandingkan rata-rata kenaikan dan penurunan selama periode tertentu, biasanya empat belas periode. RSI tinggi menunjukkan momentum kuat, bukan otomatis berarti harga akan turun. Divergensi RSI dapat menjadi peringatan, tetapi harus dikonfirmasi dengan struktur harga dan volume. RSI dapat bertahan di area ekstrem selama tren kuat.

## MACD dan ATR
MACD adalah selisih dua moving average, dengan garis sinyal dan histogram. MACD mengukur perubahan momentum dan juga lagging. Average True Range mengukur volatilitas, bukan arah; ATR berguna untuk menentukan jarak stop yang proporsional dengan volatilitas. Bollinger Bands menggambarkan rentang volatilitas relatif, bukan batas pasti.

## Sifat lagging
Semua indikator yang dibangun dari harga historis bersifat lagging. Indikator tidak mengetahui berita, likuiditas, atau niat pelaku pasar. Gunakan indikator sebagai alat konteks, bukan sebagai sistem tunggal. Sebutkan timeframe dan periode saat menginterpretasikan nilai indikator.`,
  },
  {
    id: "technical-volume-liquidity",
    domain: "technical",
    topic: "volume-and-liquidity",
    title: "Volume, likuiditas, dan risiko false breakout",
    source: "Telaah research note; CMT Association",
    sourceUrl: CMT_URL,
    version: THEORY_VERSION,
    language: "id",
    text: `## Volume sebagai konfirmasi
Volume menunjukkan besarnya transaksi, bukan arah. Kenaikan harga dengan volume yang meningkat lebih meyakinkan daripada kenaikan tipis dengan volume rendah. Volume tinggi pada penurunan dapat menandakan distribusi atau panic selling. Bandingkan volume dengan rata-rata volume periode sebelumnya, bukan dengan angka absolut tanpa konteks.

## Relative volume
Relative volume membandingkan volume saat ini dengan rata-rata historis. Nilai yang jauh di atas normal menunjukkan perhatian pasar yang luar biasa, tetapi bisa juga berasal dari rebalancing, block trade, atau berita. Periksa harga penutupan dan spread untuk memahami kualitas pergerakan.

## Likuiditas
Likuiditas adalah kemampuan masuk dan keluar posisi tanpa menggerakkan harga terlalu banyak. Emiten dengan nilai transaksi kecil dan spread lebar memiliki risiko slippage tinggi. Volume besar pada satu hari tidak menjamin likuiditas berkelanjutan. Untuk posisi besar, ukuran posisi harus mempertimbangkan volume rata-rata dan dampak pasar.

## False breakout
False breakout terjadi ketika harga menembus level penting lalu kembali ke dalam rentang. Konfirmasi dapat berupa close di luar level, peningkatan volume, retest, atau kelanjutan struktur. Tidak ada konfirmasi yang sempurna. Gunakan invalidasi dan ukuran posisi untuk membatasi kerugian jika breakout gagal.`,
  },
  {
    id: "risk-position-sizing",
    domain: "risk",
    topic: "position-sizing",
    title: "Ukuran posisi, invalidasi, dan drawdown",
    source: "Telaah research note; CMT Association",
    sourceUrl: CMT_URL,
    version: THEORY_VERSION,
    language: "id",
    text: `## Risiko per posisi
Position sizing adalah proses menentukan ukuran posisi dari risiko yang diterima, bukan dari keyakinan pada arah harga. Risiko per posisi adalah selisih harga masuk dan level stop loss atau invalidasi dikalikan jumlah unit. Batas risiko biasanya ditetapkan sebagai persentase kecil dari modal. Jika jarak stop loss melebar karena volatilitas, ukuran posisi harus mengecil.

## Invalidasi
Invalidasi adalah kondisi yang membuktikan tesis salah. Untuk analisis teknikal, invalidasi dapat berupa close di luar struktur atau level yang telah ditentukan. Untuk analisis fundamental, invalidasi dapat berupa memburuknya arus kas, utang, atau tata kelola. Tanpa invalidasi, risiko tidak terukur dan posisi cenderung dipertahankan karena emosi.

## Risk/reward
Risk/reward membandingkan potensi keuntungan dengan risiko. Rasio yang tinggi tidak otomatis berarti peluangnya bagus; probabilitas dan kualitas setup tetap penting. Perhitungan harus memasukkan biaya transaksi, slippage, dan pajak. Target yang terlalu jauh tanpa katalis sering menghasilkan posisi yang menggantung.

## Drawdown
Drawdown adalah penurunan modal dari puncak sebelumnya. Rangkaian kerugian dapat mengecilkan modal lebih cepat dari yang terlihat, dan pemulihan membutuhkan persentase kenaikan yang lebih besar. Batasi jumlah risiko terbuka, kurangi ukuran setelah kerugian beruntun, dan evaluasi apakah sistem masih berfungsi. Tidak ada strategi yang bebas kerugian.`,
  },
  {
    id: "risk-backtesting",
    domain: "risk",
    topic: "backtesting",
    title: "Backtesting yang tidak menipu diri sendiri",
    source: "Telaah research note; CFA Institute",
    sourceUrl: CFA_URL,
    version: THEORY_VERSION,
    language: "id",
    text: `## Look-ahead bias
Look-ahead bias terjadi ketika simulasi memakai informasi yang belum tersedia pada saat keputusan dibuat. Contohnya memakai harga penutupan hari yang sama untuk entry yang seharusnya dilakukan sebelum close, atau memakai laporan keuangan sebelum tanggal publikasinya. Pastikan timestamp data, tanggal publikasi, dan urutan keputusan konsisten.

## Sample size
Sampel kecil mudah menghasilkan kesimpulan yang kebetulan. Laporkan jumlah observasi, bukan hanya win rate. Pisahkan hasil berdasarkan rezim pasar, arah, dan timeframe. Jika satu kelompok hanya memiliki sedikit observasi, hasilnya harus diperlakukan sebagai hipotesis, bukan bukti.

## Biaya dan slippage
Backtest yang mengabaikan komisi, spread, pajak, dan slippage akan terlihat lebih baik dari kenyataan. Untuk strategi dengan target kecil, biaya dapat menghapus seluruh edge. Gunakan asumsi konservatif dan uji sensitivitas terhadap biaya. Likuiditas juga membatasi ukuran posisi yang realistis.

## Overfitting dan walk-forward
Overfitting terjadi ketika aturan terlalu disesuaikan dengan data historis. Uji parameter pada data di luar sampel, gunakan walk-forward, dan hindari mengubah aturan setelah melihat hasil. Bandingkan dengan baseline sederhana. Strategi yang hanya bekerja pada satu periode atau satu emiten belum cukup bukti untuk dipercaya.`,
  },
  {
    id: "market-idx-microstructure",
    domain: "market",
    topic: "idx-microstructure",
    title: "Mikrostruktur pasar IDX: ARA/ARB, tick, lot, dan likuiditas",
    source: "Telaah research note; IDX",
    sourceUrl: IDX_URL,
    version: THEORY_VERSION,
    language: "id",
    text: `## ARA dan ARB
Auto Rejection Atas dan Auto Rejection Bawah membatasi pergerakan harga dalam satu sesi berdasarkan aturan bursa. Batas ini dapat berubah menurut kebijakan dan kondisi pasar. Harga yang menyentuh ARA atau ARB tidak selalu berarti permintaan atau penawaran berlanjut pada sesi berikutnya. Pahami aturan yang berlaku sebelum menafsirkan pergerakan ekstrem.

## Tick size dan lot
Tick size adalah kelipatan harga minimum; lot adalah jumlah unit minimum dalam satu order. Perubahan tick dan lot memengaruhi granularitas harga, spread, dan ukuran transaksi. Order kecil dapat lebih mahal secara relatif karena spread. Selalu gunakan aturan bursa yang berlaku, bukan asumsi dari pasar lain.

## Jam perdagangan dan sesi
Pasar memiliki sesi pra-pembukaan, sesi reguler, dan sesi penutupan dengan mekanisme yang berbeda. Harga pembukaan dan penutupan dapat dipengaruhi lelang. Volume pada menit-menit terakhir tidak selalu mencerminkan likuiditas sepanjang hari. Data yang dipakai harus sesuai zona waktu dan sesi.

## Likuiditas
Likuiditas mencakup kedalaman order book, spread, dan nilai transaksi. Emiten dengan kapitalisasi besar belum tentu likuid jika free float kecil. Untuk analisis, bedakan likuiditas historis dari likuiditas saat ini. Sumber aturan dan kalender perdagangan adalah dokumentasi resmi bursa.`,
  },
];
