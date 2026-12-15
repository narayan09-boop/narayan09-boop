import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_DIR = path.join(__dirname, 'data');
const OUTPUT_PATH = path.join(DATA_DIR, 'github.json');

const GRAPHQL_QUERY = `
  query ProfileData($login: String!) {
    user(login: $login) {
      login
      name
      followers {
        totalCount
      }
      contributionsCollection {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalRepositoryContributions
        restrictedContributionsCount
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
            }
          }
        }
      }
      repositories(
        first: 100
        ownerAffiliations: OWNER
        isFork: false
        orderBy: { field: STARGAZERS, direction: DESC }
      ) {
        totalCount
        nodes {
          name
          stargazerCount
          forkCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
    }
  }
`;

function computeStreaks(weeks) {
  const days = weeks.flatMap((w) => w.contributionDays);
  if (days.length === 0) {
    return {
      longestStreak: { count: 0, start: null, end: null },
      currentStreak: { count: 0, start: null, end: null },
    };
  }

  let longestCount = 0;
  let longestStart = null;
  let longestEnd = null;
  let runCount = 0;
  let runStart = null;

  for (const day of days) {
    if (day.contributionCount > 0) {
      if (runCount === 0) runStart = day.date;
      runCount += 1;
      if (runCount >= longestCount) {
        longestCount = runCount;
        longestStart = runStart;
        longestEnd = day.date;
      }
    } else {
      runCount = 0;
      runStart = null;
    }
  }

  // Current streak: check backwards from the latest day (allowing today to be 0 if yesterday > 0)
  let currentCount = 0;
  let currentStart = null;
  let currentEnd = null;
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].contributionCount === 0) {
    idx -= 1;
  }
  if (idx >= 0 && days[idx].contributionCount > 0) {
    currentEnd = days[idx].date;
    while (idx >= 0 && days[idx].contributionCount > 0) {
      currentStart = days[idx].date;
      currentCount += 1;
      idx -= 1;
    }
  }

  return {
    longestStreak: { count: longestCount, start: longestStart, end: longestEnd },
    currentStreak: { count: currentCount, start: currentStart, end: currentEnd },
  };
}

async function main() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) {
    console.log('No GITHUB_TOKEN found; skipping GitHub fetch (renderer will use sample data).');
    process.exit(0);
  }

  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const username = config.username;
  if (!username) {
    throw new Error('Missing "username" in profile/config.json');
  }

  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'github-profile-cards',
    },
    body: JSON.stringify({
      query: GRAPHQL_QUERY,
      variables: { login: username },
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL API failed (${res.status}): ${body}`);
  }

  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`GitHub GraphQL error: ${JSON.stringify(json.errors)}`);
  }

  const user = json.data?.user;
  if (!user) {
    throw new Error(`GitHub user "${username}" not found`);
  }

  const contrib = user.contributionsCollection;
  const weeks = contrib.contributionCalendar.weeks;
  const streaks = computeStreaks(weeks);

  const repoNodes = user.repositories.nodes || [];
  const totalStars = repoNodes.reduce((sum, r) => sum + (r.stargazerCount || 0), 0);

  const langMap = new Map();
  for (const repo of repoNodes) {
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node.name;
      const prev = langMap.get(name) || { name, size: 0, color: edge.node.color || '#E1141A' };
      prev.size += edge.size;
      langMap.set(name, prev);
    }
  }

  const totalLangBytes = Array.from(langMap.values()).reduce((s, l) => s + l.size, 0);
  const languages = Array.from(langMap.values())
    .sort((a, b) => b.size - a.size)
    .map((l) => ({
      name: l.name,
      size: l.size,
      color: l.color,
      percent: totalLangBytes > 0 ? (l.size / totalLangBytes) * 100 : 0,
    }));

  const payload = {
    fetchedAt: new Date().toISOString(),
    username: user.login,
    followers: user.followers.totalCount,
    stats: {
      commits: contrib.totalCommitContributions + (contrib.restrictedContributionsCount || 0),
      prs: contrib.totalPullRequestContributions,
      issues: contrib.totalIssueContributions,
      stars: totalStars,
      repos: user.repositories.totalCount,
    },
    languages,
    calendar: {
      totalContributions: contrib.contributionCalendar.totalContributions,
      weeks,
      ...streaks,
    },
  };

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Saved GitHub data for ${username} to ${path.relative(ROOT, OUTPUT_PATH)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
