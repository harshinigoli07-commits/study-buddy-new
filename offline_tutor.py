"""Honest offline fallback tutor & quiz bank for Study Buddy.

Activates automatically when offline or if the live Gemini/finetuned endpoint
is unreachable. Grounded in knowledge_base.json and sympy_checker.py.
"""

from __future__ import annotations

from typing import Any

from rag_engine import rag_engine
from sympy_checker import verify_query

OFFLINE_QUIZZES: dict[str, list[dict[str, Any]]] = {
    "Mathematics": [
        {
            "question": "If 3x + 5 = 20, what is the value of x?",
            "options": ["x = 3", "x = 5", "x = 7", "x = 15"],
            "answer": 1,
            "why": "Subtract 5 from both sides to get 3x = 15, then divide by 3 to get x = 5.",
        },
        {
            "question": "What is the discriminant (Δ) of x² − 6x + 9 = 0?",
            "options": ["−36", "0", "18", "36"],
            "answer": 1,
            "why": "Δ = b² − 4ac = (−6)² − 4(1)(9) = 36 − 36 = 0, meaning one repeated real root (x = 3).",
        },
        {
            "question": "In a right triangle with legs 6 cm and 8 cm, what is the hypotenuse?",
            "options": ["9 cm", "10 cm", "12 cm", "14 cm"],
            "answer": 1,
            "why": "By Pythagoras: c² = 6² + 8² = 36 + 64 = 100, so c = √100 = 10 cm.",
        },
        {
            "question": "What is 1/3 + 1/6?",
            "options": ["2/9", "1/2", "1/3", "2/3"],
            "answer": 1,
            "why": "Convert 1/3 to 2/6 using LCM 6: 2/6 + 1/6 = 3/6 = 1/2.",
        },
    ],
    "Physics": [
        {
            "question": "A 12 V battery drives current through a 4 Ω resistor. What is the current?",
            "options": ["0.33 A", "3 A", "8 A", "48 A"],
            "answer": 1,
            "why": "By Ohm's Law, I = V / R = 12 V / 4 Ω = 3 A.",
        },
        {
            "question": "At what launch angle (on flat ground, no air drag) does a projectile reach maximum range?",
            "options": ["30°", "45°", "60°", "90°"],
            "answer": 1,
            "why": "Range R = (v₀² sin 2θ)/g is maximized when sin(2θ) = 1, which occurs at 2θ = 90°, so θ = 45°.",
        },
        {
            "question": "A 3 kg object accelerates at 4 m/s². What is the net force acting on it?",
            "options": ["0.75 N", "7 N", "12 N", "24 N"],
            "answer": 2,
            "why": "Newton's Second Law gives F = m · a = 3 kg × 4 m/s² = 12 N.",
        },
        {
            "question": "What is the kinetic energy of a 2 kg ball moving at 3 m/s?",
            "options": ["6 J", "9 J", "12 J", "18 J"],
            "answer": 1,
            "why": "KE = ½ m v² = ½ × 2 × 3² = 9 J.",
        },
    ],
    "Chemistry": [
        {
            "question": "Which balanced equation correctly represents the formation of water?",
            "options": ["H₂ + O₂ → H₂O", "2H₂ + O₂ → 2H₂O", "H₂ + 2O₂ → 2H₂O", "2H + O → H₂O"],
            "answer": 1,
            "why": "2H₂ + O₂ → 2H₂O has 4 H atoms and 2 O atoms on both sides, satisfying conservation of mass.",
        },
        {
            "question": "What is the pH of a neutral aqueous solution at 25°C?",
            "options": ["0", "5", "7", "14"],
            "answer": 2,
            "why": "On the pH scale (0–14), pH < 7 is acidic, pH = 7 is neutral (pure water), and pH > 7 is basic.",
        },
        {
            "question": "Carbon has atomic number 6. What is its Bohr shell electron configuration?",
            "options": ["2, 4", "2, 6", "4, 2", "2, 2, 2"],
            "answer": 0,
            "why": "The K shell holds at most 2 electrons, leaving 4 valence electrons in the L shell: 2, 4.",
        },
        {
            "question": "What type of bond forms between Sodium (Na) and Chlorine (Cl) in NaCl?",
            "options": ["Covalent bond", "Ionic bond", "Metallic bond", "Hydrogen bond"],
            "answer": 1,
            "why": "Sodium transfers one electron to chlorine, forming Na⁺ and Cl⁻ ions attracted electrostatically.",
        },
    ],
}


def build_offline_reply(
    message: str,
    grade: int,
    subject: str,
    pedagogy: str,
    has_image: bool = False,
) -> dict[str, Any]:
    detected_subject = rag_engine.detect_subject(message, subject)
    citations = rag_engine.retrieve(message, grade=grade, subject=detected_subject, top_k=2)
    check = verify_query(message)

    lines: list[str] = []
    if has_image:
        lines.append(
            "Offline Mode Note: Handwriting image transcription needs a live Vision-Language Model (Gemini). "
            "You can type the equation below and I will solve and verify it immediately offline!"
        )
        lines.append("")

    if check:
        lines.append(f"Verified Result ({check['engine']} — {check['kind']}):")
        lines.append(f"  {check['input']}  ⇒  {check['result']}")
        lines.append("")

    if citations:
        top = citations[0]
        if pedagogy == "socratic":
            lines.append(f"Let's think through **{top['topic']}** ({top['subject']}):")
            lines.append(f"• Key formula: {top['formula']}")
            lines.append(f"• First hint: {top['hint']}")
            lines.append("")
            lines.append("Try this step first and reply with your attempt—or click 'Show full solution'!")
        else:
            lines.append(f"Concept Guide — **{top['topic']}** ({top['subject']}):")
            lines.append(f"• Summary: {top['summary']}")
            lines.append(f"• Formula: {top['formula']}")
            lines.append(f"• Worked Example: {top['example']}")
            lines.append(f"• Real-World Connection: {top['real_world']}")
    else:
        lines.append(
            f"I'm currently running in Offline Study Mode for Grade {grade} {detected_subject}."
        )
        if not check:
            lines.append(
                "Try asking about equations (e.g., 'solve x^2 - 5x + 6 = 0'), derivatives, "
                "balancing equations (e.g., 'balance H2 + O2 -> H2O'), Ohm's law, projectile motion, "
                "acids & bases, or connect back online for full multilingual AI tutoring."
            )

    return {
        "reply": "\n".join(lines),
        "transcription": "",
        "subject": detected_subject,
        "topic": citations[0]["topic"] if citations else detected_subject,
        "real_world": citations[0]["real_world"] if citations else "",
        "follow_up": "Want to test yourself with a quick 3-question quiz on this topic?",
        "citations": citations,
        "verification": check,
        "provider": "offline-rag",
        "model_used": "Study Buddy Local RAG + SymPy",
    }


def get_offline_quiz(topic: str, subject: str = "Auto", count: int = 3) -> list[dict[str, Any]]:
    subj = rag_engine.detect_subject(topic, subject)
    pool = OFFLINE_QUIZZES.get(subj, OFFLINE_QUIZZES["Mathematics"])
    return pool[: max(1, min(len(pool), count))]
