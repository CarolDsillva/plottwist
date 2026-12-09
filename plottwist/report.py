"""Write a one-file HTML report a buyer can open in any browser."""
from __future__ import annotations

from pathlib import Path

from jinja2 import Environment, PackageLoader, select_autoescape

from .checks import COVERAGE_GAPS, COVERAGE_LABEL, SEVERITY_LABEL

VERDICT_NOTE = {
    "STOP": "Serious problems found. Do not pay until each one below is explained and fixed.",
    "ASK YOUR LAWYER": "Some problems found. Ask a property lawyer about each one before you pay.",
    "INCOMPLETE": "Some checks could not run because facts are missing. Get the missing papers first.",
    "NO PROBLEMS FOUND": "These checks found no problems in the papers given. "
                         "That does not mean the title is safe; it only means these checks passed.",
}

_env = Environment(loader=PackageLoader("plottwist", "templates"),
                   autoescape=select_autoescape(["html"]))


def render(result: dict) -> str:
    return _env.get_template("report.html").render(
        r=result, label=SEVERITY_LABEL, coverage_label=COVERAGE_LABEL, coverage_gaps=COVERAGE_GAPS, note=VERDICT_NOTE.get(result["verdict"], ""))


def write(result: dict, out: str | Path) -> Path:
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(render(result), encoding="utf-8")
    return out
