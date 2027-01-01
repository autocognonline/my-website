import html
import math
import os
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

from supabase import create_client

OUTPUT_FILE = "contributorLeaderboard.html"
INTERNAL_AUTHOR = "M.-A. Nydegger"

def fetch_all(db, table, columns, order, filters=None, page_size=1000):
    """Use stable ordering and handle Supabase row caps below the requested size."""
    start = 0
    while True:
        query = db.table(table).select(columns)
        for column, value in (filters or {}).items():
            query = query.eq(column, value)
        batch = query.order(order).range(start, start + page_size - 1).execute().data
        if batch is None:
            raise RuntimeError(f"No response from {table}")
        if not batch:
            return
        yield from batch
        start += len(batch)


def contribution(taken, shared, known, proctored):
    """Match score-login v4, including rounding only after adding the bonus."""
    total = math.sqrt(taken * (3 * shared + known + 1)) + 10 * math.sqrt(proctored)
    return math.floor(total * 10 + 0.5) / 10


def build_leaderboard(db):
    opted = {s["email"] for s in fetch_all(
        db, "score_submitters", "email", "email", {"leaderboard": True}
    ) if s["email"]}
    if not opted:
        return []

    names = {
        r["email"]: (r.get("name") or "").strip()
        for r in fetch_all(db, "candidates", "email,name", "email")
        if r["email"] in opted
    }
    internal = {
        r["test_id"] for r in fetch_all(db, "tests", "test_id,author", "test_id")
        if INTERNAL_AUTHOR.casefold() in (r.get("author") or "").casefold()
    }
    standard = {
        r["test_id"] for r in fetch_all(
            db, "score_submission_catalog", "test_id", "test_id", {"score_type": "standard"}
        )
    }

    taken, known, shared = Counter(), Counter(), Counter()
    recorded = defaultdict(set)
    for r in fetch_all(db, "test_results", "result_id,email,test_id,standard_score", "result_id"):
        email, test_id = r["email"], r["test_id"]
        if email not in opted:
            continue
        if test_id in internal:
            taken[email] += 1
        else:
            known[email] += 1
            # Historical results qualify even without a submission record.
            if test_id in standard and r["standard_score"] is not None:
                recorded[email].add(test_id)

    for r in fetch_all(db, "pending_score_submissions", "submission_id,email",
                       "submission_id", {"status": "approved"}):
        if r["email"] in opted:
            shared[r["email"]] += 1

    rows = []
    for email in sorted(opted):
        p = len(recorded[email])
        rows.append({
            "name": names.get(email) or "Anonymous",
            "score": contribution(taken[email], shared[email], known[email], p),
            "taken": taken[email], "shared": shared[email], "known": known[email],
            "proctored": p,
        })
    rows.sort(key=lambda r: (-r["score"], -r["taken"], -r["shared"],
                             -r["known"], r["name"].casefold()))
    return rows


def render(rows):
    body = "\n".join(
        f"""        <tr>
          <td>{rank}</td>
          <td>{html.escape(r['name'])}</td>
          <td>{r['score']:.1f}</td>
          <td>{r['taken']}</td>
          <td>{r['shared']}</td>
          <td>{r['known']}</td>
          <td>{r['proctored']}</td>
        </tr>"""
        for rank, r in enumerate(rows, 1)
    ) or '<tr><td colspan="7">No listed contributors yet.</td></tr>'
    last_updated = datetime.now().strftime("%d %B %Y")
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Project Contributors Leaderboard</title>
  <link rel="icon" href="favicon.png">
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-3XHMB3NM73"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){{dataLayer.push(arguments);}}
    gtag('js', new Date());
    gtag('config', 'G-3XHMB3NM73');
  </script>
  <style>
    body {{ font-family: Arial, sans-serif; background: #f9f9f9; margin: 30px; text-align: center; line-height: 1.6; }}
    h1 {{ font-size: 36px; margin-bottom: 25px; }}
    h2 {{ font-size: 28px; margin-bottom: 20px; }}
    p {{ max-width: 1200px; margin: 10px auto; font-size: 18px; text-align: left; }}
    .section {{ margin: 25px auto; }}
    .button {{ display: inline-block; padding: 12px 28px; font-size: 20px; border-radius: 8px;
      color: white; background-color: #0070ba; transition: background-color .3s ease; margin: 5px; text-decoration: none; }}
    .button:hover {{ background-color: #005c99; }}
    .leaderboard-container {{ max-width: 1200px; margin: 0 auto; padding: 20px; border: 2px solid #000;
      border-radius: 10px; box-shadow: 0 4px 10px rgba(0,0,0,.1); overflow-x: auto; }}
    table {{ border-collapse: collapse; width: 100%; }}
    th, td {{ border: 1px solid #ddd; padding: 10px 16px; text-align: center; }}
    thead {{ background-color: #007acc; color: white; }}
    tbody tr:nth-child(even) {{ background-color: #eef6fb; }}
    tbody tr:hover {{ background-color: #d8ecf7; }}
    .note {{ font-size: 16px; color: #555; text-align: center; }}
    @media (max-width: 600px) {{ body {{ margin: 12px; }} .leaderboard-container {{ padding: 8px; }} }}
  </style>
</head>
<body>
  <h1>Project Contributors Leaderboard</h1>
  <div class="section">
    <p>This leaderboard recognizes participants who take tests on this website and share verified scores from other cognitive tests.</p>
    <p><strong>Contribution score = √(I × (3E + T + 1)) + 10√P</strong></p>
    <p>The table headings identify each variable. Scores are rounded to one decimal place.</p>
    <p>Internal tests and their subtests count separately. Completing a test with five subtests counts as six tests. Combined tests count once.</p>
    <p>Only approved submissions count toward E. All recorded external results count toward T. Each recognized proctored test version with a recorded standard score also counts once toward P.</p>
  </div>
  <div class="leaderboard-container">
    <h2>Leaderboard</h2>
    <table>
      <thead>
        <tr>
          <th>Rank</th>
          <th>Name</th>
          <th>Contribution score</th>
          <th>Internal tests taken (I)</th>
          <th>External scores shared (E)</th>
          <th>Total external scores (T)</th>
          <th>Proctored tests (P)</th>
        </tr>
      </thead>
      <tbody>
{body}
      </tbody>
    </table>
  </div>
  <div class="section">
    <p class="note">The leaderboard is refreshed every 5 days and includes only participants who opted to be listed.</p>
    <p class="note">Last updated on {last_updated}</p>
  </div>
  <div class="section">
    <a class="button" href="previousScores.html">Submit Scores</a>
    <a class="button" href="index.html">Back to main page</a>
  </div>
</body>
</html>
"""


def main():
    db = create_client(os.environ["SUPABASE_URL_2"], os.environ["SUPABASE_SERVICE_KEY_2"])
    rows = build_leaderboard(db)
    Path(OUTPUT_FILE).write_text(render(rows), encoding="utf-8")
    print(f"Generated {OUTPUT_FILE} with {len(rows)} listed contributors.")


if __name__ == "__main__":
    main()
