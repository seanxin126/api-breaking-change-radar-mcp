# api-breaking-change-radar-mcp

**5 秒避坑：升级任何 GitHub 开源依赖 / SDK 前，先扫它的 Breaking Changes + Security Advisories + Release Notes。**

Ask your AI assistant:
> *"Is upgrading `lodash` to the latest version risky? Any breaking changes or open CVEs?"*

This zero-dependency MCP server hits the **public GitHub REST API** (Releases + Security Advisories) for any `owner/repo` and returns detected breaking-change signals plus severity-ranked advisories. Two tools: `scan_breaking_changes` and `check_security_advisories`.

No npm install, no paid dependency. Pure Node ESM + built-in `fetch`.

## Two Tools

- `scan_breaking_changes` — Fetch recent releases and flag `BREAKING` / `MAJOR BUMP` via keyword heuristics (`removed`, `deprecated`, `renamed`, `no longer`, `mandatory`, `migration`, semver major bump).
- `check_security_advisories` — List public CVE / GHSA advisories with severity + summary, so you know if an upgrade is urgent.

## Free vs Pro

| Feature | Free | Pro |
|---|---|---|
| Repos per call | 3 | 50 |
| Batch / scheduled monitoring | No | Yes |
| Custom alert radars | No | Yes |
| Price | $0 | $10/mo |

The Free tier fully works for up to 3 repos. A short upgrade notice is appended when you exceed the limit.

**Upgrade to Pro ($10/mo):**
1. Visit [SignalRadar](https://seanxin126.github.io/signalradar/) and claim a key.
2. Set `SIGNALRADAR_PRO_KEY` in your MCP server config:

```json
{
  "mcpServers": {
    "api-breaking-change-radar": {
      "command": "node",
      "args": ["/path/to/api-breaking-change-radar-mcp/index.js"],
      "env": { "SIGNALRADAR_PRO_KEY": "your_key", "GITHUB_TOKEN": "ghp_xxx" }
    }
  }
}
```

## Quick Install (Claude Desktop / Cursor / Windsurf / Antigravity)

```json
{
  "mcpServers": {
    "api-breaking-change-radar": {
      "command": "node",
      "args": ["/path/to/api-breaking-change-radar-mcp/index.js"]
    }
  }
}
```

Requires **Node >= 18**. No paid key required. Optional: set `GITHUB_TOKEN` to raise unauthenticated rate limits (60 req/hr → 5000 req/hr).

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `GITHUB_TOKEN` | No | Raises GitHub API rate limits; unauthenticated works but is capped |
| `SIGNALRADAR_PRO_KEY` | No | Pro key — unlocks 50-repo batch monitoring ($10/mo) |

## Example Tool Calls

```json
{ "name": "scan_breaking_changes",
  "arguments": { "repos": ["expressjs/express", "lodash/lodash"], "limit": 5 } }

{ "name": "check_security_advisories",
  "arguments": { "repos": ["nodejs/node"], "limit": 20 } }
```

## Docker

```
docker build -t api-breaking-change-radar-mcp .
docker run --rm -i api-breaking-change-radar-mcp
```

`node:20-alpine`, copies only `index.js` — no `node_modules`.

## License

[MIT](LICENSE)
