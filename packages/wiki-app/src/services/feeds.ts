export interface FeedItem {
  id: string; // e.g., urn:uuid:...
  title: string;
  link: string;
  summary: string;
  updatedAt: string; // ISO-8601
  category?: string;
  authorName?: string;
}

export function escapeXml(raw: string): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toIso(raw: string | undefined): string {
  const d = raw ? new Date(raw) : new Date();
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function toRfc2822(raw: string | undefined): string {
  const d = raw ? new Date(raw) : new Date();
  return Number.isNaN(d.getTime()) ? new Date().toUTCString() : d.toUTCString();
}

export function renderAtomFeed(opts: {
  id: string;
  title: string;
  subtitle: string;
  selfUrl: string;
  alternateUrl: string;
  updatedAt?: string;
  items: FeedItem[];
}): string {
  const updated = toIso(opts.updatedAt ?? opts.items[0]?.updatedAt);
  const entries = opts.items
    .map((item) => {
      const cat = item.category ? `\n    <category term="${escapeXml(item.category)}" />` : "";
      const author = item.authorName ? `\n    <author><name>${escapeXml(item.authorName)}</name></author>` : "";
      return `  <entry>
    <id>${escapeXml(item.id)}</id>
    <title>${escapeXml(item.title)}</title>
    <link rel="alternate" href="${escapeXml(item.link)}" />
    <updated>${escapeXml(toIso(item.updatedAt))}</updated>${cat}${author}
    <summary type="text">${escapeXml(item.summary)}</summary>
  </entry>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${escapeXml(opts.id)}</id>
  <title>${escapeXml(opts.title)}</title>
  <subtitle>${escapeXml(opts.subtitle)}</subtitle>
  <updated>${escapeXml(updated)}</updated>
  <link rel="self" type="application/atom+xml" href="${escapeXml(opts.selfUrl)}" />
  <link rel="alternate" type="text/html" href="${escapeXml(opts.alternateUrl)}" />
${entries}
</feed>`;
}

export function renderRssFeed(opts: {
  title: string;
  description: string;
  link: string;
  selfUrl: string;
  items: FeedItem[];
}): string {
  const lastBuild = toRfc2822(opts.items[0]?.updatedAt);
  const itemsXml = opts.items
    .map((item) => {
      const cat = item.category ? `\n      <category>${escapeXml(item.category)}</category>` : "";
      return `    <item>
      <guid isPermaLink="false">${escapeXml(item.id)}</guid>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <pubDate>${escapeXml(toRfc2822(item.updatedAt))}</pubDate>${cat}
      <description>${escapeXml(item.summary)}</description>
    </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(opts.title)}</title>
    <description>${escapeXml(opts.description)}</description>
    <link>${escapeXml(opts.link)}</link>
    <lastBuildDate>${escapeXml(lastBuild)}</lastBuildDate>
    <atom:link href="${escapeXml(opts.selfUrl)}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>`;
}
