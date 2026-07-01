"""The candidate's master profile — the single source of truth for tailoring.

Tailoring only ever *selects, reorders, and re-emphasizes* facts from here; it never
invents. Mirrors the résumé content the UI already ships in lib/data.js (RESUME).
"""

MASTER_PROFILE = {
    "name": "Minhazur Rahman",
    "title": "Data Scientist & System Architect",
    "subtitle": "GenAI, Agentic AI, MLOps & Automation",
    "location": "Sioux Falls, SD",
    "email": "minhazduphy@gmail.com",
    "phone": "+1 605 202 9482",
    "links": ["LinkedIn", "GitHub", "Google Scholar"],
    "work_auth": "Authorized to work in the U.S. · Green Card EAD (no sponsorship required)",
    "summary": (
        "Data scientist and systems architect with 6.5+ years building and shipping production "
        "data and AI products. At a credit union I build GenAI and agentic systems, including a "
        "natural-language-to-SQL assistant, and run their MLOps lifecycle in the cloud, alongside "
        "automation that recovers an estimated 220 to 280 staff hours per year. Grounded in machine "
        "learning with a strong Python and applied-math foundation, and a track record of turning "
        "ambiguous problems into measurable outcomes and owning projects end to end."
    ),
    "skill_groups": [
        {"label": "GenAI & LLM", "items": "LLMs, generative AI, agentic systems (LangChain, LangGraph), agentic coding with Claude Code, RAG, NL-to-SQL, Hugging Face, prompt engineering"},
        {"label": "Edge & Optimization", "items": "Model quantization, offline and on-device inference, preprocessing and signal pipelines, large-scale data processing"},
        {"label": "Python & Data", "items": "Python, NumPy, Pandas, Scikit-learn, Matplotlib, SQL, PySpark"},
        {"label": "MLOps & Cloud", "items": "ML pipelines, deployment, monitoring, versioning, scaling, Docker, CI/CD, Git/GitHub, Airflow, Databricks, AWS, Azure"},
        {"label": "Foundations", "items": "Statistics, linear algebra, calculus, optimization, experimental design"},
    ],
    "experience": [
        {
            "role": "Data Scientist & System Architect", "company": "Levo Credit Union",
            "location": "Sioux Falls, SD", "period": "Apr 2025 – Present",
            "bullets": [
                "Built and deployed an in-house GenAI system using LLMs and an agentic pipeline that converts natural language into validated SQL and finished reports, covering prompt design, retrieval, and self-correction in production.",
                "Extended the platform with agentic AI patterns, using LangGraph for multi-step orchestration and the Model Context Protocol (MCP) to connect the LLM to internal tools and data sources.",
                "Manage deployment and the lifecycle of these AI services and models in the cloud, using Docker and CI/CD for containerized rollout and cloud ML tooling (Databricks, Azure) for versioning, monitoring, and scaling.",
                "Applied statistical and ML methods (Scikit-learn, PySpark) to operational data for satisfaction modeling and anomaly detection, owning problem framing through delivery.",
                "Designed data pipelines and models feeding analytics and ML workflows across multiple source systems, with automation that recovers an estimated 220 to 280 staff hours per year.",
            ],
        },
        {
            "role": "AI / ML Engineer", "company": "RAIC Labs",
            "location": "Delafield, WI", "period": "Feb 2023 – Mar 2025",
            "bullets": [
                "Owned the full ML lifecycle for computer vision and NLP applications: problem framing, data acquisition, modeling with CNNs and transformer architectures, validation, and production deployment.",
                "Designed and trained deep learning models for image and text tasks, running systematic experiments on architecture, data augmentation, and hyperparameters to improve accuracy and robustness.",
                "Built and hardened MLOps pipelines for training, evaluation, and inference, and reviewed ML pull requests across the team to raise engineering quality.",
                "Mentored junior scientists on experimental design, model evaluation, and deployment, and resolved 50+ data and inference pipeline defects, improving production reliability and reducing model degradation.",
            ],
        },
        {
            "role": "ML Research Intern", "company": "Brookhaven National Laboratory",
            "location": "Long Island, NY", "period": "Jun 2022 – Aug 2022",
            "bullets": [
                "Ran statistical analysis on large-scale scientific time-series signal data and built preprocessing and compression pipelines that cut information loss by 60% while preserving signal fidelity.",
                "Developed reproducible Python analysis workflows that supported downstream modeling and research outputs.",
            ],
        },
        {
            "role": "Graduate Research Assistant", "company": "University of South Dakota",
            "location": "Vermillion, SD", "period": "Aug 2021 – May 2022",
            "bullets": [
                "Applied ML and statistical methods to terabyte-scale scientific datasets, contributing to publishable research and mentoring students in analysis and experimental design.",
            ],
        },
        {
            "role": "Data Scientist II", "company": "IT Deal Ltd.",
            "location": "Rangpur, Bangladesh", "period": "Jun 2018 – Jul 2021",
            "bullets": [
                "Built and deployed predictive, time-series, and anomaly-detection models in production for banking and transactional data, translating business requirements into analytical specifications.",
                "Modeled large transactional datasets in Python and SQL for trend analysis and forecasting, delivering insights that supported business decisions.",
            ],
        },
    ],
    "projects": [
        {"name": "NavVLM", "desc": "Assistive navigation for visually-impaired users built on a lightweight vision-language model with OCR and offline, on-device inference for low-resource deployment; developed as a peer-reviewed publication target."},
        {"name": "Self-supervised pretraining for medical imaging", "desc": "Adapted the I-JEPA approach to 2.5D CT slice pairs for label-efficient organ segmentation, evaluated with linear probing against supervised baselines."},
        {"name": "Large-scale semantic search", "desc": "Hybrid lexical and vector retrieval with pgvector and HNSW indexing, including binary quantization for cost-efficient, high-volume embedding storage."},
    ],
    "education": [
        {"degree": "Ph.D. in Computer Science", "school": "Tennessee Technological University", "period": "Spring 2025", "note": "Completed one semester before transitioning to a full-time industry role."},
        {"degree": "M.S. in Computer Science", "school": "University of South Dakota", "period": "Dec 2022 · GPA 3.67 / 4.0", "note": ""},
    ],
    "certifications": "AWS Certified Cloud Practitioner · IBM RAG and Agentic AI · AWS ML Engineer and Azure AI/MLOps (in progress)",
}

# Compact fields used to seed the Profile columns used by fit-scoring.
PROFILE_HEADLINE = f"{MASTER_PROFILE['title']} · {MASTER_PROFILE['subtitle']}"
PROFILE_SKILLS = [
    "LLMs & GenAI", "Agentic AI", "LangGraph", "RAG / NL-to-SQL",
    "MLOps", "Python", "PySpark", "Docker / CI-CD", "AWS", "Azure",
    "Computer Vision", "Statistics",
]
