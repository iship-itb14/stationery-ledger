import json
import re

from build_site import embed_json


def test_embed_json_cannot_close_the_script_block():
    payload = {"title": "</script><script>alert(1)</script>", "note": "<!-- x -->", "amp": "a & b"}
    text = embed_json(payload)
    assert "</" not in text and "<!--" not in text
    assert not re.search(r"[<>&]", text)
    assert json.loads(text) == payload       # still valid JSON with the same values


def test_embed_json_escapes_line_separators():
    text = embed_json({"t": "a\u2028b\u2029c"})
    assert "\u2028" not in text and "\u2029" not in text
    assert json.loads(text) == {"t": "a\u2028b\u2029c"}
