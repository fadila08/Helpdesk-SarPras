import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Bell, Building2, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Clock3, LayoutDashboard, LogOut, Search, ShieldAlert, Users, X, Wrench, ArrowRight, AlertCircle } from 'lucide-react';
import './styles.css';

const statuses = { new: 'Baru', verified: 'Belum ditugaskan', assigned: 'Ditugaskan', in_progress: 'Sedang diproses', resolved: 'Selesai' };
const priorities = { high: 'Tinggi', medium: 'Sedang', low: 'Rendah' };
const date = value => new Date(value).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

async function request(path, method = 'GET', payload) {
  const response = await fetch('/api/v1' + path, {
    method, headers: { 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined
  });
  const body = await response.json();
  return { ...body, status: response.status };
}

async function data(path) {
  const result = await request(path);
  if (!result.success) throw new Error(result.message);
  return result.data;
}

function Status({ value }) {
  return <span className={'badge ' + value}>{statuses[value] || value}</span>;
}

function Workload({ technician }) {
  const percent = technician.workloadPercent;
  return <div className={'workload ' + (percent >= 100 ? 'over' : '')}>
    <div className="workload-track"><span style={{ width: Math.min(percent, 100) + '%' }} /></div>
    <strong>{percent}%</strong><small>{technician.activeAssignments}/{technician.capacity}</small>
  </div>;
}

function Login({ onLogin }) {
  const [email, setEmail] = useState('admin@sarpras.local');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function login(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await request('/auth/login', 'POST', { email, password });
      if (!result.success) setError(result.message);
      else onLogin(result.data.user);
    } catch { setError('Tidak dapat terhubung ke server.'); }
    finally { setBusy(false); }
  }
  return <div className="login-page">
    <div className="login-shell">
      <div className="login-side"><div className="brand"><div className="brand-icon"><Building2 size={23}/></div><div><strong>Sistem Sarpras</strong><small>Manajemen Sarana & Prasarana</small></div></div><div className="login-visual"><Wrench size={46}/><h2>Manajemen perbaikan<br/>fasilitas kampus</h2><p>Koordinasi perbaikan fasilitas dan infrastruktur kampus.</p></div><small>Departemen Sistem Informasi · ITS</small></div>
      <form className="login-form" onSubmit={login}><h1>Masuk ke Sarpras</h1><p>Gunakan akun koordinator atau teknisi.</p><label htmlFor="email">Email</label><input id="email" type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username" required /><label htmlFor="password">Kata sandi</label><input id="password" type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" required />
        {error && <div className="message error" role="alert">{error}</div>}<button className="primary" disabled={busy}>{busy ? 'Sedang masuk...' : 'Masuk'}</button>
      </form>
    </div>
  </div>;
}

function Modal({ title, subtitle, onClose, children, wide = false }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); return () => dialog.current?.close(); }, []);
  return <dialog ref={dialog} className={wide ? 'modal wide' : 'modal'} onCancel={event => { event.preventDefault(); onClose(); }} aria-labelledby="dialog-title">
    <div className="modal-head"><div><h2 id="dialog-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-btn" aria-label="Tutup" onClick={onClose}><X size={20}/></button></div>
    {children}
  </dialog>;
}

function AssignmentModal({ report, onClose, onFinished }) {
  const [technicians, setTechnicians] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState('');
  const [skill, setSkill] = useState('');
  const [warning, setWarning] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    data('/technicians').then(setTechnicians).catch(error => setError(error.message)).finally(() => setLoading(false));
  }, []);
  const selected = technicians.find(technician => technician.technicianId === selectedId);
  const skills = [...new Set(technicians.flatMap(technician => technician.skills.split(',').map(value => value.trim())))].sort();
  const visible = technicians.filter(technician => technician.name.toLowerCase().includes(search.toLowerCase()) && (!skill || technician.skills.split(',').map(value => value.trim()).includes(skill)));
  async function save(context) {
    if (busy || !selected) return;
    setBusy(true);
    setError('');
    try {
      const result = await request('/assignment-process', 'POST', {
        reportId: report.report_id, technicianId: selectedId, workloadConfirmation: Boolean(context),
        ...(context ? { confirmationContext: { capacity: context.capacity, activeAssignments: context.activeAssignments } } : {})
      });
      if (result.code === 'WORKLOAD_CONFIRMATION_REQUIRED') {
        setWarning(result.data);
      } else if (result.success) {
        onFinished({ success: true, message: result.message, technician: selected.name, notificationStatus: result.data.notificationStatus });
      } else if (result.status === 409 && result.code !== 'WORKLOAD_CONFIRMATION_REQUIRED') {
        onFinished({ success: false, message: result.message });
      } else {
        setError(result.message);
      }
    } catch { setError('Koneksi terputus. Muat ulang laporan sebelum mencoba kembali.'); }
    finally { setBusy(false); }
  }
  return <Modal title={warning ? 'Konfirmasi Penugasan' : 'Tugaskan Teknisi'} subtitle={warning ? 'Beban teknisi akan melebihi kapasitas.' : 'Pilih teknisi yang akan menangani laporan ' + report.report_code + '.'} wide={!warning} onClose={() => { if (!busy) onClose(); }}>
    {error && <div className="message error" role="alert">{error}</div>}
    {warning ? <>
      <div className="warning-box"><ShieldAlert size={25}/><div><strong>Apakah Anda tetap ingin menugaskan {selected?.name}?</strong><p>Workload saat ini {warning.workloadPercent}% ({warning.activeAssignments} dari kapasitas {warning.capacity}). Dengan penugasan baru menjadi {warning.projectedWorkloadPercent}% ({warning.projectedAssignments}/{warning.capacity}).</p></div></div>
      <p className="muted confirm-text">Sistem memvalidasi ulang kapasitas dan konflik sebelum menyimpan penugasan.</p>
      <div className="modal-actions"><button className="secondary" disabled={busy} onClick={() => setWarning(null)}>Ganti Teknisi</button><button className="primary" disabled={busy} onClick={() => save(warning)}>{busy ? 'Menyimpan...' : 'Tetap Tugaskan'}</button></div>
    </> : <>
      <div className="filter-row"><div className="search"><Search size={18}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Cari nama teknisi..." aria-label="Cari nama teknisi"/></div><select value={skill} onChange={event => setSkill(event.target.value)} aria-label="Keahlian"><option value="">Semua Keahlian</option>{skills.map(value => <option key={value}>{value}</option>)}</select></div>
      <div className="table-scroll"><table className="tech-table"><thead><tr><th>Nama teknisi</th><th>Keahlian</th><th>Workload</th><th>Status</th><th>Pilih</th></tr></thead><tbody>{visible.map(technician => <tr key={technician.technicianId} className={selectedId === technician.technicianId ? 'chosen' : ''} onClick={() => { setSelectedId(technician.technicianId); setWarning(null); }}>
        <td><strong>{technician.name}</strong></td><td>{technician.skills}</td><td><Workload technician={technician}/></td><td><span className={'badge ' + (technician.workloadPercent >= 100 ? 'overload' : 'available')}>{technician.workloadPercent >= 100 ? 'Kapasitas penuh' : 'Tersedia'}</span></td><td><input type="radio" name="technician" checked={selectedId === technician.technicianId} onChange={() => setSelectedId(technician.technicianId)} aria-label={'Pilih ' + technician.name}/></td>
      </tr>)}</tbody></table></div>
      {loading && <p className="muted">Memuat teknisi...</p>}{!loading && !visible.length && <p className="muted">Tidak ada teknisi yang cocok.</p>}
      <div className="selected-summary"><Users size={22}/>{selected ? <div><strong>Teknisi Terpilih</strong><span>{selected.name} · {selected.skills} · {selected.workloadPercent}% ({selected.activeAssignments}/{selected.capacity})</span></div> : <span>Pilih teknisi untuk melanjutkan.</span>}</div>
      <div className="modal-actions"><button className="secondary" disabled={busy} onClick={onClose}>Batalkan</button><button className="primary" disabled={busy || !selected} onClick={() => save(null)}>{busy ? 'Menyimpan...' : 'Simpan Penugasan'}</button></div>
    </>}
  </Modal>;
}

function ReportList({ onOpen, revision }) {
  const [result, setResult] = useState({ rows: [], total: 0, page: 1, pageSize: 10 });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      const query = new URLSearchParams({ search, assignmentStatus: status, priority, page, pageSize: 10 });
      data('/reports?' + query).then(value => { if (!cancelled) setResult(value); }).catch(error => { if (!cancelled) setError(error.message); });
    }, 150);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [search, status, priority, page, revision]);
  return <><div className="page-heading"><div><h1>Daftar Laporan</h1><p>Cari dan kelola laporan kendala sarana dan prasarana.</p></div></div>
    <div className="panel"><div className="filters"><div className="search"><Search size={18}/><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Cari laporan..." aria-label="Cari laporan"/></div><select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} aria-label="Status penugasan"><option value="">Semua status</option><option value="unassigned">Belum ditugaskan</option><option value="assigned">Ditugaskan</option></select><select value={priority} onChange={event => { setPriority(event.target.value); setPage(1); }} aria-label="Prioritas"><option value="">Semua prioritas</option>{Object.entries(priorities).map(([key,value]) => <option value={key} key={key}>{value}</option>)}</select></div>
      {error && <div className="message error">{error}</div>}
      <div className="table-scroll"><table><thead><tr><th>ID Laporan</th><th>Lokasi / Kategori</th><th>Prioritas</th><th>Status</th><th>Teknisi</th><th></th></tr></thead><tbody>{result.rows.map(report => <tr key={report.report_id}><td><strong>{report.report_code}</strong><small>{date(report.created_at)}</small></td><td>{report.location}<small>{report.category}</small></td><td><span className={'priority ' + report.priority}>{priorities[report.priority]}</span></td><td><Status value={report.status}/></td><td>{report.technician_name || '–'}</td><td><button className="text-btn" onClick={() => onOpen(report.report_id)}>Detail <ChevronRight size={17}/></button></td></tr>)}</tbody></table></div>
      {!result.rows.length && <p className="empty">Belum ada laporan yang cocok.</p>}
      <div className="pagination"><span>{result.total} laporan</span><div><button className="icon-btn" disabled={page === 1} onClick={() => setPage(page - 1)} aria-label="Halaman sebelumnya"><ChevronLeft size={18}/></button><span>{page}</span><button className="icon-btn" disabled={page * result.pageSize >= result.total} onClick={() => setPage(page + 1)} aria-label="Halaman selanjutnya"><ChevronRight size={18}/></button></div></div>
    </div></>;
}

function ReportDetail({ reportId, onBack, onRefresh, user }) {
  const [report, setReport] = useState(null);
  const [history, setHistory] = useState(null);
  const [asset, setAsset] = useState(false);
  const [assign, setAssign] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setReport(null);
    setNotice(null);
    setError('');
    data('/reports/' + reportId).then(value => { if (live) setReport(value); }).catch(error => { if (live) setError(error.message); });
    return () => { live = false; };
  }, [reportId]);
  async function refresh() {
    try { setReport(await data('/reports/' + reportId)); }
    catch (error) { setError(error.message); }
  }
  async function showHistory() {
    try { setHistory(await data('/assignments/history?reportId=' + reportId)); }
    catch (error) { setError(error.message); }
  }
  if (!report) return <><button className="text-btn" onClick={onBack}><ChevronLeft size={17}/>Kembali</button><p className="empty">{error || 'Memuat laporan...'}</p></>;
  return <>
    <div className="breadcrumbs"><button onClick={onBack}>Daftar Laporan</button><ChevronRight size={15}/><span>Detail Laporan</span></div>
    <div className="page-heading"><div><h1>Detail Laporan: {report.report_code}</h1><p>Informasi lengkap laporan sarpras dan penanganannya.</p></div></div>
    {notice && <div className={'message ' + (notice.success ? 'success' : 'error')} role="status">{notice.success ? <CheckCircle2 size={20}/> : <AlertCircle size={20}/>}<div><strong>{notice.message}</strong>{notice.technician && <small>{notice.notificationStatus === 'CREATED' ? 'Notifikasi dibuat untuk ' + notice.technician + '.' : 'Notifikasi sedang menunggu percobaan ulang.'}</small>}</div></div>}
    {error && <div className="message error">{error}</div>}
    <div className="detail-grid"><section className="panel detail-card"><h2>Ringkasan Laporan</h2><dl><dt>ID Laporan</dt><dd>{report.report_code}</dd><dt>Pelapor</dt><dd>{report.reporter_name}</dd><dt>Kategori</dt><dd>{report.category}</dd><dt>Prioritas</dt><dd><span className={'priority ' + report.priority}>{priorities[report.priority]}</span></dd><dt>Status</dt><dd><Status value={report.status}/></dd></dl><div className="divider"/><h2>Deskripsi Kendala</h2><div className="description">{report.description}</div><dl><dt>Lokasi</dt><dd>{report.location}</dd><dt>Waktu laporan</dt><dd>{date(report.created_at)} WIB</dd></dl></section>
      <div className="side-panels"><section className="panel detail-card"><h2>Status Penugasan</h2><Status value={report.status}/>{report.technician_name ? <div className="technician-box"><span className="avatar"><Wrench size={17}/></span><div><strong>{report.technician_name}</strong><small>{date(report.assigned_at)} WIB</small></div></div> : <p className="muted">Belum ada teknisi yang ditugaskan.</p>}</section>
        <section className="panel detail-card"><h2>Tindakan</h2><div className="stack">{user.role === 'coordinator' && report.status === 'verified' && <button className="primary" onClick={() => setAssign(true)}>Tugaskan Teknisi</button>}<button className="secondary" onClick={() => setAsset(true)}>Lihat Aset Terkait</button>{user.role === 'coordinator' && <button className="secondary" onClick={showHistory}>Riwayat Penugasan</button>}<button className="secondary" onClick={refresh}>Muat Ulang Laporan</button></div></section>
      </div></div>
    {assign && <AssignmentModal report={report} onClose={() => setAssign(false)} onFinished={result => { setAssign(false); setNotice(result); refresh(); onRefresh(); }}/>}
    {history && <Modal title="Riwayat Penugasan" subtitle={report.report_code} onClose={() => setHistory(null)}>{history.length ? <div className="history">{history.map(entry => <div key={entry.log_id}><Clock3 size={18}/><div><strong>{entry.event === 'ASSIGNMENT_CREATED' ? 'Penugasan dibuat' : entry.event}</strong><small>{entry.actor_name} · {date(entry.created_at)} WIB</small></div></div>)}</div> : <p className="empty">Belum ada riwayat penugasan.</p>}<div className="modal-actions"><button className="secondary" onClick={() => setHistory(null)}>Tutup</button></div></Modal>}
    {asset && <Modal title="Aset Terkait" subtitle={report.report_code} onClose={() => setAsset(false)}><dl><dt>Kode aset</dt><dd>{report.asset_code || '–'}</dd><dt>Nama aset</dt><dd>{report.asset_name || '–'}</dd><dt>Lokasi</dt><dd>{report.location}</dd></dl><div className="modal-actions"><button className="secondary" onClick={() => setAsset(false)}>Tutup</button></div></Modal>}
  </>;
}

function Dashboard({ onOpen, onReports, revision }) {
  const [summary, setSummary] = useState(null);
  const [recent, setRecent] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { Promise.all([data('/dashboard/summary'), data('/reports?pageSize=5')]).then(([stats, reports]) => { setSummary(stats); setRecent(reports.rows); }).catch(error => setError(error.message)); }, [revision]);
  const cards = [['Total laporan','total',ClipboardList],['Belum ditugaskan','awaiting',Clock3],['Dalam penanganan','assigned',Wrench],['Prioritas tinggi','urgent',AlertCircle]];
  return <><div className="page-heading"><div><h1>Dashboard</h1><p>Ringkasan laporan dan penugasan teknisi.</p></div><button className="primary" onClick={onReports}>Daftar Laporan <ArrowRight size={17}/></button></div>{error && <div className="message error">{error}</div>}<div className="summary-cards">{cards.map(([label,key,Icon]) => <div className="panel stat-card" key={key}><span className="stat-icon"><Icon size={21}/></span><span>{label}</span><strong>{summary?.[key] ?? '–'}</strong></div>)}</div><div className="panel"><div className="panel-title"><h2>Laporan terbaru</h2></div><div className="table-scroll"><table><thead><tr><th>Nomor laporan</th><th>Lokasi</th><th>Status</th><th></th></tr></thead><tbody>{recent.map(report => <tr key={report.report_id}><td><strong>{report.report_code}</strong><small>{report.category}</small></td><td>{report.location}</td><td><Status value={report.status}/></td><td><button className="text-btn" onClick={() => onOpen(report.report_id)}>Detail <ChevronRight size={17}/></button></td></tr>)}</tbody></table></div></div></>;
}

function Capacity({ revision }) {
  const [technicians, setTechnicians] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { data('/technicians').then(setTechnicians).catch(error => setError(error.message)); }, [revision]);
  return <><div className="page-heading"><div><h1>Kapasitas Teknisi</h1><p>Jumlah penugasan aktif dan batas kapasitas setiap teknisi.</p></div></div>{error && <div className="message error">{error}</div>}<div className="panel"><div className="table-scroll"><table><thead><tr><th>Teknisi</th><th>Keahlian</th><th>Workload</th><th>Kapasitas maksimum</th></tr></thead><tbody>{technicians.map(technician => <tr key={technician.technicianId}><td><strong>{technician.name}</strong></td><td>{technician.skills}</td><td><Workload technician={technician}/></td><td>{technician.capacity}</td></tr>)}</tbody></table></div></div></>;
}

function Notifications({ user, onOpen, revision }) {
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const query = '/notifications' + (filter ? '?readStatus=' + filter : '');
  async function refresh() {
    try { setRows(await data(query)); } catch(error) { setError(error.message); }
  }
  useEffect(() => { refresh(); }, [filter, revision]);
  async function mark() {
    const result = await request('/notifications/' + selected.notification_id + '/read','PATCH');
    if (!result.success) setError(result.message);
    else { setSelected(await data('/notifications/' + selected.notification_id)); refresh(); }
  }
  return <><div className="page-heading"><div><h1>Daftar & Detail Notifikasi</h1><p>Notifikasi terkait penugasan laporan.</p></div><select value={filter} onChange={event => setFilter(event.target.value)} aria-label="Status baca"><option value="">Semua status baca</option><option value="unread">Belum dibaca</option><option value="read">Dibaca</option></select></div>{error && <div className="message error">{error}</div>}<div className="notification-grid"><section className="panel"><div className="panel-title"><h2>Daftar Notifikasi ({rows.length})</h2></div>{rows.map(row => <button className={'notification-row ' + (selected?.notification_id === row.notification_id ? 'chosen' : '')} key={row.notification_id} onClick={async () => { try { setSelected(await data('/notifications/' + row.notification_id)); } catch(error) { setError(error.message); } }}><span className={'dot ' + (!row.read_at ? 'unread' : '')}/><div><strong>Penugasan teknisi</strong><small>{row.report_code} · {date(row.created_at)}</small><small>{row.read_at ? 'Dibaca' : 'Belum dibaca'}</small></div></button>)}{!rows.length && <p className="empty">Belum ada notifikasi.</p>}</section><section className="panel detail-card"><h2>Detail Notifikasi</h2>{selected ? <><dl><dt>Jenis</dt><dd>Penugasan berhasil</dd><dt>Waktu</dt><dd>{date(selected.created_at)} WIB</dd><dt>Penerima</dt><dd>{selected.recipient_name}</dd><dt>Status baca</dt><dd>{selected.read_at ? 'Dibaca' : 'Belum dibaca'}</dd></dl><div className="description">{selected.message}</div><div className="stack"><button className="primary" onClick={() => onOpen(selected.report_id)}>Lihat Detail Laporan</button>{!selected.read_at && selected.recipient_id === user.userId && <button className="secondary" onClick={mark}>Tandai Dibaca</button>}</div></> : <p className="muted">Pilih notifikasi untuk melihat detailnya.</p>}</section></div></>;
}

function Workspace({ user, onLogout }) {
  const coordinator = user.role === 'coordinator';
  const [view, setView] = useState(coordinator ? 'dashboard' : 'notifications');
  const [reportId, setReportId] = useState(null);
  const [revision, setRevision] = useState(0);
  function openReport(id) { setReportId(id); setView('detail'); }
  function navigate(page) { setView(page); }
  function refresh() { setRevision(value => value + 1); }
  const nav = coordinator ? [['dashboard','Dashboard',LayoutDashboard],['reports','Daftar Laporan',ClipboardList],['capacity','Kapasitas Teknisi',Users],['notifications','Notifikasi',Bell]] : [['notifications','Notifikasi',Bell]];
  return <div className="app-shell"><aside className="sidebar"><div className="brand"><div className="brand-icon"><Building2 size={22}/></div><div><strong>Sistem Sarpras</strong><small>Manajemen Sarana & Prasarana</small></div></div><nav aria-label="Navigasi utama">{nav.map(([key,label,Icon]) => <button key={key} aria-label={label} className={view === key || (key === 'reports' && view === 'detail') ? 'nav-active' : ''} onClick={() => navigate(key)}><Icon size={19}/><span>{label}</span></button>)}</nav><button className="nav-logout" aria-label="Keluar" onClick={onLogout}><LogOut size={19}/><span>Keluar</span></button></aside>
    <main><header><div className="header-title">Sistem Manajemen Sarana dan Prasarana</div><div className="account"><button className="icon-btn" aria-label="Notifikasi" onClick={() => navigate('notifications')}><Bell size={20}/></button><span className="avatar">{user.name.split(' ').map(word => word[0]).slice(0,2).join('')}</span><div><strong>{user.name}</strong><small>{coordinator ? 'Admin / Koordinator' : 'Teknisi'}</small></div></div></header>
    <div className="content">{view === 'dashboard' && <Dashboard onOpen={openReport} onReports={() => navigate('reports')} revision={revision}/>}
      {view === 'reports' && <ReportList onOpen={openReport} revision={revision}/>}
      {view === 'detail' && <ReportDetail key={reportId} reportId={reportId} onBack={() => navigate(coordinator ? 'reports' : 'notifications')} onRefresh={refresh} user={user}/>}
      {view === 'capacity' && <Capacity revision={revision}/>}
      {view === 'notifications' && <Notifications user={user} onOpen={openReport} revision={revision}/>}
    </div></main>
  </div>;
}

function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { request('/me').then(result => { if (result.success) setUser(result.data); }).catch(() => {}).finally(() => setReady(true)); }, []);
  async function logout() { await request('/auth/logout', 'POST'); setUser(null); }
  if (!ready) return <div className="empty">Memuat sistem...</div>;
  return user ? <Workspace user={user} onLogout={logout}/> : <Login onLogin={setUser}/>;
}

createRoot(document.getElementById('root')).render(<App/>);
