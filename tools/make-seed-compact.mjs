// גרסה קצרה של seed.sql (כותרות פעם אחת + אינדקסים), ובדיקת התאמה (md5) מול השרת.
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { buildTemplateSeed } from '../src/templates.js';
const rows = buildTemplateSeed();
const titles = [...new Set(rows.map((r) => r.title))];
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const groups = new Map();
for (const r of rows) {
  const k = `${r.deal_type}|${r.bank}`;
  if (!groups.has(k)) groups.set(k, { t: r.deal_type, b: r.bank, l: [] });
  groups.get(k).l.push([titles.indexOf(r.title), r.optional ? 1 : 0]);
}
const values = [...groups.values()].map((g) => `(${q(g.t)},${q(g.b)},${q(JSON.stringify(g.l))}::jsonb)`).join(',\n');
const sql = `delete from public.doc_templates;
with t(titles) as (select ${q(JSON.stringify(titles))}::jsonb),
l(deal_type, bank, rows) as (values
${values})
insert into public.doc_templates (deal_type, bank, position, title, optional)
select l.deal_type, l.bank, r.ord::int, t.titles ->> ((r.v ->> 0)::int), (r.v ->> 1) = '1'
from l cross join t cross join lateral jsonb_array_elements(l.rows) with ordinality as r(v, ord);
`;
await writeFile(new URL('../supabase/seed.compact.sql', import.meta.url), sql, 'utf8');
const canon = rows.map((r) => `${r.deal_type}|${r.bank}|${r.position}|${r.title}|${r.optional}`).sort().join('\n');
console.log('rows', rows.length, 'md5', createHash('md5').update(canon).digest('hex'), 'bytes', Buffer.byteLength(sql));
