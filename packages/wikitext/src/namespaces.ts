export interface NamespaceDef {
  id: number;
  name: string;
  canonical: string;
  isTalk: boolean;
  aliases?: string[];
}

export const NAMESPACES: NamespaceDef[] = [
  { id: -2, name: "Media", canonical: "Media", isTalk: false },
  { id: -1, name: "Special", canonical: "Special", isTalk: false },
  { id: 0, name: "", canonical: "", isTalk: false },
  { id: 1, name: "Talk", canonical: "Talk", isTalk: true },
  { id: 2, name: "User", canonical: "User", isTalk: false },
  { id: 3, name: "User talk", canonical: "User talk", isTalk: true },
  { id: 4, name: "Project", canonical: "Project", isTalk: false, aliases: ["Wiki", "DevCentr", "AntoraWiki"] },
  { id: 5, name: "Project talk", canonical: "Project talk", isTalk: true, aliases: ["Wiki talk", "DevCentr talk"] },
  { id: 6, name: "File", canonical: "File", isTalk: false, aliases: ["Image"] },
  { id: 7, name: "File talk", canonical: "File talk", isTalk: true, aliases: ["Image talk"] },
  { id: 8, name: "MediaWiki", canonical: "MediaWiki", isTalk: false },
  { id: 9, name: "MediaWiki talk", canonical: "MediaWiki talk", isTalk: true },
  { id: 10, name: "Template", canonical: "Template", isTalk: false },
  { id: 11, name: "Template talk", canonical: "Template talk", isTalk: true },
  { id: 12, name: "Help", canonical: "Help", isTalk: false },
  { id: 13, name: "Help talk", canonical: "Help talk", isTalk: true },
  { id: 14, name: "Category", canonical: "Category", isTalk: false },
  { id: 15, name: "Category talk", canonical: "Category talk", isTalk: true },
  { id: 100, name: "Docs", canonical: "Docs", isTalk: false },
  { id: 101, name: "Docs talk", canonical: "Docs talk", isTalk: true },
  { id: 102, name: "Reference", canonical: "Reference", isTalk: false },
  { id: 103, name: "Reference talk", canonical: "Reference talk", isTalk: true },
  { id: 104, name: "Guide", canonical: "Guide", isTalk: false },
  { id: 105, name: "Guide talk", canonical: "Guide talk", isTalk: true },
  { id: 828, name: "Module", canonical: "Module", isTalk: false },
  { id: 829, name: "Module talk", canonical: "Module talk", isTalk: true },
];

const NS_BY_ID = new Map<number, NamespaceDef>(NAMESPACES.map((n) => [n.id, n]));
const NS_BY_KEY = new Map<string, NamespaceDef>();
for (const ns of NAMESPACES) {
  if (ns.name) NS_BY_KEY.set(ns.name.toLowerCase().replace(/ /g, "_"), ns);
  if (ns.canonical) NS_BY_KEY.set(ns.canonical.toLowerCase().replace(/ /g, "_"), ns);
  for (const alias of ns.aliases || []) {
    NS_BY_KEY.set(alias.toLowerCase().replace(/ /g, "_"), ns);
  }
}

export interface ParsedTitle {
  namespace: number;
  namespaceName: string;
  title: string;
  fullTitle: string;
  slug: string;
  isTalk: boolean;
  subjectTitle: string;
  talkTitle: string;
  baseTitle: string;
  subpageTitle: string;
  fragment: string;
}

export function getNamespaceById(id: number): NamespaceDef {
  return NS_BY_ID.get(id) ?? NS_BY_ID.get(0)!;
}

export function ucFirst(s: string): string {
  if (!s) return s;
  return s[0].toUpperCase() + s.slice(1);
}

export function lcFirst(s: string): string {
  if (!s) return s;
  return s[0].toLowerCase() + s.slice(1);
}

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .replace(/[\u0000-\u001f\u007f<>[\]{}|]/g, "")
    .replace(/[ _]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function parseTitle(rawInput: string, defaultNamespace = 0): ParsedTitle {
  let raw = (rawInput || "").trim();
  let fragment = "";
  const hashIdx = raw.indexOf("#");
  if (hashIdx >= 0) {
    fragment = raw.slice(hashIdx + 1).trim();
    raw = raw.slice(0, hashIdx).trim();
  }
  if (raw.startsWith(":")) {
    raw = raw.slice(1).trim();
    defaultNamespace = 0;
  }
  raw = raw.replace(/_/g, " ").replace(/\s+/g, " ").trim();

  let namespace = defaultNamespace;
  let localTitle = raw;

  const colonIdx = raw.indexOf(":");
  if (colonIdx > 0) {
    const prefix = raw.slice(0, colonIdx).trim().toLowerCase().replace(/ /g, "_");
    const matched = NS_BY_KEY.get(prefix);
    if (matched) {
      namespace = matched.id;
      localTitle = raw.slice(colonIdx + 1).trim();
    }
  }

  localTitle = ucFirst(localTitle.replace(/[<>[\]{}|]/g, "").trim());
  const nsDef = getNamespaceById(namespace);
  const fullTitle = nsDef.name ? `${nsDef.name}:${localTitle}` : localTitle;
  const slug = fullTitle.replace(/ /g, "_");

  const isTalk = nsDef.isTalk;
  const subjectNs = namespace >= 0 ? (isTalk ? getNamespaceById(namespace - 1) : nsDef) : nsDef;
  const talkNs = namespace >= 0 ? (isTalk ? nsDef : getNamespaceById(namespace + 1)) : nsDef;
  const subjectTitle = subjectNs.name ? `${subjectNs.name}:${localTitle}` : localTitle;
  const talkTitle = talkNs.name ? `${talkNs.name}:${localTitle}` : localTitle;

  const slashIdx = localTitle.lastIndexOf("/");
  const baseTitle = slashIdx >= 0 ? localTitle.slice(0, slashIdx) : localTitle;
  const subpageTitle = slashIdx >= 0 ? localTitle.slice(slashIdx + 1) : localTitle;

  return {
    namespace,
    namespaceName: nsDef.name,
    title: localTitle,
    fullTitle,
    slug,
    isTalk,
    subjectTitle,
    talkTitle,
    baseTitle,
    subpageTitle,
    fragment,
  };
}

export function slugToHref(slugOrTitle: string): string {
  const parsed = parseTitle(slugOrTitle);
  const encoded = parsed.slug
    .split("/")
    .map((seg) => encodeURIComponent(seg).replace(/%3A/gi, ":"))
    .join("/");
  return `/wiki/${encoded}${parsed.fragment ? "#" + encodeURIComponent(parsed.fragment) : ""}`;
}

export function makeHeadingId(text: string, seen: Map<string, number>): string {
  const base = text
    .replace(/<[^>]+>/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^\w\-:.]/g, "")
    .replace(/_+/g, "_") || "section";
  const count = seen.get(base) || 0;
  seen.set(base, count + 1);
  return count === 0 ? base : `${base}_${count + 1}`;
}
