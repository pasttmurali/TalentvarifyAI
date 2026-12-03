"""Job-specific, evidence-aware candidate evaluation used when an application is submitted."""

import json
import re
from typing import Any, Awaitable, Callable, Dict


CATEGORY_MAX = {
    "technical_skills": 30, "relevant_experience": 20, "projects": 15,
    "github_evidence": 10, "education": 8, "soft_skills": 7,
    "languages": 4, "professional_alignment": 3, "certifications": 3,
}

SYSTEM_PROMPT = """You are an enterprise-grade AI Candidate Evaluation Engine.
You evaluate every field of work: HR, recruiting, management, operations, sales, customer service, finance, healthcare,
education, engineering, trades, technology, and others. Never assume a job is a software role. The technical_skills
category is the existing schema name for role-specific hard/functional competencies in any occupation.
Evaluate the candidate specifically against the supplied JOB DESCRIPTION; never give a generic CV or profile-completeness score.
First classify job requirements as MANDATORY, IMPORTANT, PREFERRED, or OPTIONAL. Use all supplied profile evidence: technical and soft skills, detailed experience, projects, education, certifications, human languages, CV records, GitHub, portfolio, LinkedIn, and source metadata.
Evidence confidence is separate from suitability. Detailed experience, role-relevant outcomes, projects/initiatives/case studies,
certifications, portfolio evidence, and verified sources can support any role. GitHub is strong evidence only for jobs where code
or repositories are relevant. Never award points merely because an external URL is connected. API unavailable or missing API
fields must not lower suitability. When GitHub is not relevant to the job, treat github_evidence as NOT_APPLICABLE and award
its neutral maximum so a non-technical candidate is not penalized. Explain that it was not required. Do not double-count evidence.
Use exactly these existing category maxima: technical_skills 30, relevant_experience 20, projects 15, github_evidence 10, education 8, soft_skills 7, languages 4, professional_alignment 3, certifications 3. Interpret projects as role-relevant projects, initiatives, campaigns, portfolios, or case studies. Score job relevance, not quantity. The nine category scores must sum exactly to candidate_score and candidate_score must be 0..100.
Mandatory statuses are only PASS, FAIL, NOT_VERIFIED, MANUAL_REVIEW_REQUIRED, NOT_APPLICABLE. Missing information is NOT_VERIFIED, never automatically FAIL. Skill candidate_match is only STRONG_MATCH, MATCH, PARTIAL_MATCH, WEAK_MATCH, NO_EVIDENCE. Evidence strength is HIGH, MEDIUM, LOW, NONE.
Never use or infer gender, race, ethnicity, religion, sexuality, disability, marital status, age, appearance, or national origin. Never fabricate facts.
Return strict JSON only with: candidate_score, maximum_score=100, match_percentage, match_level, evidence_confidence, score_breakdown (all nine keys, each containing score,max,reason), mandatory_requirements, skill_analysis, strongest_matches, skill_gaps, experience_gaps, verification_gaps, candidate_strengths, concerns, recommendation {decision,reason}. Recommendation decision is one of HIGHLY_RECOMMENDED, RECOMMENDED, CONSIDER, MANUAL_REVIEW, NOT_RECOMMENDED."""


def _names(values, *fields):
    result = []
    for value in values or []:
        if isinstance(value, str): result.append(value)
        elif isinstance(value, dict):
            text = next((value.get(field) for field in fields if value.get(field)), None)
            if text: result.append(str(text))
    return result


# Extra aliases on top of cv_normalization.SKILL_ALIAS_MAP (keys are already normalized)
EXTRA_ALIASES = {
    "js": "javascript", "ecmascript": "javascript", "es6": "javascript", "vanilla js": "javascript",
    "ts": "typescript", "py": "python", "python3": "python", "golang": "go",
    "c sharp": "c#", "csharp": "c#", "cpp": "c++", "c plus plus": "c++",
    "vuejs": "vue", "vue.js": "vue", "vue js": "vue", "angularjs": "angular", "angular.js": "angular",
    "nextjs": "next.js", "next js": "next.js", "nuxtjs": "nuxt.js",
    "springboot": "spring boot", "dotnet": ".net", "asp.net core": "asp.net", "ms sql": "sql server", "mssql": "sql server",
    "html5": "html", "css3": "css", "tailwindcss": "tailwind", "tailwind css": "tailwind",
    "amazon aws": "aws", "google cloud platform": "gcp", "power bi": "power bi", "powerbi": "power bi",
    "ms excel": "excel", "microsoft excel": "excel",
}
# Different technologies whose names contain another skill's name. A requirement never
# matches these (e.g. "React" is not satisfied by "React Native", "SQL" not by "NoSQL").
DISTINCT_TECHNOLOGIES = {"react native", "nosql", "javascript", "typescript", "objective c", "sql server", "vue native", "c#", "c++"}

try:
    from cv_normalization import SKILL_ALIAS_MAP as _ALIAS_MAP
except Exception:  # pragma: no cover - module always present in the app
    _ALIAS_MAP = {}


def _normalize(value):
    text = " ".join(str(value or "").casefold().replace("_", " ").split())
    text = re.sub(r"(?<=[a-z])-(?=[a-z])", " ", text)       # "scikit-learn" -> "scikit learn"
    text = re.sub(r"\s+v?\d+(\.\d+)*$", "", text)          # "python 3.11" -> "python"
    return text.strip()


def _canon(value):
    """Canonical key for a skill name: aliases resolved, case/spacing/version removed."""
    text = _normalize(value)
    if not text:
        return ""
    text = EXTRA_ALIASES.get(text, text)
    alias = _ALIAS_MAP.get(text) or _ALIAS_MAP.get(text.replace(" ", ""))
    return EXTRA_ALIASES.get(_normalize(alias), _normalize(alias)) if alias else text


def _terms(value):
    return {_canon(x) for x in value if str(x).strip() and _canon(x)}


def _contains_phrase(text, phrase):
    return bool(re.search(rf"(?<![a-z0-9+#.]){re.escape(phrase)}(?![a-z0-9+#])", text))


def _skill_matches(required, evidence):
    """True when an evidence term really demonstrates the required skill.

    Exact canonical match, or the requirement appears as a whole phrase inside a longer
    evidence text (e.g. "Python" in "Built REST APIs with Python"). Substrings of other
    words never count ("Java" is not in "JavaScript"), and distinct technologies such as
    "React Native" or "NoSQL" never satisfy "React" or "SQL".
    """
    if not required or not evidence:
        return False
    if required == evidence:
        return True
    if evidence in DISTINCT_TECHNOLOGIES or required in DISTINCT_TECHNOLOGIES:
        return False
    if len(required) >= 3 and _contains_phrase(evidence, required):
        # block when the matched phrase is part of a distinct technology inside the evidence text
        return not any(_contains_phrase(evidence, tech) and _contains_phrase(tech, required) for tech in DISTINCT_TECHNOLOGIES)
    return False


def _ratio(required, candidate):
    required, candidate = _terms(required), _terms(candidate)
    if not required: return 1.0, []
    matches = [req for req in required if any(_skill_matches(req, item) for item in candidate)]
    return len(matches) / len(required), matches


# Generic job-title words that say nothing about the field ("Sales Manager" vs "HR Manager")
GENERIC_TITLE_WORDS = {
    "engineer", "developer", "manager", "senior", "junior", "lead", "intern", "internship", "trainee", "associate",
    "executive", "officer", "specialist", "assistant", "head", "staff", "principal", "consultant", "analyst",
    "coordinator", "director", "team", "member", "of", "and", "the", "for", "in", "at", "i", "ii", "iii", "sr", "jr",
}
# Experience relevance weights
RELEVANT_ROLE = 1.0        # role uses the job's required skills or is in the same field
TRANSFERABLE_ROLE = 0.25   # unrelated role: general work experience still counts a little
UNDETAILED_YEARS = 0.6     # only a years number on the profile, no work history to check


def _title_words(text):
    return {w for w in re.findall(r"[a-z0-9+#.]+", str(text or "").casefold()) if w not in GENERIC_TITLE_WORDS and len(w) >= 2}


def relevant_experience_years(job, required, experiences, profile_years):
    """Years of experience that are relevant to this job, plus an explanation.

    Each work-history entry counts fully when its role, description, responsibilities or
    technologies use the job's required skills, or its title shares a field word with the
    job title (e.g. "HR" in "HR Executive" for an "HR Manager" job). Unrelated roles count
    25 % as transferable experience. When there is no detailed history, the profile's
    years figure counts 60 % because relevance cannot be checked.
    """
    job_words = _title_words(job.get("title"))
    required_terms = _terms(required)
    total_months = relevant_months = 0.0
    relevant_roles, other_roles = [], []
    for item in experiences or []:
        if not isinstance(item, dict):
            continue
        months = float(item.get("duration_months") or 0)
        if months <= 0:
            continue
        role = str(item.get("role") or item.get("position") or item.get("title") or "")
        texts = [role, item.get("description"), *(item.get("technologies") or []), *(item.get("skills_used") or []),
                 *(item.get("responsibilities") or []), *(item.get("achievements") or [])]
        evidence = _terms([t for t in texts if isinstance(t, str) and t.strip()])
        uses_required = any(_skill_matches(req, ev) for req in required_terms for ev in evidence)
        same_field = bool(job_words & _title_words(role))
        weight = RELEVANT_ROLE if uses_required or same_field else TRANSFERABLE_ROLE
        total_months += months
        relevant_months += months * weight
        (relevant_roles if weight == RELEVANT_ROLE else other_roles).append(role or "Unnamed role")
    if total_months > 0:
        years = relevant_months / 12
        detail = (f"{years:.1f} relevant years from {total_months / 12:.1f} total. Relevant: {', '.join(relevant_roles[:3]) or 'none'}"
                  + (f"; partly counted (25%): {', '.join(other_roles[:3])}" if other_roles else "") + ".")
        return years, detail, bool(relevant_roles)
    if profile_years > 0:
        years = profile_years * UNDETAILED_YEARS
        return years, f"{profile_years:g} years listed on the profile without work history; counted at 60% ({years:.1f} years). Add your roles to get full credit.", False
    return 0.0, "No work experience recorded.", False


# Credit per required skill by strength of evidence
CREDIT_VERIFIED = 1.0      # independently verified: GitHub repositories or verified portfolio
CREDIT_DEMONSTRATED = 0.85 # used in a described project or work experience
CREDIT_CLAIMED = 0.6       # only listed as a skill on the profile/CV


def _score(maximum, ratio): return round(max(0.0, min(float(maximum), maximum * ratio)), 1)


SOFTWARE_EVIDENCE_TERMS = {
    "developer", "software", "software engineer", "programmer", "programming", "data scientist", "machine learning",
    "devops", "cloud", "cybersecurity", "frontend", "backend", "full stack", "mobile", "github", "git",
    "python", "java", "javascript", "typescript", "react", "node", "api", "database", "sql",
}
SCORING_RULES_VERSION = "unified-weighted-v3"


def _github_is_relevant(job, required):
    job_text = " ".join(str(job.get(key) or "") for key in ("title", "description", "skills")).casefold()
    return any(re.search(rf"(?<!\w){re.escape(term)}(?!\w)", job_text) for term in SOFTWARE_EVIDENCE_TERMS)


def deterministic_evaluation(job, candidate):
    required = [x.strip() for x in str(job.get("skills") or "").split(",") if x.strip()]
    skill_records = candidate.get("skills") or []
    tech = list(candidate.get("technical_skills") or []) + list(candidate.get("programming_languages") or []) + [
        str(x.get("skill")) for x in skill_records if isinstance(x, dict) and x.get("skill") and x.get("kind", "technical") != "soft"]
    soft = list(candidate.get("soft_skills") or []) + [str(x.get("skill")) for x in skill_records if isinstance(x, dict) and x.get("skill") and x.get("kind") == "soft"]
    role_skills = [*tech, *soft, *[str(x.get("skill")) for x in skill_records if isinstance(x, dict) and x.get("skill")]]
    experiences, projects = candidate.get("experience") or [], candidate.get("projects") or []
    education, certifications = candidate.get("education") or [], candidate.get("certifications") or []
    languages = _names(candidate.get("human_languages") or candidate.get("languages"), "language", "name")
    _, claimed_matches = _ratio(required, role_skills)
    project_evidence = [value for project in projects for value in [
        project.get("name"), project.get("description"), project.get("candidate_contribution"),
        *(project.get("technologies") or []), *(project.get("achievements") or []),
    ] if value]
    project_ratio, project_matches = _ratio(required, project_evidence)
    experience_evidence = [value for item in experiences if isinstance(item, dict) for value in [
        item.get("title"), item.get("position"), item.get("description"), *(item.get("technologies") or []),
        *(item.get("responsibilities") or []), *(item.get("achievements") or []),
    ] if value and isinstance(value, str)]
    _, experience_matches = _ratio(required, experience_evidence)
    github = candidate.get("github") or candidate.get("github_profile") or {}
    github_available = github.get("verification_status") in {"verified", "success"}
    github_ratio, github_matches = _ratio(required, (github.get("detected_skills") or []) if github_available else [])
    portfolio = candidate.get("portfolio_evidence") or {}
    portfolio_names = _names(portfolio.get("matched_skills"), "skill")
    _, portfolio_matches = _ratio(required, portfolio_names)

    # Evidence-weighted credit: verified > demonstrated in projects/work > only claimed.
    # For roles where GitHub/portfolio verification does not apply (e.g. HR, finance), being
    # demonstrated in projects or work experience is the strongest evidence available, so it
    # earns full credit; otherwise non-technical candidates could never reach the maximum.
    demonstrated_credit = CREDIT_DEMONSTRATED if _github_is_relevant(job, required) else CREDIT_VERIFIED
    required_keys = sorted(_terms(required))
    verified_set, demonstrated_set, claimed_set = set(github_matches) | set(portfolio_matches), set(project_matches) | set(experience_matches), set(claimed_matches)
    credit = {}
    for key in required_keys:
        credit[key] = (CREDIT_VERIFIED if key in verified_set else demonstrated_credit if key in demonstrated_set
                       else CREDIT_CLAIMED if key in claimed_set else 0.0)
    matched = [key for key in required_keys if credit[key] > 0]
    role_ratio = (sum(credit.values()) / len(required_keys)) if required_keys else 1.0
    counts = {"verified": sum(1 for k in matched if k in verified_set),
              "demonstrated": sum(1 for k in matched if k not in verified_set and k in demonstrated_set),
              "claimed": sum(1 for k in matched if k not in verified_set and k not in demonstrated_set)}
    required_years = float(job.get("experience") or 0)
    profile_years = float((candidate.get("personal_info") or {}).get("experience_years") or candidate.get("experience_years") or 0)
    candidate_years, experience_detail, has_relevant_role = relevant_experience_years(job, required, experiences, profile_years)
    exp_ratio = (min(1.0, candidate_years / required_years) if required_years
                 else 1.0 if has_relevant_role else 0.75 if candidate_years > 0 else 0.5)
    description = str(job.get("description") or "").casefold()
    soft_required = [s for s in soft if s.casefold() in description]
    soft_ratio = min(1.0, len(soft_required) / max(1, min(3, len(soft)))) if soft else 0
    language_matches = [lang for lang in languages if lang.casefold() in description]
    language_ratio = 1.0 if not any(word in description for word in ("language", "english", "sinhala", "tamil")) else min(1.0, len(language_matches))
    title_words = set(re.findall(r"[a-z0-9+#.]+", str(job.get("title") or "").casefold()))
    alignment_words = set(re.findall(r"[a-z0-9+#.]+", f"{(candidate.get('personal_info') or {}).get('headline', '')} {candidate.get('professional_summary', '')}".casefold()))
    alignment_ratio = len(title_words & alignment_words) / max(1, len(title_words))
    cert_relevant = [c for c in certifications if any(term in str(c).casefold() for term in required + list(title_words))]
    edu_text = " ".join(str(x) for x in education).casefold()
    education_terms = [*required, *title_words]
    edu_relevance = 1.0 if education and any(str(x).casefold() in edu_text for x in education_terms) else 0.5 if education else 0
    github_relevant = _github_is_relevant(job, required)
    breakdown = {
        "technical_skills": (_score(30, role_ratio),
            f"Matched {len(matched)} of {len(required_keys)} required skills: {counts['verified']} verified (GitHub/portfolio, full credit), "
            f"{counts['demonstrated']} shown in projects or work experience ({int(demonstrated_credit * 100)}% credit), "
            f"{counts['claimed']} only listed on the profile ({int(CREDIT_CLAIMED * 100)}% credit)."),
        "relevant_experience": (_score(20, exp_ratio), f"{experience_detail} Required: {required_years:g} years."),
        "projects": (_score(15, project_ratio), f"Projects, initiatives, or case studies support {len(project_matches)} job requirements."),
        "github_evidence": (
            _score(10, github_ratio) if github_relevant and github_available else 0 if github_relevant else 10,
            "GitHub repository evidence supports relevant competencies." if github_matches
            else "GitHub evidence was relevant but unavailable." if github_relevant
            else "GitHub evidence is not applicable to this role and does not reduce suitability.",
        ),
        "education": (_score(8, edu_relevance), "Education was evaluated for relevance to this job."),
        "soft_skills": (_score(7, soft_ratio), "Soft skills were credited only when relevant to the job description."),
        "languages": (_score(4, language_ratio), "Human-language evidence was evaluated only against communication requirements."),
        "professional_alignment": (_score(3, alignment_ratio), "Headline and professional summary were compared with the target role."),
        "certifications": (_score(3, min(1, len(cert_relevant))), "Only job-relevant certifications received credit."),
    }
    output_breakdown = {key: {"score": value[0], "max": CATEGORY_MAX[key], "reason": value[1]} for key, value in breakdown.items()}
    total = round(sum(x["score"] for x in output_breakdown.values()), 1)
    level = "Exceptional Match" if total >= 90 else "Strong Match" if total >= 80 else "Good Match" if total >= 70 else "Moderate Match" if total >= 60 else "Weak/Borderline Match" if total >= 50 else "Low Match"
    confidence_sources = sum(bool(x) for x in (experiences, projects, education, certifications, github_matches, portfolio_matches))
    confidence = min(95, 35 + confidence_sources * 10)
    skill_analysis = []
    for skill in required:
        key = _canon(skill)
        sources = [source for source, found in (("Profile/CV", claimed_set), ("Work experience", set(experience_matches)), ("Projects", set(project_matches)),
                                                ("GitHub", set(github_matches)), ("Portfolio", set(portfolio_matches))) if key in found]
        value = credit.get(key, 0.0)
        skill_analysis.append({"skill": skill, "importance": "IMPORTANT", "candidate_match": "MATCH" if value > 0 else "NO_EVIDENCE",
            "evidence_sources": sources,
            "evidence_strength": "HIGH" if key in verified_set else "MEDIUM" if key in demonstrated_set else "LOW" if value > 0 else "NONE",
            "score_percentage": int(round(value * 100)),
            "explanation": ("Verified by independent evidence." if key in verified_set else "Demonstrated in projects or work experience." if key in demonstrated_set
                            else "Listed on the profile only; verify in interview." if value > 0 else "No evidence found for this skill.")})
    # Show skills exactly as the recruiter wrote them in the job ("FastAPI", not "fastapi")
    labels = {}
    for original in required:
        labels.setdefault(_canon(original), original)
    label = lambda key: labels.get(key, key)
    mandatory = []
    all_candidate_text = json.dumps(candidate, default=str).casefold()
    for requirement in job.get("must_have_requirements") or []:
        # (named requirement_text, not `label`, so the skill-label helper above is not overwritten)
        requirement_text, kind = str(requirement.get("requirement") or ""), str(requirement.get("type") or "other")
        present = bool(requirement_text and requirement_text.casefold() in all_candidate_text)
        mandatory.append({"requirement": requirement_text, "status": "PASS" if present else "NOT_VERIFIED",
            "evidence": f"Candidate records contain {requirement_text}." if present else "No conclusive evidence was found.",
            "reason": f"Evaluated as a mandatory {kind} requirement without converting missing data to failure."})
    return {"candidate_score": total, "maximum_score": 100, "match_percentage": total, "match_level": level,
        "evidence_confidence": confidence, "score_breakdown": output_breakdown, "mandatory_requirements": mandatory, "skill_analysis": skill_analysis,
        "strongest_matches": [label(k) for k in sorted(matched)][:5], "skill_gaps": [label(k) for k in sorted(set(required_keys) - set(matched))], "experience_gaps": ([f"Needs {required_years:g} relevant years; has {candidate_years:.1f}."] if required_years and candidate_years < required_years else []),
        "verification_gaps": ([] if not github_relevant or github_available else ["GitHub evidence unavailable or unverified"]), "candidate_strengths": [label(k) for k in sorted(matched)][:5],
        "concerns": [], "recommendation": {"decision": "HIGHLY_RECOMMENDED" if total >= 90 else "RECOMMENDED" if total >= 75 else "CONSIDER" if total >= 55 else "MANUAL_REVIEW" if confidence < 60 else "NOT_RECOMMENDED", "reason": f"Job-specific evidence score is {total}/100 with {confidence}% evidence confidence."}}


def normalize_result(raw, fallback):
    result = raw if isinstance(raw, dict) else fallback
    incoming = result.get("score_breakdown") if isinstance(result.get("score_breakdown"), dict) else {}
    clean = {}
    for key, maximum in CATEGORY_MAX.items():
        item = incoming.get(key) if isinstance(incoming.get(key), dict) else {}
        try: value = float(item.get("score", 0))
        except (TypeError, ValueError): value = 0
        clean[key] = {"score": round(max(0, min(maximum, value)), 1), "max": maximum, "reason": str(item.get("reason") or "No relevant evidence was identified.")[:1000]}
    result["score_breakdown"] = clean
    result["candidate_score"] = result["match_percentage"] = round(sum(x["score"] for x in clean.values()), 1)
    result["maximum_score"] = 100
    try: result["evidence_confidence"] = round(max(0, min(100, float(result.get("evidence_confidence", fallback["evidence_confidence"])))), 1)
    except (TypeError, ValueError): result["evidence_confidence"] = fallback["evidence_confidence"]
    total = result["candidate_score"]
    result["match_level"] = "Exceptional Match" if total >= 90 else "Strong Match" if total >= 80 else "Good Match" if total >= 70 else "Moderate Match" if total >= 60 else "Weak/Borderline Match" if total >= 50 else "Low Match"
    for key in ("mandatory_requirements", "skill_analysis", "strongest_matches", "skill_gaps", "experience_gaps", "verification_gaps", "candidate_strengths", "concerns"):
        if not isinstance(result.get(key), list): result[key] = fallback[key]
    allowed_decisions = {"HIGHLY_RECOMMENDED", "RECOMMENDED", "CONSIDER", "MANUAL_REVIEW", "NOT_RECOMMENDED"}
    if not isinstance(result.get("recommendation"), dict) or result["recommendation"].get("decision") not in allowed_decisions:
        result["recommendation"] = fallback["recommendation"]
    return result


# -----------------------------------------------------------------------------------------
# OFFICIAL JOB-MATCH SCORE
# This service is the single source of truth for "how well does this candidate fit this job".
# The detailed 9-category evaluation is grouped into the recruiter's 7 pre-interview weight
# categories, so the recruiter's "Scoring allocation" really controls the final score.
# -----------------------------------------------------------------------------------------
from domain import DEFAULT_WEIGHTS, PROFILE_CATEGORIES

# Which detailed categories feed each recruiter weight category
WEIGHT_GROUPS = {
    "technical_skills": ("technical_skills",),
    "experience": ("relevant_experience",),
    "projects": ("projects",),
    "education": ("education",),
    "certifications": ("certifications",),
    "github_evidence": ("github_evidence",),
    "job_relevance": ("soft_skills", "languages", "professional_alignment"),
}


def _level(total):
    return ("Exceptional Match" if total >= 90 else "Strong Match" if total >= 80 else "Good Match" if total >= 70
            else "Moderate Match" if total >= 60 else "Weak/Borderline Match" if total >= 50 else "Low Match")


def _decision(total, confidence):
    return ("HIGHLY_RECOMMENDED" if total >= 90 else "RECOMMENDED" if total >= 75 else "CONSIDER" if total >= 55
            else "MANUAL_REVIEW" if confidence < 60 else "NOT_RECOMMENDED")


def job_weights(job):
    """The job's pre-interview weights (falls back to defaults for old/invalid jobs)."""
    raw = (job or {}).get("scoring_weights") or {}
    weights = {}
    for key in PROFILE_CATEGORIES:
        try:
            weights[key] = max(0.0, float(raw.get(key, DEFAULT_WEIGHTS[key])))
        except (TypeError, ValueError):
            weights[key] = float(DEFAULT_WEIGHTS[key])
    if sum(weights.values()) <= 0:
        weights = {key: float(DEFAULT_WEIGHTS[key]) for key in PROFILE_CATEGORIES}
    return weights


def apply_job_weights(result, job):
    """Rescale every category to the job's weights so the 9 categories still sum to 0..100."""
    weights = job_weights(job)
    weight_total = sum(weights.values())
    breakdown = result.get("score_breakdown") or {}
    for group, members in WEIGHT_GROUPS.items():
        group_max = weights[group] / weight_total * 100
        default_group_max = sum(CATEGORY_MAX[m] for m in members)
        for member in members:
            item = breakdown.get(member) or {"score": 0, "max": CATEGORY_MAX[member], "reason": "No relevant evidence was identified."}
            ratio = (float(item.get("score", 0)) / float(item.get("max") or CATEGORY_MAX[member])) if (item.get("max") or CATEGORY_MAX[member]) else 0
            new_max = round(group_max * CATEGORY_MAX[member] / default_group_max, 2)
            breakdown[member] = {**item, "score": round(max(0.0, min(1.0, ratio)) * new_max, 1), "max": new_max}
    result["score_breakdown"] = breakdown
    total = round(min(100.0, sum(x["score"] for x in breakdown.values())), 1)
    confidence = result.get("evidence_confidence", 0)
    result["candidate_score"] = result["match_percentage"] = total
    result["maximum_score"] = 100
    result["match_level"] = _level(total)
    result["recommendation"] = {"decision": _decision(total, confidence),
        "reason": f"Job-specific evidence score is {total}/100 with {confidence}% evidence confidence."}
    result["weights_applied"] = {key: round(value / weight_total * 100, 2) for key, value in weights.items()}
    result["job_weights"] = weights  # raw recruiter weights (pre-interview part of the 100-point allocation)
    return result


async def evaluate(job: Dict[str, Any], candidate: Dict[str, Any], generate_json: Callable[[str], Awaitable[dict]] | None = None):
    """Return the official, job-weighted marks; generative models never choose or alter numeric scores."""
    return apply_job_weights(deterministic_evaluation(job, candidate), job), SCORING_RULES_VERSION


def enterprise_scores(result):
    """Category scores keyed by the recruiter's weight categories (what assessments and totals read)."""
    # Expressed in the recruiter's weight units (e.g. technical_skills out of 20), which is what
    # profile_totals()/assessments expect: their normalized % then equals candidate_score.
    breakdown = result.get("score_breakdown") or {}
    weights = result.get("job_weights") or {key: float(DEFAULT_WEIGHTS[key]) for key in PROFILE_CATEGORIES}
    confidence = result.get("evidence_confidence", 0) / 100
    scores = {}
    for group, members in WEIGHT_GROUPS.items():
        earned = sum(float((breakdown.get(m) or {}).get("score", 0)) for m in members)
        possible = sum(float((breakdown.get(m) or {}).get("max", 0)) for m in members)
        ratio = earned / possible if possible else 0
        maximum = float(weights.get(group, 0))
        reasons = [str((breakdown.get(m) or {}).get("reason") or "") for m in members]
        scores[group] = {"match_percentage": round(ratio * 100, 1),
            "weighted_score": round(ratio * maximum, 2), "maximum_score": maximum, "reason": " ".join(r for r in reasons if r),
            "evidence": [], "confidence": confidence}
    return scores


def evidence_lists(result):
    """Recruiter interview helpers derived from the official evaluation (replaces the old job-match engine)."""
    analysis = result.get("skill_analysis") or []
    verified = [i["skill"] for i in analysis if i.get("candidate_match") == "MATCH" and i.get("evidence_strength") == "HIGH"]
    unverified = [i["skill"] for i in analysis if i.get("candidate_match") == "MATCH" and i.get("evidence_strength") != "HIGH"]
    gaps = list(result.get("skill_gaps") or [])
    focus = (f"Probe practical experience in {', '.join(unverified[:2])}" if unverified else "")
    if gaps:
        focus += ("; " if focus else "") + f"evaluate the candidate's approach to {', '.join(gaps[:2])}"
    return {"verified_skills": verified, "unverified_claims": unverified,
            "interview_focus": (focus + ".") if focus else "Conduct a technical review of the candidate's most recent relevant projects."}
