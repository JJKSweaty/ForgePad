"""Build the owner-only, browser-storage edition. Never copy raw question packages."""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / "frontend"
OUTPUT = FRONTEND / "dist-browser"

def catalog():
    questions = []
    fields = ("id", "version", "title", "description", "type", "difficulty", "topics", "duration_minutes",
              "language", "prompt", "constraints", "starter_files", "rubric", "follow_ups", "hints")
    for path in sorted((ROOT / "questions").glob("*.json")):
        package = json.loads(path.read_text())
        q = {key: package[key] for key in fields if key in package}
        if tests := package.get("test_config"):
            q["has_tests"] = True
            q["test_config"] = {"mode": tests["mode"], "tests": [
                {k:t[k] for k in ("id","name","stdin","expected_stdout","fixture") if k in t}
                for t in tests["tests"] if t.get("visibility") == "public"
            ]}
        questions.append(q)
    paths = json.loads((ROOT / "backend/forgepad/roadmaps.json").read_text())
    order = paths[0]["question_ids"]
    questions.sort(key=lambda q: order.index(q["id"]) if q["id"] in order else len(order))
    return {"questions": questions, "paths": paths}

if __name__ == "__main__":
    seed = catalog()
    subprocess.run(["npm","run","build","--","--mode","private-web","--outDir","dist-browser"],cwd=FRONTEND,check=True)
    (OUTPUT / "catalog.json").write_text(json.dumps(seed, separators=(",",":")))
    print("Browser-only", len(seed["questions"]), "questions:",OUTPUT)
