/**
 * 零依賴精簡 YAML 解析器，專為 CAF-26M consortium.yaml 結構設計。
 * 支援：巢狀物件、物件陣列（- key: value）、純量陣列、註解（#）、布林值、數值與引號字串。
 */

function parseScalar(raw) {
  const s = raw.trim();
  if (s === '' || s === 'null' || s === '~') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  if (/^-?\d+$/.test(s)) return Number.parseInt(s, 10);
  if (/^-?\d+\.\d+$/.test(s)) return Number.parseFloat(s);
  if (s === '[]') return [];
  if (s === '{}') return {};
  return s;
}

function stripInlineComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function tokenize(text) {
  const tokens = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const cleaned = stripInlineComment(lines[i]);
    if (!cleaned.trim()) continue;
    const indent = cleaned.match(/^ */)[0].length;
    tokens.push({ lineNo: i + 1, indent, text: cleaned.trim() });
  }
  return tokens;
}

function splitKeyValue(str) {
  const idx = str.indexOf(':');
  if (idx === -1) return null;
  const key = str.slice(0, idx).trim();
  const rest = str.slice(idx + 1).trim();
  return { key, rest };
}

export function parseYAML(yamlText) {
  const tokens = tokenize(yamlText);
  let pos = 0;

  function parseBlock(minIndent) {
    if (pos >= tokens.length || tokens[pos].indent < minIndent) {
      return {};
    }
    const baseIndent = tokens[pos].indent;
    if (tokens[pos].text.startsWith('- ')) {
      return parseArray(baseIndent);
    }
    return parseObject(baseIndent);
  }

  function parseArray(baseIndent) {
    const arr = [];
    while (pos < tokens.length && tokens[pos].indent === baseIndent && tokens[pos].text.startsWith('- ')) {
      const itemText = tokens[pos].text.slice(2).trim();
      const itemIndent = baseIndent + 2;
      pos++;

      const kv = splitKeyValue(itemText);
      if (kv) {
        const obj = {};
        if (kv.rest === '') {
          obj[kv.key] = parseBlock(itemIndent + 1);
        } else {
          obj[kv.key] = parseScalar(kv.rest);
        }
        while (pos < tokens.length && tokens[pos].indent >= itemIndent) {
          if (tokens[pos].indent === itemIndent) {
            const subKv = splitKeyValue(tokens[pos].text);
            if (!subKv) break;
            pos++;
            if (subKv.rest === '') {
              obj[subKv.key] = parseBlock(itemIndent + 1);
            } else {
              obj[subKv.key] = parseScalar(subKv.rest);
            }
          } else {
            break;
          }
        }
        arr.push(obj);
      } else {
        arr.push(parseScalar(itemText));
      }
    }
    return arr;
  }

  function parseObject(baseIndent) {
    const obj = {};
    while (pos < tokens.length && tokens[pos].indent === baseIndent) {
      if (tokens[pos].text.startsWith('- ')) break;
      const kv = splitKeyValue(tokens[pos].text);
      if (!kv) {
        throw new Error(`YAML 語法錯誤（第 ${tokens[pos].lineNo} 行）：${tokens[pos].text}`);
      }
      pos++;
      if (kv.rest === '') {
        if (pos < tokens.length && tokens[pos].indent > baseIndent) {
          obj[kv.key] = parseBlock(tokens[pos].indent);
        } else {
          obj[kv.key] = {};
        }
      } else {
        obj[kv.key] = parseScalar(kv.rest);
      }
    }
    return obj;
  }

  return parseBlock(0);
}
