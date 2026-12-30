"""Local Retrieval-Augmented Generation (RAG) engine for Study Buddy.

Uses zero-dependency BM25-style scoring over curated Grade 6-12
Mathematics, Physics, and Chemistry curriculum cards in knowledge_base.json.
"""

from __future__ import annotations

import json
import math
import re
from collections import Counter
from pathlib import Path
from typing import Any

KB_PATH = Path(__file__).resolve().parent / "knowledge_base.json"

STOPWORDS = {
    "the", "and", "for", "that", "this", "with", "from", "what", "how", "why",
    "can", "you", "help", "me", "explain", "solve", "find", "about", "into",
    "your", "are", "was", "were", "will", "would", "please", "give", "show",
    "tell", "make", "does", "have", "has", "also", "then", "than", "when",
    "by", "step", "steps", "using", "value", "calculate", "compute", "of", "in", "on", "to",
}

SUBJECT_HINTS = {
    "Mathematics": {
        "math", "maths", "algebra", "geometry", "equation", "solve", "fraction",
        "quadratic", "triangle", "sin", "cos", "tan", "derivative", "integral",
        "calculus", "probability", "mean", "median", "exponent", "log", "polynomial",
        "factor", "parabola", "slope", "hypotenuse", "decimal", "ratio", "percentage",
    },
    "Physics": {
        "physics", "force", "velocity", "speed", "acceleration", "gravity", "newton",
        "projectile", "energy", "kinetic", "potential", "power", "work", "ohm",
        "voltage", "current", "resistance", "circuit", "lens", "mirror", "optics",
        "light", "refraction", "reflection", "wave", "sound", "frequency", "momentum",
        "friction", "joule", "watt", "ampere", "volt", "hertz",
    },
    "Chemistry": {
        "chemistry", "atom", "proton", "neutron", "electron", "molecule", "bond",
        "ionic", "covalent", "acid", "base", "ph", "salt", "reaction", "balance",
        "chemical", "mole", "molarity", "avogadro", "gas", "boyle", "charles",
        "organic", "carbon", "alkane", "alkene", "periodic", "element", "h2o", "co2",
        "nacl", "hcl", "naoh", "valency", "stoichiometry", "oxidation",
    },
}


def _tokenize(text: str) -> list[str]:
    cleaned = re.sub(r"[^a-z0-9²³⁺⁻θΔ]+", " ", (text or "").lower())
    tokens = []
    for tok in cleaned.split():
        if len(tok) <= 1 and tok not in {"x", "y", "f", "v", "p"}:
            continue
        if tok in STOPWORDS:
            continue
        # Light suffix stemming for better recall
        stem = tok
        if len(stem) > 5 and stem.endswith("ing"):
            stem = stem[:-3]
        elif len(stem) > 4 and stem.endswith("es"):
            stem = stem[:-2]
        elif len(stem) > 4 and stem.endswith("s"):
            stem = stem[:-1]
        tokens.append(stem)
    return tokens


class CurriculumRAG:
    def __init__(self, kb_path: Path = KB_PATH) -> None:
        self.cards: list[dict[str, Any]] = json.loads(kb_path.read_text(encoding="utf-8"))
        self.doc_tokens: list[Counter[str]] = []
        self.doc_lengths: list[int] = []
        df: Counter[str] = Counter()

        for card in self.cards:
            blob = " ".join(
                [
                    card.get("subject", ""),
                    card.get("topic", ""),
                    " ".join(card.get("keywords", [])),
                    card.get("summary", ""),
                    card.get("formula", ""),
                ]
            )
            toks = _tokenize(blob)
            counts = Counter(toks)
            self.doc_tokens.append(counts)
            self.doc_lengths.append(len(toks))
            for term in counts:
                df[term] += 1

        self.avg_len = sum(self.doc_lengths) / max(1, len(self.doc_lengths))
        self.n_docs = len(self.cards)
        self.idf = {
            term: math.log(1 + (self.n_docs - freq + 0.5) / (freq + 0.5))
            for term, freq in df.items()
        }

    def detect_subject(self, query: str, preferred: str = "Auto") -> str:
        if preferred in ("Mathematics", "Physics", "Chemistry"):
            return preferred
        low = (query or "").lower()
        scores = {subj: 0 for subj in SUBJECT_HINTS}
        for subj, terms in SUBJECT_HINTS.items():
            for t in terms:
                if t in low:
                    scores[subj] += 1
        best = max(scores, key=scores.get)
        if scores[best] > 0:
            return best
        # Check formula syntax clues
        if re.search(r"[0-9]\s*[xyz]\s*[\+\-\^=]|x\^2|x²", low):
            return "Mathematics"
        if re.search(r"\b[A-Z][a-z]?\d*\s*\+\s*[A-Z]", query or ""):
            return "Chemistry"
        return "Mathematics"

    def retrieve(
        self,
        query: str,
        grade: int = 8,
        subject: str = "Auto",
        top_k: int = 2,
    ) -> list[dict[str, Any]]:
        q_tokens = _tokenize(query)
        if not q_tokens:
            return []

        k1, b = 1.4, 0.75
        scored: list[tuple[float, dict[str, Any]]] = []
        low_q = query.lower().replace("²", "^2").replace("³", "^3")

        for i, card in enumerate(self.cards):
            score = 0.0
            tf_map = self.doc_tokens[i]
            dl = self.doc_lengths[i]
            for term in q_tokens:
                tf = tf_map.get(term, 0)
                if tf > 0:
                    idf = self.idf.get(term, 0.5)
                    denom = tf + k1 * (1 - b + b * dl / max(1.0, self.avg_len))
                    score += idf * (tf * (k1 + 1)) / denom

            # Exact keyword phrase boost (word-bounded for short tokens)
            for kw in card.get("keywords", []):
                kl = kw.lower()
                if len(kl) <= 2:
                    if re.search(rf"\b{re.escape(kl)}\b", low_q):
                        score += 1.0
                elif kl in low_q:
                    score += 2.2

            # Explicit x^2 boost for Quadratic Equations
            if card.get("id") == "math-quadratic" and re.search(r"x\^2", low_q):
                score += 3.0

            # Subject match & grade proximity boost
            if subject in ("Mathematics", "Physics", "Chemistry") and card.get("subject") == subject:
                score += 1.1
            if grade in card.get("grades", []):
                score += 0.35

            if score >= 1.8:
                scored.append((round(score, 2), card))

        scored.sort(key=lambda item: item[0], reverse=True)
        results = []
        for sc, card in scored[:top_k]:
            results.append(
                {
                    "id": card["id"],
                    "subject": card["subject"],
                    "topic": card["topic"],
                    "formula": card["formula"],
                    "summary": card["summary"],
                    "example": card["example"],
                    "real_world": card["real_world"],
                    "hint": card["hint"],
                    "score": sc,
                }
            )
        return results

    def all_cards(self, subject: str | None = None) -> list[dict[str, Any]]:
        if subject in ("Mathematics", "Physics", "Chemistry"):
            return [c for c in self.cards if c.get("subject") == subject]
        return self.cards


rag_engine = CurriculumRAG()
