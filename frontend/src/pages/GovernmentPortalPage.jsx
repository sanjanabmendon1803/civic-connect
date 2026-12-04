import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Building2,
  CheckCircle2,
  Download,
  Lock,
  LogOut,
  RefreshCw,
  Shield,
  Users,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../supabase';
import {
  COMPLAINT_STATUSES,
  PRIORITY_LEVELS,
  getCategoryLabel,
  getPriorityBadgeClass,
  getPriorityLabel,
  getStatusBadgeClass,
  getStatusLabel,
} from '../i18n/translations';
import { ComplaintDetailModal } from '../components/ComplaintDetailModal';

function csvEscape(value) {
  const str = String(value ?? '');
  return `"${str.replaceAll('"', '""')}"`;
}

export function GovernmentPortalPage({ t, onNavigate }) {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(() => Boolean(isSupabaseConfigured && supabase));
  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authMessage, setAuthMessage] = useState('');

  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [migrationMissing, setMigrationMissing] = useState(false);

  const [activeTab, setActiveTab] = useState('complaints');
  const [departments, setDepartments] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [officers, setOfficers] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [selectedComplaint, setSelectedComplaint] = useState(null);

  // Admin Officer Management Form
  const [officerForm, setOfficerForm] = useState({
    email: '',
    fullName: '',
    role: 'officer',
    departmentId: '',
    isActive: true,
  });
  const [officerBusy, setOfficerBusy] = useState(false);
  const [officerMsg, setOfficerMsg] = useState('');
  const [officerErr, setOfficerErr] = useState('');

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      return undefined;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data?.session || null);
      setAuthLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession || null);
    });

    return () => {
      sub?.subscription?.unsubscribe();
    };
  }, []);

  const loadDashboardData = useCallback(async () => {
    if (!supabase || !session?.user) return;

    setProfileLoading(true);
    setDataError('');
    setMigrationMissing(false);

    try {
      const { data: prof, error: profErr } = await supabase.rpc('get_my_gov_profile');
      if (profErr) {
        if (profErr.code === 'PGRST202') {
          setMigrationMissing(true);
          setProfile(null);
          return;
        }
        throw profErr;
      }

      if (!prof || !prof.is_active) {
        setProfile(null);
        return;
      }

      setProfile(prof);
      setDataLoading(true);

      const [{ data: depts, error: deptErr }, { data: compRows, error: compErr }, { data: statData }] =
        await Promise.all([
          supabase.from('departments').select('id, name, code').order('name'),
          supabase
            .from('complaints')
            .select('*, departments!complaints_department_id_fkey(name)')
            .order('created_at', { ascending: false }),
          supabase.rpc('get_gov_analytics'),
        ]);

      if (deptErr) throw deptErr;
      if (compErr) throw compErr;

      setDepartments(depts || []);
      setComplaints(compRows || []);
      setAnalytics(statData || null);

      if (prof.role === 'admin') {
        const { data: offRows } = await supabase
          .from('government_profiles')
          .select('*, departments(name)')
          .order('created_at', { ascending: false });
        setOfficers(offRows || []);
      }
    } catch (err) {
      setDataError(err.message || 'Unable to load government dashboard.');
    } finally {
      setProfileLoading(false);
      setDataLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (!session?.user) return undefined;
    const timer = setTimeout(() => {
      loadDashboardData();
    }, 0);
    return () => clearTimeout(timer);
  }, [session, loadDashboardData]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    if (!supabase) {
      setAuthError(t.citizen.errors.noSupabase);
      return;
    }

    setAuthError('');
    setAuthMessage('');
    setAuthBusy(true);
    try {
      if (authMode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        setAuthMessage(t.gov.registerSuccess);
      }
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setProfile(null);
  };

  const handleSaveOfficer = async (e) => {
    e.preventDefault();
    setOfficerErr('');
    setOfficerMsg('');
    setOfficerBusy(true);
    try {
      const { error } = await supabase.rpc('admin_upsert_officer', {
        p_email: officerForm.email.trim(),
        p_full_name: officerForm.fullName.trim(),
        p_role: officerForm.role,
        p_department_id:
          officerForm.role === 'officer' ? officerForm.departmentId || null : officerForm.departmentId || null,
        p_is_active: officerForm.isActive,
      });
      if (error) throw error;
      setOfficerMsg('Official profile saved successfully.');
      setOfficerForm({
        email: '',
        fullName: '',
        role: 'officer',
        departmentId: '',
        isActive: true,
      });
      await loadDashboardData();
    } catch (err) {
      setOfficerErr(err.message);
    } finally {
      setOfficerBusy(false);
    }
  };

  const filteredComplaints = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return complaints.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (deptFilter !== 'ALL' && c.department_id !== deptFilter) return false;
      if (priorityFilter !== 'ALL' && c.priority !== priorityFilter) return false;
      if (q) {
        const hay = `${c.complaint_id} ${c.category} ${c.description} ${c.address || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [complaints, searchTerm, statusFilter, deptFilter, priorityFilter]);

  const handleExportCsv = () => {
    const headers = [
      'Complaint ID',
      'Category',
      'Department',
      'Status',
      'Priority',
      'Submitted At',
      'Deadline',
      'Address',
      'Description',
    ];
    const lines = [
      headers.map(csvEscape).join(','),
      ...filteredComplaints.map((c) =>
        [
          c.complaint_id,
          c.category,
          c.departments?.name || 'Unassigned',
          c.status,
          c.priority,
          c.created_at,
          c.resolution_deadline || '',
          c.address || '',
          c.description,
        ]
          .map(csvEscape)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `civic-connect-complaints-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (authLoading || profileLoading) {
    return (
      <section className="page-wrap">
        <div className="container" style={{ textAlign: 'center', padding: '60px 20px' }}>
          <div className="spinner dark" style={{ margin: '0 auto 12px', width: 28, height: 28 }} />
          <p className="muted-text">Verifying government session...</p>
        </div>
      </section>
    );
  }

  if (!session) {
    return (
      <section className="page-wrap">
        <div className="container">
          <div style={{ maxWidth: 480, margin: '0 auto 16px' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onNavigate('home')}
            >
              <ArrowLeft size={15} />
              {t.citizen.backHome}
            </button>
          </div>

          <div className="form-card" style={{ maxWidth: 480 }}>
            <div className="eyebrow">
              <Lock size={13} />
              <span>{t.gov.eyebrow}</span>
            </div>
            <h1 style={{ margin: '0 0 6px' }}>{t.gov.title}</h1>
            <p className="muted-text" style={{ marginBottom: 18 }}>
              {t.gov.subtitle}
            </p>

            <div className="tabs">
              <button
                type="button"
                className={`tab-btn ${authMode === 'signin' ? 'active' : ''}`}
                onClick={() => {
                  setAuthMode('signin');
                  setAuthError('');
                  setAuthMessage('');
                }}
              >
                {t.gov.signInTab}
              </button>
              <button
                type="button"
                className={`tab-btn ${authMode === 'register' ? 'active' : ''}`}
                onClick={() => {
                  setAuthMode('register');
                  setAuthError('');
                  setAuthMessage('');
                }}
              >
                {t.gov.registerTab}
              </button>
            </div>

            {authMode === 'register' && (
              <div className="alert alert-info" style={{ marginBottom: 14 }}>
                <Shield size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{t.gov.registerNote}</span>
              </div>
            )}

            {authError && (
              <div className="alert alert-error" style={{ marginBottom: 14 }}>
                <AlertCircle size={18} />
                <span>{authError}</span>
              </div>
            )}

            {authMessage && (
              <div className="alert alert-success" style={{ marginBottom: 14 }}>
                <CheckCircle2 size={18} />
                <span>{authMessage}</span>
              </div>
            )}

            <form className="form-grid" onSubmit={handleAuthSubmit}>
              <div className="field">
                <label htmlFor="gov-email">{t.gov.emailLabel}</label>
                <input
                  id="gov-email"
                  type="email"
                  required
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="official@civicconnect.gov.in"
                />
              </div>

              <div className="field">
                <label htmlFor="gov-password">{t.gov.passwordLabel}</label>
                <input
                  id="gov-password"
                  type="password"
                  required
                  minLength={6}
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>

              <button type="submit" className="btn btn-secondary full-width" disabled={authBusy}>
                {authBusy && <span className="spinner" />}
                {authMode === 'signin'
                  ? authBusy
                    ? t.gov.signingIn
                    : t.gov.signInBtn
                  : t.gov.registerBtn}
              </button>
            </form>
          </div>
        </div>
      </section>
    );
  }

  if (migrationMissing) {
    return (
      <section className="page-wrap">
        <div className="container">
          <div className="form-card" style={{ maxWidth: 660 }}>
            <div className="alert alert-warning" style={{ marginBottom: 16 }}>
              <AlertCircle size={20} />
              <div>
                <strong>Database migration 002 required</strong>
                <p style={{ margin: '6px 0 0' }}>
                  Run <code>backend/supabase/migrations/002_complete_civic_connect.sql</code> in your
                  Supabase SQL Editor to enable Government Portal roles, RLS policies, and analytics.
                </p>
              </div>
            </div>
            <button type="button" className="btn btn-outline" onClick={handleSignOut}>
              <LogOut size={16} />
              {t.gov.signOut}
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!profile) {
    return (
      <section className="page-wrap">
        <div className="container">
          <div className="form-card" style={{ maxWidth: 600 }}>
            <div className="alert alert-error" style={{ marginBottom: 16 }}>
              <Lock size={20} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>{t.gov.unauthorizedTitle}</strong>
                <p style={{ margin: '6px 0 0' }}>{t.gov.unauthorizedDesc}</p>
                <p className="helper-text" style={{ margin: '8px 0 0' }}>
                  Signed in as: <strong>{session.user.email}</strong> (UID: <code>{session.user.id}</code>)
                </p>
              </div>
            </div>
            <button type="button" className="btn btn-outline" onClick={handleSignOut}>
              <LogOut size={16} />
              {t.gov.signOut}
            </button>
          </div>
        </div>
      </section>
    );
  }

  const isAdmin = profile.role === 'admin';
  const summary = analytics?.summary || {};

  return (
    <section className="page-wrap">
      <div className="container">
        <div className="gov-header">
          <div>
            <div className="eyebrow">
              <Building2 size={13} />
              <span>
                {isAdmin ? t.gov.roleAdmin : `${t.gov.roleOfficer} — ${profile.department_name || ''}`}
              </span>
            </div>
            <h1 style={{ margin: '0 0 4px' }}>{t.gov.title}</h1>
            <p className="muted-text" style={{ margin: 0 }}>
              {profile.full_name} ({profile.email})
            </p>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={loadDashboardData}
              disabled={dataLoading}
            >
              <RefreshCw size={15} />
              {t.gov.filters.refresh}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleSignOut}>
              <LogOut size={15} />
              {t.gov.signOut}
            </button>
          </div>
        </div>

        {dataError && (
          <div className="alert alert-error" style={{ marginBottom: 16 }}>
            <AlertCircle size={18} />
            <span>{dataError}</span>
          </div>
        )}

        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-label">{t.stats.total}</div>
            <div className="stat-value teal">{summary.total ?? complaints.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">{t.stats.inProgress}</div>
            <div className="stat-value amber">{summary.in_progress ?? 0}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">{t.stats.resolved}</div>
            <div className="stat-value green">{summary.resolved ?? 0}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Overdue SLA</div>
            <div className="stat-value red">{summary.overdue ?? 0}</div>
          </div>
        </div>

        <div className="tabs">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'complaints' ? 'active' : ''}`}
            onClick={() => setActiveTab('complaints')}
          >
            {t.gov.tabs.complaints} ({filteredComplaints.length})
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'analytics' ? 'active' : ''}`}
            onClick={() => setActiveTab('analytics')}
          >
            <BarChart3 size={15} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            {t.gov.tabs.analytics}
          </button>
          {isAdmin && (
            <button
              type="button"
              className={`tab-btn ${activeTab === 'officers' ? 'active' : ''}`}
              onClick={() => setActiveTab('officers')}
            >
              <Users size={15} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              {t.gov.tabs.officers}
            </button>
          )}
        </div>

        {activeTab === 'complaints' && (
          <>
            <div className="card" style={{ marginBottom: 18 }}>
              <div className="map-filters" style={{ marginBottom: 0 }}>
                <div className="field">
                  <input
                    className="input"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={t.gov.filters.search}
                  />
                </div>

                <div className="field">
                  <select
                    className="select"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="ALL">{t.gov.filters.allStatuses}</option>
                    {COMPLAINT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {getStatusLabel(t, st)}
                      </option>
                    ))}
                  </select>
                </div>

                {isAdmin && (
                  <div className="field">
                    <select
                      className="select"
                      value={deptFilter}
                      onChange={(e) => setDeptFilter(e.target.value)}
                    >
                      <option value="ALL">{t.gov.filters.allDepartments}</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="field">
                  <select
                    className="select"
                    value={priorityFilter}
                    onChange={(e) => setPriorityFilter(e.target.value)}
                  >
                    <option value="ALL">{t.gov.filters.allPriorities}</option>
                    {PRIORITY_LEVELS.map((p) => (
                      <option key={p} value={p}>
                        {getPriorityLabel(t, p)}
                      </option>
                    ))}
                  </select>
                </div>

                <button type="button" className="btn btn-outline" onClick={handleExportCsv}>
                  <Download size={16} />
                  {t.gov.filters.exportCsv}
                </button>
              </div>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t.gov.table.id}</th>
                    <th>{t.gov.table.category}</th>
                    <th>{t.gov.table.department}</th>
                    <th>{t.gov.table.status}</th>
                    <th>{t.gov.table.priority}</th>
                    <th>{t.gov.table.submitted}</th>
                    <th>{t.gov.table.deadline}</th>
                    <th>{t.gov.table.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredComplaints.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 28 }}>
                        <span className="muted-text">{t.gov.table.empty}</span>
                      </td>
                    </tr>
                  ) : (
                    filteredComplaints.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <strong style={{ fontFamily: 'monospace' }}>{c.complaint_id}</strong>
                          <div className="helper-text" style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {c.description}
                          </div>
                        </td>
                        <td>{getCategoryLabel(t, c.category)}</td>
                        <td>{c.departments?.name || '—'}</td>
                        <td>
                          <span className={getStatusBadgeClass(c.status)}>
                            {getStatusLabel(t, c.status)}
                          </span>
                        </td>
                        <td>
                          <span className={getPriorityBadgeClass(c.priority)}>
                            {getPriorityLabel(t, c.priority)}
                          </span>
                        </td>
                        <td>{new Date(c.created_at).toLocaleDateString()}</td>
                        <td>
                          {c.resolution_deadline
                            ? new Date(c.resolution_deadline).toLocaleDateString()
                            : '—'}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => setSelectedComplaint(c)}
                          >
                            {t.gov.table.manage}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {activeTab === 'analytics' && (
          <div className="cards-2">
            <div className="card">
              <h3>Resolution &amp; Feedback Metrics</h3>
              <div style={{ display: 'grid', gap: 10 }}>
                <div>
                  <span className="helper-text">Submitted / Under Verification / Verified / Assigned: </span>
                  <strong>
                    {(summary.submitted ?? 0) +
                      (summary.under_verification ?? 0) +
                      (summary.verified ?? 0) +
                      (summary.assigned ?? 0)}
                  </strong>
                </div>
                <div>
                  <span className="helper-text">Rejected Complaints: </span>
                  <strong>{summary.rejected ?? 0}</strong>
                </div>
                <div>
                  <span className="helper-text">Average Resolution Time: </span>
                  <strong>
                    {summary.avg_resolution_hours != null
                      ? `${summary.avg_resolution_hours} hrs`
                      : 'N/A'}
                  </strong>
                </div>
                <div>
                  <span className="helper-text">Average Citizen Star Rating: </span>
                  <strong>
                    {analytics?.feedback?.avg_rating != null
                      ? `${analytics.feedback.avg_rating} / 5 (${analytics.feedback.feedback_count} reviews)`
                      : 'No feedback yet'}
                  </strong>
                </div>
              </div>
            </div>

            <div className="card">
              <h3>Department Workload Breakdown</h3>
              {Array.isArray(analytics?.by_department) && analytics.by_department.length > 0 ? (
                <div style={{ display: 'grid', gap: 10 }}>
                  {analytics.by_department.map((row) => (
                    <div
                      key={row.department}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        borderBottom: '1px solid var(--border)',
                        paddingBottom: 8,
                      }}
                    >
                      <strong>{row.department}</strong>
                      <span className="helper-text">
                        Total: <strong>{row.total}</strong> • Open: <strong>{row.open}</strong> •
                        Resolved: <strong>{row.resolved}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="helper-text">No department data available yet.</p>
              )}
            </div>
          </div>
        )}

        {activeTab === 'officers' && isAdmin && (
          <div className="cards-2">
            <form className="card form-grid" onSubmit={handleSaveOfficer}>
              <h3 style={{ margin: 0 }}>{t.gov.officers.addTitle}</h3>
              {officerErr && (
                <div className="alert alert-error">
                  <AlertCircle size={18} />
                  <span>{officerErr}</span>
                </div>
              )}
              {officerMsg && (
                <div className="alert alert-success">
                  <CheckCircle2 size={18} />
                  <span>{officerMsg}</span>
                </div>
              )}

              <div className="field">
                <label>{t.gov.officers.email}</label>
                <input
                  type="email"
                  required
                  className="input"
                  value={officerForm.email}
                  onChange={(e) =>
                    setOfficerForm((f) => ({ ...f, email: e.target.value }))
                  }
                  placeholder="officer@civicconnect.gov.in"
                />
              </div>

              <div className="field">
                <label>{t.gov.officers.fullName}</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  className="input"
                  value={officerForm.fullName}
                  onChange={(e) =>
                    setOfficerForm((f) => ({ ...f, fullName: e.target.value }))
                  }
                  placeholder="Official full name"
                />
              </div>

              <div className="field">
                <label>{t.gov.officers.role}</label>
                <select
                  className="select"
                  value={officerForm.role}
                  onChange={(e) =>
                    setOfficerForm((f) => ({ ...f, role: e.target.value }))
                  }
                >
                  <option value="officer">{t.gov.roleOfficer}</option>
                  <option value="admin">{t.gov.roleAdmin}</option>
                </select>
              </div>

              <div className="field">
                <label>{t.gov.officers.department}</label>
                <select
                  className="select"
                  required={officerForm.role === 'officer'}
                  value={officerForm.departmentId}
                  onChange={(e) =>
                    setOfficerForm((f) => ({ ...f, departmentId: e.target.value }))
                  }
                >
                  <option value="">Select department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={officerForm.isActive}
                  onChange={(e) =>
                    setOfficerForm((f) => ({ ...f, isActive: e.target.checked }))
                  }
                />
                <span>{t.gov.officers.active}</span>
              </label>

              <button type="submit" className="btn btn-primary" disabled={officerBusy}>
                {officerBusy && <span className="spinner" />}
                {t.gov.officers.saveBtn}
              </button>
            </form>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>{t.gov.officers.listTitle}</h3>
              <div style={{ display: 'grid', gap: 10 }}>
                {officers.map((off) => (
                  <div
                    key={off.id}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      padding: 12,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <strong>{off.full_name}</strong>
                      <div className="helper-text">{off.email}</div>
                      <div className="helper-text">
                        {off.role === 'admin' ? t.gov.roleAdmin : t.gov.roleOfficer}
                        {off.departments?.name ? ` • ${off.departments.name}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <span
                        className={`badge ${
                          off.is_active ? 'badge-resolved' : 'badge-rejected'
                        }`}
                      >
                        {off.is_active ? 'Active' : 'Inactive'}
                      </span>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() =>
                          setOfficerForm({
                            email: off.email,
                            fullName: off.full_name,
                            role: off.role,
                            departmentId: off.department_id || '',
                            isActive: off.is_active,
                          })
                        }
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {selectedComplaint && (
          <ComplaintDetailModal
            t={t}
            complaint={selectedComplaint}
            profile={profile}
            departments={departments}
            onClose={() => setSelectedComplaint(null)}
            onUpdated={async () => {
              await loadDashboardData();
              setSelectedComplaint(null);
            }}
          />
        )}
      </div>
    </section>
  );
}
