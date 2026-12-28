(function () {
  'use strict';
  if (window.ua_kino_v2_loaded) return;
  window.ua_kino_v2_loaded = true;
  var KEY = 'ua_kino_catalogs_v2';
  var MANUAL = 'ua_kino_manual_v2';
  var CATALOGS = []; // Optional HTTPS JSON catalog endpoints, configured in Lampa settings.
  function safeUrl(url) { return typeof url === 'string' && /^https:\/\//i.test(url) && !/[\s<>]/.test(url); }
  function readJSON(value, fallback) { try { return JSON.parse(value); } catch (e) { return fallback; } }
  function init() {
    var L = window.Lampa;
    if (!L || !L.Listener || !L.Storage || !window.jQuery) return;
    var $ = window.jQuery;
    if (L.Manifest && L.Manifest.plugins) L.Manifest.plugins.ua_kino_v2 = {
      type: 'video', version: '2.0.0', name: 'UA Кіно',
      description: 'Українські відеоджерела з підключених каталогів', component: 'ua_kino_v2'
    };
    if (L.SettingsApi && L.SettingsApi.addParam) {
      L.SettingsApi.addParam({component:'interface', param:{name:KEY,type:'input',default:'',placeholder:'https://example.org/catalog.json'},
        field:{name:'UA Кіно: каталоги',description:'HTTPS-адреси JSON-каталогів через кому. Джерела мають дозволяти CORS.'}});
      L.SettingsApi.addParam({component:'interface', param:{name:MANUAL,type:'input',default:'',placeholder:'https://example.org/movie.m3u8'},
        field:{name:'UA Кіно: пряме відео',description:'Необов’язкова HTTPS-адреса відео для відкритої картки.'}});
    }
    function catalogs() {
      var stored = String(L.Storage.get(KEY, '') || '');
      return CATALOGS.concat(stored.split(/[\s,;]+/).filter(safeUrl)).filter(function (x,i,a) {return a.indexOf(x) === i;});
    }
    function notice(msg) { if (L.Noty && L.Noty.show) L.Noty.show(msg); }
    function select(title, items, callback) {
      if (!L.Select || !L.Select.show) { notice('Меню вибору недоступне'); return; }
      L.Select.show({title:title, items:items.map(function(x,i){return {title:x.title, subtitle:x.subtitle || '', index:i};}),
        onSelect:function(x){callback(items[x.index]);}, onBack:function(){}});
    }
    function play(source, movie) {
      if (!safeUrl(source.url)) {notice('Некоректне HTTPS-посилання'); return;}
      if (!L.Player || !L.Player.play) {notice('Плеєр недоступний'); return;}
      L.Player.play({url:source.url,title:source.title || movie.title || movie.name || 'UA Кіно'});
    }
    function flatten(raw) {
      var rows = Array.isArray(raw) ? raw : (raw && (raw.results || raw.items || raw.sources)) || [];
      if (!Array.isArray(rows)) return [];
      var out=[];
      rows.forEach(function (item) {
        if (!item || typeof item !== 'object') return;
        if (Array.isArray(item.seasons)) {
          item.seasons.forEach(function(season){
            (season.episodes || []).forEach(function(ep){
              var streams = ep.streams || (ep.url ? [ep] : []);
              streams.forEach(function(stream){
                out.push({title:'Сезон '+(season.number || '?')+' · Серія '+(ep.number || '?')+' · '+(stream.audio || stream.title || 'Українська'),url:stream.url});
              });
            });
          });
        } else if (Array.isArray(item.streams)) {
          item.streams.forEach(function(stream){out.push({title:stream.title || stream.audio || item.title || 'Українська',url:stream.url});});
        } else out.push({title:item.title || item.audio || 'Українська',url:item.url});
      });
      return out.filter(function(x){return safeUrl(x.url);});
    }
    function lookup(movie) {
      var id = movie.id, kind = movie.first_air_date || movie.name ? 'tv' : 'movie';
      var endpoints = catalogs();
      var direct = String(L.Storage.get(MANUAL, '') || '').trim();
      var found = safeUrl(direct) ? [{title:'Моє відео',url:direct}] : [];
      if (!endpoints.length) {
        if (found.length) choose(found,movie);
        else notice('Додайте HTTPS JSON-каталог у Налаштування → Інтерфейс → UA Кіно');
        return;
      }
      notice('Шукаємо українські джерела…');
      var remaining = endpoints.length;
      endpoints.forEach(function(endpoint){
        // Catalog contract: GET catalog.json?tmdb_id=123&type=movie ; JSON {sources:[{title,url}]}.
        var url = endpoint + (endpoint.indexOf('?') < 0 ? '?' : '&') + 'tmdb_id='+encodeURIComponent(id)+'&type='+kind;
        var xhr = new XMLHttpRequest();
        xhr.open('GET',url,true); xhr.timeout=10000;
        xhr.onreadystatechange=function(){
          if(xhr.readyState!==4)return;
          if(xhr.status>=200 && xhr.status<300){
            var parsed=readJSON(xhr.responseText,{});
            found=found.concat(flatten(parsed));
          }
          done();
        };
        xhr.onerror=done; xhr.ontimeout=done;
        var finished=false;
        function done(){if(finished)return;finished=true;remaining--;if(!remaining){
          var seen={};found=found.filter(function(x){if(seen[x.url])return false;seen[x.url]=true;return true;});
          if(found.length)choose(found,movie);else notice('Українських потоків не знайдено або каталог недоступний');
        }}
        try{xhr.send();}catch(e){done();}
      });
    }
    function choose(items,movie) {select('UA Кіно · Оберіть озвучку / серію',items,function(x){play(x,movie);});}
    L.Listener.follow('full',function(e){
      if(e.type!=='complite'||!e.object||!e.object.activity)return;
      var root=e.object.activity.render();if(!root||root.find('.ua-kino-v2-button').length)return;
      var movie=(e.data && (e.data.movie || e.data)) || e.object.movie || {};
      if(!movie.id)return;
      var button=$('<div class="full-start__button selector ua-kino-v2-button"><span>UA Онлайн</span></div>');
      button.on('hover:enter click',function(){lookup(movie);});
      var anchor=root.find('.full-start__button').last();
      if(anchor.length)anchor.after(button);else root.find('.full-start').first().append(button);
    });
  }
  if (window.appready) init();
  else if (window.Lampa && Lampa.Listener) Lampa.Listener.follow('app',function(e){if(e.type==='ready')init();});
})();
