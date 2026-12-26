"""Tests without a GPU, with stand-ins for the models and for Colab: python -m unittest test_make_voice (needs numpy)."""
import contextlib
import io
import json
import pathlib
import subprocess
import sys
import tempfile
import types
import unittest
import wave

import numpy as np

import make_notebook
import make_voice as mv

RATE = 44100


class Tensor(dict):
    input_ids = attention_mask = None

    def to(self, _):
        return self


class Sound:
    def __init__(self, seconds):
        self.a = np.ones((1, int(RATE * seconds)), np.float32) * 0.1

    def cpu(self):
        return self

    def float(self):
        return self

    def numpy(self):
        return self.a


def write_wav(path, audio, rate):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes((np.asarray(audio) * 32767).astype(np.int16).tobytes())


def stand_ins(calls, seconds):
    lengths = iter(seconds)

    class Parler:
        config = types.SimpleNamespace(sampling_rate=RATE, text_encoder=types.SimpleNamespace(_name_or_path="t5"))

        @classmethod
        def from_pretrained(cls, _):
            return cls()

        def to(self, _):
            return self

        def generate(self, **_):
            # Each sample must differ, as real ones do.
            s = Sound(next(lengths))
            s.a[0, 0] = len(calls) / 100
            calls.append("sample")
            return s

    def f5(text, ref_audio_path, ref_text):
        calls.append((text, pathlib.Path(ref_audio_path).name, ref_text))
        return np.full(24000, 1000, np.int16)

    tokenizer = types.SimpleNamespace(from_pretrained=lambda _: lambda *a, **k: Tensor())
    return {
        "torch": types.SimpleNamespace(cuda=types.SimpleNamespace(is_available=lambda: False)),
        "soundfile": types.SimpleNamespace(write=write_wav),
        "parler_tts": types.SimpleNamespace(ParlerTTSForConditionalGeneration=Parler),
        "transformers": types.SimpleNamespace(
            AutoTokenizer=tokenizer, set_seed=lambda _: None,
            AutoModel=types.SimpleNamespace(from_pretrained=lambda _, trust_remote_code: f5)),
    }


class Voice(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        out = pathlib.Path(self.dir.name) / "voice"
        for name, value in dict(OUT=out, SAMPLES=out / "samples", KEY=out / "key.json", CHOICE=out / "choice.json",
                                REFERENCE=out / "reference.wav", LINES=out / "lines").items():
            old = getattr(mv, name)
            setattr(mv, name, value)
            self.addCleanup(setattr, mv, name, old)
        self.calls = []
        fakes = stand_ins(self.calls, [20.0] + [10.0] * 18)
        old = {n: sys.modules.get(n) for n in fakes}
        sys.modules.update(fakes)
        self.addCleanup(lambda: [sys.modules.pop(n) if m is None else sys.modules.__setitem__(n, m) for n, m in old.items()])
        quiet = contextlib.redirect_stdout(io.StringIO())
        self.said = quiet.__enter__()
        self.addCleanup(quiet.__exit__, None, None, None)

    def test_samples_are_numbered_and_mixed(self):
        mv.tries()
        made = mv.read(mv.KEY)["samples"]
        self.assertEqual([s["number"] for s in made], list(range(1, 20)))
        self.assertEqual(sum(s["voice"] == "ordinary" for s in made), 1)
        self.assertEqual({(s["voice"], s["seed"]) for s in made if s["voice"] != "ordinary"},
                         {(d, s) for d in mv.DESCRIPTIONS for s in mv.SEEDS})
        self.assertEqual(len({s["sha256"] for s in made}), 19)
        # Neither the page nor what is printed says how a sample was made.
        mv.page("samples")
        shown = (mv.OUT / "samples.html").read_text(encoding="utf-8") + self.said.getvalue()
        for word in ("ordinary", "a_plain", "grandfather", "neutral"):
            self.assertNotIn(word, shown)
        self.assertEqual(shown.count("<audio"), 19)
        self.assertEqual(shown.count("Too long to use"), 1)

    def test_every_order_is_another_one(self):
        self.assertNotEqual([p["voice"] for p in mv.plan()], [p["voice"] for p in mv.plan(shuffle=lambda _: None)])

    def test_a_pick_must_exist_and_fit(self):
        for number in ("1", "7"):
            with self.assertRaises(SystemExit):
                mv.pick(number)
        mv.tries()
        for number in ("0", "20", "", "x", "1"):  # Sample 1 lasts 20 seconds here.
            with self.assertRaises(SystemExit):
                mv.pick(number)
        self.assertFalse(mv.REFERENCE.exists())
        mv.pick(" 7 ")
        self.assertEqual(mv.read(mv.CHOICE)["number"], 7)

    def test_INV_23_only_a_voice_made_here_speaks_the_lines(self):
        with self.assertRaises(SystemExit):
            mv.lines()
        mv.tries()
        mv.pick("7")
        write_wav(mv.REFERENCE, np.zeros(RATE), RATE)  # Somebody's recording in its place.
        self.calls.clear()
        with self.assertRaisesRegex(SystemExit, "INV-23"):
            mv.lines()
        self.assertEqual(self.calls, [])

    def test_all_lines_in_both_languages_with_how_they_were_made(self):
        mv.tries()
        mv.pick("7")
        self.calls.clear()
        mv.lines()
        self.assertEqual(len(self.calls), 42)
        self.assertEqual({c[1:] for c in self.calls}, {("reference.wav", mv.REFERENCE_TEXT)})
        saved = mv.read(mv.LINES / "lines.json")
        self.assertEqual(saved["reference"], mv.read(mv.CHOICE))
        self.assertTrue(saved["reference"]["description"] and saved["reference"]["seed"] and saved["seed"])
        for line in saved["lines"]:
            path = mv.LINES / line["language"] / f"{line['n']:02d}.wav"
            self.assertEqual(mv.digest(path), line["sha256"])
        with wave.open(str(mv.LINES / "mr" / "21.wav")) as w:
            self.assertEqual((w.getframerate(), w.readframes(1)), (24000, np.int16(999).tobytes()))
        mv.page("lines")
        self.assertEqual((mv.OUT / "lines.html").read_text(encoding="utf-8").count("<audio"), 42)


class Notebook(unittest.TestCase):
    def test_it_is_made_from_the_files_beside_it(self):
        self.assertEqual(make_notebook.NOTEBOOK.read_text(encoding="utf-8"), make_notebook.build())

    def test_every_cell_is_python_and_writes_the_files_unchanged(self):
        with tempfile.TemporaryDirectory() as d:
            for cell in json.loads(make_notebook.build())["cells"]:
                if cell["cell_type"] != "code":
                    continue
                source = "".join(cell["source"])
                compile(source, cell["id"], "exec")
                if "write_text(r'''" in source:
                    exec(source.replace("/content/", pathlib.Path(d).as_posix() + "/"), {})
            for name in ("make_voice.py", "lines.csv"):
                self.assertEqual((pathlib.Path(d) / name).read_text(encoding="utf-8"),
                                 (make_notebook.HERE / name).read_text(encoding="utf-8"))
            # The copy starts, and stops with a sentence and not with an error of Python.
            done = subprocess.run([sys.executable, pathlib.Path(d) / "make_voice.py", "pick", "3"], capture_output=True, text=True)
            self.assertEqual((done.returncode, done.stderr.strip()), (1, "There are no samples yet. Run the step before this one."))


if __name__ == "__main__":
    unittest.main()
