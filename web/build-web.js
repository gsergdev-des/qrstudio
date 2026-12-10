// Собирает QR_Studio_Web.html: подставляет ядро QRCore из QR_Studio_2.jsx в шаблон.
// Запуск из папки проекта:  node web/build-web.js
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const jsx = fs.readFileSync(path.join(root, "QR_Studio_2.jsx"), "utf8");
const core = jsx.split("//@@CORE_BEGIN")[1].split("//@@CORE_END")[0];
const tpl = fs.readFileSync(path.join(__dirname, "QR_Studio_Web.src.html"), "utf8");

if (!tpl.includes("/*@@QRCORE@@*/")) throw new Error("В шаблоне нет метки /*@@QRCORE@@*/");
const html = tpl.replace("/*@@QRCORE@@*/", () => core.trim());
fs.writeFileSync(path.join(root, "QR_Studio_Web.html"), html);
console.log("QR_Studio_Web.html собран:", html.length, "байт");
