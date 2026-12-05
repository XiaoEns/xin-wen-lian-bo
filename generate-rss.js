import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';

// ==================== 配置区 ====================
const NEWS_DIR = './news';                // Markdown 文字稿目录
const OUTPUT_FILE = './feed.xml';         // 生成的 RSS 文件
const SITE_TITLE = '新闻联播文字稿';        // RSS 频道标题
const SITE_LINK = 'https://github.com/XiaoEns/xin-wen-lian-bo'; // 频道链接（可改成你的仓库）
const SITE_DESC = '每日新闻联播文字稿全文'; // 频道描述
const MAX_ITEMS = 10;                     // 保留最近 N 天的条目
// ==============================================

/**
 * 扫描 news 目录，返回按日期降序排列的 { date, filePath } 列表。
 * 兼容两种结构：
 *   1. news/20261205/xxx.md  （日期目录）
 *   2. news/20261205.md      （扁平文件）
 */
function collectNewsFiles() {
  if (!fs.existsSync(NEWS_DIR)) {
    console.error(`目录不存在: ${NEWS_DIR}`);
    return [];
  }

  const entries = fs.readdirSync(NEWS_DIR, { withFileTypes: true });
  const result = [];

  for (const entry of entries) {
    const fullPath = path.join(NEWS_DIR, entry.name);
    const dateMatch = entry.name.match(/^(\d{8})/); // 匹配 YYYYMMDD
    if (!dateMatch) continue;
    const dateStr = dateMatch[1];

    if (entry.isDirectory()) {
      // 在日期目录下查找 .md 文件（取第一个）
      const subFiles = fs.readdirSync(fullPath).filter(f => f.endsWith('.md'));
      if (subFiles.length === 0) continue;
      result.push({
        date: dateStr,
        filePath: path.join(fullPath, subFiles[0]),
      });
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      // 直接是 news/20261205.md
      result.push({ date: dateStr, filePath: fullPath });
    }
  }

  // 按日期降序（最新的在前）
  result.sort((a, b) => b.date.localeCompare(a.date));
  return result.slice(0, MAX_ITEMS);
}

/**
 * 将 YYYYMMDD 转为 RFC 822 格式的日期（RSS 要求）。
 * 例如 "20261205" -> "Sat, 05 Dec 2026 00:00:00 GMT"
 */
function toRfc822(dateStr) {
  const y = dateStr.slice(0, 4);
  const m = dateStr.slice(4, 6);
  const d = dateStr.slice(6, 8);
  const dt = new Date(Date.UTC(+y, +m - 1, +d, 0, 0, 0));
  return dt.toUTCString();
}

/**
 * 对 XML 文本节点做基本转义（用于 title/link 等非 CDATA 区域）。
 */
function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * 安全地包裹 CDATA，防止内容中的 `]]>` 提前闭合 CDATA。
 */
function safeCdata(html) {
  return `<![CDATA[${String(html).replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
}

/**
 * 从 Markdown 原文中提取标题。
 * 优先取第一个 # 一级标题；如果没有，则生成一个默认标题。
 */
function extractTitle(markdown, dateStr) {
  const match = markdown.match(/^#\s+(.+)$/m);
  if (match && match[1].trim()) {
    return match[1].trim();
  }
  // 默认标题：新闻联播 2026-12-05
  const y = dateStr.slice(0, 4);
  const m = dateStr.slice(4, 6);
  const d = dateStr.slice(6, 8);
  return `新闻联播 ${y}-${m}-${d}`;
}

/**
 * 构建单个 <item> 的 XML 字符串。
 */
function buildItemXml(dateStr, markdown) {
  const title = extractTitle(markdown, dateStr);
  const htmlContent = marked.parse(markdown); // Markdown -> HTML
  const pubDate = toRfc822(dateStr);

  // 条目的链接：指向仓库中该日期的目录或文件（用户可自行调整）
  const itemLink = `https://github.com/XiaoEns/xin-wen-lian-bo/tree/master/news/${dateStr}`;

  // description 放一个简单摘要，提升兼容性；全文放在 content:encoded
  const summary = htmlContent.replace(/<[^>]+>/g, '').slice(0, 200) + '…';

  return `    <item>
      <title>${escapeXml(title)}</title>
      <link>${escapeXml(itemLink)}</link>
      <guid isPermaLink="false">xinwenlianbo-${dateStr}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${escapeXml(summary)}</description>
      <content:encoded>${safeCdata(htmlContent)}</content:encoded>
    </item>`;
}

/**
 * 主函数：生成 feed.xml
 */
function main() {
  const files = collectNewsFiles();
  if (files.length === 0) {
    console.warn('没有找到任何新闻稿文件，未生成 feed.xml');
    return;
  }

  console.log(`找到 ${files.length} 天的新闻稿，开始生成 RSS ...`);

  const itemsXml = [];
  for (const { date, filePath } of files) {
    const markdown = fs.readFileSync(filePath, 'utf-8');
    if (!markdown.trim()) {
      console.warn(`跳过空文件: ${filePath}`);
      continue;
    }
    itemsXml.push(buildItemXml(date, markdown));
    console.log(`  已处理 ${date}`);
  }

  // 组装完整 RSS 2.0 XML
  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${escapeXml(SITE_TITLE)}</title>
    <link>${escapeXml(SITE_LINK)}</link>
    <description>${escapeXml(SITE_DESC)}</description>
    <language>zh-CN</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${itemsXml.join('\n')}
  </channel>
</rss>`;

  fs.writeFileSync(OUTPUT_FILE, rssXml, 'utf-8');
  console.log(`\n✅ 已生成 ${OUTPUT_FILE}，共 ${itemsXml.length} 条。`);
}

main();