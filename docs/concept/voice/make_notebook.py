"""Writes mr_joshi_voice.ipynb from make_voice.py and lines.csv. Run it after changing either: python make_notebook.py"""
import json
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
NOTEBOOK = HERE / "mr_joshi_voice.ipynb"
# The versions that worked together in the middle of 2025. Newer ones break both models. Each model gets its own set.
SETS = {
    "try": ["parler-tts @ git+https://github.com/huggingface/parler-tts.git@d108732cd57788ec86bc857d99a6cabd66663d68"],
    "lines": ["f5_tts @ git+https://github.com/ai4bharat/IndicF5.git@13f7c4d627cc10111aea8fe9c0039462cacacdc7", "transformers==4.49.0"],
}
BOTH = ["torch==2.5.1", "torchaudio==2.5.1", "soundfile"]
# Without these the installer goes back to a numba of 2021, which does not install on Python 3.11 (found on Day 3, in the
# first real run). Look at the whole list after changing anything here, for Linux and not for this computer:
#   uv pip compile <list> --python-platform x86_64-manylinux_2_28 --python-version 3.11 --exclude-newer 2025-07-15
BOTH += ["numba==0.61.2", "llvmlite==0.44.0", "numpy==1.26.4", "setuptools==80.9.0"]


def text(source: str) -> dict:
    return {"cell_type": "markdown", "metadata": {}, "source": source.strip().splitlines(keepends=True)}


def code(source: str) -> dict:
    return {"cell_type": "code", "execution_count": None, "metadata": {"cellView": "form"}, "outputs": [],
            "source": source.strip("\n").splitlines(keepends=True)}


def write(name: str) -> str:
    """A cell that writes the file as it is. Raw, so that a backslash stays one."""
    content = (HERE / name).read_text(encoding="utf-8")
    if "'''" in content or content.endswith("\\"):
        raise SystemExit(f"{name} cannot be put between three single quotes.")
    return f"import pathlib\npathlib.Path('/content/{name}').write_text(r'''{content}''', encoding='utf-8')"


def install(name: str) -> str:
    return (f'run("uv", "venv", "-q", "--clear", "--python", "3.11", "/content/env-{name}")\n'
            f'run("uv", "pip", "install", "-q", "--python", "/content/env-{name}/bin/python", "--exclude-newer", "2025-07-15",\n'
            f"    *{json.dumps(SETS[name] + BOTH)})\n")


def build() -> str:
    cells = [
        text("""
# Mr. Joshi's voice

It costs nothing: Colab's free GPU and two open models. The voice is made up from words. It belongs to nobody.

**Once, before you start**

1. Sign in to Hugging Face and accept the terms on both pages: [indic-parler-tts](https://huggingface.co/ai4bharat/indic-parler-tts) and [IndicF5](https://huggingface.co/ai4bharat/IndicF5).
2. Make a token of the type **Read** on [this page](https://huggingface.co/settings/tokens).
3. Here in Colab, press the key on the left, add a secret with the name `HF_TOKEN`, paste the token as its value, and switch on "Notebook access". Never paste it into a cell.
4. Choose Runtime, Change runtime type, **T4 GPU**, Save.

**Then** choose Runtime, Run all. After a while 19 numbered samples appear. Listen, type the number of the best one into the box under them, and press Enter. The notebook goes on and makes all his lines. Keep this tab open: when Colab closes, everything here is gone except the two files it has saved to your computer.
"""),
        code("""
#@title 1. Check the GPU, the secret and the terms
import os, shutil, subprocess
from google.colab import userdata

def show(*command):
    # Colab shows what a program says only if the cell itself prints it.
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, cwd="/content") as p:
        for line in p.stdout:
            print(line, end="")
    return p.returncode

def run(*command):
    if show(*command):
        raise SystemExit("This step failed. Copy the last lines above and send them to Claude.")

if not shutil.which("nvidia-smi"):
    raise SystemExit("There is no GPU. Choose Runtime, Change runtime type, T4 GPU. Then Run all again.")
try:
    os.environ["HF_TOKEN"] = userdata.get("HF_TOKEN")
except Exception as e:
    raise SystemExit(f"The secret HF_TOKEN is missing, or its Notebook access is off ({type(e).__name__}).")

from huggingface_hub import HfApi
for model in ("ai4bharat/indic-parler-tts", "ai4bharat/IndicF5"):
    try:
        HfApi().auth_check(model, token=os.environ["HF_TOKEN"])
    except Exception as e:
        raise SystemExit(f"No access to https://huggingface.co/{model} ({type(e).__name__}). Accept its terms there, with the account of the token.")
if not shutil.which("uv"):
    run("pip", "install", "-q", "uv")
print("All good.")
"""),
        code("#@title 2. Write the script\n" + write("make_voice.py")),
        code("#@title 3. Write the lines\n" + write("lines.csv")),
        code("#@title 4. Get the first model ready. Several minutes\n" + install("try")),
        code('#@title 5. Make the samples\nrun("/content/env-try/bin/python", "/content/make_voice.py", "try")'),
        code("""
#@title 6. Listen
from google.colab import files
from IPython.display import HTML, display
run("python", "/content/make_voice.py", "page", "samples")
display(HTML(open("/content/voice/samples.html", encoding="utf-8").read()))
# Only the sounds. How each was made is in key.json, and comes with the second file, after the choice.
shutil.make_archive("/content/mr-joshi-samples", "zip", "/content/voice", "samples")
files.download("/content/mr-joshi-samples.zip")
print("Choose soon: if Colab stops, the samples have to be made again.")
"""),
        code("""
#@title 7. Choose
while show("python", "/content/make_voice.py", "pick", input("Number of the best sample: ")):
    print("Please type another number.")
"""),
        code("#@title 8. Get the second model ready. Several minutes\n" + install("lines")),
        code('#@title 9. Make all lines, in Hindi and Marathi\nrun("/content/env-lines/bin/python", "/content/make_voice.py", "lines")'),
        code("""
#@title 10. Listen to the lines, and save everything
run("python", "/content/make_voice.py", "page", "lines")
display(HTML(open("/content/voice/lines.html", encoding="utf-8").read()))
shutil.make_archive("/content/mr-joshi-voice", "zip", "/content/voice")
files.download("/content/mr-joshi-voice.zip")
"""),
    ]
    for i, cell in enumerate(cells):
        cell["id"] = f"step-{i}"
    metadata = {"accelerator": "GPU", "colab": {"gpuType": "T4", "provenance": []},
                "kernelspec": {"display_name": "Python 3", "name": "python3"}, "language_info": {"name": "python"}}
    return json.dumps({"cells": cells, "metadata": metadata, "nbformat": 4, "nbformat_minor": 5}, ensure_ascii=False, indent=1) + "\n"


if __name__ == "__main__":
    NOTEBOOK.write_text(build(), encoding="utf-8", newline="\n")
    print("made", NOTEBOOK.name)
