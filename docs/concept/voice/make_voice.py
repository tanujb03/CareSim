"""Mr. Joshi's voice, made in Google Colab with a free GPU. The steps are in mr_joshi_voice.ipynb, which holds a
copy of this file: change it here, then run "python make_notebook.py". NOT YET RUN WITH THE REAL MODELS.

  python make_voice.py try      -> voice/samples/   19 numbered samples, mixed: 6 descriptions x 3 takes, 1 ordinary voice
  python make_voice.py page samples  -> voice/samples.html
  python make_voice.py pick 7   -> voice/reference.wav   the chosen sample becomes his voice
  python make_voice.py lines    -> voice/lines/     every line of lines.csv in that voice, Hindi and Marathi
  python make_voice.py page lines    -> voice/lines.html

His voice may only be one that step 1 made up from words (INV-23). So "lines" takes no file from anybody: it uses the
chosen sample, and stops if that is not, byte for byte, one that "try" has written down in voice/key.json.
IndicF5 loads code from its own page (trust_remote_code), so run this in Colab, not on your laptop.
"""
import base64
import csv
import hashlib
import html
import json
import pathlib
import random
import shutil
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "voice"
SAMPLES, KEY, CHOICE, REFERENCE, LINES = (OUT / n for n in ("samples", "key.json", "choice.json", "reference.wav", "lines"))
LANGUAGES = {"hi": "Hindi", "mr": "Marathi"}
SEEDS = (11, 22, 33)
# IndicF5 cuts a reference after 15 seconds but keeps all its words, and then speaks nonsense.
LONGEST = 14.5

REFERENCE_TEXT = "अच्छा, बैठो। इतनी क्या जल्दी है? मैं कहीं नहीं जा रहा। पहले मेरी बात सुनो, फिर देखेंगे।"
QUALITY = " The recording is very clear, close to the microphone, with no background noise."
# Words only, and never the name of a speaker: the model knows some names, and each belongs to a real person (INV-23).
DESCRIPTIONS = {
    "a_plain": "An elderly man in his seventies speaks slowly in a low, slightly rough voice.",
    "b_breath": "An old man with a tired, breathy, low-pitched voice speaks very slowly with long pauses.",
    "c_teacher": "A retired teacher, an elderly man, speaks slowly and clearly in a deep, gentle, worn voice.",
    "d_guarded": "An elderly man speaks quietly and guardedly, slow and slightly monotone, with a rough voice.",
    "e_soft": "An old grandfather speaks softly and warmly at a slow pace in a low, slightly hoarse voice.",
    "f_expressive": "An elderly man speaks slowly in a deep, weathered, slightly expressive voice.",
}
# One sample is made without age or mood, so that a described voice has something to be better than.
ORDINARY = "A man speaks at a moderate pace in a clear, neutral voice."


def digest(path: pathlib.Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read(path: pathlib.Path):
    return json.loads(path.read_text(encoding="utf-8"))


def save(path: pathlib.Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def plan(shuffle=random.SystemRandom().shuffle) -> list:
    """The samples to make. Their numbers say nothing about how each was made."""
    takes = [(name, words, seed) for name, words in DESCRIPTIONS.items() for seed in SEEDS]
    takes.append(("ordinary", ORDINARY, SEEDS[0]))
    shuffle(takes)
    return [{"number": i, "voice": n, "description": w + QUALITY, "seed": s} for i, (n, w, s) in enumerate(takes, 1)]


def tries() -> None:
    import soundfile as sf
    import torch
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer, set_seed

    device = "cuda" if torch.cuda.is_available() else "cpu"
    name = "ai4bharat/indic-parler-tts"
    model = ParlerTTSForConditionalGeneration.from_pretrained(name).to(device)
    prompt_tok = AutoTokenizer.from_pretrained(name)
    desc_tok = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
    SAMPLES.mkdir(parents=True, exist_ok=True)
    rate = model.config.sampling_rate
    text = prompt_tok(REFERENCE_TEXT, return_tensors="pt").to(device)
    made = []
    for sample in plan():
        words = desc_tok(sample["description"], return_tensors="pt").to(device)
        set_seed(sample["seed"])
        audio = model.generate(
            input_ids=words.input_ids,
            attention_mask=words.attention_mask,
            prompt_input_ids=text.input_ids,
            prompt_attention_mask=text.attention_mask,
        )
        audio = audio.cpu().float().numpy().squeeze()
        path = SAMPLES / f"{sample['number']:02d}.wav"
        sf.write(path, audio, rate)
        made.append({**sample, "model": name, "seconds": round(len(audio) / rate, 1), "sha256": digest(path)})
        save(KEY, {"text": REFERENCE_TEXT, "samples": made})
        print("made sample", sample["number"], flush=True)


def pick(number: str) -> None:
    if not KEY.exists():
        sys.exit("There are no samples yet. Run the step before this one.")
    chosen = next((s for s in read(KEY)["samples"] if str(s["number"]) == number.strip()), None)
    if chosen is None:
        sys.exit(f"There is no sample {number}.")
    if chosen["seconds"] > LONGEST:
        sys.exit(f"Sample {number} is {chosen['seconds']} seconds long, and more than {LONGEST} cannot be used. Pick another one.")
    shutil.copyfile(SAMPLES / f"{chosen['number']:02d}.wav", REFERENCE)
    save(CHOICE, chosen)
    print("Sample", chosen["number"], "is his voice now. It was made from these words:", chosen["description"])


def reference() -> dict:
    """The chosen sample, or a stop. INV-23: nobody's recording can take its place."""
    if not (KEY.exists() and CHOICE.exists() and REFERENCE.exists()):
        sys.exit("Pick a sample first.")
    actual = digest(REFERENCE)
    known = next((s for s in read(KEY)["samples"] if s["sha256"] == actual), None)
    if known is None:
        sys.exit("reference.wav is not a sample made here, so it is not used (INV-23).")
    return known


def lines() -> None:
    chosen = reference()
    import numpy as np
    import soundfile as sf
    from transformers import AutoModel, set_seed

    name = "ai4bharat/IndicF5"
    model = AutoModel.from_pretrained(name, trust_remote_code=True)
    made = []
    with open(HERE / "lines.csv", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    for row in rows:
        for lang in LANGUAGES:
            path = LINES / lang / f"{int(row['n']):02d}.wav"
            path.parent.mkdir(parents=True, exist_ok=True)
            set_seed(SEEDS[0])
            audio = np.asarray(model(row[lang], ref_audio_path=str(REFERENCE), ref_text=REFERENCE_TEXT)).squeeze()
            if audio.dtype == np.int16:
                audio = audio.astype(np.float32) / 32768.0
            sf.write(path, audio.astype(np.float32), 24000)
            made.append({"n": int(row["n"]), "language": lang, "text": row[lang], "mood": row["mood"],
                         "meaning": row["meaning"], "seconds": round(len(audio) / 24000, 1), "sha256": digest(path)})
            save(LINES / "lines.json", {"model": name, "seed": SEEDS[0], "reference": chosen, "lines": made})
            print("made", LANGUAGES[lang], row["n"], flush=True)


def player(path: pathlib.Path) -> str:
    """The sound inside the page, small if ffmpeg is there. Colab has it."""
    kind, data = "wav", None
    if shutil.which("ffmpeg"):
        done = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-b:a", "96k", "-f", "mp3", "-"], capture_output=True)
        if done.returncode == 0 and done.stdout:
            kind, data = "mpeg", done.stdout
    data = base64.b64encode(data or path.read_bytes()).decode()
    return f'<audio controls preload="none" src="data:audio/{kind};base64,{data}"></audio>'


def page(which: str) -> None:
    if which == "samples":
        title = "Which one is Mr. Joshi?"
        note = "He is about 75 and does not want to be hurried. The samples are mixed. Write down the number of the best one, and one sentence on why."
        rows = [(f"Sample {s['number']}", SAMPLES / f"{s['number']:02d}.wav",
                 "" if s["seconds"] <= LONGEST else "Too long to use") for s in read(KEY)["samples"]]
    elif which == "lines":
        title = "Mr. Joshi's lines"
        note = "Listen for skipped or wrong words."
        rows = [(f"{r['n']}. {LANGUAGES[r['language']]}: {r['text']}", LINES / r["language"] / f"{r['n']:02d}.wav", r["meaning"])
                for r in read(LINES / "lines.json")["lines"]]
    else:
        sys.exit("The page is of samples or of lines.")
    body = "".join(f"<p><b>{html.escape(a)}</b> {html.escape(c)}<br>{player(b)}</p>\n" for a, b, c in rows)
    (OUT / f"{which}.html").write_text(
        f'<!doctype html><html lang="en"><meta charset="utf-8"><title>{title}</title>'
        f'<body style="font: 18px/1.5 sans-serif; max-width: 640px; margin: 24px auto; padding: 0 16px">'
        f"<h1>{title}</h1><p>{note}</p>\n{body}</body></html>\n", encoding="utf-8")
    print("made", OUT / f"{which}.html")


if __name__ == "__main__":
    command, *rest = sys.argv[1:] or [""]
    if command == "try":
        tries()
    elif command == "pick" and rest:
        pick(rest[0])
    elif command == "lines":
        lines()
    elif command == "page" and rest:
        page(rest[0])
    else:
        print(__doc__)
