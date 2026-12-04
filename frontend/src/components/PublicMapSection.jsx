import React, { useMemo, useState } from 'react';
import { RefreshCw, RotateCcw, MapPin, AlertTriangle } from 'lucide-react';
import {
  CANONICAL_CATEGORIES,
  COMPLAINT_STATUSES,
  STATUS_COLORS,
  getCategoryLabel,
  getStatusLabel,
} from '../i18n/translations';
import { ComplaintMap } from './ComplaintMap';

function normalizeCategoryForFilter(cat) {
  const lower = (cat || '').toLowerCase();
  if (lower.includes('road') || lower.includes('pothole')) return 'Roads and potholes';
  if (lower.includes('garbage') || lower.includes('waste')) return 'Garbage and waste';
  if (lower.includes('drain')) return 'Drainage';
  if (lower.includes('street') || lower.includes('electric')) return 'Streetlights and electrical problems';
  if (lower.includes('water')) return 'Water supply';
  return 'Other civic issues';
}

export function PublicMapSection({
  t,
  complaints,
  loading,
  error,
  migrationMissing,
  onRefresh,
  onTrackComplaint,
}) {
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const filtered = useMemo(() => {
    return (complaints || []).filter((item) => {
      const catMatch =
        categoryFilter === 'ALL' ||
        item.category === categoryFilter ||
        normalizeCategoryForFilter(item.category) === categoryFilter;
      const statusNorm = item.status === 'Closed' ? 'Resolved' : item.status;
      const statusMatch = statusFilter === 'ALL' || statusNorm === statusFilter;
      return catMatch && statusMatch;
    });
  }, [complaints, categoryFilter, statusFilter]);

  return (
    <div className="map-card">
      <div className="map-filters">
        <div className="field">
          <label htmlFor="map-cat-filter">{t.map.categoryFilter}</label>
          <select
            id="map-cat-filter"
            className="select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="ALL">{t.map.allCategories}</option>
            {CANONICAL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {getCategoryLabel(t, cat)}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="map-status-filter">{t.map.statusFilter}</label>
          <select
            id="map-status-filter"
            className="select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">{t.map.allStatuses}</option>
            {COMPLAINT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {getStatusLabel(t, status)}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          className="btn btn-outline"
          onClick={() => {
            setCategoryFilter('ALL');
            setStatusFilter('ALL');
          }}
        >
          <RotateCcw size={16} />
          {t.map.reset}
        </button>

        <button
          type="button"
          className="btn btn-outline"
          onClick={onRefresh}
          disabled={loading}
        >
          <RefreshCw size={16} />
          {t.map.refresh}
        </button>
      </div>

      {migrationMissing && (
        <div className="alert alert-warning" style={{ marginBottom: 14 }}>
          <AlertTriangle size={18} />
          <span>{t.map.migrationNote}</span>
        </div>
      )}

      {error && !migrationMissing && (
        <div className="alert alert-error" style={{ marginBottom: 14 }}>
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 10,
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <span className="helper-text" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <MapPin size={15} />
          {t.map.showing} <strong>{filtered.length}</strong> {t.map.markersLabel}
        </span>
        {loading && <span className="spinner dark" aria-label="Loading map" />}
      </div>

      <ComplaintMap
        complaints={filtered}
        t={t}
        onTrackComplaint={onTrackComplaint}
      />

      {!loading && filtered.length === 0 && !migrationMissing && (
        <p className="helper-text" style={{ marginTop: 10 }}>
          {t.map.noMarkers}
        </p>
      )}

      <div className="map-legend" aria-label={t.map.legendTitle}>
        <strong>{t.map.legendTitle}:</strong>
        {COMPLAINT_STATUSES.map((status) => (
          <span key={status} className="legend-item">
            <span
              className="legend-dot"
              style={{ backgroundColor: STATUS_COLORS[status] }}
            />
            <span>{getStatusLabel(t, status)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
