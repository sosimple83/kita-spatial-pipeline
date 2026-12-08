# Kita-Bedarfsplanung Berlin (§ 80 SGB VIII) – Interaktives LOR-Dashboard

Live Demo: -> https://appsmith.qgis-profi.de/app/opendata-wettbewerb/page1-6b14a06f56db8eec38cef018

![1. Die Illusion – Gesamt-Berlin](2.jpg)
![5. Extremwerte und Filter-Chips](6.jpg)
![Kiez-Steckbrief und Kita-Popup im Bezirk](10.jpg)

Interaktives Analyse- und Visualisierungs-Dashboard auf Basis von **Appsmith (Custom Widget)** und **Leaflet** zur räumlichen Untersuchung der Kita-Versorgung in Berlin auf Ebene der **Lebensweltlich orientierten Räume (LOR)**.

> **Hinweis zum Wettbewerb:** Dieses Projekt wurde im Rahmen des Open-Data-Ideenwettbewerbs des Landes Berlin erstellt. Es dient der datengestützten Orientierung und Fachdiskussion auf Grundlage öffentlicher Daten und ersetzt keine behördliche Einzelfall- oder Platzvergabeprüfung.

---

## Was zeigt das Dashboard?

Klassische Kennzahlen wie eine einzelne Versorgungsquote oder reine Platzsummen verdecken in der Praxis oft strukturelle Engpässe. Das Dashboard stellt deshalb mehrere Perspektiven nebeneinander:

* **1. Die Illusion:** Zeigt die formalen Ist-Plätze (`plaetze_ist`) im LOR – und macht sichtbar, dass viele Plätze nicht automatisch eine ausgeglichene wohnortnahe Versorgung bedeuten.
* **2. Die Realität:** Stellt **100 % Soll** und **88 % Praxis-Kapazität** (`plaetze_effektiv` bzw. `Math.round(plaetze_ist * 0.88)`) gegenüber und klassifiziert Räume u. a. in *Akutes Defizit*, *Klumpenrisiko*, *Ausgeglichen* und *Pendler-Magnet*.
* **3. Struktur-Check:** Analysiert die Trägerkonzentration über den **Herfindahl-Hirschman-Index (HHI)**, den Top-Träger sowie größengewichtete Kita-Standorte auf der Karte.
* **3-fach-Vergleich:** Verdichtet das Zusammenspiel aus Platzbestand, Versorgungsrealität und Struktur-/U3-Druck (z. B. *Doppelter Druck* oder *Viele Plätze, aber Engpass/HHI*).
* **5. Extremwerte:** Hebt statistische und strukturelle Auffälligkeiten hervor – darunter **Quoten-Ausreißer (> 200 %)**, **Defizit + Struktur-/U3-Druck**, **12-%-Kipp-Kandidaten** sowie **Sonderfälle / Keine Daten** – inklusive Filter-Chips pro Kategorie.

---

## Zentrale Funktionen

* **Bezirksfilter & Schnellsuche:** Filterung nach Berliner Bezirken (inkl. Bezirksrahmen und Auto-Zoom) sowie Suche nach LOR oder Kita.
* **Radius-Check (`500 m` / `1.000 m` / `1.500 m`):** Klick auf die Karte zur Abschätzung von Kitas, Ist-Plätzen, gewichteten **U3- und Ü3-Kindern** sowie der **Radius-Versorgungsquote** (100 % Soll und 88 % Praxis).
* **Top-5-Ranking:** Umschaltbar zwischen **Defizit**, **HHI** und **Ausreißer**, mit Filter **„Nur Kieze mit > 0 Kindern“** und Direkt-Sprung zum ausgewählten LOR.
* **Kiez-Steckbrief:** Zeigt Kinderzahlen (`0–6 J.`, U3/Ü3-Balken), die 3-stufige Kennzahlen-Matrix, Top-Träger, eine **einklappbare Liste der Kitas im LOR** sowie einen Button zum Kopieren der Zusammenfassung.
* **Daten-Export & UI-Steuerung:** Export der aktuellen Auswahl als **CSV** oder **GeoJSON**, Ein-/Ausblenden von Menüs und Gebiets-Summary sowie ein **„Leeren“**-Button zum Zurücksetzen von Filtern und Auswahl.

---

## Methodik & Datenhinweise

* **88-%-Praxis-Annahme:** Berücksichtigt, dass nominelle Kapazitäten im Alltag (z. B. durch Personalausfälle, Eingewöhnung, Krankheitsstände oder Belegungsstrukturen) nicht dauerhaft zu 100 % wirksam sind.
* **Einordnung von `0,0 %` und kleinen Kinderzahlen:**
  * `0,0 % (0 Pl.)` bedeutet, dass im betrachteten LOR aktuell keine eigenen Kita-Plätze erfasst sind (Versorgung über Nachbarräume kann dennoch stattfinden).
  * Bei sehr kleinen Kinderzahlen (z. B. `< 30` Kinder `0–6 J.`) wirken sich einzelne Kinder oder kleine Platzänderungen überproportional stark auf Prozentwerte aus.
* **Textbereinigung (`cleanText`):** Glättet bekannte Encoding-/Mojibake-Artefakte in Eingabefeldern (z. B. Umlaute und Sonderzeichen in Namen), empfiehlt aber parallel eine saubere UTF-8-Haltung in den vorgelagerten Daten.

---

## Verwendete Datenquellen

Bitte vor der finalen Einreichung die konkreten `daten.berlin.de`-URLs und ggf. ergänzende Quellen ergänzen:

* **LOR / Planungsräume & Demografie (Kinder 0–6 J., U3/Ü3):** `[Link zum Datensatz auf daten.berlin.de ergänzen]`
* **Kita-Standorte, Träger & Plätze:** `[Link zum Datensatz auf daten.berlin.de ergänzen]`
* **Weitere Datenquellen / Aufbereitungsskripte:** `[Falls genutzt, hier verlinken und Lizenz nennen]`
* **Basiskarte:** Leaflet mit Esri World Light Gray Base (`https://server.arcgisonline.com/...`) bzw. OpenStreetMap-Fallback.

---

## Setup in Appsmith (Custom Widget)

1. In Appsmith ein **Custom Widget** auf der gewünschten Seite anlegen.
2. Den Code aus den Projektdateien (HTML, CSS, JavaScript) in die jeweiligen Tabs des Custom Widgets einfügen.
3. Im **Default Model** (bzw. angebundenen Datenmodell) die Objekte/JSON-Strukturen `planungsraeume` und `kitas` bereitstellen.
4. Über `appsmith.onModelChange((newModel) => renderData(newModel))` aktualisiert sich die Karte automatisch bei Datenänderungen.

---

## Einsatz von KI-Werkzeugen & Lizenz

* **KI-Einsatz (gemäß Ziffer 6 der Wettbewerbsbedingungen):** Bei der Entwicklung, Strukturierung, Code-Erstellung und Dokumentation wurden KI-Werkzeuge unterstützend eingesetzt. Fragestellung, fachliche Einordnung (§ 80 SGB VIII), Auswahl der Kennzahlen und Prüfung der Ergebnisse erfolgten eigenverantwortlich.
* **Lizenz:** Dieses Software-Projekt steht unter der **MIT-Lizenz** (siehe `LICENSE`).
