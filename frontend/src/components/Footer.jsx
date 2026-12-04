import React from 'react';
import { Phone, Mail, Clock } from 'lucide-react';

export function Footer({ t, onNavigate }) {
  return (
    <footer className="footer" id="contact-section">
      <div className="container">
        <div className="footer-grid">
          <div>
            <h4>{t.footer.aboutTitle}</h4>
            <p>{t.footer.aboutDesc}</p>
          </div>

          <div>
            <h4>{t.footer.linksTitle}</h4>
            <ul>
              <li>
                <button type="button" className="btn-ghost" style={{ color: '#e2e8f0', padding: '2px 0', border: 'none', background: 'none', cursor: 'pointer' }} onClick={() => onNavigate('home')}>
                  {t.nav.home}
                </button>
              </li>
              <li>
                <button type="button" className="btn-ghost" style={{ color: '#e2e8f0', padding: '2px 0', border: 'none', background: 'none', cursor: 'pointer' }} onClick={() => onNavigate('citizen')}>
                  {t.nav.citizen}
                </button>
              </li>
              <li>
                <button type="button" className="btn-ghost" style={{ color: '#e2e8f0', padding: '2px 0', border: 'none', background: 'none', cursor: 'pointer' }} onClick={() => onNavigate('track')}>
                  {t.nav.track}
                </button>
              </li>
              <li>
                <button type="button" className="btn-ghost" style={{ color: '#e2e8f0', padding: '2px 0', border: 'none', background: 'none', cursor: 'pointer' }} onClick={() => onNavigate('map')}>
                  {t.nav.map}
                </button>
              </li>
              <li>
                <button type="button" className="btn-ghost" style={{ color: '#e2e8f0', padding: '2px 0', border: 'none', background: 'none', cursor: 'pointer' }} onClick={() => onNavigate('government')}>
                  {t.nav.government}
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h4>{t.footer.contactTitle}</h4>
            <ul>
              <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Phone size={15} /> <span>{t.footer.helpline}</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Mail size={15} /> <span>{t.footer.email}</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Clock size={15} /> <span>{t.footer.hours}</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>{t.footer.copyright}</span>
          <span>OpenStreetMap &amp; Leaflet • Supabase</span>
        </div>
      </div>
    </footer>
  );
}
