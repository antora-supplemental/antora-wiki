-- Antora page-context 0.8 metadata parity & structured harness/model provenance
-- Unified column contract shared with dev-centr/graphwiki
-- Plus site default_content_model setting seed (sensible default: wikitext)

ALTER TABLE pages ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE pages ADD COLUMN audience TEXT NOT NULL DEFAULT '';
ALTER TABLE pages ADD COLUMN usage_context TEXT NOT NULL DEFAULT '';
ALTER TABLE pages ADD COLUMN status TEXT NOT NULL DEFAULT '';
ALTER TABLE pages ADD COLUMN diataxis TEXT NOT NULL DEFAULT '';
ALTER TABLE pages ADD COLUMN doc_type TEXT NOT NULL DEFAULT '';
ALTER TABLE pages ADD COLUMN keywords_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE pages ADD COLUMN orig_author_json TEXT NOT NULL DEFAULT '';
ALTER TABLE pages ADD COLUMN orig_created_at TEXT NOT NULL DEFAULT '';
ALTER TABLE pages ADD COLUMN canonical_docs_url TEXT NOT NULL DEFAULT '';

ALTER TABLE revisions ADD COLUMN agent_harness TEXT NOT NULL DEFAULT '';
ALTER TABLE revisions ADD COLUMN agent_model TEXT NOT NULL DEFAULT '';

ALTER TABLE pending_edits ADD COLUMN agent_harness TEXT NOT NULL DEFAULT '';
ALTER TABLE pending_edits ADD COLUMN agent_model TEXT NOT NULL DEFAULT '';
ALTER TABLE pending_edits ADD COLUMN metadata_json TEXT NOT NULL DEFAULT '{}';

INSERT OR IGNORE INTO wiki_settings (key, value) VALUES ('default_content_model', 'wikitext');
