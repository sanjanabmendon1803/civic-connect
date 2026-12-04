import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  CopyCheck,
  MapPin,
  X,
} from 'lucide-react';
import { supabase } from '../supabase';
import {
  COMPLAINT_STATUSES,
  PRIORITY_LEVELS,
  getCategoryLabel,
  getPriorityBadgeClass,
  getPriorityLabel,
  getStatusBadgeClass,
  getStatusLabel,
} from '../i18n/translations';
import { LocationPickerMap } from './ComplaintMap';

const OFFICER_STATUSES = [
  'Under Verification',
  'Verified',
  'Assigned',
  'In Progress',
  'Resolved',
];

export function ComplaintDetailModal({
  t,
  complaint,
  profile,
  departments,
  onClose,
  onUpdated,
}) {
  const isAdmin = profile?.role === 'admin';

  const [history, setHistory] = useState([]);
  const [feedback, setFeedback] = useState(null);
  const [citizenPhotoUrl, setCitizenPhotoUrl] = useState('');
  const [resolutionPhotoUrl, setResolutionPhotoUrl] = useState('');
  const [duplicates, setDuplicates] = useState([]);
  const [dupChecked, setDupChecked] = useState(false);
  const [dupLoading, setDupLoading] = useState(false);

  // Admin form state
  const [adminStatus, setAdminStatus] = useState(complaint.status || 'Submitted');
  const [adminDeptId, setAdminDeptId] = useState(complaint.department_id || '');
  const [adminPriority, setAdminPriority] = useState(complaint.priority || 'Medium');
  const [adminDeadline, setAdminDeadline] = useState(
    complaint.resolution_deadline
      ? complaint.resolution_deadline.slice(0, 10)
      : ''
  );
  const [rejectionReason, setRejectionReason] = useState(
    complaint.rejection_reason || ''
  );
  const [duplicateOfId, setDuplicateOfId] = useState(
    complaint.duplicate_of_id || ''
  );
  const [adminNote, setAdminNote] = useState('');

  // Officer form state
  const [officerStatus, setOfficerStatus] = useState(
    OFFICER_STATUSES.includes(complaint.status) ? complaint.status : 'In Progress'
  );
  const [officerNote, setOfficerNote] = useState('');
  const [resFile, setResFile] = useState(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    let active = true;
    const loadDetails = async () => {
      if (!supabase || !complaint?.id) return;

      const [{ data: hist }, { data: fb }] = await Promise.all([
        supabase
          .from('complaint_status_history')
          .select('*')
          .eq('complaint_id', complaint.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('complaint_feedback')
          .select('*')
          .eq('complaint_id', complaint.id)
          .maybeSingle(),
      ]);

      if (!active) return;
      setHistory(hist || []);
      setFeedback(fb || null);

      if (complaint.image_path) {
        const { data: signed } = await supabase.storage
          .from('complaint-evidence')
          .createSignedUrl(complaint.image_path, 3600);
        if (active && signed?.signedUrl) {
          setCitizenPhotoUrl(signed.signedUrl);
        }
      }

      if (complaint.resolution_image_path) {
        const { data: pub } = supabase.storage
          .from('resolution-evidence')
          .getPublicUrl(complaint.resolution_image_path);
        if (active && pub?.publicUrl) {
          setResolutionPhotoUrl(pub.publicUrl);
        }
      }
    };

    loadDetails();
    return () => {
      active = false;
    };
  }, [complaint]);

  const handleScanDuplicates = async () => {
    setDupLoading(true);
    setError('');
    try {
      const { data, error: dupErr } = await supabase.rpc(
        'find_duplicate_complaints',
        { p_complaint_uuid: complaint.id }
      );
      if (dupErr) throw dupErr;
      setDuplicates(data || []);
      setDupChecked(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setDupLoading(false);
    }
  };

  const handleAdminSave = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (adminStatus === 'Rejected' && rejectionReason.trim().length < 3) {
      setError(t.gov.modal.rejectionLabel);
      return;
    }

    setSaving(true);
    try {
      const { error: rpcErr } = await supabase.rpc('admin_update_complaint', {
        p_complaint_uuid: complaint.id,
        p_status: adminStatus,
        p_department_id: adminDeptId || null,
        p_priority: adminPriority,
        p_resolution_deadline: adminDeadline
          ? new Date(`${adminDeadline}T18:00:00Z`).toISOString()
          : null,
        p_rejection_reason:
          adminStatus === 'Rejected' ? rejectionReason.trim() : null,
        p_duplicate_of_id: duplicateOfId || null,
        p_note: adminNote.trim() || null,
      });

      if (rpcErr) throw rpcErr;
      setSuccessMsg('Updated successfully.');
      if (onUpdated) await onUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleOfficerSave = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (officerStatus === 'Resolved' && officerNote.trim().length < 5) {
      setError('Please enter resolution details (at least 5 characters) before marking Resolved.');
      return;
    }

    setSaving(true);
    try {
      let resPath = null;
      if (resFile) {
        const ext =
          resFile.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') ||
          'jpg';
        const uniqueName =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        resPath = `resolutions/${complaint.complaint_id}-${uniqueName}.${ext}`;

        const { error: upErr } = await supabase.storage
          .from('resolution-evidence')
          .upload(resPath, resFile, {
            contentType: resFile.type,
            upsert: false,
          });
        if (upErr) throw upErr;
      }

      const { error: rpcErr } = await supabase.rpc('officer_update_complaint', {
        p_complaint_uuid: complaint.id,
        p_status: officerStatus,
        p_note: officerNote.trim() || `Updated status to ${officerStatus}`,
        p_resolution_image_path: resPath,
      });

      if (rpcErr) throw rpcErr;
      setSuccessMsg('Complaint progress updated.');
      setOfficerNote('');
      setResFile(null);
      if (onUpdated) await onUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <div className="helper-text">{t.gov.modal.title}</div>
            <h2 style={{ margin: '2px 0 6px', fontFamily: 'monospace' }}>
              {complaint.complaint_id}
            </h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className={getStatusBadgeClass(complaint.status)}>
                {getStatusLabel(t, complaint.status)}
              </span>
              <span className={getPriorityBadgeClass(complaint.priority)}>
                {getPriorityLabel(t, complaint.priority)}
              </span>
              <span className="badge" style={{ background: '#f1f5f9', color: '#334155' }}>
                {getCategoryLabel(t, complaint.category)}
              </span>
            </div>
          </div>

          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            <X size={16} />
            {t.gov.modal.close}
          </button>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: 14 }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="alert alert-success" style={{ marginBottom: 14 }}>
            <CheckCircle2 size={18} />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="cards-2" style={{ marginBottom: 18 }}>
          <div style={{ display: 'grid', gap: 10 }}>
            <div>
              <div className="helper-text">{t.gov.modal.description}</div>
              <p style={{ margin: '4px 0 0' }}>{complaint.description}</p>
            </div>
            <div>
              <div className="helper-text">{t.gov.modal.address}</div>
              <strong>{complaint.address || '—'}</strong>
            </div>
            <div>
              <div className="helper-text">{t.gov.modal.coords}</div>
              <span className="helper-text" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <MapPin size={14} />
                {Number(complaint.latitude).toFixed(5)}, {Number(complaint.longitude).toFixed(5)}
              </span>
            </div>

            <div>
              <div className="helper-text" style={{ marginBottom: 6 }}>
                {t.gov.modal.citizenPhoto}
              </div>
              {citizenPhotoUrl ? (
                <img src={citizenPhotoUrl} alt={t.gov.modal.citizenPhoto} className="preview-img" />
              ) : (
                <span className="helper-text">{t.gov.modal.noPhoto}</span>
              )}
            </div>

            {resolutionPhotoUrl && (
              <div>
                <div className="helper-text" style={{ marginBottom: 6 }}>
                  {t.track.resolutionPhoto}
                </div>
                <img src={resolutionPhotoUrl} alt={t.track.resolutionPhoto} className="preview-img" />
              </div>
            )}
          </div>

          <div>
            <LocationPickerMap
              lat={Number(complaint.latitude)}
              lng={Number(complaint.longitude)}
              interactive={false}
            />
          </div>
        </div>

        {isAdmin && (
          <div className="card" style={{ marginBottom: 18, background: 'var(--bg)' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CopyCheck size={16} />
                {t.gov.modal.duplicatesTitle}
              </strong>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleScanDuplicates}
                disabled={dupLoading}
              >
                {dupLoading ? '...' : t.gov.modal.checkDuplicates}
              </button>
            </div>

            {dupChecked && duplicates.length === 0 && (
              <p className="helper-text" style={{ margin: 0 }}>
                {t.gov.modal.noDuplicates}
              </p>
            )}

            {duplicates.length > 0 && (
              <div style={{ display: 'grid', gap: 8 }}>
                {duplicates.map((dup) => (
                  <div
                    key={dup.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      flexWrap: 'wrap',
                      background: '#fff',
                      padding: 10,
                      borderRadius: 8,
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <strong>{dup.complaint_id}</strong> ({Math.round(dup.distance_meters)}m) —{' '}
                      <span className={getStatusBadgeClass(dup.status)}>
                        {getStatusLabel(t, dup.status)}
                      </span>
                      <div className="helper-text">{dup.description}</div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setDuplicateOfId(dup.id)}
                    >
                      {duplicateOfId === dup.id ? 'Selected' : `${t.gov.modal.markDuplicate} ${dup.complaint_id}`}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="cards-2" style={{ marginBottom: 18 }}>
          {isAdmin && (
            <form className="card form-grid" onSubmit={handleAdminSave}>
              <h3 style={{ margin: 0 }}>{t.gov.modal.adminControls}</h3>

              <div className="field">
                <label>{t.gov.modal.statusLabel}</label>
                <select
                  className="select"
                  value={adminStatus}
                  onChange={(e) => setAdminStatus(e.target.value)}
                >
                  {COMPLAINT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {getStatusLabel(t, st)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>{t.gov.modal.deptLabel}</label>
                <select
                  className="select"
                  value={adminDeptId}
                  onChange={(e) => setAdminDeptId(e.target.value)}
                >
                  <option value="">—</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>{t.gov.modal.priorityLabel}</label>
                <select
                  className="select"
                  value={adminPriority}
                  onChange={(e) => setAdminPriority(e.target.value)}
                >
                  {PRIORITY_LEVELS.map((p) => (
                    <option key={p} value={p}>
                      {getPriorityLabel(t, p)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>{t.gov.modal.deadlineLabel}</label>
                <input
                  type="date"
                  className="input"
                  value={adminDeadline}
                  onChange={(e) => setAdminDeadline(e.target.value)}
                />
              </div>

              {adminStatus === 'Rejected' && (
                <div className="field">
                  <label>{t.gov.modal.rejectionLabel}</label>
                  <textarea
                    className="textarea"
                    rows={2}
                    required
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                  />
                </div>
              )}

              <div className="field">
                <label>{t.gov.modal.noteLabel}</label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                />
              </div>

              <button type="submit" className="btn btn-secondary" disabled={saving}>
                {saving && <span className="spinner" />}
                {t.gov.modal.saveAdmin}
              </button>
            </form>
          )}

          <form
            className="card form-grid"
            onSubmit={handleOfficerSave}
            style={!isAdmin ? { gridColumn: '1 / -1' } : undefined}
          >
            <h3 style={{ margin: 0 }}>{t.gov.modal.officerControls}</h3>

            <div className="field">
              <label>{t.gov.modal.statusLabel}</label>
              <select
                className="select"
                value={officerStatus}
                onChange={(e) => setOfficerStatus(e.target.value)}
              >
                {OFFICER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {getStatusLabel(t, st)}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>{t.gov.modal.noteLabel}</label>
              <textarea
                className="textarea"
                rows={3}
                value={officerNote}
                onChange={(e) => setOfficerNote(e.target.value)}
                placeholder="Investigation findings or resolution summary..."
              />
            </div>

            <div className="field">
              <label>{t.gov.modal.resolutionPhotoLabel}</label>
              <label className="upload-box">
                <Camera size={18} color="#0b6e7d" />
                <span>{resFile ? resFile.name : 'Choose JPG/PNG/WEBP'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setResFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner" />}
              {t.gov.modal.saveOfficer}
            </button>
          </form>
        </div>

        <div className="cards-2">
          <div>
            <h3>{t.gov.modal.history}</h3>
            {history.length === 0 ? (
              <p className="helper-text">—</p>
            ) : (
              <div className="timeline">
                {history.map((h) => (
                  <div key={h.id} className="timeline-item">
                    <div className="timeline-meta">
                      <strong>{getStatusLabel(t, h.status)}</strong>
                      <span>{new Date(h.created_at).toLocaleString()}</span>
                    </div>
                    {h.note && <div>{h.note}</div>}
                    <div className="helper-text">
                      {h.updated_by_name} ({h.updated_by_role})
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3>{t.gov.modal.feedback}</h3>
            {feedback ? (
              <div className="alert alert-success">
                <div>
                  <strong>
                    {'★'.repeat(feedback.rating)}
                    {'☆'.repeat(5 - feedback.rating)} ({feedback.rating}/5)
                  </strong>
                  {feedback.comment && <p style={{ margin: '6px 0 0' }}>{feedback.comment}</p>}
                </div>
              </div>
            ) : (
              <p className="helper-text">No citizen feedback submitted yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
