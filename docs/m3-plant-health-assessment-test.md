# BioBox · Prüfung des Pflanzen-Gesundheitsscores

| Feld | Stand |
|---|---|
| Meilenstein | A-M3 · Gesundheitsbewertungssystem |
| Version | 1.0 |
| Datum | 09.12.2026 |
| Software | `computer_vision_pipeline.py` (4.15.0), `health_assessment.py` (5.0.0) |
| Bezugsdokumente | [M3 · Gesundheitsbewertung](m3-plant-health-assessment.md), [M2 · Prüfung der Blattmasken](m2-computer-vision-pipeline-test.md) |

## 1 Ziel und Datensatz

Geprüft wurde, ob der Gesundheitsindex sinkt, wenn auf demselben Basilikumfoto ein größerer Teil der sichtbaren Blattfläche gelb oder braun erscheint. Ausgewertet wurden der Rohwert einer Aufnahme (`health_score_raw`) und der zeitlich geglättete Wert für die Anzeige (`health_score`). Beide Werte liegen zwischen 0 und 100 Punkten.

Verwendet wurden die zehn Basilikumfotos vom 16. Januar bis zum 8. Februar 2025 und die geprüften Blattmasken aus dem M2-Test. Jede Aufnahme diente als eigene Referenz. Die Masken legten fest, welche Pixel für den Versuch eingefärbt werden durften.

## 2 Vorbereitung und Prüfkriterien

Für jedes Original wurden zwei getrennte Bildfolgen erzeugt, eine für Gelb und eine für Braun. Als erste Vergleichsaufnahme wurde jeweils eine unveränderte Kopie verwendet. Dadurch ließ sich prüfen, welchen Wert der Vergleich zweier identischer Bilder ergibt. Die Referenzaufnahme selbst erhält im normalen Betrieb keinen Messwert.

Anschließend wurden 10 % und danach 30 % der markierten Blattpixel eingefärbt. Die Auswahl erfolgte auf der Arbeitsauflösung zeilenweise von oben nach unten. Die 30-%-Fläche enthielt damit alle zuvor eingefärbten Pixel. Hintergrund, Kameraperspektive und Blattmaske blieben in allen drei Stufen gleich.

| Variante | Änderung im HSV-Farbraum von OpenCV |
|---|---|
| Gelb | Farbton auf 28 und Sättigung auf 180 gesetzt. Die Helligkeit jedes Pixels blieb erhalten. |
| Braun | Farbton auf 12 und Sättigung auf 180 gesetzt. Die Helligkeit jedes Pixels wurde mit 0,60 multipliziert. |

Für jede Bildfolge wurden Zeitabstände von jeweils 24 Stunden simuliert. Jede Folge begann mit einer leeren Messhistorie. Die Prozentangaben beziehen sich auf den Anteil der bearbeiteten Blattpixel.

| Prüfung | Erwartetes Ergebnis je Foto |
|---|---|
| Unveränderte Vergleichskopie | Rohwert von 100 Punkten mit einer Toleranz von 0,01 Punkten |
| Gelbe Verfärbung | Rohwert und Anzeigewert sinken jeweils von 0 % über 10 % auf 30 % |
| Braune Verfärbung | Rohwert und Anzeigewert sinken jeweils von 0 % über 10 % auf 30 % |

Ein fehlender Wert zählt bei der jeweiligen Prüfung als nicht bestanden.

## 3 Automatischer Vergleich

Die vorhandenen Ordner `images_labeled/images/` und `images_labeled/labels/` aus dem M2-Test werden weiterverwendet. Im Projektordner wird die Pipeline wie gewohnt gestartet:

```powershell
python computer_vision_pipeline.py
```

Der M3-Test verwendet dieselben Funktionen wie die Gesundheitsbewertung der BioBox. `health_features` vergleicht die Blattfarben mit der Referenz. `assess_health` berechnet den Rohwert. `health_history` berücksichtigt die früheren Werte der jeweiligen Folge für den Anzeigewert. Die eingefärbten Kopien werden nur im Arbeitsspeicher verarbeitet.

Im Terminal erscheinen pro Originalfoto eine Zeile für Gelb und eine für Braun. Die drei Zahlen hinter `raw` und `reported` entsprechen jeweils 0 %, 10 % und 30 % Verfärbung. Am Ende nennen fünf Zeilen mit `Health response` die Anzahl der bestandenen Prüfungen.

## 4 Ergebnis der zehn Aufnahmen

Bei allen zehn Fotos erreichte die unveränderte Vergleichskopie 100,00 Punkte. Sowohl bei Gelb als auch bei Braun sanken Rohwert und Anzeigewert bei jedem Foto mit jeder Stufe. Alle fünf Prüfkriterien wurden damit bei zehn von zehn Aufnahmen erfüllt.

| Farbe | Rohwert bei 10 % | Rohwert bei 30 % | Anzeigewert bei 10 % | Anzeigewert bei 30 % |
|---|---:|---:|---:|---:|
| Gelb | 88,23 | 54,05 | 96,06 | 70,94 |
| Braun | 60,86 | 35,84 | 87,08 | 55,98 |

Mittelwerte in Punkten auf der Skala von 0 bis 100. In der simulierten Folge fiel der Anzeigewert langsamer als der Rohwert, weil frühere Beobachtungen in die Glättung eingehen.

### Einzelwerte

| Aufnahme (UTC) | Farbe | Rohwert bei 10 % | Rohwert bei 30 % | Anzeigewert bei 10 % | Anzeigewert bei 30 % |
|---|---|---:|---:|---:|---:|
| 16.01.2025 | Gelb | 96,24 | 58,42 | 98,22 | 73,54 |
| 16.01.2025 | Braun | 59,44 | 35,65 | 86,62 | 54,28 |
| 19.01.2025 | Gelb | 88,27 | 54,76 | 96,13 | 73,13 |
| 19.01.2025 | Braun | 64,63 | 37,29 | 88,33 | 59,50 |
| 21.01.2025 | Gelb | 88,09 | 55,30 | 96,07 | 73,39 |
| 21.01.2025 | Braun | 63,40 | 37,15 | 87,92 | 59,21 |
| 24.01.2025 | Gelb | 83,12 | 54,68 | 94,43 | 72,21 |
| 24.01.2025 | Braun | 61,08 | 36,85 | 87,16 | 58,66 |
| 26.01.2025 | Gelb | 90,77 | 52,02 | 96,95 | 68,93 |
| 26.01.2025 | Braun | 58,68 | 35,19 | 86,36 | 53,89 |
| 29.01.2025 | Gelb | 89,03 | 54,07 | 96,38 | 72,87 |
| 29.01.2025 | Braun | 65,71 | 36,96 | 88,69 | 59,50 |
| 31.01.2025 | Gelb | 91,49 | 58,41 | 97,19 | 72,99 |
| 31.01.2025 | Braun | 61,29 | 35,56 | 87,22 | 54,49 |
| 03.02.2025 | Gelb | 88,09 | 49,41 | 96,07 | 66,93 |
| 03.02.2025 | Braun | 59,13 | 34,04 | 86,51 | 53,24 |
| 05.02.2025 | Gelb | 87,83 | 54,30 | 95,98 | 69,92 |
| 05.02.2025 | Braun | 59,01 | 35,84 | 86,47 | 54,34 |
| 08.02.2025 | Gelb | 79,39 | 49,14 | 93,20 | 65,51 |
| 08.02.2025 | Braun | 56,22 | 33,87 | 85,55 | 52,72 |

### Einordnung

Bei der Aufnahme vom 16. Januar sank der Rohwert bei brauner Verfärbung von 100,00 über 59,44 auf 35,65 Punkte. Der Anzeigewert sank über 86,62 auf 54,28 Punkte. Daran wird sichtbar, wie die zeitliche Glättung frühere Beobachtungen berücksichtigt.

Der Versuch zeigt, dass der Index unter den festgelegten Bedingungen auf zunehmende sichtbare Verfärbung reagiert. Für eine Aussage zur tatsächlichen Pflanzengesundheit wären unabhängige fachliche Bewertungen der Pflanzen erforderlich.

## Zuordnung zum erweiterten Zielplan

Dieser dokumentierte Versuch ist Teil von [A-M5 – Algorithmusvalidierung mit Testdaten](m5-algorithm-validation.md). Die Ergebnisse bleiben dem jeweiligen Testlauf zugeordnet. Der Abgleich mit der realen BioBox ist in [A-M6](m6-real-data-integration.md) vorgesehen.
