#!/usr/bin/env python3
"""MIDI (Mutopia) -> compact binary format embedded in the page (web/pieces.js).

Usage: python3 -I tools/convert.py midi web/pieces.js

The converter does NOT invent notes: it only reads the MIDI, unfolds repeats (LilyPond does not)
and writes down what the score says and the MIDI lost: dynamics per section and tempo. Expression
(rubato, melody slightly ahead, pedal) is computed later, in Blood (score.blood).

Format (little-endian): "PNO1", u16 notes, u16 marks, u16 ticks_measure, u16 ticks_pickup,
u8 pedal_style, u8 flags, u8 rubato (thousandths), u8 measures_per_phrase, u16 gain*100;
marks: u32 tick, u16 bpm*10;  notes: u32 tick, u16 duration, u8 pitch, u8 velocity (0-255), u8 hand.
96 ticks = 1 quarter note.
"""
import base64, struct, sys
from pathlib import Path

TPQ = 96

def vlq(d, i):
    v = 0
    while True:
        b = d[i]; i += 1
        v = v << 7 | b & 127
        if b < 128:
            return v, i

def le_midi(path):
    """Returns [(start_tick_q, duration_q, pitch, hand)] in quarter notes. hand: 0 right, 1 left."""
    d = Path(path).read_bytes()
    assert d[:4] == b"MThd"
    ntr, div = struct.unpack(">HH", d[10:14])
    i, notes, trail_musical = 14, [], 0
    for _ in range(ntr):
        assert d[i:i + 4] == b"MTrk"
        size = struct.unpack(">I", d[i + 4:i + 8])[0]
        j = i + 8; i = j + size
        tick, status, open, mine = 0, 0, {}, []
        while j < i:
            dt, j = vlq(d, j); tick += dt
            if d[j] & 128:
                status = d[j]; j += 1
            if status == 255:
                j += 1; n, j = vlq(d, j); j += n
            elif status in (240, 247):
                n, j = vlq(d, j); j += n
            else:
                kind = status >> 4; a = d[j]; j += 1
                v = 0
                if kind not in (12, 13):
                    v = d[j]; j += 1
                if kind == 9 and v:
                    open[a] = tick
                elif kind in (8, 9) and a in open:
                    ini = open.pop(a)
                    mine.append((ini / div, (tick - ini) / div, a))
        assert not open, f"stuck notes in {path}"
        if mine:
            notes += [(t, dur, a, trail_musical) for t, dur, a in mine]
            trail_musical += 1
    assert trail_musical == 2, "expected two hands"
    return sorted(notes, key=lambda n: (n[0], n[3], n[2]))

def interpolate(key_points, x):
    if x <= key_points[0][0]:
        return key_points[0][1]
    for (a, va), (b, vb) in zip(key_points, key_points[1:]):
        if a <= x <= b:
            return va + (vb - va) * (x - a) / (b - a) if b > a else vb
    return key_points[-1][1]

def convert(p, folder):
    source = le_midi(folder / p["midi"])
    measure, pickup = p["measure"], p["pickup"]
    end = max(t + d for t, d, _, _ in source)
    stretches = p.get("stretches") or [(0, None)]
    output, marks, cursor = [], [], 0.0
    # position in the score (in measures, 1 = first complete one) of a source tick
    bar = lambda q: 1 + (q - pickup) / measure
    for ini, until in stretches:
        until = end + 1 if until is None else until
        # tempo: one mark at the start of the stretch, at each key point and at its end
        points = [ini] + [pickup + (b - 1) * measure for b, _ in p["pace"]]
        for q in sorted({x for x in points if ini <= x < until}):
            marks.append((cursor + q - ini, interpolate(p["pace"], bar(q))))
        for t, d, a, hand in source:
            if ini <= t < until:
                # Opens the fan: piano gets softer and forte gets louder.
                level = min(0.95, max(0.16, 0.5 + (interpolate(p["dynamics"], bar(t)) - 0.5) * 1.45))
                output.append((cursor + t - ini, d, a, level, hand))
        cursor += min(until, end) - ini
    output.sort(key=lambda n: (round(n[0] * TPQ), n[4], n[2]))
    raw = b"PNO1" + struct.pack("<HHHHBBBB", len(output), len(marks), round(measure * TPQ),
        round(pickup * TPQ), p["pedal"], p["flags"], p["rubato"], p["phrase"])
    raw += struct.pack("<H", round(p["gain"] * 100))
    for q, bpm in marks:
        raw += struct.pack("<IH", round(q * TPQ), round(bpm * 10))
    for t, d, a, level, hand in output:
        assert 21 <= a <= 108
        raw += struct.pack("<IHBBB", round(t * TPQ), max(1, min(65535, round(d * TPQ))), a,
                             round(level * 255), hand)
    nominal = cursor * 60 / (sum(b for _, b in marks) / len(marks))
    print(f"{p['name']:<28} source {len(source):5} notes -> {len(output):5} | {cursor:7.1f} quarter notes, "
          f"~{int(nominal // 60)}:{int(nominal % 60):02} | {len(raw)} bytes")
    print("    first:", " ".join(f"{n[2]}" for n in output[:12]),
          "| last:", " ".join(str(n[2]) for n in output[-6:]))
    return raw

# pedal_style: 0 none, 1 changes at each new bass, 2 per measure when there is an arpeggio in the bass,
#              3 only on accented chords and long basses
# flags: 1 = melody only on the right hand's long notes (there are triplets underneath)
#        2 = short chords are sforzandos
PIECES = [
    dict(id="elise", gain=2.75, name="Für Elise", sub="Bagatelle in A minor, WoO 59", midi="fur_Elise_WoO59.mid",
         measure=1.5, pickup=0.5, pedal=2, flags=0, rubato=55, phrase=4,
         # form with repeats: A A(2nd ending) B B(2nd ending) and the rest. Positions in quarter notes.
         stretches=[(0, 11), (11, 12), (0, 11), (12, 13.5), (13.5, 33), (33, 34.5), (13.5, 33), (34.5, None)],
         pace=[(1, 66), (21, 66), (23, 68), (30, 64), (36, 62), (40, 66), (58, 66), (60, 70), (76, 72), (80, 60), (86, 66), (100, 62)],
         dynamics=[(1, .36), (8, .38), (9, .46), (13, .42), (16, .34), (23, .40), (25, .54), (32, .60), (36, .50), (40, .36),
                   (57, .38), (59, .42), (66, .64), (70, .52), (73, .68), (76, .50), (79, .70), (82, .44), (87, .36), (105, .30)]),
    dict(id="moonlight1", gain=3.6, name="Moonlight Sonata", sub="1st movement, Adagio sostenuto, Op. 27 n. 2", midi="moonlight1.mid",
         measure=4, pickup=0, pedal=1, flags=1, rubato=60, phrase=4,
         pace=[(1, 50), (5, 52), (23, 52), (28, 55), (38, 53), (41, 50), (43, 52), (60, 51), (66, 48), (69, 44)],
         dynamics=[(1, .30), (5, .34), (15, .38), (23, .36), (28, .42), (32, .52), (36, .46), (40, .32), (43, .36),
                   (55, .44), (60, .34), (69, .24)]),
    dict(id="pathetique3", gain=1.45, name="Pathétique Sonata", sub="3rd movement, Rondo, Op. 13", midi="pathetique-3.mid",
         measure=4, pickup=0, pedal=3, flags=0, rubato=25, phrase=4,
         pace=[(1, 188), (25, 192), (44, 196), (60, 188), (80, 190), (120, 186), (170, 196), (200, 200), (208, 176)],
         dynamics=[(1, .50), (12, .56), (18, .70), (25, .50), (37, .62), (44, .72), (60, .76), (62, .50), (78, .58),
                   (80, .64), (105, .52), (107, .72), (120, .66), (122, .50), (134, .68), (150, .56), (170, .74),
                   (182, .52), (193, .80), (202, .50), (208, .90)]),
    dict(id="moonlight3", gain=1.14, name="Moonlight Sonata", sub="3rd movement, Presto agitato, Op. 27 n. 2", midi="moonlight3.mid",
         measure=4, pickup=0, pedal=3, flags=2, rubato=25, phrase=4,
         # without the exposition repeat: cuts the 1st ending (measure 65)
         stretches=[(0, 256), (260, None)],
         pace=[(1, 158), (20, 160), (21, 152), (32, 160), (57, 154), (65, 160), (100, 156), (101, 140), (103, 158),
                    (160, 162), (184, 158), (186, 120), (188, 158), (196, 164), (201, 140)],
         dynamics=[(1, .44), (8, .50), (9, .72), (14, .60), (15, .46), (20, .54), (25, .56), (28, .72), (33, .50),
                   (40, .62), (43, .72), (50, .60), (57, .66), (64, .72), (66, .62), (88, .46), (101, .40), (103, .46),
                   (112, .72), (118, .48), (135, .58), (150, .66), (165, .68), (176, .80), (186, .46), (190, .72), (201, .85)]),
]

def main():
    folder, destination = Path(sys.argv[1]), Path(sys.argv[2])
    lines = ["// Generated by tools/convert.py from midi/. Do not edit.", "export const PIECES = ["]
    for p in PIECES:
        data = base64.b64encode(convert(p, folder)).decode()
        lines.append(f'  {{ id: "{p["id"]}", name: "{p["name"]}", sub: "{p["sub"]}", data: "{data}" }},')
    lines.append("]")
    destination.write_text("\n".join(lines) + "\n", encoding="utf-8")

main()
