# BioBox · Vergleich der sichtbaren Blattfläche

| Feld | Stand |
|---|---|
| Dokument-ID | BB-REF-MERKMALE-002 |
| Meilenstein | A-M2 · Computer-Vision-Pipeline |
| Version | 1.0 |
| Datum | 07.12.2026 |
| Software | `computer_vision_pipeline.py` |
| Bezugsdokument | BB-REF-MERKMALE-001 · Computer-Vision-Pipeline und Merkmalsverzeichnis |

## 1 Ziel und Datensatz

Der Vergleich prüft, wie gut BioBox die sichtbare Blattfläche auf einem Foto erkennt. Dazu werden zwei Masken pixelweise verglichen. Die Referenzmaske enthält die geprüften Labels. Die zweite Maske erzeugt BioBox direkt aus dem Originalfoto.

Die Testreihe umfasst zehn Basilikumaufnahmen aus derselben Kameraperspektive vom 16. Januar bis zum 8. Februar 2025. In der Referenzmaske steht Weiß für sichtbare Blattfläche. Hintergrund, Topf und erkennbare Stängel sind schwarz. Wo sich Blätter überdecken, zählt jeder sichtbare Pixel einmal.

## 2 Prüfung der Referenzmasken

Für jedes Originalfoto wurde der Pflanzenbereich eingegrenzt und es wurden Beispielpixel auf Blättern markiert. OpenCV GrabCut erzeugte daraus eine zweite Segmentierung, unabhängig von der BioBox-Erkennung. Bei abweichenden Stellen wurden die ursprünglichen Labels mit dem Foto verglichen. Entfernt wurden Pixel, die GrabCut dem Hintergrund zuordnete und die im Original nahezu farbneutral oder im Topfbereich sehr dunkel waren.

Insgesamt wurden 47.777 Pixel entfernt. Das entspricht 2,17 % der zuvor markierten Blattfläche. Bei einer Sichtprüfung von drei zufällig ausgewählten entfernten Pixeln je Foto waren 22 der 30 Stellen als Hintergrund oder Stängel erkennbar. Acht Stellen blieben an unscharfen Kanten unklar. Die Stichprobe beschreibt ausschließlich die entfernten Pixel. Der Bildbericht `BioBox_label_review.pdf` zeigt für jede Aufnahme das Original, die überarbeitete Maske und die drei vergrößerten Prüfpunkte.

## 3 Automatischer Vergleich

Den Ordner `images_labeled` aus dem geprüften Datensatz neben `computer_vision_pipeline.py` ablegen. Die Zuordnung erfolgt über denselben Dateinamenstamm. Beispiel für das erste Bild:

```text
images_labeled/images/basil03_20250116T120005Z.webp
images_labeled/labels/basil03_20250116T120005Z_label.png
```

Foto und Maske müssen dieselbe Auflösung haben. Die PNG-Maske enthält nur die Werte 0 und 255 oder 0 und 1. Im Projektordner wie gewohnt starten:

```powershell
python computer_vision_pipeline.py
```

Die Pipeline führt den Vergleich automatisch aus. Im Terminal erscheint je Bild die Referenzfläche, die erkannte Fläche und deren Überlappung. Bei einem fehlenden oder mehrdeutigen Bildnamen oder einer ungültigen Maske meldet die Pipeline den Grund und überspringt dieses Paar. Die Zusammenfassung nennt die Anzahl der tatsächlich verglichenen Fotos.

## 4 Ergebnis der zehn Aufnahmen

| Kennzahl | Berechnung je Foto | Mittelwert |
|---|---|---:|
| Überlappung (Intersection over Union, IoU) | In beiden Masken markierte Pixel geteilt durch alle Pixel, die mindestens eine Maske markiert | 90,65 % |
| Absoluter relativer Flächenfehler | Betrag der Differenz zwischen erkannter Fläche und Referenzfläche, geteilt durch die Referenzfläche | 9,34 % |

Jedes Foto hat bei der Mittelwertbildung dasselbe Gewicht. Bei der Aufnahme vom 16. Januar enthält das geprüfte Label 102.726 Blattpixel. BioBox erkennt 113.479 Pixel. Die Überlappung beträgt 90,44 %. Die IoU berücksichtigt auch die Lage der Pixel. Zwei gleich große Masken können deshalb eine geringe Überlappung haben.

Die Ergebnisse gelten für die sichtbare Blattfläche dieser Serie. Aussagen zur Erkennungsqualität aus anderen Kamerawinkeln erfordern weitere Aufnahmen mit separat geprüften Referenzmasken.

## Zuordnung zum erweiterten Zielplan

Dieser dokumentierte Versuch ist Teil von [A-M5 – Algorithmusvalidierung mit Testdaten](m5-algorithm-validation.md). Die Ergebnisse bleiben dem jeweiligen Testlauf zugeordnet. Der Abgleich mit der realen BioBox ist in [A-M6](m6-real-data-integration.md) vorgesehen.
