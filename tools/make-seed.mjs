// יוצר את supabase/seed.sql מתוך src/templates.js. הרצה: node tools/make-seed.mjs
import { writeFile, mkdir } from 'node:fs/promises';
import { buildTemplateSeed } from '../src/templates.js';

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const rows = buildTemplateSeed();
const sql = [
  '-- נוצר אוטומטית מ-src/templates.js. לא לערוך ידנית.',
  'delete from public.doc_templates;',
  'insert into public.doc_templates (deal_type, bank, position, title, optional) values',
  rows.map((r) => `  (${q(r.deal_type)}, ${q(r.bank)}, ${r.position}, ${q(r.title)}, ${r.optional})`).join(',\n') + ';',
  '',
].join('\n');
await mkdir(new URL('../supabase/', import.meta.url), { recursive: true });
await writeFile(new URL('../supabase/seed.sql', import.meta.url), sql, 'utf8');
console.log(`נכתבו ${rows.length} שורות ל-supabase/seed.sql`);
