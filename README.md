# Proberaum

Proben-App für die Band. Jeder öffnet einen Song auf Handy oder Tablet, schaltet sein eigenes Instrument stumm und spielt mit –
auch langsamer oder in einer anderen Tonart. Läuft im Browser, ohne App Store, und nach dem ersten Öffnen auch ohne Internet.

![Songliste, Mischpult und Song anlegen](docs/bilder.png)

**App öffnen:** https://guitoli1.github.io/Proberaum/ · **Anleitung für die Band:** [Anleitung.pdf](Anleitung.pdf)

## Einmal einrichten (jeder in der Band)

1. Adresse der App auf dem Handy öffnen.
2. iPhone und iPad: in Safari **Teilen → Zum Home-Bildschirm**. Android: im Chrome-Menü **App installieren**.
   So bleiben die Songs dauerhaft gespeichert.
3. Die App vom Home-Bildschirm aus starten und unter **Was spielst du?** das eigene Instrument wählen.

## Einen Song anlegen (macht einer für alle)

1. Einzelspuren besorgen:
   - eigene Aufnahme: in Logic **Ablage → Exportieren → Alle Spuren als Audiodateien**
   - fertiger Song: in Logic den **Stem Splitter** auf die Region anwenden und die Spuren ebenso exportieren
2. In der App **Song anlegen**, alle Dateien auf einmal auswählen. Instrumente, Tempo und Tonart erkennt die App selbst.
3. Kurz prüfen, bei Bedarf Akkorde und Text dazuschreiben, speichern.
4. **Weitergeben** packt alles in eine Datei. Die schickst du per AirDrop, WhatsApp oder über die Cloud an die Band.
   Die anderen tippen auf **Songpaket öffnen**.

MP3 oder AAC halten das Paket klein, etwa 8 MB je Spur. WAV geht auch. Alle Spuren sollten gleich lang sein und dasselbe Format haben,
sonst können sie ein paar Millisekunden auseinanderliegen.

## Proben

| Element | Wirkung |
|---|---|
| **Ich spiele … / Anhören** | dein Instrument aus oder wieder an |
| **Regler und Lautsprecher** | Lautstärke und Stummschaltung jeder Spur. Tippen auf den Namen: nur diese Spur anhören |
| **Tempo** | in Schritten von 5 %, ohne dass sich die Tonhöhe ändert. Tippen auf den Wert stellt das Original ein |
| **Tonart** | in Halbtönen. Das Schlagzeug bleibt, wie es ist |
| **Stellen** | Strophe, Refrain, Solo … merken und anspringen. Lange drücken zum Umbenennen oder Löschen |
| **Loop** | mit dem Finger über den Verlauf wischen: Die Stelle wiederholt sich endlos. Anfang und Ende lassen sich in Zehntelsekunden einstellen. Über die drei Punkte: ganze Strophe oder Refrain, 4 oder 8 Takte, nach Gehör, oder jede Runde 2 % schneller |
| **Einzähler** | vier Schläge vor dem Start |

Ein Fußpedal zum Umblättern (Bild auf / Bild ab) springt zwischen den Stellen, die Leertaste startet und stoppt.

## Wo liegt die Musik?

Nur auf den Geräten der Band. Die App enthält keine Songs und lädt nichts ins Internet. In diesem Repo liegt nur das Programm, bitte
keine Aufnahmen hineinlegen.

## Technik

Reines HTML, CSS und JavaScript ohne Bauschritt. `engine.js` mischt die Spuren im AudioWorklet, Tempo und Tonhöhe ändert
[Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch) (MIT). Schriften: Permanent Marker (Apache 2.0), Barlow Semi Condensed (OFL).
Veröffentlicht über GitHub Pages: *Settings → Pages → Deploy from a branch → main*.
