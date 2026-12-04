import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { supabase, isSupabaseConfigured } from './supabase';
import { getTranslations, translations } from './i18n/translations';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';
import { MapPage } from './pages/MapPage';
import { CitizenPortalPage } from './pages/CitizenPortalPage';
import { TrackComplaintPage } from './pages/TrackComplaintPage';
import { GovernmentPortalPage } from './pages/GovernmentPortalPage';

const LANG_STORAGE_KEY = 'civic_connect_language';

function getInitialLanguage() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved && translations[saved]) return saved;
  } catch {
    // Ignore storage errors in restricted environments
  }
  return 'English';
}

export default function App() {
  const [language, setLanguage] = useState(getInitialLanguage);
  const [page, setPage] = useState('home');
  const [trackComplaintId, setTrackComplaintId] = useState('');

  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [mapComplaints, setMapComplaints] = useState([]);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState('');
  const [mapMigrationMissing, setMapMigrationMissing] = useState(false);

  const t = getTranslations(language);

  const handleLanguageChange = (nextLang) => {
    const safeLang = translations[nextLang] ? nextLang : 'English';
    setLanguage(safeLang);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, safeLang);
    } catch {
      // Ignore storage errors
    }
  };

  const loadPublicData = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;

    setStatsLoading(true);
    setMapLoading(true);
    setMapError('');
    setMapMigrationMissing(false);

    try {
      const [statsRes, mapRes] = await Promise.all([
        supabase.rpc('get_public_stats'),
        supabase.rpc('get_public_map_complaints'),
      ]);

      if (statsRes.error) {
        if (statsRes.error.code === 'PGRST202') {
          setMapMigrationMissing(true);
        }
      } else {
        setStats(statsRes.data);
      }

      if (mapRes.error) {
        if (mapRes.error.code === 'PGRST202') {
          setMapMigrationMissing(true);
        } else {
          setMapError(mapRes.error.message);
        }
      } else {
        setMapComplaints(Array.isArray(mapRes.data) ? mapRes.data : []);
      }
    } catch (err) {
      setMapError(err.message || 'Unable to load public complaint data.');
    } finally {
      setStatsLoading(false);
      setMapLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadPublicData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadPublicData]);

  const handleNavigate = (targetPage, sectionId) => {
    setPage(targetPage);
    if (sectionId) {
      setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleTrackComplaint = (complaintId) => {
    setTrackComplaintId(complaintId || '');
    setPage('track');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="app-shell">
      <Navbar
        t={t}
        language={language}
        onLanguageChange={handleLanguageChange}
        page={page}
        onNavigate={handleNavigate}
      />

      {!isSupabaseConfigured && (
        <div className="container" style={{ marginTop: 16 }}>
          <div className="alert alert-warning">
            <AlertTriangle size={18} />
            <span>{t.citizen.errors.noSupabase}</span>
          </div>
        </div>
      )}

      <main className="main-content">
        {page === 'home' && (
          <HomePage
            t={t}
            onNavigate={handleNavigate}
            stats={stats}
            statsLoading={statsLoading}
            mapComplaints={mapComplaints}
            mapLoading={mapLoading}
            mapError={mapError}
            mapMigrationMissing={mapMigrationMissing}
            onRefreshPublicData={loadPublicData}
            onTrackComplaint={handleTrackComplaint}
          />
        )}

        {page === 'map' && (
          <MapPage
            t={t}
            onNavigate={handleNavigate}
            complaints={mapComplaints}
            loading={mapLoading}
            error={mapError}
            migrationMissing={mapMigrationMissing}
            onRefresh={loadPublicData}
            onTrackComplaint={handleTrackComplaint}
          />
        )}

        {page === 'citizen' && (
          <CitizenPortalPage
            t={t}
            onNavigate={handleNavigate}
            onTrackComplaint={handleTrackComplaint}
            onSubmittedSuccess={loadPublicData}
          />
        )}

        {page === 'track' && (
          <TrackComplaintPage
            key={trackComplaintId}
            t={t}
            initialComplaintId={trackComplaintId}
            onNavigate={handleNavigate}
          />
        )}

        {page === 'government' && (
          <GovernmentPortalPage t={t} onNavigate={handleNavigate} />
        )}
      </main>

      <Footer t={t} onNavigate={handleNavigate} />
    </div>
  );
}
