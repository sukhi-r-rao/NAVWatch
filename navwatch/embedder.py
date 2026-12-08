"""Step 4 – Embed (v2 section 9): text → 384 numbers that capture its meaning.

The model is all-MiniLM-L6-v2, run with ONNX Runtime from ChromaDB's built-in export of the
model (no PyTorch). It downloads once (about 80 MB, to ~/.cache/chroma/onnx_models) and then
runs offline. Vectors are normalised to length 1, so cosine similarity = dot product.

Embeddings are used only for meaning (question type, fund, explanations), never to produce or
change a NAV value.
"""

from __future__ import annotations

from collections import OrderedDict
from functools import lru_cache

import numpy as np

from . import config

log = config.get_logger("navwatch.embedder")


@lru_cache(maxsize=1)
def _model():
    """Load the model once per process and reuse it, downloading it first if needed.

    NAVWATCH_MODEL_DIR puts the model in a chosen folder (on Render: inside the project, so the
    copy downloaded during the build is the one used at run time)."""
    import os
    from pathlib import Path

    from chromadb.utils.embedding_functions import ONNXMiniLM_L6_V2

    model = ONNXMiniLM_L6_V2()
    if os.environ.get("NAVWATCH_MODEL_DIR"):
        model.DOWNLOAD_PATH = Path(os.environ["NAVWATCH_MODEL_DIR"]) / model.MODEL_NAME
    # We read the tokenizer and ONNX session directly (see _forward), which skips ChromaDB's
    # own first-use download, so make sure the files are there.
    model._download_model_if_not_exists()
    log.info("loaded embedding model %s (ONNX) from %s", config.EMBED_MODEL, model.DOWNLOAD_PATH)
    return model


def _normalise(rows: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(rows, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return rows / norms


@lru_cache(maxsize=1)
def _tokenizer():
    """A copy of the model's tokenizer that pads each batch only to its longest text (ChromaDB pads
    every text to 256 tokens; our texts are 15–60 tokens, so that would be mostly wasted work).
    A copy, so ChromaDB's own tokenizer is left exactly as it was."""
    from tokenizers import Tokenizer

    tok = Tokenizer.from_str(_model().tokenizer.to_str())
    tok.enable_truncation(max_length=256)
    tok.enable_padding(pad_id=0, pad_token="[PAD]")
    return tok


def _forward(batch: list[str]) -> np.ndarray:
    """all-MiniLM-L6-v2 forward pass + attention-masked mean pooling (as sentence-transformers does)."""
    encoded = _tokenizer().encode_batch(batch)
    ids = np.array([e.ids for e in encoded], dtype=np.int64)
    mask = np.array([e.attention_mask for e in encoded], dtype=np.int64)
    hidden = _model().model.run(None, {"input_ids": ids, "attention_mask": mask,
                                       "token_type_ids": np.zeros_like(ids)})[0]
    m = mask[..., None].astype(np.float32)
    return (hidden * m).sum(axis=1) / np.clip(m.sum(axis=1), 1e-9, None)


def embed_batch(texts: list[str]) -> list[list[float]]:
    """Embed texts in batches of EMBED_BATCH_SIZE (no cache)."""
    out: list[list[float]] = []
    for i in range(0, len(texts), config.EMBED_BATCH_SIZE):
        vecs = _normalise(_forward(list(texts[i:i + config.EMBED_BATCH_SIZE])).astype(np.float32))
        out.extend(v.tolist() for v in vecs)
    return out


# Same text → same vector, so recent texts are embedded once. The cache is capped: on a server
# that runs for weeks, every distinct question would otherwise stay in memory forever.
CACHE_LIMIT = 2048
_cache: OrderedDict[str, list[float]] = OrderedDict()


def embed(texts: list[str]) -> list[list[float]]:
    """Embed texts (batch size 64, normalised, 384 numbers each). Recently used texts are cached."""
    missing = [t for t in dict.fromkeys(texts) if t not in _cache]
    fresh = dict(zip(missing, embed_batch(missing))) if missing else {}
    out = []
    for t in texts:
        v = fresh.get(t)
        if v is None:
            v = _cache[t]
            _cache.move_to_end(t)
        else:
            _cache[t] = v
        out.append(list(v))
    while len(_cache) > CACHE_LIMIT:
        _cache.popitem(last=False)  # forget the least recently used text
    return out


def embed_query(text: str) -> list[float]:
    """Embed one question with the same model and settings as the chunks."""
    return embed([text])[0]


def similarity(a: list[float], b: list[float]) -> float:
    """Cosine similarity of two normalised vectors."""
    return float(np.dot(np.asarray(a), np.asarray(b)))


def warm_up() -> None:
    """Download (first time only) and load the model, e.g. during a deploy's build step."""
    embed_query("warm up")
