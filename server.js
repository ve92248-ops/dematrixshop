// DematrixShop — сервер заявок и чата поддержки
// Запуск: node server.js   (Node 16+, без зависимостей)
// Сайт и API раздаются с одного адреса, данные лежат в data.json

const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const PORT = process.env.PORT || 3000;
const ROOT = fs.existsSync(path.join(__dirname, "public", "index.html")) ? path.join(__dirname, "public") : __dirname;
const DATA_DIR = process.env.DATA_DIR || (fs.existsSync("/data") ? "/data" : __dirname);
try{ if(!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, {recursive: true}); }catch(e){}
const DATA_FILE = path.join(DATA_DIR, "data.json");
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Dematrix2026";

let db = { orders: [], chats: {}, seq: 1, tg: { token: process.env.TG_TOKEN || "", chat: process.env.TG_CHAT || "", supChat: process.env.TG_SUP_CHAT || "" } };

function loadDb(){
  try{
    if(fs.existsSync(DATA_FILE)){ var _raw = fs.readFileSync(DATA_FILE, "utf8").replace(/^\uFEFF/, "").trim(); if(_raw) db = JSON.parse(_raw); }
  }catch(e){ console.error("db read error", e.message); }
  if(!Array.isArray(db.orders)) db.orders = [];
  if(!db.reviews || typeof db.reviews !== "object" || Array.isArray(db.reviews)) db.reviews = {};
  if(!db.chats || typeof db.chats !== "object") db.chats = {};
  if(!db.roles || typeof db.roles !== "object" || Array.isArray(db.roles)) db.roles = {};
  if(!db.profiles || typeof db.profiles !== "object" || Array.isArray(db.profiles)) db.profiles = {};
  if(!db.rolesSeeded){
    if(!db.roles["981427"]) db.roles["981427"] = {role: "helper", since: Date.now(), email: "drugp928@gmail.com", name: "Dertosert"};
    db.rolesSeeded = true;
    try{ fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), "utf8"); }catch(e){}
  }
  if(!db.maint || typeof db.maint !== "object"){
    db.maint = {on: false, title: "Идут технические работы", text: "Мы обновляем магазин. Загляните чуть позже — всё вернётся в ближайшее время.", until: null, updated: 0};
  }
  if(!db.gameMaint || typeof db.gameMaint !== "object" || Array.isArray(db.gameMaint)) db.gameMaint = {};
  if(!db.payBlocks || typeof db.payBlocks !== "object" || Array.isArray(db.payBlocks)) db.payBlocks = {};
  if(!db.adminBadge || typeof db.adminBadge !== "string") db.adminBadge = "original";
  if(!db.helperBadge || typeof db.helperBadge !== "string") db.helperBadge = "original";
  if(!db.seq) db.seq = db.orders.length + 1;
  if(!db.tg || typeof db.tg !== "object") db.tg = { token: "", chat: "", supChat: "" };
  // переменные окружения Render приоритетнее файла
  if(process.env.TG_TOKEN) db.tg.token = process.env.TG_TOKEN;
  if(process.env.TG_CHAT) db.tg.chat = process.env.TG_CHAT;
  if(process.env.TG_SUP_CHAT) db.tg.supChat = process.env.TG_SUP_CHAT;
}
let ghSha = null;
async function loadDbRemote(){
  const r = await ghLoad();
  if(r && r.data){
    ghSha = r.sha;
    if(Array.isArray(r.data.orders)) db.orders = r.data.orders;
    if(r.data.chats && typeof r.data.chats === "object") db.chats = r.data.chats;
    if(r.data.reviews && typeof r.data.reviews === "object" && !Array.isArray(r.data.reviews)) db.reviews = r.data.reviews;
    if(r.data.reviewsClearedAt) db.reviewsClearedAt = Number(r.data.reviewsClearedAt) || 0;
    if(r.data.roles && typeof r.data.roles === "object" && !Array.isArray(r.data.roles)) db.roles = r.data.roles;
    if(r.data.profiles && typeof r.data.profiles === "object" && !Array.isArray(r.data.profiles)) db.profiles = r.data.profiles;
    if(r.data.rolesSeeded) db.rolesSeeded = true;
    if(r.data.maint && typeof r.data.maint === "object") db.maint = r.data.maint;
    if(r.data.gameMaint && typeof r.data.gameMaint === "object" && !Array.isArray(r.data.gameMaint)) db.gameMaint = r.data.gameMaint;
    if(r.data.payBlocks && typeof r.data.payBlocks === "object" && !Array.isArray(r.data.payBlocks)) db.payBlocks = r.data.payBlocks;
    if(r.data.adminBadge && typeof r.data.adminBadge === "string") db.adminBadge = r.data.adminBadge;
    if(r.data.helperBadge && typeof r.data.helperBadge === "string") db.helperBadge = r.data.helperBadge;
    if(r.data.seq) db.seq = r.data.seq;
    if(Array.isArray(r.data.orders)) db.seq = Math.max(db.seq, r.data.orders.length + 1);
    if(process.env.TG_TOKEN) db.tg.token = process.env.TG_TOKEN;
    if(process.env.TG_CHAT) db.tg.chat = process.env.TG_CHAT;
    if(process.env.TG_SUP_CHAT) db.tg.supChat = process.env.TG_SUP_CHAT;
    console.log("gh: загружено заказов " + db.orders.length);
  }
}
const GH_TOKEN = process.env.GH_TOKEN || "";
const GH_REPO = process.env.GH_REPO || "ve92248-ops/dematrixshop";
const GH_PATH = "data.json";
function ghHeaders(){ return {"User-Agent": "dematrixshop", "Authorization": "token " + GH_TOKEN, "Accept": "application/vnd.github+json", "Content-Type": "application/json"}; }
async function ghLoad(){
  if(!GH_TOKEN) return null;
  try{
    const r = await fetch("https://api.github.com/repos/" + GH_REPO + "/contents/" + GH_PATH, {headers: ghHeaders()});
    if(!r.ok) return null;
    const j = await r.json();
    const txt = Buffer.from(String(j.content || "").replace(/\s/g, ""), "base64").toString("utf8");
    return {data: JSON.parse(txt), sha: j.sha};
  }catch(e){ console.error("ghLoad", e.message); return null; }
}
let ghBusy = false;
async function ghSave(){
  if(!GH_TOKEN) return;
  if(ghBusy) return;
  ghBusy = true;
  try{
    const body = {message: "data.json update", content: Buffer.from(JSON.stringify(db, null, 2), "utf8").toString("base64"), branch: "main"};
    if(ghSha) body.sha = ghSha;
    const r = await fetch("https://api.github.com/repos/" + GH_REPO + "/contents/" + GH_PATH, {method: "PUT", headers: ghHeaders(), body: JSON.stringify(body)});
    const j = await r.json();
    if(j && j.content && j.content.sha) ghSha = j.content.sha; else console.error("ghSave", j && j.message);
  }catch(e){ console.error("ghSave", e.message); }
  ghBusy = false;
  if(ghPending){ ghPending = false; setTimeout(() => ghSave(), 50); }
}

let ghPending = false;
function saveDb(){
  try{ fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), "utf8"); }
  catch(e){ console.error("db write error", e.message); }
  if(ghBusy){ ghPending = true; return; }
  ghSave().then(() => { if(ghPending){ ghPending = false; ghSave(); } });
}
loadDb();

const ALLOWED = (process.env.ALLOWED_ORIGIN || "*").split(",").map(s => s.trim()).filter(Boolean);

function setCors(req, res){
  const origin = req.headers.origin || "";
  const allow = ALLOWED.indexOf("*") > -1 ? "*" : (ALLOWED.indexOf(origin) > -1 ? origin : ALLOWED[0] || "");
  if(allow){
    res.setHeader("Access-Control-Allow-Origin", allow);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-pass, x-admin-uid");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function tgApi(method, payload){
  return fetch("https://api.telegram.org/bot" + db.tg.token + "/" + method, {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload || {})
  }).then(r => r.json()).catch(e => ({ok: false, description: String(e.message || e)}));
}
function tgSendToChat(chatId, text, replyMarkup){
  const payload = {chat_id: String(chatId), text: text, parse_mode: "HTML", disable_web_page_preview: true};
  if(replyMarkup) payload.reply_markup = replyMarkup;
  return fetch("https://api.telegram.org/bot" + db.tg.token + "/sendMessage", {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)
  }).then(r => r.json()).then(j => ({
    ok: !!(j && j.ok),
    message_id: j && j.result && j.result.message_id,
    description: (j && j.description) || ""
  })).catch(e => ({ok: false, description: String(e.message || e)}));
}
async function tgNotifyNewOrder(order){
  if(!db.tg || !db.tg.token || !db.tg.chat) return {ok:false, description:"not configured"};
  const text = "🆕 <b>НОВЫЙ ЗАКАЗ</b>\n\n" + tgOrderCard(order);
  let kb = null;
  try{ kb = tgOrderCardKeyboard(order); }catch(e){}
  return await tgSendToChat(db.tg.chat, text, kb);
}
function supportStaffSender(uid, fallbackName, fallbackRole){
  uid = String(uid || "").replace(/\D/g, "");
  const roles = (db.roles && typeof db.roles === "object" && !Array.isArray(db.roles)) ? db.roles : {};
  if(!uid) uid = "955724";
  const rec = roles[uid] || null;
  const recRole = rec && rec.role === "helper" ? "helper" : (rec && rec.role === "admin" ? "admin" : "");
  const role = recRole || (fallbackRole === "helper" ? "helper" : "admin");
  const name = (rec && rec.name) || (uid === "955724" ? "Dematrix" : (fallbackName || "Поддержка"));
  return {uid: uid, name: String(name).slice(0, 60), role: role};
}
function tgStaffSender(from){
  const roles = (db.roles && typeof db.roles === "object" && !Array.isArray(db.roles)) ? db.roles : {};
  let uid = "";
  if(from && from.id){
    for(const k of Object.keys(roles)){
      const rec = roles[k] || {};
      if(String(rec.tgChatId || "").trim() === String(from.id) && (rec.role === "admin" || rec.role === "helper")){ uid = k; break; }
    }
  }
  if(uid) return supportStaffSender(uid, "", "admin");
  return supportStaffSender("955724", "Dematrix", "admin");
}
function helperTgChatIds(){
  const out = [];
  const seen = new Set();
  const roles = db.roles && typeof db.roles === "object" ? db.roles : {};
  Object.keys(roles).forEach(uid => {
    const r = roles[uid] || {};
    if(r.role !== "helper") return;
    const cid = String(r.tgChatId || "").trim();
    if(!/^-?\d{5,20}$/.test(cid) || seen.has(cid)) return;
    seen.add(cid);
    out.push(cid);
  });
  return out;
}
let tgLastUpdate = db.tgLastUpdate || 0;
let tgNotifyKey = "";
let tgActiveKey = "";
function tgSaveOffset(){ db.tgLastUpdate = tgLastUpdate; saveDb(); }

let tgPollBusy = null;
function tgPollOnce(){
  if(tgPollBusy) return tgPollBusy;
  tgPollBusy = tgPoll().finally(() => { tgPollBusy = null; });
  return tgPollBusy;
}
async function tgPoll(){
  if(!db.tg.token) return;
  db.tgBeat = Date.now();
  let r;
  try{
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 8000);
    r = await fetch("https://api.telegram.org/bot" + db.tg.token + "/getUpdates?offset=" + (tgLastUpdate + 1) + "&timeout=0&limit=20&allowed_updates=%5B%22callback_query%22%2C%22message%22%5D", {signal: controller.signal}).finally(() => clearTimeout(t));
  }catch(e){ return; }
  let j;
  try{ j = await r.json(); }catch(e){ return; }
  if(!j || !j.ok || !Array.isArray(j.result)){ db.tgDiag = {callErr: String((j && (j.description||j.error_code)) || "нет ответа").slice(0,80), at: Date.now()}; return; }
  let changed = false;
  for(const up of j.result){
    if(up.update_id > tgLastUpdate) tgLastUpdate = up.update_id;

    /* --- команды в чате --- */
    const msg = up.message;
    if(msg) db.tgDiag = {text: String(msg.text||"").slice(0,50), reply: !!(msg.reply_to_message && msg.reply_to_message.text), chatId: msg.chat && msg.chat.id, at: Date.now()};
    if(msg && msg.text){
      let isCmd = false;
      try{ isCmd = (await handleTgCommand(msg)) || false; }catch(e){}
      if(isCmd){ changed = true; continue; }
      {
        let who = "";
        if(msg.reply_to_message && msg.reply_to_message.text){
          const src = String(msg.reply_to_message.text).replace(/<[^>]*>/g, "");
          const mm = src.match(/От:\s*([^\n]+)/);
          if(mm) who = mm[1].trim();
        }
        let key = null;
        if(tgNotifyKey && db.chats[tgNotifyKey]) key = tgNotifyKey;
        if(!key && tgActiveKey && db.chats[tgActiveKey]) key = tgActiveKey;
        if(!key && who){
          const wl = who.toLowerCase();
          Object.keys(db.chats || {}).forEach(k => {
            if(key) return;
            const th = db.chats[k] || {};
            if(th.name === who) key = k;
            else if(String(k).toLowerCase() === wl) key = k;
          });
        }
        if(!key){
          let best = null, bestTs = 0;
          Object.keys(db.chats || {}).forEach(k => {
            const th = db.chats[k] || {};
            const msgs = Array.isArray(th.msgs) ? th.msgs : [];
            if(!msgs.length) return;
            const last = msgs[msgs.length - 1];
            const ts = (last && last.ts) || th.updated || 0;
            if(last && last.from === "user" && ts > bestTs){ bestTs = ts; best = k; }
          });
          key = best;
        }
        db.tgDiag = {text: String(msg.text||"").slice(0,50), who: who, key: key || "", at: Date.now()};
        if(key && db.chats[key]){
          if(!Array.isArray(db.chats[key].msgs)) db.chats[key].msgs = [];
          db.chats[key].msgs.push({from: "admin", text: String(msg.text), ts: Date.now(), read: true, sender: tgStaffSender(msg.from)});
          db.chats[key].updated = Date.now();
          changed = true;
          sseBroadcast(key, {type: "chat", key: key, chat: db.chats[key]});
          await ghSaveNow();
        }
      }
      continue;
    }

    /* --- нажатия кнопок --- */
    const cq = up.callback_query;
    if(!cq || !cq.data) continue;
    const parts = String(cq.data).split(":");
    if(parts[0] !== "ord") continue;
    const act = parts[1], id = parts[2];
    const o = db.orders.find(x => x.id === id);
    let answer = "";
    if(!o){ answer = "Заказ не найден"; }
    else if(act === "ok"){ o.status = "paid"; o.updated = Date.now(); changed = true; answer = "Оплата подтверждена — " + id; orderEmailReceipt(o); }
    else if(act === "work"){ o.status = "processing"; o.updated = Date.now(); changed = true; answer = "В работе — " + id; }
    else if(act === "done"){ o.status = "done"; o.updated = Date.now(); changed = true; answer = "Выдано — " + id; }
    else if(act === "no"){ o.cancelledFrom = o.status || "created"; o.status = "cancelled"; o.updated = Date.now(); changed = true; answer = "Заказ отменён — " + id; }
    else { answer = "Неизвестное действие"; }
    await tgApi("answerCallbackQuery", {callback_query_id: cq.id, text: answer});
    if(cq.message && o){
      const stamp = {
        paid: "\n\n✅ ОПЛАЧЕН",
        processing: "\n\n⏳ В РАБОТЕ",
        done: "\n\n📦 ВЫДАНО",
        cancelled: "\n\n❌ ОТМЕНЁН"
      }[o.status] || "\n\n⌛ ОЖИДАЕТ";
      const base = String(cq.message.text || "")
        .split("\n\n✅")[0].split("\n\n❌")[0].split("\n\n⏳")[0].split("\n\n📦")[0];
      const kb = (o.status === "cancelled" || o.status === "done") ? {inline_keyboard: []} : {inline_keyboard: [
        [{text:"✅ Оплата получена", callback_data:"ord:ok:" + id}, {text:"⏳ В работе", callback_data:"ord:work:" + id}],
        [{text:"📦 Выдано", callback_data:"ord:done:" + id}, {text:"❌ Отменить", callback_data:"ord:no:" + id}]
      ]};
      await tgApi("editMessageText", {chat_id: cq.message.chat.id, message_id: cq.message.message_id, text: base + stamp, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: kb});
    }
  }
  if(j.result.length){ tgSaveOffset(); }
  if(changed){ await ghSaveNow(); }
}
/* Команды бота: /start, /help, /orders, /stats, /id */
async function handleTgCommand(msg){
  const text = String(msg.text || "").trim();
  const chatId = msg.chat && msg.chat.id;
  if(!chatId) return false;
  if(text.indexOf("/") !== 0) return false;
  const cmd = text.split(/\s+/)[0].toLowerCase().replace(/@.*$/, "");
  const save = () => ghSaveNow().catch(() => {});
  const send = (t, kb) => tgApi("sendMessage", {chat_id: chatId, text: t, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: kb || undefined});

  const numOf = o => "#" + String(o.num || o.n || "?");

  const help =
    "<b>DematrixShop — бот заказов</b>\n\n" +
    "Под каждой заявкой есть кнопки:\n" +
    "✅ <b>Оплата получена</b> — деньги пришли\n" +
    "⏳ <b>В работе</b> — заказ выполняется\n" +
    "📦 <b>Выдано</b> — товар отправлен покупателю\n" +
    "❌ <b>Отменить</b> — заявка отклонена\n\n" +
    "<b>Команды</b>\n" +
    "/orders — последние 10 заявок\n" +
    "/orders paid — только оплаченные\n" +
    "/stats — сводка по заказам\n" +
    "/id — номер этого чата";

  if(cmd === "/start" || cmd === "/help" || cmd === "/menu"){
    await send(help);
    return false;
  }
  if(cmd === "/id"){
    await send("Chat ID: <code>" + chatId + "</code>");
    return false;
  }
  if(cmd === "/stats"){
    const c = {};
    let sumPaid = 0;
    (db.orders || []).forEach(o => { c[o.status] = (c[o.status] || 0) + 1; if(o.status === "paid" || o.status === "done") sumPaid += Number(o.sum) || 0; });
    const lines = [
      "<b>Сводка заказов</b>",
      "Всего: <b>" + (db.orders || []).length + "</b>",
      "⌛ Ожидают: " + (c.created || 0),
      "✅ Оплачены: " + (c.paid || 0),
      "⏳ В работе: " + (c.processing || 0),
      "📦 Выдано: " + (c.done || 0),
      "❌ Отменены: " + (c.cancelled || 0),
      "",
      "Сумма оплаченных: <b>" + sumPaid.toLocaleString("ru-RU") + " ₽</b>"
    ];
    await send(lines.join("\n"));
    return false;
  }
  if(cmd === "/orders"){
    const arg = (text.split(/\s+/)[1] || "").toLowerCase();
    const map = {paid:"paid", created:"created", processing:"processing", done:"done", cancelled:"cancelled"};
    const filter = map[arg] || "";
    let list = (db.orders || []).slice().sort((a,b) => (b.ts||0)-(a.ts||0));
    if(filter) list = list.filter(o => o.status === filter);
    list = list.slice(0, 10);
    if(!list.length){ await send("Заявок нет."); return false; }
    const icons = {created:"⌛", paid:"✅", processing:"⏳", done:"📦", cancelled:"❌"};
    const rows = list.map(o => (icons[o.status] || "•") + " <b>" + numOf(o) + "</b> — " +
      (Number(o.sum)||0).toLocaleString("ru-RU") + " ₽" +
      (o.names && o.names[0] ? " · " + String(o.names[0]).slice(0, 40) : "") +
      "\n   <code>" + o.id + "</code>");
    await send("<b>Последние заявки</b>\n\n" + rows.join("\n\n"));
    return false;
  }
  await send("Неизвестная команда. /help — список команд.");
  return false;
}

function tgLoop(){
  tgPollOnce().then(() => setTimeout(tgLoop, 2000)).catch(() => setTimeout(tgLoop, 3000));
}
/* Немедленно записать базу в GitHub (после смены статуса из Telegram) */
async function ghSaveNow(){
  ghBusy = false;
  try{ await ghSave(); }catch(e){}
}

function json(res, code, obj){
  const body = JSON.stringify(obj);
  res.writeHead(code, {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"});
  res.end(body);
}
function readBody(req){
  return new Promise(function(resolve){
    const chunks = [];
    let size = 0;
    req.on("data", function(c){ chunks.push(c); size += c.length; if(size > 1e6) req.destroy(); });
    req.on("end", function(){
      try{
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      }catch(e){ resolve({}); }
    });
  });
}
/* ================= E-mail чек об оплате ================= */
function receiptEsc(s){
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function receiptDate(ts){
  /* всегда показываем московское время (UTC+3), независимо от TZ сервера */
  const d = new Date((ts ? Number(ts) : Date.now()) + 3 * 3600 * 1000);
  function p(n){ return (n < 10 ? "0" : "") + n; }
  return p(d.getUTCDate()) + "." + p(d.getUTCMonth() + 1) + "." + d.getUTCFullYear() + " " + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes());
}
function receiptMethodLabel(m){
  m = String(m || "").toLowerCase();
  if(m === "tbank") return "Т-Банк";
  if(m === "sbp") return "СБП";
  if(m === "ozon") return "Ozon";
  return m || "—";
}
function receiptItems(o){
  const out = [];
  if(Array.isArray(o.names)) o.names.forEach(function(n){ if(n) out.push(String(n)); });
  if(out.length === 0 && Array.isArray(o.items)) o.items.forEach(function(it){
    if(it && typeof it === "object") out.push(String(it.name || it.title || it.label || ""));
    else if(it) out.push(String(it));
  });
  return out;
}
function buildOrderReceipt(o){
  const items = receiptItems(o);
  const sumNum = Number(o.sum || 0);
  const sumText = sumNum.toLocaleString("ru-RU") + " ₽";
  const num = String(o.num || o.n || "");
  const subject = "Чек по заказу " + (num ? "№" + num + " " : "") + o.id + " — DematrixShop";
  const dateText = receiptDate(o.ts);
  const methodLabel = receiptMethodLabel(o.method);
  const greetHtml = o.user ? "Здравствуйте, <b>" + receiptEsc(o.user) + "</b>!" : "Здравствуйте!";

  const lines = [];
  lines.push("Здравствуйте" + (o.user ? ", " + o.user : "") + "!");
  lines.push("");
  lines.push("ОПЛАТА ПОЛУЧЕНА — СПАСИБО ЗА ПОКУПКУ!");
  lines.push("────────────────────────────");
  if(num) lines.push("Заказ №" + num);
  lines.push("Номер заказа: " + o.id);
  lines.push("Дата: " + dateText);
  lines.push("Способ оплаты: " + methodLabel);
  lines.push("Статус: ОПЛАЧЕНО");
  if(items.length){
    lines.push("");
    lines.push("Состав заказа:");
    items.forEach(function(it, i){ lines.push("  " + (i + 1) + ". " + it); });
  }
  lines.push("Сумма: " + sumText);
  if(Array.isArray(o.details) && o.details.length){
    lines.push("");
    lines.push("Детали:");
    o.details.forEach(function(d){
      if(d && (d.label || d.value)) lines.push("- " + (d.label || "") + ": " + (d.value || ""));
    });
  }
  lines.push("");
  lines.push("Электронная подпись: DematrixShop");
  lines.push("Подписано: " + dateText);
  lines.push("Документ подписан простой электронной подписью продавца.");
  lines.push("");
  lines.push("Если у вас остались вопросы — напишите в поддержку.");
  const text = lines.join("\n");

  const detRows = (Array.isArray(o.details) ? o.details : []).filter(function(d){ return d && (d.label || d.value); }).map(function(d){
    return '<tr><td style="padding:3px 0;font-size:13px;color:#64748b;vertical-align:top;">' + receiptEsc(d.label || "") + ':</td><td style="padding:3px 0 3px 10px;font-size:13px;color:#0f172a;font-weight:bold;">' + receiptEsc(d.value || "") + '</td></tr>';
  }).join("");
  const detHtml = detRows
    ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;"><tr><td style="padding:14px 16px;"><div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#64748b;font-weight:bold;padding-bottom:6px;">Детали заказа</div><table role="presentation" cellpadding="0" cellspacing="0" border="0">' + detRows + '</table></td></tr></table>'
    : "";
  const itemsRows = items.map(function(it, i){
    return '<tr><td style="padding:10px 0;border-bottom:1px solid #eef2f7;font-size:14px;color:#0f172a;line-height:1.45;">' + receiptEsc(it) + '</td><td align="right" valign="top" style="padding:10px 0 10px 12px;border-bottom:1px solid #eef2f7;font-size:12px;color:#94a3b8;white-space:nowrap;">' + (i + 1) + '</td></tr>';
  }).join("");

  const html =
`<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${receiptEsc(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#eef2f7;">
<div style="display:none;font-size:1px;color:#eef2f7;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">Чек DematrixShop: заказ ${receiptEsc(o.id)} оплачен на сумму ${receiptEsc(sumText)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#eef2f7;padding:28px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #dbe3ef;border-radius:18px;overflow:hidden;font-family:Arial,'Helvetica Neue',Helvetica,sans-serif;">
<tr><td bgcolor="#0f172a" style="background-color:#0f172a;padding:24px 28px 22px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr>
<td width="52" valign="middle" style="padding:0 12px 0 0;"><img src="https://dematrixshop.onrender.com/dematrixshop-logo-512.png" width="44" height="44" alt="DematrixShop" style="display:block;border:0;border-radius:10px;width:44px;height:44px;"></td>
<td valign="middle" style="font-size:22px;font-weight:bold;color:#ffffff;letter-spacing:1px;line-height:1.15;">Dematrix<span style="color:#818cf8;">Shop</span><div style="font-size:9px;font-weight:normal;letter-spacing:1.8px;text-transform:uppercase;color:#94a3b8;padding-top:4px;">игры, сервисы и софт</div></td>
<td align="right" valign="middle"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="background-color:#16a34a;background-image:linear-gradient(135deg,#22c55e 0%,#15803d 100%);border-radius:999px;border:2px solid #4ade80;"><tr><td style="padding:8px 16px;font-size:13px;font-weight:bold;color:#ffffff;letter-spacing:0.8px;white-space:nowrap;text-shadow:0 1px 1px rgba(0,0,0,0.25);">✓ ОПЛАЧЕНО</td></tr></table></td>
</tr>
<tr><td colspan="3" style="padding-top:18px;font-size:12px;color:#94a3b8;letter-spacing:2.4px;text-transform:uppercase;">Чек об оплате</td></tr>
</table>
</td></tr>
<tr><td style="padding:26px 28px 8px;">
<p style="margin:0 0 6px;font-size:16px;line-height:1.55;color:#0f172a;">${greetHtml}</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#475569;">Оплата получена — заказ успешно оформлен. Спасибо за покупку!</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
<tr><td style="padding:14px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td style="padding:4px 0;font-size:13px;color:#64748b;">Номер заказа</td><td align="right" style="padding:4px 0;font-size:14px;color:#0f172a;font-weight:bold;font-family:Consolas,Menlo,monospace;">${receiptEsc(o.id)}${num ? " · №" + receiptEsc(num) : ""}</td></tr>
<tr><td style="padding:4px 0;font-size:13px;color:#64748b;">Дата</td><td align="right" style="padding:4px 0;font-size:14px;color:#0f172a;">${receiptEsc(dateText)}</td></tr>
<tr><td style="padding:4px 0;font-size:13px;color:#64748b;">Способ оплаты</td><td align="right" style="padding:4px 0;font-size:14px;color:#0f172a;">${receiptEsc(methodLabel)}</td></tr>
<tr><td style="padding:4px 0;font-size:13px;color:#64748b;">Статус</td><td align="right" style="padding:4px 0;font-size:14px;color:#15803d;font-weight:bold;">ОПЛАЧЕНО</td></tr>
</table>
</td></tr>
</table>
${items.length ? '<div style="padding:22px 0 0;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#64748b;font-weight:bold;">Состав заказа</div>\n<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:4px;">\n' + itemsRows + '\n</table>' : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;">
<tr><td style="padding:16px 0 4px;font-size:15px;color:#0f172a;font-weight:bold;">Итого к оплате</td><td align="right" style="padding:16px 0 4px;font-size:26px;color:#4f46e5;font-weight:bold;white-space:nowrap;">${receiptEsc(sumText)}</td></tr>
</table>
${detHtml}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;background-color:#eef2ff;border:1px solid #c7d2fe;border-radius:14px;">
<tr><td style="padding:18px 20px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr>
<td valign="middle">
<div style="font-size:11px;letter-spacing:1.6px;text-transform:uppercase;color:#6366f1;font-weight:bold;">Электронная подпись</div>
<div style="padding:10px 0 2px;font-family:'Segoe Script','Brush Script MT','Snell Roundhand',cursive;font-size:32px;line-height:1.05;color:#3730a3;">DematrixShop</div>
<div style="width:180px;border-top:2px solid #818cf8;font-size:1px;line-height:1px;padding-top:1px;">&nbsp;</div>
<div style="padding-top:8px;font-size:12px;color:#64748b;">Подписано: ${receiptEsc(dateText)}</div>
</td>
<td valign="middle" align="right" width="96">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="right"><tr><td align="center" valign="middle" width="88" height="88" bgcolor="#ffffff" style="width:88px;height:88px;background-color:#ffffff;border:2px solid #6366f1;border-radius:44px;">
<div style="font-size:9px;letter-spacing:1px;color:#4f46e5;font-weight:bold;padding-top:18px;">ПОДПИСАНО</div>
<div style="font-size:20px;line-height:22px;color:#4338ca;font-weight:bold;">✓</div>
<div style="font-size:8px;letter-spacing:0.6px;color:#6366f1;font-weight:bold;">DEMATRIX SHOP</div>
</td></tr></table>
</td>
</tr>
</table>
<div style="margin-top:12px;padding-top:10px;border-top:1px solid #dbe0ff;font-size:12px;line-height:1.5;color:#475569;">Документ подписан простой электронной подписью продавца <b style="color:#3730a3;">DematrixShop</b>.</div>
</td></tr>
</table>
</td></tr>
<tr><td style="padding:18px 28px 26px;">
<p style="margin:0;font-size:12px;line-height:1.6;color:#94a3b8;">Если у вас остались вопросы — напишите в поддержку в <a href="https://dematrixshop.onrender.com/" style="color:#6366f1;text-decoration:none;font-weight:bold;">DematrixShop</a>.<br>Письмо сформировано автоматически — отвечать на него не нужно.</p>
<p style="margin:10px 0 0;font-size:11px;color:#b6c2d6;">© 2026 DematrixShop</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  return { subject: subject, text: text, html: html };
}
function receiptEncodeWord(s){
  s = String(s || "");
  return /^[\x20-\x7E]*$/.test(s) ? s : ("=?UTF-8?B?" + Buffer.from(s, "utf8").toString("base64") + "?=");
}
function buildReceiptMime(o, rc){
  const from = String(process.env.SMTP_FROM || process.env.SMTP_USER || "").trim();
  const fromName = String(process.env.SMTP_FROM_NAME || "DematrixShop").trim();
  const to = String(o.email || "").trim();
  const boundary = "=_dematrix_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
  const b64 = function(s){ return Buffer.from(String(s), "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n"); };
  const mid = "<" + Date.now().toString(36) + "." + Math.random().toString(36).slice(2) + "@dematrixshop>";
  const h = [];
  h.push("From: " + receiptEncodeWord(fromName) + " <" + from + ">");
  h.push("To: <" + to + ">");
  h.push("Subject: " + receiptEncodeWord(rc.subject));
  h.push("Date: " + new Date().toUTCString());
  h.push("Message-ID: " + mid);
  h.push("MIME-Version: 1.0");
  h.push("Content-Type: multipart/alternative; boundary=\"" + boundary + "\"");
  h.push("");
  h.push("--" + boundary);
  h.push("Content-Type: text/plain; charset=utf-8");
  h.push("Content-Transfer-Encoding: base64");
  h.push("");
  h.push(b64(rc.text.replace(/\r?\n/g, "\r\n")));
  h.push("--" + boundary);
  h.push("Content-Type: text/html; charset=utf-8");
  h.push("Content-Transfer-Encoding: base64");
  h.push("");
  h.push(b64(rc.html.replace(/\r?\n/g, "\r\n")));
  h.push("--" + boundary + "--");
  h.push("");
  return h.join("\r\n");
}
function smtpSendMail(to, subject, mimeBody){
  return new Promise(function(resolve, reject){
    const host = String(process.env.SMTP_HOST || "").trim();
    const port = Number(process.env.SMTP_PORT || 465);
    const user = String(process.env.SMTP_USER || "").trim();
    const pass = String(process.env.SMTP_PASS || "");
    if(!host || !user || !pass) return reject(new Error("SMTP не настроен: нужны SMTP_HOST, SMTP_USER, SMTP_PASS"));
    if(!to) return reject(new Error("не указан e-mail получателя"));
    const netMod = require("net");
    const tlsMod = require("tls");
    const implicit = port === 465 || String(process.env.SMTP_SECURE || "").toLowerCase() === "true";
    let sock = null, settled = false, buf = "", queue = [], waiters = [];
    const timer = setTimeout(function(){ finish(new Error("SMTP: таймаут")); }, 30000);
    function finish(err){
      if(settled) return;
      settled = true;
      clearTimeout(timer);
      try{ if(sock) sock.destroy(); }catch(e){}
      if(err) reject(err); else resolve(true);
    }
    function pump(){
      if(!waiters.length) return;
      let last = -1;
      for(let i = 0; i < queue.length; i++){
        const ln = queue[i];
        if(ln.length >= 4 && ln.charAt(3) === " "){ last = i; break; }
      }
      if(last < 0) return;
      const got = queue.splice(0, last + 1);
      const w = waiters.shift();
      const code = Number(String(got[got.length - 1] || "").slice(0, 3)) || 0;
      w({ code: code, lines: got });
    }
    function wait(){
      return new Promise(function(res){
        waiters.push(res);
        pump();
      });
    }
    function onData(d){
      buf += d.toString("utf8");
      let i;
      while((i = buf.indexOf("\n")) >= 0){
        queue.push(buf.slice(0, i).replace(/\r$/, ""));
        buf = buf.slice(i + 1);
      }
      pump();
    }
    function attach(s){
      s.on("data", onData);
      s.on("error", function(e){ finish(e); });
      s.on("timeout", function(){ finish(new Error("SMTP: таймаут соединения")); });
      s.setTimeout(22000);
    }
    function say(line){
      return new Promise(function(res){
        if(!sock){ return res(); }
        sock.write(line + "\r\n", function(){ res(); });
      });
    }
    function endLine(r){ return (r && r.lines && r.lines[r.lines.length - 1]) || ""; }
    async function dialog(){
      try{
        let r = await wait();
        if(r.code !== 220) throw new Error("SMTP greeting: " + endLine(r));
        await say("EHLO dematrixshop");
        r = await wait();
        if(r.code !== 250) throw new Error("SMTP EHLO: " + endLine(r));
        if(!implicit){
          await say("STARTTLS");
          r = await wait();
          if(r.code !== 220) throw new Error("SMTP STARTTLS: " + endLine(r));
          const old = sock;
          old.removeAllListeners("data");
          old.removeAllListeners("error");
          old.removeAllListeners("timeout");
          sock = await new Promise(function(res, rej){
            const up = tlsMod.connect({ socket: old, servername: host, rejectUnauthorized: true }, function(){ res(up); });
            up.on("error", rej);
          });
          attach(sock);
          await say("EHLO dematrixshop");
          r = await wait();
          if(r.code !== 250) throw new Error("SMTP EHLO(2): " + endLine(r));
        }
        await say("AUTH LOGIN");
        r = await wait();
        if(r.code !== 334) throw new Error("SMTP AUTH: " + endLine(r));
        await say(Buffer.from(user, "utf8").toString("base64"));
        r = await wait();
        if(r.code !== 334) throw new Error("SMTP AUTH user: " + endLine(r));
        await say(Buffer.from(pass, "utf8").toString("base64"));
        r = await wait();
        if(r.code !== 235) throw new Error("SMTP AUTH pass: " + endLine(r));
        await say("MAIL FROM:<" + String(process.env.SMTP_FROM || user).trim() + ">");
        r = await wait();
        if(r.code !== 250) throw new Error("SMTP MAIL FROM: " + endLine(r));
        await say("RCPT TO:<" + to + ">");
        r = await wait();
        if(r.code !== 250 && r.code !== 251) throw new Error("SMTP RCPT TO: " + endLine(r));
        await say("DATA");
        r = await wait();
        if(r.code !== 354) throw new Error("SMTP DATA: " + endLine(r));
        sock.write(mimeBody + "\r\n.\r\n");
        r = await wait();
        if(r.code !== 250) throw new Error("SMTP send: " + endLine(r));
        try{ sock.write("QUIT\r\n"); }catch(e){}
        finish(null);
        try{ sock.end(); }catch(e){}
      }catch(e){ finish(e); }
    }
    try{
      if(implicit){
        sock = tlsMod.connect({ host: host, port: port, servername: host, rejectUnauthorized: true });
        attach(sock);
        sock.once("secureConnect", function(){ dialog(); });
      } else {
        sock = netMod.connect({ host: host, port: port });
        attach(sock);
        sock.once("connect", function(){ dialog(); });
      }
    }catch(e){ finish(e); }
  });
}
function mailSendHttps(to, rc){
  const url = String(process.env.MAIL_WEBAPP_URL || "").trim();
  const token = String(process.env.MAIL_WEBAPP_TOKEN || "").trim();
  if(!url) return Promise.reject(new Error("MAIL_WEBAPP_URL не настроен"));
  if(!to) return Promise.reject(new Error("не указан e-mail получателя"));
  const payload = JSON.stringify({ token: token, to: to, subject: rc.subject, text: rc.text, html: rc.html });
  return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, redirect: "follow" })
    .then(function(r){
      return r.text().then(function(txt){ return { status: r.status, text: txt }; });
    })
    .then(function(res){
      let j = null;
      try{ j = JSON.parse(res.text); }catch(e){}
      if(res.status >= 200 && res.status < 300 && j && j.ok === true) return true;
      throw new Error("mail https: " + (j && j.error ? j.error : ("HTTP " + res.status + " " + String(res.text || "").slice(0, 140))));
    });
}
function sendReceiptMail(to, subject, mime, rc){
  if(String(process.env.MAIL_WEBAPP_URL || "").trim()) return mailSendHttps(to, rc);
  return smtpSendMail(to, subject, mime);
}
function orderEmailReceipt(o){
  if(!o) return;
  if(o.receipt && o.receipt.ok) return;
  const to = String(o.email || "").trim();
  if(!to) return;
  const rc = buildOrderReceipt(o);
  const mime = buildReceiptMime(o, rc);
  o.receipt = { to: to, at: Date.now(), ok: false };
  try{ saveDb(); }catch(e){}
  sendReceiptMail(to, rc.subject, mime, rc).then(function(){
    o.receipt.ok = true;
    o.receipt.at = Date.now();
    if(o.receipt.error) delete o.receipt.error;
    try{ saveDb(); }catch(e){}
  }).catch(function(e){
    o.receipt.error = String((e && e.message) || e).slice(0, 300);
    try{ saveDb(); }catch(err){}
    console.error("receipt email error:", o.receipt.error);
  });
}
/* =============== конец блока e-mail чека =============== */

function isAdmin(req){
  var raw = String(req.headers["x-admin-pass"] || "");
  if(raw.indexOf("dmx.") === 0){
    try { raw = Buffer.from(raw.slice(4), "base64").toString("utf8"); } catch(e){ raw = ""; }
  }
  return raw === ADMIN_PASSWORD;
}
const OWNER_ADMIN_IDS = {"970123": true, "955724": true};
const ADMIN_LEVEL_PERMS = {
  1: ["overview","online","chats"],
  2: ["overview","online","chats","orders","ordersStatus"],
  3: ["overview","online","chats","orders","ordersStatus","stats","ordersCreate","ordersBulk","ordersExport"],
  4: ["overview","online","chats","orders","ordersStatus","stats","ordersCreate","ordersBulk","ordersExport","rolesView","rolesHelper","gameMaint"],
  5: ["overview","online","chats","orders","ordersStatus","stats","ordersCreate","ordersBulk","ordersExport","rolesView","rolesHelper","gameMaint","rolesAdmin","badgesGlobal","deleteOrders"],
  6: ["overview","online","chats","orders","ordersStatus","stats","ordersCreate","ordersBulk","ordersExport","rolesView","rolesHelper","gameMaint","rolesAdmin","badgesGlobal","deleteOrders","rolesOwner","maintGlobal","tg"]
};
function roleAdminLevel(uid, rec){
  uid = String(uid || "").replace(/\D/g, "");
  if(OWNER_ADMIN_IDS[uid]) return 6;
  var r = rec || ((db.roles && typeof db.roles === "object" && !Array.isArray(db.roles)) ? db.roles[uid] : null) || {};
  if(r.role !== "admin") return 0;
  var lv = Math.floor(Number(r.level) || 1);
  if(!(lv >= 1 && lv <= 6)) lv = 1;
  return lv;
}
function adminLevelOfUid(uid){ return roleAdminLevel(uid, null); }
function reqAdminLevel(req){
  if(!isAdmin(req)) return 0;
  var uid = String(req.headers["x-admin-uid"] || "").replace(/\D/g, "");
  if(!uid) return 6;
  return adminLevelOfUid(uid);
}
function reqAdminCan(req, perm){
  var lv = reqAdminLevel(req);
  if(!lv) return false;
  return (ADMIN_LEVEL_PERMS[lv] || []).indexOf(perm) !== -1;
}
function adminGate(req, res, perm, plain){
  if(!isAdmin(req)){
    json(res, 401, plain ? {error: "unauthorized"} : {ok: false, error: "unauthorized"});
    return false;
  }
  if(perm && !reqAdminCan(req, perm)){
    json(res, 403, plain ? {error: "forbidden"} : {ok: false, error: "forbidden", level: reqAdminLevel(req)});
    return false;
  }
  return true;
}
/* Расписание поддержки (МСК): 9:00–13:00, 14:00–19:00, 20:00–23:00 */
function supOpenNow(){
  const msk = new Date(Date.now() + 3 * 3600000);
  const t = msk.getUTCHours() * 60 + msk.getUTCMinutes();
  return (t >= 540 && t < 780) || (t >= 840 && t < 1140) || (t >= 1200 && t < 1380);
}
const MIME = {".html":"text/html; charset=utf-8", ".js":"application/javascript; charset=utf-8",
  ".css":"text/css; charset=utf-8", ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg",
  ".webp":"image/webp", ".svg":"image/svg+xml", ".json":"application/json; charset=utf-8", ".ico":"image/x-icon"};

const sseClients = new Set();
const presenceMap = new Map();
function presencePrune(){
  const cutoff = Date.now() - 42000;
  presenceMap.forEach(function(v, k){ if(!v || v.ts < cutoff) presenceMap.delete(k); });
}
function presenceStats(){
  presencePrune();
  let auth = 0, guests = 0;
  presenceMap.forEach(function(v){ if(v && v.uid) auth++; else guests++; });
  return {online: auth + guests, auth: auth, guests: guests};
}
function sseBroadcast(key, payload){
  const msg = "data: " + JSON.stringify(payload) + "\n\n";
  sseClients.forEach(function(c){
    if(c.key === key || key === "*"){ try { c.res.write(msg); } catch(e){} }
  });
}

/* Roblox: разбор запроса и кэш поиска плейсов */
const rbPlaceCache = new Map();
const RB_PLACE_TTL = 5 * 60 * 1000;
const rbPassInfoCache = new Map();
const RB_PASS_INFO_TTL = 5 * 60 * 1000;
function rbCacheGet(key, allowStale){
  const hit = rbPlaceCache.get(key);
  if(!hit) return null;
  if(Date.now() - hit.at > RB_PLACE_TTL){
    if(!allowStale){ rbPlaceCache.delete(key); return null; }
    return hit.val;
  }
  return hit.val;
}
function rbCacheSet(key, val){
  if(rbPlaceCache.size > 200) rbPlaceCache.clear();
  rbPlaceCache.set(key, {at: Date.now(), val: val});
}
function rbParsePlaceQuery(raw){
  const s = String(raw || "").trim();
  const link = s.match(/roblox\.com\/games\/(\d{5,})/i);
  if(link) return {kind: "id", id: link[1]};
  const param = s.match(/[?&](?:placeId|place_id|universeId)=(\d{5,})/i);
  if(param) return {kind: "id", id: param[1]};
  if(/^\d{5,}$/.test(s)) return {kind: "id", id: s};
  return {kind: "text", q: s};
}
function rbSessionId(){
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

const server = http.createServer(async function(req, res){
  const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
  const p = url.pathname;

  setCors(req, res);
  if(req.method === "OPTIONS"){ res.writeHead(204); return res.end(); }

  // ---------- API ----------
  if(p === "/api/roblox/search" && req.method === "GET"){
    const qRaw = String(url.searchParams.get("q") || "").trim().replace(/^@+/, "").slice(0, 60);
    if(qRaw.length < 2) return json(res, 200, {users: []});
    const cacheKey = "nick:" + qRaw.toLowerCase();
    const cached = rbCacheGet(cacheKey);
    if(cached) return json(res, 200, {users: cached, cached: true});
    try{
      let list = [];
      let exact = null;
      let busy = false;
      /* 1) точный ник через usernames/users */
      if(/^[A-Za-z0-9_]{3,20}$/.test(qRaw)){
        try{
          const er = await fetch("https://users.roblox.com/v1/usernames/users", {
            method: "POST",
            headers: {"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
            body: JSON.stringify({usernames: [qRaw], excludeBannedUsers: false})
          });
          if(er.ok){
            const ej = await er.json();
            if(ej && Array.isArray(ej.data) && ej.data[0]) exact = ej.data[0];
          } else if(er.status === 429) busy = true;
        }catch(e){}
      }
      /* 2) поиск похожих ников (с повтором при лимите) */
      for(let attempt = 0; attempt < 3 && !list.length; attempt++){
        try{
          const r = await fetch("https://users.roblox.com/v1/users/search?keyword=" + encodeURIComponent(qRaw) + "&limit=10", {
            headers: {"User-Agent": "Mozilla/5.0"}
          });
          if(r.status === 429){
            busy = true;
            if(attempt < 2) await new Promise(res => setTimeout(res, 500 * (attempt + 1)));
            continue;
          }
          if(r.ok){
            const j = await r.json();
            list = (j && Array.isArray(j.data)) ? j.data.slice(0, 10) : [];
          }
        }catch(e){}
      }
      if(exact) list = [exact].concat(list.filter(u => u.id !== exact.id));
      if(!list.length){
        if(busy) return json(res, 200, {users: [], busy: true});
        return json(res, 200, {users: []});
      }
      let avatars = {};
      try{
        const ids = list.map(u => u.id).join(",");
        const th = await fetch("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=" + ids + "&size=150x150&format=Png&isCircular=true");
        if(th.ok){
          const tj = await th.json();
          if(tj && Array.isArray(tj.data)){
            tj.data.forEach(d => { if(d && d.imageUrl) avatars[d.targetId] = d.imageUrl; });
          }
        }
      }catch(e){}
      const users = list.map(u => ({
        id: u.id, name: u.name, displayName: u.displayName || u.name,
        avatar: avatars[u.id] || ""
      }));
      rbCacheSet(cacheKey, users);
      return json(res, 200, {users: users});
    }catch(e){ return json(res, 200, {users: [], error: String(e.message || e)}); }
  }

  if(p === "/api/roblox/places" && req.method === "GET"){
    const qRaw = String(url.searchParams.get("q") || "").trim().slice(0, 120);
    const q = qRaw.replace(/\s+/g, " ");
    if(q.length < 2) return json(res, 200, {places: []});
    const debug = url.searchParams.get("debug") === "1";
    const dbg = [];
    const cacheKey = "q:" + q.toLowerCase();
    const cached = rbCacheGet(cacheKey);
    if(cached) return json(res, 200, {places: cached, cached: true});
    const out = [];
    const seen = new Set();
    const push = x => {
      if(!x || !x.placeId || seen.has(Number(x.placeId))) return;
      seen.add(Number(x.placeId));
      out.push({placeId: Number(x.placeId), name: x.name || "Без названия", playing: Number(x.playing) || 0, creator: x.creator || ""});
    };
    const gameOf = g => g ? ({placeId: g.rootPlaceId || g.id, name: g.name || "Без названия", playing: g.playing || 0, creator: (g.creator && g.creator.name) || ""}) : null;
    try{
      const parsed = rbParsePlaceQuery(q);
      if(parsed.kind === "id"){
        const id = parsed.id;
        /* 1) по universeId */
        try{
          const u = await fetch("https://games.roblox.com/v1/games?universeIds=" + encodeURIComponent(id));
          if(u.ok){
            const uj = await u.json();
            (uj && Array.isArray(uj.data) ? uj.data : []).forEach(g => push(gameOf(g)));
          }
        }catch(e){}
        /* 2) по placeId -> universeId */
        if(!out.length){
          try{
            const d = await fetch("https://apis.roblox.com/universes/v1/places/" + encodeURIComponent(id) + "/universe");
            if(d.ok){
              const dj = await d.json();
              if(dj && dj.universeId){
                const u2 = await fetch("https://games.roblox.com/v1/games?universeIds=" + encodeURIComponent(dj.universeId));
                if(u2.ok){
                  const uj2 = await u2.json();
                  (uj2 && Array.isArray(uj2.data) ? uj2.data : []).forEach(g => push(Object.assign({}, gameOf(g), {placeId: Number(id)})));
                }
              }
            }
          }catch(e){}
        }
        if(!out.length) push({placeId: Number(id), name: "Place ID " + id, playing: 0, creator: ""});
      } else {
        /* поиск по названию: omni-search Roblox (нужен непустой sessionId, иначе ответ пустой) */
        let busy = false;
        for(let attempt = 0; attempt < 3 && !out.length; attempt++){
          try{
            const r = await fetch("https://apis.roblox.com/search-api/omni-search?searchQuery=" + encodeURIComponent(q) + "&sessionId=" + encodeURIComponent(rbSessionId()) + "&pageToken=", {
              headers: {"User-Agent": "Mozilla/5.0"}
            });
            if(r.status === 429){
              busy = true;
              if(debug) dbg.push({attempt: attempt, status: r.status});
              break;
            }
            if(r.ok){
              const j = await r.json();
              const groups = (j && Array.isArray(j.searchResults)) ? j.searchResults : [];
              if(debug) dbg.push({attempt: attempt, status: r.status, groups: groups.length});
              groups.forEach(g => {
                (g.contents || []).forEach(c => {
                  const placeId = c && (c.rootPlaceId || c.placeId || 0);
                  if(c && c.name && Number(placeId) > 0) push({placeId: placeId, name: c.name, playing: c.playerCount || 0, creator: c.creatorName || ""});
                });
              });
              if(out.length) busy = false;
            } else if(debug) dbg.push({attempt: attempt, status: r.status});
          }catch(e){ if(debug) dbg.push({attempt: attempt, err: String(e.message || e)}); }
        }
        if(!out.length && busy){
          const stale = rbCacheGet(cacheKey, true);
          if(stale && stale.length) return json(res, 200, {places: stale, cached: true, busy: true});
          return json(res, 200, debug ? {places: [], busy: true, dbg: dbg} : {places: [], busy: true});
        }
      }
      const places = out.slice(0, 10);
      if(places.length){
        places.forEach(x => { x.icon = ""; });
        try{
          const ids = places.map(x => x.placeId).join(",");
          const th = await fetch("https://thumbnails.roblox.com/v1/places/gameicons?placeIds=" + ids + "&size=256x256&format=Png&isCircular=false");
          if(th.ok){
            const tj = await th.json();
            const icons = {};
            if(tj && Array.isArray(tj.data)) tj.data.forEach(d => { if(d && d.imageUrl) icons[d.targetId] = d.imageUrl; });
            places.forEach(x => { x.icon = icons[x.placeId] || ""; });
          }
        }catch(e){}
      }
      if(places.length) rbCacheSet(cacheKey, places);
      return json(res, 200, debug ? {places: places, dbg: dbg} : {places: places});
    }catch(e){ return json(res, 200, {places: [], error: String(e.message || e)}); }
  }

  if(p === "/api/roblox/userplaces" && req.method === "GET"){
    const uid = String(url.searchParams.get("id") || "").replace(/\D/g, "");
    if(!/^\d{2,}$/.test(uid)) return json(res, 200, {places: []});
    const cacheKey = "u:" + uid;
    const cached = rbCacheGet(cacheKey);
    if(cached) return json(res, 200, {places: cached, cached: true});
    try{
      const r = await fetch("https://games.roblox.com/v2/users/" + encodeURIComponent(uid) + "/games?accessFilter=Public&limit=50", {
        headers: {"User-Agent": "Mozilla/5.0"}
      });
      if(!r.ok) return json(res, 200, {places: [], error: "roblox_" + r.status});
      const j = await r.json();
      const arr = (j && Array.isArray(j.data)) ? j.data : [];
      const places = arr.map(g => ({
        placeId: Number((g.rootPlace && g.rootPlace.id) || g.id || 0),
        name: g.name || "Без названия",
        playing: 0,
        creator: (g.creator && g.creator.name) || "",
        visits: Number(g.placeVisits) || 0
      })).filter(x => x.placeId > 0);
      if(places.length){
        try{
          const ids = places.map(x => x.placeId).join(",");
          const th = await fetch("https://thumbnails.roblox.com/v1/places/gameicons?placeIds=" + ids + "&size=256x256&format=Png&isCircular=false");
          if(th.ok){
            const tj = await th.json();
            const icons = {};
            if(tj && Array.isArray(tj.data)) tj.data.forEach(d => { if(d && d.imageUrl) icons[d.targetId] = d.imageUrl; });
            places.forEach(x => { x.icon = icons[x.placeId] || ""; });
          }
        }catch(e){}
      }
      places.forEach(x => { if(x.icon === undefined) x.icon = ""; });
      rbCacheSet(cacheKey, places);
      return json(res, 200, {places: places});
    }catch(e){ return json(res, 200, {places: [], error: String(e.message || e)}); }
  }

  if(p === "/api/roblox/pass" && req.method === "GET"){
    const id = String(url.searchParams.get("id") || "").replace(/\D/g, "");
    const place = String(url.searchParams.get("place") || "").replace(/\D/g, "");
    if(!/^\d{6,}$/.test(id)) return json(res, 400, {ok: false, error: "bad_id"});
    try{
      // 1) продукт по ID ассета
      let productId = 0, price = 0, name = "";
      let isForSale = null;
      try{
        const pr = await fetch("https://apis.roblox.com/game-passes/v1/game-passes/" + id + "/product-info");
        if(pr.ok){
          const pj = await pr.json();
          productId = pj.ProductId || pj.productId || 0;
          price = pj.PriceInRobux || pj.priceInRobux || 0;
          name = pj.Name || pj.name || "";
          if(typeof pj.IsForSale === "boolean") isForSale = pj.IsForSale;
        }
      }catch(e){}
      // 2) данные ассета + universe/place
      let assetPlace = 0, assetName = "";
      try{
        const ar = await fetch("https://apis.roblox.com/assets/v1/assets/" + id);
        if(ar.ok){
          const aj = await ar.json();
          assetName = (aj.displayName || aj.name || "").trim();
        }
      }catch(e){}
      try{
        const dr = await fetch("https://apis.roblox.com/develop/v1/universes/" + id + "/place-id");
        if(dr.ok){ const dj = await dr.json(); if(dj && dj.placeId) assetPlace = dj.placeId; }
      }catch(e){}
      if(!productId && !assetName && !assetPlace){
        // резерв: classic-статус ассета
        try{
          const cr = await fetch("https://marketplace.roblox.com/v1/asset/" + id + "/details");
          if(cr.ok){ const cj = await cr.json(); if(cj && cj.name){ assetName = String(cj.name).trim(); } }
        }catch(e){}
      }
      if(!productId && !assetName && !assetPlace && !price){
        return json(res, 200, {ok: false, error: "not_found"});
      }
      // 3) реальная цена через economy product-info (более надёжно)
      if(productId){
        try{
          const er = await fetch("https://economy.roblox.com/v2/products/" + productId);
          if(er.ok){
            const ej = await er.json();
            if(typeof ej.PriceInRobux === "number") price = ej.PriceInRobux;
            if(ej.Name && !name) name = ej.Name;
            if(typeof ej.IsForSale === "boolean") isForSale = ej.IsForSale;
          }
        }catch(e){}
      }
      return json(res, 200, {
        ok: true,
        item: {
          assetId: Number(id),
          productId: productId || null,
          name: name || assetName || ("Game-Pass " + id),
          price: price || 0,
          isForSale: isForSale,
          placeId: assetPlace || (place ? Number(place) : null)
        }
      });
    }catch(e){ return json(res, 200, {ok: false, error: String(e.message || e)}); }
  }

  if(p === "/api/roblox/placepasses" && req.method === "GET"){
    const placeId = String(url.searchParams.get("place") || "").replace(/\D/g, "");
    const uniParam = String(url.searchParams.get("universe") || "").replace(/\D/g, "");
    const refreshId = String(url.searchParams.get("refresh") || "").replace(/\D/g, "");
    if(!placeId && !uniParam) return json(res, 400, {ok: false, error: "bad_place", passes: []});
    try{
      let universeId = uniParam ? Number(uniParam) || 0 : 0;
      if(!universeId && placeId){
        const cached = rbCacheGet("univ:" + placeId);
        if(cached) universeId = Number(cached) || 0;
      }
      if(!universeId && placeId){
        try{
          const ur = await fetch("https://apis.roblox.com/universes/v1/places/" + placeId + "/universe", {
            headers: {"User-Agent": "Mozilla/5.0"}
          });
          if(ur.ok){
            const uj = await ur.json();
            if(uj && uj.universeId) universeId = Number(uj.universeId) || 0;
          }
        }catch(e){}
        if(universeId) rbCacheSet("univ:" + placeId, universeId);
      }
      if(!universeId) return json(res, 200, {ok: false, error: "universe_not_found", passes: []});
      let raw = [];
      try{
        const lr = await fetch("https://apis.roblox.com/game-passes/v1/universes/" + universeId + "/game-passes?limit=100&exclusiveStartId=0", {
          headers: {"User-Agent": "Mozilla/5.0"}
        });
        if(lr.status === 429) return json(res, 200, {ok: false, error: "busy", passes: []});
        if(!lr.ok) return json(res, 200, {ok: false, error: "list_" + lr.status, passes: []});
        const lj = await lr.json();
        raw = (lj && Array.isArray(lj.gamePasses)) ? lj.gamePasses : [];
      }catch(e){ return json(res, 200, {ok: false, error: String(e.message || e), passes: []}); }
      const now = Date.now();
      const items = raw.map(g => ({
        id: Number(g.id) || 0,
        name: g.name || g.displayName || ("Game-Pass " + g.id),
        productId: Number(g.productId) || 0,
        isForSale: g.isForSale !== false,
        created: g.created || "",
        updated: g.updated || "",
        _sig: String(g.updated || g.created || "")
      })).filter(x => x.id > 0);
      const need = [];
      items.forEach(it => {
        const c = rbPassInfoCache.get(it.id);
        if(it.id !== Number(refreshId || 0) && c && c.sig === it._sig && (now - c.at < RB_PASS_INFO_TTL)){
          it.price = c.price;
        } else {
          need.push(it);
        }
      });
      let np = 0;
      async function fetchPassInfo(it){
        try{
          const pr = await fetch("https://apis.roblox.com/game-passes/v1/game-passes/" + it.id + "/product-info", {
            headers: {"User-Agent": "Mozilla/5.0"}
          });
          if(pr.ok){
            const pj = await pr.json();
            const price = Number(pj.PriceInRobux || pj.priceInRobux || 0) || 0;
            it.price = price;
            rbPassInfoCache.set(it.id, {sig: it._sig, at: Date.now(), price: price});
            return;
          }
        }catch(e){}
        it.price = 0;
      }
      const workers = [];
      for(let wi = 0; wi < Math.min(6, need.length); wi++){
        workers.push((async () => {
          while(np < need.length){
            const it = need[np++];
            await fetchPassInfo(it);
          }
        })());
      }
      await Promise.all(workers);
      if(rbPassInfoCache.size > 3000) rbPassInfoCache.clear();
      items.forEach(it => { delete it._sig; });
      items.sort((a, b) => {
        const ta = Date.parse(a.created) || 0, tb = Date.parse(b.created) || 0;
        if(tb !== ta) return tb - ta;
        return b.id - a.id;
      });
      return json(res, 200, {ok: true, universeId: universeId, passes: items, total: items.length});
    }catch(e){ return json(res, 200, {ok: false, error: String(e.message || e), passes: []}); }
  }

  if(p === "/api/roblox/user" && req.method === "GET"){
    const nick = String(url.searchParams.get("name") || "").trim();
    if(!nick) return json(res, 400, {error: "empty"});
    if(!/^[A-Za-z0-9_]{3,20}$/.test(nick)) return json(res, 400, {error: "bad_nick", found: false});
    try{
      const r = await fetch("https://users.roblox.com/v1/usernames/users", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({usernames: [nick], excludeBannedUsers: false})
      });
      const j = await r.json();
      const list = (j && Array.isArray(j.data)) ? j.data : [];
      if(!list.length){
        // точного нет — предложим похожие ники
        let similar = [];
        try{
          const s = await fetch("https://users.roblox.com/v1/users/search?keyword=" + encodeURIComponent(nick) + "&limit=8");
          const sj = await s.json();
          const sl = (sj && Array.isArray(sj.data)) ? sj.data.slice(0, 8) : [];
          let av = {};
          if(sl.length){
            try{
              const th = await fetch("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=" + sl.map(u => u.id).join(",") + "&size=150x150&format=Png&isCircular=true");
              const tj = await th.json();
              if(tj && Array.isArray(tj.data)) tj.data.forEach(d => { if(d && d.imageUrl) av[d.targetId] = d.imageUrl; });
            }catch(e2){}
          }
          similar = sl.map(u => ({id: u.id, name: u.name, displayName: u.displayName || u.name, avatar: av[u.id] || ""}));
        }catch(e2){}
        return json(res, 200, {found: false, name: nick, similar: similar});
      }
      const u = list[0];
      let avatar = "";
      try{
        const th = await fetch("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=" + u.id + "&size=150x150&format=Png&isCircular=true");
        const tj = await th.json();
        if(tj && tj.data && tj.data[0] && tj.data[0].imageUrl) avatar = tj.data[0].imageUrl;
      }catch(e2){}
      return json(res, 200, {found: true, id: u.id, name: u.name, displayName: u.displayName || u.name, avatar: avatar, similar: []});
    }catch(e2){ return json(res, 200, {found: false, error: String(e2.message || e2)}); }
  }

  if(p === "/api/health" && req.method === "GET"){
    let diskExists = false; try{ diskExists = fs.existsSync("/data"); }catch(e){}
    let writable = false; try{ fs.accessSync(DATA_DIR, fs.constants.W_OK); writable = true; }catch(e){}
    return json(res, 200, {dataDir: DATA_DIR, file: DATA_FILE, diskExists: diskExists, writable: writable, orders: db.orders.length, dataEnv: process.env.DATA_DIR || ""});
  }

  if(p === "/api/gh/status" && req.method === "GET"){
    return json(res, 200, {enabled: !!GH_TOKEN, repo: GH_REPO, orders: db.orders.length, sha: ghSha ? ghSha.slice(0,7) : ""});
  }

  /* ---------- кто сейчас на сайте ---------- */
  if(p === "/api/presence" && req.method === "POST"){
    const body = await readBody(req);
    const key = String(body.key || "").trim().slice(0, 80).replace(/[^a-zA-Z0-9_-]/g, "");
    if(!key) return json(res, 400, {ok: false, error: "key_required"});
    const uid = String(body.uid || "").replace(/\D/g, "").slice(0, 12);
    const name = String(body.name || "").trim().slice(0, 60);
    presenceMap.set(key, {ts: Date.now(), uid: uid, name: name});
    const s = presenceStats();
    return json(res, 200, {ok: true, online: s.online, auth: s.auth, guests: s.guests});
  }
  if(p === "/api/presence/leave" && req.method === "POST"){
    const body = await readBody(req);
    const key = String(body.key || "").trim().slice(0, 80).replace(/[^a-zA-Z0-9_-]/g, "");
    if(key) presenceMap.delete(key);
    const s = presenceStats();
    return json(res, 200, {ok: true, online: s.online, auth: s.auth, guests: s.guests});
  }
  if(p === "/api/online" && req.method === "GET"){
    if(!isAdmin(req)) return json(res, 401, {ok: false, error: "unauthorized"});
    const s = presenceStats();
    return json(res, 200, {ok: true, online: s.online, auth: s.auth, guests: s.guests, updated: Date.now()});
  }

  /* ---------- техработы: общие для всех посетителей ---------- */
  function getMaint(){
    if(!db.maint || typeof db.maint !== "object"){
      db.maint = {on: false, title: "Идут технические работы", text: "Мы обновляем магазин. Загляните чуть позже — всё вернётся в ближайшее время.", until: null, updated: 0};
    }
    if(db.maint.until && Date.now() > Number(db.maint.until)){
      db.maint.on = false; db.maint.until = null; db.maint.updated = Date.now();
      saveDb();
    }
    return db.maint;
  }
  if(p === "/maint.json" && req.method === "GET"){
    return json(res, 200, getMaint());
  }
  if(p === "/api/maint" && req.method === "GET"){
    return json(res, 200, {ok: true, maint: getMaint()});
  }
  if(p === "/api/maint" && req.method === "POST"){
    if(!adminGate(req, res, "maintGlobal", false)) return;
    const body = await readBody(req);
    const prev = getMaint();
    const title = String(body.title !== undefined ? body.title : prev.title || "").trim().slice(0, 120) || "Идут технические работы";
    const text = String(body.text !== undefined ? body.text : prev.text || "").trim().slice(0, 700) || "Мы обновляем магазин. Загляните чуть позже — всё вернётся в ближайшее время.";
    let until = (body.until === null || body.until === "" || typeof body.until === "undefined") ? null : Number(body.until);
    if(!until || !isFinite(until) || until <= Date.now()) until = null;
    db.maint = {on: !!body.on, title: title, text: text, until: until, updated: Date.now()};
    saveDb();
    try{ await ghSaveNow(); }catch(e){}
    return json(res, 200, {ok: true, maint: db.maint});
  }

  /* ---------- техработы по отдельным играм ---------- */
  function gameMaintActive(g){
    if(!g || !g.on) return false;
    if(g.until && Date.now() > Number(g.until)) return false;
    return true;
  }
  function cleanGameMaint(){
    if(!db.gameMaint || typeof db.gameMaint !== "object" || Array.isArray(db.gameMaint)) db.gameMaint = {};
    let changed = false;
    Object.keys(db.gameMaint).forEach(k => {
      if(!gameMaintActive(db.gameMaint[k])){ delete db.gameMaint[k]; changed = true; }
    });
    if(changed) saveDb();
    return db.gameMaint;
  }
  if(p === "/api/game-maint" && req.method === "GET"){
    return json(res, 200, {ok: true, games: cleanGameMaint()});
  }
  if(p === "/api/game-maint" && req.method === "POST"){
    if(!adminGate(req, res, "gameMaint", false)) return;
    const body = await readBody(req);
    const game = String(body.game || "").trim().toLowerCase();
    if(!/^[a-z0-9_-]{1,40}$/.test(game)) return json(res, 400, {ok: false, error: "bad_game"});
    if(!db.gameMaint || typeof db.gameMaint !== "object" || Array.isArray(db.gameMaint)) db.gameMaint = {};
    if(body.on){
      const title = String(body.title !== undefined ? body.title : "Технические работы").trim().slice(0, 120) || "Технические работы";
      const text = String(body.text !== undefined ? body.text : "Товары этой игры временно недоступны. Мы уже работаем над восстановлением.").trim().slice(0, 500) || "Товары этой игры временно недоступны.";
      let until = body.until ? Number(body.until) : null;
      if(!until || !isFinite(until) || until <= Date.now()) until = null;
      db.gameMaint[game] = {on: true, title: title, text: text, until: until, updated: Date.now()};
    } else {
      delete db.gameMaint[game];
    }
    saveDb();
    try{ await ghSaveNow(); }catch(e){}
    return json(res, 200, {ok: true, games: db.gameMaint});
  }

  /* ---------- блокировка способов оплаты (банков) ---------- */
  const PAY_BLOCK_KEYS = ["sbp", "ozon", "tbank"];
  function cleanPayBlocks(){
    if(!db.payBlocks || typeof db.payBlocks !== "object" || Array.isArray(db.payBlocks)) db.payBlocks = {};
    Object.keys(db.payBlocks).forEach(k => { if(PAY_BLOCK_KEYS.indexOf(k) === -1 || !db.payBlocks[k]) delete db.payBlocks[k]; });
    return db.payBlocks;
  }
  if(p === "/api/pay-blocks" && req.method === "GET"){
    return json(res, 200, {ok: true, blocks: cleanPayBlocks()});
  }
  if(p === "/api/pay-blocks" && req.method === "POST"){
    if(!adminGate(req, res, "gameMaint", false)) return;
    const body = await readBody(req);
    const method = String(body.method || "").trim().toLowerCase();
    if(PAY_BLOCK_KEYS.indexOf(method) === -1) return json(res, 400, {ok: false, error: "bad_method"});
    if(!db.payBlocks || typeof db.payBlocks !== "object" || Array.isArray(db.payBlocks)) db.payBlocks = {};
    if(body.on) db.payBlocks[method] = true; else delete db.payBlocks[method];
    cleanPayBlocks();
    saveDb();
    try{ await ghSaveNow(); }catch(e){}
    return json(res, 200, {ok: true, blocks: db.payBlocks});
  }

  /* ---------- цвет плашки Admin ---------- */
  if(p === "/api/admin-badge" && req.method === "GET"){
    return json(res, 200, {ok: true, color: db.adminBadge || "original"});
  }
  if(p === "/api/admin-badge" && req.method === "POST"){
    if(!adminGate(req, res, "badgesGlobal", false)) return;
    const body = await readBody(req);
    const color = String(body.color || "").trim().toLowerCase();
    if(!/^[a-z0-9-]{1,40}$/.test(color)) return json(res, 400, {ok: false, error: "bad_color"});
    db.adminBadge = color;
    saveDb();
    try{ await ghSaveNow(); }catch(e){}
    return json(res, 200, {ok: true, color: db.adminBadge});
  }

  /* ---------- цвет плашки Helper ---------- */
  if(p === "/api/helper-badge" && req.method === "GET"){
    return json(res, 200, {ok: true, color: db.helperBadge || "original"});
  }
  if(p === "/api/helper-badge" && req.method === "POST"){
    if(!adminGate(req, res, "badgesGlobal", false)) return;
    const body = await readBody(req);
    const color = String(body.color || "").trim().toLowerCase();
    if(!/^[a-z0-9-]{1,40}$/.test(color)) return json(res, 400, {ok: false, error: "bad_color"});
    db.helperBadge = color;
    saveDb();
    try{ await ghSaveNow(); }catch(e){}
    return json(res, 200, {ok: true, color: db.helperBadge});
  }

  /* ---------- роли: общие для всех браузеров ---------- */
  if(p === "/api/roles" && req.method === "GET"){
    if(!db.roles || typeof db.roles !== "object" || Array.isArray(db.roles)) db.roles = {};
    return json(res, 200, {ok: true, roles: db.roles});
  }
  if(p === "/api/roles/set" && req.method === "POST"){
    if(!isAdmin(req)) return json(res, 401, {ok: false, error: "unauthorized"});
    const reqLv = reqAdminLevel(req);
    if(reqLv < 4) return json(res, 403, {ok: false, error: "forbidden", level: reqLv});
    const body = await readBody(req);
    const uid = String(body.uid || "").replace(/\D/g, "");
    if(!/^\d{5,12}$/.test(uid)) return json(res, 400, {ok: false, error: "bad_uid"});
    const rawRole = body.role;
    const role = (rawRole === "helper" || rawRole === "admin") ? rawRole : null;
    if(!db.roles || typeof db.roles !== "object" || Array.isArray(db.roles)) db.roles = {};
    const PROTECTED = {"970123": true, "955724": true};
    const prev = db.roles[uid] || {};
    const prevRole = prev.role || null;
    const prevLv = roleAdminLevel(uid, prev);
    if(PROTECTED[uid] && role !== "admin"){
      return json(res, 400, {ok: false, error: "owner_protected", roles: db.roles});
    }
    if(role === "admin"){
      if(reqLv < 5) return json(res, 403, {ok: false, error: "forbidden_role", level: reqLv});
    } else if(prevRole === "admin" && reqLv < 5){
      return json(res, 403, {ok: false, error: "forbidden_role", level: reqLv});
    }
    if(reqLv < 6 && (PROTECTED[uid] || (prevRole === "admin" && prevLv >= 5))){
      return json(res, 403, {ok: false, error: "target_protected", level: reqLv});
    }
    if(reqLv < 6 && prevRole === "admin" && prevLv >= reqLv){
      return json(res, 403, {ok: false, error: "target_protected", level: reqLv});
    }
    let level = 0;
    if(role === "admin"){
      const hasLevel = typeof body.level !== "undefined" && body.level !== null && body.level !== "";
      if(hasLevel){
        const nl = Math.floor(Number(body.level));
        if(!(nl >= 1 && nl <= 6)) return json(res, 400, {ok: false, error: "bad_level"});
        level = nl;
      } else {
        level = prevRole === "admin" && prev.level ? Math.floor(Number(prev.level)) : (OWNER_ADMIN_IDS[uid] ? 6 : 1);
        if(!(level >= 1 && level <= 6)) level = 1;
      }
      if(reqLv < 6 && level > 4) return json(res, 403, {ok: false, error: "level_forbidden", level: reqLv});
    }
    const email = String(body.email || prev.email || "").trim().slice(0, 120);
    const name = String(body.name || prev.name || "").trim().slice(0, 80);
    let tgChatId = prev.tgChatId || "";
    if(typeof body.tgChatId !== "undefined" && body.tgChatId !== null){
      tgChatId = String(body.tgChatId).replace(/\s+/g, "").trim();
      if(tgChatId && !/^-?\d{5,20}$/.test(tgChatId)){
        return json(res, 400, {ok: false, error: "bad_tg_chat_id"});
      }
    }
    let badge = prev.badge || "";
    let badgeSet = prev.badgeSet || "";
    if(typeof body.badge !== "undefined" && body.badge !== null){
      badge = String(body.badge || "").trim().toLowerCase();
      if(badge && !/^[a-z0-9-]{1,40}$/.test(badge)) return json(res, 400, {ok: false, error: "bad_badge"});
    }
    if(typeof body.badgeSet !== "undefined" && body.badgeSet !== null){
      badgeSet = String(body.badgeSet || "").trim().toLowerCase();
      if(badgeSet && badgeSet !== "admin" && badgeSet !== "helper") return json(res, 400, {ok: false, error: "bad_badge_set"});
    }
    if(!role || !badge){ badge = ""; badgeSet = ""; }
    else if(!badgeSet){ badgeSet = role === "admin" ? "admin" : "helper"; }
    const base = {since: Number(prev.since) || Date.now(), updated: Date.now(), email: email, name: name, tgChatId: role === "helper" ? tgChatId : "", badge: badge, badgeSet: badgeSet, level: role === "admin" ? level : 0};
    if(role){
      db.roles[uid] = Object.assign({role: role, level: role === "admin" ? level : 0}, base);
    } else {
      db.roles[uid] = Object.assign({role: null, level: 0}, base);
    }
    saveDb();
    try{ await ghSaveNow(); }catch(e){}
    return json(res, 200, {ok: true, uid: uid, role: role, level: level, roles: db.roles});
  }

  /* ---------- профили покупателей: сохранение косметики и публичный просмотр ---------- */
  function publicProfile(uid){
    if(!db.profiles || typeof db.profiles !== "object" || Array.isArray(db.profiles)) db.profiles = {};
    const key = String(uid || "").replace(/\D/g, "");
    const p = db.profiles[key];
    if(!p) return null;
    const roles = (db.roles && typeof db.roles === "object" && !Array.isArray(db.roles)) ? db.roles : {};
    let role = (roles[key] && roles[key].role) || null;
    if(!role){
      if(key === "970123" || key === "955724") role = "admin";
      else if(key === "981427") role = "helper";
    }
    let reviewCount = 0, ratingSum = 0;
    Object.keys(db.reviews || {}).forEach(function(pid){
      (Array.isArray(db.reviews[pid]) ? db.reviews[pid] : []).forEach(function(r){
        if(String((r && r.uid) || "") === key){ reviewCount++; ratingSum += Number(r && r.stars) || 0; }
      });
    });
    return {
      uid: key,
      name: String(p.name || ("ID " + key)).slice(0, 60),
      avatar: String(p.avatar || "").slice(0, 80),
      avatarColor: String(p.avatarColor || "").slice(0, 24),
      banner: String(p.banner || "").slice(0, 80),
      frame: String(p.frame || "").slice(0, 80),
      nameColor: String(p.nameColor || "").slice(0, 80),
      bg: String(p.bg || "").slice(0, 80),
      role: role,
      level: role === "admin" ? roleAdminLevel(key, roles[key]) : 0,
      badge: String((roles[key] && roles[key].badge) || "").slice(0, 40),
      badgeSet: String((roles[key] && roles[key].badgeSet) || "").slice(0, 10),
      created: Number(p.created) || 0,
      updated: Number(p.updated) || 0,
      reviewCount: reviewCount,
      ratingAvg: reviewCount ? Math.round((ratingSum / reviewCount) * 10) / 10 : 0
    };
  }
  if(p === "/api/profile" && req.method === "GET"){
    const uid = String(url.searchParams.get("uid") || "").replace(/\D/g, "").slice(0, 12);
    if(!uid) return json(res, 400, {ok: false, error: "bad_uid"});
    const prof = publicProfile(uid);
    if(!prof) return json(res, 404, {ok: false, error: "not_found"});
    return json(res, 200, {ok: true, profile: prof});
  }
  if(p === "/api/profiles" && req.method === "GET"){
    if(!db.profiles || typeof db.profiles !== "object" || Array.isArray(db.profiles)) db.profiles = {};
    const out = {};
    Object.keys(db.profiles).slice(0, 2000).forEach(function(uid){
      const prof = publicProfile(uid);
      if(prof) out[String(uid)] = prof;
    });
    return json(res, 200, {ok: true, profiles: out});
  }
  if(p === "/api/profile" && req.method === "POST"){
    const body = await readBody(req);
    const uid = String(body.uid || "").replace(/\D/g, "").slice(0, 12);
    if(!/^\d{5,12}$/.test(uid)) return json(res, 400, {ok: false, error: "bad_uid"});
    if(!db.profiles || typeof db.profiles !== "object" || Array.isArray(db.profiles)) db.profiles = {};
    const cleanId = function(v){ return String(v == null ? "" : v).trim().replace(/[^A-Za-z0-9_~-]/g, "").slice(0, 80); };
    const rawColor = String(body.avatarColor || "").trim();
    const avatarColor = /^#[0-9a-fA-F]{3,8}$/.test(rawColor) ? rawColor : "";
    const prev = db.profiles[uid] || {};
    const name = String(body.name || prev.name || "").trim().slice(0, 60) || ("ID " + uid);
    const prof = {
      uid: uid,
      name: name,
      avatar: cleanId(body.avatar) || "a1",
      avatarColor: avatarColor,
      banner: cleanId(body.banner),
      frame: cleanId(body.frame),
      nameColor: cleanId(body.nameColor),
      bg: cleanId(body.bg),
      created: Number(prev.created) || Date.now(),
      updated: Date.now()
    };
    db.profiles[uid] = prof;
    if(prev.name !== prof.name){
      Object.keys(db.reviews || {}).forEach(function(pid){
        (Array.isArray(db.reviews[pid]) ? db.reviews[pid] : []).forEach(function(r){
          if(r && String(r.uid || "") === uid) r.author = prof.name;
        });
      });
    }
    saveDb();
    try{ await ghSaveNow(); }catch(e){}
    return json(res, 200, {ok: true, profile: publicProfile(uid)});
  }

  /* ---------- отзывы: общие для всех ---------- */
  if(p === "/api/reviews" && req.method === "GET"){
    if(!db.reviews || typeof db.reviews !== "object") db.reviews = {};
    const out = {};
    Object.keys(db.reviews).forEach(k => {
      const list = Array.isArray(db.reviews[k]) ? db.reviews[k] : [];
      out[k] = list.slice().sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
    });
    return json(res, 200, {reviews: out, clearedAt: Number(db.reviewsClearedAt) || 0});
  }

  if(p === "/api/reviews" && req.method === "POST"){
    const body = await readBody(req);
    const pid = String(body.productId || "").slice(0, 40);
    const stars = Math.max(1, Math.min(5, Math.round(Number(body.stars) || 5)));
    const text = String(body.text || "").trim().replace(/\s+/g, " ").slice(0, 1000);
    const author = String(body.author || "Покупатель").trim().slice(0, 60) || "Покупатель";
    const uid = String(body.uid || "").replace(/\D/g, "").slice(0, 20);
    const clientTs = Number(body.ts) || 0;
    if(!pid || text.length < 3) return json(res, 400, {error: "bad_review"});
    /* после общей очистки не принимаем старые отзывы из кэша/очереди старых клиентов */
    if(db.reviewsClearedAt && (!clientTs || clientTs < Number(db.reviewsClearedAt))){
      return json(res, 409, {ok: false, error: "stale_review"});
    }
    if(!db.reviews || typeof db.reviews !== "object") db.reviews = {};
    if(!Array.isArray(db.reviews[pid])) db.reviews[pid] = [];
    const now = Date.now();
    /* один отзыв от пользователя на товар */
    const already = db.reviews[pid].find(r => {
      const ruid = String(r.uid || "").replace(/\D/g, "");
      if(uid) return ruid === uid;
      if(ruid) return false;
      return String(r.author || "").trim().toLowerCase() === author.toLowerCase();
    });
    if(already) return json(res, 409, {ok: false, error: "already_reviewed", review: already});
    /* защита от повторной отправки одного и того же отзыва (без uid, старые клиенты) */
    const dup = db.reviews[pid].find(r =>
      String(r.author) === author && String(r.text) === text && (now - (Number(r.ts) || 0)) < 120000
    );
    if(dup) return json(res, 200, {ok: true, duplicate: true, review: dup});
    const rv = {
      rid: "r" + now.toString(36) + Math.floor(Math.random() * 1296).toString(36),
      uid: uid, author: author, stars: stars, text: text, ts: now
    };
    db.reviews[pid].push(rv);
    if(db.reviews[pid].length > 300) db.reviews[pid] = db.reviews[pid].slice(-300);
    saveDb();
    try{ await ghSaveNow(); }catch(e){}
    return json(res, 200, {ok: true, review: rv});
  }
  if(p === "/api/reviews" && req.method === "DELETE"){
    if(!adminGate(req, res, "badgesGlobal", true)) return;
    const body = await readBody(req);
    const pid = String(body.productId || "");
    const ts = Number(body.ts) || 0;
    if(!db.reviews || typeof db.reviews !== "object") db.reviews = {};
    if(pid && db.reviews[pid]){
      if(ts){
        const before = db.reviews[pid].length;
        db.reviews[pid] = db.reviews[pid].filter(r => Number(r.ts) !== ts);
        saveDb();
        try{ await ghSaveNow(); }catch(e){}
        return json(res, 200, {ok: true, before: before, after: db.reviews[pid].length});
      }
      delete db.reviews[pid];
      saveDb();
      try{ await ghSaveNow(); }catch(e){}
      return json(res, 200, {ok: true, cleared: pid});
    }
    if(body.all === true){
      db.reviews = {};
      db.reviewsClearedAt = Date.now();
      saveDb();
      try{ await ghSaveNow(); }catch(e){}
      return json(res, 200, {ok: true, cleared: "all", clearedAt: db.reviewsClearedAt});
    }
    return json(res, 400, {error: "bad_request"});
  }

  if(p === "/api/orders" && req.method === "GET"){
    if(!adminGate(req, res, "orders", true)) return;
    const status = url.searchParams.get("status");
    const list = status ? db.orders.filter(o => o.status === status) : db.orders;
    return json(res, 200, {orders: list.slice().sort((a,b) => (b.ts||0)-(a.ts||0))});
  }

  if(p === "/api/orders" && req.method === "POST"){
    const body = await readBody(req);
    const reqMethod = String(body.method || "sbp").trim().toLowerCase();
    if(db.payBlocks && db.payBlocks[reqMethod]){
      return json(res, 409, {error: "pay_method_blocked", method: reqMethod, message: "Способ оплаты временно заблокирован"});
    }
    const namesIn = Array.isArray(body.names) ? body.names.map(String) : [];
    for(const gid of Object.keys(db.gameMaint || {})){
      const gm = db.gameMaint[gid];
      if(!gameMaintActive(gm)) continue;
      const needle = String(gid || "").toLowerCase();
      if(needle && namesIn.some(n => n.toLowerCase().indexOf(needle) !== -1)){
        return json(res, 409, {error: "game_maintenance", game: gid, message: gm.text || "Технические работы"});
      }
    }
    const nextNum = Number(db.seq) || 1;
    db.seq = nextNum + 1;
    const method = String(body.method || "sbp").slice(0, 20);
    const idPrefix = method === "ozon" ? "OZ" : (method === "tbank" ? "TB" : "QR");
    let orderId = String(body.id || "").trim().toUpperCase();
    if(!/^(QR|OZ|TB)\d{6}$/.test(orderId) || db.orders.some(o => String(o.id) === orderId)){
      let tries = 0;
      do { orderId = idPrefix + String(Date.now() + (tries++)).slice(-6); } while(db.orders.some(o => String(o.id) === orderId));
    }
    const order = {
      id: orderId,
      num: nextNum,
      n: nextNum,
      ts: Date.now(),
      sum: Number(body.sum) || 0,
      items: Array.isArray(body.items) ? body.items : [],
      names: Array.isArray(body.names) ? body.names : [],
      user: String(body.user || "").slice(0,120),
      uid: String(body.uid || "").replace(/\D/g, "").slice(0,12),
      email: String(body.email || "").slice(0,160),
      gameId: String(body.gameId || "").slice(0,40),
      details: Array.isArray(body.details)
        ? body.details.slice(0, 12).map(function(d){
            return {
              label: String((d && d.label) || "").slice(0, 60),
              value: String((d && d.value) || "").slice(0, 200)
            };
          })
        : [],
      method: method,
      status: "created"
    };
    db.orders.push(order);
    saveDb();
    try{
      tgNotifyNewOrder(order).catch(e => console.error("tg new order notify:", e.message));
    }catch(e){ console.error("tg new order notify:", e.message); }
    return json(res, 200, {order: order});
  }

  if(p === "/api/orders/status" && req.method === "POST"){
    if(!adminGate(req, res, "ordersStatus", true)) return;
    const body = await readBody(req);
    const o = db.orders.find(x => x.id === body.id);
    if(!o) return json(res, 404, {error: "not found"});
    const allowed = ["created","paid","processing","done","cancelled"];
    if(allowed.indexOf(body.status) === -1) return json(res, 400, {error: "bad status"});
    o.status = body.status;
    o.updated = Date.now();
    saveDb();
    if(o.status === "paid") orderEmailReceipt(o);
    return json(res, 200, {order: o});
  }

  // Удаление заказов: keep — список id, которые нужно оставить
  if(p === "/api/orders/delete" && req.method === "POST"){
    if(!adminGate(req, res, "deleteOrders", true)) return;
    const body = await readBody(req);
    const keep = Array.isArray(body.keep) ? body.keep.map(String) : null;
    if(!keep) return json(res, 400, {error: "keep required"});
    const before = db.orders.length;
    db.orders = db.orders.filter(o => keep.indexOf(String(o.id)) !== -1);
    saveDb();
    try{ await ghSaveNow(); }catch(e){}
    return json(res, 200, {ok: true, before: before, after: db.orders.length, removed: before - db.orders.length});
  }

  // Отмена заявки покупателем (пока не оплачена)
  if(p === "/api/orders/cancel" && req.method === "POST"){
    const body = await readBody(req);
    const id = String(body.id || "");
    const o = db.orders.find(x => x.id === id);
    if(!o) return json(res, 404, {error: "not found"});
    if(o.status === "paid" || o.status === "done"){
      return json(res, 409, {error: "already_paid", status: o.status});
    }
    o.cancelledFrom = o.status || "created";
    o.status = "cancelled";
    o.updated = Date.now();
    saveDb();
    try{ await ghSaveNow(); }catch(e){}
    return json(res, 200, {ok: true, order: {id: o.id, status: o.status, cancelledFrom: o.cancelledFrom}});
  }

  if(p === "/api/orders/mine" && req.method === "GET"){
    const email = String(url.searchParams.get("email") || "").trim().toLowerCase();
    if(!email) return json(res, 200, {orders: []});
    const list = db.orders.filter(o => String(o.email || "").trim().toLowerCase() === email);
    return json(res, 200, {orders: list.map(o => ({
      id: o.id, num: o.num || o.n || 0, ts: o.ts, sum: o.sum,
      items: o.items || [], names: o.names || [], method: o.method || "sbp",
      status: o.status || "created", cancelledFrom: o.cancelledFrom || "", details: o.details || []
    })).sort((a,b) => (b.ts||0)-(a.ts||0))});
  }

  if(p === "/api/orders/watch" && req.method === "GET"){
    // Статусы читаются из памяти: Telegram опрашивает только серверный tgLoop
    const ids = String(url.searchParams.get("ids") || "").split(",").map(s => s.trim()).filter(Boolean);
    const list = ids.map(id => {
      const o = db.orders.find(x => x.id === id);
      return o
        ? {id: o.id, num: o.num || o.n || 0, status: o.status, updated: o.updated || o.ts || 0, sum: o.sum}
        : {id: id, num: 0, status: "missing", updated: 0};
    });
    return json(res, 200, {orders: list, serverTime: Date.now()});
  }

  if(p === "/api/order" && req.method === "GET"){
    const id = url.searchParams.get("id");
    const o = db.orders.find(x => x.id === id);
    if(!o) return json(res, 404, {error: "not found"});
    return json(res, 200, {order: {id: o.id, status: o.status, sum: o.sum, ts: o.ts, updated: o.updated || o.ts || 0, method: o.method || "sbp"}});
  }

  // Последние оплаченные покупки DemCraft (только заказы с сайта DemCraft, пришедшие в бота).
  // Публичный, без персональных данных: ник Minecraft, товар, время.
  if(p === "/api/recent-demcraft" && req.method === "GET"){
    const paidSt = {paid: 1, processing: 1, done: 1};
    const isDemCraftOrder = function(o){
      const names = Array.isArray(o.names) ? o.names : [];
      const det = Array.isArray(o.details) ? o.details : [];
      return names.some(n => /^\s*demcraft\s*[—–-]/i.test(String(n)))
        || det.some(d => d && /^\s*minecraft\s*[·•.]\s*ник\s*$/i.test(String(d.label || "")));
    };
    const items = db.orders
      .filter(o => paidSt[String(o.status || "")] && isDemCraftOrder(o))
      .sort((a, b) => (b.updated || b.ts || 0) - (a.updated || a.ts || 0))
      .slice(0, 8)
      .map(function(o){
        const det = Array.isArray(o.details) ? o.details : [];
        const nickDet = det.find(d => d && /^\s*minecraft\s*[·•.]\s*ник\s*$/i.test(String(d.label || "")));
        const nick = String((nickDet && nickDet.value) || o.user || "").trim().slice(0, 40);
        let item = String((Array.isArray(o.names) && o.names[0]) || "Покупка");
        item = item.replace(/^\s*demcraft\s*[—–-]\s*/i, "").replace(/\s*\([^()]*₽\)\s*$/i, "").trim() || "Покупка";
        const term = det.find(d => d && String(d.label || "").trim() === "Срок");
        if(term && term.value && item.indexOf("Привилегия") !== -1) item += " · " + String(term.value).slice(0, 40);
        const coins = det.find(d => d && String(d.label || "").trim() === "ДемКоины (кол-во)");
        if(coins && coins.value && item.indexOf("ДемКоины") !== -1){
          const n = Number(String(coins.value).replace(/\D/g, ""));
          if(n > 0) item = "ДемКоины ×" + n.toLocaleString("ru-RU");
        }
        return {nick: nick, item: item, ts: Number(o.updated || o.ts || 0)};
      })
      .filter(x => x.nick);
    return json(res, 200, {items: items});
  }

  if(p === "/api/chats" && req.method === "GET"){
    if(!adminGate(req, res, "chats", true)) return;
    return json(res, 200, {chats: db.chats});
  }

  if(p === "/api/chat" && req.method === "POST"){
    const body = await readBody(req);
    const key = String(body.key || "guest").slice(0,160);
    const text = String(body.text || "").slice(0,1000);
    const from = body.from === "admin" ? "admin" : "user";
    if(!text) return json(res, 400, {error: "empty"});
    if(from === "admin" && !adminGate(req, res, "chats", true)) return;
    if(from === "user" && !supOpenNow()) return json(res, 403, {error: "closed", message: "Поддержка закрыта — работаем с 9:00 до 23:00 (МСК)"});
    if(!db.chats[key]) db.chats[key] = {msgs: [], name: String(body.name || "").slice(0,80), email: key};
    const chatMsg = {from: from, text: text, ts: Date.now(), read: from === "admin"};
    if(from === "admin"){
      const uid = String(req.headers["x-admin-uid"] || body.uid || "").replace(/\D/g, "");
      chatMsg.sender = supportStaffSender(uid || "955724", String(body.name || ""), "admin");
    }
    db.chats[key].msgs.push(chatMsg);
    db.chats[key].updated = Date.now();
    saveDb();
    sseBroadcast(key, {type: "chat", key: key, chat: db.chats[key]});
    return json(res, 200, {ok: true, chat: db.chats[key]});
  }

  // Поток событий чата (Server-Sent Events) — мгновенная доставка сообщений
  if(p === "/api/chat/stream" && req.method === "GET"){
    const key = String(url.searchParams.get("key") || "").slice(0,160);
    if(!key) return json(res, 400, {error: "key required"});
tgNotifyKey = key; tgActiveKey = key;
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no"
    });
    res.write("retry: 3000\n\n");
    const client = {key: key, res: res};
    sseClients.add(client);
    const ping = setInterval(function(){ try { res.write(": ping\n\n"); } catch(e){} }, 25000);
    req.on("close", function(){ clearInterval(ping); sseClients.delete(client); });
    return;
  }

  if(p.startsWith("/api/chat/") && req.method === "GET"){
    const key = decodeURIComponent(p.slice("/api/chat/".length));
    return json(res, 200, {chat: db.chats[key] || {msgs: []}});
  }

  if(p === "/api/chat/read" && req.method === "POST"){
    if(!adminGate(req, res, "chats", true)) return;
    const body = await readBody(req);
    const c = db.chats[body.key];
    if(c) (c.msgs || []).forEach(m => { if(m.from === "user") m.read = true; });
    saveDb();
    return json(res, 200, {ok: true});
  }

  // ---------- Telegram на сервере ----------
  if(p === "/api/tg/config" && req.method === "GET"){
    if(!adminGate(req, res, "tg", true)) return;
    return json(res, 200, {token: db.tg.token ? "***" : "", chat: db.tg.chat || "", supChat: db.tg.supChat || "", configured: !!(db.tg.token && db.tg.chat)});
  }

  if(p === "/api/tg/config" && req.method === "POST"){
    if(!adminGate(req, res, "tg", true)) return;
    const body = await readBody(req);
    const nextToken = String(body.token || "").trim();
    if(nextToken && nextToken !== "***") db.tg.token = nextToken;
    if(typeof body.chat === "string") db.tg.chat = body.chat.trim();
    if(typeof body.supChat === "string") db.tg.supChat = body.supChat.trim();
    saveDb();
    return json(res, 200, {
      ok: true,
      configured: !!(db.tg.token && db.tg.chat),
      token: db.tg.token ? "***" : "",
      chat: db.tg.chat || "",
      supChat: db.tg.supChat || ""
    });
  }

  // Диагностика: состояние опроса и webhook
  if(p === "/api/tg/debug" && req.method === "GET"){
    if(!adminGate(req, res, "tg", true)) return;
    if(!db.tg.token) return json(res, 503, {error: "not configured"});
    const out = {token: db.tg.token.slice(0,8) + "..."};
    try{
      const wh = await fetch("https://api.telegram.org/bot" + db.tg.token + "/getWebhookInfo");
      const jw = await wh.json();
      out.webhook = jw && jw.result ? {url: jw.result.url, pending: jw.result.pending_update_count, error: jw.result.last_error_message || ""} : null;
    }catch(e){ out.webhook = "err: " + e.message; }
    out.updates = "getUpdates вызывается только серверным циклом";
    out.tgLastUpdate = tgLastUpdate;
    out.beat = db.tgBeat || 0;
    out.now = Date.now();
    if(url.searchParams.get("reset") === "1"){
      tgLastUpdate = 0;
      db.tgLastUpdate = 0;
      saveDb();
      out.tgLastUpdate = 0;
      out.reset = true;
    }
    return json(res, 200, out);
  }
  if(p === "/api/tg/test" && req.method === "POST"){
    if(!adminGate(req, res, "tg", true)) return;
    if(!db.tg.token || !db.tg.chat) return json(res, 400, {error: "not configured"});
    try{
      const r = await fetch("https://api.telegram.org/bot" + db.tg.token + "/sendMessage", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({chat_id: db.tg.chat, text: "<b>Проверка связи</b>\nСервер DematrixShop подключён.", parse_mode: "HTML"})
      });
      const j = await r.json();
      return json(res, 200, {ok: !!(j && j.ok), description: (j && j.description) || "ok"});
    }catch(e){ return json(res, 200, {ok: false, description: String(e.message || e)}); }
  }
  // Простая доставка: страница забирает ответы поддержки по ключу своего чата
  if(p === "/api/support/pull" && req.method === "GET"){
    const key = String(url.searchParams.get("key") || "").slice(0,160);
    const ch = db.chats[key];
    const out = {ok: true, messages: []};
    if(ch && Array.isArray(ch.msgs)){
      out.messages = ch.msgs.filter(function(m){ return m.from === "admin" && !m.pulled; });
      out.messages.forEach(function(m){ m.pulled = true; });
      if(out.messages.length) saveDb();
    }
    return json(res, 200, out);
  }

  if(p === "/api/tg/send" && req.method === "POST"){
    const body = await readBody(req);
    if(!db.tg.token || !db.tg.chat) return json(res, 503, {error: "not configured"});
    const text = String(body.text || "").slice(0, 4000);
    if(!text) return json(res, 400, {error: "empty"});
    if(body.chatKey) tgNotifyKey = String(body.chatKey);
    const primaryChat = body.sup ? (db.tg.supChat || db.tg.chat) : db.tg.chat;
    try{
      const main = await tgSendToChat(primaryChat, text, body.reply_markup);
      const copies = [];
      if(body.helpers === true || body.kind === "support"){
        const seen = new Set([String(primaryChat), String(db.tg.chat)]);
        for(const cid of helperTgChatIds()){
          if(seen.has(cid)) continue;
          seen.add(cid);
          const hr = await tgSendToChat(cid, text, null);
          copies.push({chatId: cid, ok: hr.ok, description: hr.description || ""});
        }
      }
      return json(res, 200, {ok: main.ok, message_id: main.message_id, description: main.description || "", helpers: copies});
    }catch(e){ return json(res, 500, {ok: false, error: String(e.message || e)}); }
  }

  if(p === "/api/tg/poll" && req.method === "POST"){
    if(!adminGate(req, res, "tg", true)) return;
    if(!db.tg.token) return json(res, 503, {error: "not configured"});
    return json(res, 200, {ok: true, lastUpdate: tgLastUpdate, diag: db.tgDiag || null, orders: db.orders.map(o => ({id: o.id, status: o.status}))});
  }

  // Отдача обновлений из Telegram для страницы поддержки
  // (удалено: слушателем Telegram остаётся только серверный tgLoop)

  // ---------- статика ----------
  let file = p === "/" ? "/index.html" : p;
  file = path.normalize(file).replace(/^(\.\.[\/\\])+/, "");
  const full = path.join(ROOT, file);
  if(!full.startsWith(ROOT)) return json(res, 403, {error: "forbidden"});
  fs.readFile(full, function(err, data){
    if(err){
      res.writeHead(404, {"Content-Type": "text/plain; charset=utf-8"});
      return res.end("404");
    }
    var ext = path.extname(full).toLowerCase();
    var type = MIME[ext] || "application/octet-stream";
    var isText = /\.(html|js|css|json|svg)$/.test(ext);
    var cache = ext === ".html" ? "no-cache" : "public, max-age=86400";
    var head = {"Content-Type": type, "Cache-Control": cache, "Vary": "Accept-Encoding"};
    var acceptsGzip = String(req.headers["accept-encoding"] || "").indexOf("gzip") !== -1;
    if(isText && acceptsGzip && data.length > 1024){
      zlib.gzip(data, {level: 6}, function(gerr, packed){
        if(gerr){ res.writeHead(200, head); return res.end(data); }
        head["Content-Encoding"] = "gzip";
        head["Content-Length"] = packed.length;
        res.writeHead(200, head);
        res.end(packed);
      });
      return;
    }
    res.writeHead(200, head);
    res.end(data);
  });
});

/* ================= TELEGRAM BOT: рабочая панель с кнопками ================= */
function tgMaintState(){
  if(!db.maint || typeof db.maint !== "object"){
    db.maint = {on:false, title:"Идут технические работы", text:"Мы обновляем магазин. Загляните чуть позже — всё вернётся в ближайшее время.", until:null, updated:0};
  }
  if(db.maint.until && Date.now() > Number(db.maint.until)){
    db.maint.on = false;
    db.maint.until = null;
    db.maint.updated = Date.now();
  }
  return db.maint;
}
function tgAccessRole(chatId){
  const id = String(chatId == null ? "" : chatId);
  if(!id) return null;
  if(db.tg && db.tg.chat && id === String(db.tg.chat)) return "admin";
  if(db.tg && db.tg.supChat && id === String(db.tg.supChat)) return "admin";
  if(helperTgChatIds().indexOf(id) !== -1) return "helper";
  return null;
}
function tgMenuKeyboard(role){
  const rows = role === "helper"
    ? [[{text:"💬 Поддержка"}, {text:"⚙️ Статус"}], [{text:"❓ Помощь"}]]
    : [[{text:"📊 Статистика"}, {text:"🛒 Заказы"}], [{text:"💬 Поддержка"}, {text:"🛠 Техработы"}], [{text:"⚙️ Статус"}, {text:"❓ Помощь"}]];
  return {keyboard: rows, resize_keyboard: true, is_persistent: true};
}
function tgInlineMenu(role){
  const kb = role === "helper"
    ? [[{text:"💬 Поддержка", callback_data:"nav:chats"}, {text:"⚙️ Статус", callback_data:"nav:status"}], [{text:"❓ Помощь", callback_data:"nav:help"}]]
    : [[{text:"📊 Статистика", callback_data:"nav:stats"}, {text:"🛒 Заказы", callback_data:"nav:orders"}], [{text:"💬 Поддержка", callback_data:"nav:chats"}, {text:"🛠 Техработы", callback_data:"nav:maint"}], [{text:"⚙️ Статус", callback_data:"nav:status"}, {text:"❓ Помощь", callback_data:"nav:help"}]];
  return {inline_keyboard: kb};
}
function tgFmtDate(ts){
  if(!ts) return "—";
  try{ return new Date(Number(ts)).toLocaleString("ru-RU", {timeZone:"Europe/Moscow", day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit"}); }
  catch(e){ try{ return new Date(Number(ts)).toLocaleString("ru-RU"); }catch(e2){ return "—"; } }
}
function tgMoney(n){ return (Number(n) || 0).toLocaleString("ru-RU") + " ₽"; }
function tgEscHtml(s){ return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function tgStatsData(){
  const orders = Array.isArray(db.orders) ? db.orders : [];
  const counts = {created:0, paid:0, processing:0, done:0, cancelled:0};
  let sumPaid=0, sumPending=0, todaySum=0, todayPaid=0;
  const mskNow = new Date(Date.now() + 3*3600000);
  const dayStart = Date.UTC(mskNow.getUTCFullYear(), mskNow.getUTCMonth(), mskNow.getUTCDate()) - 3*3600000;
  orders.forEach(o => {
    const st = o.status || "created";
    if(counts[st] === undefined) counts[st] = 0;
    counts[st]++;
    const sum = Number(o.sum) || 0;
    if(st === "paid" || st === "done"){
      sumPaid += sum;
      if((Number(o.ts) || 0) >= dayStart){ todaySum += sum; todayPaid++; }
    } else if(st === "created" || st === "processing"){
      sumPending += sum;
    }
  });
  let chatCount=0, msgs=0, unread=0;
  Object.keys(db.chats || {}).forEach(k => {
    const th = db.chats[k] || {};
    const list = Array.isArray(th.msgs) ? th.msgs : [];
    if(!list.length && !th.name) return;
    chatCount++;
    msgs += list.length;
    list.forEach(m => { if(m.from === "user" && !m.read) unread++; });
  });
  let reviews=0, reviewSum=0;
  Object.keys(db.reviews || {}).forEach(pid => {
    (Array.isArray(db.reviews[pid]) ? db.reviews[pid] : []).forEach(r => {
      reviews++;
      reviewSum += Number(r.stars) || 0;
    });
  });
  let helpers=0;
  Object.keys(db.roles || {}).forEach(uid => { if((db.roles[uid] || {}).role === "helper") helpers++; });
  const paidCount = counts.paid + counts.done;
  return {orderCount: orders.length, counts, sumPaid, sumPending, todaySum, todayPaid, avg: paidCount ? Math.round(sumPaid / paidCount) : 0, chatCount, msgs, unread, reviews, reviewAvg: reviews ? reviewSum / reviews : 0, helpers};
}
function tgStatusMeta(st){
  const map = {
    created: {icon:"⌛", label:"Ждёт проверки"},
    paid: {icon:"✅", label:"Оплачен"},
    processing: {icon:"⏳", label:"В работе"},
    done: {icon:"📦", label:"Выдан"},
    cancelled: {icon:"❌", label:"Отменён"}
  };
  return map[st] || map.created;
}
function tgStatsMessage(role){
  const s = tgStatsData();
  const m = tgMaintState();
  if(role === "helper"){
    return ["📊 <b>Статистика поддержки</b>", "———————————————", "💬 Диалогов: <b>" + s.chatCount + "</b>", "🔴 Непрочитано: <b>" + s.unread + "</b>", "✉️ Сообщений: <b>" + s.msgs + "</b>", "🛠 Техработы: <b>" + (m.on ? "включены" : "выключены") + "</b>", "", "Обновлено: " + tgFmtDate(Date.now())].join("\n");
  }
  return [
    "📊 <b>Статистика магазина</b>",
    "<i>" + tgFmtDate(Date.now()) + "</i>",
    "———————————————",
    "🧾 Заказов: <b>" + s.orderCount + "</b>",
    "⏳ Ждут проверки: <b>" + s.counts.created + "</b> · в работе: <b>" + s.counts.processing + "</b>",
    "✅ Оплачено: <b>" + s.counts.paid + "</b> · выдано: <b>" + s.counts.done + "</b> · отменено: <b>" + s.counts.cancelled + "</b>",
    "💰 Сегодня: <b>" + tgMoney(s.todaySum) + "</b> (" + s.todayPaid + " оплат)",
    "💰 Всего: <b>" + tgMoney(s.sumPaid) + "</b> · средний чек: <b>" + tgMoney(s.avg) + "</b>",
    "⏳ В ожидании: <b>" + tgMoney(s.sumPending) + "</b>",
    "💬 Обращений: <b>" + s.chatCount + "</b>" + (s.unread ? " · новых <b>" + s.unread + "</b>" : ""),
    "⭐ Отзывов: <b>" + s.reviews + "</b>" + (s.reviews ? " · средняя <b>" + s.reviewAvg.toFixed(1).replace(".", ",") + "</b>" : ""),
    "👥 Хелперов: <b>" + s.helpers + "</b>",
    "🛠 Техработы: <b>" + (m.on ? "включены" : "выключены") + "</b>"
  ].join("\n");
}
function tgOrdersMessage(filter){
  filter = filter || "all";
  const labels = {all:"Все заявки", created:"Ждут проверки", paid:"Оплачены", processing:"В работе", done:"Выдано", cancelled:"Отменены"};
  let list = (db.orders || []).slice().sort((a,b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  if(filter !== "all") list = list.filter(o => (o.status || "created") === filter);
  const total = list.length;
  list = list.slice(0, 8);
  const lines = ["🛒 <b>" + (labels[filter] || "Заказы") + "</b>", "———————————————"];
  if(!list.length){
    lines.push("Заявок нет.");
    return lines.join("\n");
  }
  list.forEach(o => {
    const meta = tgStatusMeta(o.status || "created");
    const num = "#" + String(o.num || o.n || "?");
    const items = Array.isArray(o.names) && o.names.length ? (" · " + tgEscHtml(String(o.names[0]).slice(0, 45))) : "";
    lines.push(meta.icon + " <b>" + num + "</b> · " + meta.label + " · <b>" + tgMoney(o.sum) + "</b>");
    lines.push("   <code>" + tgEscHtml(o.id) + "</code> · " + tgEscHtml(o.user || "—") + items);
  });
  if(total > list.length) lines.push("", "Показаны последние " + list.length + " из " + total + ".");
  lines.push("", "Нажмите кнопку под сообщением, чтобы изменить статус.");
  return lines.join("\n");
}
function tgOrdersKeyboard(filter){
  filter = filter || "all";
  const rows = [];
  const filters = [
    {id:"all", text:"Все"}, {id:"created", text:"Ждут"},
    {id:"paid", text:"Оплачены"}, {id:"cancelled", text:"Отменены"}
  ];
  rows.push(filters.slice(0, 2).map(f => ({text:(filter === f.id ? "• " : "") + f.text, callback_data:"nav:orders:" + f.id})));
  rows.push(filters.slice(2, 4).map(f => ({text:(filter === f.id ? "• " : "") + f.text, callback_data:"nav:orders:" + f.id})));
  let list = (db.orders || []).slice().sort((a,b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  if(filter !== "all") list = list.filter(o => (o.status || "created") === filter);
  list.slice(0, 5).forEach(o => {
    const st = o.status || "created";
    const num = "#" + String(o.num || o.n || "?");
    if(st === "created"){
      rows.push([{text:"✅ Оплачен " + num, callback_data:"ordp:ok:" + o.id + ":" + filter}, {text:"❌ Отмена " + num, callback_data:"ordp:no:" + o.id + ":" + filter}]);
    } else if(st === "paid" || st === "processing"){
      rows.push([{text:"📦 Выдан " + num, callback_data:"ordp:done:" + o.id + ":" + filter}, {text:"❌ Отмена " + num, callback_data:"ordp:no:" + o.id + ":" + filter}]);
    }
  });
  rows.push([{text:"🔄 Обновить", callback_data:"nav:orders:" + filter}, {text:"🏠 Меню", callback_data:"nav:menu"}]);
  return {inline_keyboard: rows};
}
function tgChatKeys(){
  const chats = db.chats || {};
  return Object.keys(chats).sort((a,b) => (Number(chats[b] && chats[b].updated) || 0) - (Number(chats[a] && chats[a].updated) || 0));
}
function tgChatsMessage(){
  const chats = db.chats || {};
  const keys = tgChatKeys();
  const s = tgStatsData();
  const lines = ["💬 <b>Поддержка покупателей</b>", "———————————————", "Диалогов: <b>" + s.chatCount + "</b> · непрочитано: <b>" + s.unread + "</b>", ""];
  if(!keys.length){
    lines.push("Обращений пока нет.");
    return lines.join("\n");
  }
  keys.slice(0, 6).forEach(k => {
    const th = chats[k] || {};
    const msgs = Array.isArray(th.msgs) ? th.msgs : [];
    const last = msgs.length ? msgs[msgs.length - 1] : null;
    const un = msgs.filter(m => m.from === "user" && !m.read).length;
    lines.push((un ? "🔴" : "⚪") + " <b>" + tgEscHtml(th.name || k) + "</b>" + (un ? " · новых: <b>" + un + "</b>" : ""));
    if(last) lines.push("   <i>" + tgEscHtml(String(last.text || "").slice(0, 80)) + "</i> · " + tgFmtDate(last.ts || th.updated));
  });
  if(keys.length > 6) lines.push("", "Ещё диалогов: " + (keys.length - 6));
  lines.push("", "Выберите диалог кнопкой ниже и напишите ответ следующим сообщением.");
  return lines.join("\n");
}
function tgChatsKeyboard(){
  const chats = db.chats || {};
  const keys = tgChatKeys();
  const rows = [];
  keys.slice(0, 8).forEach((k, i) => {
    const th = chats[k] || {};
    const msgs = Array.isArray(th.msgs) ? th.msgs : [];
    const un = msgs.filter(m => m.from === "user" && !m.read).length;
    let label = "💬 " + String(th.name || k).slice(0, 30) + (un ? " (" + un + ")" : "");
    if(label.length > 60) label = label.slice(0, 59) + "…";
    rows.push([{text:label, callback_data:"chatpick:" + i}]);
  });
  rows.push([{text:"🔄 Обновить", callback_data:"nav:chats"}, {text:"🏠 Меню", callback_data:"nav:menu"}]);
  return {inline_keyboard: rows};
}
function tgMaintMessage(){
  const m = tgMaintState();
  const lines = ["🛠 <b>Технические работы</b>", "———————————————", "Сейчас: <b>" + (m.on ? "включены" : "выключены") + "</b>", "Заголовок: " + tgEscHtml(m.title || ""), "Сообщение: " + tgEscHtml(m.text || "")];
  if(m.on && m.until) lines.push("Автовыключение: " + tgFmtDate(m.until));
  if(m.on) lines.push("Покупатели видят заглушку на сайте.");
  return lines.join("\n");
}
function tgMaintKeyboard(){
  const m = tgMaintState();
  return {inline_keyboard: [
    [m.on ? {text:"✅ Выключить заглушку", callback_data:"nav:maint:off"} : {text:"🛠 Включить заглушку", callback_data:"nav:maint:on"}],
    [{text:"🔄 Обновить", callback_data:"nav:maint"}, {text:"🏠 Меню", callback_data:"nav:menu"}]
  ]};
}
function tgStatusMessage(role){
  const s = tgStatsData();
  const m = tgMaintState();
  const lines = [
    "⚙️ <b>Статус системы</b>",
    "———————————————",
    "🤖 Бот: <b>работает</b>",
    "🔄 Опрос Telegram: " + (db.tgBeat && Date.now() - db.tgBeat < 60000 ? "активен" : "нет данных") + " · " + tgFmtDate(db.tgBeat || Date.now()),
    "🛠 Техработы: <b>" + (m.on ? "включены" : "выключены") + "</b>",
    "💬 Поддержка: <b>" + s.chatCount + "</b> диалогов · непрочитано <b>" + s.unread + "</b>"
  ];
  if(role === "admin"){
    lines.push("🧾 Заказов: <b>" + s.orderCount + "</b> · ждут: <b>" + s.counts.created + "</b>");
    lines.push("💰 Выручка: сегодня <b>" + tgMoney(s.todaySum) + "</b> · всего <b>" + tgMoney(s.sumPaid) + "</b>");
    lines.push("⭐ Отзывов: <b>" + s.reviews + "</b>" + (s.reviews ? " · средняя <b>" + s.reviewAvg.toFixed(1).replace(".", ",") + "</b>" : ""));
    lines.push("👥 Хелперов: <b>" + s.helpers + "</b>");
  }
  lines.push("", "Chat ID: <code>" + tgEscHtml(String((db.tg && db.tg.chat) || "—")) + "</code>");
  return lines.join("\n");
}
function tgHelpMessage(role){
  const lines = ["🤖 <b>DematrixShop — панель управления</b>", "———————————————"];
  if(role === "admin"){
    lines.push("📊 <b>Статистика</b> — заказы, выручка, отзывы, поддержка", "🛒 <b>Заказы</b> — список заявок с кнопками статусов", "💬 <b>Поддержка</b> — диалоги покупателей и ответы", "🛠 <b>Техработы</b> — включение и выключение заглушки", "⚙️ <b>Статус</b> — состояние бота и канала", "❓ <b>Помощь</b> — эта справка");
  } else {
    lines.push("💬 <b>Поддержка</b> — диалоги покупателей и ответы", "⚙️ <b>Статус</b> — состояние поддержки", "❓ <b>Помощь</b> — эта справка");
  }
  lines.push("", "<b>Команды:</b>", "/start /menu — открыть панель", "/stats — статистика", "/orders [all|created|paid|processing|done|cancelled] — заказы", "/find <номер или код> — найти заказ", "/chats — обращения покупателей", "/maint — техработы", "/status — статус", "/ping — проверка связи", "/id — Chat ID");
  lines.push("", "Ответ покупателю: выберите диалог в «Поддержке» и напишите текст следующим сообщением.");
  return lines.join("\n");
}
function tgMainPanelText(role){
  return "🤖 <b>Панель управления DematrixShop</b>\n———————————————\nВыберите раздел кнопками внизу.\n\nДоступ: " + (role === "admin" ? "администратор — заказы, статистика, поддержка, техработы." : "хелпер — обращения покупателей и статус.");
}
function tgOrderCard(o){
  const meta = tgStatusMeta(o.status || "created");
  const method = o.method === "ozon" ? "Озон Банк" : (o.method === "sbp" ? "СБП" : "Т-Банк");
  const lines = [
    meta.icon + " <b>Заказ #" + String(o.num || o.n || "?") + "</b>",
    "———————————————",
    "Статус: <b>" + meta.label + "</b>",
    "Сумма: <b>" + tgMoney(o.sum) + "</b>",
    "Код: <code>" + tgEscHtml(o.id) + "</code>",
    "Создан: " + tgFmtDate(o.ts),
    "Покупатель: " + tgEscHtml(o.user || "—"),
    "Почта: " + tgEscHtml(o.email || "—"),
    "Способ: " + method
  ];
  if(Array.isArray(o.names) && o.names.length) lines.push("Товары: " + tgEscHtml(o.names.join(", ").slice(0, 300)));
  if(o.gameId) lines.push("Game ID: <code>" + tgEscHtml(o.gameId) + "</code>");
  if(Array.isArray(o.details) && o.details.length){
    o.details.slice(0, 6).forEach(d => lines.push("• " + tgEscHtml(d.label || "") + ": " + tgEscHtml(d.value || "")));
  }
  return lines.join("\n");
}
function tgOrderCardKeyboard(o){
  const id = o.id;
  const st = o.status || "created";
  const rows = [];
  if(st === "created"){
    rows.push([{text:"✅ Оплата получена", callback_data:"ordp:ok:" + id + ":single"}, {text:"❌ Отменить", callback_data:"ordp:no:" + id + ":single"}]);
  } else if(st === "paid" || st === "processing"){
    rows.push([{text:"⏳ В работе", callback_data:"ordp:work:" + id + ":single"}, {text:"📦 Выдано", callback_data:"ordp:done:" + id + ":single"}]);
    rows.push([{text:"❌ Отменить заказ", callback_data:"ordp:no:" + id + ":single"}]);
  } else {
    rows.push([{text:"🔄 Обновить", callback_data:"nav:find:" + id}]);
  }
  rows.push([{text:"🛒 Все заказы", callback_data:"nav:orders:all"}, {text:"🏠 Меню", callback_data:"nav:menu"}]);
  return {inline_keyboard: rows};
}
function tgFindOrders(query){
  const q = String(query || "").trim().replace(/^#/, "");
  if(!q) return [];
  const ql = q.toLowerCase();
  const orders = (db.orders || []).slice().sort((a,b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  let list = orders.filter(o => String(o.id || "").toLowerCase() === ql || String(o.num || o.n || "") === q);
  if(!list.length){
    list = orders.filter(o => String(o.id || "").toLowerCase().indexOf(ql) !== -1 || String(o.user || "").toLowerCase().indexOf(ql) !== -1 || String(o.email || "").toLowerCase().indexOf(ql) !== -1);
  }
  return list;
}
function tgApplyOrderAction(o, act){
  if(!o) return {changed:false, answer:"Заказ не найден"};
  if(act === "ok"){ o.status = "paid"; o.updated = Date.now(); orderEmailReceipt(o); return {changed:true, answer:"Оплата подтверждена — " + o.id}; }
  if(act === "work"){ o.status = "processing"; o.updated = Date.now(); return {changed:true, answer:"В работе — " + o.id}; }
  if(act === "done"){ o.status = "done"; o.updated = Date.now(); return {changed:true, answer:"Выдано — " + o.id}; }
  if(act === "no"){ o.cancelledFrom = o.status || "created"; o.status = "cancelled"; o.updated = Date.now(); return {changed:true, answer:"Заказ отменён — " + o.id}; }
  return {changed:false, answer:"Неизвестное действие"};
}
async function tgBotHandleCommand(msg){
  const text = String(msg.text || "").trim();
  const chatId = msg.chat && msg.chat.id;
  if(!chatId || !text) return false;
  const cmd = text.charAt(0) === "/" ? text.split(/\s+/)[0].toLowerCase().replace(/@.*$/, "") : "";
  const low = text.toLowerCase();
  const plain = low.replace(/[📊🛒💬🛠⚙️❓]/g, "").trim();
  const menuWord = ["статистика","заказы","поддержка","техработы","статус","помощь"].indexOf(plain) !== -1;
  const isMenuText = /^(📊|🛒|💬|🛠|⚙|❓)/.test(text) || menuWord;
  if(!cmd && !isMenuText) return false;
  const access = tgAccessRole(chatId);
  const send = (t, kb) => tgApi("sendMessage", {chat_id: chatId, text: t, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: kb || undefined});
  if(cmd === "/id"){
    await send("Chat ID: <code>" + chatId + "</code>");
    return true;
  }
  if(!access){
    await send("⛔ <b>Доступ ограничен</b>\nЭто закрытый бот магазина. Ваш Chat ID: <code>" + chatId + "</code>\nПередайте его администратору, чтобы подключить уведомления.");
    return true;
  }
  const admin = access === "admin";
  const needAdmin = async () => {
    if(!admin){ await send("⛔ Раздел доступен только администратору."); return false; }
    return true;
  };
  if(cmd === "/start" || cmd === "/menu" || cmd === "/panel"){
    await send(tgMainPanelText(access), tgMenuKeyboard(access));
    return true;
  }
  if(cmd === "/help" || /^(❓|помощ)/.test(low)){
    await send(tgHelpMessage(access), tgMenuKeyboard(access));
    return true;
  }
  if(cmd === "/stats" || /^(📊|статистик)/.test(low)){
    if(!(await needAdmin())) return true;
    await send(tgStatsMessage("admin"), tgInlineMenu("admin"));
    return true;
  }
  if(cmd === "/orders" || /^(🛒|заказ)/.test(low)){
    if(!(await needAdmin())) return true;
    let filter = "all";
    if(cmd === "/orders"){
      const arg = (text.split(/\s+/)[1] || "").toLowerCase();
      const map = {all:"all", new:"created", created:"created", waiting:"created", paid:"paid", processing:"processing", work:"processing", done:"done", cancelled:"cancelled", cancel:"cancelled"};
      filter = map[arg] || "all";
    }
    await send(tgOrdersMessage(filter), tgOrdersKeyboard(filter));
    return true;
  }
  if(cmd === "/find" || cmd === "/order"){
    if(!(await needAdmin())) return true;
    const q = text.replace(/^\/\w+(?:@\S+)?\s*/, "").trim();
    if(!q){ await send("Укажите номер или код заказа: <code>/find 12</code> или <code>/find QR123456</code>"); return true; }
    const list = tgFindOrders(q);
    if(!list.length){
      await send("Заказ не найден: <code>" + tgEscHtml(q) + "</code>", {inline_keyboard:[[{text:"🛒 Все заказы", callback_data:"nav:orders:all"}, {text:"🏠 Меню", callback_data:"nav:menu"}]]});
      return true;
    }
    if(list.length === 1){ await send(tgOrderCard(list[0]), tgOrderCardKeyboard(list[0])); return true; }
    const rows = list.slice(0, 8).map(o => [{text: ("#" + String(o.num || o.n || "?") + " · " + String(o.user || o.id)).slice(0, 60), callback_data:"nav:find:" + o.id}]);
    rows.push([{text:"🏠 Меню", callback_data:"nav:menu"}]);
    await send("🔎 <b>Найдено заказов: " + list.length + "</b>\nВыберите нужный:", {inline_keyboard: rows});
    return true;
  }
  if(cmd === "/chats" || /^(💬|поддержк)/.test(low)){
    await send(tgChatsMessage(), tgChatsKeyboard());
    return true;
  }
  if(cmd === "/maint" || /^(🛠|техработ)/.test(low)){
    if(!(await needAdmin())) return true;
    await send(tgMaintMessage(), tgMaintKeyboard());
    return true;
  }
  if(cmd === "/status" || /^(⚙|статус)/.test(low)){
    await send(tgStatusMessage(access), tgInlineMenu(access));
    return true;
  }
  if(cmd === "/ping"){
    await send("✅ <b>Бот на связи</b>\n" + tgFmtDate(Date.now()), tgMenuKeyboard(access));
    return true;
  }
  if(cmd){
    await send("Неизвестная команда. Откройте /start — там кнопки и список команд.", tgMenuKeyboard(access));
    return true;
  }
  return false;
}
async function tgBotPoll(){
  if(!db.tg.token) return;
  db.tgBeat = Date.now();
  let r;
  try{
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 8000);
    r = await fetch("https://api.telegram.org/bot" + db.tg.token + "/getUpdates?offset=" + (tgLastUpdate + 1) + "&timeout=0&limit=20&allowed_updates=%5B%22callback_query%22%2C%22message%22%5D", {signal: controller.signal}).finally(() => clearTimeout(t));
  }catch(e){ return; }
  let j;
  try{ j = await r.json(); }catch(e){ return; }
  if(!j || !j.ok || !Array.isArray(j.result)){
    db.tgDiag = {callErr: String((j && (j.description || j.error_code)) || "нет ответа").slice(0, 120), at: Date.now()};
    return;
  }
  let changed = false;
  for(const up of j.result){
    if(up.update_id > tgLastUpdate) tgLastUpdate = up.update_id;
    const msg = up.message;
    if(msg){
      db.tgDiag = {text: String(msg.text || "").slice(0, 60), reply: !!(msg.reply_to_message && msg.reply_to_message.text), chatId: msg.chat && msg.chat.id, at: Date.now()};
      if(msg.text){
        let isCmd = false;
        try{ isCmd = (await tgBotHandleCommand(msg)) || false; }catch(e){ console.error("telegram command:", e.message); }
        if(isCmd) continue;
        const access = tgAccessRole(msg.chat && msg.chat.id);
        if(!access) continue;
        let who = "";
        if(msg.reply_to_message && msg.reply_to_message.text){
          const src = String(msg.reply_to_message.text).replace(/<[^>]*>/g, "");
          const mm = src.match(/От:\s*([^\n]+)/);
          if(mm) who = mm[1].trim();
        }
        let key = null;
        if(tgNotifyKey && db.chats[tgNotifyKey]) key = tgNotifyKey;
        if(!key && tgActiveKey && db.chats[tgActiveKey]) key = tgActiveKey;
        if(!key && who){
          const wl = who.toLowerCase();
          Object.keys(db.chats || {}).forEach(k => {
            if(key) return;
            const th = db.chats[k] || {};
            if(th.name === who) key = k;
            else if(String(k).toLowerCase() === wl) key = k;
          });
        }
        if(!key){
          let best = null, bestTs = 0;
          Object.keys(db.chats || {}).forEach(k => {
            const th = db.chats[k] || {};
            const msgs = Array.isArray(th.msgs) ? th.msgs : [];
            if(!msgs.length) return;
            const last = msgs[msgs.length - 1];
            const ts = (last && last.ts) || th.updated || 0;
            if(last && last.from === "user" && ts > bestTs){ bestTs = ts; best = k; }
          });
          key = best;
        }
        db.tgDiag = {text: String(msg.text || "").slice(0, 60), who: who, key: key || "", at: Date.now()};
        if(key && db.chats[key]){
          if(!Array.isArray(db.chats[key].msgs)) db.chats[key].msgs = [];
          db.chats[key].msgs.push({from:"admin", text:String(msg.text), ts:Date.now(), read:true});
          db.chats[key].updated = Date.now();
          changed = true;
          sseBroadcast(key, {type:"chat", key:key, chat:db.chats[key]});
          await ghSaveNow();
        }
        continue;
      }
      continue;
    }
    const cq = up.callback_query;
    if(!cq || !cq.data) continue;
    const cqChatId = cq.message && cq.message.chat && cq.message.chat.id;
    const access = tgAccessRole(cqChatId);
    if(!access){
      await tgApi("answerCallbackQuery", {callback_query_id: cq.id, text:"Нет доступа", show_alert:true});
      continue;
    }
    const parts = String(cq.data).split(":");
    if(parts[0] === "ord" || parts[0] === "ordp"){
      if(access !== "admin"){
        await tgApi("answerCallbackQuery", {callback_query_id: cq.id, text:"Только администратор", show_alert:true});
        continue;
      }
      const panelMode = parts[0] === "ordp";
      const act = parts[1], id = parts[2], filter = parts[3] || "";
      const o = db.orders.find(x => x.id === id);
      const res = tgApplyOrderAction(o, act);
      if(o && res.changed) changed = true;
      await tgApi("answerCallbackQuery", {callback_query_id: cq.id, text: res.answer});
      if(cq.message && o){
        if(panelMode){
          const isSingle = filter === "single";
          const text = isSingle ? tgOrderCard(o) : tgOrdersMessage(filter || "all");
          const kb = isSingle ? tgOrderCardKeyboard(o) : tgOrdersKeyboard(filter || "all");
          await tgApi("editMessageText", {chat_id: cqChatId, message_id: cq.message.message_id, text: text, parse_mode:"HTML", disable_web_page_preview:true, reply_markup: kb});
        } else {
          const stamp = {paid:"\n\n✅ ОПЛАЧЕН", processing:"\n\n⏳ В РАБОТЕ", done:"\n\n📦 ВЫДАНО", cancelled:"\n\n❌ ОТМЕНЁН"}[o.status] || "\n\n⌛ ОЖИДАЕТ";
          const base = String(cq.message.text || "").split("\n\n✅")[0].split("\n\n❌")[0].split("\n\n⏳")[0].split("\n\n📦")[0];
          const kb = (o.status === "cancelled" || o.status === "done") ? {inline_keyboard: []} : {inline_keyboard: [
            [{text:"✅ Оплата получена", callback_data:"ord:ok:" + id}, {text:"⏳ В работе", callback_data:"ord:work:" + id}],
            [{text:"📦 Выдано", callback_data:"ord:done:" + id}, {text:"❌ Отменить", callback_data:"ord:no:" + id}]
          ]};
          await tgApi("editMessageText", {chat_id: cqChatId, message_id: cq.message.message_id, text: base + stamp, parse_mode:"HTML", disable_web_page_preview:true, reply_markup: kb});
        }
      }
      continue;
    }
    if(parts[0] === "chatpick"){
      const idx = parseInt(parts[1], 10);
      const keys = tgChatKeys();
      const key = keys[idx];
      if(!key || !db.chats[key]){
        await tgApi("answerCallbackQuery", {callback_query_id: cq.id, text:"Чат не найден", show_alert:true});
        continue;
      }
      tgNotifyKey = key;
      tgActiveKey = key;
      const th = db.chats[key] || {};
      const msgs = Array.isArray(th.msgs) ? th.msgs : [];
      const last = msgs[msgs.length - 1] || null;
      await tgApi("answerCallbackQuery", {callback_query_id: cq.id, text:"Чат выбран"});
      await tgApi("sendMessage", {chat_id: cqChatId, text:"💬 <b>Диалог выбран: " + tgEscHtml(th.name || key) + "</b>\n" + (last ? "Последнее сообщение: <i>" + tgEscHtml(String(last.text || "").slice(0, 300)) + "</i>\n" : "Сообщений пока нет.\n") + "\nНапишите ответ следующим сообщением — он уйдёт покупателю в чат на сайте.", parse_mode:"HTML", disable_web_page_preview:true, reply_markup:{inline_keyboard:[[{text:"← Все обращения", callback_data:"nav:chats"}]]}});
      continue;
    }
    if(parts[0] === "nav"){
      const action = parts[1] || "menu";
      const arg = parts[2] || "";
      const adminOnly = ["stats", "orders", "maint", "find"];
      if(adminOnly.indexOf(action) !== -1 && access !== "admin"){
        await tgApi("answerCallbackQuery", {callback_query_id: cq.id, text:"Раздел доступен только администратору", show_alert:true});
        continue;
      }
      let text = "", kb = null, toast = "Обновлено";
      if(action === "menu" || action === "start"){
        text = tgMainPanelText(access); kb = tgInlineMenu(access);
      } else if(action === "stats"){
        text = tgStatsMessage(access); kb = tgInlineMenu(access);
      } else if(action === "orders"){
        const filter = ["all","created","paid","processing","done","cancelled"].indexOf(arg) !== -1 ? arg : "all";
        text = tgOrdersMessage(filter); kb = tgOrdersKeyboard(filter);
      } else if(action === "find"){
        const o = db.orders.find(x => x.id === arg);
        if(o){ text = tgOrderCard(o); kb = tgOrderCardKeyboard(o); }
        else { text = "Заказ не найден."; kb = {inline_keyboard:[[{text:"🛒 Все заказы", callback_data:"nav:orders:all"}, {text:"🏠 Меню", callback_data:"nav:menu"}]]}; }
      } else if(action === "chats"){
        text = tgChatsMessage(); kb = tgChatsKeyboard();
      } else if(action === "maint"){
        if(arg === "on" || arg === "off"){
          const m = tgMaintState();
          m.on = arg === "on";
          if(!m.title) m.title = "Идут технические работы";
          if(!m.text) m.text = "Мы обновляем магазин. Загляните чуть позже — всё вернётся в ближайшее время.";
          if(!m.on) m.until = null;
          m.updated = Date.now();
          saveDb();
          try{ await ghSaveNow(); }catch(e){}
          changed = true;
          toast = m.on ? "Заглушка включена для посетителей" : "Заглушка выключена";
        }
        text = tgMaintMessage(); kb = tgMaintKeyboard();
      } else if(action === "status"){
        text = tgStatusMessage(access); kb = tgInlineMenu(access);
      } else if(action === "help"){
        text = tgHelpMessage(access); kb = tgInlineMenu(access);
      } else {
        text = tgHelpMessage(access); kb = tgInlineMenu(access); toast = "Меню";
      }
      await tgApi("answerCallbackQuery", {callback_query_id: cq.id, text: toast});
      if(cq.message && text){
        try{ await tgApi("editMessageText", {chat_id: cqChatId, message_id: cq.message.message_id, text: text, parse_mode:"HTML", disable_web_page_preview:true, reply_markup: kb}); }catch(e){}
      } else if(text){
        await tgApi("sendMessage", {chat_id: cqChatId, text: text, parse_mode:"HTML", disable_web_page_preview:true, reply_markup: kb});
      }
      continue;
    }
  }
  if(j.result.length){ tgSaveOffset(); }
  if(changed){ await ghSaveNow(); }
}
async function tgBotInit(){
  if(!db.tg.token) return;
  try{
    await tgApi("setMyCommands", {commands:[
      {command:"start", description:"Открыть панель управления"},
      {command:"menu", description:"Меню разделов"},
      {command:"stats", description:"Статистика магазина"},
      {command:"orders", description:"Последние заказы"},
      {command:"find", description:"Найти заказ по номеру или коду"},
      {command:"chats", description:"Обращения покупателей"},
      {command:"maint", description:"Технические работы"},
      {command:"status", description:"Статус системы"},
      {command:"ping", description:"Проверка связи"},
      {command:"id", description:"Показать Chat ID"}
    ]});
  }catch(e){}
  try{
    const r = await fetch("https://api.telegram.org/bot" + db.tg.token + "/getUpdates?offset=-1&limit=1&timeout=0");
    const j = await r.json();
    if(j && j.ok && Array.isArray(j.result) && j.result.length){
      const last = Number(j.result[j.result.length - 1].update_id) || 0;
      if(last > tgLastUpdate){ tgLastUpdate = last; db.tgLastUpdate = last; saveDb(); }
    }
  }catch(e){}
}
function tgBotLoop(){
  tgBotPoll().then(() => setTimeout(tgBotLoop, 2000)).catch(() => setTimeout(tgBotLoop, 3000));
}

server.listen(PORT, function(){
  console.log("DematrixShop server запущен на порту " + PORT);
  console.log("Админ-пароль: " + ADMIN_PASSWORD);
  console.log("Заявки: " + db.orders.length + ", чатов: " + Object.keys(db.chats).length);
});

loadDbRemote().finally(function(){
  tgBotInit().finally(function(){ try{ tgBotLoop(); }catch(e){ console.error("telegram bot loop:", e.message); } });
});
