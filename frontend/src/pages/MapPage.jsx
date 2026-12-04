import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { PublicMapSection } from '../components/PublicMapSection';

export function MapPage({
  t,
  onNavigate,
  complaints,
  loading,
  error,
  migrationMissing,
  onRefresh,
  onTrackComplaint,
}) {
  return (
    <section className="page-wrap">
      <div className="container">
        <button
          type="button"
          className="btn btn-outline btn-sm"
          style={{ marginBottom: 18 }}
          onClick={() => onNavigate('home')}
        >
          <ArrowLeft size={15} />
          {t.citizen.backHome}
        </button>

        <div className="section-header">
          <div>
            <div className="eyebrow">{t.map.eyebrow}</div>
            <h1 style={{ margin: '0 0 6px' }}>{t.map.title}</h1>
            <p>{t.map.subtitle}</p>
          </div>
        </div>

        <PublicMapSection
          t={t}
          complaints={complaints}
          loading={loading}
          error={error}
          migrationMissing={migrationMissing}
          onRefresh={onRefresh}
          onTrackComplaint={onTrackComplaint}
        />
      </div>
    </section>
  );
}
