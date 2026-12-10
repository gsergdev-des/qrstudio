/*
    QR STUDIO for Adobe InDesign
    Version 2.1

    Возможности:
    - Собственный векторный генератор QR (уровни коррекции L / M / Q / H)
    - Типы содержимого: URL, текст, email, телефон, SMS, Wi-Fi, визитка vCard
    - Стили модулей: квадраты, плавный контур, скруглённые модули, точки
    - Стили «глаз» (угловых маркеров), отдельный цвет для глаз
    - Цвета из образцов документа, фон и белое поле (quiet zone)
    - Логотип SVG / PNG, подложка (квадрат / круг / скруглённый квадрат /
      прямоугольник по пропорциям логотипа), обводка
    - Вырез модулей под логотипом, оценка перекрытия кода
    - Вставка в центр страницы или в выделенный фрейм
    - Подпись под кодом
    - Пакетная генерация из CSV / TXT
    - Пресеты и запоминание последних настроек
    - Редактирование ранее созданного QR (выдели группу и запусти скрипт)
    - Живое превью в окне: стиль, цвета образцов, подложка, логотип, подпись
    - Одна операция Undo
*/

#target indesign

//@@CORE_BEGIN
var QRCore = (function () {

    // =====================================================================
    // УТИЛИТЫ
    // =====================================================================

    function newArray(n, v) {
        var a = [];
        for (var i = 0; i < n; i++) a.push(v);
        return a;
    }

    function newGrid(n, v) {
        var g = [];
        for (var i = 0; i < n; i++) g.push(newArray(n, v));
        return g;
    }

    function trim(s) {
        if (s === null || s === undefined) return "";
        return String(s).replace(/^\s+|\s+$/g, "");
    }

    function utf8Bytes(str) {
        var out = [];
        for (var i = 0; i < str.length; i++) {
            var c = str.charCodeAt(i);
            if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
                var d = str.charCodeAt(i + 1);
                if (d >= 0xDC00 && d <= 0xDFFF) {
                    c = 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00);
                    i++;
                }
            }
            if (c < 0x80) {
                out.push(c);
            } else if (c < 0x800) {
                out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
            } else if (c < 0x10000) {
                out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
            } else {
                out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63),
                    0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
            }
        }
        return out;
    }

    // =====================================================================
    // QR-КОДЕР (ISO/IEC 18004), порт алгоритма Nayuki на ES3
    // =====================================================================

    // Уровни: 0 = L, 1 = M, 2 = Q, 3 = H
    var ECL_NAMES = ["L", "M", "Q", "H"];
    var ECL_FORMAT = [1, 0, 3, 2];

    var ECC_PER_BLOCK = [
        [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
        [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
        [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
        [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
    ];

    var NUM_BLOCKS = [
        [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
        [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
        [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
        [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
    ];

    var MODE_NUMERIC = { ind: 1, cc: [10, 12, 14] };
    var MODE_ALNUM = { ind: 2, cc: [9, 11, 13] };
    var MODE_BYTE = { ind: 4, cc: [8, 16, 16] };
    var ALNUM_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

    function appendBits(val, len, bb) {
        for (var i = len - 1; i >= 0; i--) bb.push((val >>> i) & 1);
    }

    function getBit(x, i) {
        return ((x >>> i) & 1) !== 0;
    }

    function ccBits(mode, ver) {
        return mode.cc[Math.floor((ver + 7) / 17)];
    }

    function makeSegment(text) {
        var bits = [], mode, count, i, n;
        if (/^[0-9]*$/.test(text)) {
            mode = MODE_NUMERIC;
            count = text.length;
            for (i = 0; i < text.length; i += n) {
                n = Math.min(text.length - i, 3);
                appendBits(parseInt(text.substr(i, n), 10), n * 3 + 1, bits);
            }
        } else if (/^[A-Z0-9 $%*+.\/:\-]*$/.test(text)) {
            mode = MODE_ALNUM;
            count = text.length;
            for (i = 0; i + 2 <= text.length; i += 2) {
                appendBits(ALNUM_CHARS.indexOf(text.charAt(i)) * 45 +
                    ALNUM_CHARS.indexOf(text.charAt(i + 1)), 11, bits);
            }
            if (i < text.length) appendBits(ALNUM_CHARS.indexOf(text.charAt(i)), 6, bits);
        } else {
            mode = MODE_BYTE;
            var bytes = utf8Bytes(text);
            count = bytes.length;
            for (i = 0; i < bytes.length; i++) appendBits(bytes[i], 8, bits);
        }
        return { mode: mode, count: count, bits: bits };
    }

    function segmentBitLength(seg, ver) {
        var cc = ccBits(seg.mode, ver);
        if (seg.count >= (1 << cc)) return -1;
        return 4 + cc + seg.bits.length;
    }

    function numRawDataModules(ver) {
        var result = (16 * ver + 128) * ver + 64;
        if (ver >= 2) {
            var numAlign = Math.floor(ver / 7) + 2;
            result -= (25 * numAlign - 10) * numAlign - 55;
            if (ver >= 7) result -= 36;
        }
        return result;
    }

    function numDataCodewords(ver, ecl) {
        return Math.floor(numRawDataModules(ver) / 8) -
            ECC_PER_BLOCK[ecl][ver] * NUM_BLOCKS[ecl][ver];
    }

    function alignmentPositions(ver) {
        if (ver === 1) return [];
        var numAlign = Math.floor(ver / 7) + 2;
        var size = ver * 4 + 17;
        var step = (ver === 32) ? 26 :
            Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
        var result = [6];
        for (var pos = size - 7; result.length < numAlign; pos -= step) {
            result.splice(1, 0, pos);
        }
        return result;
    }

    // --- Reed–Solomon в GF(2^8), полином 0x11D ---

    function gfMul(x, y) {
        var z = 0;
        for (var i = 7; i >= 0; i--) {
            z = (z << 1) ^ ((z >>> 7) * 0x11D);
            z ^= ((y >>> i) & 1) * x;
        }
        return z;
    }

    function rsDivisor(degree) {
        var result = newArray(degree - 1, 0);
        result.push(1);
        var root = 1;
        for (var i = 0; i < degree; i++) {
            for (var j = 0; j < result.length; j++) {
                result[j] = gfMul(result[j], root);
                if (j + 1 < result.length) result[j] ^= result[j + 1];
            }
            root = gfMul(root, 2);
        }
        return result;
    }

    function rsRemainder(data, divisor) {
        var result = newArray(divisor.length, 0);
        for (var i = 0; i < data.length; i++) {
            var factor = data[i] ^ result.shift();
            result.push(0);
            for (var j = 0; j < divisor.length; j++) {
                result[j] ^= gfMul(divisor[j], factor);
            }
        }
        return result;
    }

    function addEccAndInterleave(data, ver, ecl) {
        var numBlocks = NUM_BLOCKS[ecl][ver];
        var blockEccLen = ECC_PER_BLOCK[ecl][ver];
        var rawCodewords = Math.floor(numRawDataModules(ver) / 8);
        var numShortBlocks = numBlocks - rawCodewords % numBlocks;
        var shortBlockLen = Math.floor(rawCodewords / numBlocks);

        var blocks = [];
        var divisor = rsDivisor(blockEccLen);
        var i, j, k = 0;
        for (i = 0; i < numBlocks; i++) {
            var len = shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1);
            var dat = data.slice(k, k + len);
            k += len;
            var ecc = rsRemainder(dat, divisor);
            if (i < numShortBlocks) dat.push(0);
            blocks.push(dat.concat(ecc));
        }

        var result = [];
        for (i = 0; i < blocks[0].length; i++) {
            for (j = 0; j < blocks.length; j++) {
                if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks) {
                    result.push(blocks[j][i]);
                }
            }
        }
        return result;
    }

    // --- Матрица ---

    function Matrix(ver, ecl) {
        this.ver = ver;
        this.ecl = ecl;
        this.size = ver * 4 + 17;
        this.modules = newGrid(this.size, false);
        this.isFunction = newGrid(this.size, false);
    }

    Matrix.prototype.setF = function (x, y, dark) {
        this.modules[y][x] = dark;
        this.isFunction[y][x] = true;
    };

    Matrix.prototype.drawFunctionPatterns = function () {
        var size = this.size, i, j;
        for (i = 0; i < size; i++) {
            this.setF(6, i, i % 2 === 0);
            this.setF(i, 6, i % 2 === 0);
        }
        this.drawFinder(3, 3);
        this.drawFinder(size - 4, 3);
        this.drawFinder(3, size - 4);

        var pos = alignmentPositions(this.ver);
        var na = pos.length;
        for (i = 0; i < na; i++) {
            for (j = 0; j < na; j++) {
                if ((i === 0 && j === 0) || (i === 0 && j === na - 1) ||
                    (i === na - 1 && j === 0)) continue;
                this.drawAlignment(pos[i], pos[j]);
            }
        }
        this.drawFormatBits(0);
        this.drawVersion();
    };

    Matrix.prototype.drawFinder = function (x, y) {
        for (var dy = -4; dy <= 4; dy++) {
            for (var dx = -4; dx <= 4; dx++) {
                var dist = Math.max(Math.abs(dx), Math.abs(dy));
                var xx = x + dx, yy = y + dy;
                if (xx >= 0 && xx < this.size && yy >= 0 && yy < this.size) {
                    this.setF(xx, yy, dist !== 2 && dist !== 4);
                }
            }
        }
    };

    Matrix.prototype.drawAlignment = function (x, y) {
        for (var dy = -2; dy <= 2; dy++) {
            for (var dx = -2; dx <= 2; dx++) {
                this.setF(x + dx, y + dy,
                    Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
            }
        }
    };

    Matrix.prototype.drawFormatBits = function (mask) {
        var data = (ECL_FORMAT[this.ecl] << 3) | mask;
        var rem = data, i;
        for (i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
        var bits = ((data << 10) | rem) ^ 0x5412;
        var size = this.size;

        for (i = 0; i <= 5; i++) this.setF(8, i, getBit(bits, i));
        this.setF(8, 7, getBit(bits, 6));
        this.setF(8, 8, getBit(bits, 7));
        this.setF(7, 8, getBit(bits, 8));
        for (i = 9; i < 15; i++) this.setF(14 - i, 8, getBit(bits, i));

        for (i = 0; i < 8; i++) this.setF(size - 1 - i, 8, getBit(bits, i));
        for (i = 8; i < 15; i++) this.setF(8, size - 15 + i, getBit(bits, i));
        this.setF(8, size - 8, true);
    };

    Matrix.prototype.drawVersion = function () {
        if (this.ver < 7) return;
        var rem = this.ver, i;
        for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
        var bits = (this.ver << 12) | rem;
        for (i = 0; i < 18; i++) {
            var bit = getBit(bits, i);
            var a = this.size - 11 + i % 3;
            var b = Math.floor(i / 3);
            this.setF(a, b, bit);
            this.setF(b, a, bit);
        }
    };

    Matrix.prototype.drawCodewords = function (data) {
        var i = 0, size = this.size;
        for (var right = size - 1; right >= 1; right -= 2) {
            if (right === 6) right = 5;
            for (var vert = 0; vert < size; vert++) {
                for (var j = 0; j < 2; j++) {
                    var x = right - j;
                    var upward = ((right + 1) & 2) === 0;
                    var y = upward ? size - 1 - vert : vert;
                    if (!this.isFunction[y][x] && i < data.length * 8) {
                        this.modules[y][x] = getBit(data[i >>> 3], 7 - (i & 7));
                        i++;
                    }
                }
            }
        }
    };

    function maskBit(mask, x, y) {
        switch (mask) {
            case 0: return (x + y) % 2 === 0;
            case 1: return y % 2 === 0;
            case 2: return x % 3 === 0;
            case 3: return (x + y) % 3 === 0;
            case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
            case 5: return x * y % 2 + x * y % 3 === 0;
            case 6: return (x * y % 2 + x * y % 3) % 2 === 0;
            default: return ((x + y) % 2 + x * y % 3) % 2 === 0;
        }
    }

    Matrix.prototype.applyMask = function (mask) {
        for (var y = 0; y < this.size; y++) {
            for (var x = 0; x < this.size; x++) {
                if (!this.isFunction[y][x] && maskBit(mask, x, y)) {
                    this.modules[y][x] = !this.modules[y][x];
                }
            }
        }
    };

    Matrix.prototype.penalty = function () {
        var size = this.size, m = this.modules;
        var result = 0, x, y, run, color, hist;
        var self = this;

        function addHistory(len, h) {
            if (h[0] === 0) len += size;
            h.pop();
            h.unshift(len);
        }

        function countPatterns(h) {
            var n = h[1];
            var core = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n;
            return (core && h[0] >= n * 4 && h[6] >= n ? 1 : 0) +
                (core && h[6] >= n * 4 && h[0] >= n ? 1 : 0);
        }

        function terminate(col, len, h) {
            if (col) {
                addHistory(len, h);
                len = 0;
            }
            len += size;
            addHistory(len, h);
            return countPatterns(h);
        }

        for (var pass = 0; pass < 2; pass++) {
            for (var a = 0; a < size; a++) {
                color = false;
                run = 0;
                hist = [0, 0, 0, 0, 0, 0, 0];
                for (var b = 0; b < size; b++) {
                    var v = pass === 0 ? m[a][b] : m[b][a];
                    if (v === color) {
                        run++;
                        if (run === 5) result += 3;
                        else if (run > 5) result++;
                    } else {
                        addHistory(run, hist);
                        if (!color) result += countPatterns(hist) * 40;
                        color = v;
                        run = 1;
                    }
                }
                result += terminate(color, run, hist) * 40;
            }
        }

        for (y = 0; y < size - 1; y++) {
            for (x = 0; x < size - 1; x++) {
                var c = m[y][x];
                if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) {
                    result += 3;
                }
            }
        }

        var dark = 0;
        for (y = 0; y < size; y++) {
            for (x = 0; x < size; x++) if (m[y][x]) dark++;
        }
        var total = size * size;
        var k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
        result += k * 10;
        self = null;
        return result;
    };

    /*
        encode(text, ecl, boostEcl) ->
        { version, size, ecl, eclName, mask, modules[y][x], isFunction[y][x] }
    */
    function encode(text, ecl, boostEcl) {
        if (text === null || text === undefined) text = "";
        text = String(text);

        var seg = makeSegment(text);
        var ver, used = -1;

        for (ver = 1; ver <= 40; ver++) {
            used = segmentBitLength(seg, ver);
            if (used >= 0 && used <= numDataCodewords(ver, ecl) * 8) break;
        }
        if (ver > 40) {
            throw new Error("Слишком много данных для QR-кода " +
                "(уровень " + ECL_NAMES[ecl] + "). Сократите текст " +
                "или выберите уровень коррекции ниже.");
        }

        if (boostEcl) {
            for (var e = ecl + 1; e <= 3; e++) {
                if (used <= numDataCodewords(ver, e) * 8) ecl = e;
            }
        }

        var bb = [];
        appendBits(seg.mode.ind, 4, bb);
        appendBits(seg.count, ccBits(seg.mode, ver), bb);
        for (var i = 0; i < seg.bits.length; i++) bb.push(seg.bits[i]);

        var cap = numDataCodewords(ver, ecl) * 8;
        appendBits(0, Math.min(4, cap - bb.length), bb);
        appendBits(0, (8 - bb.length % 8) % 8, bb);
        for (var pad = 0xEC; bb.length < cap; pad ^= 0xEC ^ 0x11) appendBits(pad, 8, bb);

        var data = newArray(bb.length / 8, 0);
        for (i = 0; i < bb.length; i++) data[i >>> 3] |= bb[i] << (7 - (i & 7));

        var mx = new Matrix(ver, ecl);
        mx.drawFunctionPatterns();
        mx.drawCodewords(addEccAndInterleave(data, ver, ecl));

        var best = 0, minPenalty = 1e9;
        for (var mask = 0; mask < 8; mask++) {
            mx.applyMask(mask);
            mx.drawFormatBits(mask);
            var p = mx.penalty();
            if (p < minPenalty) {
                best = mask;
                minPenalty = p;
            }
            mx.applyMask(mask);
        }
        mx.applyMask(best);
        mx.drawFormatBits(best);

        return {
            version: ver,
            size: mx.size,
            ecl: ecl,
            eclName: ECL_NAMES[ecl],
            mask: best,
            modules: mx.modules,
            isFunction: mx.isFunction
        };
    }

    // =====================================================================
    // СОДЕРЖИМОЕ
    // =====================================================================

    var CONTENT_TYPES = [
        "Ссылка (URL)",
        "Текст",
        "Email",
        "Телефон",
        "SMS",
        "Wi-Fi",
        "Визитка (vCard)"
    ];

    function wifiEscape(s) {
        return String(s).replace(/([\\;,:"])/g, "\\$1");
    }

    function vcardEscape(s) {
        return String(s)
            .replace(/\\/g, "\\\\")
            .replace(/([;,])/g, "\\$1")
            .replace(/\r\n|\r|\n/g, "\\n");
    }

    function cleanPhone(s) {
        return String(s).replace(/[^\d+]/g, "");
    }

    /*
        buildContent(s) -> { text: "...", error: null | "..." }
    */
    function buildContent(s) {
        var t = s.type, v, parts;

        if (t === 0) {
            v = trim(s.url);
            if (!v) return { text: "", error: "Введите адрес ссылки." };
            if (!/^[a-z][a-z0-9+.\-]*:/i.test(v)) v = "https://" + v;
            return { text: v, error: null };
        }

        if (t === 1) {
            if (!s.text || !String(s.text).length) {
                return { text: "", error: "Введите текст." };
            }
            return { text: String(s.text), error: null };
        }

        if (t === 2) {
            v = trim(s.email);
            if (!v || v.indexOf("@") < 1) {
                return { text: "", error: "Введите корректный email." };
            }
            parts = [];
            if (trim(s.emailSubj)) parts.push("subject=" + encodeURIComponent(trim(s.emailSubj)));
            if (s.emailBody && String(s.emailBody).length) {
                parts.push("body=" + encodeURIComponent(String(s.emailBody)));
            }
            return {
                text: "mailto:" + v + (parts.length ? "?" + parts.join("&") : ""),
                error: null
            };
        }

        if (t === 3) {
            v = cleanPhone(s.phone);
            if (v.replace(/\+/g, "").length < 3) {
                return { text: "", error: "Введите номер телефона." };
            }
            return { text: "tel:" + v, error: null };
        }

        if (t === 4) {
            v = cleanPhone(s.smsNum);
            if (v.replace(/\+/g, "").length < 3) {
                return { text: "", error: "Введите номер для SMS." };
            }
            return { text: "SMSTO:" + v + ":" + (s.smsText || ""), error: null };
        }

        if (t === 5) {
            if (!s.wifiSsid || !String(s.wifiSsid).length) {
                return { text: "", error: "Введите имя сети Wi-Fi (SSID)." };
            }
            var sec = ["WPA", "WEP", "nopass"][s.wifiSec] || "WPA";
            if (sec !== "nopass" && (!s.wifiPass || !String(s.wifiPass).length)) {
                return { text: "", error: "Введите пароль Wi-Fi или выберите «Без пароля»." };
            }
            v = "WIFI:T:" + sec + ";S:" + wifiEscape(s.wifiSsid) + ";";
            if (sec !== "nopass") v += "P:" + wifiEscape(s.wifiPass) + ";";
            if (s.wifiHidden) v += "H:true;";
            return { text: v + ";", error: null };
        }

        if (t === 6) {
            var first = trim(s.vcFirst), last = trim(s.vcLast);
            if (!first && !last && !trim(s.vcOrg)) {
                return { text: "", error: "Заполните имя, фамилию или организацию." };
            }
            var L = ["BEGIN:VCARD", "VERSION:3.0"];
            L.push("N:" + vcardEscape(last) + ";" + vcardEscape(first) + ";;;");
            L.push("FN:" + vcardEscape(trim(first + " " + last) || trim(s.vcOrg)));
            if (trim(s.vcOrg)) L.push("ORG:" + vcardEscape(trim(s.vcOrg)));
            if (trim(s.vcTitle)) L.push("TITLE:" + vcardEscape(trim(s.vcTitle)));
            if (trim(s.vcPhone)) L.push("TEL;TYPE=WORK,VOICE:" + cleanPhone(s.vcPhone));
            if (trim(s.vcMobile)) L.push("TEL;TYPE=CELL:" + cleanPhone(s.vcMobile));
            if (trim(s.vcEmail)) L.push("EMAIL:" + trim(s.vcEmail));
            if (trim(s.vcUrl)) L.push("URL:" + trim(s.vcUrl));
            if (trim(s.vcAddr)) L.push("ADR;TYPE=WORK:;;" + vcardEscape(trim(s.vcAddr)) + ";;;;");
            L.push("END:VCARD");
            return { text: L.join("\r\n"), error: null };
        }

        return { text: "", error: "Неизвестный тип содержимого." };
    }

    // =====================================================================
    // ГЕОМЕТРИЯ
    // Функции считают в единицах модуля (начало — левый верхний угол кода),
    // а точки сразу создаются в формате entirePath InDesign, уже в pt:
    //     [ [входящая ручка], [якорь], [исходящая ручка] ]
    // Смещение и размер модуля задаются в buildGeometry (TX, TY, TM).
    // Все внешние контуры — по часовой стрелке (ось Y вниз), дыры — против.
    // =====================================================================

    var KAPPA = 0.5522847498;
    var TX = 0, TY = 0, TM = 1;

    function P(x, y) {
        var a = [TX + x * TM, TY + y * TM];
        return [a, a, a];
    }

    function PH(ax, ay, ix, iy, ox, oy) {
        return [
            [TX + ix * TM, TY + iy * TM],
            [TX + ax * TM, TY + ay * TM],
            [TX + ox * TM, TY + oy * TM]
        ];
    }

    function reversePath(p) {
        var r = [];
        for (var i = p.length - 1; i >= 0; i--) {
            r.push([p[i][2], p[i][1], p[i][0]]);
        }
        return r;
    }

    function rectPath(x, y, w, h) {
        return [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)];
    }

    function ellipsePath(x, y, w, h) {
        var rx = w / 2, ry = h / 2, cx = x + rx, cy = y + ry;
        var kx = rx * KAPPA, ky = ry * KAPPA;
        return [
            PH(cx, y, cx - kx, y, cx + kx, y),
            PH(x + w, cy, x + w, cy - ky, x + w, cy + ky),
            PH(cx, y + h, cx + kx, y + h, cx - kx, y + h),
            PH(x, cy, x, cy + ky, x, cy - ky)
        ];
    }

    function roundRectPath(x, y, w, h, r) {
        r = Math.min(r, w / 2, h / 2);
        if (r <= 1e-9) return rectPath(x, y, w, h);
        if (r >= w / 2 - 1e-9 && r >= h / 2 - 1e-9) return ellipsePath(x, y, w, h);
        var k = r * KAPPA;
        return [
            PH(x + r, y, x + r - k, y, x + r, y),
            PH(x + w - r, y, x + w - r, y, x + w - r + k, y),
            PH(x + w, y + r, x + w, y + r - k, x + w, y + r),
            PH(x + w, y + h - r, x + w, y + h - r, x + w, y + h - r + k),
            PH(x + w - r, y + h, x + w - r + k, y + h, x + w - r, y + h),
            PH(x + r, y + h, x + r, y + h, x + r - k, y + h),
            PH(x, y + h - r, x, y + h - r + k, x, y + h - r),
            PH(x, y + r, x, y + r, x, y + r - k)
        ];
    }

    var DIR_X = [1, 0, -1, 0];
    var DIR_Y = [0, 1, 0, -1];

    /*
        Трассировка контуров области dark[y][x].
        Направления: 0 — вправо, 1 — вниз, 2 — влево, 3 — вверх (ось Y вниз).
        Тёмная клетка всегда справа от ребра: внешние контуры идут по часовой,
        дырки — против. На «диагональных» вершинах выбирается правый поворот,
        чтобы клетки, касающиеся углами, не слипались.
        Возвращает массив контуров; контур — массив углов { x, y, i, o }
        (i — входящее направление, o — исходящее).
        Реализовано на плоских массивах: в ExtendScript создание объектов дорого.
    */
    function traceContours(dark, n) {
        var W = n + 1;
        var outA = newArray(W * W, -1);
        var outB = newArray(W * W, -1);
        var starts = [];
        var x, y, row, up, down;

        function add(v, d) {
            if (outA[v] < 0) outA[v] = d;
            else outB[v] = d;
        }

        for (y = 0; y < n; y++) {
            row = dark[y];
            up = y > 0 ? dark[y - 1] : null;
            down = y < n - 1 ? dark[y + 1] : null;
            for (x = 0; x < n; x++) {
                if (!row[x]) continue;
                if (!up || !up[x]) {
                    add(y * W + x, 0);
                    starts.push(y * W + x);
                }
                if (x === n - 1 || !row[x + 1]) add(y * W + x + 1, 1);
                if (!down || !down[x]) add((y + 1) * W + x + 1, 2);
                if (x === 0 || !row[x - 1]) add((y + 1) * W + x, 3);
            }
        }

        // Забирает из вершины ребро направления want (или любое, если want < 0)
        function take(v, want) {
            var d = outA[v];
            if (d >= 0 && (want < 0 || d === want)) {
                outA[v] = outB[v];
                outB[v] = -1;
                return d;
            }
            d = outB[v];
            if (d >= 0 && (want < 0 || d === want)) {
                outB[v] = -1;
                return d;
            }
            return -1;
        }

        var contours = [];

        // В каждом замкнутом контуре есть ребро, идущее вправо
        for (var si = 0; si < starts.length; si++) {
            var sv = starts[si];
            if (outA[sv] !== 0 && outB[sv] !== 0) continue;

            var corners = [];
            var first = take(sv, 0);
            var d = first;
            var v = sv;

            while (true) {
                v += DIR_X[d] + DIR_Y[d] * W;
                var nd = take(v, (d + 1) % 4);
                if (nd < 0) nd = take(v, -1);
                if (nd < 0) break;
                if (nd !== d) corners.push({ x: v % W, y: Math.floor(v / W), i: d, o: nd });
                d = nd;
            }

            // замыкание в стартовой вершине
            if (d !== first) corners.unshift({ x: sv % W, y: Math.floor(sv / W), i: d, o: first });
            if (corners.length >= 4) contours.push(corners);
        }

        return contours;
    }

    function contourToPath(corners, radius) {
        var path = [], i, c;
        if (radius <= 1e-9) {
            for (i = 0; i < corners.length; i++) path.push(P(corners[i].x, corners[i].y));
            return path;
        }
        var k = radius * KAPPA;
        for (i = 0; i < corners.length; i++) {
            c = corners[i];
            var ix = DIR_X[c.i], iy = DIR_Y[c.i], ox = DIR_X[c.o], oy = DIR_Y[c.o];
            var ax = c.x - ix * radius, ay = c.y - iy * radius;
            var bx = c.x + ox * radius, by = c.y + oy * radius;
            path.push(PH(ax, ay, ax, ay, ax + ix * k, ay + iy * k));
            path.push(PH(bx, by, bx - ox * k, by - oy * k, bx, by));
        }
        return path;
    }

    function isEyeCell(x, y, n) {
        return (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
    }

    /*
        Размер подложки: { w, h, r } в тех же единицах, что и size (сторона кода).
        s: logoPct / platePct / plateShape / plateRadius / logoAspect
        plateShape: 0 квадрат, 1 круг, 2 скруглённый квадрат,
                    3 прямоугольник по пропорциям логотипа: поле вокруг логотипа
                      со всех сторон одинаковое, длинная сторона = platePct.
        logoAspect — ширина / высота логотипа (нет — считается 1).
    */
    function plateBox(s, size) {
        var w, h, r = 0;
        if (s.plateShape === 3) {
            var a = s.logoAspect > 0 ? s.logoAspect : 1;
            var l = size * s.logoPct / 100;
            var pad = size * Math.max(0, s.platePct - s.logoPct) / 100;
            w = l * Math.min(1, a) + pad;
            h = l * Math.min(1, 1 / a) + pad;
            r = Math.min(w, h) * s.plateRadius / 100;
        } else {
            w = h = size * s.platePct / 100;
            if (s.plateShape === 1) r = w / 2;
            else if (s.plateShape === 2) r = w * s.plateRadius / 100;
        }
        return { w: w, h: h, r: Math.max(0, Math.min(r, w / 2, h / 2)) };
    }

    /*
        Область под логотипом в единицах модуля: прямоугольник 2hw × 2hh
        со скруглением r. s: logoPct / plateOn + поля plateBox.
    */
    function logoRegion(s, n) {
        if (!s.logoOn) return null;
        var hw, hh, r = 0;
        if (s.plateOn) {
            var b = plateBox(s, n);
            hw = b.w / 2;
            hh = b.h / 2;
            r = b.r;
        } else {
            hw = hh = n * s.logoPct / 100 / 2;
        }
        return { cx: n / 2, cy: n / 2, hw: hw, hh: hh, r: r };
    }

    function cellInRegion(x, y, reg) {
        var irx = reg.hw - reg.r, iry = reg.hh - reg.r;
        var x0 = reg.cx - irx, x1 = reg.cx + irx;
        var y0 = reg.cy - iry, y1 = reg.cy + iry;
        if (reg.r <= 1e-9) {
            return x + 1 > x0 + 1e-9 && x < x1 - 1e-9 &&
                y + 1 > y0 + 1e-9 && y < y1 - 1e-9;
        }
        var dx = Math.max(0, x0 - (x + 1), x - x1);
        var dy = Math.max(0, y0 - (y + 1), y - y1);
        return Math.sqrt(dx * dx + dy * dy) < reg.r - 1e-9;
    }

    function regionCells(n, reg) {
        var g = newGrid(n, false);
        if (!reg) return g;
        for (var y = 0; y < n; y++) {
            for (var x = 0; x < n; x++) {
                if (!isEyeCell(x, y, n) && cellInRegion(x, y, reg)) g[y][x] = true;
            }
        }
        return g;
    }

    // Доля модулей кода, перекрытых логотипом / вырезом
    function coverage(n, reg) {
        if (!reg) return 0;
        var g = regionCells(n, reg), cnt = 0;
        for (var y = 0; y < n; y++) {
            for (var x = 0; x < n; x++) if (g[y][x]) cnt++;
        }
        return cnt / (n * n);
    }

    // Рекомендуемая предельная доля перекрытия для уровня коррекции
    var SAFE_COVERAGE = [0.04, 0.09, 0.15, 0.20];

    /*
        Строит геометрию кода.
        s.moduleStyle: 0 квадраты, 1 плавный, 2 скруглённые модули, 3 точки
        s.roundness: 0..50 (% модуля), s.moduleScale: 50..100 (%)
        s.eyeOuter / s.eyeInner: 0 квадрат, 1 скруглённый, 2 круг
        cleared: grid клеток, которые надо убрать (вырез), или null
        ox, oy, m: левый верхний угол кода и размер модуля в pt
                   (по умолчанию 0, 0, 1 — единицы модуля)
        -> { modules: [path...], eyes: [path...] }
    */
    function buildGeometry(qr, s, cleared, ox, oy, m) {
        TX = ox || 0;
        TY = oy || 0;
        TM = m || 1;
        var n = qr.size, x, y;
        var dark = newGrid(n, false);
        for (y = 0; y < n; y++) {
            for (x = 0; x < n; x++) {
                dark[y][x] = qr.modules[y][x] && !isEyeCell(x, y, n) &&
                    !(cleared && cleared[y][x]);
            }
        }

        var modules = [], i;
        var style = s.moduleStyle;

        if (style === 0 || style === 1) {
            var rad = style === 1 ? Math.min(0.5, Math.max(0, s.roundness / 100)) : 0;
            var contours = traceContours(dark, n);
            for (i = 0; i < contours.length; i++) {
                modules.push(contourToPath(contours[i], rad));
            }
        } else {
            var sc = Math.min(1, Math.max(0.3, s.moduleScale / 100));
            var off = (1 - sc) / 2;
            var rr = sc * Math.min(0.5, Math.max(0, s.roundness / 100));
            for (y = 0; y < n; y++) {
                for (x = 0; x < n; x++) {
                    if (!dark[y][x]) continue;
                    if (style === 3) modules.push(ellipsePath(x + off, y + off, sc, sc));
                    else modules.push(roundRectPath(x + off, y + off, sc, sc, rr));
                }
            }
        }

        var eyes = [];
        var corners = [[0, 0], [n - 7, 0], [0, n - 7]];
        var outerR = [0, 2.0, 3.5][s.eyeOuter] || 0;
        var holeR = [0, 1.25, 2.5][s.eyeOuter] || 0;
        var ballR = [0, 0.9, 1.5][s.eyeInner] || 0;
        for (i = 0; i < 3; i++) {
            var ex = corners[i][0], ey = corners[i][1];
            eyes.push(roundRectPath(ex, ey, 7, 7, outerR));
            eyes.push(reversePath(roundRectPath(ex + 1, ey + 1, 5, 5, holeR)));
            eyes.push(roundRectPath(ex + 2, ey + 2, 3, 3, ballR));
        }

        return { modules: modules, eyes: eyes };
    }

    // =====================================================================
    // СЕРИАЛИЗАЦИЯ НАСТРОЕК (без eval)
    // =====================================================================

    function escapeValue(v) {
        return String(v).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\r/g, "\\r");
    }

    function unescapeValue(v) {
        return v.replace(/\\(.)/g, function (m, c) {
            if (c === "n") return "\n";
            if (c === "r") return "\r";
            return c;
        });
    }

    function serialize(obj) {
        var lines = [];
        for (var k in obj) {
            if (!obj.hasOwnProperty(k)) continue;
            var v = obj[k], t = typeof v;
            if (t === "boolean") lines.push(k + "=b:" + (v ? "1" : "0"));
            else if (t === "number") lines.push(k + "=n:" + v);
            else if (t === "string") lines.push(k + "=s:" + escapeValue(v));
        }
        return lines.join("\n");
    }

    function deserialize(str) {
        var obj = {};
        if (!str) return obj;
        var lines = String(str).split("\n");
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i];
            var p = line.indexOf("=");
            if (p < 1) continue;
            var key = line.substring(0, p);
            var val = line.substring(p + 1);
            var t = val.substring(0, 2);
            val = val.substring(2);
            if (t === "b:") obj[key] = val === "1";
            else if (t === "n:") {
                var num = Number(val);
                if (!isNaN(num)) obj[key] = num;
            } else if (t === "s:") obj[key] = unescapeValue(val);
        }
        return obj;
    }

    // =====================================================================
    // CSV / TXT ДЛЯ ПАКЕТНОГО РЕЖИМА
    // sep: 0 табуляция, 1 точка с запятой, 2 запятая, 3 без разделителя
    // =====================================================================

    function splitLine(line, sepChar) {
        var out = [], cur = "", q = false;
        for (var i = 0; i < line.length; i++) {
            var ch = line.charAt(i);
            if (q) {
                if (ch === "\"") {
                    if (line.charAt(i + 1) === "\"") {
                        cur += "\"";
                        i++;
                    } else q = false;
                } else cur += ch;
            } else if (ch === "\"" && cur === "") {
                q = true;
            } else if (ch === sepChar) {
                out.push(cur);
                cur = "";
            } else cur += ch;
        }
        out.push(cur);
        return out;
    }

    function parseBatch(text, sep) {
        text = String(text).replace(/^﻿/, "");
        var lines = text.split(/\r\n|\r|\n/);
        var sepChar = ["\t", ";", ",", null][sep];
        var items = [];
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i];
            if (!trim(line)) continue;
            if (sepChar === null) {
                items.push({ content: trim(line), caption: null });
            } else {
                var f = splitLine(line, sepChar);
                var c = trim(f[0]);
                if (!c) continue;
                items.push({
                    content: c,
                    caption: f.length > 1 && trim(f[1]) ? trim(f[1]) : null
                });
            }
        }
        return items;
    }

    return {
        ECL_NAMES: ECL_NAMES,
        CONTENT_TYPES: CONTENT_TYPES,
        SAFE_COVERAGE: SAFE_COVERAGE,
        encode: encode,
        buildContent: buildContent,
        buildGeometry: buildGeometry,
        traceContours: traceContours,
        plateBox: plateBox,
        logoRegion: logoRegion,
        regionCells: regionCells,
        coverage: coverage,
        isEyeCell: isEyeCell,
        serialize: serialize,
        deserialize: deserialize,
        parseBatch: parseBatch,
        trim: trim
    };
})();
//@@CORE_END

// =========================================================================
// ПРЕВЬЮ В ОКНЕ (ScriptUI)
// Сцена строится из той же геометрии, что и код в документе
// (QRCore.buildGeometry), поэтому миниатюра повторяет стиль модулей,
// «глаза», цвета образцов, подложку с обводкой, логотип и подпись.
// В ScriptUI нет кривых Безье: они переводятся в ломаные.
// Направление контуров сохраняется, поэтому «дырки» остаются пустыми
// при любом правиле заливки.
// =========================================================================

var QRPreview = (function () {

    var PT_PER_MM = 72 / 25.4;

    function dist(a, b) {
        var dx = b[0] - a[0], dy = b[1] - a[1];
        return Math.sqrt(dx * dx + dy * dy);
    }

    function same(a, b) {
        return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
    }

    function isStraight(path) {
        for (var i = 0; i < path.length; i++) {
            if (!same(path[i][0], path[i][1]) || !same(path[i][2], path[i][1])) return false;
        }
        return true;
    }

    // Путь InDesign [[вход], [якорь], [выход]]... -> плоский массив [x0, y0, x1, y1, ...]
    function flatten(path, tol) {
        var out = [], n = path.length;
        for (var i = 0; i < n; i++) {
            var a = path[i], b = path[(i + 1) % n];
            var p0 = a[1], p1 = a[2], p2 = b[0], p3 = b[1];
            if (i === 0) out.push(p0[0], p0[1]);
            if (!same(p0, p1) || !same(p2, p3)) {
                var segs = Math.ceil((dist(p0, p1) + dist(p1, p2) + dist(p2, p3)) / tol);
                segs = Math.max(2, Math.min(16, segs));
                for (var k = 1; k < segs; k++) {
                    var t = k / segs, u = 1 - t;
                    var A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, D = t * t * t;
                    out.push(A * p0[0] + B * p1[0] + C * p2[0] + D * p3[0],
                        A * p0[1] + B * p1[1] + C * p2[1] + D * p3[1]);
                }
            }
            if (i + 1 < n) out.push(p3[0], p3[1]);
        }
        return out;
    }

    // Отдельный модуль (без дырок и наложений) — встроенными фигурами ScriptUI
    function fastShape(path, tol) {
        if (path.length !== 4) return { p: flatten(path, tol) };
        var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (var i = 0; i < 4; i++) {
            var a = path[i][1];
            if (a[0] < x0) x0 = a[0];
            if (a[0] > x1) x1 = a[0];
            if (a[1] < y0) y0 = a[1];
            if (a[1] > y1) y1 = a[1];
        }
        if (isStraight(path)) return { r: 1, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        return { e: 1, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }

    // Скруглённый прямоугольник по часовой стрелке (ось Y вниз)
    function roundRect(x, y, w, h, r, tol) {
        r = Math.max(0, Math.min(r, w / 2, h / 2));
        if (r < 0.5) return { r: 1, x: x, y: y, w: w, h: h };
        if (r >= w / 2 - 1e-6 && r >= h / 2 - 1e-6) return { e: 1, x: x, y: y, w: w, h: h };
        var segs = Math.max(2, Math.min(16, Math.ceil(r * Math.PI / 2 / tol)));
        var cs = [
            [x + w - r, y + r, -90],
            [x + w - r, y + h - r, 0],
            [x + r, y + h - r, 90],
            [x + r, y + r, 180]
        ];
        var pts = [];
        for (var c = 0; c < 4; c++) {
            for (var k = 0; k <= segs; k++) {
                var ang = (cs[c][2] + 90 * k / segs) * Math.PI / 180;
                pts.push(cs[c][0] + r * Math.cos(ang), cs[c][1] + r * Math.sin(ang));
            }
        }
        return { p: pts };
    }

    // Перенос по словам; слово шире строки режется по буквам
    function wrap(text, width, measure, maxLines) {
        var words = String(text).split(" "), lines = [], cur = "";
        for (var i = 0; i < words.length; i++) {
            var w = words[i];
            var test = cur ? cur + " " + w : w;
            if (measure(test) <= width) {
                cur = test;
                continue;
            }
            if (cur) lines.push(cur);
            cur = "";
            while (w.length > 1 && measure(w) > width) {
                var cut = w.length - 1;
                while (cut > 1 && measure(w.substring(0, cut)) > width) cut--;
                lines.push(w.substring(0, cut));
                w = w.substring(cut);
            }
            cur = w;
        }
        if (cur) lines.push(cur);
        if (lines.length > maxLines) {
            lines = lines.slice(0, maxLines);
            lines[maxLines - 1] += "…";
        }
        return lines;
    }

    /*
        st: {
            qr, cleared, s (настройки, числа уже проверены),
            caption: "" | "текст подписи",
            colors: { code, eye, bg, plate, stroke } — [r, g, b] 0..1 или null (нет),
            logo: { img: ScriptUIImage | null, aspect } | null
        }
        W, H — размер холста в пикселях; measure(text, px) -> ширина текста.
        -> { ops: [...] } — список операций для paint().
    */
    function build(st, W, H, measure) {
        var s = st.s, qr = st.qr, n = qr.size, col = st.colors;
        var q = s.quiet;
        var mPt = s.sizeMM * PT_PER_MM / n;      // модуль в pt: для обводки и подписи
        var hasBg = !!col.bg;
        var box = n + 2 * q;                    // код с полем, в модулях
        var ops = [], i;

        // Подпись (размеры в модулях)
        var cap = st.caption ? String(st.caption) : "";
        var capTop = 0, font = 0, lineH = 0, capW = 0, lines = [], fontPx = 0;
        if (cap) {
            font = s.captionPt / mPt;
            lineH = font * 1.2;
            capTop = q + n + (hasBg ? q : 0) + s.captionGap * PT_PER_MM / mPt;
            capW = hasBg ? box : n;
        }

        function fit(count) {
            var h = cap ? Math.max(box, capTop + count * lineH) : box;
            return { k: Math.min(W / box, H / h), h: h };
        }

        function measurePx(t) {
            return measure(t, fontPx);
        }

        var lay = fit(1);
        if (cap) {
            for (var pass = 0; pass < 2; pass++) {
                fontPx = Math.max(5, font * lay.k);
                lines = wrap(cap, capW * lay.k, measurePx, 4);
                lay = fit(Math.max(1, lines.length));
            }
            fontPx = Math.max(5, font * lay.k);
        }

        var k = lay.k;
        var left = (W - box * k) / 2, top = (H - lay.h * k) / 2;
        var ox = left + q * k, oy = top + q * k;
        var tol = 1.5;

        if (hasBg) ops.push({ fill: col.bg, shapes: [{ r: 1, x: left, y: top, w: box * k, h: box * k }] });

        var geo = QRCore.buildGeometry(qr, s, st.cleared, ox, oy, k);
        var mods = [];
        for (i = 0; i < geo.modules.length; i++) {
            mods.push(s.moduleStyle >= 2 ? fastShape(geo.modules[i], tol) :
                { p: flatten(geo.modules[i], tol) });
        }
        ops.push({ fill: col.code, shapes: mods });

        var eyes = [];
        for (i = 0; i < geo.eyes.length; i++) eyes.push({ p: flatten(geo.eyes[i], tol) });
        ops.push({ fill: col.eye, shapes: eyes });

        if (s.logoOn) {
            var cx = ox + n * k / 2, cy = oy + n * k / 2;

            if (s.plateOn) {
                var pb = QRCore.plateBox(s, n * k);
                var px = cx - pb.w / 2, py = cy - pb.h / 2;
                var plate = s.plateShape === 1 ?
                    { e: 1, x: px, y: py, w: pb.w, h: pb.h } :
                    roundRect(px, py, pb.w, pb.h, pb.r, tol);
                if (col.plate) ops.push({ fill: col.plate, shapes: [plate] });

                // обводка внутрь, как в документе
                var sw = col.stroke ? s.plateStrokeW / mPt * k : 0;
                if (sw > 0) {
                    sw = Math.min(sw, pb.w / 2, pb.h / 2);
                    var d = sw / 2;
                    var inner = s.plateShape === 1 ?
                        { e: 1, x: px + d, y: py + d, w: pb.w - sw, h: pb.h - sw } :
                        roundRect(px + d, py + d, pb.w - sw, pb.h - sw, pb.r - d, tol);
                    ops.push({ stroke: col.stroke, width: Math.max(sw, 0.5), shapes: [inner] });
                }
            }

            // логотип вписан пропорционально в квадрат logoPct
            var ls = n * k * s.logoPct / 100;
            var a = st.logo && st.logo.aspect > 0 ? st.logo.aspect : 1;
            var lw = a >= 1 ? ls : ls * a, lh = a >= 1 ? ls / a : ls;
            if (st.logo && st.logo.img) {
                ops.push({ image: st.logo.img, x: cx - lw / 2, y: cy - lh / 2, w: lw, h: lh });
            } else {
                ops.push({ fill: [0.6, 0.6, 0.6], shapes: [{ r: 1, x: cx - lw / 2, y: cy - lh / 2, w: lw, h: lh }] });
            }
        }

        if (cap && lines.length) {
            ops.push({
                text: lines, color: col.code, size: fontPx, lineH: fontPx * 1.2,
                x: left + box * k / 2, y: top + capTop * k
            });
        }

        return { ops: ops };
    }

    function rgba(c) {
        return [c[0], c[1], c[2], 1];
    }

    // fontFor(px) -> ScriptUIFont
    function paint(g, scene, fontFor) {
        var ops = scene.ops;
        for (var i = 0; i < ops.length; i++) {
            var op = ops[i], j;
            if (op.image) {
                try {
                    g.drawImage(op.image, op.x, op.y, op.w, op.h);
                } catch (e) {}
                continue;
            }
            if (op.text) {
                var font = fontFor(op.size);
                var pen = g.newPen(g.PenType.SOLID_COLOR, rgba(op.color), 1);
                for (j = 0; j < op.text.length; j++) {
                    var line = op.text[j], ty = op.y + j * op.lineH;
                    if (font) {
                        g.drawString(line, pen, op.x - g.measureString(line, font)[0] / 2, ty, font);
                    } else {
                        g.drawString(line, pen, op.x - g.measureString(line)[0] / 2, ty);
                    }
                }
                continue;
            }
            g.newPath();
            for (j = 0; j < op.shapes.length; j++) {
                var sh = op.shapes[j];
                if (sh.e) g.ellipsePath(sh.x, sh.y, sh.w, sh.h);
                else if (sh.r) g.rectPath(sh.x, sh.y, sh.w, sh.h);
                else {
                    var p = sh.p;
                    g.moveTo(p[0], p[1]);
                    for (var t = 2; t < p.length; t += 2) g.lineTo(p[t], p[t + 1]);
                    g.closePath();
                }
            }
            if (op.stroke) g.strokePath(g.newPen(g.PenType.SOLID_COLOR, rgba(op.stroke), op.width));
            else g.fillPath(g.newBrush(g.BrushType.SOLID_COLOR, rgba(op.fill)));
        }
    }

    return {
        build: build,
        paint: paint,
        wrap: wrap,
        flatten: flatten
    };
})();

// =========================================================================
// INDESIGN
// =========================================================================

(function () {

    var VERSION = "2.1";
    var LABEL_KEY = "QRStudio2";
    var LAST_KEY = "QRStudio2_last";
    var PRESET_LIST_KEY = "QRStudio2_presets";
    var PRESET_PREFIX = "QRStudio2_preset_";

    if (app.documents.length === 0) {
        alert("Сначала открой документ InDesign.");
        return;
    }

    var doc = app.activeDocument;

    var DEFAULTS = {
        type: 0, url: "https://example.com", text: "",
        email: "", emailSubj: "", emailBody: "",
        phone: "", smsNum: "", smsText: "",
        wifiSsid: "", wifiPass: "", wifiSec: 0, wifiHidden: false,
        vcFirst: "", vcLast: "", vcOrg: "", vcTitle: "", vcPhone: "",
        vcMobile: "", vcEmail: "", vcUrl: "", vcAddr: "",

        sizeMM: 40, quiet: 4, ecl: 0,
        moduleStyle: 0, roundness: 35, moduleScale: 85,
        eyeOuter: 0, eyeInner: 0,
        codeSwatch: "Black", eyeSwatch: "", bgSwatch: "None",

        logoOn: false, logoPath: "", logoPct: 18,
        plateOn: true, platePct: 22, plateShape: 2, plateRadius: 20,
        plateSwatch: "Paper", plateStrokeW: 0, plateStrokeSwatch: "Black",
        cutout: true,

        placeMode: 0, captionOn: false, captionText: "{text}",
        captionPt: 8, captionGap: 2,

        batchOn: false, batchFile: "", batchSep: 0, batchGap: 5
    };

    var CONTENT_KEYS = {
        type: 1, url: 1, text: 1, email: 1, emailSubj: 1, emailBody: 1,
        phone: 1, smsNum: 1, smsText: 1, wifiSsid: 1, wifiPass: 1,
        wifiSec: 1, wifiHidden: 1, vcFirst: 1, vcLast: 1, vcOrg: 1,
        vcTitle: 1, vcPhone: 1, vcMobile: 1, vcEmail: 1, vcUrl: 1, vcAddr: 1
    };

    var BATCH_KEYS = { batchOn: 1, batchFile: 1, batchSep: 1, batchGap: 1 };

    // ---------------------------------------------------------------------
    // ВСПОМОГАТЕЛЬНОЕ
    // ---------------------------------------------------------------------

    function extend(target, src) {
        for (var k in src) {
            if (src.hasOwnProperty(k) && DEFAULTS.hasOwnProperty(k) &&
                typeof src[k] === typeof DEFAULTS[k]) {
                target[k] = src[k];
            }
        }
        return target;
    }

    function copyDefaults() {
        return extend({}, DEFAULTS);
    }

    function mm2pt(v) {
        return v * 72 / 25.4;
    }

    function num(text) {
        return Number(String(text).replace(",", ".").replace(/^\s+|\s+$/g, ""));
    }

    function eclIndex(s) {
        if (s.ecl === 0) return s.logoOn ? 3 : 1;
        return s.ecl - 1;
    }

    function extOf(path) {
        var m = String(path).match(/\.([^.\\\/]+)$/);
        return m ? m[1].toLowerCase() : "";
    }

    function readTextFile(path) {
        var f = File(path);
        f.encoding = "UTF-8";
        if (!f.open("r")) throw new Error("Не удалось открыть файл:\n" + path);
        var t = f.read();
        f.close();
        return t;
    }

    function isLayoutWindow() {
        try {
            return app.activeWindow.constructor.name === "LayoutWindow";
        } catch (e) {
            return false;
        }
    }

    function swatchNames() {
        var names = [];
        for (var i = 0; i < doc.swatches.length; i++) {
            try {
                names.push(doc.swatches[i].name);
            } catch (e) {}
        }
        return names;
    }

    function getSwatch(name, fallback) {
        var sw = doc.swatches.itemByName(name);
        if (sw.isValid) return sw;
        sw = doc.swatches.itemByName(fallback);
        if (sw.isValid) return sw;
        throw new Error("Не найден образец «" + name + "».");
    }

    function findQRGroup(item) {
        var o = item;
        for (var d = 0; o && d < 12; d++) {
            var cn = "";
            try {
                cn = o.constructor.name;
            } catch (e) {
                return null;
            }
            if (cn === "Group") {
                try {
                    if (o.extractLabel(LABEL_KEY)) return o;
                } catch (e2) {}
            }
            if (cn === "Spread" || cn === "Page" || cn === "Document" ||
                cn === "MasterSpread" || cn === "Application") return null;
            o = o.parent;
        }
        return null;
    }

    function isEmptyFrame(o) {
        try {
            var cn = o.constructor.name;
            if (cn !== "Rectangle" && cn !== "Oval" && cn !== "Polygon") return false;
            return o.allPageItems.length === 0;
        } catch (e) {
            return false;
        }
    }

    function presetNames() {
        var s = app.extractLabel(PRESET_LIST_KEY);
        if (!s) return [];
        var a = s.split("\n"), r = [];
        for (var i = 0; i < a.length; i++) if (a[i]) r.push(a[i]);
        return r;
    }

    function savePresetNames(list) {
        app.insertLabel(PRESET_LIST_KEY, list.join("\n"));
    }

    function clone(o) {
        var r = {};
        for (var k in o) if (o.hasOwnProperty(k)) r[k] = o[k];
        return r;
    }

    // ---------------------------------------------------------------------
    // ЦВЕТА ОБРАЗЦОВ ДЛЯ ПРЕВЬЮ (приблизительно, в RGB 0..1)
    // ---------------------------------------------------------------------

    function labToRgb(L, a, b) {
        var fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
        function finv(t) {
            return t > 6 / 29 ? t * t * t : 3 * (6 / 29) * (6 / 29) * (t - 4 / 29);
        }
        var X = 0.9642 * finv(fx), Y = finv(fy), Z = 0.8249 * finv(fz);   // белая точка D50
        var lin = [
            3.1338561 * X - 1.6168667 * Y - 0.4906146 * Z,
            -0.9787684 * X + 1.9161415 * Y + 0.0334540 * Z,
            0.0719453 * X - 0.2289914 * Y + 1.4052427 * Z
        ];
        for (var i = 0; i < 3; i++) {
            var c = Math.max(0, Math.min(1, lin[i]));
            lin[i] = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
        }
        return lin;
    }

    // Каждая краска — светофильтр своего цвета (близко к тому, как CMYK
    // выглядит на экране InDesign: 100K — тёмно-серый, а не чистый чёрный)
    var INK_RGB = [[0, 0.68, 0.94], [0.93, 0, 0.55], [1, 0.95, 0], [0.14, 0.12, 0.13]];

    function cmykToRgb(v) {
        var out = [1, 1, 1];
        for (var i = 0; i < 4; i++) {
            var a = Math.max(0, Math.min(1, v[i] / 100));
            for (var j = 0; j < 3; j++) out[j] *= 1 - a * (1 - INK_RGB[i][j]);
        }
        return out;
    }

    // Color / Tint / Gradient / MixedInk -> [r, g, b] или null (None)
    function colorRGB(c, depth) {
        if (!c || depth > 4) return null;
        var cn = "", i;
        try {
            cn = c.constructor.name;
            if (cn === "Swatch") {
                c = c.getElements()[0];
                cn = c.constructor.name;
            }
            if (cn === "Color") {
                var v = c.colorValue, sp = c.space;
                if (sp === ColorSpace.RGB) return [v[0] / 255, v[1] / 255, v[2] / 255];
                if (sp === ColorSpace.CMYK) return cmykToRgb(v);
                if (sp === ColorSpace.LAB) return labToRgb(v[0], v[1], v[2]);
                return null;
            }
            if (cn === "Tint") {
                var base = colorRGB(c.baseColor, (depth || 0) + 1);
                if (!base) return null;
                var t = c.tintValue >= 0 ? c.tintValue / 100 : 1;
                return [1 - (1 - base[0]) * t, 1 - (1 - base[1]) * t, 1 - (1 - base[2]) * t];
            }
            if (cn === "Gradient") {
                var stops = c.gradientStops, sum = [0, 0, 0], cnt = 0;
                for (i = 0; i < stops.length; i++) {
                    var sc = colorRGB(stops[i].stopColor, (depth || 0) + 1);
                    if (!sc) continue;
                    sum[0] += sc[0];
                    sum[1] += sc[1];
                    sum[2] += sc[2];
                    cnt++;
                }
                return cnt ? [sum[0] / cnt, sum[1] / cnt, sum[2] / cnt] : null;
            }
            if (cn === "MixedInk") return [0.45, 0.45, 0.45];
        } catch (e) {}
        return null;
    }

    function swatchColors(names) {
        var map = {};
        for (var i = 0; i < names.length; i++) {
            if (names[i] === "None") continue;
            try {
                var rgb = colorRGB(doc.swatches.itemByName(names[i]), 0);
                if (rgb) map[names[i]] = rgb;
            } catch (e) {}
        }
        return map;
    }

    // ---------------------------------------------------------------------
    // МИНИАТЮРА ЛОГОТИПА ДЛЯ ПРЕВЬЮ
    // PNG показывается как есть. SVG (и очень большой PNG) InDesign
    // растрирует в скрытом временном документе; результат кешируется
    // в папке временных файлов, поэтому это происходит один раз на файл.
    // ---------------------------------------------------------------------

    var logoCache = {};

    function hashStr(str) {
        var h = 5381;
        for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
        return (h >>> 0).toString(16);
    }

    // Размер PNG в пикселях из заголовка IHDR
    function pngSize(file) {
        var f = File(file);
        f.encoding = "BINARY";
        if (!f.open("r")) return null;
        var s = f.read(24);
        f.close();
        if (s.length < 24 || s.substring(1, 4) !== "PNG") return null;
        function u32(o) {
            return s.charCodeAt(o) * 16777216 + s.charCodeAt(o + 1) * 65536 +
                s.charCodeAt(o + 2) * 256 + s.charCodeAt(o + 3);
        }
        var w = u32(16), h = u32(20);
        return w > 0 && h > 0 ? { w: w, h: h } : null;
    }

    // Пропорции SVG по атрибутам width / height или viewBox
    function svgSize(file) {
        var f = File(file);
        f.encoding = "UTF-8";
        if (!f.open("r")) return null;
        var t = f.read(20000);
        f.close();
        var m = t.match(/<svg\b[^>]*>/i);
        if (!m) return null;
        var tag = m[0];
        var w = tag.match(/\swidth\s*=\s*["']\s*([\d.]+)\s*(px|pt|mm|cm|in|pc)?\s*["']/i);
        var h = tag.match(/\sheight\s*=\s*["']\s*([\d.]+)\s*(px|pt|mm|cm|in|pc)?\s*["']/i);
        if (w && h && (w[2] || "") === (h[2] || "") && Number(w[1]) > 0 && Number(h[1]) > 0) {
            return { w: Number(w[1]), h: Number(h[1]) };
        }
        var vb = tag.match(/viewBox\s*=\s*["']\s*[-\d.eE+]+[\s,]+[-\d.eE+]+[\s,]+([\d.eE+]+)[\s,]+([\d.eE+]+)/i);
        if (vb && Number(vb[1]) > 0 && Number(vb[2]) > 0) return { w: Number(vb[1]), h: Number(vb[2]) };
        return null;
    }

    /*
        Растрирует логотип через InDesign: скрытый документ, фрейм 200×200 pt,
        вписать пропорционально (как при вставке в код), экспорт PNG.
        Возвращает пропорции (ширина / высота) или 0.
    */
    function rasterizeLogo(src, out, targetPx) {
        var pp = app.pngExportPreferences;
        var keys = ["exportResolution", "transparentBackground", "antiAlias", "pngQuality",
            "pngColorSpace", "pngExportRange", "pageString", "exportingSpread", "useDocumentBleeds"];
        var saved = {}, i, tmp = null, oldUI = null, oldUnits = null;
        for (i = 0; i < keys.length; i++) {
            try {
                saved[keys[i]] = pp[keys[i]];
            } catch (e0) {}
        }
        try {
            try {
                oldUI = app.scriptPreferences.userInteractionLevel;
                app.scriptPreferences.userInteractionLevel = UserInteractionLevels.NEVER_INTERACT;
            } catch (e1) {
                oldUI = null;
            }
            try {
                oldUnits = app.scriptPreferences.measurementUnit;
                app.scriptPreferences.measurementUnit = MeasurementUnits.POINTS;
            } catch (e2) {
                oldUnits = null;
            }

            tmp = app.documents.add(false);
            var none = tmp.swatches.itemByName("None");
            var page = tmp.pages[0];
            var fr = page.rectangles.add();
            fr.geometricBounds = [0, 0, 200, 200];
            fr.place(src);
            fr.fit(FitOptions.PROPORTIONALLY);
            fr.fit(FitOptions.FRAME_TO_CONTENT);
            fr.fillColor = none;
            fr.strokeColor = none;
            var b = fr.geometricBounds, w = b[3] - b[1], h = b[2] - b[0];
            if (!(w > 0 && h > 0)) return 0;

            pp.exportResolution = Math.max(1, Math.min(2400, targetPx * 72 / Math.max(w, h)));
            pp.transparentBackground = true;
            pp.antiAlias = true;
            try {
                pp.pngQuality = PNGQualityEnum.HIGH;
            } catch (e3) {}
            try {
                pp.pngColorSpace = PNGColorSpaceEnum.RGB;
            } catch (e4) {}

            try {
                fr.exportFile(ExportFormat.PNG_FORMAT, out, false);
            } catch (e5) {
                // запасной путь: страница размером с логотип
                tmp.documentPreferences.facingPages = false;
                tmp.documentPreferences.pageWidth = w;
                tmp.documentPreferences.pageHeight = h;
                var pb = page.bounds;
                fr.move([pb[1], pb[0]]);
                pp.pngExportRange = PNGExportRangeEnum.EXPORT_RANGE;
                pp.pageString = page.name;
                pp.exportingSpread = false;
                try {
                    pp.useDocumentBleeds = false;
                } catch (e6) {}
                tmp.exportFile(ExportFormat.PNG_FORMAT, out, false);
            }
            return out.exists ? w / h : 0;
        } finally {
            if (tmp) {
                try {
                    tmp.close(SaveOptions.NO);
                } catch (e7) {}
            }
            for (var k in saved) {
                try {
                    pp[k] = saved[k];
                } catch (e8) {}
            }
            try {
                if (oldUI !== null) app.scriptPreferences.userInteractionLevel = oldUI;
            } catch (e9) {}
            try {
                if (oldUnits !== null) app.scriptPreferences.measurementUnit = oldUnits;
            } catch (e10) {}
        }
    }

    /*
        -> { img: ScriptUIImage | null, aspect: ширина / высота } или null,
        если файла нет. Результат запоминается до конца работы скрипта.
    */
    function logoPreview(path) {
        if (!path) return null;
        var ext = extOf(path);
        if (ext !== "svg" && ext !== "png") return null;
        var f = File(path);
        if (!f.exists) return null;

        var key;
        try {
            key = f.fsName + "|" + f.modified.getTime() + "|" + f.length;
        } catch (e0) {
            key = String(path);
        }
        if (logoCache.hasOwnProperty(key)) return logoCache[key];

        var res = { img: null, aspect: 1 };
        var dim = null;
        try {
            dim = ext === "png" ? pngSize(f) : svgSize(f);
        } catch (e1) {}
        if (dim) res.aspect = dim.w / dim.h;

        var direct = ext === "png" && dim && Math.max(dim.w, dim.h) <= 800;
        if (!direct) {
            var thumb = File(Folder.temp.fsName + "/QRStudio_logo_" + hashStr(key) + ".png");
            try {
                if (!thumb.exists) {
                    var a = rasterizeLogo(f, thumb, 240);
                    if (a > 0) res.aspect = a;
                } else {
                    var td = pngSize(thumb);
                    if (td) res.aspect = td.w / td.h;
                }
                if (thumb.exists) res.img = ScriptUI.newImage(thumb);
            } catch (e2) {
                res.img = null;
            }
        }
        if (!res.img && ext === "png") {
            try {
                res.img = ScriptUI.newImage(f);
            } catch (e3) {}
        }

        logoCache[key] = res;
        return res;
    }

    // ---------------------------------------------------------------------
    // КОНТЕКСТ ЗАПУСКА
    // ---------------------------------------------------------------------

    var settings = copyDefaults();
    extend(settings, QRCore.deserialize(app.extractLabel(LAST_KEY)));
    settings.batchOn = false;

    var editGroup = null;
    var selFrame = null;

    if (app.selection.length === 1) {
        editGroup = findQRGroup(app.selection[0]);
        if (!editGroup) {
            try {
                if (app.selection[0].geometricBounds) selFrame = app.selection[0];
            } catch (e) {}
        }
    }

    var editData = null;
    if (editGroup) {
        editData = QRCore.deserialize(editGroup.extractLabel(LABEL_KEY));
        extend(settings, editData);
        settings.batchOn = false;
    }

    if (settings.placeMode === 1 && !selFrame) settings.placeMode = 0;

    var SW = swatchNames();
    var SW_RGB = swatchColors(SW);

    // ---------------------------------------------------------------------
    // ДИАЛОГ
    // ---------------------------------------------------------------------

    function runDialog() {

        var binds = [];
        var refreshHandlers = [];
        var previewState = null;
        var batchCount = 0;

        function bind(key, ctrl, kind, extra) {
            binds.push({ key: key, ctrl: ctrl, kind: kind, extra: extra });
            return ctrl;
        }

        function watch(ctrl) {
            refreshHandlers.push(ctrl);
            return ctrl;
        }

        function addRow(parent, label, w) {
            var g = parent.add("group");
            g.orientation = "row";
            g.alignChildren = ["left", "center"];
            var st = g.add("statictext", undefined, label);
            st.preferredSize = [w || 165, -1];
            return g;
        }

        function addNum(parent, key, label, unit) {
            var g = addRow(parent, label);
            var e = g.add("edittext", undefined, "");
            e.characters = 6;
            if (unit) g.add("statictext", undefined, unit);
            bind(key, e, "num");
            watch(e);
            return e;
        }

        function addText(parent, key, label, multiline, height, width) {
            var g = parent.add("group");
            g.orientation = "column";
            g.alignChildren = "fill";
            g.spacing = 2;
            g.add("statictext", undefined, label);
            var e = multiline ?
                g.add("edittext", undefined, "", { multiline: true, scrolling: true }) :
                g.add("edittext", undefined, "");
            e.preferredSize = [width || 380, multiline ? (height || 70) : -1];
            bind(key, e, "text");
            watch(e);
            return e;
        }

        function addList(parent, key, label, items) {
            var g = addRow(parent, label);
            var d = g.add("dropdownlist", undefined, items);
            d.preferredSize = [200, -1];
            d.selection = 0;
            bind(key, d, "list");
            watch(d);
            return d;
        }

        function addSwatchList(parent, key, label, withNone, sameAsCodeLabel) {
            var items = [], values = [];
            if (sameAsCodeLabel) {
                items.push(sameAsCodeLabel);
                values.push("");
            }
            for (var i = 0; i < SW.length; i++) {
                if (!withNone && SW[i] === "None") continue;
                items.push(SW[i] === "None" ? "None (нет)" : SW[i]);
                values.push(SW[i]);
            }
            var g = addRow(parent, label);
            var d = g.add("dropdownlist", undefined, items);
            d.preferredSize = [200, -1];
            d.selection = 0;
            bind(key, d, "swatch", values);
            watch(d);
            return d;
        }

        function addCheck(parent, key, label) {
            var c = parent.add("checkbox", undefined, label);
            bind(key, c, "check");
            watch(c);
            return c;
        }

        function addFile(parent, key, label, filter, dialogTitle) {
            var g = parent.add("group");
            g.orientation = "column";
            g.alignChildren = "fill";
            g.spacing = 2;
            g.add("statictext", undefined, label);
            var r = g.add("group");
            var e = r.add("edittext", undefined, "");
            e.preferredSize = [290, -1];
            var b = r.add("button", undefined, "Обзор…");
            b.onClick = function () {
                var f = File.openDialog(dialogTitle, filter);
                if (f) {
                    e.text = f.fsName;
                    refresh();
                }
            };
            bind(key, e, "text");
            watch(e);
            return e;
        }

        var dlg = new Window("dialog",
            "QR Studio " + VERSION + (editGroup ? " — редактирование" : ""));
        dlg.orientation = "column";
        dlg.alignChildren = "fill";
        dlg.spacing = 10;
        dlg.margins = 16;

        // --- Пресеты ---

        var presetRow = dlg.add("group");
        presetRow.alignChildren = ["left", "center"];
        presetRow.add("statictext", undefined, "Пресет оформления:");
        var presetList = presetRow.add("dropdownlist", undefined, []);
        presetList.preferredSize = [220, -1];
        var presetSaveBtn = presetRow.add("button", undefined, "Сохранить…");
        var presetDelBtn = presetRow.add("button", undefined, "Удалить");

        var main = dlg.add("group");
        main.orientation = "row";
        main.alignChildren = ["fill", "top"];

        var tabs = main.add("tabbedpanel");
        tabs.alignChildren = "fill";
        tabs.preferredSize = [440, 480];

        // --- Вкладка: Содержимое ---

        var tContent = tabs.add("tab", undefined, "Содержимое");
        tContent.alignChildren = "fill";
        tContent.margins = 12;

        var typeList = addList(tContent, "type", "Тип:", QRCore.CONTENT_TYPES);

        var stack = tContent.add("group");
        stack.orientation = "stack";
        stack.alignChildren = ["fill", "top"];

        var pages = [];

        function addPage() {
            var p = stack.add("group");
            p.orientation = "column";
            p.alignChildren = "fill";
            p.spacing = 6;
            pages.push(p);
            return p;
        }

        var p0 = addPage();
        addText(p0, "url", "Адрес (https:// добавится сам, если не указан):");

        var p1 = addPage();
        addText(p1, "text", "Текст:", true, 160);

        var p2 = addPage();
        addText(p2, "email", "Email получателя:");
        addText(p2, "emailSubj", "Тема письма:");
        addText(p2, "emailBody", "Текст письма:", true, 80);

        var p3 = addPage();
        addText(p3, "phone", "Номер телефона:");

        var p4 = addPage();
        addText(p4, "smsNum", "Номер телефона:");
        addText(p4, "smsText", "Текст сообщения:", true, 80);

        var p5 = addPage();
        addText(p5, "wifiSsid", "Имя сети (SSID):");
        addText(p5, "wifiPass", "Пароль:");
        addList(p5, "wifiSec", "Шифрование:", ["WPA / WPA2 / WPA3", "WEP", "Без пароля"]);
        addCheck(p5, "wifiHidden", "Скрытая сеть");

        var p6 = addPage();
        var vcCols = p6.add("group");
        vcCols.orientation = "row";
        vcCols.alignChildren = ["fill", "top"];
        var vcA = vcCols.add("group");
        vcA.orientation = "column";
        vcA.alignChildren = "fill";
        var vcB = vcCols.add("group");
        vcB.orientation = "column";
        vcB.alignChildren = "fill";
        addText(vcA, "vcFirst", "Имя:", false, 0, 185);
        addText(vcB, "vcLast", "Фамилия:", false, 0, 185);
        addText(vcA, "vcOrg", "Организация:", false, 0, 185);
        addText(vcB, "vcTitle", "Должность:", false, 0, 185);
        addText(vcA, "vcPhone", "Рабочий телефон:", false, 0, 185);
        addText(vcB, "vcMobile", "Мобильный:", false, 0, 185);
        addText(vcA, "vcEmail", "Email:", false, 0, 185);
        addText(vcB, "vcUrl", "Сайт:", false, 0, 185);
        addText(p6, "vcAddr", "Адрес:");

        var batchNote = tContent.add("statictext", undefined,
            "Включён пакетный режим: содержимое берётся из файла.");

        // --- Вкладка: Вид ---

        var tLook = tabs.add("tab", undefined, "Вид");
        tLook.alignChildren = "fill";
        tLook.margins = 12;
        tLook.spacing = 6;

        addNum(tLook, "sizeMM", "Размер кода:", "мм");
        addNum(tLook, "quiet", "Белое поле вокруг:", "модулей (норма 4)");
        addList(tLook, "ecl", "Коррекция ошибок:", [
            "Авто (H с логотипом, иначе M)",
            "L — до 7% потерь",
            "M — до 15% потерь",
            "Q — до 25% потерь",
            "H — до 30% потерь"
        ]);

        addList(tLook, "moduleStyle", "Стиль модулей:", [
            "Квадраты",
            "Плавный контур",
            "Скруглённые модули",
            "Точки"
        ]);
        var roundEdit = addNum(tLook, "roundness", "Скругление модулей:", "% (0–50)");
        var scaleEdit = addNum(tLook, "moduleScale", "Размер модуля:", "% (30–100)");

        addList(tLook, "eyeOuter", "Рамка «глаз»:", ["Квадрат", "Скруглённая", "Круг"]);
        addList(tLook, "eyeInner", "Центр «глаз»:", ["Квадрат", "Скруглённый", "Круг"]);

        addSwatchList(tLook, "codeSwatch", "Цвет кода:", false);
        addSwatchList(tLook, "eyeSwatch", "Цвет «глаз»:", false, "Как у кода");
        addSwatchList(tLook, "bgSwatch", "Фон кода с полем:", true);

        // --- Вкладка: Логотип ---

        var tLogo = tabs.add("tab", undefined, "Логотип");
        tLogo.alignChildren = "fill";
        tLogo.margins = 12;
        tLogo.spacing = 6;

        addCheck(tLogo, "logoOn", "Добавить логотип в центр");
        var logoGroup = tLogo.add("group");
        logoGroup.orientation = "column";
        logoGroup.alignChildren = "fill";
        logoGroup.spacing = 6;

        addFile(logoGroup, "logoPath", "Файл логотипа (SVG или PNG):",
            "Логотип:*.svg;*.png", "Выбери логотип SVG или PNG");
        addNum(logoGroup, "logoPct", "Размер логотипа:", "% от кода (5–30)");

        addCheck(logoGroup, "plateOn", "Подложка под логотипом");
        var plateGroup = logoGroup.add("group");
        plateGroup.orientation = "column";
        plateGroup.alignChildren = "fill";
        plateGroup.spacing = 6;
        addNum(plateGroup, "platePct", "Размер подложки:", "% от кода (до 40)");
        addList(plateGroup, "plateShape", "Форма подложки:",
            ["Квадрат", "Круг", "Скруглённый квадрат", "Прямоугольник по логотипу"]);
        var radiusEdit = addNum(plateGroup, "plateRadius", "Скругление углов:", "% (0–50)");
        addSwatchList(plateGroup, "plateSwatch", "Цвет подложки:", true);
        addNum(plateGroup, "plateStrokeW", "Обводка подложки:", "pt (0 — нет)");
        var strokeSwList = addSwatchList(plateGroup, "plateStrokeSwatch", "Цвет обводки:", false);

        addCheck(logoGroup, "cutout", "Вырезать модули под логотипом");

        // --- Вкладка: Размещение ---

        var tPlace = tabs.add("tab", undefined, "Размещение");
        tPlace.alignChildren = "fill";
        tPlace.margins = 12;
        tPlace.spacing = 6;

        var placePanel = tPlace.add("panel", undefined, "Куда поставить");
        placePanel.alignChildren = "left";
        placePanel.margins = 12;
        var rbCenter = placePanel.add("radiobutton", undefined, "В центр активной страницы");
        var rbFrame = placePanel.add("radiobutton", undefined,
            "В выделенный объект (вписать по размеру)");
        placePanel.add("statictext", undefined,
            "Пустой выделенный фрейм будет заменён кодом.");
        bind("placeMode", [rbCenter, rbFrame], "radio");
        watch(rbCenter);
        watch(rbFrame);

        var replaceCheck = null;
        if (editGroup) {
            replaceCheck = tPlace.add("checkbox", undefined,
                "Заменить выделенный QR (иначе создать новый рядом)");
            replaceCheck.value = true;
        }

        var capPanel = tPlace.add("panel", undefined, "Подпись под кодом");
        capPanel.alignChildren = "fill";
        capPanel.margins = 12;
        capPanel.spacing = 6;
        addCheck(capPanel, "captionOn", "Добавить подпись");
        var capGroup = capPanel.add("group");
        capGroup.orientation = "column";
        capGroup.alignChildren = "fill";
        capGroup.spacing = 6;
        addText(capGroup, "captionText", "Текст ({text} — содержимое кода):", false, 0, 360);
        addNum(capGroup, "captionPt", "Кегль:", "pt");
        addNum(capGroup, "captionGap", "Отступ от кода:", "мм");

        // --- Вкладка: Пакет ---

        var tBatch = tabs.add("tab", undefined, "Пакет");
        tBatch.alignChildren = "fill";
        tBatch.margins = 12;
        tBatch.spacing = 6;

        addCheck(tBatch, "batchOn", "Пакетная генерация из файла");
        var batchGroup = tBatch.add("group");
        batchGroup.orientation = "column";
        batchGroup.alignChildren = "fill";
        batchGroup.spacing = 6;
        addFile(batchGroup, "batchFile", "Файл CSV / TXT (UTF-8):",
            "Таблица:*.csv;*.txt", "Выбери файл со списком");
        addList(batchGroup, "batchSep", "Разделитель столбцов:",
            ["Табуляция", "Точка с запятой", "Запятая", "Нет (строка целиком)"]);
        addNum(batchGroup, "batchGap", "Промежуток между кодами:", "мм");
        var batchInfo = batchGroup.add("statictext", undefined,
            "1-й столбец — содержимое, 2-й (необязательно) — подпись.\n" +
            "Коды раскладываются сеткой в полях страницы,\n" +
            "новые страницы добавляются автоматически.",
            { multiline: true });
        batchInfo.preferredSize = [380, 60];
        var batchCountText = batchGroup.add("statictext", undefined, "");
        batchCountText.preferredSize = [380, -1];

        // --- Превью ---

        var right = main.add("panel", undefined, "Превью");
        right.alignChildren = "fill";
        right.margins = 12;
        var canvas = right.add("group");
        canvas.preferredSize = [230, 230];
        var info = right.add("statictext", undefined, "", { multiline: true });
        info.preferredSize = [230, 130];

        // --- Кнопки ---

        var buttons = dlg.add("group");
        buttons.alignment = "right";
        buttons.add("button", undefined, "Отмена", { name: "cancel" });
        var okBtn = buttons.add("button", undefined,
            editGroup ? "Обновить QR" : "Создать QR", { name: "ok" });

        // ---------------------------------------------------------------------
        // ДАННЫЕ <-> ИНТЕРФЕЙС
        // ---------------------------------------------------------------------

        function readUI() {
            var s = copyDefaults();
            for (var i = 0; i < binds.length; i++) {
                var b = binds[i], c = b.ctrl;
                if (b.kind === "text") s[b.key] = c.text;
                else if (b.kind === "num") s[b.key] = num(c.text);
                else if (b.kind === "check") s[b.key] = c.value;
                else if (b.kind === "list") s[b.key] = c.selection ? c.selection.index : 0;
                else if (b.kind === "swatch") s[b.key] = c.selection ? b.extra[c.selection.index] : "";
                else if (b.kind === "radio") {
                    for (var j = 0; j < c.length; j++) if (c[j].value) s[b.key] = j;
                }
            }
            return s;
        }

        function applyUI(s, skipKeys) {
            for (var i = 0; i < binds.length; i++) {
                var b = binds[i], c = b.ctrl, v = s[b.key];
                if (v === undefined) continue;
                if (skipKeys && skipKeys[b.key]) continue;
                if (b.kind === "text" || b.kind === "num") c.text = String(v);
                else if (b.kind === "check") c.value = !!v;
                else if (b.kind === "list") {
                    if (v >= 0 && v < c.items.length) c.selection = v;
                } else if (b.kind === "swatch") {
                    var idx = 0;
                    for (var j = 0; j < b.extra.length; j++) {
                        if (b.extra[j] === v) {
                            idx = j;
                            break;
                        }
                    }
                    c.selection = idx;
                } else if (b.kind === "radio") {
                    for (var k = 0; k < c.length; k++) c[k].value = (k === v);
                }
            }
        }

        function presetData(s) {
            var p = {};
            for (var k in s) {
                if (s.hasOwnProperty(k) && !CONTENT_KEYS[k] && !BATCH_KEYS[k] &&
                    k !== "placeMode") p[k] = s[k];
            }
            return p;
        }

        function fillPresetList(selectName) {
            var names = presetNames();
            presetList.removeAll();
            presetList.add("item", "— не выбран —");
            var sel = 0;
            for (var i = 0; i < names.length; i++) {
                presetList.add("item", names[i]);
                if (names[i] === selectName) sel = i + 1;
            }
            presetList.selection = sel;
        }

        // ---------------------------------------------------------------------
        // ПРОВЕРКА НАСТРОЕК
        // ---------------------------------------------------------------------

        function validate(s) {
            if (isNaN(s.sizeMM) || s.sizeMM < 5 || s.sizeMM > 1000) {
                return "Размер кода должен быть от 5 до 1000 мм.";
            }
            if (isNaN(s.quiet) || s.quiet < 0 || s.quiet > 10 || s.quiet !== Math.floor(s.quiet)) {
                return "Белое поле — целое число модулей от 0 до 10.";
            }
            if ((s.moduleStyle === 1 || s.moduleStyle === 2) &&
                (isNaN(s.roundness) || s.roundness < 0 || s.roundness > 50)) {
                return "Скругление модулей должно быть от 0 до 50%.";
            }
            if (s.moduleStyle >= 2 &&
                (isNaN(s.moduleScale) || s.moduleScale < 30 || s.moduleScale > 100)) {
                return "Размер модуля должен быть от 30 до 100%.";
            }
            if (s.logoOn) {
                var ext = extOf(s.logoPath);
                if (!s.logoPath || !File(s.logoPath).exists || (ext !== "svg" && ext !== "png")) {
                    return "Выбери существующий файл логотипа SVG или PNG.";
                }
                if (isNaN(s.logoPct) || s.logoPct < 5 || s.logoPct > 30) {
                    return "Размер логотипа должен быть от 5 до 30%.";
                }
                if (s.plateOn) {
                    if (isNaN(s.platePct) || s.platePct < s.logoPct || s.platePct > 40) {
                        return "Подложка должна быть не меньше логотипа и не больше 40%.";
                    }
                    if ((s.plateShape === 2 || s.plateShape === 3) &&
                        (isNaN(s.plateRadius) || s.plateRadius < 0 || s.plateRadius > 50)) {
                        return "Скругление подложки должно быть от 0 до 50%.";
                    }
                    if (isNaN(s.plateStrokeW) || s.plateStrokeW < 0 || s.plateStrokeW > 20) {
                        return "Обводка подложки должна быть от 0 до 20 pt.";
                    }
                }
            }
            if (s.captionOn) {
                if (isNaN(s.captionPt) || s.captionPt < 3 || s.captionPt > 72) {
                    return "Кегль подписи должен быть от 3 до 72 pt.";
                }
                if (isNaN(s.captionGap) || s.captionGap < 0 || s.captionGap > 100) {
                    return "Отступ подписи должен быть от 0 до 100 мм.";
                }
            }
            if (s.batchOn) {
                if (!s.batchFile || !File(s.batchFile).exists) {
                    return "Выбери файл для пакетной генерации.";
                }
                if (isNaN(s.batchGap) || s.batchGap < 0 || s.batchGap > 100) {
                    return "Промежуток между кодами должен быть от 0 до 100 мм.";
                }
            } else {
                var c = QRCore.buildContent(s);
                if (c.error) return c.error;
            }
            return null;
        }

        // ---------------------------------------------------------------------
        // ПРЕВЬЮ
        // ---------------------------------------------------------------------

        var batchCache = { path: "", sep: -1, items: null, error: null };

        function batchItems(s) {
            if (batchCache.path !== s.batchFile || batchCache.sep !== s.batchSep) {
                batchCache.path = s.batchFile;
                batchCache.sep = s.batchSep;
                batchCache.items = null;
                batchCache.error = null;
                if (s.batchFile && File(s.batchFile).exists) {
                    try {
                        batchCache.items = QRCore.parseBatch(readTextFile(s.batchFile), s.batchSep);
                    } catch (e) {
                        batchCache.error = e.message;
                    }
                }
            }
            return batchCache;
        }

        function previewText(s) {
            if (s.batchOn) {
                var bc = batchItems(s);
                batchCount = bc.items ? bc.items.length : 0;
                if (bc.error) return { text: "", error: bc.error };
                if (!bc.items) return { text: "", error: "Выбери файл для пакетной генерации." };
                if (!bc.items.length) return { text: "", error: "В файле нет строк." };
                return { text: bc.items[0].content, caption: bc.items[0].caption, error: null };
            }
            return QRCore.buildContent(s);
        }

        function updateEnabled(s) {
            for (var i = 0; i < pages.length; i++) pages[i].visible = (i === s.type);
            typeList.enabled = !s.batchOn;
            stack.enabled = !s.batchOn;
            batchNote.visible = s.batchOn;

            roundEdit.parent.enabled = (s.moduleStyle === 1 || s.moduleStyle === 2);
            scaleEdit.parent.enabled = (s.moduleStyle >= 2);

            logoGroup.enabled = s.logoOn;
            plateGroup.enabled = s.plateOn;
            radiusEdit.parent.enabled = (s.plateShape === 2 || s.plateShape === 3);
            strokeSwList.parent.enabled = (s.plateStrokeW > 0);

            capGroup.enabled = s.captionOn;
            batchGroup.enabled = s.batchOn;

            rbFrame.enabled = !!selFrame && !s.batchOn && !editGroup;
            rbCenter.enabled = !editGroup;
            if (!rbFrame.enabled && rbFrame.value) {
                rbFrame.value = false;
                rbCenter.value = true;
            }
        }

        // Числа для превью: пустые и неверные значения заменяются допустимыми,
        // чтобы миниатюра не ломалась, пока поле редактируется.
        var PREVIEW_RANGES = {
            sizeMM: [5, 1000], quiet: [0, 10], roundness: [0, 50], moduleScale: [30, 100],
            logoPct: [1, 40], platePct: [1, 60], plateRadius: [0, 50], plateStrokeW: [0, 20],
            captionPt: [3, 72], captionGap: [0, 100]
        };

        function previewSettings(s) {
            var p = clone(s);
            for (var k in PREVIEW_RANGES) {
                if (!PREVIEW_RANGES.hasOwnProperty(k)) continue;
                var v = p[k], r = PREVIEW_RANGES[k];
                if (typeof v !== "number" || isNaN(v)) v = DEFAULTS[k];
                p[k] = Math.max(r[0], Math.min(r[1], v));
            }
            p.quiet = Math.round(p.quiet);
            return p;
        }

        function swatchRGB(name) {
            return SW_RGB.hasOwnProperty(name) ? SW_RGB[name] : null;
        }

        function previewColors(s) {
            var code = swatchRGB(s.codeSwatch) || [0, 0, 0];
            return {
                code: code,
                eye: s.eyeSwatch ? (swatchRGB(s.eyeSwatch) || code) : code,
                bg: s.bgSwatch && s.bgSwatch !== "None" ? swatchRGB(s.bgSwatch) : null,
                plate: swatchRGB(s.plateSwatch),
                stroke: s.plateStrokeW > 0 ? swatchRGB(s.plateStrokeSwatch) : null
            };
        }

        function refresh() {
            var s = readUI();
            updateEnabled(s);

            previewState = null;
            var c = previewText(s);
            batchCountText.text = s.batchOn ? ("Строк в файле: " + batchCount) : "";

            if (c.error) {
                info.text = c.error;
            } else {
                try {
                    var lp = s.logoOn ? logoPreview(s.logoPath) : null;
                    s.logoAspect = lp ? lp.aspect : 1;
                    var ps = previewSettings(s);
                    var qr = QRCore.encode(c.text, eclIndex(s), true);
                    var reg = QRCore.logoRegion(ps, qr.size);
                    var cov = QRCore.coverage(qr.size, reg);
                    var cleared = (s.logoOn && s.cutout) ? QRCore.regionCells(qr.size, reg) : null;
                    var cap = s.captionOn ?
                        captionFor(s, c.text, c.caption || null).replace(/[\r\n]+/g, " ") : "";
                    previewState = {
                        qr: qr, cleared: cleared, s: ps, caption: cap,
                        colors: previewColors(ps), logo: lp, scene: null
                    };

                    var lines = [];
                    lines.push("Версия " + qr.version + " (" + qr.size + "×" + qr.size +
                        " модулей), уровень " + qr.eclName);
                    if (!isNaN(s.sizeMM) && s.sizeMM > 0) {
                        var modMM = s.sizeMM / qr.size;
                        lines.push("Модуль: " + modMM.toFixed(2) + " мм" +
                            (modMM < 0.33 ? " — мелко для печати!" : ""));
                    }
                    if (reg) {
                        var safe = QRCore.SAFE_COVERAGE[qr.ecl];
                        lines.push("Перекрытие логотипом: " + Math.round(cov * 100) +
                            "% (рекомендуется до " + Math.round(safe * 100) + "%)" +
                            (cov > safe ? " — РИСК!" : ""));
                    }
                    if (s.logoOn && !lp) lines.push("Логотип: выбери файл SVG или PNG.");
                    else if (lp && !lp.img) lines.push("Миниатюра логотипа недоступна, показан контур.");
                    if (s.batchOn) lines.push("Превью: первая строка файла.");
                    info.text = lines.join("\n");
                } catch (e) {
                    info.text = e.message;
                }
            }

            canvas.hide();
            canvas.show();
        }

        var previewFonts = {};

        function previewFont(px) {
            var size = Math.max(5, Math.round(px));
            if (previewFonts[size]) return previewFonts[size];
            var f = null;
            try {
                f = ScriptUI.newFont("Arial", ScriptUI.FontStyle.REGULAR, size);
            } catch (e) {
                try {
                    f = ScriptUI.newFont("dialog", ScriptUI.FontStyle.REGULAR, size);
                } catch (e2) {
                    f = null;
                }
            }
            previewFonts[size] = f;
            return f;
        }

        canvas.onDraw = function () {
            var g = this.graphics;
            var W = this.size[0], H = this.size[1];

            g.newPath();
            g.rectPath(0, 0, W, H);
            g.fillPath(g.newBrush(g.BrushType.SOLID_COLOR, [1, 1, 1, 1]));

            if (!previewState) return;

            try {
                var st = previewState;
                if (!st.scene || st.sceneW !== W || st.sceneH !== H) {
                    st.scene = QRPreview.build(st, W, H, function (t, px) {
                        var f = previewFont(px);
                        return (f ? g.measureString(t, f) : g.measureString(t))[0];
                    });
                    st.sceneW = W;
                    st.sceneH = H;
                }
                QRPreview.paint(g, st.scene, previewFont);
            } catch (e) {
                try {
                    g.drawString("Превью: " + e.message,
                        g.newPen(g.PenType.SOLID_COLOR, [0.8, 0, 0, 1], 1), 4, 4);
                } catch (e2) {}
            }
        };

        // ---------------------------------------------------------------------
        // СОБЫТИЯ
        // ---------------------------------------------------------------------

        for (var hi = 0; hi < refreshHandlers.length; hi++) {
            var ctl = refreshHandlers[hi];
            var t = ctl.type;
            if (t === "edittext") {
                ctl.onChanging = refresh;
                ctl.onChange = refresh;
            } else if (t === "dropdownlist") {
                ctl.onChange = refresh;
            } else {
                ctl.onClick = refresh;
            }
        }

        presetList.onChange = function () {
            if (!presetList.selection || presetList.selection.index === 0) return;
            var name = presetList.selection.text;
            var data = QRCore.deserialize(app.extractLabel(PRESET_PREFIX + name));
            applyUI(presetData(data));
            refresh();
        };

        presetSaveBtn.onClick = function () {
            var cur = presetList.selection && presetList.selection.index > 0 ?
                presetList.selection.text : "";
            var name = prompt("Название пресета (сохраняется оформление, без содержимого):", cur);
            if (!name) return;
            name = QRCore.trim(name).replace(/[\r\n]/g, " ");
            if (!name) return;
            app.insertLabel(PRESET_PREFIX + name, QRCore.serialize(presetData(readUI())));
            var names = presetNames(), found = false;
            for (var i = 0; i < names.length; i++) if (names[i] === name) found = true;
            if (!found) names.push(name);
            savePresetNames(names);
            fillPresetList(name);
        };

        presetDelBtn.onClick = function () {
            if (!presetList.selection || presetList.selection.index === 0) return;
            var name = presetList.selection.text;
            if (!confirm("Удалить пресет «" + name + "»?")) return;
            app.insertLabel(PRESET_PREFIX + name, "");
            var names = presetNames(), keep = [];
            for (var i = 0; i < names.length; i++) if (names[i] !== name) keep.push(names[i]);
            savePresetNames(keep);
            fillPresetList("");
        };

        okBtn.onClick = function () {
            var s = readUI();
            var err = validate(s);
            if (err) {
                alert(err);
                return;
            }
            if (!s.batchOn) {
                try {
                    var lp = s.logoOn ? logoPreview(s.logoPath) : null;
                    s.logoAspect = lp ? lp.aspect : 1;
                    var qr = QRCore.encode(QRCore.buildContent(s).text, eclIndex(s), true);
                    var cov = QRCore.coverage(qr.size, QRCore.logoRegion(s, qr.size));
                    var safe = QRCore.SAFE_COVERAGE[qr.ecl];
                    if (cov > safe && !confirm(
                        "Логотип перекрывает " + Math.round(cov * 100) + "% кода, " +
                        "а для уровня " + qr.eclName + " рекомендуется не больше " +
                        Math.round(safe * 100) + "%.\n\nКод может не считываться. " +
                        "Уменьшите логотип/подложку или поднимите уровень коррекции.\n\n" +
                        "Всё равно продолжить?")) return;
                } catch (e) {
                    alert(e.message);
                    return;
                }
            }
            dlg.close(1);
        };

        // ---------------------------------------------------------------------
        // ЗАПУСК ДИАЛОГА
        // ---------------------------------------------------------------------

        applyUI(settings);
        if (!rbCenter.value && !rbFrame.value) rbCenter.value = true;
        fillPresetList("");
        tabs.selection = tContent;
        refresh();

        if (dlg.show() !== 1) return null;
        return { s: readUI(), replace: replaceCheck ? replaceCheck.value : false };
    }

    // Режим без окна (для автоматизации и тестов):
    // $.global.QRStudioHeadless = { url: "...", sizeMM: 30, ... }
    var headless = $.global.QRStudioHeadless || null;
    var S, replaceOld;

    if (headless) {
        $.global.QRStudioHeadless = null;
        S = extend(copyDefaults(), headless);
        replaceOld = headless._replace !== false;
    } else {
        var dialogResult = runDialog();
        if (!dialogResult) return;
        S = dialogResult.s;
        replaceOld = dialogResult.replace;

        var toStore = {};
        for (var key in S) {
            if (S.hasOwnProperty(key) && !BATCH_KEYS[key]) toStore[key] = S[key];
        }
        app.insertLabel(LAST_KEY, QRCore.serialize(toStore));
    }

    // =====================================================================
    // ОТРИСОВКА
    // =====================================================================

    var NONE_SW = doc.swatches.itemByName("None");

    // Ключ контура: габариты якорей (в pt) + знак площади.
    function anchorAt(pt) {
        return pt.length === 3 && typeof pt[0] !== "number" ? pt[1] : pt;
    }

    function pathKey(anchors) {
        var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, area = 0;
        for (var i = 0; i < anchors.length; i++) {
            var a = anchors[i], b = anchors[(i + 1) % anchors.length];
            if (a[0] < x0) x0 = a[0];
            if (a[0] > x1) x1 = a[0];
            if (a[1] < y0) y0 = a[1];
            if (a[1] > y1) y1 = a[1];
            area += a[0] * b[1] - b[0] * a[1];
        }
        function r(v) {
            return Math.round(v * 10);
        }
        return { key: r(x0) + "_" + r(y0) + "_" + r(x1) + "_" + r(y1), positive: area > 0 };
    }

    /*
        makeCompoundPath разворачивает все контуры в одну сторону,
        из-за чего «дырки» заливаются. Возвращаем исходные направления.
    */
    function restoreHoles(poly, paths) {
        var want = {}, hasHoles = false, i, j;
        for (i = 0; i < paths.length; i++) {
            var an = [];
            for (j = 0; j < paths[i].length; j++) an.push(paths[i][j][1]);
            var k = pathKey(an);
            want[k.key] = k.positive;
            if (!k.positive) hasHoles = true;
        }
        if (!hasHoles) return;

        var all = poly.paths.everyItem().entirePath;
        for (i = 0; i < all.length; i++) {
            var ep = all[i], anchors = [];
            for (j = 0; j < ep.length; j++) anchors.push(anchorAt(ep[j]));
            var got = pathKey(anchors);
            if (want.hasOwnProperty(got.key) && want[got.key] !== got.positive) {
                poly.paths[i].reverse();
            }
        }
    }

    // Добавление пути в составной контур дорожает с ростом числа путей,
    // поэтому контур собирается порциями и объединяется в конце.
    var CHUNK = 60;

    function makeCompound(container, paths, swatch, name) {
        if (!paths.length) return null;
        var parts = [], poly = null;
        for (var i = 0; i < paths.length; i++) {
            var p;
            if (i % CHUNK === 0) {
                poly = container.polygons.add();
                parts.push(poly);
                p = poly.paths[0];
            } else {
                p = poly.paths.add();
            }
            p.entirePath = paths[i];
            p.pathType = PathType.CLOSED_PATH;
        }
        if (parts.length > 1) {
            poly = parts[0].makeCompoundPath(parts.slice(1));
            restoreHoles(poly, paths);
        } else {
            poly = parts[0];
        }
        poly.fillColor = swatch;
        poly.strokeColor = NONE_SW;
        try {
            poly.name = name;
        } catch (e) {}
        return poly;
    }

    function setBounds(item, top, left, bottom, right) {
        item.geometricBounds = [top, left, bottom, right];
    }

    /*
        Ставит логотип: квадратный фрейм logoPct, картинка вписана
        пропорционально, фрейм подогнан по картинке.
        -> { frame, aspect } (aspect — ширина / высота логотипа)
    */
    function placeLogo(container, s, cx, cy, codePt) {
        var ls = codePt * s.logoPct / 100;
        var logo = container.rectangles.add();
        setBounds(logo, cy - ls / 2, cx - ls / 2, cy + ls / 2, cx + ls / 2);
        logo.fillColor = NONE_SW;
        logo.strokeColor = NONE_SW;
        try {
            logo.place(File(s.logoPath));
            logo.fit(FitOptions.PROPORTIONALLY);
            logo.fit(FitOptions.CENTER_CONTENT);
        } catch (e) {
            logo.remove();
            throw e;
        }
        var aspect = 1;
        try {
            logo.fit(FitOptions.FRAME_TO_CONTENT);
            var b = logo.geometricBounds, w = b[3] - b[1], h = b[2] - b[0];
            if (w > 0 && h > 0) aspect = w / h;
        } catch (e1) {}
        // InDesign может назначить фрейму стиль с обводкой при размещении
        logo.fillColor = NONE_SW;
        logo.strokeColor = NONE_SW;
        try {
            logo.name = "QR логотип";
        } catch (e2) {}
        return { frame: logo, aspect: aspect };
    }

    /*
        Рисует один QR.
        codeLeft / codeTop — левый верхний угол самого кода (без поля).
    */
    function drawQR(container, s, qr, text, codeLeft, codeTop, codePt, caption) {
        var items = [];
        try {
            return drawQRItems(container, s, qr, text, codeLeft, codeTop, codePt, caption, items);
        } catch (e) {
            // не оставлять на странице части недостроенного кода
            for (var i = items.length - 1; i >= 0; i--) {
                try {
                    items[i].remove();
                } catch (e2) {}
            }
            throw e;
        }
    }

    function drawQRItems(container, s, qr, text, codeLeft, codeTop, codePt, caption, items) {
        var n = qr.size;
        var m = codePt / n;
        var q = s.quiet;
        var cx = codeLeft + codePt / 2, cy = codeTop + codePt / 2;

        // Логотип ставится первым: его пропорции нужны для выреза и подложки
        var logo = null, sg = s;
        if (s.logoOn) {
            var placed = placeLogo(container, s, cx, cy, codePt);
            logo = placed.frame;
            items.push(logo);
            sg = clone(s);
            sg.logoAspect = placed.aspect;
        }

        var reg = QRCore.logoRegion(sg, n);
        var cleared = (s.logoOn && s.cutout) ? QRCore.regionCells(n, reg) : null;
        var geo = QRCore.buildGeometry(qr, s, cleared, codeLeft, codeTop, m);

        var codeSw = getSwatch(s.codeSwatch, "Black");
        var eyeSw = s.eyeSwatch ? getSwatch(s.eyeSwatch, "Black") : codeSw;
        var hasBg = s.bgSwatch && s.bgSwatch !== "None";

        if (hasBg) {
            var bg = container.rectangles.add();
            items.push(bg);
            setBounds(bg, codeTop - q * m, codeLeft - q * m,
                codeTop + codePt + q * m, codeLeft + codePt + q * m);
            bg.fillColor = getSwatch(s.bgSwatch, "Paper");
            bg.strokeColor = NONE_SW;
            try {
                bg.name = "QR фон";
            } catch (e0) {}
        }

        var modPoly = makeCompound(container, geo.modules, codeSw, "QR модули");
        if (modPoly) items.push(modPoly);
        var eyePoly = makeCompound(container, geo.eyes, eyeSw, "QR глаза");
        if (eyePoly) items.push(eyePoly);

        if (s.logoOn) {
            if (s.plateOn) {
                var pb = QRCore.plateBox(sg, codePt);
                var plate = s.plateShape === 1 ? container.ovals.add() : container.rectangles.add();
                items.push(plate);
                setBounds(plate, cy - pb.h / 2, cx - pb.w / 2, cy + pb.h / 2, cx + pb.w / 2);
                if ((s.plateShape === 2 || s.plateShape === 3) && pb.r > 0.001) {
                    var rp = pb.r;
                    plate.topLeftCornerOption = CornerOptions.ROUNDED_CORNER;
                    plate.topRightCornerOption = CornerOptions.ROUNDED_CORNER;
                    plate.bottomLeftCornerOption = CornerOptions.ROUNDED_CORNER;
                    plate.bottomRightCornerOption = CornerOptions.ROUNDED_CORNER;
                    plate.topLeftCornerRadius = rp;
                    plate.topRightCornerRadius = rp;
                    plate.bottomLeftCornerRadius = rp;
                    plate.bottomRightCornerRadius = rp;
                }
                plate.fillColor = getSwatch(s.plateSwatch, "Paper");
                if (s.plateStrokeW > 0) {
                    plate.strokeColor = getSwatch(s.plateStrokeSwatch, "Black");
                    plate.strokeWeight = s.plateStrokeW;
                    try {
                        plate.strokeAlignment = StrokeAlignment.INSIDE_ALIGNMENT;
                    } catch (e1) {}
                } else {
                    plate.strokeColor = NONE_SW;
                }
                try {
                    plate.name = "QR подложка";
                } catch (e2) {}
            }

            // логотип создан первым — поднять его над кодом и подложкой
            logo.bringToFront();
        }

        if (s.captionOn && caption) {
            var boxBottom = codeTop + codePt + (hasBg ? q * m : 0);
            var boxLeft = codeLeft - (hasBg ? q * m : 0);
            var boxRight = codeLeft + codePt + (hasBg ? q * m : 0);
            var capTop = boxBottom + mm2pt(s.captionGap);
            var tf = container.textFrames.add();
            items.push(tf);
            setBounds(tf, capTop, boxLeft, capTop + s.captionPt * 6, boxRight);
            tf.textFramePreferences.insetSpacing = [0, 0, 0, 0];
            tf.contents = caption;
            var story = tf.parentStory;
            story.pointSize = s.captionPt;
            story.justification = Justification.CENTER_ALIGN;
            story.fillColor = codeSw;
            try {
                story.hyphenation = false;
            } catch (e4) {}
            try {
                tf.textFramePreferences.autoSizingReferencePoint =
                    AutoSizingReferenceEnum.TOP_CENTER_POINT;
                tf.textFramePreferences.autoSizingType = AutoSizingTypeEnum.HEIGHT_ONLY;
            } catch (e5) {
                try {
                    tf.fit(FitOptions.FRAME_TO_CONTENT);
                } catch (e6) {}
            }
            var pt = s.captionPt;
            while (tf.overflows && pt > 4) {
                pt -= 0.5;
                story.pointSize = pt;
            }
            try {
                tf.name = "QR подпись";
            } catch (e7) {}
        }

        // порядок как раньше: фон, модули, глаза, подложка, логотип, подпись
        var groupItems = [];
        for (var gi = 0; gi < items.length; gi++) {
            if (items[gi] !== logo && items[gi] !== tf) groupItems.push(items[gi]);
        }
        if (logo) groupItems.push(logo);
        if (tf) groupItems.push(tf);
        var group = container.groups.add(groupItems);

        try {
            group.name = "QR Studio — " + text.replace(/[\r\n]+/g, " ").substring(0, 40);
        } catch (e8) {}
        group.label = "QR_STUDIO_VECTOR";

        var store = {};
        for (var k in s) {
            if (s.hasOwnProperty(k) && !BATCH_KEYS[k]) store[k] = s[k];
        }
        var gb = group.geometricBounds;
        store._codeLeft = codeLeft;
        store._codeTop = codeTop;
        store._gTop = gb[0];
        store._gLeft = gb[1];
        group.insertLabel(LABEL_KEY, QRCore.serialize(store));

        return group;
    }

    function captionFor(s, text, fromFile) {
        if (!s.captionOn) return "";
        if (fromFile) return fromFile;
        return String(s.captionText).replace(/\{text\}/g, text);
    }

    function pageArea(page) {
        var b = page.bounds;
        var mp = page.marginPreferences;
        return {
            top: b[0] + mp.top,
            left: b[1] + mp.left,
            bottom: b[2] - mp.bottom,
            right: b[3] - mp.right
        };
    }

    function runSingle() {
        var text = QRCore.buildContent(S).text;
        var qr = QRCore.encode(text, eclIndex(S), true);
        var n = qr.size;
        var hasBg = S.bgSwatch && S.bgSwatch !== "None";
        var codePt = mm2pt(S.sizeMM);
        var container, codeLeft, codeTop, oldGroup = null, toDelete = null;

        if (editGroup) {
            container = editGroup.parentPage || editGroup.parent;
            var ed = editData;
            var gb = editGroup.geometricBounds;
            var dx = 0, dy = 0;
            if (typeof ed._gTop === "number" && typeof ed._gLeft === "number") {
                dy = gb[0] - ed._gTop;
                dx = gb[1] - ed._gLeft;
            }
            var oldCodePt = mm2pt(typeof ed.sizeMM === "number" ? ed.sizeMM : S.sizeMM);
            var ocx = (typeof ed._codeLeft === "number" ? ed._codeLeft : gb[1]) + oldCodePt / 2 + dx;
            var ocy = (typeof ed._codeTop === "number" ? ed._codeTop : gb[0]) + oldCodePt / 2 + dy;
            if (replaceOld) {
                oldGroup = editGroup;
                codeLeft = ocx - codePt / 2;
            } else {
                codeLeft = gb[3] + mm2pt(10);
            }
            codeTop = ocy - codePt / 2;
        } else if (S.placeMode === 1 && selFrame) {
            var b = selFrame.geometricBounds;
            var side = Math.min(b[3] - b[1], b[2] - b[0]);
            codePt = hasBg ? side * n / (n + 2 * S.quiet) : side;
            codeLeft = (b[1] + b[3]) / 2 - codePt / 2;
            codeTop = (b[0] + b[2]) / 2 - codePt / 2;
            container = selFrame.parentPage || selFrame.parent;
            if (isEmptyFrame(selFrame)) toDelete = selFrame;
        } else {
            if (!isLayoutWindow()) {
                throw new Error("Открой документ в обычном режиме макета (не Story Editor).");
            }
            var page = app.activeWindow.activePage;
            var pb = page.bounds;
            container = page;
            codeLeft = (pb[1] + pb[3]) / 2 - codePt / 2;
            codeTop = (pb[0] + pb[2]) / 2 - codePt / 2;
        }

        var group = drawQR(container, S, qr, text, codeLeft, codeTop, codePt,
            captionFor(S, text, null));

        if (oldGroup) oldGroup.remove();
        if (toDelete) toDelete.remove();

        app.select(group);
        return group;
    }

    function runBatch() {
        if (!isLayoutWindow()) {
            throw new Error("Открой документ в обычном режиме макета (не Story Editor).");
        }
        var items = QRCore.parseBatch(readTextFile(S.batchFile), S.batchSep);
        if (!items.length) throw new Error("В файле нет строк для генерации.");

        var codePt = mm2pt(S.sizeMM);
        var hasBg = S.bgSwatch && S.bgSwatch !== "None";
        // наибольшее поле — у самого маленького кода (21 модуль)
        var pad = hasBg ? codePt * S.quiet / 21 : 0;
        var cellW = codePt + 2 * pad;
        var capH = S.captionOn ? mm2pt(S.captionGap) + S.captionPt * 1.25 * 3 : 0;
        var cellH = cellW + capH;
        var gap = mm2pt(S.batchGap);

        var page = app.activeWindow.activePage;
        var area = pageArea(page);
        var cols = Math.floor((area.right - area.left + gap) / (cellW + gap));
        var rows = Math.floor((area.bottom - area.top + gap) / (cellH + gap));
        if (cols < 1 || rows < 1) {
            throw new Error("Код с подписью не помещается в поля страницы. Уменьшите размер.");
        }

        var progress = new Window("palette", "QR Studio — пакетная генерация");
        progress.alignChildren = "fill";
        var bar = progress.add("progressbar", undefined, 0, items.length);
        bar.preferredSize = [320, 12];
        var label = progress.add("statictext", undefined, "");
        label.preferredSize = [320, -1];
        progress.show();

        var errors = [], made = 0, slot = 0, perPage = cols * rows;
        var gridW = cols * cellW + (cols - 1) * gap;
        var startX = area.left + ((area.right - area.left) - gridW) / 2;

        for (var i = 0; i < items.length; i++) {
            if (slot === perPage) {
                page = doc.pages.add(LocationOptions.AFTER, page);
                area = pageArea(page);
                startX = area.left + ((area.right - area.left) - gridW) / 2;
                slot = 0;
            }
            var col = slot % cols, row = Math.floor(slot / cols);
            var cellLeft = startX + col * (cellW + gap);
            var cellTop = area.top + row * (cellH + gap);

            label.text = (i + 1) + " / " + items.length + ": " +
                items[i].content.substring(0, 40);
            bar.value = i + 1;
            progress.update();

            try {
                var qr = QRCore.encode(items[i].content, eclIndex(S), true);
                drawQR(page, S, qr, items[i].content,
                    cellLeft + pad, cellTop + pad, codePt,
                    captionFor(S, items[i].content, items[i].caption));
                made++;
                slot++;
            } catch (e) {
                errors.push("«" + items[i].content.substring(0, 30) + "»: " + e.message);
            }
        }

        progress.close();
        return { made: made, errors: errors };
    }

    // =====================================================================
    // ВЫПОЛНЕНИЕ (одна операция Undo)
    // =====================================================================

    var result = null;
    var oldUnits = null, oldRedraw = null;

    function work() {
        result = S.batchOn ? runBatch() : runSingle();
    }

    try {
        try {
            oldUnits = app.scriptPreferences.measurementUnit;
            app.scriptPreferences.measurementUnit = MeasurementUnits.POINTS;
        } catch (eu) {
            oldUnits = null;
        }
        oldRedraw = app.scriptPreferences.enableRedraw;
        app.scriptPreferences.enableRedraw = false;

        app.doScript(work, ScriptLanguage.JAVASCRIPT, undefined,
            UndoModes.ENTIRE_SCRIPT,
            S.batchOn ? "QR Studio — пакет" :
                (editGroup ? "QR Studio — изменить QR" : "QR Studio — создать QR"));

        if (headless) {
            $.global.QRStudioResult = { ok: true, result: result };
        } else if (S.batchOn) {
            var msg = "Создано QR-кодов: " + result.made + ".";
            if (result.errors.length) {
                msg += "\n\nОшибки (" + result.errors.length + "):\n" +
                    result.errors.slice(0, 10).join("\n") +
                    (result.errors.length > 10 ? "\n…" : "");
            }
            alert(msg);
        }
    } catch (err) {
        if (headless) {
            $.global.QRStudioResult = { ok: false, error: err.message, line: err.line };
        } else alert("Ошибка QR Studio:\n\n" + err.message +
            (err.line ? "\n\nСтрока: " + err.line : ""));
    } finally {
        try {
            if (oldUnits !== null) app.scriptPreferences.measurementUnit = oldUnits;
        } catch (e1) {}
        try {
            if (oldRedraw !== null) app.scriptPreferences.enableRedraw = oldRedraw;
        } catch (e2) {}
    }

})();
