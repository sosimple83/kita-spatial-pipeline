appsmith.onReady(() => {
  const berlinCenter = [52.52, 13.405];
  let map = null;
  let initialized = false;

  let lorLayer = null;
  let bezirkOutlineLayer = null;
  let kitaLayer = null;

  let selectedPlrId = null;
  let selectedLorProps = null;
  let selectedLorFeature = null;
  let kitasListExpanded = false;
  let kiezDetailsExpanded = false;
  let legendCollapsed = false;

  let useRealitaet = false;
  let activeTab = "realitaet";
  let extremFilter = "all";
  let rankMode = "defizit";
  let onlyWithKids = true;
  let selectedBezirk = "";
  let searchQuery = "";

  let cachedPlanungsraeume = null;
  let cachedKitas = null;
  let currentDisplayedLorFeatures = [];
  let kitaMarkerIndex = new Map();

  function ensureMap() {
    if (map) return true;
    if (typeof L === "undefined") {
      return false;
    }
    const mapEl = document.getElementById("map");
    if (!mapEl) return false;

    try {
      map = L.map("map", { preferCanvas: true }).setView(berlinCenter, 11);

      const esriLayer = L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        { attribution: "Tiles &copy; Esri", maxZoom: 16 }
      );

      const osmFallback = L.tileLayer(
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        { attribution: "&copy; OpenStreetMap", maxZoom: 16 }
      );

      esriLayer.on("tileerror", () => {
        if (map && !map.hasLayer(osmFallback)) {
          osmFallback.addTo(map);
        }
      });

      esriLayer.addTo(map);
      kitaLayer = L.layerGroup().addTo(map);
      return true;
    } catch (err) {
      console.error("Karten-Initialisierung fehlgeschlagen:", err);
      return false;
    }
  }

  function refreshMapSize() {
    if (!map) return;
    map.invalidateSize({ pan: false });
    setTimeout(() => {
      if (map) map.invalidateSize({ pan: false });
    }, 120);
  }

  function formatInt(val) {
    return Number(val || 0).toLocaleString("de-DE");
  }

  function cleanText(val) {
    if (val === null || val === undefined) return "";
    let s = String(val);
    if (s.indexOf("\u00C3") === -1 && s.indexOf("\u00C4") === -1 && s.indexOf("\u00E2") === -1) {
      return s;
    }
    const mapFixes = [
      ["\u00C3\u00A4", "\u00E4"],
      ["\u00C3\u00B6", "\u00F6"],
      ["\u00C3\u00BC", "\u00FC"],
      ["\u00C3\u0178", "\u00DF"],
      ["\u00C3\u201E", "\u00C4"],
      ["\u00C3\u2013", "\u00D6"],
      ["\u00C3\u0153", "\u00DC"],
      ["\u00C4\u00A9", "\u00E9"],
      ["\u00C3\u00A9", "\u00E9"],
      ["\u00C3\u00A8", "\u00E8"],
      ["\u00C3\u00A0", "\u00E0"],
      ["\u00C3\u00A1", "\u00E1"],
      ["\u00E2\u20AC\u201C", "\u2013"],
      ["\u00E2\u20AC\u201D", "\u2014"],
      ["\u00E2\u20AC\u017E", "\u201E"],
      ["\u00E2\u20AC\u0153", "\u201C"],
      ["\u00E2\u20AC\u2122", "\u2019"]
    ];
    for (let i = 0; i < mapFixes.length; i++) {
      s = s.split(mapFixes[i][0]).join(mapFixes[i][1]);
    }
    return s;
  }

  function buildFeatureFromItem(item) {
    if (!item || typeof item !== "object") return null;
    if (item.type === "Feature" && item.geometry) {
      return item;
    }
    const props = item.properties && typeof item.properties === "object" ? item.properties : item;
    let geom = item.geometry || null;

    if (!geom && props.geometry) {
      geom = typeof props.geometry === "string" ? parseGeoJson(props.geometry) : props.geometry;
    }
    if (!geom && props.geom) {
      geom = typeof props.geom === "string" ? parseGeoJson(props.geom) : props.geom;
    }
    if (!geom && props.geojson) {
      geom = typeof props.geojson === "string" ? parseGeoJson(props.geojson) : props.geojson;
    }
    if (!geom && props.latitude !== undefined && props.longitude !== undefined) {
      const lat = Number(props.latitude);
      const lng = Number(props.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        geom = { type: "Point", coordinates: [lng, lat] };
      }
    }

    return {
      type: "Feature",
      properties: props,
      geometry: geom
    };
  }

  function parseGeoJson(raw) {
    if (!raw) return null;
    let parsed = raw;

    if (typeof parsed === "string") {
      const trimmed = parsed.trim();
      if (!trimmed) return null;
      try {
        parsed = JSON.parse(trimmed);
      } catch (e) {
        console.error("GeoJSON Parse-Fehler:", e);
        return null;
      }
    }

    let guard = 0;
    while (parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed.type !== "FeatureCollection" && guard < 6) {
      guard += 1;
      if (typeof parsed.data === "string") {
        try {
          parsed = JSON.parse(parsed.data);
          continue;
        } catch (e) {}
      }
      if (parsed.data && typeof parsed.data === "object") {
        parsed = parsed.data;
        continue;
      }
      if (parsed.body && typeof parsed.body === "object") {
        parsed = parsed.body;
        continue;
      }
      if (parsed.geojson && typeof parsed.geojson === "object") {
        parsed = parsed.geojson;
        continue;
      }
      if (Array.isArray(parsed.features)) {
        parsed = { type: "FeatureCollection", features: parsed.features };
        break;
      }
      if (Array.isArray(parsed.rows)) {
        parsed = parsed.rows;
        break;
      }
      if (Array.isArray(parsed.items)) {
        parsed = parsed.items;
        break;
      }
      break;
    }

    if (Array.isArray(parsed)) {
      return {
        type: "FeatureCollection",
        features: parsed.map(buildFeatureFromItem).filter(Boolean)
      };
    }

    if (parsed && parsed.type === "FeatureCollection" && Array.isArray(parsed.features)) {
      return {
        type: "FeatureCollection",
        features: parsed.features.map(buildFeatureFromItem).filter(Boolean)
      };
    }

    return parsed;
  }

  function pointInRing(pt, ring) {
    const x = pt[0];
    const y = pt[1];
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0];
      const yi = ring[i][1];
      const xj = ring[j][0];
      const yj = ring[j][1];
      const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function pointInPolygon(pt, polygonCoords) {
    if (!Array.isArray(polygonCoords) || polygonCoords.length === 0) return false;
    if (!pointInRing(pt, polygonCoords[0])) return false;
    for (let i = 1; i < polygonCoords.length; i++) {
      if (pointInRing(pt, polygonCoords[i])) return false;
    }
    return true;
  }

  function featureContainsLngLat(feature, lng, lat) {
    if (!feature || !feature.geometry) return false;
    const geom = feature.geometry;
    const pt = [lng, lat];
    if (geom.type === "Polygon") {
      return pointInPolygon(pt, geom.coordinates);
    }
    if (geom.type === "MultiPolygon") {
      return geom.coordinates.some((poly) => pointInPolygon(pt, poly));
    }
    return false;
  }

  function getKitaSpots(kp) {
    if (!kp) return null;
    const raw = kp.plaetze ?? kp.spots ?? kp.anzahl_plaetze ?? null;
    if (raw === null || raw === undefined || raw === "") return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  }

  function getKitaRadius(spots) {
    if (spots === null || spots === undefined || Number(spots) <= 0) {
      return 2.5;
    }
    const scaled = 2.5 + Math.sqrt(Number(spots)) * 0.52;
    return Math.max(2.5, Math.min(12, Math.round(scaled * 10) / 10));
  }

  function shouldShowKitasForCurrentView() {
    const showKitasCb = document.getElementById("toggleKitas");
    return showKitasCb ? showKitasCb.checked : true;
  }

  function isKitaInVisibleFeatures(kf, lng, lat, allowedPlrIdsSet, visibleFeatures) {
    if (!allowedPlrIdsSet) return true;
    const kp = kf.properties || {};
    const plrId = kp.plr_id ? String(kp.plr_id).trim() : "";

    if (plrId && allowedPlrIdsSet.has(plrId)) {
      return true;
    }
    if (!Array.isArray(visibleFeatures) || visibleFeatures.length === 0) {
      return false;
    }
    return visibleFeatures.some((f) => featureContainsLngLat(f, lng, lat));
  }

  function formatBefundLabel(rawTag) {
    if (!rawTag) return "";
    const cleaned = cleanText(rawTag).trim();
    const upper = cleaned.toUpperCase();

    if (upper.indexOf("AKUTES DEFIZIT") !== -1 || upper.indexOf("DEFIZIT") !== -1 || upper.indexOf("UNTER") !== -1) {
      return "Akutes Defizit";
    }
    if (upper.indexOf("KLUMPEN") !== -1 || upper.indexOf("ANGESPANNT") !== -1) {
      return "Klumpenrisiko";
    }
    if (upper.indexOf("PENDLER") !== -1 || upper.indexOf("GERINGE KINDERDICHTE") !== -1 || upper.indexOf("ÜBER") !== -1) {
      return "Pendler-Magnet";
    }
    if (upper.indexOf("AUSGEGLICHEN") !== -1 || upper.indexOf("GEDECKT") !== -1) {
      return "Ausgeglichen";
    }
    if (upper.indexOf("KEINE DATEN") !== -1) {
      return "Keine Daten";
    }

    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
  }

  function isPraxisActive() {
    return activeTab === "realitaet" && useRealitaet;
  }

  function getStatus(p, forcePraxis) {
    const kinder = Number(p.kinder_0_bis_6 ? p.kinder_0_bis_6 : 0);
    const rawPlaetze = Number(p.plaetze_ist ? p.plaetze_ist : 0);
    const effPlaetze = (p.plaetze_effektiv !== null && p.plaetze_effektiv !== undefined)
      ? Number(p.plaetze_effektiv)
      : Math.round(rawPlaetze * 0.88);

    const praxisAktiv = typeof forcePraxis === "boolean" ? forcePraxis : isPraxisActive();
    const plaetze = praxisAktiv ? effPlaetze : rawPlaetze;
    const quote = kinder > 0
      ? (plaetze / kinder) * 100
      : (p.versorgungsquote !== null && p.versorgungsquote !== undefined ? Number(p.versorgungsquote) : null);

    let tag = p.befund_tag ? String(p.befund_tag).trim() : "";
    let color = "#9ca3af";

    if (praxisAktiv || !tag) {
      if (quote === null) {
        tag = "Keine Daten";
        color = "#9ca3af";
      } else if (quote < 75) {
        tag = "Akutes Defizit";
        color = "#d73027";
      } else if (quote < 90) {
        tag = "Klumpenrisiko";
        color = "#fc8d59";
      } else if (quote <= 115) {
        tag = "Ausgeglichen";
        color = "#1a9850";
      } else {
        tag = "Pendler-Magnet";
        color = "#fee08b";
      }
    } else {
      const upper = tag.toUpperCase();
      tag = formatBefundLabel(tag);
      if (upper.indexOf("DEFIZIT") !== -1 || upper.indexOf("UNTER") !== -1) {
        color = "#d73027";
      } else if (upper.indexOf("KLUMPEN") !== -1 || upper.indexOf("ANGESPANNT") !== -1) {
        color = "#fc8d59";
      } else if (upper.indexOf("PENDLER") !== -1 || upper.indexOf("GERINGE KINDERDICHTE") !== -1 || upper.indexOf("ÜBER") !== -1) {
        color = "#fee08b";
      } else if (upper.indexOf("AUSGEGLICHEN") !== -1 || upper.indexOf("GEDECKT") !== -1) {
        color = "#1a9850";
      } else if (quote !== null) {
        if (quote < 75) color = "#d73027";
        else if (quote < 90) color = "#fc8d59";
        else if (quote <= 115) color = "#1a9850";
        else color = "#fee08b";
      }
    }

    return {
      tag: tag,
      color: color,
      rawPlaetze: rawPlaetze,
      effPlaetze: effPlaetze,
      plaetze: plaetze,
      quote: quote
    };
  }

  function getExtremwertInfo(p) {
    const kinder06 = Number(p.kinder_0_bis_6 || 0);
    const kinderU3 = Number(p.kinder_u3 || 0);
    const u3Anteil = kinder06 > 0 ? Math.round((kinderU3 / kinder06) * 100) : 0;
    const hhi = (p.traeger_hhi !== null && p.traeger_hhi !== undefined && !Number.isNaN(Number(p.traeger_hhi)))
      ? Number(p.traeger_hhi)
      : null;

    const stSoll = getStatus(p, false);
    const stPraxis = getStatus(p, true);
    const maxQuote = Math.max(stSoll.quote !== null ? stSoll.quote : -1, stPraxis.quote !== null ? stPraxis.quote : -1);
    const minQuote = Math.min(stSoll.quote !== null ? stSoll.quote : Infinity, stPraxis.quote !== null ? stPraxis.quote : Infinity);

    if (stSoll.quote === null || stPraxis.quote === null || kinder06 === 0 || stSoll.rawPlaetze === 0) {
      return {
        code: "sonderfall",
        label: "Sonderfall / Keine Daten",
        color: "#64748b",
        badgeBg: "#f1f5f9",
        badgeFg: "#0f172a",
        opacity: 0.72,
        isExtreme: true,
        reason: kinder06 === 0
          ? "0 Kinder (0–6 J.) im LOR – Quote statistisch nicht definiert."
          : (stSoll.rawPlaetze === 0
            ? "0 Ist-Plätze im LOR erfasst (Quote 0,0 %)."
            : "Keine vollständige Quotendatenbasis.")
      };
    }

    if (maxQuote > 200) {
      return {
        code: "quoten_ausreisser",
        label: "Quoten-Ausreißer (> 200 %)",
        color: "#581c87",
        badgeBg: "#f3e8ff",
        badgeFg: "#581c87",
        opacity: 0.78,
        isExtreme: true,
        reason: "Quote bis " + maxQuote.toFixed(1).replace(".", ",") + " % bei " + kinder06 + " Kindern vor Ort."
      };
    }

    const istDefizit = minQuote < 75;
    const hatStrukturOderU3Druck = (hhi !== null && hhi >= 0.5) || u3Anteil >= 45;
    if (istDefizit && hatStrukturOderU3Druck) {
      const gruende = [];
      if (hhi !== null && hhi >= 0.5) gruende.push("HHI " + hhi.toFixed(2).replace(".", ","));
      if (u3Anteil >= 45) gruende.push("U3-Anteil " + u3Anteil + " %");
      return {
        code: "defizit_druck",
        label: "Defizit + Struktur-/U3-Druck",
        color: "#991b1b",
        badgeBg: "#fee2e2",
        badgeFg: "#991b1b",
        opacity: 0.78,
        isExtreme: true,
        reason: "Quote " + minQuote.toFixed(1).replace(".", ",") + " % plus " + gruende.join(" & ") + "."
      };
    }

    const kipptDurchPraxis = (stSoll.tag !== "Akutes Defizit" && stPraxis.tag === "Akutes Defizit") ||
      (stSoll.tag === "Ausgeglichen" && stPraxis.tag === "Klumpenrisiko");
    if (kipptDurchPraxis) {
      return {
        code: "kipp_kandidat",
        label: "12-%-Kipp-Kandidat",
        color: "#b45309",
        badgeBg: "#fef3c7",
        badgeFg: "#92400e",
        opacity: 0.76,
        isExtreme: true,
        reason: "Wechselt im 88-%-Praxischeck von '" + stSoll.tag + "' auf '" + stPraxis.tag + "'."
      };
    }

    return {
      code: "regulaer",
      label: "Regulärer Bereich",
      color: "#e2e8f0",
      badgeBg: "#f1f5f9",
      badgeFg: "#0f172a",
      opacity: 0.35,
      isExtreme: false,
      reason: "Keine extreme Auffälligkeit."
    };
  }

  function matchesExtremFilter(props) {
    if (activeTab !== "extremwerte" || extremFilter === "all") return true;
    const ext = getExtremwertInfo(props);
    return ext.code === extremFilter;
  }

  function getBadgeStyleForStatus(stActive, ext) {
    if (activeTab === "extremwerte") {
      return { text: ext.label, bg: ext.badgeBg, fg: ext.badgeFg };
    }
    const tag = stActive.tag;
    if (tag === "Akutes Defizit") return { text: tag, bg: "#fee2e2", fg: "#991b1b" };
    if (tag === "Klumpenrisiko") return { text: tag, bg: "#ffedd5", fg: "#9a3412" };
    if (tag === "Ausgeglichen") return { text: tag, bg: "#dcfce7", fg: "#166534" };
    if (tag === "Pendler-Magnet") return { text: tag, bg: "#fef9c3", fg: "#854d0e" };
    return { text: tag, bg: "#f1f5f9", fg: "#0f172a" };
  }

  function getIllusionKlasse(plaetze) {
    const p = Number(plaetze || 0);
    if (p >= 600) return "600+ Plätze";
    if (p >= 300) return "300–599 Plätze";
    if (p >= 100) return "100–299 Plätze";
    if (p > 0) return "1–99 Plätze";
    return "0 Plätze";
  }

  function getHhiKlasse(hhi) {
    if (hhi === null || hhi === undefined || Number.isNaN(Number(hhi))) return "k. A.";
    const val = Number(hhi);
    if (val >= 0.5) return "Hoch (>= 0,50 · starke Trägerkonzentration)";
    if (val >= 0.3) return "Mittel (0,30–0,49 · gemischte Trägerstruktur)";
    return "Breit (< 0,30 · viele Einzel-Kitas / EKTs / Träger)";
  }

  function getKitasInLor(props, feature) {
    const kitasParsed = parseGeoJson(cachedKitas);
    if (!kitasParsed || !Array.isArray(kitasParsed.features)) return [];
    const targetPlrId = props && props.plr_id ? String(props.plr_id) : "";

    return kitasParsed.features.filter((kf) => {
      const kp = kf.properties || {};
      if (targetPlrId && kp.plr_id && String(kp.plr_id) === targetPlrId) {
        return true;
      }
      if (!feature || !feature.geometry) return false;
      const coords = kf.geometry && kf.geometry.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return false;
      return featureContainsLngLat(feature, Number(coords[0]), Number(coords[1]));
    });
  }

  function getStyleByTab(props, isSelected) {
    let fill = "#cbd5e1";
    let fillOpacity = 0.65;

    if (activeTab === "illusion") {
      const plaetze = Number(props.plaetze_ist ? props.plaetze_ist : 0);
      fill = "#e2e8f0";
      if (plaetze >= 600) fill = "#1e3a8a";
      else if (plaetze >= 300) fill = "#2563eb";
      else if (plaetze >= 100) fill = "#60a5fa";
      else if (plaetze > 0) fill = "#bfdbfe";
      fillOpacity = 0.72;
    } else if (activeTab === "struktur") {
      const hhi = (props.traeger_hhi !== null && props.traeger_hhi !== undefined) ? Number(props.traeger_hhi) : null;
      fill = "#cbd5e1";
      if (hhi !== null) {
        if (hhi >= 0.5) fill = "#b91c1c";
        else if (hhi >= 0.3) fill = "#ea580c";
        else if (hhi > 0) fill = "#0d9488";
      }
      fillOpacity = 0.72;
    } else if (activeTab === "extremwerte") {
      const ext = getExtremwertInfo(props);
      const matched = matchesExtremFilter(props);
      fill = matched ? ext.color : "#e2e8f0";
      fillOpacity = matched ? ext.opacity : 0.16;
    } else if (activeTab === "vergleich") {
      const status = getStatus(props, true);
      fill = status.color;
      fillOpacity = 0.62;
    } else {
      const status = getStatus(props);
      fill = status.color;
      fillOpacity = 0.65;
    }

    return {
      fillColor: fill,
      weight: isSelected ? 2.6 : 0.8,
      opacity: 1,
      color: isSelected ? "#0f172a" : "rgba(255, 255, 255, 0.85)",
      fillOpacity: isSelected ? Math.min(0.9, fillOpacity + 0.14) : fillOpacity
    };
  }

  function applySelectionStyles() {
    if (lorLayer) {
      lorLayer.eachLayer((layer) => {
        const props = layer.feature && layer.feature.properties ? layer.feature.properties : {};
        const id = props.plr_id || cleanText(props.plr_name);
        const isSelected = selectedPlrId !== null && id === selectedPlrId;
        layer.setStyle(getStyleByTab(props, isSelected));
        if (isSelected && layer.bringToFront) {
          layer.bringToFront();
        }
      });
    }

    if (bezirkOutlineLayer && bezirkOutlineLayer.bringToFront) {
      bezirkOutlineLayer.bringToFront();
    }

    if (kitaLayer && map && map.hasLayer(kitaLayer)) {
      kitaLayer.eachLayer((kl) => {
        if (kl.bringToFront) kl.bringToFront();
      });
    }
  }

  function updateControlsVisibility() {
    const realitaetControl = document.getElementById("realitaetControl");
    if (realitaetControl) {
      realitaetControl.style.display = activeTab === "realitaet" ? "block" : "none";
    }
    const extremBar = document.getElementById("extremFilterBar");
    if (extremBar) {
      extremBar.style.display = activeTab === "extremwerte" ? "flex" : "none";
    }
  }

  function wrapLegend(title, itemsHtml) {
    const kitaSizeBlock =
      '<div class="legend-divider">Kita-Punkte (Größe = Plätze)</div>' +
      '<div class="legend-dot-row"><span class="legend-dot-sm"></span> 0 Plätze / k. A. / klein</div>' +
      '<div class="legend-dot-row"><span class="legend-dot-lg"></span> Große Kita (z. B. 150+ Pl.)</div>';

    return (
      '<div class="legend-header" id="legendToggle" title="Legende ein- oder ausklappen">' +
        '<span>' + title + '</span>' +
        '<span class="caret" id="legendCaret">' + (legendCollapsed ? "+" : "−") + '</span>' +
      '</div>' +
      '<div class="legend-body">' + itemsHtml + kitaSizeBlock + '</div>'
    );
  }

  function updateLegend() {
    const legendEl = document.getElementById("legend");
    if (!legendEl) return;

    legendEl.classList.toggle("collapsed", legendCollapsed);

    if (activeTab === "illusion") {
      legendEl.innerHTML = wrapLegend(
        "Zähldaten-Illusion (Ist-Plätze)",
        '<div><span style="background:#1e3a8a"></span> 600+ Plätze</div>' +
        '<div><span style="background:#2563eb"></span> 300–599 Plätze</div>' +
        '<div><span style="background:#60a5fa"></span> 100–299 Plätze</div>' +
        '<div><span style="background:#bfdbfe"></span> 1–99 Plätze</div>' +
        '<div><span style="background:#e2e8f0"></span> 0 Plätze</div>'
      );
      return;
    }

    if (activeTab === "struktur") {
      legendEl.innerHTML = wrapLegend(
        "Träger-Konzentration (HHI)",
        '<div><span style="background:#b91c1c"></span> Hoch (HHI &ge; 0,50)</div>' +
        '<div><span style="background:#ea580c"></span> Mittel (0,30–0,49)</div>' +
        '<div><span style="background:#0d9488"></span> Breit (&lt; 0,30 · Einzel/EKT)</div>'
      );
      return;
    }

    if (activeTab === "extremwerte") {
      legendEl.innerHTML = wrapLegend(
        "Extremwerte &amp; Sonderfälle",
        '<div><span style="background:#581c87"></span> Quoten-Ausreißer (&gt; 200 %)</div>' +
        '<div><span style="background:#991b1b"></span> Defizit + HHI/U3-Druck</div>' +
        '<div><span style="background:#b45309"></span> 12-%-Kipp-Kandidat</div>' +
        '<div><span style="background:#64748b"></span> Sonderfall (0 Pl. / kleine Basis)</div>'
      );
      return;
    }

    const modusLabel = (activeTab === "vergleich" || isPraxisActive()) ? "88 % Praxis" : "100 % Soll";
    legendEl.innerHTML = wrapLegend(
      "Versorgungs-Realität (" + modusLabel + ")",
      '<div><span style="background:#d73027"></span> Akutes Defizit</div>' +
      '<div><span style="background:#fc8d59"></span> Klumpenrisiko</div>' +
      '<div><span style="background:#fee08b"></span> Pendler-Magnet</div>' +
      '<div><span style="background:#1a9850"></span> Ausgeglichen</div>'
    );
  }

  function computeAreaSummary(features) {
    let kinderSum = 0;
    let istSum = 0;
    let praxisSum = 0;
    let defizitKieze = 0;
    let extremKieze = 0;
    let hhiWeightedSum = 0;
    let hhiWeight = 0;

    features.forEach((f) => {
      const p = f.properties || {};
      const k = Number(p.kinder_0_bis_6 || 0);
      const ist = Number(p.plaetze_ist || 0);
      const eff = (p.plaetze_effektiv !== null && p.plaetze_effektiv !== undefined)
        ? Number(p.plaetze_effektiv)
        : Math.round(ist * 0.88);
      const st = getStatus(p, true);
      const ext = getExtremwertInfo(p);

      kinderSum += k;
      istSum += ist;
      praxisSum += eff;
      if (st.quote !== null && st.quote < 75) {
        defizitKieze += 1;
      }
      if (ext.isExtreme) {
        extremKieze += 1;
      }

      if (p.traeger_hhi !== null && p.traeger_hhi !== undefined && !Number.isNaN(Number(p.traeger_hhi))) {
        const w = ist > 0 ? ist : 1;
        hhiWeightedSum += Number(p.traeger_hhi) * w;
        hhiWeight += w;
      }
    });

    const quoteIst = kinderSum > 0 ? (istSum / kinderSum) * 100 : null;
    const quotePraxis = kinderSum > 0 ? (praxisSum / kinderSum) * 100 : null;
    const avgHhi = hhiWeight > 0 ? (hhiWeightedSum / hhiWeight) : null;

    return {
      kiezeCount: features.length,
      kinderSum: kinderSum,
      istSum: istSum,
      praxisSum: praxisSum,
      quoteIst: quoteIst,
      quotePraxis: quotePraxis,
      defizitKieze: defizitKieze,
      extremKieze: extremKieze,
      avgHhi: avgHhi
    };
  }

  function renderAreaSummary(filteredLorFeatures) {
    const barEl = document.getElementById("areaSummaryBar");
    if (!barEl) return;

    const s = computeAreaSummary(filteredLorFeatures);
    const titel = selectedBezirk ? cleanText(selectedBezirk) : "Berlin gesamt";
    const qIstStr = s.quoteIst !== null ? s.quoteIst.toFixed(1).replace(".", ",") + " %" : "–";
    const qPraxisStr = s.quotePraxis !== null ? s.quotePraxis.toFixed(1).replace(".", ",") + " %" : "–";
    const hhiStr = s.avgHhi !== null ? s.avgHhi.toFixed(2).replace(".", ",") : "–";

    barEl.innerHTML =
      '<div class="summary-head">' +
        '<span class="summary-title">' + titel + '</span>' +
        '<span class="summary-meta">' + s.kiezeCount + ' Kieze · § 80 SGB VIII</span>' +
      '</div>' +
      '<div class="summary-chips">' +
        '<span class="summary-chip"><b>' + formatInt(s.kinderSum) + '</b> Kinder (0–6)</span>' +
        '<span class="summary-chip"><b>' + formatInt(s.istSum) + '</b> Ist-Plätze (' + qIstStr + ')</span>' +
        '<span class="summary-chip"><b>' + formatInt(s.praxisSum) + '</b> 88-%-Praxis (' + qPraxisStr + ')</span>' +
        '<span class="summary-chip"><b>' + s.defizitKieze + '</b> Defizite</span>' +
        '<span class="summary-chip">HHI <b>' + hhiStr + '</b></span>' +
      '</div>';
  }

  function getOutlierScore(props, stPraxis, hhi) {
    const ext = getExtremwertInfo(props);
    let score = 0;
    if (ext.code === "quoten_ausreisser") score += 100;
    if (ext.code === "defizit_druck") score += 90;
    if (ext.code === "kipp_kandidat") score += 75;
    if (ext.code === "sonderfall") score += 40;
    if (stPraxis.quote !== null) {
      score += Math.min(50, Math.abs(stPraxis.quote - 100) * 0.25);
    }
    if (hhi >= 0.5) score += 15;
    return score;
  }

  function renderTopRanking(features) {
    const listEl = document.getElementById("topRankingList");
    if (!listEl) return;

    if (!Array.isArray(features) || features.length === 0) {
      listEl.innerHTML = '<div class="kiez-muted">Keine Kieze verfügbar.</div>';
      return;
    }

    const baseFeatures = onlyWithKids
      ? features.filter((f) => Number((f.properties && f.properties.kinder_0_bis_6) || 0) > 0)
      : features;

    const enriched = baseFeatures.map((f) => {
      const p = f.properties || {};
      const stPraxis = getStatus(p, true);
      const kinder06 = Number(p.kinder_0_bis_6 || 0);
      const istPlaetze = Number(p.plaetze_ist || 0);
      const hhi = (p.traeger_hhi !== null && p.traeger_hhi !== undefined && !Number.isNaN(Number(p.traeger_hhi)))
        ? Number(p.traeger_hhi)
        : -1;
      return {
        feature: f,
        props: p,
        stPraxis: stPraxis,
        kinder06: kinder06,
        istPlaetze: istPlaetze,
        hhi: hhi,
        outlierScore: getOutlierScore(p, stPraxis, hhi)
      };
    });

    if (rankMode === "hhi") {
      enriched.sort((a, b) => b.hhi - a.hhi);
    } else if (rankMode === "ausreisser") {
      enriched.sort((a, b) => b.outlierScore - a.outlierScore);
    } else {
      enriched.sort((a, b) => {
        const qa = a.stPraxis.quote !== null ? a.stPraxis.quote : Infinity;
        const qb = b.stPraxis.quote !== null ? b.stPraxis.quote : Infinity;
        if (qa !== qb) return qa - qb;
        return b.kinder06 - a.kinder06;
      });
    }

    const top5 = enriched.slice(0, 5);
    listEl.innerHTML = "";

    top5.forEach((item, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rank-item";

      const kiezName = cleanText(item.props.plr_name) || "LOR";
      let labelText = "–";

      if (rankMode === "hhi") {
        labelText = item.hhi >= 0 ? "HHI " + item.hhi.toFixed(2).replace(".", ",") : "–";
      } else if (rankMode === "ausreisser") {
        const ext = getExtremwertInfo(item.props);
        labelText = ext.code === "quoten_ausreisser" ? "> 200 %" :
          (ext.code === "defizit_druck" ? "Defizit+Druck" :
          (ext.code === "kipp_kandidat" ? "12-%-Kipp" : "Sonderfall"));
      } else {
        if (item.stPraxis.quote !== null) {
          const notes = [];
          if (item.istPlaetze === 0) notes.push("0 Pl.");
          else if (item.kinder06 > 0 && item.kinder06 < 30) notes.push("kleine Basis");
          labelText = item.stPraxis.quote.toFixed(1).replace(".", ",") + " %" + (notes.length ? " (" + notes.join(", ") + ")" : "");
        }
      }

      btn.innerHTML =
        '<span class="rank-name">' + (idx + 1) + ". " + kiezName + '</span>' +
        '<span class="rank-val">' + labelText + '</span>';

      btn.addEventListener("click", () => {
        const p = item.props;
        selectedPlrId = p.plr_id || cleanText(p.plr_name);
        selectedLorProps = p;
        selectedLorFeature = item.feature;
        kitasListExpanded = false;
        kiezDetailsExpanded = false;
        applySelectionStyles();
        renderKiezBox(p, item.feature);
        if (map) {
          const tempLayer = L.geoJSON(item.feature);
          if (tempLayer.getBounds && tempLayer.getBounds().isValid()) {
            map.fitBounds(tempLayer.getBounds(), { padding: [40, 40], maxZoom: 14 });
          }
        }
      });

      listEl.appendChild(btn);
    });
  }

  function getExportFeatures() {
    if (activeTab === "extremwerte") {
      return currentDisplayedLorFeatures.filter((f) => getExtremwertInfo(f.properties || {}).isExtreme && matchesExtremFilter(f.properties || {}));
    }
    return currentDisplayedLorFeatures;
  }

  function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function exportSelectionCsv() {
    const feats = getExportFeatures();
    const scope = selectedBezirk ? cleanText(selectedBezirk).toLowerCase().replace(/[^a-z0-9]+/gi, "_") : "berlin";
    const headers = [
      "plr_id", "plr_name", "bezirk_name", "kinder_0_bis_6", "kinder_u3", "kinder_ue3",
      "plaetze_ist", "plaetze_effektiv_88", "quote_soll_pct", "quote_praxis_pct",
      "befund_praxis", "anzahl_kitas", "traeger_hhi", "top_traeger", "ausreisser_kategorie"
    ];

    const rows = feats.map((f) => {
      const p = f.properties || {};
      const stSoll = getStatus(p, false);
      const stPraxis = getStatus(p, true);
      const ext = getExtremwertInfo(p);
      const vals = [
        p.plr_id || "",
        cleanText(p.plr_name || ""),
        cleanText(p.bezirk_name || ""),
        Number(p.kinder_0_bis_6 || 0),
        Number(p.kinder_u3 || 0),
        Number(p.kinder_ue3 || 0),
        stSoll.rawPlaetze,
        stPraxis.effPlaetze,
        stSoll.quote !== null ? stSoll.quote.toFixed(1) : "",
        stPraxis.quote !== null ? stPraxis.quote.toFixed(1) : "",
        stPraxis.tag,
        Number(p.anzahl_kitas || 0),
        (p.traeger_hhi !== null && p.traeger_hhi !== undefined) ? Number(p.traeger_hhi).toFixed(2) : "",
        cleanText(p.top_traeger || ""),
        ext.label
      ];
      return vals.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(";");
    });

    const csv = "\uFEFF" + [headers.join(";"), ...rows].join("\n");
    downloadFile(csv, "kita_bedarf_" + scope + ".csv", "text/csv;charset=utf-8;");
  }

  function exportSelectionGeoJson() {
    const feats = getExportFeatures();
    const scope = selectedBezirk ? cleanText(selectedBezirk).toLowerCase().replace(/[^a-z0-9]+/gi, "_") : "berlin";
    const collection = { type: "FeatureCollection", features: feats };
    downloadFile(JSON.stringify(collection, null, 2), "kita_bedarf_" + scope + ".geojson", "application/geo+json;charset=utf-8;");
  }

  function populateBezirkAndSearch(planungsraeume, kitas) {
    const selectEl = document.getElementById("bezirkFilter");
    const datalistEl = document.getElementById("searchSuggestions");

    if (selectEl && planungsraeume && planungsraeume.features) {
      const bezirkeSet = new Set();
      planungsraeume.features.forEach((f) => {
        const b = f.properties && f.properties.bezirk_name ? cleanText(f.properties.bezirk_name).trim() : "";
        if (b) bezirkeSet.add(b);
      });

      const sorted = Array.from(bezirkeSet).sort((a, b) => a.localeCompare(b, "de"));
      const currentValue = selectedBezirk;

      selectEl.innerHTML = '<option value="">Alle Bezirke (Berlin)</option>';
      sorted.forEach((b) => {
        const opt = document.createElement("option");
        opt.value = b;
        opt.textContent = b;
        if (b === currentValue) opt.selected = true;
        selectEl.appendChild(opt);
      });
    }

    if (datalistEl) {
      const names = new Set();
      if (planungsraeume && planungsraeume.features) {
        planungsraeume.features.forEach((f) => {
          const n = f.properties && f.properties.plr_name ? cleanText(f.properties.plr_name).trim() : "";
          if (n) names.add(n);
        });
      }
      if (kitas && kitas.features) {
        kitas.features.forEach((f) => {
          const kn = f.properties && f.properties.name ? cleanText(f.properties.name).trim() : "";
          if (kn) names.add(kn);
        });
      }
      datalistEl.innerHTML = "";
      Array.from(names).slice(0, 400).forEach((name) => {
        const opt = document.createElement("option");
        opt.value = name;
        datalistEl.appendChild(opt);
      });
    }
  }

  function copyKiezSummary(props) {
    if (!props) return;
    const stIst = getStatus(props, false);
    const stPraxis = getStatus(props, true);
    const ext = getExtremwertInfo(props);
    const kinder06 = Number(props.kinder_0_bis_6 || 0);
    const u3 = Number(props.kinder_u3 || 0);
    const ue3 = Number(props.kinder_ue3 || 0);
    const kitasCount = Number(props.anzahl_kitas || 0);
    const hhi = (props.traeger_hhi !== null && props.traeger_hhi !== undefined) ? Number(props.traeger_hhi).toFixed(2) : "–";
    const topTraeger = cleanText(props.top_traeger) || "–";
    const plrName = cleanText(props.plr_name) || "LOR";
    const bezirkName = cleanText(props.bezirk_name);

    const lines = [
      plrName + (bezirkName ? " (" + bezirkName + ")" : ""),
      "Kinder 0–6 J.: " + kinder06 + " (U3: " + u3 + " / Ü3: " + ue3 + ")",
      "Zählung (Ist-Plätze): " + stIst.rawPlaetze + " (" + getIllusionKlasse(stIst.rawPlaetze) + ")",
      "Versorgung 100 % Soll: " + stIst.rawPlaetze + " Plätze · " + (stIst.quote !== null ? stIst.quote.toFixed(1) + " %" : "–") + " (" + stIst.tag + ")",
      "Versorgung 88 % Praxis: " + stPraxis.effPlaetze + " Plätze · " + (stPraxis.quote !== null ? stPraxis.quote.toFixed(1) + " %" : "–") + " (" + stPraxis.tag + ")",
      "Trägerstruktur: " + kitasCount + " Kitas · HHI " + hhi + " (" + getHhiKlasse(props.traeger_hhi) + ") · Top-Träger: " + topTraeger,
      "Sonderfall/Ausreißer: " + ext.label + " – " + ext.reason
    ];

    const text = lines.join("\n");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
  }

  function renderKiezBox(props, feature) {
    const boxEl = document.getElementById("kiezBox");
    if (!boxEl) return;

    if (!props) {
      boxEl.style.display = "none";
      boxEl.innerHTML = "";
      return;
    }

    const stActive = getStatus(props);
    const stIst = getStatus(props, false);
    const stPraxis = getStatus(props, true);
    const ext = getExtremwertInfo(props);
    const badge = getBadgeStyleForStatus(stActive, ext);

    const kinder06 = Number(props.kinder_0_bis_6 || 0);
    const kinderU3 = Number(props.kinder_u3 || 0);
    const kinderUe3 = Number(props.kinder_ue3 || 0);
    const u3Anteil = kinder06 > 0 ? Math.round((kinderU3 / kinder06) * 100) : 0;
    const ue3Anteil = Math.max(0, 100 - u3Anteil);

    const kitasInLor = getKitasInLor(props, feature);
    const kitasAnzahl = kitasInLor.length > 0 ? kitasInLor.length : Number(props.anzahl_kitas || 0);
    const hhiRaw = (props.traeger_hhi !== null && props.traeger_hhi !== undefined) ? Number(props.traeger_hhi) : null;
    const hhiText = hhiRaw !== null && !Number.isNaN(hhiRaw) ? hhiRaw.toFixed(2).replace(".", ",") : "–";
    const hhiKurz = hhiRaw === null || Number.isNaN(hhiRaw) ? "k. A." : (hhiRaw >= 0.5 ? "Hoch" : (hhiRaw >= 0.3 ? "Mittel" : "Breit"));
    const topTraeger = cleanText(props.top_traeger) || "–";
    const plrName = cleanText(props.plr_name) || "Unbekannter LOR";
    const bezirkName = cleanText(props.bezirk_name);

    const qIstText = stIst.quote !== null ? stIst.quote.toFixed(1).replace(".", ",") + " %" : "–";
    const qPraxisText = stPraxis.quote !== null ? stPraxis.quote.toFixed(1).replace(".", ",") + " %" : "–";

    const extremBlock = ext.isExtreme
      ? '<div class="outlier-alert"><b>' + ext.label + ':</b> ' + ext.reason + '</div>'
      : "";

    const kitasItemsHtml = kitasInLor.length > 0
      ? kitasInLor.map((kf) => {
          const kp = kf.properties || {};
          const kName = cleanText(kp.name || kp.einrichtungsname || "Kita");
          const kTraeger = cleanText(kp.traeger || kp.traegername || "Träger k. A.");
          const kSpots = getKitaSpots(kp);
          const kSpotsText = kSpots !== null ? kSpots + " Plätze" : "Plätze k. A.";
          return (
            '<div class="kiez-kita-item">' +
              '<div class="kiez-kita-name">' + kName + '</div>' +
              '<div class="kiez-kita-meta">' + kSpotsText + ' · ' + kTraeger + '</div>' +
            '</div>'
          );
        }).join("")
      : '<div class="kiez-muted">Keine einzelnen Kita-Einträge im LOR gefunden.</div>';

    boxEl.style.display = "block";
    boxEl.innerHTML =
      '<div class="kiez-header">' +
        '<div class="kiez-title">' + plrName + '</div>' +
        '<button type="button" class="kiez-close" id="closeKiezBox" aria-label="Steckbrief schließen">&times;</button>' +
      '</div>' +
      '<div class="kiez-sub">' +
        '<span>' + (bezirkName || "Berlin") + '</span>' +
        '<span class="kiez-badge" style="background:' + badge.bg + ';color:' + badge.fg + ';">' + badge.text + '</span>' +
      '</div>' +
      '<div class="kiez-metric">Kinder (0–6 J.): <b>' + formatInt(kinder06) + '</b> · U3 <b>' + u3Anteil + '%</b> (' + formatInt(kinderU3) + ') · Ü3 <b>' + ue3Anteil + '%</b> (' + formatInt(kinderUe3) + ')</div>' +
      '<div class="u3-bar" aria-hidden="true">' +
        '<div class="u3-bar-fill" style="width:' + u3Anteil + '%"></div>' +
        '<div class="ue3-bar-fill" style="width:' + ue3Anteil + '%"></div>' +
      '</div>' +
      '<div class="kiez-matrix">' +
        '<div class="kiez-row-card">' +
          '<div class="kiez-row-top">' +
            '<span class="kiez-matrix-label">Zählung (Ist)</span>' +
            '<span class="kiez-matrix-val"><b>' + formatInt(stIst.rawPlaetze) + ' Plätze</b> (' + getIllusionKlasse(stIst.rawPlaetze) + ')</span>' +
          '</div>' +
        '</div>' +
        '<div class="kiez-row-card">' +
          '<div class="kiez-row-top">' +
            '<span class="kiez-matrix-label">100 % Soll</span>' +
            '<span class="kiez-matrix-val"><b>' + qIstText + '</b></span>' +
          '</div>' +
          '<div class="kiez-realitaet-split">' +
            '<span>88-%-Praxis: <b>' + formatInt(stPraxis.effPlaetze) + ' Pl.</b></span>' +
            '<span>Quote: <b>' + qPraxisText + '</b> (' + stPraxis.tag + ')</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<button type="button" class="kiez-kitas-toggle" id="toggleKiezDetails" aria-expanded="' + (kiezDetailsExpanded ? "true" : "false") + '">' +
        '<span>Träger &amp; Hinweise · HHI ' + hhiText + ' (' + hhiKurz + ')</span>' +
        '<span class="caret">' + (kiezDetailsExpanded ? "−" : "+") + '</span>' +
      '</button>' +
      '<div id="kiezDetailsBody" style="display:' + (kiezDetailsExpanded ? "block" : "none") + ';">' +
        extremBlock +
        '<div class="kiez-footer">' +
          '<div class="kiez-traeger-head">' +
            '<span><b>Trägerstruktur</b></span>' +
            '<span class="kiez-count-pill">' + kitasAnzahl + ' Kitas</span>' +
          '</div>' +
          '<div class="kiez-demo-sub">' + getHhiKlasse(hhiRaw) + '</div>' +
          '<div>Top-Träger: <b>' + topTraeger + '</b></div>' +
        '</div>' +
      '</div>' +
      '<button type="button" class="kiez-kitas-toggle" id="toggleKitasList" aria-expanded="' + (kitasListExpanded ? "true" : "false") + '">' +
        '<span>Kitas im LOR (' + kitasAnzahl + ')</span>' +
        '<span class="caret">' + (kitasListExpanded ? "−" : "+") + '</span>' +
      '</button>' +
      '<div class="kiez-kitas-list" id="kiezKitasList" style="display:' + (kitasListExpanded ? "flex" : "none") + ';">' +
        kitasItemsHtml +
      '</div>' +
      '<div class="kiez-actions">' +
        '<span class="kiez-muted">§ 80 SGB VIII Analysehilfe</span>' +
        '<button type="button" class="copy-btn" id="copyKiezBtn">Steckbrief kopieren</button>' +
      '</div>';

    document.getElementById("closeKiezBox")?.addEventListener("click", () => {
      selectedPlrId = null;
      selectedLorProps = null;
      selectedLorFeature = null;
      kitasListExpanded = false;
      kiezDetailsExpanded = false;
      applySelectionStyles();
      renderKiezBox(null, null);
    });

    document.getElementById("toggleKiezDetails")?.addEventListener("click", () => {
      kiezDetailsExpanded = !kiezDetailsExpanded;
      renderKiezBox(props, feature);
    });

    document.getElementById("toggleKitasList")?.addEventListener("click", () => {
      kitasListExpanded = !kitasListExpanded;
      renderKiezBox(props, feature);
    });

    document.getElementById("copyKiezBtn")?.addEventListener("click", () => {
      const copyBtn = document.getElementById("copyKiezBtn");
      copyKiezSummary(props);
      if (copyBtn) {
        copyBtn.textContent = "Kopiert";
        setTimeout(() => {
          if (copyBtn) copyBtn.textContent = "Steckbrief kopieren";
        }, 1400);
      }
    });
  }

  function renderKitasLayer(kitasGeoJson, allowedPlrIdsSet, visibleFeatures) {
    if (!kitaLayer) return;
    kitaLayer.clearLayers();
    kitaMarkerIndex.clear();

    if (!shouldShowKitasForCurrentView() || !kitasGeoJson || !Array.isArray(kitasGeoJson.features)) {
      return;
    }

    kitasGeoJson.features.forEach((kf) => {
      const kp = kf.properties || {};
      const coords = kf.geometry && kf.geometry.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return;
      const lng = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      if (!isKitaInVisibleFeatures(kf, lng, lat, allowedPlrIdsSet, visibleFeatures)) {
        return;
      }

      const plrId = kp.plr_id ? String(kp.plr_id).trim() : "";
      const kName = cleanText(kp.name || kp.einrichtungsname || "Kita");
      const kTraeger = cleanText(kp.traeger || kp.traegername || "k. A.");
      const spots = getKitaSpots(kp);
      const isZeroOrMissing = spots === null || spots <= 0;
      const radius = getKitaRadius(spots);

      const marker = L.circleMarker([lat, lng], {
        radius: radius,
        color: isZeroOrMissing ? "#7c2d12" : "#0f172a",
        weight: 1.1,
        fillColor: isZeroOrMissing ? "#ea580c" : "#334155",
        opacity: 0.8,
        fillOpacity: 0.38
      });

      const spotsLabel = spots !== null ? formatInt(spots) + " Plätze" : "Plätze k. A.";
      const specialNote = spots === 0 ? "<br><i>Hinweis: 0 Plätze erfasst</i>" : "";
      marker.bindPopup(
        "<b>" + kName + "</b><br>" +
        "Kapazität: <b>" + spotsLabel + "</b><br>" +
        "Träger: " + kTraeger +
        (plrId ? "<br>LOR: " + plrId : "") +
        specialNote
      );

      marker.addTo(kitaLayer);
      if (plrId) {
        if (!kitaMarkerIndex.has(plrId)) kitaMarkerIndex.set(plrId, []);
        kitaMarkerIndex.get(plrId).push(marker);
      }
    });
  }

  function renderMap(options = {}) {
    if (!ensureMap()) return;
    const shouldFitBounds = Boolean(options.fitBounds);
    const planungsraeume = parseGeoJson(cachedPlanungsraeume);
    const kitas = parseGeoJson(cachedKitas);

    if (lorLayer) {
      map.removeLayer(lorLayer);
      lorLayer = null;
    }
    if (bezirkOutlineLayer) {
      map.removeLayer(bezirkOutlineLayer);
      bezirkOutlineLayer = null;
    }

    updateControlsVisibility();
    updateLegend();

    if (!planungsraeume || !Array.isArray(planungsraeume.features) || planungsraeume.features.length === 0) {
      renderAreaSummary([]);
      renderTopRanking([]);
      renderKitasLayer(kitas, null, null);
      refreshMapSize();
      return;
    }

    const q = searchQuery.trim().toLowerCase();
    const filteredFeatures = planungsraeume.features.filter((f) => {
      const p = f.properties || {};
      const bezirk = cleanText(p.bezirk_name || "").trim();
      const name = cleanText(p.plr_name || "").trim();
      const plrId = p.plr_id ? String(p.plr_id) : "";

      if (selectedBezirk && bezirk !== selectedBezirk) {
        return false;
      }

      if (q) {
        const matchLor = name.toLowerCase().indexOf(q) !== -1 || plrId.toLowerCase().indexOf(q) !== -1 || bezirk.toLowerCase().indexOf(q) !== -1;
        let matchKita = false;
        if (!matchLor && kitas && Array.isArray(kitas.features)) {
          matchKita = kitas.features.some((kf) => {
            const kp = kf.properties || {};
            const kName = cleanText(kp.name || "").toLowerCase();
            const kTraeger = cleanText(kp.traeger || "").toLowerCase();
            const sameLor = plrId && kp.plr_id && String(kp.plr_id) === plrId;
            return sameLor && (kName.indexOf(q) !== -1 || kTraeger.indexOf(q) !== -1);
          });
        }
        if (!matchLor && !matchKita) return false;
      }

      return true;
    });

    currentDisplayedLorFeatures = filteredFeatures;
    renderAreaSummary(filteredFeatures);
    renderTopRanking(filteredFeatures);

    const allowedPlrIds = new Set(
      filteredFeatures.map((f) => (f.properties && f.properties.plr_id ? String(f.properties.plr_id) : "")).filter(Boolean)
    );

    const collection = { type: "FeatureCollection", features: filteredFeatures };
    lorLayer = L.geoJSON(collection, {
      style: (feature) => {
        const props = feature.properties || {};
        const id = props.plr_id || cleanText(props.plr_name);
        return getStyleByTab(props, selectedPlrId !== null && id === selectedPlrId);
      },
      onEachFeature: (feature, layer) => {
        const props = feature.properties || {};
        const id = props.plr_id || cleanText(props.plr_name);
        layer.on("click", () => {
          selectedPlrId = id;
          selectedLorProps = props;
          selectedLorFeature = feature;
          kitasListExpanded = false;
          kiezDetailsExpanded = false;
          applySelectionStyles();
          renderKiezBox(props, feature);
        });
      }
    }).addTo(map);

    if (selectedBezirk && filteredFeatures.length > 0) {
      bezirkOutlineLayer = L.geoJSON(collection, {
        interactive: false,
        style: {
          color: "#0f172a",
          weight: 2,
          fill: false,
          opacity: 0.85
        }
      }).addTo(map);
    }

    const hasAreaFilter = Boolean(selectedBezirk || q);
    renderKitasLayer(
      kitas,
      hasAreaFilter ? allowedPlrIds : null,
      hasAreaFilter ? filteredFeatures : null
    );

    if (shouldFitBounds && lorLayer && lorLayer.getBounds && lorLayer.getBounds().isValid()) {
      map.fitBounds(lorLayer.getBounds(), { padding: [30, 30], maxZoom: 13 });
    }

    if (selectedPlrId) {
      const match = filteredFeatures.find((f) => {
        const p = f.properties || {};
        return (p.plr_id || cleanText(p.plr_name)) === selectedPlrId;
      });
      if (match) {
        selectedLorProps = match.properties || {};
        selectedLorFeature = match;
        renderKiezBox(selectedLorProps, match);
      } else {
        renderKiezBox(null, null);
      }
    }

    refreshMapSize();
  }

  function resetAllFiltersAndSelection() {
    selectedBezirk = "";
    searchQuery = "";
    extremFilter = "all";
    selectedPlrId = null;
    selectedLorProps = null;
    selectedLorFeature = null;
    kitasListExpanded = false;
    kiezDetailsExpanded = false;

    const bezirkSelect = document.getElementById("bezirkFilter");
    if (bezirkSelect) bezirkSelect.value = "";
    const searchInput = document.getElementById("quickSearch");
    if (searchInput) searchInput.value = "";

    document.querySelectorAll(".chip-filter").forEach((btn) => {
      btn.classList.toggle("active", (btn.getAttribute("data-ext-filter") || btn.getAttribute("data-extrem")) === "all");
    });

    renderKiezBox(null, null);
    renderMap();
    if (map) map.setView(berlinCenter, 11);
  }

  function bindUiEventsOnce() {
    if (initialized) return;
    initialized = true;

    const appShellEl = document.querySelector(".app-shell");
    const togglePanelBtn = document.getElementById("toggleControlPanelBtn");
    const togglePanelIcon = document.getElementById("controlToggleIcon");

    if (togglePanelBtn && appShellEl) {
      togglePanelBtn.addEventListener("click", () => {
        const collapsed = appShellEl.classList.toggle("panel-collapsed");
        togglePanelBtn.setAttribute("aria-expanded", String(!collapsed));
        if (togglePanelIcon) togglePanelIcon.textContent = collapsed ? "▶" : "◀";
        refreshMapSize();
      });
    }

    document.addEventListener("click", (e) => {
      const legToggle = e.target.closest("#legendToggle");
      if (legToggle) {
        legendCollapsed = !legendCollapsed;
        updateLegend();
      }
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.getAttribute("data-tab") || "realitaet";
        document.querySelectorAll(".tab-btn").forEach((b) => {
          const isAct = b === btn;
          b.classList.toggle("active", isAct);
          b.setAttribute("aria-selected", isAct ? "true" : "false");
        });
        renderMap();
      });
    });

    document.querySelectorAll(".chip-filter").forEach((btn) => {
      btn.addEventListener("click", () => {
        extremFilter = btn.getAttribute("data-ext-filter") || btn.getAttribute("data-extrem") || "all";
        document.querySelectorAll(".chip-filter").forEach((b) => {
          b.classList.toggle("active", b === btn);
        });
        renderMap();
      });
    });

    document.querySelectorAll(".rank-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        rankMode = btn.getAttribute("data-rank-mode") || btn.getAttribute("data-rank") || "defizit";
        document.querySelectorAll(".rank-btn").forEach((b) => {
          b.classList.toggle("active", b === btn);
        });
        renderTopRanking(currentDisplayedLorFeatures);
      });
    });

    document.querySelectorAll(".section-toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-collapse-target") || btn.getAttribute("data-target");
        const bodyEl = targetId ? document.getElementById(targetId) : null;
        const caretEl = btn.querySelector(".caret");
        if (!bodyEl) return;
        const isOpen = bodyEl.style.display !== "none";
        bodyEl.style.display = isOpen ? "none" : "block";
        btn.setAttribute("aria-expanded", isOpen ? "false" : "true");
        if (caretEl) caretEl.textContent = isOpen ? "+" : "−";
      });
    });

    const bezirkSelect = document.getElementById("bezirkFilter");
    if (bezirkSelect) {
      bezirkSelect.addEventListener("change", (e) => {
        selectedBezirk = e.target.value || "";
        selectedPlrId = null;
        selectedLorProps = null;
        selectedLorFeature = null;
        renderKiezBox(null, null);
        renderMap({ fitBounds: Boolean(selectedBezirk) });
        if (!selectedBezirk && map) {
          map.setView(berlinCenter, 11);
        }
      });
    }

    const searchInput = document.getElementById("quickSearch");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        searchQuery = e.target.value || "";
        renderMap();
      });
    }

    const realitaetToggle = document.getElementById("toggleRealitaet");
    if (realitaetToggle) {
      realitaetToggle.addEventListener("change", (e) => {
        useRealitaet = Boolean(e.target.checked);
        renderMap();
      });
    }

    const showKitasCb = document.getElementById("toggleKitas");
    if (showKitasCb) {
      showKitasCb.addEventListener("change", () => {
        const hasAreaFilter = Boolean(selectedBezirk || searchQuery.trim());
        const allowed = hasAreaFilter
          ? new Set(currentDisplayedLorFeatures.map((f) => f.properties && String(f.properties.plr_id || "")).filter(Boolean))
          : null;
        renderKitasLayer(
          parseGeoJson(cachedKitas),
          allowed,
          hasAreaFilter ? currentDisplayedLorFeatures : null
        );
      });
    }

    const onlyWithKidsCb = document.getElementById("toggleOnlyKids");
    if (onlyWithKidsCb) {
      onlyWithKidsCb.addEventListener("change", (e) => {
        onlyWithKids = Boolean(e.target.checked);
        renderTopRanking(currentDisplayedLorFeatures);
      });
    }

    const resetBtn = document.getElementById("resetFiltersBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", resetAllFiltersAndSelection);
    }

    const exportCsvBtn = document.getElementById("exportCsvBtn");
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener("click", exportSelectionCsv);
    }

    const exportGeoJsonBtn = document.getElementById("exportGeoJsonBtn");
    if (exportGeoJsonBtn) {
      exportGeoJsonBtn.addEventListener("click", exportSelectionGeoJson);
    }
  }

  function syncFromModel(model) {
    bindUiEventsOnce();
    if (model) {
      if (model.planungsraeume !== undefined) {
        cachedPlanungsraeume = model.planungsraeume;
      }
      if (model.kitas !== undefined) {
        cachedKitas = model.kitas;
      }
    }
    populateBezirkAndSearch(parseGeoJson(cachedPlanungsraeume), parseGeoJson(cachedKitas));
    renderMap();
    refreshMapSize();
  }

  syncFromModel(appsmith.model);

  let retryCount = 0;
  const leafletTimer = setInterval(() => {
    retryCount += 1;
    if (ensureMap()) {
      renderMap();
      refreshMapSize();
      clearInterval(leafletTimer);
    } else if (retryCount >= 30) {
      clearInterval(leafletTimer);
    }
  }, 150);

  appsmith.onModelChange((newModel) => {
    syncFromModel(newModel);
  });
});