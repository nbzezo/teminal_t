const SnippetTools = Object.freeze({
  fold(text) { return String(text).normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLocaleLowerCase(); },
  variables(command) {
    const names = [...new Set(Array.from(command.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g), match => match[1]))];
    if (names.length > 32) throw new Error('Tối đa 32 biến trong một lệnh');
    return names;
  },
  expand(command, values) {
    const expanded = command.replace(/\r\n?/g, '\n').replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name) => {
      if (!Object.prototype.hasOwnProperty.call(values, name) || typeof values[name] !== 'string') throw new Error('Thiếu biến ' + name);
      if (/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(values[name])) throw new Error('Biến có ký tự điều khiển: ' + name);
      return values[name];
    });
    if (!expanded.trim() || new TextEncoder().encode(expanded).length > 65536 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(expanded)) throw new Error('Lệnh rỗng, quá dài hoặc có ký tự điều khiển');
    return expanded;
  },
});
if (typeof module !== 'undefined') module.exports = SnippetTools;
