# Proberaum

Proben-App für die Band. Jeder öffnet einen Song auf Handy oder Tablet, schaltet sein eigenes Instrument stumm und spielt mit –
auch langsamer oder in einer anderen Tonart. Läuft im Browser, ohne App Store, und nach dem ersten Öffnen auch ohne Internet.

![Songliste, Mischpult, Klick und Takte](docs/bilder.png)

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
3. **Takte prüfen**: Song abspielen und einmal auf die Eins tippen. Danach passen Klick, Einzähler und Loops.
4. Bei Bedarf Akkorde und Text dazuschreiben, speichern.
5. **Weitergeben** packt den Song in eine Datei, **Setliste weitergeben** in der Songliste alle Songs zusammen. Die Datei schickst du
   per AirDrop, WhatsApp oder über die Cloud an die Band. Die anderen tippen auf **Songpaket öffnen**.

WAV-Spuren werden beim Weitergeben zu MP3 verkleinert (Stereo 192, Mono 112 kbit/s), auch auf dem eigenen Gerät. Die Originale in Logic
bleiben unberührt. Kommt ein Song ein zweites Mal, ersetzt er den alten, und jeder behält seine Lautstärken und Loops.

Alle Spuren sollten gleich lang sein und dasselbe Format haben,
sonst können sie ein paar Millisekunden auseinanderliegen.

## Proben

| Element | Wirkung |
|---|---|
| **Ich spiele … / Anhören** | dein Instrument aus oder wieder an |
| **Regler und Lautsprecher** | Lautstärke und Stummschaltung jeder Spur. Tippen auf den Namen: nur diese Spur anhören |
| **Tempo** | in Schritten von 5 %, ohne dass sich die Tonhöhe ändert. Tippen auf den Wert stellt das Original ein |
| **Tonart** | in Halbtönen. Das Schlagzeug bleibt, wie es ist |
| **Stellen** | Strophe, Refrain, Solo … merken und anspringen. Lange drücken zum Umbenennen oder Löschen |
| **Loop** | mit dem Finger über den Verlauf wischen: Die Stelle wiederholt sich endlos. Anfang und Ende rasten auf ganze Takte ein. Über die drei Punkte: ganze Strophe oder Refrain, 4 oder 8 Takte, nach Gehör, jede Runde 2 % schneller, oder das Einrasten ausschalten (dann in Zehntelsekunden) |
| **Klick** | eigener Kanal unten im Pult, läuft durch den ganzen Song mit. Tippen auf den Namen: Eins, Taktart und Tempo richtigstellen |
| **Einzähler** | ein Takt vor dem Start, passend zur Stelle im Song |

Ein Fußpedal zum Umblättern (Bild auf / Bild ab) springt zwischen den Stellen, die Leertaste startet und stoppt.

## Wo liegt die Musik?

Nur auf den Geräten der Band. Die App enthält keine Songs und lädt nichts ins Internet. In diesem Repo liegt nur das Programm, bitte
keine Aufnahmen hineinlegen.

## Technik

Reines HTML, CSS und JavaScript ohne Bauschritt. `engine.js` mischt die Spuren im AudioWorklet, Tempo und Tonhöhe ändert
[Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch) (MIT). `takt.js` sucht Tempo, Schläge und die Eins, auch bei
Aufnahmen ohne Klick. `klein.js` verkleinert Spuren im Hintergrund mit
[wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders) (MIT) und [LAME](https://lame.sourceforge.io) (LGPL).
Vor jeder verkleinerten Spur steht ein kurzes Suchzeichen (`vorlauf.js`), damit alle Spuren nach dem Entpacken genau übereinanderliegen.
 Schriften: Permanent Marker (Apache 2.0), Barlow Semi Condensed (OFL).
Veröffentlicht über GitHub Pages: *Settings → Pages → Deploy from a branch → main*.
