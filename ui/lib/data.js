// ---------------------------------------------------------------------------
// Demo data + pure helpers for the Atlas résumé optimizer.
// Candidate + résumé are Minhazur Rahman's real details; jobs are illustrative.
// ---------------------------------------------------------------------------

export const STEPS = [
  "Analyzing job description",
  "Matching your experience",
  "Rewriting bullet points",
  "Optimizing keywords for ATS",
  "Finalizing & formatting",
];

export const JOBS = [
  {
    id: "j1", title: "Senior GenAI Engineer", company: "Meridian AI", mono: "M",
    location: "Remote · US", type: "Full-time", score: 96, ats: 82,
    why: "Your agentic NL-to-SQL system at Levo maps directly onto their agent platform.",
    skills: ["LLMs", "LangGraph", "RAG"],
    verdict: "Strong match",
    reasons: ["Shipped an agentic NL-to-SQL system in production", "Built multi-step orchestration with LangGraph + MCP", "Own the MLOps lifecycle end to end"],
    wants: ["Production LLM / agent systems", "LangGraph or similar orchestration", "RAG + retrieval design", "Own deployment & monitoring"],
  },
  {
    id: "j2", title: "Machine Learning Engineer, LLM Platform", company: "Kestrel", mono: "K",
    location: "San Francisco, CA", type: "Full-time", score: 93, ats: 80,
    why: "You run the full MLOps lifecycle — exactly what their platform team needs.",
    skills: ["MLOps", "Docker", "CI/CD"],
    verdict: "Strong match",
    reasons: ["Containerized rollout with Docker + CI/CD", "Versioning, monitoring, scaling on Databricks/Azure", "6.5+ yrs shipping ML to production"],
    wants: ["ML platform / infra", "Docker, CI/CD, cloud ML", "Model monitoring & versioning", "Strong Python"],
  },
  {
    id: "j3", title: "Applied Scientist, Agentic Systems", company: "Loop Labs", mono: "L",
    location: "Remote", type: "Full-time", score: 90, ats: 78,
    why: "Your agentic AI patterns and MCP tooling fit their research-to-production loop.",
    skills: ["Agents", "MCP", "Python"],
    verdict: "Good match",
    reasons: ["Agentic patterns with self-correction", "Connected LLMs to tools via MCP", "Turns research into shipped systems"],
    wants: ["Agentic system design", "Tool-use / MCP", "Rapid prototyping in Python", "Bias to production"],
  },
  {
    id: "j4", title: "Data Scientist, ML Platform", company: "Cobalt Bank", mono: "C",
    location: "New York, NY", type: "Full-time", score: 88, ats: 79,
    why: "Your banking and credit-union modeling is a direct domain match.",
    skills: ["PySpark", "Scikit-learn", "SQL"],
    verdict: "Good match",
    reasons: ["Predictive & anomaly models for banking data", "Large-scale modeling in PySpark + SQL", "Framed business problems end to end"],
    wants: ["Financial / transactional data", "PySpark & SQL at scale", "Classical ML + statistics", "Stakeholder translation"],
  },
  {
    id: "j5", title: "ML Engineer, Computer Vision", company: "Foundry Vision", mono: "F",
    location: "Austin, TX", type: "Full-time", score: 85, ats: 75,
    why: "Your CV lifecycle work at RAIC Labs lines up with their perception stack.",
    skills: ["CNNs", "PyTorch", "Edge"],
    verdict: "Solid match",
    reasons: ["Owned CV lifecycle: CNNs + transformers", "On-device / edge inference experience", "Hardened training & inference pipelines"],
    wants: ["Computer-vision modeling", "Edge / on-device inference", "Experiment-driven iteration", "Production deployment"],
  },
  {
    id: "j6", title: "Research Engineer, Efficient ML", company: "Halcyon Research", mono: "H",
    location: "Boston, MA", type: "Full-time", score: 82, ats: 74,
    why: "Your NavVLM and quantization work fit their efficiency-focused research.",
    skills: ["Quantization", "On-device", "Research"],
    verdict: "Stretch match",
    reasons: ["Lightweight VLM with on-device inference", "Model quantization for low-resource deploy", "Peer-review-targeted research output"],
    wants: ["Model efficiency / quantization", "On-device inference", "Research + publications", "Strong applied math"],
  },
];

export const CAND = {
  name: "Minhazur Rahman",
  roleLine: "Data Scientist & System Architect · 6.5 yrs · Sioux Falls, SD",
  summary: "Data scientist and systems architect with 6.5+ years shipping production data and AI products — GenAI, agentic systems, and MLOps. I turn ambiguous problems into measurable outcomes and own projects end to end.",
  skills: ["LLMs & GenAI", "Agentic AI", "RAG / NL-to-SQL", "MLOps", "Python", "PySpark"],
  exp: [
    { role: "Data Scientist & System Architect", company: "Levo Credit Union", period: "2025 — Now" },
    { role: "AI / ML Engineer", company: "RAIC Labs", period: "2023 — 2025" },
    { role: "ML Research Intern", company: "Brookhaven Nat’l Lab", period: "2022" },
  ],
};

// ---------------------------------------------------------------------------
// RESUME — the full, faithful résumé (Minhazur Rahman's actual document).
// Used by the "Classic" template. Nothing is dropped or simplified here.
// ---------------------------------------------------------------------------
export const RESUME = {
  name: "Minhazur Rahman",
  title: "Data Scientist & System Architect",
  subtitle: "GenAI, Agentic AI, MLOps & Automation",
  location: "Sioux Falls, SD",
  email: "minhazduphy@gmail.com",
  phone: "+1 605 202 9482",
  links: ["LinkedIn", "GitHub", "Google Scholar"],
  workAuth: "Authorized to work in the U.S.  ·  Green Card EAD (No sponsorship required)",
  summary:
    "Data scientist and systems architect with 6.5+ years building and shipping production data and AI products. At a credit union I build GenAI and agentic systems, including a natural-language-to-SQL assistant, and run their MLOps lifecycle in the cloud, alongside automation that recovers an estimated 220 to 280 staff hours per year. Grounded in machine learning with a strong Python and applied-math foundation, and a track record of turning ambiguous problems into measurable outcomes and owning projects end to end.",
  skillGroups: [
    { label: "GenAI & LLM", items: "LLMs, generative AI, agentic systems (LangChain, LangGraph), agentic coding with Claude Code, RAG, NL-to-SQL, Hugging Face, prompt engineering" },
    { label: "Edge & Optimization", items: "Model quantization, offline and on-device inference, preprocessing and signal pipelines, large-scale data processing" },
    { label: "Python & Data", items: "Python, NumPy, Pandas, Scikit-learn, Matplotlib, SQL, PySpark" },
    { label: "MLOps & Cloud", items: "ML pipelines, deployment, monitoring, versioning, scaling, Docker, CI/CD, Git / GitHub, Airflow, Databricks, AWS, Azure" },
    { label: "Foundations", items: "Statistics, linear algebra, calculus, optimization, experimental design" },
  ],
  experience: [
    {
      role: "Data Scientist & System Architect", company: "Levo Credit Union", location: "Sioux Falls, SD", period: "Apr 2025 – Present",
      bullets: [
        "Built and deployed an in-house GenAI system using LLMs and an agentic pipeline that converts natural language into validated SQL and finished reports, covering prompt design, retrieval, and self-correction in production.",
        "Extended the platform with agentic AI patterns, using LangGraph for multi-step orchestration and the Model Context Protocol (MCP) to connect the LLM to internal tools and data sources.",
        "Manage deployment and the lifecycle of these AI services and models in the cloud, using Docker and CI/CD for containerized rollout and cloud ML tooling (Databricks, Azure) for versioning, monitoring, and scaling.",
        "Applied statistical and ML methods (Scikit-learn, PySpark) to operational data for satisfaction modeling and anomaly detection, owning problem framing through delivery.",
        "Designed data pipelines and models feeding analytics and ML workflows across multiple source systems, with automation that recovers an estimated 220 to 280 staff hours per year.",
      ],
    },
    {
      role: "AI / ML Engineer", company: "RAIC Labs", location: "Delafield, WI", period: "Feb 2023 – Mar 2025",
      bullets: [
        "Owned the full ML lifecycle for computer vision and NLP applications: problem framing, data acquisition, modeling with CNNs and transformer architectures, validation, and production deployment.",
        "Designed and trained deep learning models for image and text tasks, running systematic experiments on architecture, data augmentation, and hyperparameters to improve accuracy and robustness.",
        "Built and hardened MLOps pipelines for training, evaluation, and inference, and reviewed ML pull requests across the team to raise engineering quality.",
        "Mentored junior scientists on experimental design, model evaluation, and deployment, and resolved 50+ data and inference pipeline defects, improving production reliability and reducing model degradation.",
      ],
    },
    {
      role: "ML Research Intern", company: "Brookhaven National Laboratory", location: "Long Island, NY", period: "Jun 2022 – Aug 2022",
      bullets: [
        "Ran statistical analysis on large-scale scientific time-series signal data and built preprocessing and compression pipelines that cut information loss by 60% while preserving signal fidelity.",
        "Developed reproducible Python analysis workflows that supported downstream modeling and research outputs.",
      ],
    },
    {
      role: "Graduate Research Assistant", company: "University of South Dakota", location: "Vermillion, SD", period: "Aug 2021 – May 2022",
      bullets: [
        "Applied ML and statistical methods to terabyte-scale scientific datasets, contributing to publishable research and mentoring students in analysis and experimental design.",
      ],
    },
    {
      role: "Data Scientist II", company: "IT Deal Ltd.", location: "Rangpur, Bangladesh", period: "Jun 2018 – Jul 2021",
      bullets: [
        "Built and deployed predictive, time-series, and anomaly-detection models in production for banking and transactional data, translating business requirements into analytical specifications.",
        "Modeled large transactional datasets in Python and SQL for trend analysis and forecasting, delivering insights that supported business decisions.",
      ],
    },
  ],
  projects: [
    { name: "NavVLM", desc: "assistive navigation for visually-impaired users built on a lightweight vision-language model with OCR and offline, on-device inference for low-resource deployment; developed as a peer-reviewed publication target." },
    { name: "Self-supervised pretraining for medical imaging", desc: "adapted the I-JEPA approach to 2.5D CT slice pairs for label-efficient organ segmentation, evaluated with linear probing against supervised baselines." },
    { name: "Large-scale semantic search", desc: "hybrid lexical and vector retrieval with pgvector and HNSW indexing, including binary quantization for cost-efficient, high-volume embedding storage." },
  ],
  education: [
    { degree: "Ph.D. in Computer Science", school: "Tennessee Technological University", period: "Spring 2025", note: "Completed one semester before transitioning to a full-time industry role." },
    { degree: "M.S. in Computer Science", school: "University of South Dakota", period: "Dec 2022  ·  GPA 3.67 / 4.0", note: "" },
  ],
  certifications: "AWS Certified Cloud Practitioner  ·  IBM RAG and Agentic AI  ·  AWS ML Engineer and Azure AI / MLOps (in progress)",
};

// Paper sizes for the résumé preview (CSS px at 96dpi). Scaled by PAGE_SCALE on screen.
export const PAGES = {
  letter: { w: 816, h: 1056, label: "US Letter", dims: "8.5 × 11 in" },
  a4: { w: 794, h: 1123, label: "A4", dims: "210 × 297 mm" },
  legal: { w: 816, h: 1344, label: "Legal", dims: "8.5 × 14 in" },
};
export const PAGE_SCALE = 0.76;

export const INSTRUCTION_PRESETS = [
  "Emphasize leadership",
  "Highlight metrics & impact",
  "Keep it concise",
  "Match their keywords",
];

export const REOPTIMIZE_PRESETS = [
  "Add more metrics",
  "Make it more concise",
  "Lead with impact",
  "Mirror their keywords",
];

// Fit-ring dash offset for an r=20 circle (circumference ≈ 125.6).
export const ringOffset = (score) => (125.6 * (1 - score / 100)).toFixed(1);

// "What we tailored" bullet list shown in the preview.
export function buildChanges(job, instr) {
  const c = [
    "Reframed your summary around “" + job.title + "”.",
    "Surfaced " + job.skills.join(", ") + " in your top experience.",
    "Re-ordered skills to match the job description.",
    "Tightened bullets to lead with quantified impact.",
  ];
  if (instr && instr.trim()) c.unshift("Applied your note: “" + instr.trim() + "”.");
  return c;
}

// Build a tailored résumé document object for a given job.
// Content is Minhazur's real résumé; the role header reflects the target job.
export function buildResume(job) {
  const base = [
    "LLMs & GenAI", "Agentic AI (LangGraph)", "RAG / NL-to-SQL", "MLOps & Deployment",
    "Python", "PySpark", "Docker / CI-CD", "AWS / Azure", "Scikit-learn", "Model Context Protocol",
  ];
  const skills = [...new Set([...job.skills, ...base])].slice(0, 10);
  return {
    name: "Minhazur Rahman",
    role: job.title,
    contact: "minhazduphy@gmail.com    ·    Sioux Falls, SD    ·    +1 605 202 9482",
    summary:
      "Data scientist and systems architect with 6.5+ years building and shipping production data and AI products. At a credit union I build GenAI and agentic systems — including a natural-language-to-SQL assistant — and run their MLOps lifecycle in the cloud, alongside automation that recovers an estimated 220–280 staff hours per year. Grounded in ML with a strong Python and applied-math foundation, and a track record of turning ambiguous problems into measurable outcomes and owning projects end to end.",
    experience: [
      {
        role: "Data Scientist & System Architect", company: "Levo Credit Union", period: "Apr 2025 – Present",
        bullets: [
          "Built and deployed an in-house GenAI system using LLMs and an agentic pipeline that converts natural language into validated SQL and finished reports — prompt design, retrieval, and self-correction in production.",
          "Extended the platform with agentic patterns: LangGraph for multi-step orchestration and the Model Context Protocol (MCP) to connect the LLM to internal tools and data.",
          "Manage deployment and lifecycle of AI services in the cloud with Docker and CI/CD, using Databricks and Azure for versioning, monitoring, and scaling.",
          "Designed data pipelines and models with automation that recovers an estimated 220–280 staff hours per year.",
        ],
      },
      {
        role: "AI / ML Engineer", company: "RAIC Labs", period: "Feb 2023 – Mar 2025",
        bullets: [
          "Owned the full ML lifecycle for computer-vision and NLP applications: framing, data, modeling with CNNs and transformers, validation, and deployment.",
          "Ran systematic experiments on architecture, augmentation, and hyperparameters to improve accuracy and robustness.",
          "Hardened MLOps pipelines, reviewed ML pull requests, mentored junior scientists, and resolved 50+ pipeline defects.",
        ],
      },
      {
        role: "ML Research Intern", company: "Brookhaven National Laboratory", period: "Jun 2022 – Aug 2022",
        bullets: [
          "Built preprocessing and compression pipelines on large-scale scientific time-series that cut information loss by 60% while preserving signal fidelity.",
        ],
      },
      {
        role: "Data Scientist II", company: "IT Deal Ltd.", period: "Jun 2018 – Jul 2021",
        bullets: [
          "Built and deployed predictive, time-series, and anomaly-detection models in production for banking and transactional data.",
          "Modeled large transactional datasets in Python and SQL for trend analysis and forecasting.",
        ],
      },
    ],
    skills,
    education: "Ph.D. Computer Science — Tennessee Technological University · 2025      M.S. Computer Science — University of South Dakota · 2022 (GPA 3.67 / 4.0)",
    projects: [
      { name: "NavVLM", desc: "Assistive navigation for visually-impaired users on a lightweight vision-language model with OCR and offline, on-device inference for low-resource deployment." },
      { name: "Self-supervised medical imaging", desc: "Adapted the I-JEPA approach to 2.5D CT slice pairs for label-efficient organ segmentation, evaluated with linear probing against supervised baselines." },
      { name: "Large-scale semantic search", desc: "Hybrid lexical + vector retrieval with pgvector and HNSW indexing, plus binary quantization for cost-efficient, high-volume embedding storage." },
    ],
    certifications: "AWS Certified Cloud Practitioner  ·  IBM RAG and Agentic AI  ·  AWS ML Engineer & Azure AI/MLOps (in progress)",
  };
}
