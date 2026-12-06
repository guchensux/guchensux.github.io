#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SCAN_DIRS = ['tools', 'games'];
const OUTPUT = path.join(ROOT, 'projects.json');

// 解析单个 index.html 中的 meta 与 title
function parseMeta(html) {
  const result = {};

  // 匹配 <meta ...>，兼容 name/content 属性顺序任意
  const metaRegex = /<meta\s+([^>]*?)\/?>/gi;
  let m;
  while ((m = metaRegex.exec(html)) !== null) {
    const attrs = m[1];
    const nameMatch = attrs.match(/\bname\s*=\s*["']([^"']+)["']/i);
    const contentMatch = attrs.match(/\bcontent\s*=\s*["']([^"']*)["']/i);
    if (nameMatch && contentMatch) {
      result[nameMatch[1].trim()] = contentMatch[1];
    }
  }

  // 额外取 <title>，作为 application-name 缺失时的兜底
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    result['__title'] = titleMatch[1].trim();
  }

  // 取 rel="icon" 的 href，作为 project:icon 缺失时的兜底
  const iconRegex = /<link\s+([^>]*?)\/?>/gi;
  let l;
  while ((l = iconRegex.exec(html)) !== null) {
    const attrs = l[1];
    const relMatch = attrs.match(/\brel\s*=\s*["']([^"']+)["']/i);
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']*)["']/i);
    if (relMatch && hrefMatch && /\bicon\b/i.test(relMatch[1])) {
      result['__icon'] = hrefMatch[1];
      break;
    }
  }

  return result;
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
    // 继续递归，支持细分目录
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

    // 顶层目录页本身（tools/index.html、games/index.html）
    const topIndex = path.join(topDir, 'index.html');
    const candidates = [];
    if (fs.existsSync(topIndex)) {
      candidates.push({ dir: topDir, indexFile: topIndex, rel: top });
    }
    candidates.push(...findIndexFiles(topDir, top));

    for (const c of candidates) {
      const html = fs.readFileSync(c.indexFile, 'utf8');
      const meta = parseMeta(html);
      const type = (meta['project:type'] || '').trim();

      // 目录页不是工具卡片，但记录下来供前端分组/返回链接使用
      const isIndexPage = type === 'index';

      const name =
        meta['application-name'] ||
        (meta['__title'] ? meta['__title'].replace(/\s*[-|–—].*$/, '').trim() : '') ||
        path.basename(c.dir);

      const item = {
        // 完整相对路径作为主键，保证细分目录同名不冲突
        path: c.rel,
        // 指向实际页面
        url: `${c.rel}/`,
        name,
        description: meta['description'] || '',
        icon: meta['project:icon'] || meta['__icon'] || '',
        type: isIndexPage ? 'index' : 'tool',
        topCategory: top,
      };

      // 可选：保留原始 type 值，方便以后扩展 game 等
      if (type && !isIndexPage) item.rawType = type;

      items.push(item);
    }
  }

  // 按 topCategory + path 排序，输出稳定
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
