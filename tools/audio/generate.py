"""Generates the course audio with Piper TTS and, optionally, uploads it to an S3 bucket.

Runs in the image built from tools/audio/Dockerfile (`mise run audio`), with the repository mounted at
/work and a voice cache at /voices:

    python generate.py              # synthesize what is missing, rewrite the manifests
    python generate.py --prune      # also delete clips no manifest names
    python generate.py --upload     # then upload clips the bucket doesn't have yet

What is spoken: every word (nouns with their article), each word's example sentence and the sentence of
every `listen` and `speak` exercise. Clips are MP3 (mono, 40 kbps), which every browser plays.

A clip's file name is a salted hash of voice and text, so the URL a listening question carries says
nothing about the sentence. Catalog/Seed/audio/<course>.json maps each text to its file; catalog reads
it to build audio URLs. The salt stays in the manifest, so names are stable between runs and only new
or changed sentences are synthesized.

Upload settings come from the environment: S3_ENDPOINT_URL (R2: https://<account>.r2.cloudflarestorage.com),
S3_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.
"""

import argparse
import hashlib
import json
import os
import secrets
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

ROOT = Path("/work")
SEED = ROOT / "backend/dotnet/Catalog/Seed"
MANIFESTS = SEED / "audio"
CLIPS = ROOT / "backend/audio"
VOICES = Path("/voices")

# Both voices are trained on openly licensed data: Thorsten (CC0) and LJ Speech (public domain).
VOICE_FOR = {"de": "de_DE-thorsten-medium", "en": "en_US-ljspeech-medium"}


def spoken_texts(course: dict) -> list[str]:
    """Everything a course needs spoken, in seed order, without duplicates."""
    texts: list[str] = []
    for zone in course["zones"]:
        for station in zone.get("stations", []):
            for word in station.get("words", []):
                texts.append(f"{word['article']} {word['lemma']}" if word.get("article") else word["lemma"])
                if word.get("ex", {}).get("text"):
                    texts.append(word["ex"]["text"])
            for exercise in station.get("exercises", []):
                if exercise.get("kind") in ("listen", "speak") and exercise.get("text"):
                    texts.append(exercise["text"])
    return list(dict.fromkeys(t.strip() for t in texts if t.strip()))


def clip_name(salt: str, voice: str, text: str) -> str:
    return hashlib.sha256(f"{salt}\n{voice}\n{text}".encode()).hexdigest()[:24] + ".mp3"


def load_voice(name: str):
    from piper_tts import PiperVoice  # imported here so --help works without the package

    model = VOICES / f"{name}.onnx"
    if not model.exists():
        subprocess.run([sys.executable, "-m", "piper_tts.download_voices", "--data-dir", str(VOICES), name], check=True)
    return PiperVoice.load(model)


def synthesize(voice, text: str, target: Path) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "clip.wav"
        with wave.open(str(wav), "wb") as out:
            voice.synthesize_wav(text, out)
        subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav), "-ac", "1", "-c:a", "libmp3lame", "-b:a", "40k", str(target)],
            check=True,
        )


def generate() -> set[str]:
    """Synthesizes missing clips and rewrites the manifests; returns every clip name in use."""
    MANIFESTS.mkdir(parents=True, exist_ok=True)
    CLIPS.mkdir(parents=True, exist_ok=True)
    used: set[str] = set()
    for seed in sorted(SEED.glob("*.json")):
        course = json.loads(seed.read_text(encoding="utf-8"))
        language = course["language"]["code"]
        voice_name = VOICE_FOR[language]
        manifest_path = MANIFESTS / seed.name
        old = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
        salt = old.get("salt") or secrets.token_hex(8)

        clips: dict[str, str] = {}
        voice = None
        texts = spoken_texts(course)
        for text in texts:
            name = clip_name(salt, voice_name, text)
            clips[text] = name
            if not (CLIPS / name).exists():
                voice = voice or load_voice(voice_name)
                synthesize(voice, text, CLIPS / name)
                print(f"  {seed.stem}: {text}")
        used.update(clips.values())

        manifest = {"language": language, "voice": voice_name, "salt": salt, "clips": clips}
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"{seed.stem}: {len(texts)} clips ({voice_name})")
    return used


def prune(used: set[str]) -> None:
    for clip in CLIPS.glob("*.mp3"):
        if clip.name not in used:
            clip.unlink()
            print(f"removed {clip.name}")


def upload(used: set[str]) -> None:
    import boto3

    bucket = os.environ["S3_BUCKET"]
    s3 = boto3.client("s3", endpoint_url=os.environ["S3_ENDPOINT_URL"], region_name=os.environ.get("AWS_REGION", "auto"))
    have: set[str] = set()
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket):
        have.update(o["Key"] for o in page.get("Contents", []))
    missing = sorted(used - have)
    for name in missing:
        s3.upload_file(
            str(CLIPS / name),
            bucket,
            name,
            # Names change when the text does, so a clip never changes: cache it for a year.
            ExtraArgs={"ContentType": "audio/mpeg", "CacheControl": "public, max-age=31536000, immutable"},
        )
    print(f"uploaded {len(missing)} of {len(used)} clips to {bucket}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--prune", action="store_true", help="delete clips no manifest names")
    parser.add_argument("--upload", action="store_true", help="upload missing clips to S3_BUCKET")
    args = parser.parse_args()

    used = generate()
    if args.prune:
        prune(used)
    if args.upload:
        upload(used)


if __name__ == "__main__":
    main()
