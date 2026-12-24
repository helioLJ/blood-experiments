# Credits

Compositions by Ludwig van Beethoven (1770–1827), in the public domain.
The digital editions (LilyPond and MIDI) come from the [Mutopia Project](https://www.mutopiaproject.org).
The original files are in `midi/`. Licenses checked on each piece's page and in its `.ly` file on 2026-12-23.

| Piece | Digital edition by | Printed source | License | Page |
|---|---|---|---|---|
| Für Elise, WoO 59 | Stelios Samelis | Breitkopf & Härtel, 1888 | Public domain | [931](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=931) |
| Moonlight Sonata, Op. 27 No. 2, 1st and 3rd mvts. | Stewart Holmes | Berners, 1908 (ed. A. Winterberger) | [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/) | [276](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=276) |
| Pathétique Sonata, Op. 13, 3rd mvt. | Chris Sawer | Berners, 1908 (ed. A. Winterberger) | Public domain | [296](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=296) |

## What was changed

`tools/convert.py` reads the MIDI files and generates `web/pieces.js`. No note is invented.

- Für Elise: the repeats were unfolded (LilyPond's MIDI plays both endings back to back).
- Moonlight, 3rd movement: the exposition plays once (without the 1st ending, measure 65).
- Dynamics and tempo per section were annotated by hand in the converter, because the MIDI has constant velocity.
- The contrast between loud and soft was widened in the converter, and each piece has its own volume gain.
- Rubato, phrase crescendos, melody voicing, accents and pedal are computed in `score.blood`.

The adapted versions of the two Moonlight movements (their data in `web/pieces.js`)
keep the original CC BY-SA 2.5 license, with the attribution above.
The sound is synthesized in `synth.blood`; there are no recorded samples.
