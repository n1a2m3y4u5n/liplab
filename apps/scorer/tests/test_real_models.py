"""The real int8 files (LIPLAB_DGOP_DIR, default D:/work/models/dgop_ours). Skipped when they are not on this machine."""
import os
from pathlib import Path

import pytest

from conftest import speech_like, wav_bytes
from liplab_scorer import model as M
from liplab_scorer import service

DIR = Path(os.environ.get("LIPLAB_DGOP_DIR", r"D:\work\models\dgop_ours"))
pytestmark = [pytest.mark.models, pytest.mark.skipif(not (DIR / "scorer" / M.INT8_FILE).is_file(), reason="models not present")]


@pytest.fixture(scope="module")
def engine():
    return M.Engine(DIR / "aligner", DIR / "scorer", threads=os.cpu_count() or 4)


def test_pinned_hashes_and_shared_encoder(engine):
    assert engine.info.aligner_sha256 == M.PINNED_SHA256["aligner"]
    assert engine.info.scorer_sha256 == M.PINNED_SHA256["scorer"]
    assert engine.info.shared_encoder is True


def test_wrong_pin_is_refused():
    with pytest.raises(M.ModelIntegrityError):
        M.load_int8_ctc(DIR / "aligner", M.PINNED_SHA256["scorer"])


def test_non_speech_never_scores_high(engine):
    """A buzz is not a reading: it must abstain or land low, never 'high'."""
    r = service.score_wav(engine, wav_bytes(speech_like(seconds=2.0)), "안녕하세요.")
    assert r["status"] == "abstain" or r["band"] != "high"


def test_tts_recording_if_present(engine):
    rec = Path(__file__).resolve().parents[1] / "var" / "recordings" / "tts_daily.05_r0.wav"
    if not rec.is_file():
        pytest.skip("run scripts/make_tts.ps1 first")
    r = service.score_wav(engine, rec.read_bytes(), "오늘 날씨가 좋네요.")
    assert r["status"] == "scored" and r["band"] == "high"
    other = service.score_wav(engine, rec.read_bytes(), "카드로 계산할게요.")
    assert other["status"] == "abstain" or other["band"] != "high"
