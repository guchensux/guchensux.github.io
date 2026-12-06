#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SCAN_DIRS = ['tools', 'games'];
const OUTPUT = path.join(ROOT, 'projects.json');

// 解析单个 index.html 中的 meta（收集每个 meta 的所有属性）
function parseMeta(html) {
  const result = {};

  const metaRegex = /<meta\s+([^>]*?)\/?>/gi;
  let m;
  while ((m = metaRegex.exec(html)) !== null) {
    const attrsStr = m[1];
    const attrs = {};
    // 逐个提取属性 key="value" 或 key='value' 或 key=value
    const attrRegex = /([\w:-]+)\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)/g;
    let a;
    while ((a = attrRegex.exec(attrsStr)) !== null) {
      let val = a[2];
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      attrs[a[1].toLowerCase()] = val;
    }
    if (attrs.name) {
      result[attrs.name.trim()] = attrs;
    }
  }

  // 取 <title> 作为 application-name 缺失时的兜底
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    result['__title'] = { content: titleMatch[1].trim() };
  }

  return result;
}

// 读取某个 meta 字段的文本值：优先 content，其次 href
function metaText(meta, name) {
  const entry = meta[name];
  if (!entry) return '';
  if (entry.content !== undefined) return entry.content;
  if (entry.href !== undefined) return entry.href;
  return '';
}

// 图标路径规范化：返回站点绝对路径或原样保留的特殊形式
function resolveIconPath(value, itemPath) {
  const v = (value || '').trim();
  if (!v) return '';
  // data URI
  if (/^data:/i.test(v)) return v;
  // 协议或协议相对
  if (/^(https?:)?\/\//i.test(v)) return v;
  // 已是站点绝对路径
  if (v.startsWith('/')) return v;
  // 其他相对路径：相对于该工具目录解析成仓库根相对路径，再加前导 /
  const joined = path.posix.join(itemPath, v);
  return '/' + joined;
}

// 递归查找目录下所有 index.html
function findIndexFiles(dir, baseRel) {
  const results = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    const rel = baseRel ? `${baseRel}/${entry.name}` : entry.name;
    const indexFile = path.join(full, 'index.html');

    if (fs.existsSync(indexFile)) {
      results.push({ dir: full, indexFile, rel });
    }
    results.push(...findIndexFiles(full, rel));
  }
  return results;
}

function main() {
  const items = [];

  for (const top of SCAN_DIRS) {
    const topDir = path.join(ROOT, top);
    if (!fs.existsSync(topDir)) {
      console.warn(`[skip] 目录不存在: ${top}`);
      continue;
    }

    const topIndex = path.join(topDir, 'index.html');
    const candidates = [];
    if (fs.existsSync(topIndex)) {
      candidates.push({ dir: topDir, indexFile: topIndex, rel: top });
    }
    candidates.push(...findIndexFiles(topDir, top));

    for (const c of candidates) {
      const html = fs.readFileSync(c.indexFile, 'utf8');
      const meta = parseMeta(html);

      const type = metaText(meta, 'project:type').trim();
      const isIndexPage = type === 'index';

      const rawName =
        metaText(meta, 'application-name') ||
        (meta['__title'] ? meta['__title'].content : '') ||
        path.basename(c.dir);

      // application-name 兜底时去掉可能的站点后缀
      const name = metaText(meta, 'application-name')
        ? rawName.trim()
        : rawName.replace(/\s*[-|–—].*$/, '').trim();

      const description = metaText(meta, 'description');
      const icon = resolveIconPath(metaText(meta, 'project:icon'), c.rel);

      const item = {
        path: c.rel,
        url: `${c.rel}/`,
        name,
        description,
        icon,
        type: isIndexPage ? 'index' : 'tool',
        topCategory: top,
      };

      if (type && !isIndexPage) item.rawType = type;

      items.push(item);
    }
  }

  items.sort((a, b) =>
    a.topCategory === b.topCategory
      ? a.path.localeCompare(b.path)
      : a.topCategory.localeCompare(b.topCategory)
  );

  const output = {
    generatedAt: new Date().toISOString(),
    items,
  };

  fs.writeFileSync(OUTPUT, JSON.stringify(output, null, 2), 'utf8');
  console.log(`[ok] 已生成 ${OUTPUT}，共 ${items.length} 条`);
}

main();
