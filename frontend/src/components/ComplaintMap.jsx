import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import {
  STATUS_COLORS,
  getCategoryLabel,
  getStatusLabel,
} from '../i18n/translations';

const DEFAULT_CENTER = [12.9141, 74.856]; // Mangaluru / Karnataka center

function createPinIcon(color = '#0b6e7d') {
  return L.divIcon({
    className: 'civic-custom-pin',
    html: `<svg width="30" height="38" viewBox="0 0 30 38" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M15 0C6.716 0 0 6.716 0 15C0 26.25 15 38 15 38C15 38 30 26.25 30 15C30 6.716 23.284 0 15 0Z" fill="${color}" stroke="#ffffff" stroke-width="2.5"/>
      <circle cx="15" cy="14" r="5" fill="#ffffff"/>
    </svg>`,
    iconSize: [30, 38],
    iconAnchor: [15, 38],
    popupAnchor: [0, -34],
  });
}

export function ComplaintMap({
  complaints = [],
  t,
  onTrackComplaint,
  heightClass = '',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return undefined;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 12,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    return () => {
      layerGroup.clearLayers();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    const validPoints = [];

    complaints.forEach((item) => {
      const lat = Number(item.latitude);
      const lng = Number(item.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      validPoints.push([lat, lng]);
      const color = STATUS_COLORS[item.status] || '#2563eb';

      const marker = L.circleMarker([lat, lng], {
        radius: 9,
        color: '#ffffff',
        weight: 2.5,
        fillColor: color,
        fillOpacity: 0.92,
      });

      // Build popup DOM safely using textContent (no raw HTML injection)
      const popupRoot = document.createElement('div');
      popupRoot.style.minWidth = '200px';
      popupRoot.style.fontFamily = 'inherit';

      const titleEl = document.createElement('div');
      titleEl.style.fontWeight = '700';
      titleEl.style.fontSize = '14px';
      titleEl.style.marginBottom = '4px';
      titleEl.textContent = getCategoryLabel(t, item.category);
      popupRoot.appendChild(titleEl);

      const statusRow = document.createElement('div');
      statusRow.style.marginBottom = '6px';
      const statusBadge = document.createElement('span');
      statusBadge.textContent = getStatusLabel(t, item.status);
      statusBadge.style.display = 'inline-block';
      statusBadge.style.padding = '2px 8px';
      statusBadge.style.borderRadius = '999px';
      statusBadge.style.fontSize = '11px';
      statusBadge.style.fontWeight = '700';
      statusBadge.style.color = '#ffffff';
      statusBadge.style.background = color;
      statusRow.appendChild(statusBadge);
      popupRoot.appendChild(statusRow);

      const deptEl = document.createElement('div');
      deptEl.style.fontSize = '12px';
      deptEl.style.color = '#4b6175';
      deptEl.textContent = `${t.map.popupDept}: ${item.department_name || t.track.awaitingAssignment}`;
      popupRoot.appendChild(deptEl);

      if (item.created_at) {
        const dateEl = document.createElement('div');
        dateEl.style.fontSize = '12px';
        dateEl.style.color = '#4b6175';
        dateEl.style.marginTop = '2px';
        dateEl.textContent = `${t.map.popupDate}: ${new Date(item.created_at).toLocaleDateString()}`;
        popupRoot.appendChild(dateEl);
      }

      if (item.complaint_id && onTrackComplaint) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = `${t.map.popupTrack} (${item.complaint_id})`;
        btn.style.marginTop = '8px';
        btn.style.padding = '6px 10px';
        btn.style.border = 'none';
        btn.style.borderRadius = '6px';
        btn.style.background = '#0b6e7d';
        btn.style.color = '#ffffff';
        btn.style.fontSize = '12px';
        btn.style.fontWeight = '600';
        btn.style.cursor = 'pointer';
        btn.style.width = '100%';
        btn.addEventListener('click', () => {
          onTrackComplaint(item.complaint_id);
        });
        popupRoot.appendChild(btn);
      }

      marker.bindPopup(popupRoot);
      marker.addTo(layerGroup);
    });

    if (validPoints.length === 1) {
      map.setView(validPoints[0], 14);
    } else if (validPoints.length > 1) {
      const bounds = L.latLngBounds(validPoints);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    }
  }, [complaints, t, onTrackComplaint]);

  return <div ref={containerRef} className={`leaflet-box ${heightClass}`} />;
}

export function LocationPickerMap({
  lat,
  lng,
  interactive = false,
  onSelect,
  heightClass = 'mini',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return undefined;

    const initialCenter =
      Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : DEFAULT_CENTER;

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: Number.isFinite(lat) && Number.isFinite(lng) ? 15 : 12,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    if (interactive && onSelect) {
      map.on('click', (e) => {
        onSelect(e.latlng.lat, e.latlng.lng);
      });
    }

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [interactive]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        markerRef.current = L.marker([lat, lng], {
          icon: createPinIcon('#0b6e7d'),
        }).addTo(map);
      }
      map.setView([lat, lng], Math.max(map.getZoom(), 14));
    } else if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }
  }, [lat, lng]);

  return <div ref={containerRef} className={`leaflet-box ${heightClass}`} />;
}
