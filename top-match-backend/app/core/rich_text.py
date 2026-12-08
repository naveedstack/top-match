"""Plain text from the rich-text (HTML) job description."""

from __future__ import annotations

import re
from html.parser import HTMLParser

_BLOCK_TAGS = frozenset({"p", "div", "br", "h1", "h2", "h3", "h4", "ul", "ol", "blockquote"})


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        # The editor wraps list item text in <p>, so the bullet waits for the first text.
        self.bullet_pending = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "li":
            self.parts.append("\n")
            self.bullet_pending = True
        elif tag in _BLOCK_TAGS:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in _BLOCK_TAGS or tag == "li":
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if self.bullet_pending and data.strip():
            self.parts.append("- ")
            self.bullet_pending = False
        self.parts.append(data)


def html_to_text(html: str) -> str:
    """Tags removed, entities decoded, list items as "- " lines, at most one blank line in a row.

    Text that was never HTML passes through unchanged apart from whitespace tidying.
    """
    parser = _TextExtractor()
    parser.feed(html)
    parser.close()
    text = "".join(parser.parts)
    lines = [re.sub(r"[ \t ]+", " ", line).strip() for line in text.splitlines()]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
