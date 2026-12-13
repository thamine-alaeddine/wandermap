#!/usr/bin/env python3
"""pr_triage: decide whether a pull request needs a human reviewer.

Scores a change on three metrics, 0-5 each:
  blast_radius           how far a fault could reach
  behavioral_complexity  how hard the new behavior is to reason about
  potential_damage       how bad the worst plausible failure would be

Commands
  analyze  Read a diff, compute signals and heuristic scores, and give a
           preliminary verdict. Works on its own (for example in CI).
  decide   Apply the review policy to final scores, usually the scores an
           agent assigned after reading the diff. Heuristic scores from
           `analyze` act as a floor: an agent may raise them freely but
           may lower them by at most `max_downward_override`.

The agent judges and the script decides. Keep the policy here, in code and
config, so it can't be talked out of escalating.

Requires Python 3.11+ (tomllib). No third-party dependencies.
"""
from __future__ import annotations

import argparse
import fnmatch
import json
import os
import re
import subprocess
import sys
import tomllib
from dataclasses import dataclass, field
from pathlib import PurePosixPath

VERSION = "1.0.0"
METRICS = ("blast_radius", "behavioral_complexity", "potential_damage")
LABELS = {
    "blast_radius": "Blast radius",
    "behavioral_complexity": "Behavioral complexity",
    "potential_damage": "Potential damage",
}
ALIASES = {
    "blast": "blast_radius", "blast_radius": "blast_radius", "br": "blast_radius",
    "complexity": "behavioral_complexity", "behavioral_complexity": "behavioral_complexity",
    "bc": "behavioral_complexity",
    "damage": "potential_damage", "potential_damage": "potential_damage", "pd": "potential_damage",
}
EXIT_HUMAN = 2

CODE_EXTENSIONS = {
    "py", "js", "jsx", "ts", "tsx", "mjs", "cjs", "php", "go", "rb", "java", "kt", "kts",
    "scala", "cs", "rs", "swift", "c", "cc", "cpp", "h", "hpp", "m", "mm", "ex", "exs",
    "vue", "svelte", "dart", "lua", "sql", "sh", "bash", "ps1", "twig", "erb",
}
GENERIC_STEMS = {
    "index", "main", "utils", "util", "helpers", "helper", "types", "type", "constants",
    "config", "init", "__init__", "mod", "lib", "app", "common", "base", "models", "model",
    "routes", "router", "setup", "module", "schema", "style", "styles", "readme", "test",
    "kernel", "bootstrap", "server", "client", "api", "errors", "error", "core",
}
MODULE_ROOTS = {"src", "lib", "app", "apps", "packages", "services", "modules", "internal",
                "pkg", "cmd", "libs", "domain", "components"}
COMMENT_PREFIXES = ("//", "#", "/*", "*", "--", "<!--", ";", "%")
DECISION_POINTS = re.compile(
    r"\b(if|elif|elseif|else|switch|case|catch|except|while|for|foreach|match|when|unless|rescue)\b"
    r"|&&|\|\||\?\?"
)

# --------------------------------------------------------------------------------------
# Default configuration. A `.pr-triage.toml` in the repo (or --config) is merged on top:
# tables override key by key, [[rules]] are appended, `disable_rules` removes defaults.
# Path patterns are matched case-insensitively against "/" + path, so "*/migrations/*"
# also matches "migrations/001.sql" at the repo root.
# --------------------------------------------------------------------------------------
DEFAULT_CONFIG = r"""
[classify]
generated = ['*.lock', '*/package-lock.json', '*/pnpm-lock.yaml', '*/yarn.lock', '*/composer.lock',
             '*/poetry.lock', '*/go.sum', '*/cargo.lock', '*/gemfile.lock', '*.min.js', '*.min.css',
             '*/dist/*', '*/build/*', '*/vendor/*', '*/node_modules/*', '*.snap', '*.generated.*',
             '*_pb2.py', '*.pb.go', '*/__generated__/*', '*.map']
test = ['*/test/*', '*/tests/*', '*/__tests__/*', '*/spec/*', '*/specs/*', '*/e2e/*', '*/fixtures/*',
        '*.test.*', '*.spec.*', '*_test.*', '*/test_*.py', '*test.php', '*tests.cs', '*test.java',
        '*test.kt', '*/testing/*', '*/cypress/*', '*/playwright/*']
docs = ['*.md', '*.mdx', '*.rst', '*.adoc', '*/docs/*', '*/doc/*', '*/license*', '*/changelog*',
        '*/authors*', '*/contributing*', '*.png', '*.jpg', '*.jpeg', '*.gif', '*.svg', '*.webp']

[thresholds]
# Ladders are [minimum_value, score] pairs: the highest step reached wins.
complexity_lines = [[1, 1], [16, 2], [81, 3], [401, 4]]   # runtime lines added + removed
complexity_decision_points = [[8, 2], [20, 3], [50, 4]]   # if/else/case/catch/&&/|| added
blast_modules = [[2, 2], [4, 3], [8, 4]]                  # distinct modules touched
blast_fan_in = [[5, 2], [15, 3], [40, 4]]                 # files referencing a changed file
untested_lines = 30          # runtime code lines changed with no test change => "untested"
fan_in_max_files = 40        # cap on changed files looked up for fan-in

[policy]
human_if_any_at_least = 4
human_if_sum_at_least = 9
human_if_untested_and_any_at_least = 3
max_downward_override = 1    # how far an agent may lower a heuristic score; -1 = unlimited
always_human_paths = []      # e.g. ['*/billing/*', '*/codeowners']
combos = [
  { potential_damage = 3, blast_radius = 3 },
  { potential_damage = 3, behavioral_complexity = 3 },
]

# ---------------------------- blast radius ----------------------------
[[rules]]
id = 'shared-code'
metric = 'blast_radius'
min = 3
paths = ['*/shared/*', '*/common/*', '*/core/*', '*/libs/*', '*/lib/*', '*/utils/*', '*/util/*',
         '*/helpers/*', '*/kernel/*', '*/base*', '*/abstract*']
reason = 'Shared or base code used across features'

[[rules]]
id = 'request-pipeline'
metric = 'blast_radius'
min = 3
paths = ['*middleware*', '*interceptor*', '*/guards/*', '*guard.*', '*/filters/*', '*/pipes/*',
         '*eventsubscriber*', '*/decorators/*']
reason = 'Request pipeline: runs on many or all requests'

[[rules]]
id = 'dependencies'
metric = 'blast_radius'
min = 3
paths = ['*/package.json', '*/composer.json', '*/composer.lock', '*/package-lock.json', '*/yarn.lock',
         '*/pnpm-lock.yaml', '*/requirements*.txt', '*/pyproject.toml', '*/poetry.lock', '*/pipfile*',
         '*/go.mod', '*/go.sum', '*/cargo.toml', '*/cargo.lock', '*/gemfile*', '*/pom.xml',
         '*/build.gradle*', '*.csproj']
reason = 'Dependency change affects the whole build'

[[rules]]
id = 'app-config'
metric = 'blast_radius'
min = 3
paths = ['*/config/*', '*/.env*', '*/settings*', '*.ini', '*/application*.yml', '*/application*.yaml',
         '*/application*.properties', '*/services.yaml', '*/services.yml', '*/tsconfig*.json',
         '*/next.config.*', '*/nest-cli.json', '*/webpack.config.*', '*/vite.config.*']
reason = 'Application-level configuration'

[[rules]]
id = 'public-contract'
metric = 'blast_radius'
min = 3
paths = ['*/api/*', '*openapi*', '*swagger*', '*.proto', '*.graphql', '*.gql', '*/contracts/*',
         '*/contract/*', '*/dto/*', '*/dtos/*', '*/events/*', '*/messages/*', '*/sdk/*']
reason = 'Contract consumed by other code or clients'

[[rules]]
id = 'removed-public-symbol'
metric = 'blast_radius'
min = 3
content = '^\s*(export\s|public\s+(static\s+)?(async\s+)?function|public\s+(static\s+)?[\w<>\[\]?]+\s+\w+\s*\(|def\s+[a-z]\w*\s*\(|func\s+[A-Z]|pub\s+fn)'
lines = 'removed'
ignore_if_readded = true   # a body-only edit on the same signature line is not a signature change
reason = 'Removed or changed a public signature; callers outside the diff may break'

[[rules]]
id = 'ci-cd'
metric = 'blast_radius'
min = 4
paths = ['*/.github/workflows/*', '*/.github/actions/*', '*/.gitlab-ci.yml', '*/jenkinsfile*',
         '*/.circleci/*', '*/azure-pipelines*', '*/bitbucket-pipelines.yml', '*/.buildkite/*']
reason = 'CI/CD pipeline: affects every build and deploy'

[[rules]]
id = 'infrastructure'
metric = 'blast_radius'
min = 4
paths = ['*.tf', '*.tfvars', '*/terraform/*', '*/k8s/*', '*/kubernetes/*', '*/helm/*', '*/charts/*',
         '*dockerfile*', '*docker-compose*', '*/compose.y*ml', '*/cloudformation/*', '*/cdk/*',
         '*/pulumi/*', '*/ansible/*', '*/infra/*', '*/infrastructure/*', '*/deploy/*', '*/nginx*']
reason = 'Infrastructure or deployment definition'

[[rules]]
id = 'db-schema'
metric = 'blast_radius'
min = 4
paths = ['*/migrations/*', '*/migration/*', '*/db/migrate/*', '*schema.prisma', '*/schema.sql',
         '*/alembic/*', '*/flyway/*', '*/liquibase/*', '*/doctrinemigrations/*', '*/entity/*',
         '*/entities/*', '*.orm.xml']
reason = 'Database schema or mapped entities: shared by all code reading this data'

# ------------------------- behavioral complexity ------------------------
[[rules]]
id = 'concurrency'
metric = 'behavioral_complexity'
min = 4
content = '(Promise\.(all|race|allSettled|any)\b|\bmutex\b|\bsemaphore\b|\bsynchronized\b|\batomic\w*|\bgo\s+func\b|\bthreading\b|\bThread\(|\bLock\(|\bRLock\b|\bLockFactory\b|\bnew\s+Worker\(|\bselect\s*\{|\bchan\s|\bConcurrentHashMap\b|\bExecutorService\b|\basyncio\.(gather|wait|create_task)\b|\bpcntl_fork\b)'
reason = 'Concurrency primitives: timing-dependent behavior'

[[rules]]
id = 'transactions'
metric = 'behavioral_complexity'
min = 3
content = '(beginTransaction|\btransaction\s*\(|\$transaction|@Transactional|\bwrapInTransaction\b|\bcommit\s*\(|\brollback\s*\(|for\s+update\b|\bisolation\b|\bsavepoint\b|\batomic\s*\()'
reason = 'Transactions or locking reads'

[[rules]]
id = 'retries-caching'
metric = 'behavioral_complexity'
min = 3
content = '\b(retry|retries|backoff|idempoten\w*|cache\w*|ttl|invalidate\w*|debounce|throttle|rate.?limit\w*|circuit.?breaker)\b'
reason = 'Retries, caching or idempotency: state- and timing-dependent'

[[rules]]
id = 'async-flows'
metric = 'behavioral_complexity'
min = 3
content = '\b(state.?machine|saga|workflow|@OnEvent|EventSubscriber|eventDispatcher|messageHandler|@MessageHandler|AsMessageHandler|subscribe\w*|consumer|publish\w*|enqueue|cron|scheduler|@Cron|webhook)\b'
reason = 'Event-driven, queued or scheduled flow'

[[rules]]
id = 'edge-case-prone'
metric = 'behavioral_complexity'
min = 3
content = '\b(timezone|DateTimeZone|toLocale\w*|Intl\.|moment\(|dayjs|date_default_timezone|toFixed|Math\.(round|floor|ceil)|round\(|BigDecimal|bcmath|bc(add|sub|mul|div)|Decimal\(|parseFloat|floatval)\b'
reason = 'Dates, time zones or numeric precision: edge-case prone'

# ---------------------------- potential damage ---------------------------
[[rules]]
id = 'security-paths'
metric = 'potential_damage'
min = 4
paths = ['*auth*', '*security*', '*permission*', '*/acl/*', '*rbac*', '*/iam/*', '*oauth*', '*sso*',
         '*/session*', '*/crypto/*', '*/guards/*', '*guard.*', '*voter*', '*firewall*', '*/policies/*',
         '*/policy/*', '*csrf*', '*cors*']
reason = 'Security boundary (authentication, authorization, sessions, crypto)'

[[rules]]
id = 'security-content'
metric = 'potential_damage'
min = 4
content = '\b(password|passwd|jwt|bearer|csrf|cors|oauth|authenticate|authoriz\w*|isGranted|hasRole|hasPermission|denyAccessUnlessGranted|encrypt\w*|decrypt\w*|bcrypt|argon2?|hmac|password_hash|password_verify|verifySignature|secret|private.?key|api.?key|access.?token|refresh.?token|sanitiz\w*|escape\w*|innerHTML|dangerouslySetInnerHTML|eval\(|exec\(|shell_exec|unserialize|pickle\.loads|raw\s*\(|whereRaw|\$queryRaw)\b'
reason = 'Security-sensitive code (credentials, access checks, injection surface)'

[[rules]]
id = 'money-paths'
metric = 'potential_damage'
min = 4
paths = ['*payment*', '*billing*', '*invoice*', '*checkout*', '*refund*', '*subscription*', '*pricing*',
         '*wallet*', '*ledger*', '*payout*', '*stripe*', '*paypal*', '*accounting*']
reason = 'Money flow (payments, billing, pricing)'

[[rules]]
id = 'money-content'
metric = 'potential_damage'
min = 3
content = '\b(stripe|paypal|adyen|braintree|mollie|amount|price|currency|refund|charge|payout|invoice|vat|tax|discount|balance)\b'
reason = 'Touches monetary values'

[[rules]]
id = 'personal-data'
metric = 'potential_damage'
min = 3
content = '\b(email|phone|ssn|social.?security|date.?of.?birth|birth.?date|dob|iban|passport|gdpr|personal.?data|pii|national.?id|salary|medical|health)\b'
reason = 'Handles personal data'

[[rules]]
id = 'bulk-delete'
metric = 'potential_damage'
min = 4
content = '(\bDELETE\s+FROM\b|\bdeleteMany\b|\bdelete_all\b|\bdestroy_all\b|\bremoveAll\b|\bbulkDelete\b|\bunlink\s*\(|\brmtree\b|\bos\.remove\b|\bfs\.(rm|unlink)\w*|\bS3.*delete\w*|\.delete\(\)\s*$)'
reason = 'Deletes data or files'

[[rules]]
id = 'irreversible'
metric = 'potential_damage'
min = 5
content = '(\bDROP\s+(TABLE|COLUMN|DATABASE|SCHEMA|INDEX)\b|\bTRUNCATE\b|\bALTER\s+TABLE\s+\S+\s+DROP\b|\brm\s+-rf\b|dropColumn|dropTable|drop_column|drop_table|removeColumn|\bforce_destroy\s*=\s*true|prevent_destroy\s*=\s*false|deletion_protection\s*=\s*false|skip_final_snapshot\s*=\s*true)'
reason = 'Irreversible destruction possible (drop, truncate, protection disabled)'

[[rules]]
id = 'schema-change'
metric = 'potential_damage'
min = 3
paths = ['*/migrations/*', '*/migration/*', '*/db/migrate/*', '*schema.prisma', '*/schema.sql',
         '*/alembic/*', '*/flyway/*', '*/liquibase/*', '*/doctrinemigrations/*']
reason = 'Schema change: data shape changes are hard to roll back'

[[rules]]
id = 'infra-damage'
metric = 'potential_damage'
min = 4
paths = ['*.tf', '*.tfvars', '*/terraform/*', '*/k8s/*', '*/kubernetes/*', '*/helm/*', '*/charts/*',
         '*/cloudformation/*', '*/cdk/*', '*/pulumi/*', '*/infra/*', '*/infrastructure/*']
reason = 'Infrastructure misconfiguration can take production down'

[[rules]]
id = 'ci-damage'
metric = 'potential_damage'
min = 3
paths = ['*/.github/workflows/*', '*/.github/actions/*', '*/.gitlab-ci.yml', '*/jenkinsfile*',
         '*/.circleci/*', '*/azure-pipelines*', '*/bitbucket-pipelines.yml', '*/.buildkite/*']
reason = 'Pipeline can ship broken builds or expose secrets'

[[rules]]
id = 'secret-committed'
metric = 'potential_damage'
min = 5
content = '(AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|-----BEGIN ([A-Z]+ )?PRIVATE KEY-----|xox[baprs]-[0-9A-Za-z-]{10,}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,}|sk_live_[0-9A-Za-z]{20,}|rk_live_[0-9A-Za-z]{20,}|AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9_-]{32,})'
lines = 'added'
include_tests = true
include_comments = true
reason = 'Possible secret committed in the diff'
"""


# --------------------------------------------------------------------------------------
# Config
# --------------------------------------------------------------------------------------
def load_config(path: str | None, repo: str) -> tuple[dict, str | None]:
    cfg = tomllib.loads(DEFAULT_CONFIG)
    used = None
    candidates = [path] if path else [os.path.join(repo, ".pr-triage.toml"),
                                      os.path.join(repo, "pr-triage.toml")]
    for cand in candidates:
        if cand and os.path.isfile(cand):
            with open(cand, "rb") as fh:
                user = tomllib.load(fh)
            used = cand
            for table in ("classify", "thresholds", "policy"):
                cfg[table].update(user.get(table, {}))
            if user.get("replace_default_rules"):
                cfg["rules"] = []
            disabled = set(user.get("disable_rules", []))
            cfg["rules"] = [r for r in cfg["rules"] if r.get("id") not in disabled]
            cfg["rules"].extend(user.get("rules", []))
            break
        if path:
            raise SystemExit(f"config file not found: {path}")
    for rule in cfg["rules"]:
        if rule.get("metric") not in METRICS:
            raise SystemExit(f"rule {rule.get('id')!r}: unknown metric {rule.get('metric')!r}")
        if "content" in rule:
            rule["_re"] = re.compile(rule["content"], re.IGNORECASE)
    return cfg, used


def path_matches(path: str, patterns) -> bool:
    p = "/" + path.lower()
    return any(fnmatch.fnmatchcase(p, pat.lower()) for pat in patterns)


def ladder(value: float, steps) -> int:
    score = 0
    for minimum, s in steps:
        if value >= minimum:
            score = max(score, s)
    return score


# --------------------------------------------------------------------------------------
# Diff parsing
# --------------------------------------------------------------------------------------
@dataclass
class FileChange:
    path: str
    old_path: str | None = None
    status: str = "modified"
    binary: bool = False
    added: list[str] = field(default_factory=list)
    removed: list[str] = field(default_factory=list)
    kind: str = "runtime"

    @property
    def ext(self) -> str:
        return PurePosixPath(self.path).suffix.lower().lstrip(".")

    @property
    def is_code(self) -> bool:
        return self.ext in CODE_EXTENSIONS

    @property
    def lines_changed(self) -> int:
        return len(self.added) + len(self.removed)


def _strip_prefix(p: str) -> str:
    p = p.split("\t")[0].strip()
    if p.startswith('"') and p.endswith('"'):
        p = p[1:-1]
    if p[:2] in ("a/", "b/"):
        p = p[2:]
    return p


def parse_diff(text: str) -> list[FileChange]:
    files: list[FileChange] = []
    cur: FileChange | None = None
    in_hunk = False
    for line in text.splitlines():
        if line.startswith("diff --git "):
            cur = FileChange(path=_strip_prefix(line.rsplit(" b/", 1)[-1]))
            files.append(cur)
            in_hunk = False
            continue
        if cur is None:
            continue
        if in_hunk:
            if line.startswith("+"):
                cur.added.append(line[1:])
            elif line.startswith("-"):
                cur.removed.append(line[1:])
            continue
        if line.startswith("@@"):
            in_hunk = True
        elif line.startswith("new file mode"):
            cur.status = "added"
        elif line.startswith("deleted file mode"):
            cur.status = "deleted"
        elif line.startswith("rename from "):
            cur.old_path, cur.status = line[len("rename from "):], "renamed"
        elif line.startswith("rename to "):
            cur.path = line[len("rename to "):]
        elif line.startswith("Binary files") or line.startswith("GIT binary patch"):
            cur.binary = True
        elif line.startswith("+++ "):
            p = line[4:]
            if p.strip() != "/dev/null":
                cur.path = _strip_prefix(p)
        elif line.startswith("--- "):
            p = line[4:]
            if p.strip() != "/dev/null" and cur.status == "deleted":
                cur.path = _strip_prefix(p)
    return files


def classify(files: list[FileChange], cfg: dict) -> None:
    c = cfg["classify"]
    for f in files:
        if path_matches(f.path, c["generated"]):
            f.kind = "generated"
        elif path_matches(f.path, c["test"]):
            f.kind = "test"
        elif path_matches(f.path, c["docs"]):
            f.kind = "docs"
        else:
            f.kind = "runtime"


# --------------------------------------------------------------------------------------
# Git helpers
# --------------------------------------------------------------------------------------
def git(repo: str, *args: str, check: bool = True) -> subprocess.CompletedProcess:
    r = subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True, errors="replace")
    if check and r.returncode != 0:
        raise SystemExit(f"git {' '.join(args)} failed: {r.stderr.strip()}")
    return r


def is_git_repo(repo: str) -> bool:
    try:
        return git(repo, "rev-parse", "--is-inside-work-tree", check=False).returncode == 0
    except FileNotFoundError:
        return False


def resolve_base(repo: str, base: str | None) -> str:
    candidates = [base] if base else ["origin/main", "origin/master", "main", "master", "origin/develop", "develop"]
    for cand in candidates:
        if git(repo, "rev-parse", "--verify", "--quiet", f"{cand}^{{commit}}", check=False).returncode == 0:
            return cand
    raise SystemExit(f"could not resolve base branch (tried {', '.join(candidates)}); pass --base")


def module_of(path: str) -> str:
    parts = PurePosixPath(path).parts
    if len(parts) == 1:
        return "(root)"
    if parts[0].lower() in MODULE_ROOTS and len(parts) > 2:
        return f"{parts[0]}/{parts[1]}"
    return parts[0]


def fan_in(repo: str, rev: str | None, files: list[FileChange], cfg: dict) -> dict[str, int]:
    """Approximate how many other files reference each changed code file, by its file stem."""
    result: dict[str, int] = {}
    targets = [f for f in files if f.kind == "runtime" and f.is_code]
    for f in targets[: cfg["thresholds"]["fan_in_max_files"]]:
        stem = PurePosixPath(f.path).stem
        stem = stem.split(".")[0]
        if len(stem) < 4 or stem.lower() in GENERIC_STEMS:
            continue
        args = ["grep", "-l", "-w", "-F", "-e", stem]
        if rev:
            args.append(rev)
        r = git(repo, *args, "--", ".", check=False)
        refs = set()
        for line in r.stdout.splitlines():
            p = line.split(":", 1)[1] if rev and ":" in line else line
            if p == f.path:
                continue
            probe = FileChange(path=p)
            classify([probe], cfg)
            if probe.kind == "runtime":
                refs.add(p)
        if refs:
            result[f.path] = len(refs)
    return result


# --------------------------------------------------------------------------------------
# Analysis
# --------------------------------------------------------------------------------------
def signature_key(line: str) -> str:
    """The declaration part of a line: up to the closing parenthesis of its parameters,
    or up to '=', '{' or ';' when it has none. Used to tell a signature change from a body edit."""
    s = line.strip()
    eq = s.find("=")
    op = s.find("(")
    if op != -1 and (eq == -1 or op < eq):
        cp = s.find(")", op)
        return s[: cp + 1] if cp != -1 else s
    cut = min([i for i in (s.find("="), s.find("{"), s.find(";")) if i != -1], default=len(s))
    return s[:cut].strip()


def is_comment(line: str) -> bool:
    s = line.strip()
    return not s or s.startswith(COMMENT_PREFIXES)


def apply_rules(files: list[FileChange], cfg: dict) -> list[dict]:
    hits = []
    for rule in cfg["rules"]:
        include_tests = rule.get("include_tests", False)
        include_comments = rule.get("include_comments", False)
        which = rule.get("lines", "both")
        evidence = []
        for f in files:
            if f.kind in ("test", "docs") and not include_tests:
                continue
            if "paths" in rule and not path_matches(f.path, rule["paths"]):
                continue
            if "_re" not in rule:
                evidence.append(f.path)
                continue
            if f.kind == "generated" and not include_tests:
                continue
            pools = {"added": [("+", f.added)], "removed": [("-", f.removed)],
                     "both": [("+", f.added), ("-", f.removed)]}[which]
            for sign, pool in pools:
                for line in pool:
                    if not include_comments and is_comment(line):
                        continue
                    m = rule["_re"].search(line)
                    if m and sign == "-" and rule.get("ignore_if_readded"):
                        key = signature_key(line)
                        if any(a.strip().startswith(key) for a in f.added):
                            continue
                    if m:
                        snippet = line.strip()
                        if len(snippet) > 90:
                            snippet = snippet[:87] + "..."
                        evidence.append(f"{f.path}: {sign} {snippet}")
                        break
                else:
                    continue
                break
        if evidence:
            hits.append({"id": rule.get("id", "?"), "metric": rule["metric"], "min": rule["min"],
                         "reason": rule.get("reason", rule.get("id", "")),
                         "evidence": evidence[:3], "matches": len(evidence)})
    return hits


def analyze(files: list[FileChange], cfg: dict, repo: str | None, rev: str | None,
            with_fan_in: bool) -> dict:
    classify(files, cfg)
    t = cfg["thresholds"]
    runtime = [f for f in files if f.kind == "runtime"]
    runtime_text = [f for f in runtime if not f.binary]
    tests = [f for f in files if f.kind == "test" and f.status != "deleted"]
    runtime_lines = sum(f.lines_changed for f in runtime_text)
    code_lines = sum(f.lines_changed for f in runtime_text if f.is_code)
    decision_points = sum(
        len(DECISION_POINTS.findall(line))
        for f in runtime_text if f.is_code for line in f.added if not is_comment(line)
    )
    modules = sorted({module_of(f.path) for f in runtime})
    fan = fan_in(repo, rev, files, cfg) if (with_fan_in and repo) else {}
    max_fan = max(fan.values(), default=0)
    untested = code_lines >= t["untested_lines"] and not tests
    rule_hits = apply_rules(files, cfg)

    scores = {m: {"score": 0, "reasons": []} for m in METRICS}

    def bump(metric: str, value: int, reason: str) -> None:
        entry = scores[metric]
        if value > entry["score"]:
            entry["score"] = min(5, value)
        if value > 0:
            entry["reasons"].append(f"[{value}] {reason}")

    # Base levels
    if runtime:
        bump("blast_radius", 1, f"{len(runtime)} runtime file(s) changed")
        bump("potential_damage", 1, "Runtime behavior changes")
        if runtime_lines:
            bump("behavioral_complexity", ladder(runtime_lines, t["complexity_lines"]),
                 f"{runtime_lines} runtime line(s) added or removed")
    # Size and shape signals
    if len(modules) > 1:
        bump("blast_radius", ladder(len(modules), t["blast_modules"]),
             f"Touches {len(modules)} modules: {', '.join(modules[:6])}{'...' if len(modules) > 6 else ''}")
    if max_fan:
        top = max(fan, key=fan.get)
        bump("blast_radius", ladder(max_fan, t["blast_fan_in"]),
             f"{top} is referenced by about {max_fan} other runtime file(s)")
    if decision_points:
        bump("behavioral_complexity", ladder(decision_points, t["complexity_decision_points"]),
             f"{decision_points} decision point(s) added (if/else/case/catch/&&/||)")
    # Rules
    for h in rule_hits:
        where = h["evidence"][0] + (f" (+{h['matches'] - 1} more)" if h["matches"] > 1 else "")
        bump(h["metric"], h["min"], f"{h['reason']}: {where}")

    for m in METRICS:
        scores[m]["reasons"].sort(key=lambda r: -int(r[1]))
        if not scores[m]["reasons"]:
            scores[m]["reasons"] = ["No signal: only tests, docs or generated files changed"]

    always = [f.path for f in files if path_matches(f.path, cfg["policy"].get("always_human_paths", []))]
    flags = {"untested": untested, "always_human_files": always}
    plain = {m: scores[m]["score"] for m in METRICS}
    return {
        "tool": "pr_triage", "version": VERSION,
        "heuristic": scores,
        "signals": {
            "files": {k: sum(1 for f in files if f.kind == k) for k in ("runtime", "test", "docs", "generated")},
            "file_list": [{"path": f.path, "kind": f.kind, "status": f.status,
                           "added": len(f.added), "removed": len(f.removed)} for f in files],
            "runtime_lines_changed": runtime_lines,
            "runtime_code_lines_changed": code_lines,
            "decision_points_added": decision_points,
            "modules": modules,
            "fan_in": dict(sorted(fan.items(), key=lambda kv: -kv[1])[:10]),
            "fan_in_computed": bool(with_fan_in and repo),
            "rule_hits": rule_hits,
        },
        "flags": flags,
        "decision": decide_verdict(plain, cfg["policy"], flags),
    }


# --------------------------------------------------------------------------------------
# Policy
# --------------------------------------------------------------------------------------
def decide_verdict(scores: dict[str, int], policy: dict, flags: dict) -> dict:
    triggers = []
    any_t = policy["human_if_any_at_least"]
    for m in METRICS:
        if scores[m] >= any_t:
            triggers.append(f"{LABELS[m]} is {scores[m]} (>= {any_t})")
    total = sum(scores.values())
    if total >= policy["human_if_sum_at_least"]:
        triggers.append(f"Total score is {total} (>= {policy['human_if_sum_at_least']})")
    for combo in policy.get("combos", []):
        if combo and all(scores[ALIASES.get(k, k)] >= v for k, v in combo.items()):
            triggers.append(" and ".join(f"{LABELS[ALIASES.get(k, k)]} >= {v}" for k, v in combo.items()))
    untested_t = policy.get("human_if_untested_and_any_at_least")
    if flags.get("untested") and untested_t is not None and max(scores.values()) >= untested_t:
        triggers.append(f"Runtime code changed without tests, and a metric is >= {untested_t}")
    if flags.get("always_human_files"):
        shown = ", ".join(flags["always_human_files"][:3])
        triggers.append(f"Path always needs a human: {shown}")
    return {
        "verdict": "HUMAN_REVIEW" if triggers else "AGENT_REVIEW",
        "scores": scores,
        "total": total,
        "triggers": triggers,
    }


def parse_scores(text: str) -> dict[str, int]:
    out: dict[str, int] = {}
    for part in re.split(r"[,\s]+", text.strip()):
        if not part:
            continue
        if "=" not in part:
            raise SystemExit(f"bad score {part!r}; use e.g. blast=3,complexity=2,damage=4")
        k, v = part.split("=", 1)
        key = ALIASES.get(k.strip().lower())
        if not key:
            raise SystemExit(f"unknown metric {k!r}; use blast, complexity, damage")
        n = int(v)
        if not 0 <= n <= 5:
            raise SystemExit(f"{key} must be between 0 and 5, got {n}")
        out[key] = n
    missing = [m for m in METRICS if m not in out]
    if missing:
        raise SystemExit(f"missing score(s): {', '.join(missing)}")
    return out


def scores_from_json(path: str) -> tuple[dict[str, int], dict[str, str], list[str]]:
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    scores, notes = {}, {}
    for k, v in data.items():
        key = ALIASES.get(k.lower())
        if not key:
            continue
        if isinstance(v, dict):
            scores[key] = int(v["score"])
            if v.get("evidence"):
                notes[key] = str(v["evidence"])
        else:
            scores[key] = int(v)
    missing = [m for m in METRICS if m not in scores]
    if missing:
        raise SystemExit(f"{path}: missing score(s): {', '.join(missing)}")
    return scores, notes, list(data.get("human_focus", []))


# --------------------------------------------------------------------------------------
# Rendering
# --------------------------------------------------------------------------------------
def bar(n: int) -> str:
    return "■" * n + "□" * (5 - n)


def render_markdown(decision: dict, details: dict[str, list[str]], *, title_note: str = "",
                    adjustments: list[str] | None = None, focus: list[str] | None = None,
                    signals: dict | None = None) -> str:
    human = decision["verdict"] == "HUMAN_REVIEW"
    out = [f"## PR triage: {'human review required' if human else 'agent review is sufficient'}"]
    if title_note:
        out.append(f"_{title_note}_")
    out += ["", "| Metric | Score | Why |", "|---|---|---|"]
    for m in METRICS:
        why = "<br>".join(r.replace("|", "\\|") for r in details.get(m, [])[:4]) or "-"
        out.append(f"| {LABELS[m]} | {bar(decision['scores'][m])} {decision['scores'][m]}/5 | {why} |")
    out.append(f"\n**Total:** {decision['total']}/15")
    if decision["triggers"]:
        out.append("\n**Why a human is needed:**")
        out += [f"- {t}" for t in decision["triggers"]]
    if adjustments:
        out.append("\n**Score adjustments:**")
        out += [f"- {a}" for a in adjustments]
    if focus:
        out.append("\n**Where the human reviewer should look:**")
        out += [f"- {x}" for x in focus]
    if signals:
        f = signals["files"]
        out += ["", "<details><summary>Signals</summary>", "",
                f"- Files: {f['runtime']} runtime, {f['test']} test, {f['docs']} docs, {f['generated']} generated",
                f"- Runtime lines changed: {signals['runtime_lines_changed']}",
                f"- Decision points added: {signals['decision_points_added']}",
                f"- Modules: {', '.join(signals['modules']) or '-'}"]
        if signals["fan_in"]:
            top = ", ".join(f"{p} ({n})" for p, n in list(signals["fan_in"].items())[:5])
            out.append(f"- Fan-in (approx.): {top}")
        for h in signals["rule_hits"]:
            out.append(f"- Rule `{h['id']}` ({LABELS[h['metric']]} >= {h['min']}): {h['evidence'][0]}")
        out += ["", "</details>"]
    return "\n".join(out) + "\n"


def emit(payload: dict, markdown: str, fmt: str) -> None:
    if fmt == "json":
        print(json.dumps(payload, indent=2, ensure_ascii=False))
    elif fmt == "md":
        print(markdown, end="")
    else:
        print(markdown, end="")
        print("\n```json\n" + json.dumps(payload["decision"], indent=2) + "\n```")


# --------------------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------------------
def cmd_analyze(args: argparse.Namespace) -> int:
    repo = os.path.abspath(args.repo)
    in_git = is_git_repo(repo)
    cfg, cfg_path = load_config(args.config, repo)
    rev = None
    if args.diff_file:
        text = sys.stdin.read() if args.diff_file == "-" else open(args.diff_file, encoding="utf-8", errors="replace").read()
        base_label = head_label = "(diff file)"
    else:
        if not in_git:
            raise SystemExit(f"{repo} is not a git repository; pass --diff-file")
        base = resolve_base(repo, args.base)
        rev = args.head
        text = git(repo, "diff", "--no-color", "--no-ext-diff", "-U0", "-M", f"{base}...{args.head}").stdout
        base_label, head_label = base, args.head
    files = parse_diff(text)
    result = analyze(files, cfg, repo if in_git else None, rev, not args.no_fan_in)
    result["base"], result["head"], result["config"] = base_label, head_label, cfg_path or "(defaults)"
    details = {m: result["heuristic"][m]["reasons"] for m in METRICS}
    md = render_markdown(result["decision"], details, signals=result["signals"],
                         title_note="Heuristic scores from the diff alone. An agent should refine them.")
    if args.output:
        with open(args.output, "w", encoding="utf-8") as fh:
            json.dump(result, fh, indent=2, ensure_ascii=False)
    emit(result, md, args.format)
    return EXIT_HUMAN if args.exit_code and result["decision"]["verdict"] == "HUMAN_REVIEW" else 0


def cmd_decide(args: argparse.Namespace) -> int:
    notes: dict[str, str] = {}
    focus: list[str] = []
    if args.scores_file:
        scores, notes, focus = scores_from_json(args.scores_file)
    elif args.scores:
        scores = parse_scores(args.scores)
    else:
        raise SystemExit("pass --scores or --scores-file")
    analysis = None
    if args.analysis:
        with open(args.analysis, encoding="utf-8") as fh:
            analysis = json.load(fh)
    cfg, _ = load_config(args.config, os.path.abspath(args.repo))
    policy = cfg["policy"]
    max_down = policy.get("max_downward_override", 1)
    adjustments, final = [], dict(scores)
    flags = {"untested": False, "always_human_files": []}
    if analysis:
        flags = analysis.get("flags", flags)
        for m in METRICS:
            h = analysis["heuristic"][m]["score"]
            if max_down >= 0 and scores[m] < h - max_down:
                final[m] = h - max_down
                adjustments.append(
                    f"{LABELS[m]}: agent gave {scores[m]}, heuristic gave {h}; "
                    f"raised to {final[m]} (an agent may lower a heuristic score by at most {max_down})")
            elif scores[m] != h:
                adjustments.append(f"{LABELS[m]}: heuristic {h} -> agent {scores[m]}")
    decision = decide_verdict(final, policy, flags)
    details = {m: ([notes[m]] if m in notes else []) +
               (analysis["heuristic"][m]["reasons"][:2] if analysis else []) for m in METRICS}
    payload = {"tool": "pr_triage", "version": VERSION, "decision": decision,
               "agent_scores": scores, "adjustments": adjustments, "human_focus": focus}
    md = render_markdown(decision, details, adjustments=adjustments,
                         focus=focus if decision["verdict"] == "HUMAN_REVIEW" else None)
    emit(payload, md, args.format)
    return EXIT_HUMAN if args.exit_code and decision["verdict"] == "HUMAN_REVIEW" else 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="pr_triage", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--version", action="version", version=VERSION)
    sub = p.add_subparsers(dest="cmd", required=True)

    a = sub.add_parser("analyze", help="score a diff with heuristics")
    a.add_argument("--base", help="base branch or commit (default: origin/main, main, master...)")
    a.add_argument("--head", default="HEAD", help="head commit (default: HEAD)")
    a.add_argument("--diff-file", help="read a unified diff from a file, or - for stdin (e.g. gh pr diff 42 |)")
    a.add_argument("--repo", default=".", help="repository path (default: .)")
    a.add_argument("--config", help="config TOML (default: .pr-triage.toml in the repo, if present)")
    a.add_argument("--format", choices=["md", "json", "both"], default="md")
    a.add_argument("--output", help="also write the full analysis JSON to this file")
    a.add_argument("--no-fan-in", action="store_true", help="skip the git grep caller lookup")
    a.add_argument("--exit-code", action="store_true", help=f"exit {EXIT_HUMAN} when human review is required")
    a.set_defaults(func=cmd_analyze)

    d = sub.add_parser("decide", help="apply the policy to final (agent) scores")
    d.add_argument("--scores", help="e.g. blast=3,complexity=2,damage=4")
    d.add_argument("--scores-file", help='JSON: {"blast_radius": {"score": 3, "evidence": "..."}, ..., "human_focus": [...]}')
    d.add_argument("--analysis", help="analysis JSON from `analyze --output`, to enforce the heuristic floor")
    d.add_argument("--repo", default=".")
    d.add_argument("--config")
    d.add_argument("--format", choices=["md", "json", "both"], default="md")
    d.add_argument("--exit-code", action="store_true", help=f"exit {EXIT_HUMAN} when human review is required")
    d.set_defaults(func=cmd_decide)

    args = p.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
