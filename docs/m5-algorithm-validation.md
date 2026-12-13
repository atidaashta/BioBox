# A-M5 – Algorithmusvalidierung mit Testdaten

Stand: 13. Dezember 2026

## Ziel

Die Bildanalyse, Gesundheitsbewertung und Wachstumsberechnung werden vor dem Einsatz im Gewächshaus an bestehenden Bildern geprüft und verbessert.

## Vorgehen und nachgewiesene Ergebnisse

- **Blattfläche:** 10 zeitlich geordnete Basilikumfotos vom 16.01. bis 08.02.2025. Die automatisch erzeugten Masken wurden mit geprüften Referenzmasken verglichen. Mittlere IoU: 90,65 %, mittlerer absoluter relativer Flächenfehler: 9,34 %. Der geplante Zielwert von unter 15 % wurde im Pilotversuch erreicht. Die geplanten 30–50 eigenen Aufnahmen und die Prüfung der Laufzeit am Pi stehen noch aus.
- **Gesundheitsbewertung:** Früherer dokumentierter Testlauf vom 09.12.2026 mit acht bewerteten Aufnahmen ergab einen mittleren absoluten Abstand von 1,875 Punkten (roh; gerundet 1,9) und 2,1 Punkten (Anzeige) zur nachträglichen KI-Sichteinschätzung. Diese wurde in Kenntnis der Softwarewerte erstellt; die Messung ersetzt keine unabhängige Gesundheitsvalidierung.
- **Aktueller Auswertungsstand (11.12.2026):** 10/10 Fotos für die visuelle Flächenmessung nutzbar; 9 mit berechnetem Gesundheitswert, ein Referenzfoto. Letzter Anzeigewert 99,8/100. Die Werte dieses Laufs sind getrennt von der älteren Testreihe zu interpretieren.
- **Wachstum:** Bei früheren BioBox-Aufnahmen führten kleine Aufnahmeabstände zu stark schwankenden, ungeprüften Tageshochrechnungen. Zeitstempel, Perspektive, Beleuchtung, Maskenqualität und ausreichende Zeitabstände werden deshalb beim Vergleich berücksichtigt. Ein verifizierter Maßstab wird für physische Flächen benötigt.

![Frühe Wachstumsrate, rechnerisch aus damaligen Pixelwerten rekonstruiert](images/Wachstumsrate_Vorher.png)

![Frühe und aktuelle sichtbare Blattfläche, unterschiedliche Versuchsreihen](images/Blattflaeche_Vorher_Nachher.png)

Die Rekonstruktion verwendet acht historische Aufnahmen und die relative Änderung der Pixelzahl dividiert durch die Zeitdifferenz in Tagen. Sie zeigt, weshalb kurze Abstände kritisch sind. Der zweite Bildvergleich zeigt zwei unterschiedliche Pflanzenreihen und dient der Dokumentation der Entwicklung.

### Historische Daten für die Rekonstruktion

Die nachfolgenden Werte stammen aus der Konsolenausgabe vom 03.11.2026 (Aufnahmezeit UTC).

| Aufnahmezeit | Blattpixel |
|---|---:|
| 20.10.2026 16:05:51 | 296048 |
| 22.10.2026 12:54:29 | 322092 |
| 22.10.2026 13:16:16 | 318932 |
| 22.10.2026 13:25:17 | 320484 |
| 24.10.2026 08:34:40 | 297882 |
| 24.10.2026 08:42:56 | 282043 |
| 24.10.2026 13:17:30 | 282469 |
| 25.10.2026 07:57:03 | 281656 |

Die Hochrechnung lautet: 100 × (aktuelle Pixel / vorherige Pixel − 1) / Zeitdifferenz in Tagen. Der ungeprüfte Wert für die Aufnahme vom 24.10.2026 um 08:42:56 beträgt etwa −926,2 % pro Tag. Er entsteht aus einer Änderung von knapp −5,32 % über rund 8,3 Minuten und ist keine gemessene biologische Tageswachstumsrate.

## Abnahme

- Referenzmasken und automatische Masken pixelweise vergleichen, IoU und relativen Flächenfehler dokumentieren.
- Kontrollierte Farbänderungen und Beleuchtungsvarianten mit erwarteten Reaktionen prüfen.
- Ungeeignete Wachstumsvergleiche anhand von Vergleichbarkeit und Zeitabständen ausschließen.
- Tests mit neuen, zuvor nicht für die Optimierung verwendeten Bildern wiederholen; bei der Prognose an späteren Aufnahmen prüfen.

## Testdokumentation

- [M2-Maskenvergleich](m2-computer-vision-pipeline-test.md)
- [M3-Funktionstest](m3-plant-health-assessment-test.md)
- [M3-Fototest und visueller Vergleich](m3-plant-health-assessment-photo-test.md)
