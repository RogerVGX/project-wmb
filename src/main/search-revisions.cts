import type { DatabaseSync } from 'node:sqlite';

// Revisions live in the same transaction as the edits, including edits made outside
// the importer. They are independent of activity, preferences and SQLite rowid reuse.
export function installSearchRevisions(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS search_revisions (
      sermon_id TEXT NOT NULL, language TEXT NOT NULL, revision TEXT NOT NULL,
      PRIMARY KEY(sermon_id, language),
      FOREIGN KEY(sermon_id,language) REFERENCES translations(sermon_id,language)
        ON DELETE CASCADE ON UPDATE CASCADE
    ) WITHOUT ROWID;
    INSERT OR IGNORE INTO search_revisions
      SELECT sermon_id,language,hex(randomblob(16)) FROM translations;
    CREATE TRIGGER IF NOT EXISTS search_translation_ai AFTER INSERT ON translations BEGIN
      INSERT OR REPLACE INTO search_revisions VALUES(new.sermon_id,new.language,hex(randomblob(16)));
    END;
    CREATE TRIGGER IF NOT EXISTS search_text_ai AFTER INSERT ON paragraphs BEGIN
      UPDATE search_revisions SET revision=hex(randomblob(16))
        WHERE sermon_id=new.sermon_id AND language=new.language;
    END;
    CREATE TRIGGER IF NOT EXISTS search_text_ad AFTER DELETE ON paragraphs BEGIN
      UPDATE search_revisions SET revision=hex(randomblob(16))
        WHERE sermon_id=old.sermon_id AND language=old.language;
    END;
    CREATE TRIGGER IF NOT EXISTS search_text_au AFTER UPDATE ON paragraphs BEGIN
      UPDATE search_revisions SET revision=hex(randomblob(16))
        WHERE (sermon_id=new.sermon_id AND language=new.language)
           OR (sermon_id=old.sermon_id AND language=old.language);
    END;
  `);
}
