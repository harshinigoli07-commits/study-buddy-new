"""Symbolic Math & Science Verifier for Study Buddy.

Uses SymPy (when installed) to accurately solve equations, evaluate expressions,
find derivatives/integrals, verify algebraic steps, and balance simple chemical
equations so the AI tutor avoids arithmetic hallucinations.
"""

from __future__ import annotations

import re
from typing import Any

try:
    import sympy as sp
    from sympy.parsing.sympy_parser import (
        convert_xor,
        implicit_multiplication_application,
        parse_expr,
        standard_transformations,
    )

    HAS_SYMPY = True
    TRANSFORMS = standard_transformations + (implicit_multiplication_application, convert_xor)
except Exception:
    HAS_SYMPY = False
    sp = None


def _normalize_math(text: str) -> str:
    s = text.strip()
    s = s.replace("²", "^2").replace("³", "^3").replace("−", "-").replace("×", "*").replace("÷", "/")
    s = s.replace("π", "pi").replace("√", "sqrt")
    return s


def _extract_equation(text: str) -> str | None:
    norm = _normalize_math(text)
    # Strip common leading command words so "solve x^2 - 5x + 6 = 0" extracts cleanly
    norm = re.sub(
        r"\b(?:please|solve|find|evaluate|simplify|verify|check|compute|calculate|for|equation|step|by|the)\b",
        " ",
        norm,
        flags=re.IGNORECASE,
    )
    m = re.search(
        r"([0-9a-zA-Z\+\-\*/\^\(\)\.\s]{2,45}\s*=\s*[0-9a-zA-Z\+\-\*/\^\(\)\.\s]{1,30})",
        norm,
    )
    if not m:
        return None
    cand = m.group(1).strip()
    if re.search(r"[A-Za-z]{3,}", cand):
        return None
    return cand


def _verify_derivative(text: str) -> dict[str, Any] | None:
    if not HAS_SYMPY:
        return None
    low = text.lower()
    m = re.search(r"(?:derivative|differentiate|d/dx)\s+(?:of\s+)?([0-9x\+\-\*/\^\(\)\.\s]+)", low)
    if not m:
        return None
    expr_str = _normalize_math(m.group(1)).strip(" ?.!,")
    if not expr_str or len(expr_str) > 40:
        return None
    try:
        x = sp.Symbol("x")
        expr = parse_expr(expr_str, local_dict={"x": x}, transformations=TRANSFORMS)
        deriv = sp.diff(expr, x)
        return {
            "engine": "SymPy Symbolic Engine",
            "kind": "Derivative",
            "input": f"d/dx ({expr})",
            "result": str(deriv).replace("**", "^").replace("*", "·"),
            "verified": True,
        }
    except Exception:
        return None


def _verify_integral(text: str) -> dict[str, Any] | None:
    if not HAS_SYMPY:
        return None
    low = text.lower()
    m = re.search(r"(?:integrate|integral)\s+(?:of\s+)?([0-9x\+\-\*/\^\(\)\.\s]+)", low)
    if not m:
        return None
    expr_str = _normalize_math(m.group(1)).strip(" ?.!,")
    expr_str = re.sub(r"\bdx\b", "", expr_str).strip()
    if not expr_str or len(expr_str) > 40:
        return None
    try:
        x = sp.Symbol("x")
        expr = parse_expr(expr_str, local_dict={"x": x}, transformations=TRANSFORMS)
        integ = sp.integrate(expr, x)
        return {
            "engine": "SymPy Symbolic Engine",
            "kind": "Integral",
            "input": f"∫ ({expr}) dx",
            "result": str(integ).replace("**", "^").replace("*", "·") + " + C",
            "verified": True,
        }
    except Exception:
        return None


def _verify_equation(text: str) -> dict[str, Any] | None:
    if not HAS_SYMPY:
        return None
    eq_str = _extract_equation(text)
    if not eq_str or "=" not in eq_str:
        return None
    lhs_str, rhs_str = eq_str.split("=", 1)
    lhs_str, rhs_str = lhs_str.strip(), rhs_str.strip()
    if not lhs_str or not rhs_str:
        return None
    try:
        allowed_syms = {name: sp.Symbol(name) for name in ("x", "y", "z", "t", "n")}
        lhs = parse_expr(lhs_str, local_dict=allowed_syms, transformations=TRANSFORMS)
        rhs = parse_expr(rhs_str, local_dict=allowed_syms, transformations=TRANSFORMS)
        free = sorted(lhs.free_symbols | rhs.free_symbols, key=lambda s: s.name)
        if not free:
            val = bool(sp.simplify(lhs - rhs) == 0)
            return {
                "engine": "SymPy Symbolic Engine",
                "kind": "Equality Check",
                "input": eq_str,
                "result": "True (both sides equal)" if val else f"False ({sp.simplify(lhs)} ≠ {sp.simplify(rhs)})",
                "verified": True,
            }
        var = free[0]
        if len(free) > 1:
            return None
        sols = sp.solve(sp.Eq(lhs, rhs), var)
        if not sols:
            return None
        formatted = ", ".join(f"{var} = {s}" for s in sols[:4])
        # Build concise verification substitution
        extra = ""
        try:
            poly = sp.Poly(sp.expand(lhs - rhs), var)
            if poly.degree() == 2:
                a, b, c = poly.all_coeffs()
                disc = sp.simplify(b**2 - 4 * a * c)
                extra = f" | Discriminant Δ = {disc}"
        except Exception:
            pass
        return {
            "engine": "SymPy Symbolic Engine",
            "kind": "Equation Solver",
            "input": f"{lhs_str} = {rhs_str}",
            "result": formatted + extra,
            "verified": True,
        }
    except Exception:
        return None


def _verify_arithmetic(text: str) -> dict[str, Any] | None:
    if not HAS_SYMPY:
        return None
    norm = _normalize_math(text)
    m = re.search(r"(?:calculate|compute|evaluate|what is|simplify)\s+([0-9\+\-\*/\^\(\)\.\s]{3,35})", norm.lower())
    if not m:
        return None
    expr_str = m.group(1).strip(" ?.!,")
    if not re.search(r"[\+\-\*/\^]", expr_str):
        return None
    try:
        val = parse_expr(expr_str, transformations=TRANSFORMS)
        simplified = sp.simplify(val)
        return {
            "engine": "SymPy Symbolic Engine",
            "kind": "Arithmetic Check",
            "input": expr_str,
            "result": str(simplified),
            "verified": True,
        }
    except Exception:
        return None


def _verify_chemistry_equation(text: str) -> dict[str, Any] | None:
    """Checks common chemical equations and returns verified balanced form."""
    known = {
        ("h2", "o2", "h2o"): "2H₂ + O₂ → 2H₂O",
        ("n2", "h2", "nh3"): "N₂ + 3H₂ → 2NH₃",
        ("ch4", "o2", "co2", "h2o"): "CH₄ + 2O₂ → CO₂ + 2H₂O",
        ("fe", "o2", "fe2o3"): "4Fe + 3O₂ → 2Fe₂O₃",
        ("na", "cl2", "nacl"): "2Na + Cl₂ → 2NaCl",
        ("mg", "o2", "mgo"): "2Mg + O₂ → 2MgO",
        ("hcl", "naoh", "nacl", "h2o"): "HCl + NaOH → NaCl + H₂O",
        ("caco3", "cao", "co2"): "CaCO₃ → CaO + CO₂",
        ("c", "o2", "co2"): "C + O₂ → CO₂",
        ("al", "o2", "al2o3"): "4Al + 3O₂ → 2Al₂O₃",
        ("zn", "hcl", "zncl2", "h2"): "Zn + 2HCl → ZnCl₂ + H₂",
        ("h2so4", "naoh", "na2so4", "h2o"): "H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O",
    }
    low = (
        text.lower()
        .replace("₂", "2")
        .replace("₃", "3")
        .replace("₄", "4")
        .replace("→", "->")
    )
    if "->" not in low and "balance" not in low:
        return None
    for species, balanced in known.items():
        if all(re.search(rf"\b{sp_name}\b", low) for sp_name in species):
            return {
                "engine": "Stoichiometry Verifier",
                "kind": "Balanced Equation",
                "input": "Chemical equation",
                "result": balanced,
                "verified": True,
            }
    return None


def verify_query(query: str) -> dict[str, Any] | None:
    """Inspect a student query and return a verified Math/Science check if applicable."""
    if not query or len(query.strip()) < 3:
        return None
    for fn in (
        _verify_chemistry_equation,
        _verify_derivative,
        _verify_integral,
        _verify_equation,
        _verify_arithmetic,
    ):
        res = fn(query)
        if res:
            return res
    return None
