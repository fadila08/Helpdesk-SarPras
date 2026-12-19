# Sistem Sarpras

Implementasi FR-10.1 (Menetapkan Teknisi) untuk laporan kendala fasilitas. Express menyajikan build React dan API melalui satu port host. Validation service menjalankan pemeriksaan kapasitas dan konflik melalui kontrak internal Express. MySQL menyimpan laporan, penugasan, riwayat, dan notifikasi; data berada di volume Compose.

## Identitas tugas

| Keterangan | Identitas |
| --- | --- |
| Nama | Nurul Fadilah |
| NRP | 6026261008 |

## Versi online

Versi online tersedia di [tiketsarpras.hdnmetatech.com](https://tiketsarpras.hdnmetatech.com).

## Menjalankan

Isi variabel di `.env` berdasarkan `.env.example`. Untuk instalasi demo baru, buat kredensial database dan token service acak serta kata sandi akun demo dengan menjalankan perintah ini sekali dari direktori proyek.

    (umask 077
      for key in DB_PASSWORD DB_ROOT_PASSWORD SERVICE_TOKEN; do
        printf 'SARPRAS_%s=%s\n' "$key" "$(openssl rand -hex 18)"
      done
      for key in COORDINATOR_PASSWORD REGULAR_PASSWORD TECHNICIAN_PASSWORD DEDI_PASSWORD ANDI_PASSWORD FAJAR_PASSWORD; do
        printf 'SARPRAS_%s=password\n' "$key"
      done
    ) > .env

Gunakan Docker Compose untuk membangun dan menjalankan layanan.

    docker compose up -d --build --wait

Aplikasi tersedia di [localhost:3011](http://localhost:3011). MySQL dan validation service menggunakan jaringan internal Docker. Periksa [endpoint health](http://localhost:3011/api/v1/health) untuk memastikan API dapat menjangkau kedua layanan.

Pada instalasi di Mac ini, gunakan konteks Colima yang terpisah. Jalankan perintah pertama jika profil sedang berhenti.

    colima start sarpras --activate=false
    DOCKER_CONFIG="$HOME/.colima/sarpras/cli-config" docker-compose --context colima-sarpras up -d --build --wait

Untuk melihat status atau log pada instalasi tersebut, ganti bagian akhir perintah kedua dengan ps atau logs --tail=50.

## Dokumentasi API

- [Swagger UI lokal](http://localhost:3011/api-docs/)
- Spesifikasi OpenAPI 3.0 dalam [YAML](http://localhost:3011/api-docs/openapi.yaml) dan [JSON](http://localhost:3011/api-docs/openapi.json).
- [Swagger UI online](https://tiketsarpras.hdnmetatech.com/api-docs/)
- Spesifikasi online dalam [YAML](https://tiketsarpras.hdnmetatech.com/api-docs/openapi.yaml) dan [JSON](https://tiketsarpras.hdnmetatech.com/api-docs/openapi.json).

Swagger memuat 10 operasi utama dan 4 operasi tambahan dari Bagian 5 laporan FR-10.1. Jalankan `POST /api/v1/auth/login` lewat **Try it out**, salin `data.token`, lalu tempel pada **Authorize** untuk mencoba route yang memerlukan sesi.

Kedua endpoint validasi berjalan di container `validation:3002` dan menggunakan header internal `x-service-token`. Swagger menampilkan `POST /api/v1/assignments` dan `POST /api/v1/notifications` sebagai kontrak rancangan. Pada aplikasi, `POST /api/v1/assignment-process` menjalankan kedua fungsi tersebut.

## Akun demo

| Email | Variabel kata sandi |
| --- | --- |
| admin@sarpras.local | SARPRAS_COORDINATOR_PASSWORD |
| koordinator@sarpras.local | SARPRAS_REGULAR_PASSWORD |
| rizky@sarpras.local | SARPRAS_TECHNICIAN_PASSWORD |
| dedi@sarpras.local | SARPRAS_DEDI_PASSWORD |
| andi@sarpras.local | SARPRAS_ANDI_PASSWORD |
| fajar@sarpras.local | SARPRAS_FAJAR_PASSWORD |

Semua akun demo menggunakan kata sandi `password`.

Admin dapat mengonfirmasi penugasan yang melebihi kapasitas. Teknisi melihat dan menandai notifikasi miliknya. Akun dan data awal disediakan untuk demo lokal. Sesi login disimpan dalam memori API dan berakhir ketika kontainer API dimulai ulang.

Untuk contoh penugasan, buka LP-2025-0148 dan pilih Rizky. Untuk memicu konfirmasi kapasitas, buka LP-2025-0146 dan pilih Dedi. Gunakan layar Kapasitas Teknisi untuk melihat perubahan beban aktif.

## Pengujian

Jalankan tes integrasi di instalasi demo dengan data awal. Tes memakai laporan sementara, memasang trigger yang hanya berlaku untuk laporan uji, lalu membersihkan data dan trigger tersebut.

    node tests/integration.mjs

Runner menggunakan konfigurasi Colima instalasi ini secara default. Variabel SARPRAS_TEST_URL, SARPRAS_DOCKER_CONTEXT, SARPRAS_COMPOSE_BIN, dan DOCKER_CONFIG dapat dipakai untuk instalasi uji lain.

## Struktur proyek

- `backend` berisi API utama, autentikasi, entity service, task service, repository, dan notifikasi.
- `validation` berisi runtime validasi workload dan conflict.
- `frontend` berisi aplikasi React yang dibundle ke dalam image API.
- `database/schema.sql` berisi schema dan data demo MySQL.
- `tests/integration.mjs` berisi skenario pengujian API dan transaction.
