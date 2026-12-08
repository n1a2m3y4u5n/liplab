"""int8 loading (old test_quant_int8.py, test_dgop_acoustic.py shared-encoder tests) on a tiny wav2vec2."""
import json

import pytest
import torch

from liplab_scorer import jamo
from liplab_scorer import model as M

transformers = pytest.importorskip("transformers")


def _tiny(seed=0, vocab=jamo.VOCAB_SIZE):
    cfg = transformers.Wav2Vec2Config(
        vocab_size=vocab, hidden_size=32, num_hidden_layers=2, num_attention_heads=2, intermediate_size=64,
        conv_dim=(16, 16), conv_stride=(5, 2), conv_kernel=(10, 3), num_conv_pos_embeddings=8,
        num_conv_pos_embedding_groups=2, do_stable_layer_norm=True, feat_extract_norm="layer")
    torch.manual_seed(seed)
    return transformers.Wav2Vec2ForCTC(cfg).eval()


def test_quantize_replaces_linears_except_head_and_stays_close():
    m = _tiny()
    x = torch.randn(1, 4000)
    with torch.no_grad():
        ref = m(x).logits
    n = M.quantize_linears(m)
    assert n > 0 and type(m.lm_head) is torch.nn.Linear
    assert all(type(mod) is not torch.nn.Linear for name, mod in m.named_modules() if name and name != "lm_head")
    with torch.no_grad():
        out = m(x).logits
    assert torch.allclose(out, ref, atol=0.05 * ref.abs().max().item())


def test_export_then_load_is_bit_identical_and_pinned(tmp_path):
    m = _tiny()
    path = M.export_int8(m, tmp_path)
    x = torch.randn(1, 4000)
    with torch.no_grad():
        ref = m(x).logits
    loaded, sha = M.load_int8_ctc(tmp_path, None)
    with torch.no_grad():
        out = loaded(x).logits
    assert torch.equal(out, ref)
    assert len(sha) == 64
    assert M.load_int8_ctc(tmp_path, sha)[1] == sha
    with pytest.raises(M.ModelIntegrityError, match="does not match"):
        M.load_int8_ctc(tmp_path, "0" * 64)
    path.write_bytes(path.read_bytes()[:-1] + b"\x00")  # any change to the file is refused
    with pytest.raises(M.ModelIntegrityError):
        M.load_int8_ctc(tmp_path, sha)


def test_vocab_must_be_the_jamo_vocab(tmp_path):
    (tmp_path / "vocab.json").write_text(json.dumps(jamo.VOCAB, ensure_ascii=False), encoding="utf-8")
    M.check_vocab(tmp_path)
    (tmp_path / "vocab.json").write_text(json.dumps({"<pad>": 0, "a": 1}), encoding="utf-8")
    with pytest.raises(M.ModelIntegrityError):
        M.check_vocab(tmp_path)


def test_shared_encoder_is_bit_identical_and_runs_cnn_once():
    a, b = _tiny(0), _tiny(1)
    b.wav2vec2.feature_extractor.load_state_dict(a.wav2vec2.feature_extractor.state_dict())
    x = torch.randn(1, 4000)
    with torch.no_grad():
        ref_a, ref_b = a(x).logits, b(x).logits
    shared = M.share_feature_encoder(a, b)
    assert shared is not None
    calls = []
    shared.inner.register_forward_hook(lambda *_: calls.append(1))
    with torch.no_grad():
        out_a, out_b = a(x).logits, b(x).logits
    assert torch.equal(out_a, ref_a) and torch.equal(out_b, ref_b) and len(calls) == 1
    shared.clear()
    assert getattr(shared._local, "last") is None


def test_encoder_not_shared_when_weights_differ():
    assert M.share_feature_encoder(_tiny(0), _tiny(1)) is None
