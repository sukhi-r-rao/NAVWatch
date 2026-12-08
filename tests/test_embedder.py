"""Phase 4 – Embeddings (v2 section 9). Uses the locally cached ONNX model; no internet."""

import numpy as np

from navwatch import config, embedder
from navwatch.intents import INTENT_EXAMPLES


def test_vectors_have_384_values_and_length_one():
    vecs = embedder.embed(["What is NAV?", "How did mid cap change this week?"])
    assert len(vecs) == 2
    for v in vecs:
        assert len(v) == config.EMBED_DIM == 384
        assert abs(float(np.linalg.norm(v)) - 1.0) < 1e-5


def test_same_text_gives_the_same_vector():
    a = embedder.embed_batch(["Compare all funds this month"])[0]
    b = embedder.embed_batch(["Compare all funds this month"])[0]
    assert np.allclose(a, b)
    assert embedder.embed_query("x y z") == embedder.embed_query("x y z")


def test_change_question_is_closer_to_change_than_to_knowledge():
    q = embedder.embed_query("How did mid cap change this week?")
    change = max(embedder.similarity(q, v) for v in embedder.embed(INTENT_EXAMPLES["change"]))
    knowledge = max(embedder.similarity(q, v) for v in embedder.embed(INTENT_EXAMPLES["knowledge"]))
    assert change > knowledge


def test_batches_of_64_give_the_same_result_as_one_by_one():
    texts = [f"question number {i}" for i in range(70)]   # 2 batches
    together = embedder.embed_batch(texts)
    assert len(together) == 70
    assert np.allclose(together[65], embedder.embed_batch([texts[65]])[0], atol=1e-5)


def test_matches_chromadbs_own_onnx_output():
    """Padding each batch only to its longest text gives the same vectors as ChromaDB's 256-token padding."""
    texts = ["What is NAV?", "HDFC Mid Cap (118989) NAV on 04 Dec 2026 was ₹231.5950, +0.18% from the previous NAV on 03 Dec 2026."]
    ours = np.array(embedder.embed_batch(texts))
    chroma = np.array(embedder._model()(texts))
    assert np.abs(ours - chroma).max() < 1e-5


def test_cache_is_capped_so_a_long_running_server_does_not_grow(monkeypatch):
    monkeypatch.setattr(embedder, "CACHE_LIMIT", 5)
    monkeypatch.setattr(embedder, "_cache", embedder.OrderedDict())
    first = embedder.embed(["keep me"])[0]
    for i in range(10):
        embedder.embed([f"distinct text {i}", "keep me"])   # "keep me" stays recently used
    assert len(embedder._cache) == 5
    assert "keep me" in embedder._cache and "distinct text 0" not in embedder._cache
    assert np.allclose(embedder.embed(["keep me"])[0], first)
