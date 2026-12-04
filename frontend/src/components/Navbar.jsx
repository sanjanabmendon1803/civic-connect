import React, { useState } from 'react';
import { Globe, Menu, X, ShieldCheck } from 'lucide-react';

export function Navbar({ t, language, onLanguageChange, page, onNavigate }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (targetPage, sectionId) => {
    setMobileOpen(false);
    onNavigate(targetPage, sectionId);
  };

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <button
          type="button"
          className="brand-btn"
          onClick={() => handleNav('home')}
        >
          <span className="brand-logo" aria-hidden="true">
            <ShieldCheck size={22} />
          </span>
          <span>
            <span className="brand-name">{t.brandName}</span>
            <span className="brand-tag">{t.brandTag}</span>
          </span>
        </button>

        <div className="nav-actions">
          <div className="lang-select-wrap">
            <Globe size={16} aria-hidden="true" />
            <select
              aria-label={t.nav.languageLabel}
              className="lang-select"
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
            >
              <option value="English">English</option>
              <option value="Kannada">ಕನ್ನಡ (Kannada)</option>
              <option value="Hindi">हिन्दी (Hindi)</option>
            </select>
          </div>

          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        <nav className={`nav-links ${mobileOpen ? 'open' : ''}`} aria-label="Main navigation">
          <button
            type="button"
            className={`nav-link ${page === 'home' ? 'active' : ''}`}
            onClick={() => handleNav('home')}
          >
            {t.nav.home}
          </button>
          <button
            type="button"
            className={`nav-link ${page === 'map' ? 'active' : ''}`}
            onClick={() => handleNav('map')}
          >
            {t.nav.map}
          </button>
          <button
            type="button"
            className="nav-link"
            onClick={() => handleNav('home', 'about-section')}
          >
            {t.nav.about}
          </button>
          <button
            type="button"
            className={`nav-link ${page === 'citizen' ? 'active' : ''}`}
            onClick={() => handleNav('citizen')}
          >
            {t.nav.citizen}
          </button>
          <button
            type="button"
            className={`nav-link ${page === 'track' ? 'active' : ''}`}
            onClick={() => handleNav('track')}
          >
            {t.nav.track}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${page === 'government' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => handleNav('government')}
          >
            {t.nav.government}
          </button>
        </nav>
      </div>
    </header>
  );
}
