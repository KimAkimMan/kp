"use client";

import React, { useEffect, useRef } from "react";
import type { Map as LeafletMapType } from "leaflet";

export const LeafletMap: React.FC = () => {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<LeafletMapType | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !mapRef.current) return;

    let isMounted = true;
    let resizeObserver: ResizeObserver | undefined;

    // Dynamically import leaflet
    import("leaflet").then((L) => {
      if (!isMounted || !mapRef.current) return;
      if (mapInstanceRef.current) return;

      const officeIcon = L.icon({
        iconRetinaUrl: "/maps/leaflet/marker-icon-2x.png",
        iconUrl: "/maps/leaflet/marker-icon.png",
        shadowUrl: "/maps/leaflet/marker-shadow.png",
        iconSize: [25, 41],
        iconAnchor: [12, 41],
        popupAnchor: [1, -34],
        shadowSize: [41, 41],
      });

      const map = L.map(mapRef.current, {
        scrollWheelZoom: false,
      }).setView([-6.974314, 108.523853], 14);

      map.attributionControl.setPrefix(false);

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      }).addTo(map);

      // Marker kantor Disperkimtan Kuningan (titik pemantauan)
      const officeMarker = L.marker([-6.974314, 108.523853], {
        icon: officeIcon,
      }).addTo(map);
      officeMarker.bindPopup(`
        <div style="font-family: inherit; font-size: 13px; line-height: 1.4;">
          <strong style="color: #143965; font-size: 14px;">Disperkimtan Kab. Kuningan</strong><br/>
          Jl. RE. Martadinata No. 528 Ancaran, Kuningan<br/>
          <span style="color: #65778B; font-size: 11px;">Pusat Monitoring Bidang Kawasan Permukiman</span>
        </div>
      `);

      mapInstanceRef.current = map;
      resizeObserver = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      resizeObserver.observe(mapRef.current);
    });

    return () => {
      isMounted = false;
      resizeObserver?.disconnect();
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  return (
    <div
      ref={mapRef}
      className="w-full h-full rounded-xl overflow-hidden border border-[#DCE5ED]"
      role="application"
      aria-label="Peta lokasi kantor Disperkimtan Kabupaten Kuningan"
    />
  );
};
