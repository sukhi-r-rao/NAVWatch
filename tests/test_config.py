"""Phase 0 (v2 section 16): the fund list and the retrieval settings."""

from navwatch import config


def test_exactly_five_funds_with_unique_codes_and_aliases():
    assert len(config.FUNDS) == 5
    codes = [f["scheme_code"] for f in config.FUNDS]
    assert len(set(codes)) == 5
    assert codes == [151750, 118955, 118989, 119016, 130503]
    for f in config.FUNDS:
        assert f["aliases"], f"{f['short_name']} has no alias"
        assert "hdfc" not in [a.lower() for a in f["aliases"]]  # "hdfc" alone is never an alias


def test_v2_settings():
    assert config.CHROMA_PATH == "data/chroma"
    assert config.EMBED_MODEL == "all-MiniLM-L6-v2"
    assert (config.INTENT_MIN_SIMILARITY, config.FUND_MIN_SIMILARITY, config.KNOWLEDGE_MIN_SIMILARITY) == (0.45, 0.50, 0.40)
    assert (config.CHUNK_SIZE, config.CHUNK_OVERLAP) == (400, 50)
    assert (config.DEFAULT_THRESHOLD, config.THRESHOLD_MIN, config.THRESHOLD_MAX) == (1.0, 0.1, 10.0)
    assert config.DISCLAIMER == "Past performance doesn't guarantee future returns."
