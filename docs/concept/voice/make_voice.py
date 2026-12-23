"""Mr. Joshi's voice. Run in Google Colab with a GPU. Planned for Day +9. NOT YET RUN: expect small fixes.

Before the first run, sign in to Hugging Face and accept the terms on these two pages:
  https://huggingface.co/ai4bharat/indic-parler-tts     https://huggingface.co/ai4bharat/IndicF5
Then, in Colab:
  !pip install git+https://github.com/huggingface/parler-tts.git git+https://github.com/ai4bharat/IndicF5.git soundfile
  from huggingface_hub import notebook_login; notebook_login()

  python make_voice.py try     -> tries/   listen, pick one, save it as reference.wav
  python make_voice.py lines   -> lines/   every line in that same voice

reference.wav must be a voice made by step 1, or a person's with written permission (INV-23).
IndicF5 loads code from its own page (trust_remote_code), so run this in Colab, not on your laptop.
"""
import csv
import pathlib
import sys

REFERENCE_TEXT = "अच्छा, बैठो। इतनी क्या जल्दी है? मैं कहीं नहीं जा रहा। पहले मेरी बात सुनो, फिर देखेंगे।"
QUALITY = " The recording is very clear, close to the microphone, with no background noise."
DESCRIPTIONS = {
    "a_plain": "An elderly man in his seventies speaks slowly in a low, slightly rough voice.",
    "b_breath": "An old man with a tired, breathy, low-pitched voice speaks very slowly with long pauses.",
    "c_teacher": "A retired teacher, an elderly man, speaks slowly and clearly in a deep, gentle, worn voice.",
    "d_guarded": "An elderly man speaks quietly and guardedly, slow and slightly monotone, with a rough voice.",
    "e_soft": "An old grandfather speaks softly and warmly at a slow pace in a low, slightly hoarse voice.",
    "f_expressive": "An elderly man speaks slowly in a deep, weathered, slightly expressive voice.",
}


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
    out = pathlib.Path("tries")
    out.mkdir(exist_ok=True)
    text = prompt_tok(REFERENCE_TEXT, return_tensors="pt").to(device)
    for key, words in DESCRIPTIONS.items():
        desc = desc_tok(words + QUALITY, return_tensors="pt").to(device)
        for seed in (11, 22, 33):
            set_seed(seed)
            audio = model.generate(
                input_ids=desc.input_ids,
                attention_mask=desc.attention_mask,
                prompt_input_ids=text.input_ids,
                prompt_attention_mask=text.attention_mask,
            )
            path = out / f"{key}_{seed}.wav"
            sf.write(path, audio.cpu().numpy().squeeze(), model.config.sampling_rate)
            print("made", path)


def lines() -> None:
    import numpy as np
    import soundfile as sf
    from transformers import AutoModel

    if not pathlib.Path("reference.wav").exists():
        sys.exit("Save your chosen try as reference.wav first.")
    model = AutoModel.from_pretrained("ai4bharat/IndicF5", trust_remote_code=True)
    here = pathlib.Path(__file__).parent
    with open(here / "lines.csv", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            for lang in ("hi", "mr"):
                out = pathlib.Path("lines") / lang
                out.mkdir(parents=True, exist_ok=True)
                audio = model(row[lang], ref_audio_path="reference.wav", ref_text=REFERENCE_TEXT)
                audio = np.asarray(audio)
                if audio.dtype == np.int16:
                    audio = audio.astype(np.float32) / 32768.0
                sf.write(out / f"{int(row['n']):02d}.wav", audio.astype(np.float32), 24000)
                print("made", lang, row["n"])


if __name__ == "__main__":
    {"try": tries, "lines": lines}.get(sys.argv[1] if len(sys.argv) > 1 else "", lambda: print(__doc__))()
