// Draws assets/stats-dark.svg and assets/stats-light.svg from public GitHub data.
// Run by .github/workflows/stats.yml; needs GITHUB_TOKEN and the user name in GH_USER.
import { writeFileSync } from "node:fs";

const user = process.env.GH_USER;
const token = process.env.GITHUB_TOKEN;
// Left out of the bar: markup, build files, and the native folders that Flutter and Expo
// generate (C++, Swift, Kotlin...), which would otherwise outweigh the code written by hand.
const SKIP_LANGUAGES = new Set(["HTML", "CSS", "SCSS", "Makefile", "Dockerfile", "Batchfile", "PowerShell", "Shell", "C++", "CMake", "Swift", "Kotlin", "Objective-C", "Ruby", "C"]);
const MOCK = process.argv.includes("--mock");

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
  return json.data;
}

async function load() {
  if (MOCK) {
    return { commits: 742, prs: 81, repos: 35, stars: 24,
      languages: [["Go", 48, "#00ADD8"], ["TypeScript", 21, "#3178c6"], ["Dart", 14, "#00B4AB"], ["PHP", 9, "#4F5D95"], ["Python", 8, "#3572A5"]] };
  }
  const data = await gql(`query($login: String!) {
    user(login: $login) {
      contributionsCollection { totalCommitContributions restrictedContributionsCount }
      pullRequests { totalCount }
      repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
        totalCount
        nodes {
          name
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } }
        }
      }
    }
  }`, { login: user });
  const u = data.user;
  // Each repository gets an equal vote, split by its share of each language, so one
  // repository with a lot of bundled or generated code can't drown out the rest.
  const share = new Map();
  for (const repo of u.repositories.nodes) {
    const edges = repo.languages.edges.filter((e) => !SKIP_LANGUAGES.has(e.node.name));
    const repoTotal = edges.reduce((a, e) => a + e.size, 0);
    if (!repoTotal) continue;
    console.log(repo.name, edges.map((e) => `${e.node.name} ${Math.round((e.size / repoTotal) * 100)}%`).join(", "));
    for (const { size, node } of edges) {
      const prev = share.get(node.name) ?? [0, node.color ?? "#888888"];
      share.set(node.name, [prev[0] + size / repoTotal, prev[1]]);
    }
  }
  const total = [...share.values()].reduce((a, [s]) => a + s, 0) || 1;
  const languages = [...share.entries()]
    .sort((a, b) => b[1][0] - a[1][0]).slice(0, 5)
    .map(([name, [size, color]]) => [name, (size / total) * 100, color]);
  const shown = languages.reduce((a, l) => a + l[1], 0);
  return {
    commits: u.contributionsCollection.totalCommitContributions + u.contributionsCollection.restrictedContributionsCount,
    prs: u.pullRequests.totalCount,
    repos: u.repositories.totalCount,
    stars: u.repositories.nodes.reduce((a, r) => a + r.stargazerCount, 0),
    // Rescale so the five shown fill the bar.
    languages: languages.map(([n, p, c]) => [n, (p / shown) * 100, c]),
  };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fmt = (n) => n.toLocaleString("en-US");

function card(s, dark) {
  const c = dark
    ? { bg: "#0b0b0c", line: "#ffffff", lineO: "0.08", num: "#f4f4f5", label: "#a1a1aa", mono: "#71717a", track: "#27272a" }
    : { bg: "#fbfaf8", line: "#18181b", lineO: "0.10", num: "#18181b", label: "#52525b", mono: "#71717a", track: "#e4e4e7" };
  const sans = "Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
  const mono = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  const stats = [
    [fmt(s.commits), "commits, last 12 months"],
    [fmt(s.prs), "pull requests"],
    [fmt(s.repos), "public repositories"],
    [fmt(s.stars), "stars earned"],
  ];
  const statsSvg = stats.map(([n, l], i) => {
    const x = 64 + (i % 2) * 230, y = 112 + Math.floor(i / 2) * 92;
    return `<text x="${x}" y="${y}" font-family="${sans}" font-size="40" font-weight="650" fill="${c.num}" letter-spacing="-1">${esc(n)}</text>
    <text x="${x + 1}" y="${y + 28}" font-family="${sans}" font-size="16" fill="${c.label}">${esc(l)}</text>`;
  }).join("\n    ");

  const barX = 640, barW = 496, barY = 104;
  let x = barX;
  const segments = s.languages.map(([, p, color], i) => {
    const w = (p / 100) * barW, gap = i < s.languages.length - 1 ? 3 : 0;
    const r = `<rect x="${x.toFixed(1)}" y="${barY}" width="${Math.max(w - gap, 1).toFixed(1)}" height="10" rx="2" fill="${color}"/>`;
    x += w; return r;
  }).join("");
  const legend = s.languages.map(([name, p, color], i) => {
    const lx = barX + (i % 2) * 250, ly = barY + 52 + Math.floor(i / 2) * 34;
    return `<circle cx="${lx + 6}" cy="${ly - 5}" r="6" fill="${color}"/>
    <text x="${lx + 22}" y="${ly}" font-family="${sans}" font-size="16" fill="${c.num}">${esc(name)} <tspan fill="${c.mono}" font-family="${mono}" font-size="14">${p.toFixed(1)}%</tspan></text>`;
  }).join("\n    ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="300" viewBox="0 0 1200 300" role="img" aria-label="GitHub stats: ${esc(stats.map(([n, l]) => `${n} ${l}`).join(", "))}; top languages ${esc(s.languages.map((l) => l[0]).join(", "))}">
  <rect width="1200" height="300" rx="18" fill="${c.bg}"/>
  <rect x="0.5" y="0.5" width="1199" height="299" rx="17.5" fill="none" stroke="${c.line}" stroke-opacity="${c.lineO}"/>
  <text x="64" y="58" font-family="${mono}" font-size="15" fill="${c.mono}" letter-spacing="1">github activity</text>
  <text x="${barX}" y="58" font-family="${mono}" font-size="15" fill="${c.mono}" letter-spacing="1">top languages</text>
  <line x1="590" y1="44" x2="590" y2="256" stroke="${c.line}" stroke-opacity="${c.lineO}"/>
    ${statsSvg}
  <rect x="${barX}" y="${barY}" width="${barW}" height="10" rx="2" fill="${c.track}"/>
  ${segments}
    ${legend}
</svg>
`;
}

const s = await load();
console.log(JSON.stringify(s));
writeFileSync("assets/stats-dark.svg", card(s, true));
writeFileSync("assets/stats-light.svg", card(s, false));
