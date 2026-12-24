(function () {
  'use strict';

  var DEV = __QR_DEV__;
  var PAYLOAD = '__PAYLOAD_B64__';
  var started = false;

  function isIndexScript(node) {
    return !!(node && node.tagName === 'SCRIPT' && node.src && node.src.indexOf('/static/index-') !== -1);
  }

  function removeIndexScripts(root) {
    if (!root || !root.querySelectorAll) return;
    var scripts = root.querySelectorAll('script[src]');
    for (var i = 0; i < scripts.length; i++) {
      if (isIndexScript(scripts[i])) scripts[i].remove();
    }
  }

  var observer = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      var added = mutations[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        var node = added[j];
        if (isIndexScript(node)) node.remove();
        else if (node && node.nodeType === 1 && node.querySelectorAll) removeIndexScripts(node);
      }
    }
  });
  observer.observe(document, { childList: true, subtree: true });
  removeIndexScripts(document);

  // ---------------------------------------------------------------------------
  // Matchmaker bootstrap: on the normal front page, run the official loader in
  // a hidden same-origin frame just long enough to observe its /seek-game data
  // token (fetch or XHR), then forward that token into the client's own
  // /seek-game request. Sandbox/test pages skip this entirely.
  // ---------------------------------------------------------------------------

  function installSeekBridge() {
    var path = location.pathname || '/';
    if (path !== '/' && path !== '') return;
    var search = location.search || '';
    if (/[?&](sandbox|test)(?:[=&]|$)/.test(search)) return;

    var settled = false;
    var resolver = null;
    var frame = null;
    var frameFetch = null;
    var frameXhrOpen = null;
    var timer = 0;
    var seekSeen = 0;
    var usedCaptured = false;
    var promise = new Promise(function (resolve) { resolver = resolve; });

    function finish(value) {
      if (settled) return;
      settled = true;
      if (timer) { clearTimeout(timer); timer = 0; }
      if (frame) {
        try { frame.remove(); } catch (e) {}
        frame = null;
      }
      if (resolver) resolver(value || { timeout: true });
    }

    function capture(url) {
      if (settled) return false;
      try {
        var parsed = new URL(url, location.origin);
        if (parsed.pathname.indexOf('/seek-game') === -1) return false;
        var captcha = parsed.searchParams.get('captchaToken') || parsed.searchParams.get('ct');
        // The official loader's first seek has no captcha token; let it run so
        // its challenge flow starts. Capture the first request that already
        // carries a captcha token, or any retry after that first attempt.
        if (!captcha && seekSeen === 0) {
          seekSeen++;
          return false;
        }
        if (captcha) seekSeen++;
        var token;
        try {
          var query = JSON.parse(parsed.searchParams.get('dataQuery') || '{}');
          token = query && query.v;
        } catch (e) {}
        if (DEV) {
          try { window.__qrSeekCapture = url; } catch (e) {}
        }
        finish({ u: url, v: token });
        return true;
      } catch (e) {
        return false;
      }
    }

    function hookFrameFetch(win) {
      if (!win) return;
      try {
        var original = win.fetch;
        if (!original || original === frameFetch) return;
        var proxy = new Proxy(original, {
          apply: function (target, thisArg, args) {
            var url = args && args[0];
            if (typeof url === 'string' && url.indexOf('/seek-game') !== -1 && capture(url)) {
              return new Promise(function () {});
            }
            return Reflect.apply(target, thisArg, args);
          }
        });
        frameFetch = proxy;
        win.fetch = proxy;
      } catch (e) {}
    }

    function hookFrameXhr(win) {
      if (!win) return;
      try {
        var proto = win.XMLHttpRequest && win.XMLHttpRequest.prototype;
        if (!proto || proto.open === frameXhrOpen) return;
        var originalOpen = proto.open;
        var originalSend = proto.send;
        proto.open = function (method, url) {
          this.__seekCapture = '';
          try {
            if (typeof url === 'string' && url.indexOf('/seek-game') !== -1 && capture(url)) {
              this.__seekCapture = url;
            }
          } catch (e) {}
          return originalOpen.apply(this, arguments);
        };
        proto.send = function () {
          if (this.__seekCapture) return;
          return originalSend.apply(this, arguments);
        };
        frameXhrOpen = proto.open;
      } catch (e) {}
    }

    function hookFrame(win) {
      hookFrameFetch(win);
      hookFrameXhr(win);
    }

    function mountFrame() {
      if (settled) return;
      if (!document.documentElement) {
        setTimeout(mountFrame, 10);
        return;
      }
      try {
        frame = document.createElement('iframe');
        frame.src = location.origin + '/' + search;
        frame.style.display = 'none';
        frame.setAttribute('aria-hidden', 'true');
        frame.tabIndex = -1;
        document.documentElement.appendChild(frame);
        hookFrame(frame.contentWindow);
        frame.addEventListener('load', function () {
          if (!settled && frame) hookFrame(frame.contentWindow);
        });
      } catch (e) {
        finish({ timeout: true });
      }
    }

    timer = setTimeout(function () { finish({ timeout: true }); }, 25000);

    try {
      var mainFetch = window.fetch;
      window.fetch = new Proxy(mainFetch, {
        apply: function (target, thisArg, args) {
          var url = args && args[0];
          if (typeof url !== 'string' || url.indexOf('/seek-game') === -1) {
            return Reflect.apply(target, thisArg, args);
          }
          return promise.then(function (captured) {
            var next = url;
            if (captured && captured.u) {
              if (!usedCaptured) {
                usedCaptured = true;
                next = captured.u;
              } else if (captured.v) {
                try {
                  var parsed = new URL(url, location.origin);
                  var query = JSON.parse(parsed.searchParams.get('dataQuery') || 'null');
                  if (query) {
                    query.v = captured.v;
                    parsed.searchParams.set('dataQuery', JSON.stringify(query));
                    next = parsed.toString();
                  }
                } catch (e) {}
              }
            }
            return Reflect.apply(target, thisArg, [next].concat(Array.prototype.slice.call(args, 1)));
          });
        }
      });
    } catch (e) {}

    mountFrame();
  }

  try { installSeekBridge(); } catch (e) {}

  function decodeBase64(text) {
    var bin = atob(text);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  var payloadPromise = null;
  function getPayload() {
    if (!payloadPromise) {
      payloadPromise = (function () {
        var bytes = decodeBase64(PAYLOAD);
        if (typeof DecompressionStream === 'function') {
          var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
          return new Response(stream).text();
        }
        return Promise.reject(new Error('gzip unsupported'));
      })();
    }
    return payloadPromise;
  }

  function runClient() {
    if (started) return;
    started = true;
    getPayload().then(function (code) {
      observer.disconnect();
      removeIndexScripts(document);
      try {
        new Function(code)();
      } catch (error) {
        if (DEV) {
          try { window.__qrLoadError = String(error && error.stack || error); } catch (ignored) {}
        }
      }
    }, function (error) {
      if (DEV) {
        try { window.__qrLoadError = String(error && error.stack || error); } catch (ignored) {}
      }
    });
  }

  if (document.readyState === 'complete') {
    setTimeout(runClient, 0);
  } else {
    window.addEventListener('load', runClient, { once: true });
  }
})();
