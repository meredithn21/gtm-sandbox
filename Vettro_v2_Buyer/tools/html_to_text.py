"""Extract the visible text of a saved HTML page as simple markdown, as used to collect vendor pages.

Scripts, styles, navigation, headers, footers, and forms are dropped; button text is kept
(FAQ questions often sit inside buttons). Usage: python -I tools/html_to_text.py in.html out.md
"""
import re
import sys
from html.parser import HTMLParser

SKIP = {"script", "style", "noscript", "svg", "nav", "footer", "header", "form", "template", "iframe"}
BLOCK = {"p", "div", "section", "article", "li", "tr", "br", "h1", "h2", "h3", "h4", "h5", "h6", "td", "th", "dt", "dd", "table", "ul", "ol"}


class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.skip = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in SKIP:
            self.skip += 1
        elif not self.skip and tag in BLOCK:
            self.out.append("\n")
            if tag[0] == "h" and tag[1:].isdigit():
                self.out.append("#" * int(tag[1]) + " ")
            elif tag == "li":
                self.out.append("- ")

    def handle_endtag(self, tag):
        if tag in SKIP:
            self.skip = max(0, self.skip - 1)
        elif not self.skip and tag in BLOCK:
            self.out.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.out.append(re.sub(r"\s+", " ", data))


p = P()
p.feed(open(sys.argv[1], encoding="utf-8", errors="replace").read())
lines = [l.strip() for l in "".join(p.out).split("\n")]
lines = [l for l in lines if l and l not in ("-", "#", "##", "###")]
# drop consecutive duplicate lines (responsive layouts repeat content)
dedup = [l for i, l in enumerate(lines) if i == 0 or l != lines[i - 1]]
open(sys.argv[2], "w", encoding="utf-8").write("\n\n".join(dedup) + "\n")
print(f"{sys.argv[2]}: {len(dedup)} lines, {sum(len(l.split()) for l in dedup)} words")
