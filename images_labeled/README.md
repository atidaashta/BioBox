# BioBox · Vergleich der sichtbaren Blattfläche

Die zehn Originalaufnahmen in `images/` bilden eine Zeitreihe vom 16. Januar bis 8. Februar 2025 aus einer festen Perspektive. Zu jedem Foto gehört in `labels/` eine PNG-Datei mit demselben Stamm und dem Zusatz `_label`. Alle Masken haben dieselbe Auflösung wie das zugehörige Foto. Weiß markiert sichtbare Blattflächen. Schwarz markiert Hintergrund, Topf und erkennbare Stängel. Überlappende Blattflächen zählen einmal.

## Entstehung der Labels

Die Masken wurden unabhängig vom BioBox-Detektor halbautomatisch erstellt. Für jedes Foto wurde der Pflanzenbereich eingegrenzt. Eine separate Farbauswahl lieferte eine erste Maske. Nach Sichtkontrolle an den Originalaufnahmen wurden sichtbare Stängel und einzelne Blattspitzen korrigiert. Besonders in dichten, beschatteten Bereichen können Zuordnungen unsicher sein. Die Serie eignet sich als Vorprüfung. Für den Meilenstein sind zusätzlich handsegmentierte Referenzbilder vorgesehen.

## Verwendung

`compare_labels.py` liegt im Projektordner neben `computer_vision_pipeline.py` und dem Ordner `images_labeled`. Im vorhandenen Python-Umfeld des BioBox-Projekts ausführen.

```powershell
python compare_labels.py
```

Das Skript übergibt ausschließlich die Originalfotos an die vorhandene BioBox-Pipeline. Diese schreibt ihre automatischen Masken in einen temporären Ordner. Das Skript prüft Bildname, Prüfsumme, Maskenquelle, Abmessungen und Pixelzahl. Anschließend schreibt es die Ergebnisse nach `images_labeled/comparison.csv`. Für bereits gespeicherte Ergebnisse eignet sich `python compare_labels.py --results results`, sofern sie aus genau diesen Originaldateien stammen und dieselben Bildkoordinaten verwenden.

## Ergebnisdatei

Jede CSV-Zeile enthält den Bildnamen, Referenz- und Detektionsfläche in Pixeln, übersehene und zusätzlich erkannte Pixel, absoluten Flächenfehler, prozentualen Flächenfehler und die Maskenüberlappung (IoU). Der prozentuale Fehler bezieht sich auf die Referenzfläche. Die IoU teilt die gemeinsame Fläche durch die Fläche, die mindestens eine der beiden Masken markiert. Das Terminal zeigt Mittelwerte über alle ausgewerteten Fotos. Bei einer leeren Referenz bleibt der prozentuale Fehler leer. Zwei leere Masken gelten als vollständig übereinstimmend.

Die mitgelieferte CSV stammt aus einem separaten Lauf des automatischen Blattmasken-Schritts der bereitgestellten Pipeline (4.15.0) auf den WebP-Originalen. Ein neuer Lauf ersetzt die CSV durch die Ergebnisse der lokal installierten Projektversion.
