import fetch from "./fetch.js";
import jsdom from "jsdom";
const { JSDOM } = jsdom;
import fs from "fs";
import path from "path";

import { fileURLToPath } from "url";
// const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 得到当前日期
 * @returns 当前日期, 格式如: 20220929
 */
const getDate = () => {
  const now = new Date();
  // 使用 en-CA 格式，它的日期格式刚好是 YYYY-MM-DD
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  // 把 2026-12-11 替换成 20261211
  return formatter.format(now).replaceAll("-", "");
};
// 当前日期
const DATE = getDate();
// /news 目录
const NEWS_PATH = path.join(__dirname, "news");
// /news/yyyy/yyyyMMdd.md 文件
const NEWS_MD_PATH = path.join(NEWS_PATH, DATE.slice(0, 4), DATE + ".md");
// /news/catalogue.json 文件
const CATALOGUE_JSON_PATH = path.join(NEWS_PATH, "catalogue.json");
// 打印调试信息
console.log("DATE:", DATE);
console.log("NEWS_PATH:", NEWS_PATH);
console.log("CATALOGUE_JSON_PATH:", CATALOGUE_JSON_PATH);

/**
 * 读取文件
 * @param {String} path 需读取文件的路径
 * @returns {String} (Primise) 文件内容
 */
const readFile = (path) => {
  return new Promise((resolve, reject) => {
    fs.readFile(path, {}, (err, data) => {
      if (err) reject(err);
      resolve(data);
    });
  });
};

/**
 * 写入文件 (覆写)
 * @param {String} path 需写入文件的路径
 * @param {String} data 需写入的数据
 * @returns {*} (Primise)
 */
const writeFile = (path, data) => {
  return new Promise((resolve, reject) => {
    fs.writeFile(path, data, (err) => {
      if (err) reject(err);
      resolve(true);
    });
  });
};

/**
 * 获取新闻列表
 * @param {String|Number} date 当前日期
 * @returns {Object} abstract为简介的链接, news为新闻链接数组
 */
const getNewsList = async (date) => {
  const HTML = await fetch(`http://tv.cctv.com/lm/xwlb/day/${date}.shtml`);
  const fullHTML = `<!DOCTYPE html><html><head></head><body>${HTML}</body></html>`;
  const dom = new JSDOM(fullHTML);
  const nodes = dom.window.document.querySelectorAll("a");
  var links = [];
  nodes.forEach((node) => {
    // 从dom节点获得href中的链接
    let link = node.href;
    // 如果已经有了就不再添加 (去重)
    if (!links.includes(link)) links.push(link);
  });
  const abstract = links.shift();
  console.log("成功获取新闻列表");
  return {
    abstract,
    news: links,
  };
};

/**
 * 获取新闻摘要 (简介)
 * @param {String} link 简介的链接
 * @returns {String} 简介内容
 */
const getAbstract = async (link) => {
  const HTML = await fetch(link);
  const dom = new JSDOM(HTML);

  const doc = dom.window.document;
  console.log("新闻链接: ", link);

  const abstractEl = doc.querySelector("#page_body > div.allcontent > div.video18847 > div.playingCon > div.nrjianjie_shadow > div > ul > li:nth-child(1) > p");

  if (!abstractEl) {
    console.error("未找到简介元素，选择器可能已失效");
    // 可选：打印相关区域的内容，帮助定位
    const shadowDiv = doc.querySelector(".nrjianjie_shadow");
    console.log(
      "nrjianjie_shadow 内容:",
      shadowDiv ? shadowDiv.innerHTML.substring(0, 500) : "未找到",
    );
    return ""; // 返回空字符串，避免后续报错
  }

  const abstract = abstractEl.innerHTML
    .replace("：", "：\n\n")                 // 将第一个 : 替换为 /n
    .replace(/(（\d+）|\(\d+\))/g, "\n\n$1") // 匹配 （数字），并在它们前面加上双换行
    .replaceAll("；", "；\n")                // 处理 ；，在后面添加 \n
    .replaceAll("。", "。\n")                // 处理 。，在后面添加 \n
    .replace(/\n{3,}/g, "\n\n")              // 处理多余空行，防止连续多个换行出现
    .trim();
  console.log("成功获取新闻简介");
  return abstract;
};

/**
 * 获取新闻本体
 * @param {Array} links 链接数组
 * @returns {Object} title为新闻标题, content为新闻内容
 */
const getNews = async (links) => {
  const linksLength = links.length;
  console.log("共", linksLength, "则新闻, 开始获取");
  // 所有新闻
  var news = [];
  for (let i = 0; i < linksLength; i++) {
    const url = links[i];
    const html = await fetch(url);
    const dom = new JSDOM(html);
    const title = dom.window.document
      .querySelector(
        "#page_body > div.allcontent > div.video18847 > div.playingVideo > div.tit",
      )
      ?.innerHTML?.replace("[视频]", "");
    const content =
      dom.window.document.querySelector("#content_area")?.innerHTML;
    news.push({ title, content });
    console.count("获取的新闻则数");
  }
  console.log("成功获取所有新闻");
  return news;
};

/**
 * 将数据处理为md格式
 * @param {Object} object date为获取的时间, abstract为新闻简介, news为新闻数组, links为新闻链接
 * @returns {String} 处理成功后的md文本
 */
const newsToMarkdown = ({ date, abstract, news, links }) => {
  // 将数据处理为md文档
  let mdNews = "";
  const newsLength = news.length;
  for (let i = 0; i < newsLength; i++) {
    const { title, content } = news[i];
    const link = links[i];
    mdNews += `### ${title}\n\n${content}\n\n[查看原文](${link})\n\n`;
  }
  return `# 《新闻联播》 (${date})\n\n## 新闻摘要\n\n${abstract}\n\n## 详细新闻\n\n${mdNews}\n\n---\n\n(更新时间戳: ${new Date().getTime()})\n\n`;
};

const saveTextToFile = async (savePath, text) => {
  // 输出到文件
  await fs.promises.mkdir(path.dirname(savePath), { recursive: true });
  await writeFile(savePath, text);
};

const updateCatalogue = async ({ catalogueJsonPath, date, abstract }) => {
  const data = await readFile(catalogueJsonPath);
  const catalogueJson = JSON.parse(data.toString() || "[]");
  const updatedCatalogue = [
    { date, abstract },
    ...catalogueJson.filter((entry) => entry.date !== date),
  ];
  await writeFile(catalogueJsonPath, JSON.stringify(updatedCatalogue));
  console.log("更新 catalogue.json 完成");
};

//
console.log("程序启动，当前日期: " + DATE);
const newsList = await getNewsList(DATE);

// const newsList = await getNewsList("20261211");
console.log(newsList);
const abstract = await getAbstract(newsList.abstract);
const news = await getNews(newsList.news);
const md = newsToMarkdown({
  date: DATE,
  abstract,
  news,
  links: newsList.news,
});
await saveTextToFile(NEWS_MD_PATH, md);
await updateCatalogue({
  catalogueJsonPath: CATALOGUE_JSON_PATH,
  date: DATE,
  abstract: abstract,
});
console.log("全部成功, 程序结束");
