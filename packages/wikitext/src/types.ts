export type ContentModel =
  | "wikitext"
  | "markdown"
  | "asciidoc"
  | "centrmark"
  | "json"
  | "css"
  | "javascript"
  | "plain";

export interface StructuredAuthorCredit {
  name: string;
  harness?: string;
  model?: string;
  /** Legacy attribution string when source used `<Agent> on behalf of <Person>` or `<Person> via <Agent>` without explicit harness/model keys */
  legacyAgent?: string;
  raw?: string;
}

export interface PageContextMetadata {
  description?: string;
  audience?: string;
  usageContext?: string;
  status?: string;
  diataxis?: string;
  docType?: string;
  keywords?: string[];
  origAuthor?: StructuredAuthorCredit;
  lastAuthor?: StructuredAuthorCredit;
  origCreatedAt?: string;
  lastEditedAt?: string;
  canonicalDocsUrl?: string;
}

export interface TocEntry {
  id: string;
  text: string;
  level: number;
  number: string;
  sectionIndex: number;
}

export interface AntoraFragmentResult {
  coord: string;
  title: string;
  url: string;
  html: string;
  manifestVersion?: string;
  drifted?: boolean;
  missing?: boolean;
}

export interface RenderContext {
  title: string;
  siteName?: string;
  docsBaseUrl?: string;
  revisionId?: number;
  revisionUser?: string;
  revisionTimestamp?: string;
  numberOfPages?: number;
  numberOfArticles?: number;
  pageExists?: (slugOrTitle: string) => boolean;
  getTemplate?: (title: string) => string | null;
  resolveAntoraDoc?: (coord: string) => { url: string; title: string; missing?: boolean; drifted?: boolean } | null;
  resolveAntoraFragment?: (coord: string, section?: string) => AntoraFragmentResult | null;
  fileUrl?: (filename: string) => string;
  stickyTablesDefault?: boolean;
  isTranscluded?: boolean;
  signatureUser?: string;
}

export interface RenderResult {
  html: string;
  plainText: string;
  toc: TocEntry[];
  links: string[];
  categories: string[];
  templates: string[];
  antoraRefs: Array<{ coord: string; kind: "link" | "fragment"; section?: string }>;
  redirectTarget: string | null;
  styles: string[];
  noToc: boolean;
  noEditSection: boolean;
  sections: Array<{ index: number; level: number; heading: string; id: string }>;
  metadata?: PageContextMetadata;
}
