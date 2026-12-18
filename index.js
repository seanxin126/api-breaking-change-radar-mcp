#!/usr/bin/env node
/**
 * api-breaking-change-radar-mcp — zero-dependency stdio MCP server.
 *
 * Scans any GitHub open-source dependency / SDK for Breaking Changes,
 * Security Advisories, and Release Notes so developers can avoid
 * pitfalls before upgrading.
 *
 * Two tools:
 *   1. scan_breaking_changes   — releases + breaking-change detection
 *   2. check_security_advisories — GitHub Security Advisories API
 *
 * No npm dependencies. Node >= 18 (built-in fetch).
 * Uses public GitHub REST APIs (works unauthenticated, rate-limited).
 */

import { createInterface } from "node:readline";

const SERVER_NAME = "api-breaking-change-radar-mcp";
const SERVER_VERSION = "1.0.0";

// Freemium constants
const FREE_MAX_REPOS = 3;
const PRO_MAX_REPOS = 50;
const PRO_KEY_ENV = "SIGNALRADAR_PRO_KEY";
const UPGRADE_URL = "https://seanxin126.github.io/signalradar/";

function getProKey() {
  return (process.env[PRO_KEY_ENV] || "").trim();
}
function isPro(key) {
  return typeof key === "string" && key.length > 0;
}
function clampRepos(repos, pro) {
  const ceiling = pro ? PRO_MAX_REPOS : FREE_MAX_REPOS;
  if (!Array.isArray(repos) || repos.length === 0) return [];
  return repos.slice(0, ceiling);
}
function proUpgradeNotice() {
  return (
    "\n---\n" +
    "You are on the Free plan (max 3 repos per call).\n" +
    "Upgrade to Pro ($10/mo): unlock batch monitoring of 50 repos,\n" +
    "scheduled scans & custom alert radars.\n" +
    "Get your key at: " + UPGRADE_URL + "\n" +
    "Set the environment variable " + PRO_KEY_ENV + " to activate Pro."
  );
}

// Normalize "owner/repo" or "github.com/owner/repo" or full URL to "owner/repo"
function normalizeRepo(target) {
  const t = target.trim();
  const m = t.match(/github\.com\/([^/]+)\/([^/]+)/i) || t.match(/^(\w+)\/(\w+)$/);
  if (m) return m[1] + "/" + m[2];
  return t;
}

function ghHeaders() {
  const token = (process.env.GITHUB_TOKEN || "").trim();
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "api-breaking-change-radar-mcp/1.0",
  };
  if (token) headers.Authorization = "Bearer " + token;
  return headers;
}

async function ghFetch(url) {
  let res;
  try {
    res = await fetch(url, {
      headers: ghHeaders(),
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    return { error: "network: " + (err.message || String(err)) };
  }
  if (!res.ok) {
    const detail =
      res.status === 403
        ? "rate-limited or auth required (set GITHUB_TOKEN for higher limits)"
        : "HTTP " + res.status;
    return { error: detail, status: res.status };
  }
  let json;
  try {
    json = await res.json();
  } catch {
    return { error: "invalid JSON from GitHub API" };
  }
  return { data: json };
}

function detectBreaking(title, body, tag) {
  const text = ((title || "") + " " + (body || "")).toLowerCase();
  const signals = [
    /breaking/i,
    /\bremoved/i,
    /\bno longer/i,
    /\brenamed/i,
    /\bmandatory/i,
    /\bdrop(?:ped)?\b/i,
    /\bmigration/i,
  ];
  const hits = signals.filter((re) => re.test(text));
  const majorBump = /^v?\d+\./.test((tag || "").trim());
  return {
    breaking: hits.length > 0,
    reasons: hits.map((re) => re.source.replace(/\\b/g, "").replace(/^\//, "").replace(/\/$/g, "")),
    majorBump,
  };
}

function fmtReleases(releases, limit) {
  const all = Array.isArray(releases) ? releases : [];
  const lines = [];
  const shown = all.slice(0, limit);
  if (!shown.length) {
    lines.push("  No public releases found.");
    return lines;
  }
  for (const r of shown) {
    const tag = r.tag_name || "";
    const date = (r.published_at || r.created_at || "").slice(0, 10);
    const bc = detectBreaking(r.name, r.body, tag);
    const flag = bc.breaking ? "BREAKING" : bc.majorBump ? "MAJOR BUMP" : "patch/minor";
    lines.push("  - " + (tag || "untagged") + "  (" + (date || "undated") + ")  [" + flag + "]");
    if (r.name) lines.push("    title: " + r.name);
    if (bc.reasons.length) lines.push("    signals: " + bc.reasons.join(", "));
    if (r.html_url) lines.push("    url: " + r.html_url);
  }
  if (all.length > shown.length) {
    lines.push("  ... " + (all.length - shown.length) + " more releases (increase limit).");
  }
  return lines;
}

async function handleScanBreakingChanges(args) {
  const pro = isPro(getProKey());
  const rawRepos = Array.isArray(args.repos) ? args.repos : [];
  const rawCount = rawRepos.length;
  const repos = clampRepos(rawRepos, pro);
  const limit = Math.min(Number(args.limit) || 5, 50);

  const lines = ["# Breaking Change Radar (" + repos.length + " repo" + (repos.length !== 1 ? "s" : "") + ")"];
  for (const raw of repos) {
    const ownerRepo = normalizeRepo(raw);
    const url = "https://api.github.com/repos/" + ownerRepo + "/releases?per_page=" + limit;
    const res = await ghFetch(url);
    lines.push("");
    lines.push("## " + ownerRepo);
    if (res.error) {
      lines.push("  error: " + res.error);
      continue;
    }
    lines.push(...fmtReleases(res.data, limit));
  }

  let text = lines.join("\n");
  if (!pro && rawCount > FREE_MAX_REPOS) {
    text += proUpgradeNotice();
  }
  return { content: [{ type: "text", text }], isError: false };
}

async function handleCheckSecurityAdvisories(args) {
  const pro = isPro(getProKey());
  const rawRepos = Array.isArray(args.repos) ? args.repos : [];
  const rawCount = rawRepos.length;
  const repos = clampRepos(rawRepos, pro);
  const limit = Math.min(Number(args.limit) || 20, 100);

  const lines = ["# Security Advisory Check (" + repos.length + " repo" + (repos.length !== 1 ? "s" : "") + ")"];
  for (const raw of repos) {
    const ownerRepo = normalizeRepo(raw);
    const url = "https://api.github.com/repos/" + ownerRepo + "/security-advisories?per_page=" + limit;
    const res = await ghFetch(url);
    lines.push("");
    lines.push("## " + ownerRepo);
    if (res.error) {
      lines.push("  error: " + res.error);
      continue;
    }
    const advs = Array.isArray(res.data) ? res.data : [];
    if (!advs.length) {
      lines.push("  No public security advisories found.");
      continue;
    }
    for (const a of advs) {
      const severity = (a.severity || "unknown").toUpperCase();
      const cve = a.cve_id || a.ghsa_id || "";
      lines.push("  - [" + severity + "] " + (a.summary || a.title || "(no summary)"));
      if (cve) lines.push("    cve: " + cve);
      if (a.published_at) lines.push("    published: " + String(a.published_at).slice(0, 10));
      if (a.html_url) lines.push("    url: " + a.html_url);
    }
  }

  let text = lines.join("\n");
  if (!pro && rawCount > FREE_MAX_REPOS) {
    text += proUpgradeNotice();
  }
  return { content: [{ type: "text", text }], isError: false };
}

const TOOLS = [
  {
    name: "scan_breaking_changes",
    description:
      "Scan one or more GitHub repos (owner/repo) for recent releases and detect " +
      "breaking-change signals (removed/deprecated/renamed/major-bump language) so " +
      "you can avoid pitfalls before upgrading a dependency. Free tier: up to 3 repos; " +
      "Pro: up to 50.",
    inputSchema: {
      type: "object",
      properties: {
        repos: {
          type: "array",
          items: { type: "string" },
          description: "GitHub repos to scan. Format: 'owner/repo' (e.g. 'expressjs/express').",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          default: 5,
          description: "Max releases to fetch per repo.",
        },
      },
      required: ["repos"],
      additionalProperties: false,
    },
  },
  {
    name: "check_security_advisories",
    description:
      "Check one or more GitHub repos (owner/repo) for public security advisories " +
      "(CVEs / GHSA) and list severity + summary so you know if an upgrade is urgent. " +
      "Free tier: up to 3 repos; Pro: up to 50.",
    inputSchema: {
      type: "object",
      properties: {
        repos: {
          type: "array",
          items: { type: "string" },
          description: "GitHub repos to check. Format: 'owner/repo'.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          default: 20,
          description: "Max advisories to fetch per repo.",
        },
      },
      required: ["repos"],
      additionalProperties: false,
    },
  },
];

function toolText(text, isError = false) {
  return { content: [{ type: "text", text }], isError };
}

async function dispatch(msg) {
  const isNotification = !("id" in msg);
  const id = msg.id;

  switch (msg.method) {
    case "initialize": {
      const requested = msg.params && msg.params.protocolVersion;
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: requested || "2024-11-05",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
          instructions:
            "Use scan_breaking_changes to detect breaking changes in dependency releases, " +
            "or check_security_advisories to surface CVE/GHSA advisories before upgrading.",
        },
      };
    }
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
    case "tools/call": {
      const name = msg.params && msg.params.name;
      const args = (msg.params && msg.params.arguments) || {};
      try {
        let result;
        if (name === "scan_breaking_changes") result = await handleScanBreakingChanges(args);
        else if (name === "check_security_advisories") result = await handleCheckSecurityAdvisories(args);
        else {
          if (isNotification) return undefined;
          return { jsonrpc: "2.0", id, error: { code: -32602, message: "Unknown tool: " + name } };
        }
        return { jsonrpc: "2.0", id, result };
      } catch (err) {
        return {
          jsonrpc: "2.0",
          id,
          result: toolText("Unexpected error: " + (err.message || String(err)), true),
        };
      }
    }
    default: {
      if (isNotification) return undefined;
      return { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found: " + msg.method } };
    }
  }
}

function send(obj) {
  if (obj === undefined) return;
  process.stdout.write(JSON.stringify(obj) + "\n");
}

async function main() {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      process.stderr.write("[api-breaking-change-radar-mcp] ignoring malformed line: " + trimmed.slice(0, 200) + "\n");
      continue;
    }
    const response = await dispatch(msg);
    send(response);
  }
}

main().catch((err) => {
  process.stderr.write("[api-breaking-change-radar-mcp] fatal: " + (err && err.stack ? err.stack : err) + "\n");
  process.exit(1);
});
