/**
 * Read-through cache policy for dashboard GET APIs.
 *
 * The dashboard has many list/config pages that are re-entered often. Caching
 * every GET would be unsafe (live status, streams, secrets), so this module is
 * an explicit allowlist: only idempotent, read-only resources get a TTL. Write
 * requests invalidate the owning resource prefix through
 * ``invalidationPrefixesFor``.
 */

export interface CachePolicy {
  /** Milliseconds a cached value is considered fresh. */
  ttl: number;
  /** Mirror the value into sessionStorage so a reload paints instantly. */
  persist?: boolean;
}

interface ReadRule {
  test: RegExp;
  policy: CachePolicy;
}

/**
 * Every cacheable resource. Keep this list short and intentional.
 *
 * Add a rule only when the endpoint:
 *  - is a GET,
 *  - is scoped by JWT + (where relevant) the active agent header,
 *  - is cheap to revalidate and safe to show slightly stale.
 */
const READ_RULES: ReadRule[] = [
  // Shell / shared data.
  { test: /^\/agents$/, policy: { ttl: 30_000, persist: true } },
  { test: /^\/settings\/timezone$/, policy: { ttl: 600_000, persist: true } },
  { test: /^\/i18n\/tools$/, policy: { ttl: 600_000, persist: true } },
  { test: /^\/i18n\/skills$/, policy: { ttl: 600_000, persist: true } },

  // Experts / teams.
  { test: /^\/experts$/, policy: { ttl: 60_000 } },
  { test: /^\/experts\/published$/, policy: { ttl: 120_000 } },
  { test: /^\/experts\/hub$/, policy: { ttl: 120_000 } },
  { test: /^\/teams$/, policy: { ttl: 30_000 } },
  { test: /^\/company-context$/, policy: { ttl: 60_000 } },

  // Automation.
  { test: /^\/agents\/[^/]+\/cron$/, policy: { ttl: 20_000 } },
  { test: /^\/cron\/settings$/, policy: { ttl: 60_000 } },

  // Skills / knowledge / connectors.
  { test: /^\/skill-packages$/, policy: { ttl: 30_000 } },
  { test: /^\/skill-packages\/[^/]+$/, policy: { ttl: 30_000 } },
  { test: /^\/knowledge-bases$/, policy: { ttl: 30_000 } },
  { test: /^\/knowledge-bases\/capability$/, policy: { ttl: 300_000 } },
  { test: /^\/knowledge-bases\/feature$/, policy: { ttl: 300_000 } },
  {
    test: /^\/knowledge-bases\/(embedding|ocr|rerank|graph)-options$/,
    policy: { ttl: 300_000 },
  },
  { test: /^\/knowledge-bases\/[^/]+$/, policy: { ttl: 30_000 } },
  { test: /^\/connector-instances$/, policy: { ttl: 30_000 } },
  { test: /^\/connectors\/catalog$/, policy: { ttl: 300_000 } },

  // Models / providers.
  { test: /^\/models$/, policy: { ttl: 60_000 } },
  { test: /^\/models\/active$/, policy: { ttl: 30_000 } },
  { test: /^\/providers\/resolved$/, policy: { ttl: 60_000 } },

  // Admin / users.
  { test: /^\/users$/, policy: { ttl: 30_000 } },
  { test: /^\/users\/permissions$/, policy: { ttl: 300_000 } },
  { test: /^\/users\/roles$/, policy: { ttl: 300_000 } },
  { test: /^\/admin\/providers$/, policy: { ttl: 30_000 } },
  { test: /^\/providers\/presets$/, policy: { ttl: 300_000 } },
  { test: /^\/admin\/users$/, policy: { ttl: 30_000 } },
  { test: /^\/admin\/usage$/, policy: { ttl: 30_000 } },
  { test: /^\/admin\/conversations\/facets$/, policy: { ttl: 60_000 } },
  { test: /^\/user-groups$/, policy: { ttl: 60_000 } },
  { test: /^\/user-roles$/, policy: { ttl: 60_000 } },

  // Channels (configuration only; live status is excluded below).
  { test: /^\/config\/channels$/, policy: { ttl: 30_000 } },
  { test: /^\/config\/channels\/types$/, policy: { ttl: 300_000 } },
];

/** Never cache: auth, setup, live status, streams, secrets. */
const NEVER_CACHE: RegExp[] = [
  /^\/auth(\/|$)/,
  /^\/setup(\/|$)/,
  /^\/health(\/|$)/,
  /^\/status(\/|$)/,
  /^\/update(\/|$)/,
  /^\/config\/channels\/status$/,
  /^\/cloud(\/|$)/,
  /^\/browser(\/|$)/,
  /^\/desktop(\/|$)/,
  /^\/mobile(\/|$)/,
  /^\/terminal(\/|$)/,
  /^\/acp(\/|$)/,
  /^\/observability(\/|$)/,
  /^\/admin\/audit(\/|$)/,
  /^\/admin\/observability(\/|$)/,
  /^\/agent(\/|$)/,
  /^\/turns(\/|$)/,
  /^\/chats(\/|$)/,
  /^\/threads(\/|$)/,
  /^\/ws(\/|$)/,
  /\/stream(\/|$)/,
  /\/events(\/|$)/,
  /\/status(\/|$)/,
  /\/metrics(\/|$)/,
];

function pathnameOf(path: string): string {
  const query = path.indexOf("?");
  return query === -1 ? path : path.slice(0, query);
}

/** TTL policy for a GET path, or ``null`` when it must not be cached. */
export function cachePolicyFor(path: string): CachePolicy | null {
  const pathname = pathnameOf(path);
  if (NEVER_CACHE.some((test) => test.test(pathname))) return null;
  for (const rule of READ_RULES) {
    if (rule.test.test(pathname)) return rule.policy;
  }
  return null;
}

/** Resource prefixes to invalidate after a successful write. */
export function invalidationPrefixesFor(path: string): string[] {
  const pathname = pathnameOf(path);
  const prefixes = new Set<string>();

  const agentCron = /^\/agents\/([^/]+)\/cron(?:\/|$)/.exec(pathname);
  if (agentCron) prefixes.add(`/agents/${agentCron[1]}/cron`);

  const agentSub = /^\/agents\/([^/]+)\/([^/]+)/.exec(pathname);
  if (agentSub) prefixes.add(`/agents/${agentSub[1]}/${agentSub[2]}`);

  if (/^\/agents(\/|$)/.test(pathname)) {
    const segments = pathname.split("/").filter(Boolean);
    // Agent lifecycle/edit endpoints change the list; sub-resources do not.
    if (
      segments.length <= 2 ||
      /^\/agents\/[^/]+\/(start|stop|restart|reload|state)(\/|$)/.test(pathname)
    ) {
      prefixes.add("/agents");
    }
  }

  if (/^\/experts\/.+\/install$/.test(pathname)) prefixes.add("/agents");

  const roots = [
    "/skill-packages",
    "/knowledge-bases",
    "/connector-instances",
    "/connectors",
    "/models",
    "/providers",
    "/experts",
    "/teams",
    "/company-context",
    "/settings",
    "/config",
    "/admin",
    "/admin/providers",
    "/user-groups",
    "/user-roles",
    "/users",
    "/i18n",
  ];
  for (const root of roots) {
    if (pathname === root || pathname.startsWith(`${root}/`)) {
      prefixes.add(root);
    }
  }

  return [...prefixes];
}
