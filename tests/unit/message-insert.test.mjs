import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";

const migrations = new URL("../../src-tauri/migrations/", import.meta.url);
function fixture() {
  const db = new DatabaseSync(":memory:");
  for (const name of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) {
    if (name.startsWith("012_")) continue;
    db.exec(readFileSync(new URL(name, migrations), "utf8"));
  }
  db.exec("INSERT INTO chats (id, created_at, updated_at) VALUES ('chat',1,1), ('other',1,1)");
  const insert = db.prepare("INSERT INTO messages (id,chat_id,role,content,created_at,reply_to,active) VALUES (?,?,?, 'text', 1,?,?)");
  insert.run("question","chat","user",null,1);
  insert.run("first","chat","assistant","question",1);
  insert.run("other-answer","other","assistant","question",1);
  db.exec(readFileSync(new URL("012_message_insert.sql", migrations), "utf8"));
  return { db, insert };
}
const versions = (db) => db.prepare("SELECT id,active FROM messages WHERE chat_id='chat' AND role='assistant' ORDER BY rowid").all().map(({id,active}) => [id,active]);

test("migration preserves existing messages; a new answer atomically selects itself and updates recency", () => {
  const { db, insert } = fixture();
  try {
    assert.deepEqual(versions(db), [["first",1]]);
    assert.equal(db.prepare("SELECT updated_at FROM chats WHERE id='chat'").get().updated_at, 1);
    insert.run("second","chat","assistant","question",1);
    assert.deepEqual(versions(db), [["first",0],["second",1]]);
    assert.ok(db.prepare("SELECT updated_at FROM chats WHERE id='chat'").get().updated_at > 1);
    assert.equal(db.prepare("SELECT active FROM messages WHERE id='other-answer'").get().active, 1);
  } finally { db.close(); }
});

test("failed insert leaves previous active version and chat recency intact", () => {
  const { db, insert } = fixture();
  try {
    assert.throws(() => insert.run("first","chat","assistant","question",1));
    assert.deepEqual(versions(db), [["first",1]]);
    assert.equal(db.prepare("SELECT updated_at FROM chats WHERE id='chat'").get().updated_at, 1);
  } finally { db.close(); }
});

test("inserting an inactive or unlinked historical answer does not deactivate selected versions", () => {
  const { db, insert } = fixture();
  try {
    insert.run("inactive","chat","assistant","question",0);
    insert.run("legacy","chat","assistant",null,1);
    assert.deepEqual(versions(db), [["first",1],["inactive",0],["legacy",1]]);
  } finally { db.close(); }
});
