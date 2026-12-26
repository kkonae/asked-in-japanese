// 담기와 직원에게 보여 주기, 첫 화면에서 골라 보기. 화면을 새로 받지 않고 이 쪽 안에서 모두 끝나 연결이 끊겨도 된다. 사진만 못 받으면 빠진다.
(function () {
  var KEY = 'asked-in-japanese';
  var memory = null; // 저장소를 못 쓰는 브라우저에서는 이 쪽을 닫을 때까지만 담아 둔다
  var NOSAVE = '이 브라우저에는 저장이 안 돼요. 이 페이지를 닫으면 담은 것이 사라져요.';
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
    catch (e) { memory = list; }
    paint();
  }
  // 아래 띠에 적는 안내. 급한 것 하나만 보인다.
  function warning() {
    if (!navigator.onLine) return '인터넷이 끊겼어요. 이 페이지와 담은 것은 그대로 볼 수 있어요.';
    if (memory) return NOSAVE;
    if (document.querySelector('.pack:not(.photo) img')) return '사진을 못 불러온 상품은 글자로 보여 드려요.';
    return '';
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
    var warn = warning();
    if ($('warn').textContent !== warn) $('warn').textContent = warn;
    $('warn').hidden = !warn;
    $('open').hidden = !list.length;
    $('bar').hidden = !list.length && !warn;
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
    if (memory) sheet.appendChild(el('p', NOSAVE));
    items.forEach(function (x) {
      var li = el('li'), p = el('p');
      var b = el('b', '', '', 'ja');
      // 빈칸이 없는 이름은 뜻이 끊기는 곳에서 줄이 바뀌게 나눠 적는다
      (/ /.test(x.ja) ? [x.ja] : String(x.lines || x.ja).split('|')).forEach(function (l) { b.appendChild(el('span', l)); });
      if (x.sub) { b.appendChild(document.createTextNode(' ')); b.appendChild(el('small', x.sub)); }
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
  // 상품 이름과 "있나요?"를 일본어 음성으로 읽는다. 못 읽으면 까닭을 글로 알린다.
  var voices = window.speechSynthesis;
  if (voices) voices.getVoices(); // 처음 부르면 비어 있는 브라우저가 있어 미리 불러 둔다
  function hear(x, out) {
    var NOVOICE = '이 기기에는 일본어 음성이 없어요. 글자를 보여 주세요.';
    if (!voices || !window.SpeechSynthesisUtterance) { out.textContent = '이 브라우저는 소리 내어 읽지 못해요. 글자를 보여 주세요.'; return; }
    var all = voices.getVoices(), jaVoice = all.filter(function (v) { return /^ja/i.test(v.lang); })[0];
    if (all.length && !jaVoice) { out.textContent = NOVOICE; return; }
    voices.cancel();
    var u = new SpeechSynthesisUtterance(x.ja + (x.sub ? ' ' + x.sub : '') + '。これはありますか？');
    u.lang = 'ja-JP';
    u.rate = 0.9;
    if (jaVoice) u.voice = jaVoice;
    out.textContent = '';
    var slow = setTimeout(function () { out.textContent = '소리가 안 나요. 글자를 보여 주세요.'; }, 4000);
    u.onstart = function () { clearTimeout(slow); out.textContent = '읽고 있어요.'; };
    u.onend = function () { clearTimeout(slow); out.textContent = ''; };
    u.onerror = function (e) {
      clearTimeout(slow);
      if (e.error !== 'canceled' && e.error !== 'interrupted') out.textContent = /language|voice/.test(e.error) ? NOVOICE : '소리가 안 나요. 글자를 보여 주세요.';
    };
    voices.speak(u);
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
      var wait = setTimeout(function () { im.insertBefore(el('span', '사진을 불러오고 있어요.'), pic); }, 1000);
      pic.onload = function () { clearTimeout(wait); if (im.firstChild !== pic) im.removeChild(im.firstChild); };
      pic.alt = x.ja + ' 포장';
      pic.onerror = function () { clearTimeout(wait); im.className = 'rd'; im.textContent = '사진을 못 불러왔어요. 아래 이름을 보여 주세요.'; };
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
    var told = el('p', '', 'rd');
    told.setAttribute('role', 'status');
    box.appendChild(button('일본어로 들려주기', function () { hear(x, told); }, 'hear'));
    box.appendChild(told);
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
    if (voices) voices.cancel();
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

  // 골라 보기: 진열 칸과 종류를 고르면 맞는 상품만 남기고, 고른 값을 주소에 적는다. 주소를 보내면 같은 목록이 열린다.
  var kinds = [].slice.call(document.querySelectorAll('.filter button'));
  if ($('got')) {
    var tabs = [].slice.call(document.querySelectorAll('.aisles a'));
    var rows = [].map.call(document.querySelectorAll('.shelf'), function (s) { return { box: s, row: s.querySelector('.row'), items: [].slice.call(s.querySelectorAll('.item')) }; });
    var query = new URLSearchParams(location.search);
    var tab = tabs.filter(function (a) { return a.hash === '#' + query.get('shelf'); })[0] || tabs[0];
    var kind = kinds.filter(function (b) { return b.getAttribute('data-kind') === query.get('only'); })[0] || null;
    var draw = function () {
      var shelf = tab === tabs[0] ? '' : tab.hash.slice(1), only = kind ? kind.getAttribute('data-kind') : '', n = 0;
      rows.forEach(function (r) {
        var fit = shelf && r.box.id !== shelf ? [] : r.items.filter(function (li) { return !only || li.getAttribute('data-kind').split(' ').indexOf(only) >= 0; });
        r.row.textContent = '';
        fit.forEach(function (li) { r.row.appendChild(li); });
        r.box.hidden = !fit.length;
        r.box.classList.toggle('open', !!(shelf || only));
        n += fit.length;
      });
      tabs.forEach(function (a) { if (a === tab) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      kinds.forEach(function (b) { b.setAttribute('aria-pressed', b === kind); });
      var nav = tab.parentNode.parentNode;
      nav.scrollLeft = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2; // 고른 칸이 밀려나 있으면 보이는 데로
      var where = shelf ? tab.textContent : '진열대', what = kind ? kind.getAttribute('data-no') : '상품';
      $('got').textContent = !shelf && !only ? '' : n ? (shelf ? where + ' ' : '') + (kind ? what + ' ' : '') + n + '개' : where + '에는 ' + what + '이 없어요. 다른 것을 골라 보세요.';
      $('reset').hidden = n > 0;
      var q = [shelf && 'shelf=' + shelf, only && 'only=' + only].filter(Boolean).join('&');
      history.replaceState(history.state, '', location.pathname + (q ? '?' + q : '') + (q ? '' : location.hash));
      paint();
    };
    var pickBy = function () {
      draw();
      var top = $('shelves').offsetTop - 58; // 붙어 있는 칸 줄의 높이 46에 틈 12
      if (window.pageYOffset > top) window.scrollTo(0, top);
    };
    tabs.forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); tab = a; pickBy(); }); });
    kinds.forEach(function (b) { b.onclick = function () { kind = kind === b ? null : b; pickBy(); }; });
    $('reset').onclick = function () { tab = tabs[0]; kind = null; pickBy(); tabs[0].focus(); };
    draw();
  }

  $('old').hidden = new Date().toISOString().slice(0, 10) < $('old').getAttribute('data-after');
  document.addEventListener('error', function () { setTimeout(paint); }, true); // 사진을 못 받았을 때
  window.addEventListener('online', paint);
  window.addEventListener('offline', paint);
  $('open').onclick = function () { open(list); };
  window.addEventListener('storage', paint);
  window.addEventListener('pageshow', paint);
  paint();
})();
