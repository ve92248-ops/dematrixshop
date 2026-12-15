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
  if(!db.rolesSeeded){
    if(!db.roles["981427"]) db.roles["981427"] = {role: "helper", since: Date.now(), email: "drugp928@gmail.com", name: "Dertosert"};
    db.rolesSeeded = true;
    try{ fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), "utf8"); }catch(e){}
  }
  if(!db.maint || typeof db.maint !== "object"){
    db.maint = {on: false, title: "Идут технические работы", text: "Мы обновляем магазин. Загляните чуть позже — всё вернётся в ближайшее время.", until: null, updated: 0};
  }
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
    if(r.data.rolesSeeded) db.rolesSeeded = true;
    if(r.data.maint && typeof r.data.maint === "object") db.maint = r.data.maint;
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
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-pass");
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
          db.chats[key].msgs.push({from: "admin", text: String(msg.text), ts: Date.now(), read: true});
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
    else if(act === "ok"){ o.status = "paid"; o.updated = Date.now(); changed = true; answer = "Оплата подтверждена — " + id; }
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
function isAdmin(req){
  var raw = String(req.headers["x-admin-pass"] || "");
  if(raw.indexOf("dmx.") === 0){
    try { raw = Buffer.from(raw.slice(4), "base64").toString("utf8"); } catch(e){ raw = ""; }
  }
  return raw === ADMIN_PASSWORD;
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
    if(!isAdmin(req)) return json(res, 401, {ok: false, error: "unauthorized"});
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

  /* ---------- роли: общие для всех браузеров ---------- */
  if(p === "/api/roles" && req.method === "GET"){
    if(!db.roles || typeof db.roles !== "object" || Array.isArray(db.roles)) db.roles = {};
    return json(res, 200, {ok: true, roles: db.roles});
  }
  if(p === "/api/roles/set" && req.method === "POST"){
    if(!isAdmin(req)) return json(res, 401, {ok: false, error: "unauthorized"});
    const body = await readBody(req);
    const uid = String(body.uid || "").replace(/\D/g, "");
    if(!/^\d{5,12}$/.test(uid)) return json(res, 400, {ok: false, error: "bad_uid"});
    const rawRole = body.role;
    const role = (rawRole === "helper" || rawRole === "admin") ? rawRole : null;
    if(!db.roles || typeof db.roles !== "object" || Array.isArray(db.roles)) db.roles = {};
    const PROTECTED = {"970123": true, "955724": true};
    const prev = db.roles[uid] || {};
    if(PROTECTED[uid] && role !== "admin"){
      return json(res, 400, {ok: false, error: "owner_protected", roles: db.roles});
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
    const base = {since: Number(prev.since) || Date.now(), updated: Date.now(), email: email, name: name, tgChatId: role === "helper" ? tgChatId : ""};
    if(role){
      db.roles[uid] = Object.assign({role: role}, base);
    } else {
      db.roles[uid] = Object.assign({role: null}, base);
    }
    saveDb();
    try{ await ghSaveNow(); }catch(e){}
    return json(res, 200, {ok: true, uid: uid, role: role, roles: db.roles});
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
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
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
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
    const status = url.searchParams.get("status");
    const list = status ? db.orders.filter(o => o.status === status) : db.orders;
    return json(res, 200, {orders: list.slice().sort((a,b) => (b.ts||0)-(a.ts||0))});
  }

  if(p === "/api/orders" && req.method === "POST"){
    const body = await readBody(req);
    const nextNum = Number(db.seq) || 1;
    db.seq = nextNum + 1;
    const order = {
      id: "QR" + String(Date.now()).slice(-6),
      num: nextNum,
      n: nextNum,
      ts: Date.now(),
      sum: Number(body.sum) || 0,
      items: Array.isArray(body.items) ? body.items : [],
      names: Array.isArray(body.names) ? body.names : [],
      user: String(body.user || "").slice(0,120),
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
      method: String(body.method || "sbp").slice(0,20),
      status: "created"
    };
    db.orders.push(order);
    saveDb();
    return json(res, 200, {order: order});
  }

  if(p === "/api/orders/status" && req.method === "POST"){
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
    const body = await readBody(req);
    const o = db.orders.find(x => x.id === body.id);
    if(!o) return json(res, 404, {error: "not found"});
    const allowed = ["created","paid","processing","done","cancelled"];
    if(allowed.indexOf(body.status) === -1) return json(res, 400, {error: "bad status"});
    o.status = body.status;
    o.updated = Date.now();
    saveDb();
    return json(res, 200, {order: o});
  }

  // Удаление заказов: keep — список id, которые нужно оставить
  if(p === "/api/orders/delete" && req.method === "POST"){
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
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

  if(p === "/api/chats" && req.method === "GET"){
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
    return json(res, 200, {chats: db.chats});
  }

  if(p === "/api/chat" && req.method === "POST"){
    const body = await readBody(req);
    const key = String(body.key || "guest").slice(0,160);
    const text = String(body.text || "").slice(0,1000);
    const from = body.from === "admin" ? "admin" : "user";
    if(!text) return json(res, 400, {error: "empty"});
    if(from === "admin" && !isAdmin(req)) return json(res, 401, {error: "unauthorized"});
    if(from === "user" && !supOpenNow()) return json(res, 403, {error: "closed", message: "Поддержка закрыта — работаем с 9:00 до 23:00 (МСК)"});
    if(!db.chats[key]) db.chats[key] = {msgs: [], name: String(body.name || "").slice(0,80), email: key};
    db.chats[key].msgs.push({from: from, text: text, ts: Date.now(), read: from === "admin"});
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
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
    const body = await readBody(req);
    const c = db.chats[body.key];
    if(c) (c.msgs || []).forEach(m => { if(m.from === "user") m.read = true; });
    saveDb();
    return json(res, 200, {ok: true});
  }

  // ---------- Telegram на сервере ----------
  if(p === "/api/tg/config" && req.method === "GET"){
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
    return json(res, 200, {token: db.tg.token ? "***" : "", chat: db.tg.chat || "", supChat: db.tg.supChat || "", configured: !!(db.tg.token && db.tg.chat)});
  }

  if(p === "/api/tg/config" && req.method === "POST"){
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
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
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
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
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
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
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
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

server.listen(PORT, function(){
  console.log("DematrixShop server запущен на порту " + PORT);
  console.log("Админ-пароль: " + ADMIN_PASSWORD);
  console.log("Заявки: " + db.orders.length + ", чатов: " + Object.keys(db.chats).length);
});

loadDbRemote().finally(function(){ /* tgLoop отключён: простой режим без серверного опроса */ });
