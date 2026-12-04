import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Search,
  Star,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../supabase';
import {
  getCategoryLabel,
  getPriorityBadgeClass,
  getPriorityLabel,
  getStatusBadgeClass,
  getStatusLabel,
} from '../i18n/translations';

const STEP_ORDER = [
  'Submitted',
  'Under Verification',
  'Verified',
  'Assigned',
  'In Progress',
  'Resolved',
];

export function TrackComplaintPage({ t, initialComplaintId = '', onNavigate }) {
  const [complaintIdInput, setComplaintIdInput] = useState(initialComplaintId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tracked, setTracked] = useState(null);

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [feedbackError, setFeedbackError] = useState('');

  const lookupComplaint = async (idToFetch) => {
    const cleanId = (idToFetch || '').trim().toUpperCase();
    setError('');
    setFeedbackMsg('');
    setFeedbackError('');
    setTracked(null);

    if (!cleanId) {
      setError(t.track.idRequired);
      return;
    }

    if (!isSupabaseConfigured || !supabase) {
      setError(t.citizen.errors.noSupabase);
      return;
    }

    setLoading(true);
    try {
      const { data: details, error: detailsErr } = await supabase.rpc(
        'track_complaint_details',
        { p_complaint_id: cleanId }
      );

      if (!detailsErr) {
        if (!details) {
          setError(t.track.notFound);
        } else {
          setTracked(details);
        }
        return;
      }

      // Fallback for starter schema (001) before migration 002 is applied
      if (detailsErr.code === 'PGRST202') {
        const { data: rows, error: legacyErr } = await supabase.rpc('track_complaint', {
          p_complaint_id: cleanId,
        });
        if (legacyErr) throw legacyErr;
        if (!rows || rows.length === 0) {
          setError(t.track.notFound);
          return;
        }
        const row = rows[0];
        setTracked({
          complaint_id: row.complaint_id,
          category: row.category,
          status: row.status,
          priority: 'Medium',
          department_name: row.department_name,
          created_at: row.created_at,
          history: [],
          feedback: null,
        });
        return;
      }

      throw detailsErr;
    } catch (err) {
      setError(err.message || t.track.notFound);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!initialComplaintId) return undefined;
    const timer = setTimeout(() => {
      lookupComplaint(initialComplaintId);
    }, 0);
    return () => clearTimeout(timer);
  }, [initialComplaintId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmitSearch = (e) => {
    e.preventDefault();
    lookupComplaint(complaintIdInput);
  };

  const handleFeedbackSubmit = async (e) => {
    e.preventDefault();
    if (!tracked || !supabase) return;
    setFeedbackMsg('');
    setFeedbackError('');
    setFeedbackBusy(true);

    try {
      const { error: fbErr } = await supabase.rpc('submit_feedback', {
        p_complaint_id: tracked.complaint_id,
        p_rating: Number(rating),
        p_comment: comment.trim() || null,
      });

      if (fbErr) throw fbErr;

      setFeedbackMsg(t.track.feedbackSuccess);
      setTracked((prev) => ({
        ...prev,
        feedback: {
          rating: Number(rating),
          comment: comment.trim() || null,
          created_at: new Date().toISOString(),
        },
      }));
      setComment('');
    } catch (err) {
      setFeedbackError(err.message || 'Unable to submit feedback.');
    } finally {
      setFeedbackBusy(false);
    }
  };

  const normalizedStatus = tracked?.status === 'Closed' ? 'Resolved' : tracked?.status;
  const activeStepIndex = STEP_ORDER.indexOf(normalizedStatus);
  const isResolved = normalizedStatus === 'Resolved';
  const resolutionImageUrl =
    tracked?.resolution_image_path && supabase
      ? supabase.storage.from('resolution-evidence').getPublicUrl(tracked.resolution_image_path).data
          ?.publicUrl
      : null;

  return (
    <section className="page-wrap">
      <div className="container">
        <div style={{ maxWidth: 820, margin: '0 auto 16px' }}>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => onNavigate('home')}
          >
            <ArrowLeft size={15} />
            {t.citizen.backHome}
          </button>
        </div>

        <div className="form-card" style={{ maxWidth: 820 }}>
          <div className="eyebrow">{t.track.eyebrow}</div>
          <h1 style={{ margin: '0 0 8px' }}>{t.track.title}</h1>
          <p className="muted-text" style={{ marginBottom: 20 }}>
            {t.track.subtitle}
          </p>

          <form
            onSubmit={handleSubmitSearch}
            style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}
          >
            <input
              aria-label={t.track.inputLabel}
              className="input"
              style={{ flex: '1 1 260px' }}
              value={complaintIdInput}
              onChange={(e) => setComplaintIdInput(e.target.value)}
              placeholder={t.track.inputPlaceholder}
            />
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? <span className="spinner" /> : <Search size={17} />}
              {loading ? t.track.searchingBtn : t.track.searchBtn}
            </button>
          </form>

          {error && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          {tracked && (
            <div style={{ display: 'grid', gap: 22, marginTop: 14 }}>
              <div className="card" style={{ background: 'var(--bg)' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                    marginBottom: 14,
                  }}
                >
                  <div>
                    <div className="helper-text">{t.track.complaintId}</div>
                    <strong style={{ fontSize: '1.25rem', fontFamily: 'monospace' }}>
                      {tracked.complaint_id}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <span className={getStatusBadgeClass(tracked.status)}>
                      {getStatusLabel(t, tracked.status)}
                    </span>
                    {tracked.priority && (
                      <span className={getPriorityBadgeClass(tracked.priority)}>
                        {t.track.priority}: {getPriorityLabel(t, tracked.priority)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="cards-2" style={{ gap: 12 }}>
                  <div>
                    <div className="helper-text">{t.track.category}</div>
                    <strong>{getCategoryLabel(t, tracked.category)}</strong>
                  </div>
                  <div>
                    <div className="helper-text">{t.track.department}</div>
                    <strong>{tracked.department_name || t.track.awaitingAssignment}</strong>
                  </div>
                  <div>
                    <div className="helper-text">{t.track.submittedOn}</div>
                    <strong>{new Date(tracked.created_at).toLocaleString()}</strong>
                  </div>
                  <div>
                    <div className="helper-text">{t.track.deadline}</div>
                    <strong>
                      {tracked.resolution_deadline
                        ? new Date(tracked.resolution_deadline).toLocaleDateString()
                        : t.track.noDeadline}
                    </strong>
                  </div>
                </div>

                {tracked.status === 'Rejected' ? (
                  <div className="alert alert-error" style={{ marginTop: 16 }}>
                    <AlertCircle size={18} />
                    <div>
                      <strong>{t.track.rejectionReason}: </strong>
                      <span>{tracked.rejection_reason || '—'}</span>
                    </div>
                  </div>
                ) : (
                  <div className="stepper" aria-label={t.track.currentStatus}>
                    {STEP_ORDER.map((step, index) => {
                      const cls =
                        index < activeStepIndex
                          ? 'step-item done'
                          : index === activeStepIndex
                          ? 'step-item current'
                          : 'step-item';
                      return (
                        <div key={step} className={cls}>
                          {getStatusLabel(t, step)}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {isResolved && (tracked.resolution_note || resolutionImageUrl || tracked.resolved_at) && (
                <div className="card" style={{ borderColor: '#bbf7d0', background: '#f0fdf4' }}>
                  <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#166534' }}>
                    <CheckCircle2 size={20} />
                    {t.track.resolutionTitle}
                  </h3>
                  {tracked.resolved_at && (
                    <p className="helper-text" style={{ marginBottom: 8 }}>
                      {t.track.resolvedOn}: {new Date(tracked.resolved_at).toLocaleString()}
                    </p>
                  )}
                  {tracked.resolution_note && (
                    <p style={{ marginBottom: 12 }}>
                      <strong>{t.track.resolutionNotes}: </strong>
                      {tracked.resolution_note}
                    </p>
                  )}
                  {resolutionImageUrl && (
                    <div>
                      <div className="helper-text" style={{ marginBottom: 6 }}>
                        {t.track.resolutionPhoto}
                      </div>
                      <img
                        src={resolutionImageUrl}
                        alt={t.track.resolutionPhoto}
                        className="preview-img"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <Clock size={18} />
                  {t.track.historyTitle}
                </h3>
                {Array.isArray(tracked.history) && tracked.history.length > 0 ? (
                  <div className="timeline">
                    {tracked.history.map((entry, idx) => (
                      <div key={idx} className="timeline-item">
                        <div className="timeline-meta">
                          <strong>{getStatusLabel(t, entry.status)}</strong>
                          <span>{new Date(entry.created_at).toLocaleString()}</span>
                        </div>
                        {entry.note && <div style={{ fontSize: '0.93rem' }}>{entry.note}</div>}
                        {entry.updated_by_name && (
                          <div className="helper-text" style={{ marginTop: 3 }}>
                            {t.track.byLabel}: {entry.updated_by_name}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="helper-text">{t.track.noHistory}</p>
                )}
              </div>

              <div className="card">
                <h3 style={{ marginBottom: 8 }}>{t.track.feedbackTitle}</h3>

                {!isResolved ? (
                  <p className="helper-text">{t.track.feedbackOnlyResolved}</p>
                ) : tracked.feedback ? (
                  <div className="alert alert-success">
                    <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong>{t.track.feedbackAlreadySubmitted}</strong>
                      <div style={{ marginTop: 4 }}>
                        {'★'.repeat(tracked.feedback.rating)}
                        {'☆'.repeat(5 - tracked.feedback.rating)} ({tracked.feedback.rating}/5)
                      </div>
                      {tracked.feedback.comment && (
                        <div style={{ marginTop: 4 }}>{tracked.feedback.comment}</div>
                      )}
                    </div>
                  </div>
                ) : (
                  <form className="form-grid" onSubmit={handleFeedbackSubmit}>
                    <p className="muted-text" style={{ margin: 0 }}>
                      {t.track.feedbackDesc}
                    </p>

                    {feedbackMsg && (
                      <div className="alert alert-success">
                        <CheckCircle2 size={18} />
                        <span>{feedbackMsg}</span>
                      </div>
                    )}
                    {feedbackError && (
                      <div className="alert alert-error">
                        <AlertCircle size={18} />
                        <span>{feedbackError}</span>
                      </div>
                    )}

                    <div className="field">
                      <label>{t.track.ratingLabel}</label>
                      <div className="stars" role="radiogroup" aria-label={t.track.ratingLabel}>
                        {[1, 2, 3, 4, 5].map((num) => (
                          <button
                            key={num}
                            type="button"
                            className={`star-btn ${num <= rating ? 'active' : ''}`}
                            aria-label={`${num} stars`}
                            onClick={() => setRating(num)}
                          >
                            <Star
                              size={26}
                              fill={num <= rating ? '#f59e0b' : 'none'}
                            />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="field">
                      <label htmlFor="feedback-comment">{t.track.commentLabel}</label>
                      <textarea
                        id="feedback-comment"
                        className="textarea"
                        rows={3}
                        maxLength={1000}
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder={t.track.commentPlaceholder}
                      />
                    </div>

                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={feedbackBusy}
                    >
                      {feedbackBusy && <span className="spinner" />}
                      {feedbackBusy ? t.track.submittingFeedback : t.track.submitFeedback}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
