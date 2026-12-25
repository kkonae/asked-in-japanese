// 담기와 직원에게 보여 주기. 화면을 새로 받지 않고 이 쪽 안에서 모두 끝나 연결이 끊겨도 된다. 사진만 못 받으면 빠진다.
(function () {
  var KEY = 'asked-in-japanese';
  var memory = null; // 저장소를 못 쓰는 브라우저에서는 이 쪽을 닫을 때까지만 담아 둔다
  var $ = function (id) { return document.getElementById(id); };
  var sheet = $('sheet'), back = null;

  function load() {
    if (memory) return memory;
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(v) ? v.filter(function (x) { return x && typeof x.id === 'string' && typeof x.ja === 'string'; }) : [];
    } catch (e) { return []; }
  }
  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); memory = null; }
    catch (e) { memory = list; say('이 브라우저에는 저장이 안 돼요. 이 페이지를 닫으면 담은 것이 사라져요.'); }
    paint();
  }
  function say(text) { $('say').textContent = text; }
  function paint() {
    var list = load(), ids = list.map(function (x) { return x.id; });
    [].forEach.call(document.querySelectorAll('.pick'), function (b) {
      var on = ids.indexOf(b.getAttribute('data-id')) >= 0;
      b.setAttribute('aria-pressed', on);
      b.textContent = on ? '담음' : '담기';
    });
    $('count').textContent = list.length;
    $('bar').hidden = !list.length;
  }
  function item(b) {
    var d = b.dataset;
    return { id: d.id, ja: d.ja, lines: d.lines, sub: d.sub, read: d.read, ko: d.ko, img: d.img };
  }
  function el(tag, text, cls, lang) {
    var e = document.createElement(tag);
    if (text) e.textContent = text;
    if (cls) e.className = cls;
    if (lang) e.lang = lang;
    return e;
  }
  function button(text, fn, cls) {
    var b = el('button', text, cls);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }

  function list() {
    var items = load(), ul = el('ul');
    sheet.textContent = '';
    var bar = el('div', '', 'bar');
    bar.appendChild(el('h2', '담은 것'));
    bar.appendChild(button('닫기', close));
    sheet.appendChild(bar);
    if (memory) sheet.appendChild(el('p', '이 브라우저에는 저장이 안 돼요. 이 페이지를 닫으면 담은 것이 사라져요.'));
    items.forEach(function (x) {
      var li = el('li'), p = el('p');
      var b = el('b', '', '', 'ja');
      // 빈칸이 없는 이름은 뜻이 끊기는 곳에서 줄이 바뀌게 나눠 적는다
      (/ /.test(x.ja) ? [x.ja] : String(x.lines || x.ja).split('|')).forEach(function (l) { b.appendChild(el('span', l)); });
      if (x.sub) b.appendChild(document.createTextNode(' ' + x.sub));
      p.appendChild(b);
      p.appendChild(el('span', x.read));
      li.appendChild(p);
      var go = button('보여 주기', function () { show(x, true); }, 'go');
      go.setAttribute('aria-label', x.read + ' 보여 주기');
      li.appendChild(go);
      var del = button('빼기', function () { save(load().filter(function (y) { return y.id !== x.id; })); list(); sheet.focus(); });
      del.setAttribute('aria-label', x.read + ' 빼기');
      li.appendChild(del);
      ul.appendChild(li);
    });
    sheet.appendChild(items.length ? ul : el('p', '담은 것이 없어요.'));
    if (items.length) sheet.appendChild(el('p', '매장에서 신호가 약해도 이 페이지를 열어 두면 그대로 보여 줄 수 있어요.'));
  }
  function show(x, fromList) {
    sheet.textContent = '';
    var bar = el('div', '', 'bar');
    bar.appendChild(fromList ? button('목록', function () { list(); sheet.focus(); }) : el('span'));
    bar.appendChild(button('닫기', close));
    var box = el('div', '', 'show'), name = el('p', '', 'name', 'ja');
    var lines = String(x.lines || x.ja).split('|');
    if (x.img) {
      var im = el('p', '', 'im'), pic = el('img');
      pic.alt = x.ja + ' 포장';
      pic.onerror = function () { box.removeChild(im); };
      pic.src = sheet.getAttribute('data-root') + x.img;
      im.appendChild(pic);
      box.appendChild(im);
    }
    // 로마자는 가나보다 좁다
    var n = Math.max.apply(null, lines.map(function (l) { return l.replace(/[ -~]/g, '').length + l.replace(/[^ -~]/g, '').length * 0.75; }));
    lines.forEach(function (l) { name.appendChild(el('span', l)); });
    name.style.fontSize = Math.floor(Math.min((window.innerWidth - 40) / Math.max(n, 2.4), window.innerHeight * (x.img ? 0.2 : 0.45) / lines.length)) + 'px';
    box.appendChild(name);
    if (x.sub) {
      var kind = el('p', x.sub, 'kind', 'ja');
      kind.style.fontSize = Math.max(18, Math.min(28, Math.floor((window.innerWidth - 40) / x.sub.length))) + 'px';
      box.appendChild(kind);
    }
    // 일본어 바로 아래에 읽는 소리를 붙인다
    box.appendChild(el('p', x.read, 'rd'));
    box.appendChild(el('p', 'これはありますか？', 'q', 'ja'));
    box.appendChild(el('p', '코레와 아리마스카? (이거 있나요?)', 'rd'));
    sheet.appendChild(bar);
    sheet.appendChild(box);
    sheet.scrollTop = 0;
  }
  // 휴대폰의 뒤로 가기로도 닫히게 기록을 하나 쌓는다
  function open(draw) {
    back = document.activeElement;
    draw();
    sheet.hidden = false;
    document.body.style.overflow = 'hidden';
    history.pushState({ sheet: 1 }, '');
    sheet.focus();
  }
  function hide() {
    if (sheet.hidden) return;
    sheet.hidden = true;
    document.body.style.overflow = '';
    if (back && back.offsetParent) back.focus();
  }
  function close() { history.back(); }
  window.addEventListener('popstate', hide);
  document.addEventListener('keydown', function (e) {
    if (sheet.hidden) return;
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') {
      var b = sheet.querySelectorAll('button'), first = b[0], last = b[b.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || at === sheet)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    }
  });
  document.addEventListener('click', function (e) {
    var b = e.target;
    if (b.className === 'pick') {
      var x = item(b), items = load(), rest = items.filter(function (y) { return y.id !== x.id; });
      say(x.read + (rest.length < items.length ? ' 뺐어요' : ' 담았어요'));
      save(rest.length < items.length ? rest : items.concat(x));
    } else if (b.className === 'ask') {
      open(function () { show(item(b.parentNode.querySelector('.pick')), false); });
    }
  });
  $('open').onclick = function () { open(list); };
  window.addEventListener('storage', paint);
  window.addEventListener('pageshow', paint);
  paint();
})();
