# Telaah Evaluation Deck

**Judul:** Telaah: dari jawaban yang kelihatan benar ke jawaban yang bisa dicek  
**Format:** 16:9, 13 slides, 15–20 menit  
**Audiens:** reviewer portofolio, hiring manager, atau audience teknis yang belum tentu tahu istilah AI  
**Gaya:** bahasa sehari-hari, fokus ke masalah nyata dan contoh konkret, bukan slogan

---

## Slide 1 — Judul

**Title:** Telaah: dari jawaban yang kelihatan benar ke jawaban yang bisa dicek

**Subtitle:** Apa yang kurang di versi pertama, apa yang saya ubah, dan bagaimana saya tahu perubahannya berhasil.

**Speaker notes:**
Saya mulai dari alasannya. Versi pertama Telaah bisa menjawab pertanyaan, tapi saya tidak punya cara untuk membuktikan jawabannya benar. Deck ini menjelaskan apa yang saya temukan, apa yang saya ubah, dan apa yang masih kurang.

---

## Slide 2 — Masalahnya

**Title:** Dulu saya bisa menjawab. Tapi saya tidak bisa membuktikan jawabannya benar.

Tiga pertanyaan yang tidak bisa saya jawab dulu:

1. Angka ini datang dari mana?
2. Apakah model benar-benar melihat angka ini?
3. Kalau jawabannya salah, bagaimana saya tahu?

**Bottom:** Ini bukan masalah tampilan. Ini masalah bukti.

**Speaker notes:**
Contohnya begini. Laporan menampilkan laba Rp 15,68 triliun. Sumbernya ada di layar. Tapi saya tidak punya pemeriksaan otomatis yang memastikan angka itu benar-benar masuk ke teks yang dikirim ke model. Kalau ada yang salah, saya baru tahu setelah mengecek manual.

---

## Slide 3 — Alur v1

**Title:** Alurnya sederhana: ambil data, ringkas, kirim ke model, simpan jawaban.

**Diagram:** Data (Yahoo/IDX) → Ringkasan → Model → Jawaban → Cache

**Bottom:** Tidak ada langkah untuk mengecek ulang. Tidak ada daftar pertanyaan ujian. Tidak ada pemisahan jenis pengetahuan.

**Speaker notes:**
Ini alur versi pertama. Data diambil, diringkas menjadi prompt, dikirim ke model hosted, lalu jawabannya disimpan. Yang tidak ada adalah langkah "cek ulang". Jadi kalau ringkasannya bolong, model tidak tahu, dan saya juga tidak tahu.

---

## Slide 4 — Tiga hal yang tidak nyaman

**Title:** Ada tiga hal yang membuat saya tidak nyaman.

1. **Data tidak selalu sampai ke model.**  
   Contoh: valuasi dan peers ada di backend, tapi tidak masuk ke ringkasan yang dikirim ke model.

2. **Fakta, dokumen, dan teori dicampur.**  
   Contoh: model bisa memakai angka contoh dari teori sebagai angka emiten.

3. **Tidak ada ujian yang bisa diulang.**  
   Jadi setiap perubahan prompt hanya dites dengan perasaan: "kelihatannya lebih baik".

**Speaker notes:**
Ini yang saya maksud dengan v1 belum cukup. Bukan karena datanya tidak ada. Tapi karena tidak ada jaminan data itu dipakai dengan benar, dan tidak ada cara mengukur apakah perubahan berikutnya membantu.

---

## Slide 5 — Kenapa ini penting

**Title:** Di riset saham, kesalahan yang tidak kelihatan lebih berbahaya.

- **Salah periode:** Q2 3M dianggap H1 kumulatif.
- **Salah angka:** laba, DER, atau FCF yang tidak cocok dengan sumbernya.
- **Data bolong:** provider telat, PDF tidak terbaca, token Stockbit kedaluwarsa.
- **Saran beli/jual:** model harus menolak, bukan mengarang target harga.

**Bottom:** Kalau user tahu datanya salah, dia bisa koreksi. Kalau tidak tahu, dia percaya.

**Speaker notes:**
Di chatbot biasa, jawaban salah masih bisa ditoleransi. Di riset saham, satu angka atau satu periode yang salah bisa mengubah keputusan. Yang paling berbahaya bukan jawaban yang kelihatan salah, tapi jawaban yang kelihatan yakin.

---

## Slide 6 — Tujuan baru

**Title:** Jadi saya ubah tujuannya: membuat jawaban bisa dicek.

Tiga hal yang saya kejar:

1. Setiap angka bisa dilacak.
2. Setiap jenis pengetahuan dipisah.
3. Setiap perubahan diukur.

**Bottom:** Kalau tidak bisa diukur, saya tidak tahu apakah saya memperbaiki atau merusak.

**Speaker notes:**
Saya tidak mulai dari "fitur apa yang mau ditambah". Saya mulai dari "apa yang membuat saya tidak percaya jawaban ini". Dari situ, tujuannya jadi jelas: bukan jawaban yang lebih pintar, tapi jawaban yang bisa diperiksa.

---

## Slide 7 — Pisahkan pengetahuan

**Title:** Pertama, saya pisahkan tiga jenis pengetahuan.

| Jenis | Isi | Cara mengambil | Sitasi |
|---|---|---|---|
| Fakta | Harga, laba, DER, flow, DCF | Disimpan sebagai angka, dihitung modul | `ev_` |
| Dokumen | Filing, berita, annual report | Dicari dengan teks + vektor | `doc_` |
| Teori | Definisi PER, RSI, manajemen risiko | Diambil dari korpus terpisah | `theory_` |

**Bottom:** Cara memeriksa ketiganya berbeda. Angka harus persis. Dokumen harus bisa dibuka. Teori tidak boleh membawa angka emiten.

**Speaker notes:**
Ini keputusan yang paling mengubah arsitektur. Harga dan laba tidak boleh diperlakukan seperti teks biasa. Filing butuh sitasi halaman. Teori tidak boleh dipakai sebagai sumber angka emiten. Karena cara benar-salahnya berbeda, tempatnya juga harus berbeda.

---

## Slide 8 — Pindahkan konteks ke server

**Title:** Kedua, saya pindahkan percakapan dari browser ke server.

**Flow:** Browser → API → Session (Redis) → Cache per sesi

- Dulu history ada di browser. Sekarang server yang menyimpan.
- Active report disimpan di server, bukan dikirim ulang dari client.
- Cache dibatasi per sesi dan versi data.

**Bottom:** Kalau sesi A dan B berbeda, jawabannya tidak boleh tercampur.

**Speaker notes:**
Di versi pertama, history ada di browser. Itu artinya konteks mudah hilang dan sulit dipastikan. Sekarang server yang memegang session, active report, dan display. Browser hanya menampilkan. Cache juga dibatasi supaya jawaban satu sesi tidak muncul di sesi lain.

---

## Slide 9 — Periksa sebelum jawab

**Title:** Ketiga, saya tambahkan pemeriksaan sebelum jawaban dikirim.

Empat pemeriksaan:

1. Angka harus ada di data.
2. Sitasi harus dikenal.
3. Tidak boleh menyarankan beli/jual.
4. Kalau gagal, jawaban aman, bukan mengarang.

**Contoh DCF (hitungan nilai wajar):**
- ANTM: dapat nilai; basis FCF disetahunkan dengan warning.
- BBCA: ditolak karena bank; tidak ada nilai intrinsik.

**Bottom:** Sistem harus berani bilang "tidak tersedia".

**Speaker notes:**
Contoh DCF bagus karena di sini sistem berani mengatakan tidak tersedia. BBCA adalah bank, jadi DCF FCFF tidak cocok. Guard-nya sempat gagal karena Yahoo tidak mengirim sector. Saya perbaiki dengan mengecek nama emiten. Satu catatan penting: sitasi internal ada, tetapi report UI belum menampilkannya per angka. Itu gap berikutnya.

---

## Slide 10 — Ujian yang bisa diulang

**Title:** Keempat, saya buat daftar ujian yang bisa diulang.

| Ujian | Yang dicek | Hasil |
|---|---|---|
| Analisis | Modul dan konteks lengkap? | 30–33 / 37 |
| Dokumen | Dokumen yang benar terambil? | 11 / 12 |
| Teori | Jawaban teori dengan sitasi? | 27 / 27 |
| Campuran | Fakta dan teori tidak tercampur? | 12 / 12 |
| Konteks | Sesi tidak bocor? | 13/13 + 5/5 |

**Bottom:** Yang penting bukan angka 12/12. Yang penting ujiannya bisa diulang setelah kode berubah.

**Speaker notes:**
Angka ini bukan tujuan akhir. Yang penting adalah kita punya daftar pertanyaan yang sama, metrik yang sama, dan hasil yang bisa dibandingkan. Kalau angka turun, kita tahu ada yang rusak. Kalau angka naik, kita tahu perubahan itu membantu.

---

## Slide 11 — Hasilnya

**Title:** Hasilnya: lebih sedikit klaim, lebih banyak bukti.

**Dulu:**
- 205 test / 51 file
- Tidak ada evaluasi
- Tidak ada pencarian dokumen
- Model pihak ketiga
- History di browser

**Sekarang:**
- 582 test / 99 file
- 5 paket evaluasi
- 5.871 chunk dokumen
- Model lokal
- Session di server

**Bottom:** Saya tidak mengklaim sistemnya sempurna. Saya bisa menunjukkan di mana ia benar, di mana ia salah, dan apa yang belum selesai.

**Speaker notes:**
Saya tidak ingin menjual "semua sudah beres". Yang berubah adalah saya bisa menunjukkan bukti. Test bertambah, tapi yang lebih penting: ada lima ujian yang mengukur retrieval, grounding, sitasi, safety, dan isolasi.

---

## Slide 12 — Yang belum selesai

**Title:** Yang belum selesai.

- Pemeriksaan satuan, mata uang, dan periode belum otomatis sepenuhnya.
- Sitasi per angka di report belum tampil; yang ada baru label sumber per modul.
- Dokumen BBCA MD&A belum lengkap.
- Embedding masih dari layanan pihak ketiga; belum sepenuhnya offline.
- Belum pelatihan ulang model; belum banyak pengguna.

**Bottom:** Ini daftar kerja, bukan sesuatu yang saya sembunyikan.

**Speaker notes:**
Portofolio yang jujur harus menyebut batasannya. Saya belum full offline karena embedding masih hosted. Belum multi-user. Belum fine-tuning. DCF juga masih memakai asumsi tetap, bukan WACC. Semua ini sudah masuk backlog.

---

## Slide 13 — Penutup

**Title:** Kalau saya ringkas...

- V1 bisa menjawab.
- Versi sekarang bisa menunjukkan bukti.
- Versi berikutnya akan membuat pemeriksaan itu otomatis.

**Bottom:** Pertanyaan saya sekarang bukan "apakah jawabannya terdengar bagus?", tapi "apakah kita bisa tahu kalau jawabannya salah?"

**Speaker notes:**
Kalau audience hanya mengingat satu hal: v1 sudah bisa menjawab, tapi belum bisa membuktikan. Versi sekarang sudah bisa membuktikan di beberapa area. Versi berikutnya akan membuat pembuktian itu otomatis dan bisa diulang. Itu bedanya demo dengan sistem yang bisa diuji.
