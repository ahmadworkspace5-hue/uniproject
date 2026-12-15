"""CV parsing for PDF, DOCX and TXT uploads.

Extracts text (PyMuPDF, python-docx, or plain text) and heuristically
parses education, skills, experience and interests into a structured
profile. Heuristics only — the parsed profile is returned for review
and the user can correct it.
"""
import io
import re

SKILL_KEYWORDS = [
    "python", "java", "c++", "c#", "javascript", "typescript", "sql", "r",
    "machine learning", "deep learning", "nlp", "computer vision",
    "data analysis", "data science", "statistics", "tensorflow", "pytorch",
    "scikit-learn", "pandas", "numpy", "flask", "fastapi", "django",
    "react", "node.js", "git", "docker", "linux", "research", "writing",
    "matlab", "excel", "power bi", "tableau", "aws", "azure", "spark",
    "hadoop", "opencv", "keras", "transformers", "llm", "rag",
]

_DEGREE_RE = re.compile(
    r"\b(ph\.?d|doctorate|m\.?phil|m\.?s\.?c|m\.?s|m\.?a|master'?s?|b\.?s\.?c|b\.?s|b\.?a|bachelor'?s?)\b"
    r"[^,\n]{0,80}", re.IGNORECASE)
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_YEAR_RE = re.compile(r"\b(19|20)\d{2}\b")
_SECTION_RE = re.compile(r"^(education|experience|skills|interests|projects|publications)\b", re.IGNORECASE)


def extract_text(filename: str, content: bytes) -> str:
    name = (filename or "").lower()
    if name.endswith(".pdf"):
        import fitz  # PyMuPDF

        text = []
        with fitz.open(stream=content, filetype="pdf") as doc:
            for page in doc:
                text.append(page.get_text())
        return "\n".join(text)
    if name.endswith(".docx"):
        import docx

        doc = docx.Document(io.BytesIO(content))
        return "\n".join(p.text for p in doc.paragraphs)
    if name.endswith(".txt"):
        return content.decode("utf-8", errors="ignore")
    raise ValueError("Unsupported file type. Upload a PDF, DOCX or TXT file.")


def _split_sections(text: str) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {"other": []}
    current = "other"
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        m = _SECTION_RE.match(line)
        if m and len(line) < 40:
            current = m.group(1).lower()
            sections.setdefault(current, [])
            continue
        sections.setdefault(current, []).append(line)
    return sections


def parse_cv_text(text: str) -> dict:
    sections = _split_sections(text)
    lowered = text.lower()
    skills = sorted({kw for kw in SKILL_KEYWORDS if kw in lowered})

    education = []
    for line in sections.get("education", []) + [l for l in text.splitlines() if _DEGREE_RE.search(l)]:
        m = _DEGREE_RE.search(line)
        if m and line not in [e.get("raw") for e in education]:
            education.append({"degree": m.group(0).strip(), "raw": line.strip()})
    education = [{"degree": e["degree"], "field": "", "institution": e["raw"][:120]} for e in education[:10]]

    experience = []
    for line in sections.get("experience", []):
        if len(line) > 8:
            years = _YEAR_RE.findall(line)
            experience.append({"role": line[:150], "years": years})
    experience = experience[:10]

    interests = []
    for line in sections.get("interests", []):
        interests.extend([p.strip() for p in re.split(r"[,;]", line) if p.strip()])
    interests = interests[:20]

    email_m = _EMAIL_RE.search(text)
    first_lines = [l.strip() for l in text.splitlines() if l.strip()][:3]
    full_name = first_lines[0] if first_lines and len(first_lines[0]) < 60 and "@" not in first_lines[0] else None

    degree_level = None
    for cand, rank in (("phd", "PhD"), ("mphil", "MPhil"), ("ms", "MS"), ("master", "MS"), ("bs", "BS"), ("bachelor", "BS")):
        if cand in lowered:
            degree_level = rank
            break

    return {
        "full_name": full_name,
        "email": email_m.group(0) if email_m else None,
        "degree_level": degree_level,
        "skills": skills,
        "interests": interests,
        "education": education,
        "experience": experience,
        "experience_years": float(len(experience)),
        "summary": " ".join(first_lines[1:3])[:500] if len(first_lines) > 1 else None,
        "cv_text": text[:20000],
    }


def parse_cv(filename: str, content: bytes) -> dict:
    return parse_cv_text(extract_text(filename, content))
