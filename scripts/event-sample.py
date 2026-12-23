"""Write a 24-hour ZiB sample to stdout. Also usable over SSH via python3 -."""
import datetime as dt
import json
import re
import sqlite3
import sys
from html import unescape
from pathlib import Path

end = (dt.datetime.fromisoformat(sys.argv[2].replace("Z", "+00:00"))
       if len(sys.argv) > 2 else dt.datetime.now(dt.timezone.utc))
if not end.tzinfo:
    sys.exit("Include a timezone in the end timestamp")
start = end - dt.timedelta(days=1)
db = sqlite3.connect(Path(sys.argv[1]).resolve().as_uri() + "?mode=ro", uri=True)
rows = db.execute("""
    SELECT a.id, a.feed_id, a.image_url, f.title, a.title, a.published_at, substr(a.rss_content,1,3000)
    FROM articles a JOIN feeds f ON f.id=a.feed_id
    WHERE julianday(a.published_at) >= julianday(?)
      AND julianday(a.published_at) < julianday(?)
    ORDER BY julianday(a.published_at), a.id
""", (start.isoformat(), end.isoformat()))


def clean(text):
    text = re.sub(r"<[^>]*>", " ", text or "")
    return " ".join(unescape(text).split())


articles = [dict(id=i, feed_id=feed, image_url=image, source=source, title=clean(title)[:300], date=date,
                 excerpt=clean(body)[:180]) for i, feed, image, source, title, date, body in rows]
if not articles:
    sys.exit("No published articles in this window")
json.dump(dict(start=start.isoformat(), end=end.isoformat(), articles=articles), sys.stdout)
