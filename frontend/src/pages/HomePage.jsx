import React from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FilePlus2,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { getCategoryLabel } from '../i18n/translations';
import { PublicMapSection } from '../components/PublicMapSection';

export function HomePage({
  t,
  onNavigate,
  stats,
  statsLoading,
  mapComplaints,
  mapLoading,
  mapError,
  mapMigrationMissing,
  onRefreshPublicData,
  onTrackComplaint,
}) {
  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <div className="eyebrow">
              <ShieldCheck size={14} />
              <span>{t.hero.eyebrow}</span>
            </div>
            <h1>{t.hero.title}</h1>
            <p className="hero-subtitle">{t.hero.subtitle}</p>
            <p className="hero-desc">{t.hero.intro}</p>
            <div className="hero-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onNavigate('citizen')}
              >
                <FilePlus2 size={18} />
                {t.hero.citizenBtn}
                <ArrowRight size={17} />
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigate('government')}
              >
                <Building2 size={18} />
                {t.hero.govBtn}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => onNavigate('track')}
              >
                <Search size={17} />
                {t.hero.trackBtn}
              </button>
            </div>
          </div>

          <div className="hero-panel">
            <h3>{t.hero.panelTitle}</h3>
            <div className="hero-mini-list">
              {t.hero.panelSteps.map((step, index) => (
                <div key={index} className="hero-mini-item">
                  <CheckCircle2 size={20} color="#0b6e7d" style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>{step.title}</strong>
                    <span>{step.desc}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="cards-2">
            <article className="card portal-card">
              <div>
                <div className="portal-icon">
                  <Users size={24} />
                </div>
                <h3>{t.portals.citizenTitle}</h3>
                <p className="muted-text">{t.portals.citizenDesc}</p>
              </div>
              <div className="hero-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onNavigate('citizen')}
                >
                  {t.portals.citizenAction}
                  <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => onNavigate('track')}
                >
                  {t.portals.trackAction}
                </button>
              </div>
            </article>

            <article className="card portal-card">
              <div>
                <div className="portal-icon gov">
                  <Building2 size={24} />
                </div>
                <h3>{t.portals.govTitle}</h3>
                <p className="muted-text">{t.portals.govDesc}</p>
              </div>
              <div className="hero-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onNavigate('government')}
                >
                  {t.portals.govAction}
                  <ArrowRight size={16} />
                </button>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="section section-alt">
        <div className="container">
          <div className="section-header">
            <div>
              <div className="eyebrow">{t.stats.eyebrow}</div>
              <h2>{t.stats.title}</h2>
              <p>{t.stats.subtitle}</p>
            </div>
            {statsLoading && <span className="helper-text">{t.stats.loading}</span>}
          </div>

          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-label">{t.stats.total}</div>
              <div className="stat-value teal">{stats?.total_complaints ?? 0}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">{t.stats.pending}</div>
              <div className="stat-value amber">{stats?.pending_complaints ?? 0}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">{t.stats.inProgress}</div>
              <div className="stat-value">{stats?.in_progress_complaints ?? 0}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">{t.stats.resolved}</div>
              <div className="stat-value green">{stats?.resolved_complaints ?? 0}</div>
            </div>
          </div>

          {Array.isArray(stats?.by_category) && stats.by_category.length > 0 && (
            <div className="card">
              <h3 style={{ marginBottom: 14 }}>{t.stats.categoryTitle}</h3>
              <div style={{ display: 'grid', gap: 10 }}>
                {stats.by_category.map((row) => {
                  const pct = stats.total_complaints
                    ? Math.round((row.count / stats.total_complaints) * 100)
                    : 0;
                  return (
                    <div key={row.category}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '0.9rem',
                          marginBottom: 4,
                        }}
                      >
                        <span>{getCategoryLabel(t, row.category)}</span>
                        <strong>{row.count}</strong>
                      </div>
                      <div
                        style={{
                          height: 8,
                          background: '#e2ecf2',
                          borderRadius: 999,
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: '100%',
                            background: 'var(--primary)',
                            borderRadius: 999,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="section" id="map-section">
        <div className="container">
          <div className="section-header">
            <div>
              <div className="eyebrow">{t.map.eyebrow}</div>
              <h2>{t.map.title}</h2>
              <p>{t.map.subtitle}</p>
            </div>
          </div>

          <PublicMapSection
            t={t}
            complaints={mapComplaints}
            loading={mapLoading}
            error={mapError}
            migrationMissing={mapMigrationMissing}
            onRefresh={onRefreshPublicData}
            onTrackComplaint={onTrackComplaint}
          />
        </div>
      </section>

      <section className="section section-alt" id="about-section">
        <div className="container">
          <div className="section-header">
            <div>
              <div className="eyebrow">{t.about.eyebrow}</div>
              <h2>{t.about.title}</h2>
              <p style={{ maxWidth: 820 }}>{t.about.description}</p>
            </div>
          </div>

          <h3 style={{ marginBottom: 16 }}>{t.about.howTitle}</h3>
          <div className="cards-3" style={{ marginBottom: 36 }}>
            {t.about.steps.map((step, i) => (
              <div key={i} className="card">
                <div className="eyebrow">0{i + 1}</div>
                <h3>{step.title}</h3>
                <p className="muted-text">{step.desc}</p>
              </div>
            ))}
          </div>

          <h3 style={{ marginBottom: 14 }}>{t.about.deptTitle}</h3>
          <div className="cards-3">
            {t.about.departments.map((item, i) => (
              <div key={i} className="card" style={{ padding: 18 }}>
                <div className="helper-text">{item.cat}</div>
                <strong style={{ fontSize: '1.02rem', color: 'var(--primary-dark)' }}>
                  {item.dept}
                </strong>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
