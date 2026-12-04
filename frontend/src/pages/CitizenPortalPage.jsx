import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  Navigation,
  Search,
  Trash2,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../supabase';
import { CANONICAL_CATEGORIES, getCategoryLabel } from '../i18n/translations';
import { LocationPickerMap } from '../components/ComplaintMap';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function inferDepartmentLocally(category, t) {
  const map = {
    'Roads and potholes': t.about.departments[0]?.dept || 'Roads Department',
    'Garbage and waste': t.about.departments[1]?.dept || 'Sanitation Department',
    Drainage: t.about.departments[2]?.dept || 'Drainage Department',
    'Streetlights and electrical problems':
      t.about.departments[3]?.dept || 'Electrical Department',
    'Water supply': t.about.departments[4]?.dept || 'Water Supply Department',
    'Other civic issues': t.about.departments[5]?.dept || 'Other Civic Services',
  };
  return map[category] || 'Other Civic Services';
}

export function CitizenPortalPage({ t, onNavigate, onTrackComplaint, onSubmittedSuccess }) {
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState(null);
  const [lng, setLng] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedResult, setSubmittedResult] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const handlePhotoChange = (e) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError(t.citizen.errors.invalidImageType);
      e.target.value = '';
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setError(t.citizen.errors.imageTooLarge);
      e.target.value = '';
      return;
    }

    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const clearPhoto = () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhoto(null);
    setPhotoPreview('');
  };

  const handleCaptureGps = () => {
    setError('');
    if (!navigator.geolocation) {
      setError(t.citizen.errors.gpsUnsupported);
      return;
    }

    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(6)));
        setLng(Number(pos.coords.longitude.toFixed(6)));
        setGpsLoading(false);
      },
      (geoErr) => {
        setGpsLoading(false);
        if (geoErr.code === 1) setError(t.citizen.errors.gpsDenied);
        else if (geoErr.code === 3) setError(t.citizen.errors.gpsTimeout);
        else setError(t.citizen.errors.gpsUnavailable);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isSupabaseConfigured || !supabase) {
      setError(t.citizen.errors.noSupabase);
      return;
    }

    const trimmedDesc = description.trim();
    if (!category) {
      setError(t.citizen.errors.categoryRequired);
      return;
    }
    if (trimmedDesc.length < 5 || trimmedDesc.length > 2000) {
      setError(t.citizen.errors.descriptionLength);
      return;
    }
    if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setError(t.citizen.errors.gpsRequired);
      return;
    }

    setSubmitting(true);
    try {
      let imagePath = null;
      if (photo) {
        const ext =
          photo.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const uniqueName =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        imagePath = `citizen/${uniqueName}.${ext}`;

        const { error: uploadError } = await supabase.storage
          .from('complaint-evidence')
          .upload(imagePath, photo, {
            contentType: photo.type,
            upsert: false,
          });

        if (uploadError) {
          throw new Error(t.citizen.errors.uploadFailed + uploadError.message);
        }
      }

      const { data: generatedId, error: rpcError } = await supabase.rpc('submit_complaint', {
        p_category: category,
        p_description: trimmedDesc,
        p_address: address.trim() || null,
        p_lat: lat,
        p_lng: lng,
        p_image_path: imagePath,
      });

      if (rpcError) {
        throw new Error(t.citizen.errors.submitFailed + rpcError.message);
      }

      // Fetch assigned department from track_complaint so confirmation reflects live DB routing
      let assignedDept = inferDepartmentLocally(category, t);
      const { data: trackedRows } = await supabase.rpc('track_complaint', {
        p_complaint_id: generatedId,
      });
      if (Array.isArray(trackedRows) && trackedRows[0]?.department_name) {
        assignedDept = trackedRows[0].department_name;
      }

      setSubmittedResult({
        complaintId: generatedId,
        departmentName: assignedDept,
        category,
      });
      if (onSubmittedSuccess) onSubmittedSuccess();
    } catch (err) {
      setError(err.message || t.citizen.errors.submitFailed);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyId = async () => {
    if (!submittedResult?.complaintId) return;
    try {
      await navigator.clipboard.writeText(submittedResult.complaintId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const resetFormForAnother = () => {
    setCategory('');
    setDescription('');
    setAddress('');
    setLat(null);
    setLng(null);
    clearPhoto();
    setError('');
    setSubmittedResult(null);
    setCopied(false);
  };

  if (submittedResult) {
    return (
      <section className="page-wrap">
        <div className="container">
          <div className="form-card" style={{ textAlign: 'center' }}>
            <CheckCircle2 size={60} color="#15803d" style={{ margin: '0 auto 12px' }} />
            <h1 style={{ margin: '0 0 8px' }}>{t.citizen.successTitle}</h1>
            <p className="muted-text" style={{ maxWidth: 520, margin: '0 auto 14px' }}>
              {t.citizen.successSub}
            </p>

            <div className="ref-box" data-testid="generated-complaint-id">
              {submittedResult.complaintId}
            </div>

            <div style={{ margin: '10px 0 22px' }}>
              <span className="helper-text">{t.citizen.assignedDeptLabel}: </span>
              <strong>{submittedResult.departmentName}</strong>
            </div>

            <div style={{ display: 'grid', gap: 10, maxWidth: 380, margin: '0 auto' }}>
              <button type="button" className="btn btn-outline" onClick={handleCopyId}>
                {copied ? <Check size={17} /> : <Copy size={17} />}
                {copied ? t.citizen.copiedId : t.citizen.copyId}
              </button>

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onTrackComplaint(submittedResult.complaintId)}
              >
                <Search size={17} />
                {t.citizen.trackNow}
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={resetFormForAnother}
              >
                {t.citizen.submitAnother}
              </button>

              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onNavigate('home')}
              >
                {t.citizen.backHome}
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="page-wrap">
      <div className="container">
        <div
          style={{
            maxWidth: 760,
            margin: '0 auto 16px',
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => onNavigate('home')}
          >
            <ArrowLeft size={15} />
            {t.citizen.backHome}
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onNavigate('track')}
          >
            <Search size={15} />
            {t.citizen.goTrack}
          </button>
        </div>

        <div className="form-card">
          <div className="eyebrow">{t.citizen.eyebrow}</div>
          <h1 style={{ margin: '0 0 8px' }}>{t.citizen.title}</h1>
          <p className="muted-text" style={{ marginBottom: 22 }}>
            {t.citizen.subtitle}
          </p>

          {error && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: 18 }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          <form className="form-grid" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="complaint-category">{t.citizen.categoryLabel}</label>
              <select
                id="complaint-category"
                className="select"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">{t.citizen.categoryPlaceholder}</option>
                {CANONICAL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {getCategoryLabel(t, cat)}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="complaint-description">{t.citizen.descriptionLabel}</label>
              <textarea
                id="complaint-description"
                className="textarea"
                rows={4}
                required
                minLength={5}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.citizen.descriptionPlaceholder}
              />
              <span className="helper-text">
                {description.trim().length} / 2000 {t.citizen.charCount}
              </span>
            </div>

            <div className="field">
              <label>{t.citizen.imageLabel}</label>
              <label className="upload-box">
                <Camera size={22} color="#0b6e7d" />
                <span>{photo ? `${t.citizen.imageChange}: ${photo.name}` : t.citizen.imageChoose}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoChange}
                />
              </label>

              {photoPreview && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 6 }}>
                  <img src={photoPreview} alt="Selected evidence preview" className="preview-img" />
                  <button type="button" className="btn btn-outline btn-sm" onClick={clearPhoto}>
                    <Trash2 size={15} />
                    {t.citizen.imageRemove}
                  </button>
                </div>
              )}
            </div>

            <div className="field">
              <label>{t.citizen.gpsLabel}</label>
              <div className="gps-row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleCaptureGps}
                  disabled={gpsLoading}
                >
                  {gpsLoading ? <span className="spinner" /> : <Navigation size={16} />}
                  {gpsLoading ? t.citizen.gettingGps : t.citizen.getGpsBtn}
                </button>

                {lat != null && lng != null && (
                  <span className="coord-pill">
                    <MapPin size={15} />
                    {t.citizen.gpsCaptured}: {lat.toFixed(5)}, {lng.toFixed(5)}
                  </span>
                )}
              </div>
              <span className="helper-text">{t.citizen.gpsHint}</span>

              <LocationPickerMap
                lat={lat}
                lng={lng}
                interactive
                onSelect={(pickedLat, pickedLng) => {
                  setLat(Number(pickedLat.toFixed(6)));
                  setLng(Number(pickedLng.toFixed(6)));
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="complaint-address">{t.citizen.addressLabel}</label>
              <input
                id="complaint-address"
                className="input"
                type="text"
                maxLength={250}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={t.citizen.addressPlaceholder}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary full-width"
              disabled={submitting}
            >
              {submitting && <span className="spinner" />}
              {submitting ? t.citizen.submittingBtn : t.citizen.submitBtn}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
