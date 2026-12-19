const ref = name => ({ $ref: '#/components/schemas/' + name });
const string = { type: 'string' };
const integer = { type: 'integer', minimum: 1 };
const count = { type: 'integer', minimum: 0 };
const boolean = { type: 'boolean' };
const date = { type: 'string', format: 'date' };
const timestamp = { type: 'string', format: 'date-time' };
const values = (...items) => ({ type: 'string', enum: items });
const nullable = schema => ({ ...schema, nullable: true });
const array = items => ({ type: 'array', items });
const object = properties => ({ type: 'object', required: Object.keys(properties), properties });

const bearer = [{ bearerAuth: [] }, { sessionCookie: [] }];
const serviceAuth = [{ serviceToken: [] }];
const validationServer = [{ url: 'http://validation:3002', description: 'Jaringan internal Docker Compose' }];
const designServer = [{ url: '/', description: 'Kontrak rancangan. Operasi HTTP ini belum tersedia.' }];

function jsonResponse(description, data = {}, examples) {
  return {
    description,
    content: {
      'application/json': {
        schema: object({ success: boolean, code: string, message: string, data }),
        ...(examples && { examples })
      }
    }
  };
}

const error = description => jsonResponse(description, { type: 'object', nullable: true });
const standardErrors = {
  400: error('Input tidak valid (INVALID_INPUT).'),
  401: error('Sesi belum aktif atau kedaluwarsa (UNAUTHENTICATED).'),
  403: error('Akses ditolak (FORBIDDEN).'),
  404: error('Data tidak ditemukan atau tidak dapat diakses (RESOURCE_NOT_FOUND).'),
  500: error('Permintaan gagal diproses (INTERNAL_ERROR).'),
  503: error('Layanan dependensi belum tersedia.')
};

const body = (name, examples) => ({
  required: true,
  content: { 'application/json': { schema: ref(name), ...(examples && { examples }) } }
});
const example = (summary, value) => ({ summary, value });
const query = (name, schema = string, description, required = false) => ({
  name, in: 'query', schema, required, ...(description && { description })
});
const pathId = name => ({ name, in: 'path', required: true, schema: integer });
const range = [
  query('from', date, 'Tanggal awal inklusif (YYYY-MM-DD).'),
  query('to', date, 'Tanggal akhir inklusif (YYYY-MM-DD).')
];
const reportId = pathId('reportId');
const technicianId = pathId('technicianId');
const notificationId = pathId('notificationId');

function operation({ tag, summary, description, parameters, requestBody, security = bearer, responses, errors = [] }) {
  return {
    tags: [tag], summary, ...(description && { description }), security,
    ...(parameters && { parameters }), ...(requestBody && { requestBody }),
    responses: {
      ...responses,
      ...Object.fromEntries(errors.map(status => [status, standardErrors[status]]))
    }
  };
}

const coreRequest = object({ reportId: integer, technicianId: integer });
const context = object({ capacity: integer, activeAssignments: count });
const validationExample = { default: example('Laporan 103 dan teknisi 26', { reportId: 103, technicianId: 26 }) };

const workloadData = {
  technicianId: 26, capacity: 5, activeAssignments: 6, projectedAssignments: 7,
  workloadPercent: 120, projectedWorkloadPercent: 140, requiresConfirmation: true
};
const failure = (code, message, data = null) => ({ success: false, code, message, data });
const assignmentConflict = jsonResponse('Periksa code untuk mengetahui tindakan berikutnya.', { type: 'object', nullable: true });
assignmentConflict.content['application/json'].examples = {
  confirmation: example('Perlu konfirmasi kapasitas', failure('WORKLOAD_CONFIRMATION_REQUIRED', 'Beban teknisi akan melebihi kapasitas.', workloadData)),
  conflict: example('Laporan sudah ditugaskan', failure('ASSIGNMENT_CONFLICT', 'Laporan sudah memiliki penugasan aktif.')),
  ineligible: example('Status laporan tidak memenuhi syarat', failure('REPORT_NOT_ELIGIBLE', 'Hanya laporan terverifikasi yang dapat ditugaskan.')),
  contextChanged: example('Beban berubah sebelum penyimpanan', failure('VALIDATION_CONTEXT_CHANGED', 'Beban atau kapasitas teknisi berubah. Muat ulang data lalu coba lagi.'))
};

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'Sistem Sarpras API',
    version: '1.0.0',
    description: 'Kontrak API FR-10.1 Menetapkan Teknisi dari Bagian 5 laporan, beserta endpoint pendukung aplikasi. Gunakan POST /api/v1/auth/login untuk memperoleh data.token, lalu masukkan token pada Authorize. Operasi internal memerlukan jaringan layanan.'
  },
  servers: [{ url: '/', description: 'Host tempat Swagger dibuka' }],
  tags: [
    { name: 'Autentikasi dan sistem' },
    { name: 'Laporan' },
    { name: 'Teknisi' },
    { name: 'Penugasan' },
    { name: 'Notifikasi' },
    { name: 'Validasi internal', description: 'Endpoint ini berjalan di container validation pada port internal 3002.' },
    { name: 'Kontrak rancangan', description: 'Dua operasi yang dirancang sebagai endpoint HTTP di laporan dan dijalankan sebagai fungsi service di aplikasi.' }
  ],
  paths: {
    '/api/v1/health': { get: operation({
      tag: 'Autentikasi dan sistem', summary: 'Periksa kesiapan API, MySQL, dan layanan validasi', security: [],
      responses: { 200: jsonResponse('Layanan siap.'), 503: jsonResponse('Layanan belum siap (NOT_READY).') }
    }) },
    '/api/v1/auth/login': { post: operation({
      tag: 'Autentikasi dan sistem', summary: 'Login dan ambil token sesi', security: [],
      requestBody: body('LoginRequest', { demo: example('Koordinator demo lokal', { email: 'admin@sarpras.local', password: 'password' }) }),
      responses: { 200: {
        ...jsonResponse('Login berhasil (AUTHENTICATED).', ref('LoginData')),
        headers: { 'Set-Cookie': { description: 'Cookie sesi sarpras_session untuk akses dari browser.', schema: string } }
      }, 429: error('Terlalu banyak percobaan login (RATE_LIMITED).') }, errors: [400, 401, 500]
    }) },
    '/api/v1/auth/logout': { post: operation({
      tag: 'Autentikasi dan sistem', summary: 'Akhiri sesi login',
      responses: { 200: jsonResponse('Sesi berakhir (LOGGED_OUT).') }, errors: [401, 403]
    }) },
    '/api/v1/me': { get: operation({
      tag: 'Autentikasi dan sistem', summary: 'Ambil identitas pengguna aktif',
      responses: { 200: jsonResponse('Sesi aktif.', ref('User')) }, errors: [401]
    }) },
    '/api/v1/dashboard/summary': { get: operation({
      tag: 'Autentikasi dan sistem', summary: 'Ringkasan dashboard koordinator',
      responses: { 200: jsonResponse('Agregat laporan.', ref('DashboardSummary')) }, errors: [401, 403, 500]
    }) },
    '/api/v1/reports': { get: operation({
      tag: 'Laporan', summary: 'Daftar dan filter laporan untuk koordinator',
      parameters: [
        query('search', string, 'Cari kode, kategori, lokasi, atau deskripsi.'),
        query('category'), query('location'), query('priority', values('low', 'medium', 'high')),
        query('assignmentStatus', values('assigned', 'unassigned')),
        ...range, query('page', { ...integer, default: 1 }),
        query('pageSize', { ...integer, default: 25 }, 'Jumlah per halaman, dibatasi hingga 100.')
      ],
      responses: { 200: jsonResponse('Laporan dengan pagination.', ref('ReportPage')) }, errors: [400, 401, 403, 500]
    }) },
    '/api/v1/reports/{reportId}': { get: operation({
      tag: 'Laporan', summary: 'Ambil detail satu laporan',
      description: 'Gunakan ID numerik dari report_id, misalnya 101 untuk LP-2025-0148. Teknisi hanya dapat membaca laporan yang sedang ditugaskan kepadanya.',
      parameters: [reportId], responses: { 200: jsonResponse('Detail laporan dan penugasan aktif.', ref('Report')) }, errors: [400, 401, 404, 500]
    }) },
    '/api/v1/technicians': { get: operation({
      tag: 'Teknisi', summary: 'Daftar teknisi dan beban aktif untuk koordinator',
      parameters: [query('search', string, 'Cari nama teknisi.'), query('skill', string, 'Filter keahlian teknisi.')],
      responses: { 200: jsonResponse('Daftar teknisi.', array(ref('Technician'))) }, errors: [401, 403, 500]
    }) },
    '/api/v1/technicians/{technicianId}/capacity': { get: operation({
      tag: 'Teknisi', summary: 'Ambil kapasitas maksimum teknisi untuk koordinator',
      parameters: [technicianId], responses: { 200: jsonResponse('Kapasitas teknisi.', ref('Capacity')) }, errors: [400, 401, 403, 404, 500]
    }) },
    '/api/v1/assignments': {
      get: operation({
        tag: 'Penugasan', summary: 'Ambil daftar penugasan untuk koordinator',
        parameters: [
          query('reportId', integer), query('technicianId', integer),
          query('status', values('active', 'in_progress', 'completed', 'cancelled'), 'Filter active mencakup active dan in_progress.')
        ],
        responses: { 200: jsonResponse('Daftar dan jumlah penugasan.', ref('AssignmentList')) }, errors: [400, 401, 403, 500]
      }),
      post: {
        'x-implementation-status': 'service-function', servers: designServer,
        ...operation({
        tag: 'Kontrak rancangan', summary: 'Simpan penugasan dengan konteks validasi (rancangan)',
        description: 'Kontrak Bagian 5 laporan. Penyimpanan berjalan dalam Assignment Service melalui POST /api/v1/assignment-process. HTTP POST /api/v1/assignments belum tersedia.',
        security: serviceAuth,
        requestBody: body('InternalAssignmentRequest', { normal: example('Konteks validasi terkini', { reportId: 101, technicianId: 25, workloadConfirmation: false, validationContext: { capacity: 5, activeAssignments: 3 } }) }),
        responses: { 201: jsonResponse('Penugasan tersimpan sesuai rancangan.', ref('AssignmentResult')), 409: assignmentConflict }
        })
      }
    },
    '/api/v1/assignments/history': { get: operation({
      tag: 'Penugasan', summary: 'Ambil riwayat audit penugasan untuk koordinator',
      parameters: [query('reportId', integer, 'ID numerik laporan.', true)],
      responses: { 200: jsonResponse('Daftar log terbaru.', array(ref('AssignmentAudit'))) }, errors: [400, 401, 403, 500]
    }) },
    '/api/v1/assignment-process': { post: operation({
      tag: 'Penugasan', summary: 'Tetapkan teknisi (FR-10.1)',
      description: 'Khusus koordinator. Jika menerima WORKLOAD_CONFIRMATION_REQUIRED, gunakan capacity dan activeAssignments dari data respons untuk permintaan konfirmasi. Override memerlukan izin tambahan. Respons 201 tetap berarti penugasan tersimpan jika notificationStatus bernilai FAILED dan notifikasi akan dicoba kembali.',
      requestBody: body('AssignmentProcessRequest', {
        normal: example('Penugasan normal', { reportId: 101, technicianId: 25 }),
        confirmed: example('Penugasan setelah konfirmasi beban', { reportId: 103, technicianId: 26, workloadConfirmation: true, confirmationContext: { capacity: 5, activeAssignments: 6 } })
      }),
      responses: {
        201: jsonResponse('Penugasan tersimpan (ASSIGNMENT_CREATED).', ref('AssignmentProcessResult')),
        409: assignmentConflict, 503: jsonResponse('Layanan validasi belum tersedia (VALIDATION_UNAVAILABLE).')
      }, errors: [400, 401, 403, 404, 500]
    }) },
    '/api/v1/assignment-validations/workload': { servers: validationServer, post: operation({
      tag: 'Validasi internal', summary: 'Hitung proyeksi beban teknisi',
      description: 'Dipanggil oleh API utama melalui jaringan Docker dengan token service.',
      security: serviceAuth,
      requestBody: body('ValidationRequest', validationExample),
      responses: { 200: jsonResponse('Kapasitas, beban aktif, proyeksi, dan kebutuhan konfirmasi.', ref('Workload')) }, errors: [400, 403, 404, 503]
    }) },
    '/api/v1/assignment-validations/conflict': { servers: validationServer, post: operation({
      tag: 'Validasi internal', summary: 'Periksa penugasan aktif pada laporan',
      description: 'Memeriksa penugasan aktif melalui jaringan Docker dengan token service.',
      security: serviceAuth,
      requestBody: body('ValidationRequest', validationExample),
      responses: { 200: jsonResponse('Hasil pemeriksaan konflik.', ref('Conflict')) }, errors: [400, 403, 503]
    }) },
    '/api/v1/notifications': {
      get: operation({
        tag: 'Notifikasi', summary: 'Daftar notifikasi',
        description: 'Menampilkan hingga 200 notifikasi terbaru. Koordinator dapat melihat semua notifikasi, sedangkan teknisi hanya dapat melihat notifikasi miliknya.',
        parameters: [query('type'), query('readStatus', values('read', 'unread')), ...range],
        responses: { 200: jsonResponse('Daftar notifikasi.', array(ref('Notification'))) }, errors: [401, 500]
      }),
      post: {
        'x-implementation-status': 'service-function', servers: designServer,
        ...operation({
        tag: 'Kontrak rancangan', summary: 'Buat notifikasi in-app (rancangan)',
        description: 'Kontrak Bagian 5 laporan. Pada aplikasi, Notification Service berjalan setelah penugasan disimpan. HTTP POST /api/v1/notifications belum tersedia.',
        security: serviceAuth, requestBody: body('InternalNotificationRequest', { default: example('Notifikasi teknisi', { recipientId: 25, message: 'Anda mendapat penugasan baru.', reportId: 101, type: 'GENERAL' }) }),
        responses: { 201: jsonResponse('Notifikasi tersimpan sesuai rancangan.', ref('Notification')) }, errors: [500]
        })
      }
    },
    '/api/v1/notifications/{notificationId}': { get: operation({
      tag: 'Notifikasi', summary: 'Ambil detail notifikasi yang dapat diakses akun',
      parameters: [notificationId], responses: { 200: jsonResponse('Detail notifikasi.', ref('Notification')) }, errors: [400, 401, 404, 500]
    }) },
    '/api/v1/notifications/{notificationId}/read': { patch: operation({
      tag: 'Notifikasi', summary: 'Tandai notifikasi milik akun sebagai dibaca',
      parameters: [notificationId], responses: { 200: jsonResponse('Notifikasi ditandai dibaca.') }, errors: [400, 401, 403, 404, 500]
    }) }
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', description: 'Token sesi yang dikembalikan oleh login pada data.token.' },
      sessionCookie: { type: 'apiKey', in: 'cookie', name: 'sarpras_session', description: 'Cookie sesi yang dikirim browser setelah login.' },
      serviceToken: { type: 'apiKey', in: 'header', name: 'x-service-token', description: 'Token antar-service di jaringan Docker.' }
    },
    schemas: {
      LoginRequest: object({ email: { ...string, format: 'email' }, password: { ...string, format: 'password' } }),
      LoginData: object({ user: ref('User'), token: { ...string, description: 'Token sesi bearer.' } }),
      User: object({ userId: integer, name: string, role: values('coordinator', 'technician'), canOverrideWorkload: boolean }),
      DashboardSummary: object({ total: count, assigned: count, awaiting: count, urgent: count }),
      Report: object({
        report_id: integer, report_code: { ...string, example: 'LP-2025-0148' }, reporter_id: integer, reporter_name: string,
        category: string, location: string, priority: values('low', 'medium', 'high'),
        status: values('new', 'verified', 'assigned', 'in_progress', 'resolved'), description: string,
        asset_code: nullable(string), asset_name: nullable(string), created_at: timestamp,
        assignment_id: nullable(integer), technician_id: nullable(integer), technician_name: nullable(string), assigned_at: nullable(timestamp)
      }),
      ReportPage: object({ rows: array(ref('Report')), total: count, page: integer, pageSize: integer }),
      Technician: object({ technicianId: integer, name: string, skills: string, capacity: integer, activeAssignments: count, workloadPercent: count }),
      Capacity: object({ technicianId: integer, capacity: integer }),
      Assignment: object({
        assignment_id: integer, report_id: integer, technician_id: integer,
        status: values('active', 'in_progress', 'completed', 'cancelled'), assigned_at: timestamp
      }),
      AssignmentList: object({ rows: array(ref('Assignment')), count }),
      AssignmentAudit: object({
        log_id: integer, report_id: integer, assignment_id: nullable(integer), actor_id: integer, actor_name: string,
        event: string, detail: { type: 'object', nullable: true }, created_at: timestamp
      }),
      AssignmentProcessRequest: {
        ...coreRequest,
        properties: {
          ...coreRequest.properties, workloadConfirmation: { ...boolean, default: false },
          confirmationContext: ref('ConfirmationContext')
        },
        description: 'confirmationContext wajib diisi jika workloadConfirmation bernilai true.'
      },
      AssignmentResult: object({ assignmentId: integer, reportId: integer, reportCode: string, technicianId: integer, status: values('active') }),
      AssignmentProcessResult: {
        allOf: [ref('AssignmentResult'), object({ notificationStatus: values('CREATED', 'FAILED') })]
      },
      ConfirmationContext: context,
      ValidationRequest: coreRequest,
      Workload: object({
        technicianId: integer, capacity: integer, activeAssignments: count, projectedAssignments: integer,
        workloadPercent: count, projectedWorkloadPercent: count, requiresConfirmation: boolean
      }),
      Conflict: object({ hasConflict: boolean, reason: nullable({ ...string, example: 'ACTIVE_ASSIGNMENT_EXISTS' }) }),
      InternalAssignmentRequest: {
        ...coreRequest,
        required: [...coreRequest.required, 'validationContext'],
        properties: { ...coreRequest.properties, workloadConfirmation: { ...boolean, default: false }, validationContext: ref('ConfirmationContext') }
      },
      InternalNotificationRequest: {
        type: 'object', required: ['recipientId', 'message'],
        properties: { recipientId: integer, message: { ...string, maxLength: 500 }, reportId: integer, type: { ...string, maxLength: 80 }, assignmentId: integer }
      },
      Notification: object({
        notification_id: integer, recipient_id: integer, recipient_name: string,
        report_id: nullable(integer), report_code: nullable(string), assignment_id: nullable(integer),
        type: { ...string, example: 'ASSIGNMENT_CREATED' }, message: string, created_at: timestamp, read_at: nullable(timestamp)
      })
    }
  }
};
