# BioBox · Gesundheitsbewertung der Basilikumserie

| Feld | Stand |
|---|---|
| Meilenstein | A-M3 · Gesundheitsbewertungssystem |
| Datum der Auswertung | 09.12.2026 |
| Datensatz | 10 Originalfotos von basil03, 16.01.–08.02.2025 |
| Software | `computer_vision_pipeline.py` 4.15.0 mit der bereitgestellten `health_assessment.py`, Scoring-Version 5.0.0 |

## 1 Ziel und Datensatz

Geprüft wurde, wie die berechneten Gesundheitswerte zu sichtbaren Veränderungen an denselben zehn Basilikumfotos aus dem M2-Test passen. Bewertet wurden Blattfarbe, Blattstellung und örtliche Auffälligkeiten. Die Sichtprüfung beschreibt die abgebildeten Merkmale in Worten. Eine unabhängige Messung der tatsächlichen Pflanzengesundheit lag nicht vor.

## 2 Durchführung

Die unveränderten Fotos wurden anhand der UTC-Zeit im Namen chronologisch verarbeitet. Der Downloadzusatz `(1)` wurde für die Zuordnung zur vorhandenen `comparison.csv` entfernt. Für M3 wurden keine Referenzmasken gezeichnet und keine Blattfarben künstlich verändert. Die Pipeline verwendet intern ihre automatische Blatterkennung. Die M2-Tabelle enthält Flächenmessungen; die M3-Tabelle verknüpft Sichtbefund und Gesundheitswerte über denselben Dateinamen.

Zum Wiederholen im BioBox-Projekt einen neuen Ausgabeordner verwenden:

```powershell
python computer_vision_pipeline.py images_labeled/images --output test-output/m3-fotos/results --new-reference
```

Der Rohwert beschreibt die sichtbare Farbänderung zur zugeordneten Referenz. Für den Anzeigewert berücksichtigt das Skript frühere geeignete Aufnahmen derselben Vergleichsgruppe. Sichtbefunde wie hängende Blätter beziehen sich dagegen auf das einzelne Foto. Die Referenzen wurden vom Programm automatisch gewählt und als vorläufig verwendet.

## 3 Ergebnis pro Aufnahme

Alle Daten in der Tabelle beziehen sich auf das Jahr 2025. Ein Strich kennzeichnet die Referenzaufnahme einer Gruppe.

| Foto | Sichtbefund | Referenz | Rohwert | Anzeigewert |
|---|---|---|---:|---:|
| 16.01. | Kompakter, grüner Bestand | 16.01. | – | – |
| 19.01. | Grüne Triebspitzen bei dunklerem Bild | 16.01. | 99,4 | 99,4 |
| 21.01. | Höhere Triebe, dichteres Blattwerk | 16.01. | 99,9 | 99,7 |
| 24.01. | Einzelne Blätter hängen über den Rand | 24.01. | – | – |
| 26.01. | Helle obere Triebe, einzelnes Randblatt | 24.01. | 99,8 | 99,8 |
| 29.01. | Grüne Krone bei dunkler Aufnahme | 24.01. | 99,8 | 99,8 |
| 31.01. | Einzelne gelbgrüne untere Blätter | 24.01. | 95,7 | 97,6 |
| 03.02. | Untere Blätter stärker nach unten gebogen | 16.01. | 98,9 | 98,9 |
| 05.02. | Breiter Bestand mit lokalen helleren Stellen | 16.01. | 100,0 | 99,6 |
| 08.02. | Hängende Blätter an mehreren Randtrieben | 16.01. | 99,3 | 99,4 |

**16.01.2025 · Kompakter, grüner Bestand.** Die jungen Triebe stehen dicht über dem Topfrand. Die oberen Blätter wirken hellgrün. Eine größere braune Blattfläche ist nicht erkennbar. Die helle Aufnahme legt den Ausgangszustand der ersten Vergleichsgruppe fest. Für das Referenzfoto selbst berechnet BioBox keinen Score.

**19.01.2025 · Grüne Triebspitzen bei dunklerem Bild.** Vor der grauen Wand heben sich mehrere aufrechte Triebe ab. Die Blattflächen wirken dunkler als am 16. Januar. Auch Wand und Topf sind dunkler abgebildet. Zur Referenz vom 16. Januar bleibt der Farbindex hoch. Der Helligkeitsunterschied des gesamten Fotos allein reicht für eine Bewertung der Blattfarbe nicht aus.

**21.01.2025 · Höhere Triebe, dichteres Blattwerk.** Links und in der Mitte sind mehrere Blattpaare übereinander sichtbar. Die Spitzen stehen aufrecht. Im unteren Bestand liegen viele Blätter im Schatten. Für den Farbvergleich wurden nur ausreichend vergleichbare Bildbereiche berücksichtigt. Die dort gemessenen Farben liegen nahe an der Referenz.

**24.01.2025 · Einzelne Blätter hängen über den Rand.** Vorne links reichen mehrere Blätter unter den Topfrand. Das längste zeigt nach unten. Die höheren Triebe stehen aufrecht und tragen überwiegend grüne Blätter. Die Pipeline eröffnete hier eine zweite Vergleichsgruppe. Das Foto dokumentiert die sichtbare Blattstellung, erhält als neue Referenz aber keinen Zahlenwert.

**26.01.2025 · Helle obere Triebe, einzelnes Randblatt.** Die oberen Blattpaare erscheinen hellgrün vor der hellen Wand. Am rechten Topfrand biegt sich ein einzelnes Blatt nach unten. Der Vergleich mit dem 24. Januar war in ausgewählten Bildbereichen möglich. Die geänderte Helligkeit und die Stellung eines Randblatts sind beim Lesen des hohen Scores zu berücksichtigen.

**29.01.2025 · Grüne Krone bei dunkler Aufnahme.** Mehrere hohe Triebe sind an ihren Blattpaaren zu erkennen. Der untere Bestand liegt im Schatten. Das Bild ist insgesamt dunkler als am 26. Januar. Der Teilvergleich mit dem 24. Januar ergibt einen hohen Index. Dunkle Bereiche am Topfrand lassen sich auf dem Foto nur eingeschränkt beurteilen.

**31.01.2025 · Einzelne gelbgrüne untere Blätter.** Unter den grünen Triebspitzen fallen vorne links und rechts am Topfrand einzelne gelbgrüne Blätter auf. Der größte Teil der sichtbaren Krone erscheint weiterhin grün. Dies ist der niedrigste Rohwert der Serie. Die Teilwerte für Gelb (87,8) und Sättigung (86,9) sinken. Das Skript vermerkt eine noch zu bestätigende Veränderung.

**03.02.2025 · Untere Blätter stärker nach unten gebogen.** Vorne in der Mitte und rechts reichen mehrere hellere, gebogene Blätter bis an den Topfrand. Im oberen Bestand bleiben aufrechte grüne Triebspitzen erkennbar. Das Skript ordnet das Foto wieder der Referenz vom 16. Januar zu. Der hohe Farbscore kann zusammen mit deutlich gebogenen Einzelblättern auftreten.

**05.02.2025 · Breiter Bestand mit lokalen helleren Stellen.** Die äußeren Triebe reichen seitlich weit über den Topf hinaus. Rechts unten fallen einzelne gelbgrüne Blattflächen mit dunkleren Punkten auf. Der Rohwert erreicht 100,0. Die lokalen Stellen sind im Detailbild sichtbar, während die verglichenen Farbmerkmale des Bestands nahe an der Referenz liegen.

**08.02.2025 · Hängende Blätter an mehreren Randtrieben.** Links und rechts zeigen mehrere äußere Blätter nach unten. Am vorderen rechten Topfrand ist eine kleine bräunliche Stelle sichtbar. Die oberen Triebe sind weiterhin überwiegend grün. Der Anzeigewert bleibt hoch. Die Blattstellung und die kleine Stelle am Rand sind im Foto deutlicher zu erkennen, als der einzelne Zahlenwert vermittelt.

## 4 Einordnung

Acht Aufnahmen erhielten einen Anzeigewert zwischen 97,6 und 99,8 Punkten. Die Aufnahmen vom 16. und 24. Januar dienten als Referenzen. Am 31. Januar wurden 95,7 Punkte als Rohwert und 97,6 Punkte als Anzeigewert berechnet. Hier passt der Rückgang des Gelb-Teilwerts zu einzelnen sichtbar gelbgrünen Blättern. Am 8. Februar lag der Anzeigewert bei 99,4 Punkten, obwohl an den Rändern mehrere Blätter hängen. Die Serie zeigt damit, welche sichtbaren Merkmale sich im relativen Farbindex wiederfinden und welche zusätzlich im Foto beurteilt werden müssen. Die Daten erlauben keine Angabe einer diagnostischen Trefferquote.

## 5 Dateien

- [Bildbericht mit Originalfotos und Detailausschnitten](BioBox_M3_Gesundheitsbewertung_Bildbericht.pdf)
- [CSV mit Sichtbefund und Skriptwerten](../images_labeled/health_comparison.csv)
